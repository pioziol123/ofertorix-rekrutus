import {
  companySourceId,
  type GreenhouseCompanySource,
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
import { translateGreenhousePost } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a board Greenhouse does not know (CL-R10). */
export const greenhouseListNotFound = 'Company list not found on Greenhouse'

/**
 * The read of one company list: every post of the board with its content
 * and pay ranges, in one request without paging. Every board is read on
 * this one address. No Greenhouse list has a filter (CL-R04).
 */
export function greenhouseListUrl(board: string): URL {
  const url = new URL(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs`,
  )
  url.searchParams.set('content', 'true')
  url.searchParams.set('pay_transparency', 'true')
  return url
}

/**
 * One company list on Greenhouse (GH). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). HTTP 404 is a missing board (CL-R10); the request limits are
 * those of every company list (CL-R11).
 */
export function createGreenhouseConnector(
  entry: GreenhouseCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Greenhouse', transport)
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
        greenhouseListUrl(board),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(greenhouseListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Greenhouse HTTP ${response.status}`)
      const posts = parseBody(response.body)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        posts.map((post) => translateGreenhousePost(post, entry.companyName)),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const unexpectedShape = 'Greenhouse response has an unexpected shape'

/**
 * The body is a JSON object with the array `jobs` and a numeric
 * `meta.total`; anything else is an unexpected shape. The total is not
 * compared with the posts: completeness follows the shared rule alone.
 */
function parseBody(body: Buffer): unknown[] {
  let value: unknown
  try {
    value = JSON.parse(body.toString('utf8'))
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  const object =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const meta =
    object.meta &&
    typeof object.meta === 'object' &&
    !Array.isArray(object.meta)
      ? (object.meta as Record<string, unknown>)
      : {}
  const jobs = object.jobs
  if (
    !Array.isArray(jobs) ||
    typeof meta.total !== 'number' ||
    !Number.isFinite(meta.total)
  )
    throw new ConnectorError(unexpectedShape)
  return jobs
}

/** The board fixed at the request, checked to belong to this list. */
function readBoard(
  parameters: ScopeParameters,
  entry: GreenhouseCompanySource,
): string {
  if (
    parameters.service !== 'greenhouse' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Greenhouse scope')
  return entry.company
}
