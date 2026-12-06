import {
  companySourceId,
  type LuccaCompanySource,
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
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  readLuccaAd,
  readLuccaList,
  translateLuccaAd,
  translateLuccaListing,
} from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list Lucca does not know (CL-R10). */
export const luccaListNotFound = 'Company list not found on Lucca'

const unexpectedShape = 'Lucca page has an unexpected shape'

/** Lucca's public job board, on which every company has its own page. */
export const luccaOrigin = new URL('https://jobs.world.luccasoftware.com')

/** The list page of one company, every ad on one page without paging. */
export function luccaListUrl(company: string): URL {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(company))
    throw new ConnectorError('Invalid Lucca company identifier')
  return new URL(`/${company}`, luccaOrigin)
}

/**
 * One company list on Lucca (LC). Lucca has no public data feed for a
 * company, so the connector reads its public job board pages: the list
 * page, then the page of each valid ad of it one after another, handing
 * read ads over in batches (LC-R03); an entry whose title says it is not a
 * job ad, such as Tremau's spontaneous application, is not read (CL-R13).
 * It ignores the scope a request carries, so every sync of the list is the
 * same scope (CL-R04); the schedule requests it and a complete sync marks
 * absent ads unavailable (CL-R05, CL-R06). A failed read of an ad page (any
 * answer but 200, e.g. Lucca's 404 of an ad it does not have, or a page
 * without the ad's title) skips that ad and makes the sync incomplete
 * (CL-R08); any other failure of a read (repeated network errors or
 * timeouts, a body over the limit, a `Retry-After` beyond the helper's
 * limit) ends the fetch with a connector error, as the shared separate read
 * does (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). A list page answered with
 * HTTP 404 is a missing list (CL-R10); a list without entries is the empty
 * list (CL-R09), and a 200 page without the list is an unexpected shape.
 * Redirects are not followed. The request limits are those of every company
 * list (CL-R11).
 */
export function createLuccaConnector(
  entry: LuccaCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Lucca', transport)
  const get = (url: URL, signal: AbortSignal) =>
    request(
      url,
      { headers: { accept: 'text/html' }, redirect: 'manual' },
      signal,
    )
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const company = readCompany(parameters, entry)
      const response = await get(luccaListUrl(company), signal)
      if (response.status === 404) throw new ConnectorError(luccaListNotFound)
      if (response.status !== 200)
        throw new ConnectorError(`Lucca HTTP ${response.status}`)
      const listings = readLuccaList(
        response.body.toString('utf8'),
        luccaOrigin,
      )
      if (listings === null) throw new ConnectorError(unexpectedShape)
      const listed = listings.map((listing) =>
        translateLuccaListing(listing, entry.companyName),
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listed,
        async (ad, signal) => {
          if (typeof ad.url !== 'string')
            throw new AdReadFailedError('Lucca ad without a link')
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without the ad's title are failed reads that skip
          // the ad; the HTTP helper's own errors (no answer after the
          // retries, a body over 20 MB, a `Retry-After` beyond its limit)
          // end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          const read = await get(new URL(ad.url), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`Lucca ad HTTP ${read.status}`)
          const page = readLuccaAd(read.body.toString('utf8'))
          if (!page)
            throw new AdReadFailedError('Lucca ad page without its title')
          return translateLuccaAd(ad, page)
        },
        tally,
        onBatch,
        signal,
      )
      return tally.result()
    },
  }
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: LuccaCompanySource,
): string {
  if (
    parameters.service !== 'lucca' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Lucca scope')
  return entry.company
}
