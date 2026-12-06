import {
  remocateCategories,
  remocateSource,
  type RemocateCategory,
} from '../../../domain/remocate-source.ts'
import {
  AdReadFailedError,
  createCompanyListRequest,
  createCompanyListTally,
  readAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ConnectorResult,
  type KnownAds,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  readRemocateAd,
  readRemocateCategoryPage,
  readRemocateSitemap,
  remocateAdUrl,
  remocateOrigin,
  remocateUnexpectedShape,
  translateRemocateAd,
} from './translate.ts'

const adapterVersion = 1

/** remocate lists a category in pages of this many ads (RM-R04). */
export const remocatePageSize = 20

/** The message stored with a sync of a portal whose list is missing (RM-R07). */
export const remocateListNotFound = 'Ad list not found on remocate'

/** The list of all ad pages, with each ad's modification date. */
export const remocateSitemapUrl = new URL('/sitemaps/jobs.xml', remocateOrigin)

/** One page of one category, numbered from 1. */
export function remocateCategoryUrl(
  category: RemocateCategory,
  page: number,
): URL {
  const url = new URL('/', remocateOrigin)
  url.searchParams.set('category', category)
  url.searchParams.set('page', String(page))
  return url
}

/** Unchanged ads are handed to the store in batches of this many. */
const seenBatchSize = 100

/** What the change rule makes of each distinct ad of the categories (RM-R05). */
type Change = 'new' | 'changed' | 'notInSitemap' | 'unchanged'

/**
 * The remocate source (RM): the job portal www.remocate.app read as one
 * source through its fixed filter of three categories (RM-R03). A sync
 * reads the list of all ad pages with each ad's modification date, then
 * each category page by page until a page lists fewer than 20 ads (RM-R04),
 * one category per request, and reads an ad's page only for an ad that is
 * new, changed since its content was read, or not in that list (RM-R05). An
 * unchanged ad is handed over as seen without content: it stays available
 * and keeps its content. Read ads are handed over in batches as they are
 * read, so an attempt that ends early keeps them.
 *
 * An ad seen in several categories is one ad; an ad listed twice within one
 * category is a duplicate that makes the sync incomplete, as do an empty
 * category and a failed read of an ad page (RM-R06); the title rule of
 * entries that are not job ads applies to the title read from the ad's page
 * (CL-R13). The list of all ad pages answered with any status but 200, or
 * not a sitemap, ends the fetch with a connector error (RM-R06); a 404 on
 * the first page of the first category is the missing list (RM-R07); any
 * other status, or a page without the list, ends the fetch. The request
 * limits are those of every company list (CL-R11). The scope a request
 * carries is ignored (CL-R04); the schedule requests the source and a
 * complete sync marks absent ads unavailable (CL-R05, CL-R06).
 */
export function createRemocateConnector(
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('remocate', transport)
  const get = (url: URL, accept: string, signal: AbortSignal) =>
    request(url, { headers: { accept }, redirect: 'manual' }, signal)
  return {
    name: remocateSource.id,
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    readsKnownAds: true,
    enabled: () => remocateSource.enabled,
    scopeParameters: () => ({
      categories: [...remocateCategories],
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal, knownAds) {
      throwIfAborted(signal)
      readScope(parameters)
      if (!knownAds) throw new ConnectorError('remocate needs its known ads')
      const sitemap = await get(remocateSitemapUrl, 'application/xml', signal)
      if (sitemap.status !== 200)
        throw new ConnectorError(`remocate sitemap HTTP ${sitemap.status}`)
      const lastmods = readRemocateSitemap(sitemap.body.toString('utf8'))

      // Each category's emptiness is judged on its own (RM-R06), so the tally
      // judges only the ads.
      const tally = createCompanyListTally({ filtered: false })
      const listed: string[] = []
      const listedOnce = new Set<string>()
      const categories: Record<string, { pages: number; ads: number }> = {}
      const empty: string[] = []
      for (const category of remocateCategories) {
        const read = await readCategory(category, (url) =>
          get(url, 'text/html', signal),
        )
        categories[category] = { pages: read.pages, ads: read.slugs.length }
        if (read.slugs.length === 0) empty.push(category)
        const inCategory = new Set<string>()
        for (const slug of read.slugs) {
          // A repeat within one category means the list moved while it was
          // read (RM-R04); an ad of an earlier category is not a repeat.
          if (inCategory.has(slug)) {
            tally.repeated()
            continue
          }
          inCategory.add(slug)
          if (listedOnce.has(slug)) continue
          listedOnce.add(slug)
          listed.push(slug)
        }
      }

      const changes: Record<Change, number> = {
        new: 0,
        changed: 0,
        notInSitemap: 0,
        unchanged: 0,
      }
      const toRead: string[] = []
      const unchanged: string[] = []
      for (const slug of listed) {
        const change = changeOf(slug, lastmods, knownAds)
        changes[change]++
        if (change === 'unchanged') unchanged.push(slug)
        else toRead.push(slug)
      }
      for (let start = 0; start < unchanged.length; start += seenBatchSize) {
        throwIfAborted(signal)
        await knownAds.onSeen(unchanged.slice(start, start + seenBatchSize))
      }
      let read = 0
      await readAdsOneByOne(
        toRead,
        async (slug, signal) => {
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without its `JobPosting` block or title are
          // failed reads that skip the ad; the HTTP helper's own errors (no
          // answer after the retries, a body over 20 MB, a `Retry-After`
          // beyond its limit) end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          const page = await get(
            new URL(remocateAdUrl(slug)),
            'text/html',
            signal,
          )
          if (page.status !== 200)
            throw new AdReadFailedError(`remocate ad HTTP ${page.status}`)
          const posting = readRemocateAd(page.body.toString('utf8'))
          if (
            !posting ||
            typeof posting.title !== 'string' ||
            !posting.title.trim()
          )
            throw new AdReadFailedError('remocate ad page without its title')
          read++
          // FOLLOW-UP(oferty-pracy-amk.23/DEV-1): an ad absent from the
          // sitemap is stored without a date; when its content does not
          // change, later versions are not created (RV-R02) and the null date
          // stays, so the ad reads as new in every later sync (RM-R05).
          return translateRemocateAd(slug, posting, lastmods.get(slug) ?? null)
        },
        tally,
        onBatch,
        signal,
      )
      return withEmptyCategories(tally.result(), empty, {
        categories,
        ...changes,
        read,
      })
    },
  }
}

/**
 * Reads one category page by page from the first until a page lists fewer
 * than 20 ads (RM-R04). A 404 on the first page of the first category is
 * the missing list (RM-R07).
 */
async function readCategory(
  category: RemocateCategory,
  get: (url: URL) => Promise<{ status: number; body: Buffer }>,
): Promise<{ slugs: string[]; pages: number }> {
  const slugs: string[] = []
  let total = 0
  for (let page = 1; ; page++) {
    const response = await get(remocateCategoryUrl(category, page))
    if (
      response.status === 404 &&
      page === 1 &&
      category === remocateCategories[0]
    )
      throw new ConnectorError(remocateListNotFound)
    // ASSUMPTION(oferty-pracy-amk.23/ASM-2): remocate answers a page past
    // the end of a category with its 404 page, so a 404 after a full page
    // is the end of the category, a page listing no ad, once the pages read
    // hold as many ads as the first page counted; any other 404 fails.
    if (response.status === 404 && page > 1 && slugs.length >= total)
      return { slugs, pages: page - 1 }
    if (response.status !== 200)
      throw new ConnectorError(`remocate HTTP ${response.status}`)
    const listed = readRemocateCategoryPage(response.body.toString('utf8'))
    if (listed === null) throw new ConnectorError(remocateUnexpectedShape)
    if (page === 1) total = listed.total
    slugs.push(...listed.slugs)
    if (listed.slugs.length < remocatePageSize) return { slugs, pages: page }
  }
}

/**
 * What the change rule makes of an ad listed in a category (RM-R05): new
 * when the store does not know it or kept no modification date for it,
 * not in the sitemap when the list of all ad pages does not give it,
 * changed when the date differs from the kept one, otherwise unchanged.
 */
function changeOf(
  slug: string,
  lastmods: ReadonlyMap<string, string | null>,
  knownAds: KnownAds,
): Change {
  const kept = knownAds.marks.get(slug)
  // FOLLOW-UP(oferty-pracy-amk.23/DEV-1): a known ad kept without a date
  // (read while absent from the sitemap) counts as new, and is read again in
  // every sync while its content does not change.
  if (kept === undefined || kept === null) return 'new'
  const lastmod = lastmods.get(slug)
  if (lastmod === undefined || lastmod === null) return 'notInSitemap'
  // FOLLOW-UP(oferty-pracy-amk.23/DEV-1): the kept date is the one stored
  // with the ad's current version; a read whose content equals that version
  // keeps it with its date (RV-R02), so an ad whose date alone changed reads
  // as changed again in every later sync, not once (RM-R05).
  return lastmod === kept ? 'unchanged' : 'changed'
}

/** The tally's outcome, incomplete also when a category came back empty. */
function withEmptyCategories(
  result: ConnectorResult,
  empty: readonly string[],
  diagnostics: Record<string, unknown>,
): ConnectorResult {
  const all = { ...result.diagnostics, ...diagnostics }
  // ASSUMPTION(oferty-pracy-amk.1/ASM-3): an empty category, as a filtered
  // list's empty answer, makes the fetch incomplete; when every category is
  // empty nothing is seen, and the module's status rule records the run as
  // failed with this reason. Either way no ad changes availability.
  const reasons = [
    ...empty.map(
      (category) =>
        `The category ${category} matched no ads; availability unchanged`,
    ),
    ...(result.complete ? [] : [result.reason]),
  ]
  if (!reasons.length) return { complete: true, diagnostics: all }
  return { complete: false, reason: reasons.join('; '), diagnostics: all }
}

/** The fixed scope, checked to be this source's. */
function readScope(parameters: ScopeParameters): void {
  if (
    parameters.adapterVersion !== adapterVersion ||
    JSON.stringify(parameters.categories) !== JSON.stringify(remocateCategories)
  )
    throw new ConnectorError('Invalid remocate scope')
}
