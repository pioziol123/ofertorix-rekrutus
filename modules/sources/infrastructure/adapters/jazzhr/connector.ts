import {
  companySourceId,
  type JazzHrCompanySource,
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
  readJazzHrAd,
  readJazzHrList,
  translateJazzHrAd,
  translateJazzHrListing,
} from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list JazzHR does not know (CL-R10). */
export const jazzHrListNotFound = 'Company list not found on JazzHR'

const unexpectedAdShape = 'JazzHR ad page has an unexpected shape'

/** The company's own JazzHR address, `<company>.applytojob.com` (JZ-R01). */
export function jazzHrOrigin(company: string): URL {
  const origin = new URL('https://applytojob.com')
  origin.hostname = `${company}.applytojob.com`
  if (origin.hostname !== `${company.toLowerCase()}.applytojob.com`)
    throw new ConnectorError('Invalid JazzHR company identifier')
  return origin
}

/** The list page of one company, every ad on one page without paging. */
export const jazzHrListUrl = (company: string): URL =>
  new URL('/apply', jazzHrOrigin(company))

/**
 * One company list on JazzHR (JZ). JazzHR has no public data feed, so the
 * connector reads the public job pages: the list page, then the page of
 * each valid ad of it one after another, handing read ads over in batches
 * (JZ-R03). It ignores the scope a request carries, so every sync of the
 * list is the same scope (CL-R04); the schedule requests it and a complete
 * sync marks absent ads unavailable (CL-R05, CL-R06). A failed read of an
 * ad page (any answer but 200, e.g. the 410 of an ad gone, or a page
 * without the ad's header and description) skips that ad and makes the
 * sync incomplete (CL-R08); any other failure of a read (repeated network
 * errors or timeouts, a body over the limit, a `Retry-After` beyond the
 * helper's limit) ends the fetch with a connector error. Redirects are not
 * followed: the list answered by a redirect off the company's own address,
 * as JazzHR sends an unknown company to its page for job seekers, is a
 * missing list (JZ-R04, CL-R10). The request limits are those of every
 * company list (CL-R11).
 */
export function createJazzHrConnector(
  entry: JazzHrCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('JazzHR', transport)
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
      const origin = jazzHrOrigin(company)
      const listUrl = jazzHrListUrl(company)
      const response = await get(listUrl, signal)
      if (response.status >= 300 && response.status < 400) {
        if (redirectsAway(listUrl, response.headers.get('location')))
          throw new ConnectorError(jazzHrListNotFound)
        throw new ConnectorError(`JazzHR HTTP ${response.status}`)
      }
      if (!response.ok)
        throw new ConnectorError(`JazzHR HTTP ${response.status}`)
      const listed = readJazzHrList(response.body.toString('utf8'), origin).map(
        (listing) => translateJazzHrListing(listing, origin, entry.companyName),
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listed,
        async (ad, signal) => {
          if (typeof ad.url !== 'string')
            throw new AdReadFailedError('JazzHR ad without a link')
          const read = await get(new URL(ad.url), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`JazzHR ad HTTP ${read.status}`)
          const page = readJazzHrAd(read.body.toString('utf8'))
          if (!page) throw new AdReadFailedError(unexpectedAdShape)
          return translateJazzHrAd(ad, page)
        },
        tally,
        onBatch,
        signal,
      )
      return tally.result()
    },
  }
}

/**
 * Whether a redirect leads off the company's own address, as JazzHR answers
 * a company it does not know (to its page for job seekers). A redirect
 * without a readable target does not lead off it, so it is an unexpected
 * status.
 */
function redirectsAway(from: URL, location: string | null): boolean {
  if (!location) return false
  try {
    return new URL(location, from).hostname !== from.hostname
  } catch {
    return false
  }
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: JazzHrCompanySource,
): string {
  if (
    parameters.service !== 'jazzhr' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid JazzHR scope')
  return entry.company
}
