import type { AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  hasClass,
  readablePage,
  textOf,
  type HtmlElement,
} from '../company-list/page.ts'

/** Immigram's site, on which the careers page and every ad page stand. */
export const immigramOrigin = new URL('https://www.immigram.io')

/** The careers page: every open position on one page (CI-R04). */
export const immigramCareersPage = new URL('/career', immigramOrigin)

/**
 * One item of a collection list of the careers page's open-positions block
 * `#career_open-position` (recorded on 2026-12-07): the slug and the
 * absolute link of its card `a.section_career-vacancies_card`
 * (`/career/{slug}`), the text of the card's `h6` and the texts of its
 * `.section_career-vacancies_card_param` items (type, mode) in page order.
 * `list` is the position of the item's collection list in the block: the
 * promoted list first, then the regular one. A part the item does not give
 * is null.
 */
export type ImmigramCard = {
  list: number
  slug: string | null
  link: string | null
  title: string | null
  params: string[]
}

/**
 * One parameter of an ad page, `.section_career-params_item`: the `alt` of
 * its icon, which names what the parameter is (recorded on 2026-12-07:
 * `icon-brief` the experience, `icon-clock` the type, `icon-map` the mode),
 * and its text. A part the page does not give is null.
 */
export type ImmigramParam = { icon: string | null; value: string | null }

/**
 * What the ad page gives (CI-R03): the text of its `h1` (null when empty or
 * absent), its parameters in page order, and the HTML of its `.w-richtext`
 * blocks as the page gives them.
 */
export type ImmigramAdPage = {
  title: string | null
  params: ImmigramParam[]
  description: string
}

/**
 * The two collection lists of the open-positions block, in page order
 * (CI-R04, design CI): the promoted list, then the regular one, each a
 * Webflow collection list `.w-dyn-list` with its recorded class.
 */
const collectionLists = [
  'section_career-vacancies_promote',
  'section_career-vacancies_list',
] as const

/**
 * The cards of the careers page, one per item of the open-positions block's
 * promoted and regular lists, an ad shown in both lists once (CI-R04).
 * Null when the page layout changed: the page has no open-positions block,
 * the block does not hold both lists, or a list holds neither an item nor
 * the site's "no items" marker. Both lists showing that marker and no item
 * is the empty list (CL-R09). An item without its card link has no link, so
 * the shared tally rejects it and the sync is incomplete.
 */
export function readImmigramList(html: string): ImmigramCard[] | null {
  const page = readablePage(html)
  const block = findElement(
    page,
    (e) => e.attributes.id === 'career_open-position',
  )
  if (!block) return null
  // ASSUMPTION(oferty-pracy-amk.34/ASM-4): the list is read only when the
  // block holds both the promoted and the regular list and each one holds
  // items or shows the "no items" marker; a missing or renamed list, or a
  // list whose items lost their class, is a changed layout, so the ads of a
  // list the connector cannot read never become unavailable, and only both
  // lists showing the marker is the empty list.
  const lists = collectionLists.map((name) =>
    findElements(
      block.inner,
      (e) => hasClass(e, name) && hasClass(e, 'w-dyn-list'),
    ),
  )
  if (lists.some((found) => found.length !== 1)) return null
  const cards: ImmigramCard[] = []
  for (const [index, [list]] of lists.entries()) {
    const items = findElements(list!.inner, (e) => hasClass(e, 'w-dyn-item'))
    if (
      !items.length &&
      !findElement(list!.inner, (e) => hasClass(e, 'w-dyn-empty'))
    )
      return null
    cards.push(...items.map((item) => readCard(item, index)))
  }
  return oneCardPerAd(cards)
}

function readCard(item: HtmlElement, list: number): ImmigramCard {
  const anchor = findElement(
    item.inner,
    (e) => e.name === 'a' && hasClass(e, 'section_career-vacancies_card'),
  )
  const link = adLink(anchor?.attributes.href)
  const heading = anchor
    ? findElement(anchor.inner, (e) => e.name === 'h6')
    : null
  const params = anchor
    ? findElements(anchor.inner, (e) =>
        hasClass(e, 'section_career-vacancies_card_param'),
      )
        .map((param) => textOf(param.inner))
        .filter(Boolean)
    : []
  return {
    list,
    slug: link ? link.pathname.slice('/career/'.length) : null,
    link: link?.href ?? null,
    title: heading ? text(heading.inner) : null,
    params,
  }
}

/**
 * An ad shown in both the promoted and the regular list is one ad (CI-R04):
 * a card whose slug an earlier list already showed is left out, so it is
 * neither read again nor counted as repeated. A slug repeated within one
 * list stays, and the shared tally counts it as repeated (CL-R08).
 */
function oneCardPerAd(cards: readonly ImmigramCard[]): ImmigramCard[] {
  const listOf = new Map<string, number>()
  return cards.filter((card) => {
    if (card.slug === null) return true
    const first = listOf.get(card.slug)
    if (first === undefined) listOf.set(card.slug, card.list)
    return first === undefined || first === card.list
  })
}

/** An ad link `/career/{slug}` on Immigram's site, made absolute, or null. */
function adLink(href: string | undefined): URL | null {
  if (!href) return null
  try {
    const url = new URL(href, immigramOrigin)
    if (url.origin !== immigramOrigin.origin) return null
    if (!/^\/career\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(url.pathname)) return null
    url.search = ''
    url.hash = ''
    return url
  } catch {
    return null
  }
}

/**
 * Reads the title, the parameters and the description of an ad page
 * (CI-R03). Null when the page has no `.w-richtext` block: a failed read of
 * the ad (CI-R05).
 */
export function readImmigramAd(html: string): ImmigramAdPage | null {
  const page = readablePage(html)
  const blocks = findElements(page, (e) => hasClass(e, 'w-richtext'))
  if (!blocks.length) return null
  const heading = findElement(page, (e) => e.name === 'h1')
  const params = findElements(page, (e) =>
    hasClass(e, 'section_career-params_item'),
  ).map((param) => {
    const icon = findElement(param.inner, (e) => e.name === 'img')
    return {
      icon: icon?.attributes.alt?.trim() || null,
      value: text(param.inner),
    }
  })
  return {
    title: heading ? text(heading.inner) : null,
    params,
    // ASSUMPTION(oferty-pracy-amk.34/ASM-3): the description is every
    // `.w-richtext` block of the page in page order, the lead paragraph
    // under the parameters and the ad's main text, joined by a blank line;
    // an empty block is left out.
    description: blocks
      .map((block) => block.inner.trim())
      .filter(Boolean)
      .join('\n\n'),
  }
}

/**
 * Translates one card of the list into stored ad content without the
 * page's content (CI-R03): the slug as the identifier, the link and the
 * card's title. The identifier is empty when the card gives no link to an
 * ad page, so the shared tally rejects it without a read. The company name
 * is the entry's; the locations, salary and dates stay unknown.
 */
export function translateImmigramCard(
  card: ImmigramCard,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: card.slug ?? '',
    url: card.link,
    title: card.title,
    company: companyName,
    description: '',
    locations: [],
    isRemote: null,
    isHybrid: null,
    contractTime: null,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { card: { title: card.title, params: card.params } },
  }
}

/**
 * Completes a listed ad with its page (CI-R03): the description is the
 * page's text blocks as given; the work mode, the working time and the
 * experience level are the page's parameters; the original record keeps
 * the card, the page's `h1`, its parameters and the description.
 */
export function translateImmigramAd(
  listed: AdContent,
  page: ImmigramAdPage,
): AdContent {
  const card = (listed.sourceRecord as { card: unknown }).card
  return {
    ...listed,
    description: page.description,
    ...workMode(param(page, 'mode')),
    contractTime: param(page, 'type'),
    experienceLevel: param(page, 'experience'),
    sourceRecord: {
      card,
      title: page.title,
      params: page.params,
      description: page.description,
    },
  }
}

// ASSUMPTION(oferty-pracy-amk.34/ASM-2): the page names each parameter only
// by its icon, so the icon's `alt` tells which parameter it is.
const icons = {
  experience: 'icon-brief',
  type: 'icon-clock',
  mode: 'icon-map',
} as const

/** The value of the page's parameter of the given kind, or null. */
function param(page: ImmigramAdPage, kind: keyof typeof icons): string | null {
  return page.params.find((p) => p.icon === icons[kind])?.value ?? null
}

/**
 * The work mode of the mode parameter, case-insensitive (design CI):
 * "Remote" remote, "Hybrid" hybrid, "Office" the office, anything else or
 * none unknown.
 */
function workMode(mode: string | null): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  switch (mode?.toLowerCase()) {
    case 'remote':
      return { isRemote: true, isHybrid: false }
    case 'hybrid':
      return { isRemote: false, isHybrid: true }
    case 'office':
      return { isRemote: false, isHybrid: false }
    default:
      return { isRemote: null, isHybrid: null }
  }
}

const text = (html: string): string | null => textOf(html) || null
