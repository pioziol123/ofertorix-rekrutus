import {
  companySourceId,
  type GemCompanySource,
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
import { translateGemPost } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a board Gem does not know (CL-R10). */
export const gemListNotFound = 'Company list not found on Gem'

export const unexpectedShape = 'Gem response has an unexpected shape'

/**
 * The read of one company list: every job post of the board with its
 * description, in one request without paging, the board URL-encoded as one
 * path segment. No Gem list has a filter (CL-R04).
 */
export function gemListUrl(board: string): URL {
  if (!board.trim() || board === '.' || board === '..')
    throw new ConnectorError('Invalid Gem board identifier')
  return new URL(
    `https://api.gem.com/job_board/v0/${encodeURIComponent(board)}/job_posts/`,
  )
}

/**
 * One company list on Gem (GM). Ignores the scope a request carries, so
 * every sync of the list is the same scope (CL-R04); the schedule requests
 * it and a complete sync marks absent ads unavailable (CL-R05, CL-R06). An
 * empty array is the empty list (CL-R09), HTTP 404 is a missing board
 * (CL-R10), and any other status or a body that is not a JSON array ends
 * the fetch with a connector error. The request limits are those of every
 * company list (CL-R11).
 */
export function createGemConnector(
  entry: GemCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Gem', transport)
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
        gemListUrl(board),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404) throw new ConnectorError(gemListNotFound)
      if (!response.ok) throw new ConnectorError(`Gem HTTP ${response.status}`)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        parseBody(response.body).map((post) =>
          translateGemPost(post, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/** The job posts of the body, a JSON array; anything else is an unexpected shape. */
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

/** The board fixed at the request, checked to belong to this list. */
function readBoard(
  parameters: ScopeParameters,
  entry: GemCompanySource,
): string {
  if (
    parameters.service !== 'gem' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Gem scope')
  return entry.company
}
