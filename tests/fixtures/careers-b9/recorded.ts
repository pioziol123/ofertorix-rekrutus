import { readFileSync } from 'node:fs'

/**
 * Pages recorded from B9's careers page `https://bnine.com/careers` and its
 * ad pages on 2026-12-06, trimmed: of each page's head only the charset and
 * the title are kept, and of its body only the `main` element, without its
 * scripts, styles and inline icons; the site's menus and footer are left
 * out. The rest of each page is kept as recorded. Each page is kept as one
 * JSON string, so formatting the repository leaves the recorded HTML as it
 * is.
 *
 * - `b9.json`: the careers page (`list`), answered with HTTP 200, whose
 *   `h2` "Open positions" is followed by a `ul` of six items: five link to
 *   an ad page `/careers/{slug}` with an `h3` title and a `p` teaser, and
 *   one, "Credit Risk Analyst – B9 Advance℠", shows a title and a teaser
 *   without a link; and the page of each linked ad (`ads`), keyed by its
 *   slug, each answered with HTTP 200. Each ad page has its `h1`, its
 *   sections (a `section` opening with an `h2`: four to six, e.g. "Key
 *   qualifications", "What we offer"), then the call to apply under the
 *   `h2` "Interested?", whose e-mail links Cloudflare writes differently in
 *   every answer, and the `h2` "Other openings" linking the other ads. Two
 *   ad pages also give a location ("Remote (USA)", "Remote / U.S.") in a
 *   list of terms under the `h1`.
 * - `other-pages.json`: the site's 404 page "Page not found — B9"
 *   (`notFound`), answered to `/careers/support-engineer/x`, and the answer
 *   to an ad the site does not have (`adNotFound`,
 *   `/careers/no-such-position-xyz`): HTTP 302 to `/careers` with an empty
 *   body. Unknown addresses outside `/careers/` were answered with
 *   Cloudflare's 403 page.
 */
export type RecordedPages = {
  list: string
  ads: Record<string, string>
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded careers page and ad pages, trimmed. */
export const recordedPages = (): RecordedPages => JSON.parse(file('b9.json'))

type OtherPages = {
  notFound: string
  adNotFound: { status: number; location: string }
}

const otherPages = (): OtherPages => JSON.parse(file('other-pages.json'))

export const html = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/**
 * The site's recorded 404 page. The careers page itself was never seen
 * missing; a test answering it with this page builds that answer
 * (ASSUMPTION(oferty-pracy-amk.31/ASM-1)).
 */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** The site's recorded answer to an ad it does not have: 302 to the list. */
export const recordedAdNotFound = (): Response => {
  const { status, location } = otherPages().adNotFound
  return new Response(null, { status, headers: { location } })
}

/** Where the list of the section "Open positions" starts and ends. */
function listBounds(page: string): { start: number; end: number } {
  const heading = page.indexOf('Open positions</h2>')
  const open = page.indexOf('<ul', heading)
  const start = page.indexOf('>', open) + 1
  return { start, end: page.indexOf('</ul>', start) }
}

/** The items of the section "Open positions", each as recorded. */
export const itemsOf = (page: string): string[] => {
  const { start, end } = listBounds(page)
  return [...page.slice(start, end).matchAll(/<li>[\s\S]*?<\/li>/g)].map(
    (m) => m[0],
  )
}

/** The slug of an item's link. */
export const slugOf = (item: string): string =>
  /href="\/careers\/([^"]+)"/.exec(item)![1]!

/** The title of an item, as its `h3` shows it. */
export const titleOf = (item: string): string =>
  /<h3[^>]*>([^<]*)</.exec(item)![1]!.trim()

/**
 * A careers page holding the given items: the recorded page with the items
 * of its list replaced. With recorded items only, it is the recorded page
 * trimmed to them; with none, or with an item built from a recorded one, it
 * is a built page (ASSUMPTION(oferty-pracy-amk.31/ASM-1)).
 */
export function listPage(items: readonly string[]): string {
  const page = recordedPages().list
  const { start, end } = listBounds(page)
  return `${page.slice(0, start)} ${items.join('')} ${page.slice(end)}`
}

/**
 * The recorded careers page whose heading "Open positions" reads otherwise,
 * as a changed layout would give it (ASSUMPTION(oferty-pracy-amk.31/ASM-1)).
 */
export function pageWithoutHeading(): string {
  const page = recordedPages().list
  const changed = page.replace('>Open positions</h2>', '>Join us</h2>')
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * An item built from a recorded one (ASSUMPTION(oferty-pracy-amk.31/ASM-1)):
 * with another slug or title, or without its title or link.
 */
export function builtItem(
  base: string,
  changes: {
    slug?: string
    title?: string
    withoutTitle?: boolean
    withoutLink?: boolean
  },
): string {
  let item = base
  if (changes.slug !== undefined)
    item = item.replace(
      /href="\/careers\/[^"]+"/,
      `href="/careers/${changes.slug}"`,
    )
  if (changes.title !== undefined)
    item = item.replace(
      /(<h3[^>]*>)[^<]*/,
      (_, open: string) => `${open}${escape(changes.title!)}`,
    )
  if (changes.withoutTitle) item = item.replace(/<h3[^>]*>[^<]*<\/h3>/, '')
  if (changes.withoutLink) item = item.replace(/\s+href="[^"]*"/, '')
  if (item === base) throw new Error('nothing changed')
  return item
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.31/ASM-1)):
 * with text put at the start of its first section, or without its `h1`.
 */
export function builtAdPage(
  base: string,
  changes: { firstSectionStart?: string; withoutH1?: boolean },
): string {
  let page = base
  if (changes.firstSectionStart !== undefined)
    page = page.replace(
      /(<section[^>]*>\s*<h2[^>]*>[^<]*<\/h2>)/,
      (open: string) => `${open}${changes.firstSectionStart}`,
    )
  if (changes.withoutH1) page = page.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, '')
  if (page === base) throw new Error('nothing changed')
  return page
}

const escape = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

/** What the site answers to the careers page and to each ad page. */
export type SiteAnswer = {
  /** The careers page, or the items it holds (see `listPage`), or a response. */
  list: string | readonly string[] | (() => Response)
  /** The page of each ad by its slug, or a response to it. */
  ads: Record<string, string | (() => Response | Promise<Response>)>
}

/**
 * A fetch answering B9's careers page and ad pages. Every request is
 * recorded. An ad without a page answers as the site answers an ad it does
 * not have (302 to the list).
 */
export function b9Site(answer: () => SiteAnswer) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('B9 redirects must not be followed')
    if (url.origin !== 'https://bnine.com' || url.search)
      throw new Error(`unexpected request ${url.href}`)
    const site = answer()
    if (url.pathname === '/careers') {
      const { list } = site
      if (typeof list === 'function') return list()
      return html(typeof list === 'string' ? list : listPage(list))
    }
    const slug = /^\/careers\/([^/]+)$/.exec(url.pathname)?.[1]
    if (slug === undefined) throw new Error(`unexpected request ${url.href}`)
    const page = site.ads[slug]
    if (page === undefined) return recordedAdNotFound()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
