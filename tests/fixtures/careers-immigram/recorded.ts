import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Immigram's careers page
 * `https://www.immigram.io/career` and its ad pages on 2026-12-07, trimmed:
 * of each page's head only the charset and the title are kept, and of its
 * body only the element the connector reads (the careers page's
 * open-positions block `#career_open-position`; each ad page's section
 * `.section_career-candidate`; the not-found page's section `.section_404`),
 * without scripts and inline icons. The rest of each kept element is as
 * recorded. Each page is kept as one JSON string, so formatting the
 * repository leaves the recorded HTML as it is.
 *
 * - `immigram.json`: the careers page (`list`), answered with HTTP 200,
 *   whose promoted list holds one card ("Sales Manager") and whose regular
 *   list holds two ("Client PR Manager", "IT Copywriter"), each a link to
 *   `/career/{slug}` with its `h6` title and its type and mode ("Full-time",
 *   "Remote"); and the page of each ad (`ads`), keyed by its slug, each
 *   answered with HTTP 200, with its `h1`, its parameters (experience "1+
 *   years of experience" or "2+ years of experience", type "Full-time",
 *   mode "Remote", each named by its icon only) and its two `.w-richtext`
 *   blocks, a lead paragraph and the ad's main text.
 * - `other-pages.json`: the whole page answered with HTTP 404 to an address
 *   of the site that does not exist (`notFound`, `/career-nope`) and to an
 *   ad the site does not have (`adNotFound`, `/career/no-such-vacancy-xyz`).
 */
export type RecordedPages = {
  list: string
  ads: Record<string, string>
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded careers page and ad pages, trimmed. */
export const recordedPages = (): RecordedPages =>
  JSON.parse(file('immigram.json'))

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
 * this page builds that answer (ASSUMPTION(oferty-pracy-amk.34/ASM-1)).
 */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** The site's recorded answer to an ad it does not have (HTTP 404). */
export const recordedAdNotFound = (): Response =>
  html(otherPages().adNotFound, 404)

const itemPattern =
  /<div role="listitem" class="w-dyn-item">[\s\S]*?<\/a><\/div>/g

/** The items of a careers page's lists, promoted then regular, as recorded. */
export const itemsOf = (page: string): string[] =>
  [...page.matchAll(itemPattern)].map((m) => m[0])

/** The slug of an item's card. */
export const slugOf = (item: string): string =>
  /href="\/career\/([^"]+)"/.exec(item)![1]!

/** The title of an item, as its card's `h6` shows it. */
export const titleOf = (item: string): string =>
  /<h6\b[^>]*>([^<]*)</.exec(item)![1]!.trim()

const promotedOpen = '<div class="section_career-vacancies_promote w-dyn-list">'
const regularOpen = '<div class="section_career-vacancies_list w-dyn-list">'

/** The items the recorded page shows in its promoted list. */
const recordedPromoted = (): string[] => {
  const page = recordedPages().list
  return itemsOf(
    page.slice(page.indexOf(promotedOpen), page.indexOf(regularOpen)),
  )
}

/**
 * One collection list of the careers page holding the given items, as
 * Webflow writes it; without items it shows Webflow's "no items" marker
 * `.w-dyn-empty`, a form the site was never seen giving
 * (ASSUMPTION(oferty-pracy-amk.34/ASM-1)).
 */
const collectionList = (open: string, items: readonly string[]): string =>
  items.length
    ? `${open}<div role="list" class="w-dyn-items">${items.join('')}</div></div>`
    : `${open}<div class="w-dyn-empty"><div>No items found.</div></div></div>`

/**
 * A careers page holding the given items: the recorded page with its lists
 * replaced. Each recorded item stays in the list it was recorded in, any
 * other item goes to the regular list, unless `promoted` names the promoted
 * list's items. With the recorded items only, each in its own list, it is
 * the recorded page or the recorded page trimmed to them; a list without
 * items, an item put in the other list or built from a recorded one, gives
 * a built page (ASSUMPTION(oferty-pracy-amk.34/ASM-1)).
 */
export function listPage(
  items: readonly string[],
  promoted?: readonly string[],
): string {
  const page = recordedPages().list
  const recorded = recordedPromoted()
  const inPromoted = promoted ?? items.filter((i) => recorded.includes(i))
  const inRegular = promoted
    ? items
    : items.filter((i) => !recorded.includes(i))
  const start = page.indexOf(promotedOpen)
  const end = page.lastIndexOf('</div></body>')
  return `${page.slice(0, start)}${collectionList(promotedOpen, inPromoted)}${collectionList(regularOpen, inRegular)}${page.slice(end)}`
}

/**
 * The recorded careers page without its open-positions block, as a changed
 * layout would give it (ASSUMPTION(oferty-pracy-amk.34/ASM-1)).
 */
export function pageWithoutBlock(): string {
  const page = recordedPages().list
  const start = page.indexOf('<div id="career_open-position"')
  const end = page.lastIndexOf('</div></body>') + '</div>'.length
  if (start < 0) throw new Error('nothing changed')
  return `${page.slice(0, start)}${page.slice(end)}`
}

/**
 * The recorded careers page whose lists hold no item and show no "no items"
 * marker (ASSUMPTION(oferty-pracy-amk.34/ASM-1)): with `renamed`, the
 * recorded items with their class `w-dyn-item` renamed, as a changed layout
 * of the items would give them; otherwise both lists left empty.
 */
export function pageWithoutItemsOrMarker(renamed = false): string {
  const page = recordedPages().list
  const changed = renamed
    ? page.replaceAll('class="w-dyn-item"', 'class="w-dyn-entry"')
    : listPage([]).replaceAll(
        '<div class="w-dyn-empty"><div>No items found.</div></div>',
        '',
      )
  if (changed === page || changed.includes('w-dyn-empty'))
    throw new Error('nothing changed')
  return changed
}

/**
 * A careers page whose lists changed, as a changed layout would give it
 * (ASSUMPTION(oferty-pracy-amk.34/ASM-1)), built from `page` (by default
 * the recorded page): `onlyPromoted` leaves out the regular list;
 * `regularRenamed` renames the regular list's class `w-dyn-list`;
 * `promotedItemsRenamed` renames the promoted list's items' class
 * `w-dyn-item`.
 */
export function pageWithChangedLists(
  change: 'onlyPromoted' | 'regularRenamed' | 'promotedItemsRenamed',
  page = recordedPages().list,
): string {
  const regular = page.indexOf(regularOpen)
  const end = page.lastIndexOf('</div></body>')
  let changed = page
  if (change === 'onlyPromoted')
    changed = `${page.slice(0, regular)}${page.slice(end)}`
  if (change === 'regularRenamed')
    changed = page.replace(
      regularOpen,
      '<div class="section_career-vacancies_list w-dyn-collection">',
    )
  if (change === 'promotedItemsRenamed')
    changed = `${page
      .slice(0, regular)
      .replaceAll(
        'class="w-dyn-item"',
        'class="w-dyn-entry"',
      )}${page.slice(regular)}`
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * An item built from a recorded one (ASSUMPTION(oferty-pracy-amk.34/ASM-1)):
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
      /href="\/career\/[^"]+"/,
      `href="/career/${changes.slug}"`,
    )
  if (changes.title !== undefined)
    item = item.replace(
      /(<h6\b[^>]*>)[^<]*/,
      (_, open: string) => `${open}${escape(changes.title!)}`,
    )
  if (changes.withoutTitle) item = item.replace(/<h6\b[\s\S]*?<\/h6>/, '')
  if (changes.withoutLink) item = item.replace(/\s+href="[^"]*"/, '')
  if (item === base) throw new Error('nothing changed')
  return item
}

const modeParam =
  /<div class="section_career-params_item"><img [^>]*alt="icon-map"[^>]*\/><div[^>]*>[^<]*<\/div><\/div>/

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.34/ASM-1)):
 * with text put before its lead paragraph, its mode parameter given
 * another word or left out (null), or without its `.w-richtext` blocks.
 */
export function builtAdPage(
  base: string,
  changes: {
    descriptionStart?: string
    mode?: string | null
    withoutText?: boolean
  },
): string {
  let page = base
  if (changes.descriptionStart !== undefined)
    page = page.replace(
      /<div class="[^"]*w-richtext[^"]*">/,
      (open: string) => `${open}${changes.descriptionStart}`,
    )
  if (changes.mode === null) page = page.replace(modeParam, '')
  else if (changes.mode !== undefined)
    page = page.replace(modeParam, (param) =>
      param.replace(/>[^<]*<\/div><\/div>$/, `>${changes.mode}</div></div>`),
    )
  if (changes.withoutText)
    page = page.replaceAll(
      /<div class="[^"]*w-richtext[^"]*">[\s\S]*?<\/div>/g,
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
 * A fetch answering Immigram's careers page and ad pages. Every request is
 * recorded. An ad without a page answers as the site answers an ad it does
 * not have (404).
 */
export function immigramSite(answer: () => SiteAnswer) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('Immigram redirects must not be followed')
    if (url.origin !== 'https://www.immigram.io' || url.search)
      throw new Error(`unexpected request ${url.href}`)
    const site = answer()
    if (url.pathname === '/career') {
      const { list } = site
      if (typeof list === 'function') return list()
      return html(typeof list === 'string' ? list : listPage(list))
    }
    const slug = /^\/career\/([^/]+)$/.exec(url.pathname)?.[1]
    if (slug === undefined) throw new Error(`unexpected request ${url.href}`)
    const page = site.ads[slug]
    if (page === undefined) return recordedAdNotFound()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
