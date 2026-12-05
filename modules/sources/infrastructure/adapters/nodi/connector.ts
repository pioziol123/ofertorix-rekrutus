import {
  companySourceId,
  type NodiCompanySource,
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
import { translateNodiOffer } from './translate.ts'

const adapterVersion = 1

export const unexpectedShape = 'Nodi response has an unexpected shape'

/**
 * The read of one company list: every active job offer of the company with
 * its description, in one request without paging, the company URL-encoded
 * as one path segment. No Nodi list has a filter (CL-R04).
 */
export function nodiListUrl(company: string): URL {
  if (!company.trim() || company === '.' || company === '..')
    throw new ConnectorError('Invalid Nodi company identifier')
  return new URL(
    `https://api.nodi.global/job-offers/active/company/${encodeURIComponent(company)}`,
  )
}

/**
 * One company list on Nodi (ND). Ignores the scope a request carries, so
 * every sync of the list is the same scope (CL-R04); the schedule requests
 * it and a complete sync marks absent ads unavailable (CL-R05, CL-R06).
 * Nodi answers an unknown company exactly as a company without ads, HTTP
 * 200 with an empty array, so a missing list is not recognisable: an empty
 * array is the empty list, a complete sync with no ads (ND-R03, CL-R09).
 * Any status other than 200 or a body that is not a JSON array ends the
 * fetch with a connector error. The request limits are those of every
 * company list (CL-R11).
 */
export function createNodiConnector(
  entry: NodiCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Nodi', transport)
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
        nodiListUrl(company),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status !== 200)
        throw new ConnectorError(`Nodi HTTP ${response.status}`)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        parseBody(response.body).map((offer) =>
          translateNodiOffer(offer, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/** The job offers of the body, a JSON array; anything else is an unexpected shape. */
function parseBody(body: Buffer): unknown[] {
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
  entry: NodiCompanySource,
): string {
  if (
    parameters.service !== 'nodi' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Nodi scope')
  return entry.company
}
