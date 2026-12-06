import { readFileSync } from 'node:fs'
import {
  findElement,
  findElements,
} from '../../../modules/sources/infrastructure/adapters/company-list/page.ts'

/**
 * Pages recorded from the job portal remocate, `https://www.remocate.app`,
 * on 2026-12-06 and trimmed:
 *
 * - `sitemap.xml`: the list of all ad pages, `/sitemaps/jobs.xml` (2 672
 *   entries), trimmed to the entries of the 35 ads whose pages are recorded;
 *   each entry as recorded.
 * - `categories.json`: category pages answered with HTTP 200 at
 *   `/?category=<category>&page=<n>`, each trimmed to the page's title and
 *   the section that counts the jobs found and lists them, with its paging
 *   links. `development-15` is page 15 of development, whole: 20 ads, among
 *   them "Talent pool: Benchling Expert", which is not a job ad.
 *   `development-50`, `qa-5` and `manager-21` are the last page of each
 *   category (19, 13 and 19 ads), each trimmed to its first five ads.
 *   development held 999 ads in 50 pages, QA 93 in 5, manager 419 in 21; no
 *   ad was listed in two categories.
 * - `ads.json`: the page of each ad of those category pages, by its slug,
 *   answered with HTTP 200 at `/jobs/<slug>`, trimmed to its title and its
 *   JSON-LD blocks (`Organization`, `JobPosting`, `BreadcrumbList`) as
 *   recorded.
 * - `other-pages.json`, each without its scripts and styles: `notFound`,
 *   remocate's 404 page answered to the first page of a category it does not
 *   have (`/?category=nosuchcat&page=1`); `pastTheEnd`, the 404 page
 *   answered to page 6 of QA, past its end; `emptyList`, the page answered
 *   with HTTP 200 and "0 jobs found" to QA searched for a word no ad holds
 *   (`/?category=qa&q=zzzqqqxx`), trimmed as the category pages; and
 *   `adNotFound`, the 404 page of an ad remocate does not have.
 */
export const remocate = 'https://www.remocate.app'

const read = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

export type RecordedCategoryPage =
  'development-15' | 'development-50' | 'qa-5' | 'manager-21'

type OtherPage = 'notFound' | 'pastTheEnd' | 'emptyList' | 'adNotFound'

/** The recorded sitemap, trimmed to the entries of the recorded ads. */
export const recordedSitemap = (): string => read('sitemap.xml')

/** A recorded category page. */
export const recordedCategoryPage = (page: RecordedCategoryPage): string =>
  (JSON.parse(read('categories.json')) as Record<string, string>)[page]!

/** The recorded page of each ad, by its slug. */
export const recordedAds = (): Record<string, string> =>
  JSON.parse(read('ads.json'))

const otherPages = (): Record<OtherPage, string> =>
  JSON.parse(read('other-pages.json'))

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/** remocate's 404 page of a category it does not have. */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** remocate's 404 page of a category page past the end. */
export const recordedPastTheEnd = (): Response =>
  html(otherPages().pastTheEnd, 404)

/** remocate's 404 page of an ad it does not have. */
export const recordedAdNotFound = (): Response =>
  html(otherPages().adNotFound, 404)

/** remocate's page of a list without ads ("0 jobs found"). */
export const recordedEmptyList = (): string => otherPages().emptyList

/** The slugs a category page lists, in its order. */
export const slugsOf = (page: string): string[] =>
  [...page.matchAll(/href="\/jobs\/([^"]+)"/g)].map((m) => m[1]!)

const isCard = (element: {
  name: string
  attributes: Record<string, string>
}) => element.name === 'div' && element.attributes.class === 'relative'

/** Every recorded ad card of the category pages, by its slug. */
const cards = (): Map<string, string> => {
  const found = new Map<string, string>()
  for (const page of [
    'development-15',
    'development-50',
    'qa-5',
    'manager-21',
  ] as const)
    for (const card of findElements(recordedCategoryPage(page), isCard)) {
      const [slug] = slugsOf(card.inner)
      if (slug) found.set(slug, `<div class="relative">${card.inner}</div>`)
    }
  return found
}

/**
 * A category page listing the given ads, each as its recorded card: the
 * recorded page `base` with its list replaced. With the recorded ads of
 * `base` in their order, or a part of them from the start, it is the
 * recorded page trimmed; with an ad repeated or an ad of another category's
 * page it is a built page (ASSUMPTION(oferty-pracy-amk.23/ASM-1)).
 */
export function categoryPage(
  slugs: readonly string[],
  base: RecordedCategoryPage,
): string {
  const page = recordedCategoryPage(base)
  const list = findElement(
    page,
    (element) =>
      element.name === 'div' && element.attributes.class === 'space-y-3',
  )!
  const all = cards()
  const listed = slugs.map((slug) => {
    const card = all.get(slug)
    if (!card) throw new Error(`no recorded card of ${slug}`)
    return card
  })
  return page.replace(list.inner, listed.join(''))
}

/**
 * A category page with the number of jobs it counts replaced
 * (ASSUMPTION(oferty-pracy-amk.23/ASM-1)).
 */
export function withJobsFound(page: string, total: number): string {
  const count =
    /(<span class="font-medium text-slate-700">)[\d,]+(<\/span> <!-- -->jobs)/
  if (!count.test(page)) throw new Error('no count of jobs found')
  return page.replace(count, `$1${total}$2`)
}

/** The `JobPosting` script of a recorded ad page, as recorded, and its block. */
function postingScript(page: string): {
  script: string
  posting: Record<string, unknown>
} {
  for (const [script, json] of page.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  )) {
    const block = JSON.parse(json!) as Record<string, unknown>
    if (block['@type'] === 'JobPosting') return { script, posting: block }
  }
  throw new Error('no JobPosting')
}

/** The `JobPosting` block of a recorded ad page. */
export const postingOf = (page: string): Record<string, unknown> =>
  postingScript(page).posting

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.23/ASM-1)):
 * its `JobPosting` block with fields replaced (a field given `undefined` is
 * left out), or without the block.
 */
export function builtAdPage(
  base: string,
  changes: Record<string, unknown> | 'withoutPosting',
): string {
  const { script: original, posting } = postingScript(base)
  if (changes === 'withoutPosting') return base.replace(original, '')
  // A field given `undefined` is left out by the JSON text.
  const built = { ...posting, ...changes }
  return base.replace(
    original,
    `<script type="application/ld+json">${JSON.stringify(built)}</script>`,
  )
}

/** The recorded `lastmod` of each ad of the sitemap, by its slug. */
export const sitemapMarks = (xml = recordedSitemap()): Record<string, string> =>
  Object.fromEntries(
    [
      ...xml.matchAll(
        /<loc>https:\/\/www\.remocate\.app\/jobs\/([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g,
      ),
    ].map((m) => [m[1]!, m[2]!]),
  )

/**
 * The recorded sitemap with entries changed: an ad given a date gets it as
 * its `lastmod`, an ad given null is left out
 * (ASSUMPTION(oferty-pracy-amk.23/ASM-1)).
 */
export function builtSitemap(changes: Record<string, string | null>): string {
  let xml = recordedSitemap()
  for (const [slug, lastmod] of Object.entries(changes)) {
    const entry = new RegExp(
      `<url><loc>https://www\\.remocate\\.app/jobs/${slug}</loc><lastmod>[^<]*</lastmod></url>\\n?`,
    )
    if (!entry.test(xml)) throw new Error(`no sitemap entry of ${slug}`)
    xml = xml.replace(
      entry,
      lastmod === null
        ? ''
        : `<url><loc>${remocate}/jobs/${slug}</loc><lastmod>${lastmod}</lastmod></url>\n`,
    )
  }
  return xml
}

type Answer = string | (() => Response | Promise<Response>)

/**
 * What remocate answers: the sitemap, the pages of each category from the
 * first (a page past them answers remocate's recorded 404 page past the
 * end), and the page of each ad by its slug (an ad without one answers
 * remocate's 404 of an ad it does not have).
 */
export type RemocateAnswers = {
  sitemap: Answer
  categories: Record<'development' | 'qa' | 'manager', readonly Answer[]>
  ads: Record<string, Answer>
}

const answer = (value: Answer, contentType = 'text/html; charset=utf-8') =>
  typeof value === 'function'
    ? value()
    : new Response(value, {
        status: 200,
        headers: { 'content-type': contentType },
      })

/**
 * A fetch answering remocate's sitemap, category pages and ad pages from
 * `answers`. Every request is recorded. Redirects must not be followed.
 */
export function remocateService(answers: RemocateAnswers) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('remocate redirects must not be followed')
    if (url.origin !== remocate)
      throw new Error(`unexpected request ${url.href}`)
    if (url.pathname === '/sitemaps/jobs.xml')
      return answer(answers.sitemap, 'application/xml')
    if (url.pathname === '/') {
      const category = url.searchParams.get('category')
      const page = Number(url.searchParams.get('page'))
      if (
        [...url.searchParams.keys()].sort().join() !== 'category,page' ||
        !Number.isInteger(page) ||
        page < 1
      )
        throw new Error(`unexpected request ${url.href}`)
      const pages =
        answers.categories[category as keyof RemocateAnswers['categories']]
      if (!pages) return recordedNotFound()
      const found = pages[page - 1]
      return found === undefined ? recordedPastTheEnd() : answer(found)
    }
    const slug = /^\/jobs\/([^/]+)$/.exec(url.pathname)?.[1]
    if (slug === undefined) throw new Error(`unexpected request ${url.href}`)
    const page = answers.ads[slug]
    return page === undefined ? recordedAdNotFound() : answer(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/** The address of a category page as the connector requests it. */
export const categoryUrl = (category: string, page: number) =>
  `${remocate}/?category=${category}&page=${page}`

/** The address of an ad's page. */
export const adUrl = (slug: string) => `${remocate}/jobs/${slug}`
