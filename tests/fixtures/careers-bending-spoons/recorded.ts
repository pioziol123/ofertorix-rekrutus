import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Bending Spoons' careers page
 * `https://jobs.bendingspoons.com/` on 2026-12-06.
 *
 * Each page is kept as one JSON string, so formatting the repository leaves
 * the recorded HTML as it is.
 *
 * - `page.json` (`page`): the page answered with HTTP 200, trimmed. The page
 *   is built by Next.js, whose data is the JSON block `__NEXT_DATA__`; its
 *   list `props.pageProps.list` held 32 positions, every one with the
 *   status "active". Of the page's head only the charset and the title are
 *   kept, of its body only the data block, and of the list 8 positions, each
 *   whole as recorded and in the recorded order: offices only (one, two and
 *   three offices), offices with the United States as an extra remote
 *   country (two), contract types permanent, fixed term and internship, and
 *   the schedules full time and full and part time. Every other key of the
 *   data block stays as recorded, written as Next.js writes it.
 * - `other-pages.json` (`notFound`): the whole page answered with HTTP 404
 *   to an address of the site that does not exist (`/nope`), "404 | Bending
 *   Spoons".
 */
export type Position = Record<string, unknown> & {
  id: string
  jobTitle: string
  status: string
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/** The recorded careers page, trimmed. */
export const recordedPageHtml = (): string =>
  (JSON.parse(file('page.json')) as { page: string }).page

/** The recorded careers page answered as recorded (HTTP 200). */
export const recordedPage = (): Response => html(recordedPageHtml())

/**
 * The site's recorded answer to an address it does not have (HTTP 404).
 * The careers page itself was never seen missing; a test answering it with
 * this page builds that answer (ASSUMPTION(oferty-pracy-amk.28/ASM-1)).
 */
export const recordedNotFound = (): Response =>
  html(
    (JSON.parse(file('other-pages.json')) as { notFound: string }).notFound,
    404,
  )

const open = '<script id="__NEXT_DATA__" type="application/json">'

/** The data block of the recorded page, with where it stands. */
type PageData = { props: { pageProps: { list: unknown[] } } }

function dataBlock(): {
  page: string
  start: number
  end: number
  data: PageData
} {
  const page = recordedPageHtml()
  const start = page.indexOf(open) + open.length
  const end = page.indexOf('</script>', start)
  return {
    page,
    start,
    end,
    data: JSON.parse(page.slice(start, end)) as PageData,
  }
}

/** JSON written as Next.js writes its data block. */
const nextJson = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )

/** The positions of the recorded list, each as recorded. */
export function recordedPositions(): Position[] {
  return dataBlock().data.props.pageProps.list as Position[]
}

/** One recorded position by the start of its `id`. */
export function recordedPosition(id: string): Position {
  const position = recordedPositions().find((p) => p.id.startsWith(id))
  if (!position) throw new Error(`No position ${id} in page.json`)
  return position
}

/**
 * The recorded page with its list holding the given positions instead of
 * the recorded ones; every other part stays as recorded.
 */
export function pageWith(positions: readonly unknown[]): Response {
  const { page, start, end, data } = dataBlock()
  data.props.pageProps.list = [...positions]
  return html(page.slice(0, start) + nextJson(data) + page.slice(end))
}

/** The recorded page stripped of its data block. */
export function pageWithoutData(): Response {
  const { page, start, end } = dataBlock()
  const from = start - open.length
  const to = end + '</script>'.length
  return html(page.slice(0, from) + page.slice(to))
}

/**
 * A position built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases the recorded page does
 * not show (ASSUMPTION(oferty-pracy-amk.28/ASM-1)).
 */
export function builtPosition(
  base: Position,
  changes: Record<string, unknown>,
): Position {
  const position = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    position.filter(([, value]) => value !== undefined),
  ) as Position
}

/**
 * A fetch answering Bending Spoons' careers page with `answer`; every other
 * address answers the recorded 404 page. Every request is recorded.
 */
export function bendingSpoonsSite(answer: () => Response) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (url.href === 'https://jobs.bendingspoons.com/') return answer()
    return recordedNotFound()
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
