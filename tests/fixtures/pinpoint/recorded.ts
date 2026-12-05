import { readFileSync } from 'node:fs'

/**
 * Lists recorded from Pinpoint's public list of postings
 * (`https://{board}.pinpointhq.com/postings.json`) on 2026-12-05, each
 * posting whole as Pinpoint gave it.
 *
 * - `tabby` (the list of PP-R01): eight of Tabby's 51 postings. 454116 on
 *   site with a salary shown to candidates (SAR 6000–7500 a month), a
 *   closing date and an empty benefits section with an empty heading;
 *   196855 on site with the salary hidden and a closing date; 577092
 *   hybrid, the salary hidden; 599110 and 603447 remote, two postings of
 *   one job (job 599031) for the locations "Remote" and "Remote/Serbia";
 *   615879 remote with the salary marked shown but no amounts; 541833 on
 *   site without benefits (null); 619381 remote.
 * - `pod-point`: two of Pod Point's 18 postings, each with a yearly salary
 *   in GBP shown to candidates, one remote and one hybrid.
 * - `kraken`: the whole list of four postings of the board `kraken`, one of
 *   them, 458351, without a work mode (`workplace_type` null).
 * - `acme`: the whole list of three postings of the board `acme`.
 * - `zego`: an empty list, the whole body.
 * - `not-found.html`: the 404 page of a board Pinpoint does not know.
 */
export type RecordedList = 'tabby' | 'pod-point' | 'kraken' | 'acme' | 'zego'

export type Posting = Record<string, unknown> & { id: string; title: string }

/** The recorded body as Pinpoint gives it, `{ data }`. */
export function recordedBody(name: RecordedList): { data: Posting[] } {
  return JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  )
}

/** The postings of a recorded list. */
export const recordedPostings = (name: RecordedList): Posting[] =>
  recordedBody(name).data

/** One recorded posting of a list by its id. */
export function recordedPosting(name: RecordedList, id: string): Posting {
  const posting = recordedPostings(name).find((p) => p.id === id)
  if (!posting) throw new Error(`No posting ${id} in ${name}`)
  return posting
}

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.html', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } },
  )

/** A recorded list answered whole, as Pinpoint gave it. */
export const recordedResponse = (name: RecordedList) => () =>
  new Response(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )

/**
 * A posting built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.14/ASM-1)).
 */
export function builtPosting(
  base: Posting,
  changes: Record<string, unknown>,
): Posting {
  const posting = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    posting.filter(([, value]) => value !== undefined),
  ) as Posting
}

/**
 * A fetch answering Pinpoint's list of postings of each board from
 * `boards`, keyed by the board. Every request is recorded; a board not
 * given answers Pinpoint's 404 page. A list of postings is answered in
 * Pinpoint's body, `{ data }`.
 */
export function pinpointService(
  boards: Record<string, readonly Posting[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const board = url.hostname.endsWith('.pinpointhq.com')
      ? url.hostname.slice(0, -'.pinpointhq.com'.length)
      : undefined
    const answer =
      board !== undefined && url.pathname === '/postings.json'
        ? boards[board]
        : undefined
    if (answer === undefined) return recordedNotFound()
    if (typeof answer === 'function') return answer()
    return Response.json({ data: answer })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
