import { readFileSync } from 'node:fs'

/**
 * Lists recorded from Gem's public job board read
 * (`https://api.gem.com/job_board/v0/{board}/job_posts/`) on 2026-12-05,
 * each post whole as Gem gave it.
 *
 * - `rootly` (a list of GM-R01): four of Rootly's 12 posts. 4015886007 and
 *   am9icG9zdDqhPNZtTUa_W4iNRcpCa-DV hybrid in Toronto with the office
 *   "Toronto (Hybrid)"; am9icG9zdDo6WGY8F_J0F1hLFOVgkEKU remote in South
 *   Korea; am9icG9zdDoOj567N2lALN5zfES0Lp2h remote in the United States
 *   with the office "Bay Area".
 * - `theburntapp-com` (a list of GM-R01): Burnt's whole list of four posts,
 *   each `in_office`, one of them an internship (`intern`).
 * - `careers`: three of the seven posts of the board `careers`, two remote
 *   and one `in_office`.
 * - `test`: the board `test`, an empty list, the whole body.
 * - `not-found.json`: the 404 answer to a board Gem does not know.
 */
export type RecordedList = 'rootly' | 'theburntapp-com' | 'careers' | 'test'

export type Post = Record<string, unknown> & { id: string; title: string }

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The posts of a recorded list, a JSON array as Gem gives it. */
export const recordedPosts = (name: RecordedList): Post[] =>
  JSON.parse(file(`${name}.json`))

/** One recorded post of a list by its id. */
export function recordedPost(name: RecordedList, id: string): Post {
  const post = recordedPosts(name).find((p) => p.id === id)
  if (!post) throw new Error(`No post ${id} in ${name}`)
  return post
}

export const recordedNotFound = (): Response =>
  new Response(file('not-found.json'), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  })

/** A recorded list answered whole, as Gem gave it. */
export const recordedResponse = (name: RecordedList) => () =>
  new Response(file(`${name}.json`), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

/**
 * A post built from a recorded one with the given fields replaced, or left
 * out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.15/ASM-1)).
 */
export function builtPost(base: Post, changes: Record<string, unknown>): Post {
  const post = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    post.filter(([, value]) => value !== undefined),
  ) as Post
}

const prefix = '/job_board/v0/'

/**
 * A fetch answering Gem's read of the job posts of each board from
 * `boards`, keyed by the board. Every request is recorded; a board not
 * given answers Gem's recorded 404. A list of posts is answered as Gem's
 * body, a JSON array.
 */
export function gemService(
  boards: Record<string, readonly Post[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const path = url.pathname
    const board =
      url.hostname === 'api.gem.com' &&
      path.startsWith(prefix) &&
      path.endsWith('/job_posts/')
        ? decodeURIComponent(path.slice(prefix.length, -'/job_posts/'.length))
        : undefined
    const answer =
      board !== undefined && Object.hasOwn(boards, board)
        ? boards[board]
        : undefined
    if (answer === undefined) return recordedNotFound()
    if (typeof answer === 'function') return answer()
    return Response.json(answer)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
