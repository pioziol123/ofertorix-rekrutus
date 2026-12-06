import { readFileSync } from 'node:fs'

/**
 * Pages recorded from JET BI's careers page `https://jetbi.com/vacancy` and
 * its ad pages on 2026-12-06, trimmed: of each page's head only the charset
 * and the title are kept; scripts, styles, inline icons, stylesheet links,
 * forms, the site's menus before the content area, the footer and the
 * sections around the list (the team, the hiring process, the form to
 * apply) are left out. The rest of each page is kept as recorded. Each page
 * is kept as one JSON string, so formatting the repository leaves the
 * recorded HTML as it is.
 *
 * - `jet-bi.json`: the careers page (`list`), answered with HTTP 200, a
 *   Drupal view whose `.vacancy-list-rows` holds 6 cards, every one with
 *   the meta "Full-time, Remote, B2B", one with a summary, and no pager
 *   (the address `?page=1` answered the same 6 cards); and the page of each
 *   ad (`ads`), keyed by the slug of its link `/vacancy/{slug}`, each
 *   answered with HTTP 200. Each ad page has the blocks overview ("About the
 *   role:"), we offer ("What we offer:") and requirements ("Who we are
 *   looking for:"), in that order; "qa-middle" and "sf-developer-senior"
 *   also a block "Nice to have:" after the overview.
 * - `other-pages.json`: the whole page answered with HTTP 404 to an address
 *   of the site that does not exist (`notFound`, `/vacancy-nope`) and to an
 *   ad the site does not have (`adNotFound`, `/vacancy/no-such-vacancy-xyz`),
 *   both "Page not found | JET BI".
 */
export type RecordedPages = {
  list: string
  ads: Record<string, string>
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded careers page and ad pages, trimmed. */
export const recordedPages = (): RecordedPages =>
  JSON.parse(file('jet-bi.json'))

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
 * this page builds that answer (ASSUMPTION(oferty-pracy-amk.29/ASM-1)).
 */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** The site's recorded answer to an ad it does not have (HTTP 404). */
export const recordedAdNotFound = (): Response =>
  html(otherPages().adNotFound, 404)

const rowPattern = /<div class="views-row">[\s\S]*?<\/article>\s*<\/div>\s*/g

/** The `.views-row` cards of a careers page, each as recorded. */
export const cardsOf = (page: string): string[] =>
  [...page.matchAll(rowPattern)].map((m) => m[0])

/** The node id of a card. */
export const idOf = (card: string): string =>
  /data-history-node-id="(\d+)"/.exec(card)![1]!

/** The slug of a card's link. */
export const slugOf = (card: string): string =>
  /href="\/vacancy\/([^"]+)"/.exec(card)![1]!

/** The title of a card, as its title element shows it. */
export const titleOf = (card: string): string =>
  /--node--vacancy">([^<]*)</.exec(card)![1]!.trim()

/**
 * A careers page holding the given cards: the recorded page with its cards
 * replaced. With recorded cards only, it is the recorded page trimmed to
 * them; with none, or with a card built from a recorded one, it is a built
 * page (ASSUMPTION(oferty-pracy-amk.29/ASM-1)).
 */
export function listPage(cards: readonly string[]): string {
  const page = recordedPages().list
  const start = page.indexOf('<div class="views-row">')
  const rows = cardsOf(page)
  const last = rows.at(-1)!
  const end = page.indexOf(last) + last.length
  return `${page.slice(0, start)}${cards.join('')}${page.slice(end)}`
}

/**
 * The recorded careers page without its list `.vacancy-list-rows`, as a
 * changed layout would give it (ASSUMPTION(oferty-pracy-amk.29/ASM-1)).
 */
export function pageWithoutList(): string {
  const page = listPage([])
  const changed = page.replace(
    /<div class="vacancy-list-rows">\s*<\/div>/,
    '<div class="vacancy-cards"></div>',
  )
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * The given cards on the recorded careers page with Drupal's view pager
 * after the list, linking to a next page
 * (ASSUMPTION(oferty-pracy-amk.29/ASM-1)): the page was never seen with a
 * pager.
 */
export function pageWithPager(cards: readonly string[]): string {
  const page = listPage(cards)
  const pager = `
  <nav class="pager" role="navigation" aria-labelledby="pagination-heading">
    <h4 id="pagination-heading" class="visually-hidden">Pagination</h4>
    <ul class="pager__items js-pager__items">
      <li class="pager__item is-active"><a href="?page=0" title="Current page" aria-current="page">1</a></li>
      <li class="pager__item"><a href="?page=1" title="Go to page 2">2</a></li>
      <li class="pager__item pager__item--next"><a href="?page=1" title="Go to next page" rel="next"><span aria-hidden="true">Next ›</span></a></li>
    </ul>
  </nav>
`
  // After the closing tag of `.vacancy-list-rows`, which follows its cards.
  const cardsEnd =
    page.indexOf('<div class="views-row">') === -1
      ? page.indexOf('<div class="vacancy-list-rows">')
      : page.indexOf('<div class="views-row">') + cards.join('').length
  const rowsEnd = page.indexOf('</div>', cardsEnd) + '</div>'.length
  return `${page.slice(0, rowsEnd)}${pager}${page.slice(rowsEnd)}`
}

/**
 * A card built from a recorded one (ASSUMPTION(oferty-pracy-amk.29/ASM-1)):
 * with its node id, slug, title or meta replaced, or without its title or
 * its link.
 */
export function builtCard(
  base: string,
  changes: {
    id?: string
    slug?: string
    title?: string
    meta?: string
    withoutTitle?: boolean
    withoutLink?: boolean
  },
): string {
  let card = base
  if (changes.id !== undefined)
    card = card.replace(
      /data-history-node-id="\d+"/,
      `data-history-node-id="${changes.id}"`,
    )
  if (changes.slug !== undefined)
    card = card.replace(
      /href="\/vacancy\/[^"]+"/,
      `href="/vacancy/${changes.slug}"`,
    )
  if (changes.title !== undefined)
    card = card.replace(
      /(--node--vacancy">)[^<]*/,
      (_, open: string) => `${open}${escape(changes.title!)}`,
    )
  if (changes.meta !== undefined)
    card = card.replace(
      /(class="vacancy-card__meta">)[^<]*/,
      (_, open: string) => `${open}${escape(changes.meta!)}`,
    )
  if (changes.withoutTitle)
    card = card.replace(/<h2 class="vacancy-card__title">[\s\S]*?<\/h2>/, '')
  if (changes.withoutLink) card = card.replace(/\s+href="[^"]*"/, '')
  if (card === base) throw new Error('nothing changed')
  return card
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.29/ASM-1)):
 * with text put before its overview, or without some of its blocks.
 */
export function builtAdPage(
  base: string,
  changes: {
    overviewStart?: string
    without?: readonly ('overview' | 'requirements' | 'we-offer')[]
  },
): string {
  let page = base
  if (changes.overviewStart !== undefined)
    page = page.replace(
      /(field--name-field-vacancy-overview[\s\S]*?<div class="field__item">)/,
      (open: string) => `${open}${changes.overviewStart}`,
    )
  for (const field of changes.without ?? [])
    page = page.replace(
      new RegExp(
        `<div class="field field--name-field-vacancy-${field}\\b[\\s\\S]*?<div class="field__item">[\\s\\S]*?</div>\\s*</div>`,
      ),
      '',
    )
  if (page === base) throw new Error('nothing changed')
  return page
}

const escape = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

/** What the site answers to the careers page and to each ad page. */
export type SiteAnswer = {
  /** The careers page, or the cards it holds (see `listPage`), or a response. */
  list: string | readonly string[] | (() => Response)
  /** The page of each ad by its slug, or a response to it. */
  ads: Record<string, string | (() => Response | Promise<Response>)>
}

/**
 * A fetch answering JET BI's careers page and ad pages. Every request is
 * recorded. An ad without a page answers as the site answers an ad it does
 * not have (404).
 */
export function jetBiSite(answer: () => SiteAnswer) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('JET BI redirects must not be followed')
    if (url.origin !== 'https://jetbi.com' || url.search)
      throw new Error(`unexpected request ${url.href}`)
    const site = answer()
    if (url.pathname === '/vacancy') {
      const { list } = site
      if (typeof list === 'function') return list()
      return html(typeof list === 'string' ? list : listPage(list))
    }
    const slug = /^\/vacancy\/([^/]+)$/.exec(url.pathname)?.[1]
    if (slug === undefined) throw new Error(`unexpected request ${url.href}`)
    const page = site.ads[slug]
    if (page === undefined) return recordedAdNotFound()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
