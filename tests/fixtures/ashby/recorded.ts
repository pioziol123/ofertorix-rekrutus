import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Ashby's public job board read on 2026-12-03 and
 * trimmed: each keeps the chosen jobs of its board with the description
 * shortened at a paragraph end.
 *
 * - `clickhouse`: a remote job with three salary tiers (USD and EUR), equity
 *   components and nine other locations, and a remote job with `isRemote`
 *   null and no compensation.
 * - `aerovect`: a hybrid job Ashby also flags as remote.
 * - `xdof`: a job with no workplace type and no compensation.
 * - `sunday`: an office job with an hourly salary.
 * - `generalintuition-medal`: an office internship with a monthly salary.
 * - `temporal`: a remote job whose three tiers each hold equity, a salary
 *   and a bonus with values, two tiers with the same salary; and a job that
 *   repeats its main location among the other ones.
 * - `lance`: a contract with a salary paid once (`1 TIME`).
 * - `roompricegenie`: the whole board, five jobs and six talent pools.
 * - `raycast`: an empty board.
 * - `not-found.txt`: the 404 body of a board that does not exist.
 */
export type RecordedBoard =
  | 'clickhouse'
  | 'aerovect'
  | 'xdof'
  | 'sunday'
  | 'generalintuition-medal'
  | 'temporal'
  | 'lance'
  | 'roompricegenie'
  | 'raycast'

export type Job = Record<string, unknown> & { id: string; title: string }

export function recordedBoard(name: RecordedBoard): Job[] {
  const body = JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  ) as { jobs: Job[] }
  return body.jobs
}

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.txt', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } },
  )

/**
 * A job built from a recorded one with the given fields replaced, for cases
 * no recorded board shows (ASSUMPTION(oferty-pracy-amk.2/ASM-1)).
 */
export function builtJob(base: Job, changes: Record<string, unknown>): Job {
  const job = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    job.filter(([, value]) => value !== undefined),
  ) as Job
}

/**
 * A fetch answering Ashby's read of each board from `boards`, keyed by the
 * board name as the request carries it, e.g. `Applied Compute`. Every
 * request is recorded; a board not given answers 404 as Ashby does. A list
 * of jobs is answered in Ashby's body, `{ jobs, apiVersion }`.
 */
export function ashbyService(boards: Record<string, Job[] | (() => Response)>) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const board = decodeURIComponent(
      url.pathname.replace('/posting-api/job-board/', ''),
    )
    const answer = boards[board]
    if (answer === undefined) return recordedNotFound()
    return typeof answer === 'function'
      ? answer()
      : Response.json({ jobs: answer, apiVersion: '1' })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
