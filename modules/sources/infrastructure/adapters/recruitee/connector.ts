import {
  companySourceId,
  type RecruiteeCompanySource,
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
import { isTalentPoolOffer, translateRecruiteeOffer } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list Recruitee does not know (CL-R10). */
export const recruiteeListNotFound = 'Company list not found on Recruitee'

/**
 * The read of one company list on its careers host: every published offer
 * with its content, in one request without paging. No Recruitee list has a
 * filter (CL-R04).
 */
export function recruiteeListUrl(host: string): URL {
  const url = new URL('https://recruitee.com/api/offers/')
  url.hostname = host
  if (url.hostname !== host.toLowerCase())
    throw new ConnectorError('Invalid Recruitee host')
  return url
}

/**
 * One company list on Recruitee (RC). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). An offer tagged "talentpool" is skipped as not a job ad, as is
 * one whose title says so (RC-R03, CL-R13). HTTP 404 is a missing list
 * (CL-R10); the request limits are those of every company list (CL-R11).
 */
export function createRecruiteeConnector(
  entry: RecruiteeCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Recruitee', transport)
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      host: entry.host,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const host = readHost(parameters, entry)
      const response = await request(
        recruiteeListUrl(host),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(recruiteeListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Recruitee HTTP ${response.status}`)
      const offers = parseBody(response.body)
      const tally = createCompanyListTally({
        filtered: false,
        isNotJobAd: (ad) => isTalentPoolOffer(ad.sourceRecord),
      })
      const ads = tally.take(
        offers.map((offer) =>
          translateRecruiteeOffer(offer, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const unexpectedShape = 'Recruitee response has an unexpected shape'

/**
 * The body is a JSON object with the array `offers`; anything else is an
 * unexpected shape.
 */
function parseBody(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  const offers =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).offers
      : undefined
  if (!Array.isArray(offers)) throw new ConnectorError(unexpectedShape)
  return offers
}

/** The host fixed at the request, checked to belong to this list. */
function readHost(
  parameters: ScopeParameters,
  entry: RecruiteeCompanySource,
): string {
  if (
    parameters.service !== 'recruitee' ||
    parameters.company !== entry.company ||
    parameters.host !== entry.host ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Recruitee scope')
  return entry.host
}
