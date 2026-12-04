import {
  companySourceId,
  type BambooHrCompanySource,
} from '../../../domain/company-sources.ts'
import {
  createCompanyListRequest,
  AdReadFailedError,
  createCompanyListTally,
  readListedAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type AdContent,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { translateBambooHrAd, translateBambooHrListing } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list BambooHR does not know (CL-R10). */
export const bambooHrListNotFound = 'Company list not found on BambooHR'

/** The company's own BambooHR address, `<company>.bamboohr.com` (BH-R01). */
export function bambooHrOrigin(company: string): URL {
  const origin = new URL('https://bamboohr.com')
  origin.hostname = `${company}.bamboohr.com`
  if (origin.hostname !== `${company.toLowerCase()}.bamboohr.com`)
    throw new ConnectorError('Invalid BambooHR company identifier')
  return origin
}

/** The read of one company list, in one request without paging. */
export const bambooHrListUrl = (company: string): URL =>
  new URL('/careers/list', bambooHrOrigin(company))

/** The separate read of one ad of the list, the only one giving its content. */
export const bambooHrAdUrl = (company: string, id: string): URL =>
  new URL(`/careers/${encodeURIComponent(id)}/detail`, bambooHrOrigin(company))

/**
 * One company list on BambooHR (BH). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). It reads the list, then each valid ad of it one after another,
 * handing read ads over in batches (BH-R03). A failed read of an ad (a
 * non-200 answer after the helper's retries, or a body without
 * `result.jobOpening`) skips that ad and makes the sync incomplete
 * (CL-R08); any other failure of a read (repeated network errors or
 * timeouts, a body over the limit, a `Retry-After` beyond the helper's
 * limit) ends the fetch with a connector error. Redirects are not followed: the
 * list answered by a redirect off the company's own address is a missing
 * list (BH-R04, CL-R10). The request limits are those of every company
 * list (CL-R11).
 */
export function createBambooHrConnector(
  entry: BambooHrCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('BambooHR', transport)
  const get = (url: URL, signal: AbortSignal) =>
    request(
      url,
      { headers: { accept: 'application/json' }, redirect: 'manual' },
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
      const listUrl = bambooHrListUrl(company)
      const response = await get(listUrl, signal)
      if (response.status >= 300 && response.status < 400) {
        if (redirectsAway(listUrl, response.headers.get('location')))
          throw new ConnectorError(bambooHrListNotFound)
        throw new ConnectorError(`BambooHR HTTP ${response.status}`)
      }
      if (!response.ok)
        throw new ConnectorError(`BambooHR HTTP ${response.status}`)
      const listed = parseList(response.body).map((listing) =>
        translateBambooHrListing(listing, entry.companyName),
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listed,
        async (ad: AdContent, signal) => {
          const read = await get(bambooHrAdUrl(company, ad.jobOfferKey), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`BambooHR ad HTTP ${read.status}`)
          const content = translateBambooHrAd(ad, parseJson(read.body))
          if (!content) throw new AdReadFailedError(unexpectedAdShape)
          return content
        },
        tally,
        onBatch,
        signal,
      )
      return tally.result()
    },
  }
}

const unexpectedShape = 'BambooHR response has an unexpected shape'
const unexpectedAdShape = 'BambooHR ad response has an unexpected shape'

/**
 * Whether a redirect leads off the company's own address, as BambooHR
 * answers a list it does not know (to its main site). A redirect without a
 * readable target does not lead off it, so it is an unexpected status.
 */
function redirectsAway(from: URL, location: string | null): boolean {
  if (!location) return false
  try {
    return new URL(location, from).hostname !== from.hostname
  } catch {
    return false
  }
}

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return undefined
  }
}

/**
 * The list body is `{ meta: { totalCount }, result: [] }` with a numeric
 * `totalCount`; anything else is an unexpected shape. The count is not
 * compared with the entries: completeness follows the shared rule alone.
 */
function parseList(body: Buffer): unknown[] {
  const value = parseJson(body)
  const object = isRecord(value) ? value : {}
  const meta = isRecord(object.meta) ? object.meta : {}
  if (
    !Array.isArray(object.result) ||
    typeof meta.totalCount !== 'number' ||
    !Number.isFinite(meta.totalCount)
  )
    throw new ConnectorError(unexpectedShape)
  return object.result
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: BambooHrCompanySource,
): string {
  if (
    parameters.service !== 'bamboohr' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid BambooHR scope')
  return entry.company
}
