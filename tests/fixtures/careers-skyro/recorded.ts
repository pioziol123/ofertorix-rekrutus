import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Skyro's careers page
 * `https://www.skyro.io/career-and-culture` on 2026-12-06.
 *
 * Each page is kept as one JSON string, so formatting the repository leaves
 * the recorded HTML as it is.
 *
 * - `page.json` (`page`): the page answered with HTTP 200, trimmed to its data. The
 *   page is built by Next.js, whose data arrives as flight rows in
 *   `self.__next_f.push([1, "…"])` scripts. Every element but those scripts
 *   is left out, and of the page's 150 rows only 43 are kept, each as
 *   recorded and in the recorded order: the row of the page's content
 *   holding the object with `anchorId` "open-roles" and its 40 vacancies
 *   (36 `Onsite`, 4 `Remote`), the two other rows naming "open-roles"
 *   without a `vacancies` array (the hero's link and the rendered list),
 *   and the 40 text chunks the vacancies' descriptions refer to. The kept
 *   rows are given in pushes of 20 000 characters, cut anywhere as the
 *   recorded pushes are.
 * - `other-pages.json` (`notFound`): the whole page answered with HTTP 404 to an address
 *   of the site that does not exist (`/career-and-culture-nope`), "404:
 *   This page could not be found."
 */
export type Vacancy = Record<string, unknown> & {
  documentId: string
  title: string
  description: string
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
 * Skyro's recorded answer to an address it does not have (HTTP 404). The
 * careers page itself was never seen missing; a test answering it with this
 * page builds that answer (ASSUMPTION(oferty-pracy-amk.27/ASM-1)).
 */
export const recordedNotFound = (): Response =>
  html(
    (JSON.parse(file('other-pages.json')) as { notFound: string }).notFound,
    404,
  )

type Row = { id: string; raw: string }

const pushPattern = /<script>self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g

/** The flight rows of a page, each as written in it. */
function rowsOf(page: string): Row[] {
  const flight = [...page.matchAll(pushPattern)]
    .map((m) => JSON.parse(m[1]!) as unknown[])
    .filter((pushed) => pushed[0] === 1)
    .map((pushed) => pushed[1] as string)
    .join('')
  const data = Buffer.from(flight, 'utf8')
  const rows: Row[] = []
  let at = 0
  while (at < data.length) {
    const colon = data.indexOf(0x3a, at)
    const id = data.subarray(at, colon).toString('utf8')
    let end: number
    if (data[colon + 1] === 0x54) {
      const comma = data.indexOf(0x2c, colon + 2)
      const length = Number.parseInt(
        data.subarray(colon + 2, comma).toString('utf8'),
        16,
      )
      end = comma + 1 + length
    } else {
      const lineEnd = data.indexOf(0x0a, colon)
      end = lineEnd < 0 ? data.length : lineEnd + 1
    }
    rows.push({ id, raw: data.subarray(at, end).toString('utf8') })
    at = end
  }
  return rows
}

/** A page holding the given rows, in pushes cut as the recorded ones. */
function pageOf(rows: readonly Row[]): string {
  const flight = rows.map((row) => row.raw).join('')
  const pushes: string[] = []
  for (let at = 0; at < flight.length; at += 20_000) {
    const part = JSON.stringify(flight.slice(at, at + 20_000))
      .replaceAll('<', '\\u003c')
      .replaceAll('>', '\\u003e')
    pushes.push(`<script>self.__next_f.push([1,${part}])</script>`)
  }
  const page = recordedPageHtml()
  const start = page.indexOf('<script>self.__next_f.push([1,')
  const end = page.lastIndexOf('</script>') + '</script>'.length
  return page.slice(0, start) + pushes.join('') + page.slice(end)
}

const textRow = (id: string, text: string): Row => ({
  id,
  raw: `${id}:T${Buffer.byteLength(text, 'utf8').toString(16)},${text}`,
})

const isList = (value: Record<string, unknown>) =>
  value.anchorId === 'open-roles' && Array.isArray(value.vacancies)

/** The open-roles object with a `vacancies` array inside a JSON value. */
function listIn(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object') return undefined
  if (!Array.isArray(value) && isList(value as Record<string, unknown>))
    return value as Record<string, unknown>
  for (const child of Object.values(value)) {
    const found = listIn(child)
    if (found) return found
  }
  return undefined
}

/** The row of the page's content, with its JSON value. */
function dataRow(rows: readonly Row[]): { index: number; value: unknown } {
  for (const [index, row] of rows.entries()) {
    if (!row.raw.includes('"open-roles","vacancies":[')) continue
    return { index, value: JSON.parse(row.raw.slice(row.id.length + 1)) }
  }
  throw new Error('No list of open roles in page.json')
}

const jsonRow = (id: string, value: unknown): Row => ({
  id,
  raw: `${id}:${JSON.stringify(value)}\n`,
})

/** The vacancies of the recorded list, each as recorded. */
export function recordedVacancies(): Vacancy[] {
  return listIn(dataRow(rowsOf(recordedPageHtml())).value)!
    .vacancies as Vacancy[]
}

/** One recorded vacancy by the start of its `documentId`. */
export function recordedVacancy(id: string): Vacancy {
  const vacancy = recordedVacancies().find((v) => v.documentId.startsWith(id))
  if (!vacancy) throw new Error(`No vacancy ${id} in page.json`)
  return vacancy
}

/** The recorded text a vacancy's description refers to. */
export function recordedDescription(vacancy: Vacancy): string {
  const id = vacancy.description.slice(1)
  const row = rowsOf(recordedPageHtml()).find((r) => r.id === id)!
  return row.raw.slice(row.raw.indexOf(',') + 1)
}

/**
 * The recorded page with its list of open roles holding the given
 * vacancies instead of the recorded ones, and with the given text chunks
 * added, keyed by their row id. Every other row stays as recorded. A
 * vacancy's description keeps referring to a recorded chunk unless it
 * names an added one.
 */
export function pageWith(
  vacancies: readonly unknown[],
  texts: Readonly<Record<string, string>> = {},
): Response {
  const rows = rowsOf(recordedPageHtml())
  const { index, value } = dataRow(rows)
  listIn(value)!.vacancies = vacancies
  const changed = [...rows]
  changed[index] = jsonRow(rows[index]!.id, value)
  changed.push(...Object.entries(texts).map(([id, text]) => textRow(id, text)))
  return html(pageOf(changed))
}

/**
 * The recorded page without the text chunk the description of the given
 * vacancy refers to; every other row stays as recorded.
 */
export function pageWithoutDescriptionOf(vacancy: Vacancy): Response {
  const id = vacancy.description.slice(1)
  return html(pageOf(rowsOf(recordedPageHtml()).filter((r) => r.id !== id)))
}

/**
 * The recorded page trimmed of the open-roles object: the content block
 * holding it is left out of the page's content, and the page's two other
 * rows naming "open-roles" without a `vacancies` array stay as recorded.
 */
export function pageWithoutOpenRoles(): Response {
  const rows = rowsOf(recordedPageHtml())
  const { index, value } = dataRow(rows)
  const without = (node: unknown): unknown => {
    if (Array.isArray(node))
      return node
        .filter((child) => !listIn(child) || !hasListAsBlock(child))
        .map(without)
    if (node && typeof node === 'object')
      return Object.fromEntries(
        Object.entries(node).map(([key, child]) => [key, without(child)]),
      )
    return node
  }
  const changed = [...rows]
  changed[index] = jsonRow(rows[index]!.id, without(value))
  return html(pageOf(changed))
}

/** Whether a content block's own props are the list of open roles. */
const hasListAsBlock = (block: unknown): boolean => {
  const props = (block as { props?: unknown } | null)?.props
  return (
    !!props &&
    typeof props === 'object' &&
    isList(props as Record<string, unknown>)
  )
}

/**
 * A vacancy built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases the recorded page does
 * not show (ASSUMPTION(oferty-pracy-amk.27/ASM-1)).
 */
export function builtVacancy(
  base: Vacancy,
  changes: Record<string, unknown>,
): Vacancy {
  const vacancy = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    vacancy.filter(([, value]) => value !== undefined),
  ) as Vacancy
}

/**
 * A fetch answering Skyro's careers page with `answer`; every other
 * address answers the recorded 404 page. Every request is recorded.
 */
export function skyroSite(answer: () => Response) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (url.href === 'https://www.skyro.io/career-and-culture') return answer()
    return recordedNotFound()
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
