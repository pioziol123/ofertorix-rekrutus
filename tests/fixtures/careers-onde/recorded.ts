import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Onde's careers page `https://onde.app/careers` and its
 * ad pages on 2026-12-07, trimmed: of each page's head only the charset and
 * the title are kept, and of its body only the `main` element with the
 * sections the connector reads (the careers page's `careers-hiring`
 * section, which holds the list; each ad page's `vacancy-hero` and
 * `vacancy-description` sections; the not-found page's header), without
 * scripts, styles, inline icons and pictures. The rest of each kept section
 * is as recorded. Each page is kept as one JSON string, so formatting the
 * repository leaves the recorded HTML as it is.
 *
 * - `onde.json`: the careers page (`list`), answered with HTTP 200, whose
 *   `ul.vacancies` holds 3 items, each a link to `/careers/{slug}` with its
 *   title (`.vacancies__title`) and a tagline (`.vacancies__description`);
 *   and the page of each ad (`ads`), keyed by its slug, each answered with
 *   HTTP 200, with its `h1`, its tags ("Full-time" on two, "DevOps" and
 *   "Full-time" on the third) and its description block.
 * - `other-pages.json`: the whole page answered with HTTP 404 to an address
 *   of the site that does not exist (`notFound`, `/careers-nope`) and to an
 *   ad the site does not have (`adNotFound`, `/careers/no-such-vacancy-xyz`).
 */
export type RecordedPages = {
  list: string
  ads: Record<string, string>
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded careers page and ad pages, trimmed. */
export const recordedPages = (): RecordedPages => JSON.parse(file('onde.json'))

const otherPages = (): Record<'notFound' | 'adNotFound', string> =>
  JSON.parse(file('other-pages.json'))

export const html = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/**
 * The site's recorded answer to an address it does not have (HTTP 404).
 * The careers page itself was never seen missing; a test answering it with
 * this page builds that answer (ASSUMPTION(oferty-pracy-amk.33/ASM-1)).
 */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** The site's recorded answer to an ad it does not have (HTTP 404). */
export const recordedAdNotFound = (): Response =>
  html(otherPages().adNotFound, 404)

const itemPattern =
  /\s*<intersect\b[^>]*>\s*<li\b[\s\S]*?<\/li>\s*<\/intersect>/g

/** The items of a careers page's list, each as recorded. */
export const itemsOf = (page: string): string[] =>
  [...page.matchAll(itemPattern)].map((m) => m[0])

/** The slug of an item's link. */
export const slugOf = (item: string): string =>
  /href="\/careers\/([^"]+)"/.exec(item)![1]!

/**
 * The title of an item, as its title element shows it: the title the
 * connector stores (ASSUMPTION(oferty-pracy-amk.33/ASM-2)).
 */
export const titleOf = (item: string): string =>
  /class="vacancies__title[^"]*"\s*>([^<]*)</.exec(item)![1]!.trim()

/**
 * A careers page holding the given items: the recorded page with its items
 * replaced. With recorded items only, it is the recorded page trimmed to
 * them; with none, or with an item built from a recorded one, it is a built
 * page (ASSUMPTION(oferty-pracy-amk.33/ASM-1)).
 */
export function listPage(items: readonly string[]): string {
  const page = recordedPages().list
  const recorded = itemsOf(page)
  const start = page.indexOf(recorded[0]!)
  const last = recorded.at(-1)!
  const end = page.indexOf(last) + last.length
  return `${page.slice(0, start)}${items.join('')}${page.slice(end)}`
}

/**
 * The recorded careers page without its list `ul.vacancies`, as a changed
 * layout would give it (ASSUMPTION(oferty-pracy-amk.33/ASM-1)).
 */
export function pageWithoutList(): string {
  const page = listPage([])
  const changed = page.replace(
    /<ul\s+class="careers-hiring__items vacancies"[\s\S]*?<\/ul>/,
    '<div class="careers-hiring__items"></div>',
  )
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * The recorded careers page with its items' classes renamed
 * (ASSUMPTION(oferty-pracy-amk.33/ASM-1)), as a changed layout of the items
 * would give it: `renamed` names the classes to rename, each
 * `vacancies__…` class becoming `jobs__…`. The list `ul.vacancies` keeps
 * every recorded item.
 */
export function pageWithRenamedItems(
  renamed: readonly string[] = ['item', 'link-item', 'title', 'description'],
): string {
  const page = recordedPages().list
  let changed = page
  for (const name of renamed)
    changed = changed.replaceAll(
      new RegExp(`\\bvacancies__${name}\\b(?!-)`, 'g'),
      `jobs__${name}`,
    )
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * An item built from a recorded one (ASSUMPTION(oferty-pracy-amk.33/ASM-1)):
 * with its slug or title replaced, or without its title or its link.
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
      /(class="vacancies__title[^"]*"\s*>)[^<]*/,
      (_, open: string) => `${open}${escape(changes.title!)}`,
    )
  // ASSUMPTION(oferty-pracy-amk.33/ASM-2): removing the title element leaves the item without a
  // title, since the title is that element's text; the link's tagline stays.
  if (changes.withoutTitle)
    item = item.replace(/<h3\b[^>]*class="vacancies__title[\s\S]*?<\/h3>/, '')
  if (changes.withoutLink) item = item.replace(/\s+href="[^"]*"/, '')
  if (item === base) throw new Error('nothing changed')
  return item
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.33/ASM-1)):
 * with text put before its description, or without its `h1` or its
 * description block.
 */
export function builtAdPage(
  base: string,
  changes: {
    descriptionStart?: string
    withoutTitle?: boolean
    withoutDescription?: boolean
  },
): string {
  let page = base
  if (changes.descriptionStart !== undefined)
    page = page.replace(
      /(class="vacancy-description__content[^"]*"\s*>)/,
      (open: string) => `${open}${changes.descriptionStart}`,
    )
  if (changes.withoutTitle) page = page.replace(/<h1\b[\s\S]*?<\/h1>/, '')
  if (changes.withoutDescription)
    page = page.replace(
      /<div\s+itemprop="employerOverview"\s+class="vacancy-description__content[\s\S]*?<\/div>\s*(?=<\/section>)/,
      '',
    )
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
 * A fetch answering Onde's careers page and ad pages. Every request is
 * recorded. An ad without a page answers as the site answers an ad it does
 * not have (404).
 */
export function ondeSite(answer: () => SiteAnswer) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('Onde redirects must not be followed')
    if (url.origin !== 'https://onde.app' || url.search)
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
