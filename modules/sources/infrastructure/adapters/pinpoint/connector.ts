import {
  companySourceId,
  type PinpointCompanySource,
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
import { translatePinpointPosting } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a board Pinpoint does not know (CL-R10). */
export const pinpointListNotFound = 'Company list not found on Pinpoint'

export const unexpectedShape = 'Pinpoint response has an unexpected shape'

/** The company's own Pinpoint address, `<company>.pinpointhq.com` (PP-R01). */
export function pinpointOrigin(company: string): URL {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(company))
    throw new ConnectorError('Invalid Pinpoint company identifier')
  return new URL(`https://${company.toLowerCase()}.pinpointhq.com`)
}

/**
 * The read of one company list: every posting of the board with its
 * description and sections, in one request without paging. Not the list of
 * jobs, which misses postings. No Pinpoint list has a filter (CL-R04).
 */
export const pinpointListUrl = (company: string): URL =>
  new URL('/postings.json', pinpointOrigin(company))

/**
 * One company list on Pinpoint (PP). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). Each posting is its own ad, also one of several postings of one
 * job (PP-R03). An object whose `data` holds no posting is the empty list
 * (CL-R09), HTTP 404 is a missing board (CL-R10), and any other status or
 * a body that is not an object with the array `data` ends the fetch with a
 * connector error. The request limits are those of every company list
 * (CL-R11).
 */
export function createPinpointConnector(
  entry: PinpointCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Pinpoint', transport)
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
      const origin = pinpointOrigin(company)
      const response = await request(
        pinpointListUrl(company),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(pinpointListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Pinpoint HTTP ${response.status}`)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        parseBody(response.body).map((posting) =>
          translatePinpointPosting(posting, origin, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/**
 * The postings of the body, a JSON object with the array `data`; anything
 * else is an unexpected shape.
 */
function parseBody(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  const data =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).data
      : undefined
  if (!Array.isArray(data)) throw new ConnectorError(unexpectedShape)
  return data
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: PinpointCompanySource,
): string {
  if (
    parameters.service !== 'pinpoint' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Pinpoint scope')
  return entry.company
}
