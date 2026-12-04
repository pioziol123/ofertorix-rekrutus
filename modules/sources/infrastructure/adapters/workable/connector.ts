import { setTimeout as delay } from 'node:timers/promises'
import {
  companySourceId,
  type WorkableCompanySource,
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
import { createWorkablePacing, type WorkablePacing } from './pacing.ts'
import { groupWorkableRows, translateWorkableJob } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a board Workable does not know (CL-R10). */
export const workableListNotFound = 'Company list not found on Workable'

/**
 * The read of one company list: every job of the board with its
 * description, in one request without paging. Every board is read on this
 * one address. No Workable list has a filter (CL-R04).
 */
export function workableListUrl(board: string): URL {
  const url = new URL(
    `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(board)}`,
  )
  url.searchParams.set('details', 'true')
  return url
}

/**
 * One company list on Workable (WK). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). Workable lists a job once per location; rows of one job are one
 * ad with the locations of all of them, not repeated ads (WK-R03). Every
 * request, a retry included, first passes the Workable gate shared by the
 * lists of the process (WK-R04). HTTP 404 is a missing board (CL-R10); the
 * request limits are those of every company list (CL-R11).
 */
export function createWorkableConnector(
  entry: WorkableCompanySource,
  transport: CompanyListTransport = {},
  pacing: WorkablePacing = createWorkablePacing(transport),
): SourceConnector {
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
      const sleep = transport.sleep
      // The HTTP helper sleeps only before a retry; the retry then waits
      // for its turn at the gate too, after which its own timeout starts.
      const request = createCompanyListRequest('Workable', {
        ...transport,
        sleep: async (ms) => {
          await (sleep ? sleep(ms) : delay(ms))
          await pacing.wait(signal)
        },
      })
      await pacing.wait(signal)
      const response = await request(
        workableListUrl(board),
        { headers: { accept: 'application/json' } },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(workableListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Workable HTTP ${response.status}`)
      const rows = parseBody(response.body)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        groupWorkableRows(rows).map((job) =>
          translateWorkableJob(job, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const unexpectedShape = 'Workable response has an unexpected shape'

/**
 * The body is a JSON object with the array `jobs`, one row per job and
 * location; anything else is an unexpected shape.
 */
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
  entry: WorkableCompanySource,
): string {
  if (
    parameters.service !== 'workable' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Workable scope')
  return entry.company
}
