import {
  companySourceId,
  type WorkdayCompanySource,
} from '../../../domain/company-sources.ts'
import {
  AdReadFailedError,
  createCompanyListRequest,
  createCompanyListTally,
  readListedAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type AdContent,
  type ConnectorResult,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { translateWorkdayAd, translateWorkdayListing } from './translate.ts'

const adapterVersion = 1

/** The most ads Workday gives in one page; a larger page is refused (WD-R04). */
export const workdayPageSize = 20

/** The message stored with a sync of a list Workday does not know (CL-R10). */
export const workdayListNotFound = 'Company list not found on Workday'

/** Where a list is read: the tenant, its Workday host and its careers site. */
type Place = Pick<WorkdayCompanySource, 'company' | 'host' | 'site'>

/**
 * The address of the tenant's careers site in Workday's read,
 * `https://{host}.myworkdayjobs.com/wday/cxs/{tenant}/{site}`, checked to
 * stay on the tenant's host.
 */
function siteBase({ company, host, site }: Place): URL {
  const url = new URL('https://myworkdayjobs.com')
  url.hostname = `${host}.myworkdayjobs.com`
  if (url.hostname !== `${host.toLowerCase()}.myworkdayjobs.com`)
    throw new ConnectorError('Invalid Workday host')
  url.pathname = `/wday/cxs/${encodeURIComponent(company)}/${encodeURIComponent(site)}`
  return url
}

/** The list request of a company list: one page per request (WD-R04). */
export const workdayListUrl = (place: Place): URL =>
  new URL(`${siteBase(place).pathname}/jobs`, siteBase(place))

/**
 * The separate read of one ad: the careers site's address followed by the
 * ad's `externalPath` from the list. A path that would leave the site's
 * ads gives no address.
 */
export function workdayAdUrl(place: Place, externalPath: string): URL | null {
  if (!/^\/job\/[^?#\\]+$/.test(externalPath)) return null
  const base = siteBase(place)
  const url = new URL(`${base.pathname}${externalPath}`, base)
  return url.origin === base.origin &&
    url.pathname.startsWith(`${base.pathname}/job/`)
    ? url
    : null
}

/**
 * The body of the list request at `offset`: a page of 20 ads, the list's
 * filter as the facets Workday applies, or none (WD-R03). The search text
 * is never used: it searches descriptions too.
 */
export const workdayListBody = (
  offset: number,
  filter: WorkdayCompanySource['filter'],
) => ({
  limit: workdayPageSize,
  offset,
  searchText: '',
  appliedFacets: filter ?? {},
})

/**
 * One company list on Workday (WD). Ignores the scope a request carries:
 * every request sends the list's own filter or none (CL-R04, WD-R03), and
 * the schedule requests it and a complete sync marks absent ads unavailable
 * (CL-R05, CL-R06). The list is read in pages of 20 at offsets 0, 20, 40, …
 * until as many distinct ads were listed as the first page's total; past
 * the end Workday answers the first page again, so the total is the only
 * stop (WD-R04). An ad listed again is a repeat and makes the sync
 * incomplete (CL-R08). Then each listed job ad is read once, one after
 * another, and read ads are handed over in batches; an entry that is not a
 * job ad by its title is not read (WD-R05, CL-R13). A failed read of an ad
 * (any answer but 200, or a body without `jobPostingInfo`) skips it and
 * makes the sync incomplete; any other failure of a read ends the fetch.
 * HTTP 404 (an unknown careers site) and 422 (an unknown tenant) to the list
 * request are a missing list (WD-R06, CL-R10); the request limits are those
 * of every company list (CL-R11).
 */
export function createWorkdayConnector(
  entry: WorkdayCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Workday', transport)
  const accept = { accept: 'application/json' }
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      host: entry.host,
      site: entry.site,
      filter: entry.filter ?? null,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const place = readPlace(parameters, entry)
      const tally = createCompanyListTally({ filtered: !!entry.filter })
      const listing = await readList(async (offset) => {
        const response = await request(
          workdayListUrl(place),
          {
            method: 'POST',
            headers: { ...accept, 'content-type': 'application/json' },
            body: JSON.stringify(workdayListBody(offset, entry.filter)),
          },
          signal,
        )
        if (response.status === 404 || response.status === 422)
          throw new ConnectorError(workdayListNotFound)
        if (!response.ok)
          throw new ConnectorError(`Workday HTTP ${response.status}`)
        return parsePage(response.body)
      }, signal)
      await readListedAdsOneByOne(
        listing.postings.map((posting) =>
          translateWorkdayListing(posting, entry.companyName),
        ),
        async (ad: AdContent, signal) => {
          const url = workdayAdUrl(place, ad.jobOfferKey)
          if (!url) throw new AdReadFailedError('Workday ad path is invalid')
          const read = await request(url, { headers: accept }, signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`Workday ad HTTP ${read.status}`)
          const content = translateWorkdayAd(ad, parseJson(read.body))
          if (!content) throw new AdReadFailedError(unexpectedAdShape)
          return content
        },
        tally,
        onBatch,
        signal,
      )
      return withListing(tally.result(), listing)
    },
  }
}

type Page = { total: number; postings: unknown[] }

type Listing = {
  /** The total of the first page. */
  total: number
  /**
   * Distinct ads listed: the distinct `externalPath` values (WD-R04). An
   * entry without a path is not counted, so a list holding one is not whole.
   */
  listed: number
  pages: number
  postings: unknown[]
}

/**
 * Reads the pages of a list at offsets 0, 20, 40, … while fewer distinct
 * ads than the first page's total were listed (WD-R04). Every entry is
 * kept, repeats included, for the shared tally to count. The reading also
 * ends at a page without ads and once the offset reaches the total, as past
 * the end Workday answers the first page again; either way fewer ads than
 * the total is an incomplete list.
 */
async function readList(
  page: (offset: number) => Promise<Page>,
  signal: AbortSignal,
): Promise<Listing> {
  const paths = new Set<string>()
  const listing: Listing = { total: 0, listed: 0, pages: 0, postings: [] }
  for (let offset = 0; ; offset += workdayPageSize) {
    throwIfAborted(signal)
    const { total, postings } = await page(offset)
    if (offset === 0) listing.total = total
    listing.pages++
    for (const posting of postings) {
      const path = text(record(posting).externalPath)
      if (path !== null) paths.add(path)
    }
    listing.postings.push(...postings)
    listing.listed = paths.size
    if (
      postings.length === 0 ||
      listing.listed >= listing.total ||
      // ASSUMPTION(oferty-pracy-amk.8/ASM-2): the next page would start at
      // or past the total, which is past the end of the list: Workday then
      // answers the first page again (WD-R04) or a page without ads.
      offset + workdayPageSize >= listing.total
    )
      return listing
  }
}

/**
 * The tally's outcome, incomplete also when fewer distinct ads were listed
 * than the first page's total (WD-R04). The diagnostics add the total and
 * the number of pages read.
 */
function withListing(result: ConnectorResult, listing: Listing) {
  const diagnostics = {
    ...result.diagnostics,
    total: listing.total,
    pages: listing.pages,
  }
  if (listing.listed >= listing.total) return { ...result, diagnostics }
  return {
    complete: false as const,
    reason: result.complete
      ? `Workday listed ${listing.listed} of ${listing.total} ads; availability unchanged`
      : result.reason,
    diagnostics,
  }
}

const unexpectedShape = 'Workday response has an unexpected shape'
const unexpectedAdShape = 'Workday ad response has an unexpected shape'

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return undefined
  }
}

/**
 * A list page is a JSON object with a numeric `total` and the array
 * `jobPostings`; anything else is an unexpected shape. Workday leaves
 * `jobPostings` out of an empty list's page.
 */
function parsePage(body: Buffer): Page {
  const value = record(parseJson(body))
  const total = value.total
  const postings = value.jobPostings ?? []
  if (
    typeof total !== 'number' ||
    !Number.isInteger(total) ||
    total < 0 ||
    !Array.isArray(postings)
  )
    throw new ConnectorError(unexpectedShape)
  return { total, postings }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** The tenant, host and site fixed at the request, checked to be this list's. */
function readPlace(
  parameters: ScopeParameters,
  entry: WorkdayCompanySource,
): Place {
  if (
    parameters.service !== 'workday' ||
    parameters.company !== entry.company ||
    parameters.host !== entry.host ||
    parameters.site !== entry.site ||
    JSON.stringify(parameters.filter) !==
      JSON.stringify(entry.filter ?? null) ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Workday scope')
  return entry
}
