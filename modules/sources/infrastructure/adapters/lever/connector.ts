import {
  companySourceId,
  type LeverCompanySource,
} from '../../../domain/company-sources.ts'
import { createCompanyListTally } from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { createHttpRequest, type Clock } from '../http-request.ts'
import { translateLeverPosting } from './translate.ts'

/** The transport a Lever connector uses; tests inject recorded answers. */
export type LeverTransport = {
  fetch?: typeof fetch
  clock?: Clock
  sleep?: (ms: number) => Promise<unknown>
}

const adapterVersion = 1
const hosts = { us: 'api.lever.co', eu: 'api.eu.lever.co' } as const

export const leverTimeoutMs = 30_000
export const leverMaxBytes = 20 * 1024 * 1024

/** The message stored with a sync of a list Lever does not know (CL-R10). */
export const leverListNotFound = 'Company list not found on Lever'

/**
 * The read of one company list: the whole list in one request, without
 * paging, in the list's region, with its filter as parameters of the read.
 * ASSUMPTION(oferty-pracy-amk.1/ASM-2): the filter's parameters are added
 * to the query of the read.
 */
export function leverListUrl(parameters: LeverParameters): URL {
  const url = new URL(
    `https://${hosts[parameters.region]}/v0/postings/${encodeURIComponent(parameters.company)}`,
  )
  url.searchParams.set('mode', 'json')
  for (const [key, value] of Object.entries(parameters.filter ?? {}))
    url.searchParams.append(key, value)
  return url
}

type LeverParameters = Pick<LeverCompanySource, 'company' | 'region' | 'filter'>

/**
 * One company list on Lever (L1). Ignores the scope a request carries, so
 * every sync of the list is the same scope (CL-R04); the schedule requests
 * it and a complete sync marks absent ads unavailable (CL-R05, CL-R06).
 * HTTP 404 is a missing list (CL-R10); a temporary failure is retried
 * twice, each request waits at most 30 s and a body over 20 MB fails the
 * sync (CL-R11).
 */
export function createLeverConnector(
  entry: LeverCompanySource,
  transport: LeverTransport = {},
): SourceConnector {
  const request = createHttpRequest({
    label: 'Lever',
    timeoutMs: leverTimeoutMs,
    retries: 2,
    maxBytes: leverMaxBytes,
    ...transport,
  })
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      region: entry.region,
      ...(entry.filter ? { filter: { ...entry.filter } } : {}),
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const read = readParameters(parameters, entry)
      const response = await request(
        leverListUrl(read),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404) throw new ConnectorError(leverListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Lever HTTP ${response.status}`)
      const postings = parseBody(response.body)
      const tally = createCompanyListTally({ filtered: !!read.filter })
      const ads = tally.take(
        postings.map((posting) =>
          translateLeverPosting(posting, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const unexpectedShape = 'Lever response has an unexpected shape'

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

/** The scope fixed at the request, checked to belong to this list. */
function readParameters(
  parameters: ScopeParameters,
  entry: LeverCompanySource,
): LeverParameters {
  const { service, company, region, filter } = parameters
  const filterValid =
    filter === undefined ||
    (!!filter &&
      typeof filter === 'object' &&
      Object.values(filter).every((value) => typeof value === 'string'))
  if (
    service !== 'lever' ||
    company !== entry.company ||
    (region !== 'us' && region !== 'eu') ||
    !filterValid ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Lever scope')
  return {
    company,
    region,
    ...(filter ? { filter: filter as Record<string, string> } : {}),
  }
}
