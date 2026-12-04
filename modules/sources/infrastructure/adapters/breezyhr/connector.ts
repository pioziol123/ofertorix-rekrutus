import {
  companySourceId,
  type BreezyHrCompanySource,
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
  readBreezyHrDescription,
  translateBreezyHrAd,
  translateBreezyHrListing,
} from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list Breezy HR does not know (CL-R10). */
export const breezyHrListNotFound = 'Company list not found on Breezy HR'

const unexpectedShape = 'Breezy HR response has an unexpected shape'

/** The company's own Breezy HR address, `<company>.breezy.hr` (BZ-R01). */
export function breezyHrOrigin(company: string): URL {
  const origin = new URL('https://breezy.hr')
  origin.hostname = `${company}.breezy.hr`
  if (origin.hostname !== `${company.toLowerCase()}.breezy.hr`)
    throw new ConnectorError('Invalid Breezy HR company identifier')
  return origin
}

/** The read of one company list, every ad in one request without paging. */
export const breezyHrListUrl = (company: string): URL =>
  new URL('/json', breezyHrOrigin(company))

/**
 * One company list on Breezy HR (BZ). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). It reads the list, a bare JSON array, then the page of each
 * valid ad of it one after another, handing read ads over in batches
 * (BZ-R03). A failed read of an ad page (a link off the company's own
 * address, an answer other than 200 after the helper's retries, e.g. the
 * redirect of an ad gone, or a page without a description) skips that ad
 * and makes the sync incomplete (CL-R08); any other failure of a read
 * (repeated network errors or timeouts, a body over the limit, a
 * `Retry-After` beyond the helper's limit) ends the fetch with a connector
 * error. The list answered with 404 is a missing list (CL-R10); an empty
 * array is the empty list (CL-R09). Redirects are not followed. The request
 * limits are those of every company list (CL-R11).
 */
export function createBreezyHrConnector(
  entry: BreezyHrCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Breezy HR', transport)
  const get = (url: URL, accept: string, signal: AbortSignal) =>
    request(url, { headers: { accept }, redirect: 'manual' }, signal)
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
      const origin = breezyHrOrigin(company)
      const response = await get(
        breezyHrListUrl(company),
        'application/json',
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(breezyHrListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Breezy HR HTTP ${response.status}`)
      const listed = parseList(response.body).map((listing) =>
        translateBreezyHrListing(listing, entry.companyName),
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listed,
        async (ad, signal) => {
          const page = adPage(ad.url, origin)
          const read = await get(page, 'text/html', signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`Breezy HR ad HTTP ${read.status}`)
          const description = readBreezyHrDescription(
            read.body.toString('utf8'),
          )
          if (description === null)
            throw new AdReadFailedError(
              'Breezy HR ad page without a description',
            )
          return translateBreezyHrAd(ad, description)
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
 * The page of an ad, from its `url`: only a secure link on the company's
 * own address is read; any other is a failed read of the ad.
 */
function adPage(url: unknown, origin: URL): URL {
  try {
    if (typeof url === 'string') {
      const page = new URL(url)
      if (page.protocol === 'https:' && page.hostname === origin.hostname)
        return page
    }
  } catch {
    // An unreadable link is a failed read as well.
  }
  throw new AdReadFailedError('Breezy HR ad link off the company address')
}

/** The list body is a bare JSON array; anything else is an unexpected shape. */
function parseList(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  if (!Array.isArray(value)) throw new ConnectorError(unexpectedShape)
  return value
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: BreezyHrCompanySource,
): string {
  if (
    parameters.service !== 'breezyhr' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Breezy HR scope')
  return entry.company
}
