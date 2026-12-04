import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Workable's public widget read
 * (`/api/v1/widget/accounts/{board}?details=true`) on 2026-12-04, each the
 * whole body of its board, with each description shortened at a paragraph
 * end where noted.
 *
 * - `brandbastion`: nine rows of two jobs, one in three rows (United States,
 *   Canada, London) and one in six rows; the second with an empty
 *   `employment_type` and `experience`. Descriptions shortened.
 * - `feeldco`: two of Feeld's six jobs, whole descriptions with the
 *   requirements under "About you:", one `Contract` and one `Full-time`.
 * - `huggingface`: the whole board, nine rows, one of them "Wild Card".
 *   Descriptions shortened.
 * - `thesoul-publishing-1`: the whole board, one "Spontaneous Application",
 *   the account named "TheSoul Group". Description shortened.
 * - `infiterra`, `doist`: empty boards.
 * - `not-found.txt`: the 404 body of a board that does not exist.
 *
 * Every recorded row has `telecommuting` true.
 */
export type RecordedBoard =
  | 'brandbastion'
  | 'feeldco'
  | 'huggingface'
  | 'thesoul-publishing-1'
  | 'infiterra'
  | 'doist'

export type Row = Record<string, unknown> & {
  shortcode: string
  title: string
}

/** The recorded body as Workable gives it, `{ name, description, jobs }`. */
export function recordedBody(name: RecordedBoard): {
  name: string
  description: string
  jobs: Row[]
} {
  return JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  )
}

export const recordedRows = (name: RecordedBoard): Row[] =>
  recordedBody(name).jobs

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.txt', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } },
  )

/**
 * A row built from a recorded one with the given fields replaced, or left
 * out where the value is undefined, for cases no recorded board shows
 * (ASSUMPTION(oferty-pracy-amk.6/ASM-1)).
 */
export function builtRow(base: Row, changes: Record<string, unknown>): Row {
  const row = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    row.filter(([, value]) => value !== undefined),
  ) as Row
}

/**
 * A fetch answering Workable's read of each board from `boards`, keyed by
 * the board identifier. Every request is recorded; a board not given
 * answers 404 as Workable does. A list of rows is answered in Workable's
 * body, `{ name, description, jobs }`.
 */
export function workableService(
  boards: Record<string, Row[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const board = decodeURIComponent(
      url.pathname.replace(/^\/api\/v1\/widget\/accounts\//, ''),
    )
    const answer = url.host === 'apply.workable.com' ? boards[board] : undefined
    if (answer === undefined) return recordedNotFound()
    return typeof answer === 'function'
      ? answer()
      : Response.json({ name: board, description: '', jobs: answer })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/** A recorded body answered whole, as one response. */
export const recordedResponse = (name: RecordedBoard) => () =>
  Response.json(recordedBody(name))
