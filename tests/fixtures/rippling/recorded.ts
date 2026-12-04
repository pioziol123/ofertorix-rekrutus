import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Rippling's public job board read on 2026-12-04.
 * A board's file holds its list as Rippling gave it to
 * `?pageSize=1000`, and the read of each listed job, keyed by the job's
 * `id`, as Rippling gave it without `activeJobApplication` (the application
 * form), `applicationConfirmationTemplate`, `board` (the board's look, with
 * signed logo addresses) and `jsonLd`.
 *
 * - `prisma-careers`: two entries, "General Applications: Engineering" and
 *   "General Applications: Product", both remote (also read, for the record).
 * - `chess`: nine jobs, each remote in one location; the first entry's
 *   `name` ends in a space; one `TEMP` job, the others `SALARIED_FT`; no
 *   pay range. The file also holds the list read in pages of five
 *   (`pagesOfFive`, pages 0, 1 and 2: five entries, four, and none past the
 *   end, each answering `totalPages` 2 and `totalItems` 9) and the answer to
 *   a department the board does not have (`emptyDepartment`: no entries,
 *   `totalItems` 0, `totalPages` 0), the form of an empty list.
 * - `dub`: two jobs, one in the office and one hybrid.
 * - `highlight-careers`: two jobs, remote in the United States.
 * - `rippling`: Rippling's own board, trimmed to nine of its 417 jobs, with
 *   all 19 of their entries in the order listed (`items`) and the numbers of
 *   the whole list (`wholeList`); the jobs give an entry per location, in the
 *   office only, remote and in the office, hybrid and in the office, remote
 *   and hybrid, and hybrid only, the employment types `HOURLY_FT` and
 *   `CONTRACTOR`, and pay ranges: one, three, two identical but for their
 *   `location` label, and none.
 * - `board-not-found.json`: the 404 body of a board Rippling does not know.
 * - `ad-not-found.json`: the 404 body of a read of an unknown job.
 */
export type RecordedBoard =
  'prisma-careers' | 'chess' | 'dub' | 'highlight-careers'

export type Item = Record<string, unknown> & {
  id: string
  name: string
  locations: { name: string; workplaceType: string }[]
}

export type ListPage = {
  items: Item[]
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export type JobRead = Record<string, unknown> & {
  uuid: string
  name: string
  description: { company: string; role: string }
}

type BoardFile = {
  list: ListPage
  reads: Record<string, JobRead>
  pagesOfFive?: Record<string, ListPage>
  emptyDepartment?: ListPage
}

const json = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8'))

/** A board's recorded list, as Rippling gave it, with its reads. */
export const recordedBoard = (name: RecordedBoard): BoardFile =>
  json<BoardFile>(`${name}.json`)

/** Chess.com's list as Rippling gave it in pages of five, by page. */
export const recordedPagesOfFive = (): Record<string, ListPage> =>
  recordedBoard('chess').pagesOfFive!

/** Rippling's answer to a list that holds no entries. */
export const recordedEmptyList = (): ListPage =>
  recordedBoard('chess').emptyDepartment!

/** The recorded jobs of Rippling's own board: their entries and reads. */
export const recordedRipplingBoard = (): {
  items: Item[]
  reads: Record<string, JobRead>
} => json('rippling.json')

const recordedJson = (name: string, status: number) => (): Response =>
  new Response(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8'), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** Rippling's answer to a list request for a board it does not know. */
export const recordedBoardNotFound = recordedJson('board-not-found.json', 404)

/** Rippling's answer to the read of a job it does not know. */
export const recordedAdNotFound = recordedJson('ad-not-found.json', 404)

/**
 * A list entry built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.9/ASM-1)).
 */
export function builtItem(base: Item, changes: Record<string, unknown>): Item {
  return withChanges(base, changes) as Item
}

/**
 * The read of a job built from a recorded one with the given fields
 * replaced, or left out where the value is undefined
 * (ASSUMPTION(oferty-pracy-amk.9/ASM-1)).
 */
export function builtRead(
  base: JobRead,
  changes: Record<string, unknown>,
): JobRead {
  return withChanges(base, changes) as JobRead
}

function withChanges(
  base: Record<string, unknown>,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({ ...structuredClone(base), ...changes }).filter(
      ([, value]) => value !== undefined,
    ),
  )
}

/**
 * What a board answers. `items` are answered as one page, numbered 0, with
 * `totalItems` their number and `totalPages` 1, or 0 when there are none, as
 * Rippling answered Chess.com's empty department; a later page answers no
 * entries, as Rippling answers past the end. `pages` answers the list
 * request with the given page number instead (the first request, without a
 * number, is page 0: ASSUMPTION(oferty-pracy-amk.9/ASM-3)). A read missing from `reads` answers as an unknown job
 * does.
 */
export type BoardAnswer =
  | {
      items?: Item[]
      pages?: Record<number, ListPage | (() => Response)>
      reads: Record<string, JobRead | (() => Response)>
    }
  | (() => Response)

export type RipplingRequest = { url: string; method: string }

/**
 * A fetch answering Rippling's reads of each board from `boards`, keyed by
 * the board. Every request is recorded with its method. A board not given
 * answers as a board Rippling does not know.
 */
export function ripplingService(boards: Record<string, BoardAnswer>) {
  const requests: RipplingRequest[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const method = init?.method ?? 'GET'
    requests.push({ url: url.href, method })
    const match =
      /^\/platform\/api\/ats\/v2\/board\/([^/]+)\/jobs(?:\/([^/]+))?$/.exec(
        url.pathname,
      )
    if (url.origin !== 'https://api.rippling.com' || !match || method !== 'GET')
      throw new Error(`unexpected request ${method} ${url.href}`)
    const board = decodeURIComponent(match[1]!)
    const answer = boards[board]
    if (answer === undefined) return recordedBoardNotFound()
    if (match[2] === undefined) {
      if (typeof answer === 'function') return answer()
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): Rippling numbers pages from 0;
      // the first request, without a number, is page 0.
      const page = Number(url.searchParams.get('page') ?? 0)
      const given = answer.pages?.[page]
      if (given !== undefined)
        return typeof given === 'function' ? given() : Response.json(given)
      const items = answer.items ?? []
      return Response.json({
        items: page === 0 ? items : [],
        page,
        pageSize: Number(url.searchParams.get('pageSize')),
        totalItems: items.length,
        totalPages: items.length ? 1 : 0,
      })
    }
    if (typeof answer === 'function')
      throw new Error(`unexpected request ${url.href}`)
    const read = answer.reads[decodeURIComponent(match[2])]
    if (read === undefined) return recordedAdNotFound()
    return typeof read === 'function' ? read() : Response.json(read)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
