import {
  companySourceId,
  type HiBobCompanySource,
} from '../../../domain/company-sources.ts'
import {
  createCompanyListRequest,
  createCompanyListTally,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { translateHiBobAd } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list HiBob does not know (CL-R10). */
export const hibobListNotFound = 'Company list not found on HiBob'

export const unexpectedShape = 'HiBob response has an unexpected shape'

/**
 * The statuses with which HiBob answers a list it does not know: 401 (an
 * HTML page) to a careers host no company has, and 404 `{"message":"Could
 * not find resource"}` to some others (both recorded on 2026-12-06).
 */
// ASSUMPTION(oferty-pracy-amk.19/ASM-4): 404 is a missing list too, beside
// the design's 401.
const missingListStatuses = new Set([401, 404])

/** One label of a host name: letters, digits and inner hyphens. */
const hostLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

/** The company's careers host on HiBob, `<company>.careers.hibob.com` (HB-R01). */
export function hibobOrigin(company: string): URL {
  if (!hostLabel.test(company))
    throw new ConnectorError('Invalid HiBob company identifier')
  return new URL(`https://${company.toLowerCase()}.careers.hibob.com`)
}

/**
 * The read of one company list: every ad with its description and sections
 * in one request without paging. HiBob applies no filter (CL-R04).
 */
export const hibobListUrl = (company: string): URL =>
  new URL('/api/job-ad', hibobOrigin(company))

/** The ad's page on HiBob, `https://<company>.careers.hibob.com/jobs/<id>`. */
export const hibobAdUrl = (company: string, id: string): string =>
  new URL(`/jobs/${encodeURIComponent(id)}`, hibobOrigin(company)).href

/**
 * One company list on HiBob (HB). Ignores the scope a request carries, so
 * every sync of the list is the same scope (CL-R04); the schedule requests
 * it and a complete sync marks absent ads unavailable (CL-R05, CL-R06). The
 * list is read with the company's identifier both in the host and in the
 * `companyIdentifier` header. A JSON object whose `jobAdDetails` is empty is
 * the empty list, a complete sync with no ads (CL-R09); HTTP 401 or 404 is
 * the missing list (CL-R10). Any other status, or a body without the array
 * `jobAdDetails`, ends the fetch with a connector error. The request limits
 * are those of every company list (CL-R11).
 */
export function createHiBobConnector(
  entry: HiBobCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('HiBob', transport)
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
      const response = await request(
        hibobListUrl(company),
        {
          headers: { accept: 'application/json', companyIdentifier: company },
        },
        signal,
      )
      if (missingListStatuses.has(response.status))
        throw new ConnectorError(hibobListNotFound)
      if (response.status !== 200)
        throw new ConnectorError(`HiBob HTTP ${response.status}`)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        parseBody(response.body).map((ad) =>
          translateHiBobAd(ad, entry.companyName, (id) =>
            hibobAdUrl(company, id),
          ),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/**
 * The ads of the body, a JSON object with the array `jobAdDetails`;
 * anything else is an unexpected shape.
 */
function parseBody(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  const ads =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).jobAdDetails
      : undefined
  if (!Array.isArray(ads)) throw new ConnectorError(unexpectedShape)
  return ads
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: HiBobCompanySource,
): string {
  if (
    parameters.service !== 'hibob' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid HiBob scope')
  return entry.company
}
