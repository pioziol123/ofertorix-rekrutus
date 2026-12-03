import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Greenhouse's public job board read on 2026-12-03
 * and trimmed: each keeps the chosen posts of its board with the
 * description, escaped as HTML entities as Greenhouse gives it, shortened
 * at a paragraph end, and `meta.total` set to the number of posts kept.
 *
 * - `mozilla`: two posts of one job (one `internal_job_id`) for Germany and
 *   the United Kingdom, without pay ranges, and a post with two pay ranges.
 * - `fundraiseup-usa`: a post whose `company_name` is "Fundraise Up - USA",
 *   whose link leads to the company's own careers page, with one pay range
 *   and a pay range also in the company's own `metadata`.
 * - `chainguard`: a remote post whose description limits it to the United
 *   States ("Location: US Only").
 * - `sesolabor`: the whole board, seven posts, one of them "General
 *   Application".
 * - `sourcegraph91`: the post "Join our Talent Community to learn about
 *   future job opportunities!".
 * - `remotecom`: an empty board, the whole body.
 * - `not-found.json`: the 404 body of a board that does not exist.
 */
export type RecordedBoard =
  | 'mozilla'
  | 'fundraiseup-usa'
  | 'chainguard'
  | 'sesolabor'
  | 'sourcegraph91'
  | 'remotecom'

export type Post = Record<string, unknown> & { id: number; title: string }

export function recordedBoard(name: RecordedBoard): Post[] {
  return recordedBody(name).jobs
}

/** The recorded body as Greenhouse gives it, `{ jobs, meta: { total } }`. */
export function recordedBody(name: RecordedBoard): {
  jobs: Post[]
  meta: { total: number }
} {
  return JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  )
}

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.json', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'application/json' } },
  )

/**
 * A post built from a recorded one with the given fields replaced, for cases
 * no recorded board shows (ASSUMPTION(oferty-pracy-amk.3/ASM-1)).
 */
export function builtPost(base: Post, changes: Record<string, unknown>): Post {
  const post = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    post.filter(([, value]) => value !== undefined),
  ) as Post
}

/**
 * A fetch answering Greenhouse's read of each board from `boards`, keyed by
 * the board identifier. Every request is recorded; a board not given
 * answers 404 as Greenhouse does. A list of posts is answered in
 * Greenhouse's body, `{ jobs, meta: { total } }`.
 */
export function greenhouseService(
  boards: Record<string, Post[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const board = decodeURIComponent(
      url.pathname.replace(/^\/v1\/boards\//, '').replace(/\/jobs$/, ''),
    )
    const answer = boards[board]
    if (answer === undefined) return recordedNotFound()
    return typeof answer === 'function'
      ? answer()
      : Response.json({ jobs: answer, meta: { total: answer.length } })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
