import {
  companySourceId,
  type AshbyCompanySource,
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
import { translateAshbyJob } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a board Ashby does not know (CL-R10). */
export const ashbyListNotFound = 'Company list not found on Ashby'

/**
 * The read of one company list: the whole job board in one request, without
 * paging, with compensation. The board name is a path segment as written in
 * the entry; Ashby ignores its case. No Ashby list has a filter (CL-R04).
 */
export function ashbyListUrl(board: string): URL {
  const url = new URL(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}`,
  )
  url.searchParams.set('includeCompensation', 'true')
  return url
}

/**
 * One company list on Ashby (AS). Ignores the scope a request carries, so
 * every sync of the list is the same scope (CL-R04); the schedule requests
 * it and a complete sync marks absent ads unavailable (CL-R05, CL-R06).
 * HTTP 404 is a missing board (CL-R10); the request limits are those of
 * every company list (CL-R11).
 */
export function createAshbyConnector(
  entry: AshbyCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Ashby', transport)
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
      const board = readBoard(parameters, entry)
      const response = await request(
        ashbyListUrl(board),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404) throw new ConnectorError(ashbyListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Ashby HTTP ${response.status}`)
      const jobs = parseBody(response.body)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        jobs.map((job) => translateAshbyJob(job, entry.companyName)),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const unexpectedShape = 'Ashby response has an unexpected shape'

/** The body is a JSON object with the array `jobs`. */
function parseBody(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  const jobs =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).jobs
      : undefined
  if (!Array.isArray(jobs)) throw new ConnectorError(unexpectedShape)
  return jobs
}

/** The board fixed at the request, checked to belong to this list. */
function readBoard(
  parameters: ScopeParameters,
  entry: AshbyCompanySource,
): string {
  if (
    parameters.service !== 'ashby' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Ashby scope')
  return entry.company
}
