import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Lever's public postings read on 2026-12-03 and
 * trimmed: `contentsquare`, `truv` (US region), `coinspaid` (EU region),
 * `1inch` (an empty list) and `not-found` (the 404 body of a board that
 * does not exist).
 */
export type RecordedList = 'contentsquare' | 'truv' | 'coinspaid' | '1inch'

export type Posting = Record<string, unknown> & { id: string; text: string }

export function recordedList(name: RecordedList): Posting[] {
  return JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  ) as Posting[]
}

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.json', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'application/json' } },
  )

/**
 * A posting built from a recorded one with the given fields replaced, for
 * cases no recorded list shows (ASSUMPTION(oferty-pracy-amk.1/ASM-1)).
 */
export function builtPosting(
  base: Posting,
  changes: Record<string, unknown>,
): Posting {
  const posting = { ...structuredClone(base), ...changes }
  for (const [key, value] of Object.entries(changes))
    if (value === undefined) delete posting[key]
  return posting as Posting
}

/**
 * A fetch answering Lever's read of each company list from `lists`, keyed
 * by `<region host>/<company>`, e.g. `api.lever.co/truv`. Every request is
 * recorded; a list not given answers 404 as Lever does.
 */
export function leverService(
  lists: Record<string, unknown[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const key = `${url.hostname}/${decodeURIComponent(url.pathname.replace('/v0/postings/', ''))}`
    const answer = lists[key]
    if (answer === undefined) return recordedNotFound()
    return typeof answer === 'function' ? answer() : Response.json(answer)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
