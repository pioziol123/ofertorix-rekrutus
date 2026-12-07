import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Scalable Solutions' careers page
 * `https://scalablesolutions.io/careers/vacancies` on 2026-12-07.
 *
 * Each page is kept as one JSON string, so formatting the repository leaves
 * the recorded HTML as it is.
 *
 * - `page.json` (`page`): the page answered with HTTP 200, trimmed. The page
 *   is built by Astro; its list is the Astro island of the component
 *   `JobListing`, whose `props` attribute holds the vacancies in Astro's
 *   `[type, value]` encoding, HTML-escaped. Of the page's head only the
 *   charset and the title are kept, of its body only that island, whole as
 *   recorded: its five vacancies, each with its full content, in the
 *   recorded order (locations "Remote", "Remote/Tbilisi" and
 *   "Remote / Tbilisi"; experience "Middle", "Lead" and "Junior+").
 * - `other-pages.json` (`notFound`): the whole page answered with HTTP 404
 *   to an address of the site that does not exist
 *   (`/careers/vacancies-nope`).
 */
export type Vacancy = Record<string, unknown> & {
  documentId: string
  name: string
  slug: string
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
 * this page builds that answer (ASSUMPTION(oferty-pracy-amk.32/ASM-1)).
 */
export const recordedNotFound = (): Response =>
  html(
    (JSON.parse(file('other-pages.json')) as { notFound: string }).notFound,
    404,
  )

/** Where the island's props stand in the recorded page. */
function propsAttribute(): {
  page: string
  start: number
  end: number
  props: { vacancies: [1, [0, unknown][]] } & Record<string, unknown>
} {
  const page = recordedPageHtml()
  const island = page.indexOf('component-export="JobListing"')
  const open = ' props="'
  const start = page.indexOf(open, island) + open.length
  const end = page.indexOf('"', start)
  return {
    page,
    start,
    end,
    props: JSON.parse(unescapeAttribute(page.slice(start, end))),
  }
}

const unescapeAttribute = (value: string): string =>
  value.replace(
    /&(quot|#39|lt|gt|amp);/g,
    (_, name: string) =>
      ({ quot: '"', '#39': "'", lt: '<', gt: '>', amp: '&' })[name]!,
  )

/** Text written into an attribute as Astro writes it. */
const escapeAttribute = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/** A value in Astro's `[type, value]` encoding of island props. */
function encodeAstro(value: unknown): unknown {
  if (Array.isArray(value)) return [1, value.map(encodeAstro)]
  if (value && typeof value === 'object')
    return [
      0,
      Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, encodeAstro(item)]),
      ),
    ]
  return [0, value]
}

/** A value decoded from Astro's encoding, for the tests' expectations. */
function decodeAstro(encoded: unknown): unknown {
  const [type, value] = encoded as [number, unknown]
  if (type === 1) return (value as unknown[]).map(decodeAstro)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, decodeAstro(item)]),
    )
  return value
}

/** The vacancies of the recorded page, each decoded as recorded. */
export function recordedVacancies(): Vacancy[] {
  return decodeAstro(propsAttribute().props.vacancies) as Vacancy[]
}

/** One recorded vacancy by its `slug`. */
export function recordedVacancy(slug: string): Vacancy {
  const vacancy = recordedVacancies().find((v) => v.slug === slug)
  if (!vacancy) throw new Error(`No vacancy ${slug} in page.json`)
  return vacancy
}

/**
 * The recorded page with its island's props holding the given vacancies
 * instead of the recorded ones, encoded as Astro encodes them; every other
 * part stays as recorded. A vacancy given already encoded (an array) is
 * written as it is.
 */
export function pageWith(vacancies: readonly unknown[]): Response {
  const { page, start, end, props } = propsAttribute()
  props.vacancies = [
    1,
    vacancies.map((v) => (Array.isArray(v) ? v : encodeAstro(v))),
  ] as never
  return html(
    page.slice(0, start) +
      escapeAttribute(JSON.stringify(props)) +
      page.slice(end),
  )
}

/**
 * The recorded page with its island's props attribute holding `props`, a
 * JSON text written as given, in place of the recorded props; every other
 * part stays as recorded (ASSUMPTION(oferty-pracy-amk.32/ASM-1)).
 */
export function pageWithProps(props: string): Response {
  const { page, start, end } = propsAttribute()
  return html(page.slice(0, start) + escapeAttribute(props) + page.slice(end))
}

/**
 * The recorded page with its island's component renamed, so it holds no
 * `JobListing` island (ASSUMPTION(oferty-pracy-amk.32/ASM-1)).
 */
export function pageWithComponent(name: string): Response {
  return html(
    recordedPageHtml().replace(
      'component-export="JobListing"',
      `component-export="${name}"`,
    ),
  )
}

/**
 * A recorded vacancy encoded as Astro encodes it, with the given fields
 * replaced by values given already encoded, for values the recorded page
 * does not show (ASSUMPTION(oferty-pracy-amk.32/ASM-1)).
 */
export function encodedVacancy(
  base: Vacancy,
  encodedChanges: Record<string, unknown>,
): [0, Record<string, unknown>] {
  const [, fields] = encodeAstro(base) as [0, Record<string, unknown>]
  return [0, { ...fields, ...encodedChanges }]
}

/** The recorded page with its `JobListing` island removed (CC-AC04). */
export function pageWithoutIsland(): Response {
  const page = recordedPageHtml()
  const from = page.indexOf('<astro-island')
  const close = '</astro-island>'
  const to = page.indexOf(close, from) + close.length
  return html(page.slice(0, from) + page.slice(to))
}

/**
 * A vacancy built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases the recorded page does
 * not show (ASSUMPTION(oferty-pracy-amk.32/ASM-1)).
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

/** The careers page's address. */
export const careersPageUrl = 'https://scalablesolutions.io/careers/vacancies'

/**
 * A fetch answering Scalable Solutions' careers page with `answer`; every
 * other address answers the recorded 404 page. Every request is recorded.
 */
export function scalableSolutionsSite(answer: () => Response) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (url.href === careersPageUrl) return answer()
    return recordedNotFound()
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
