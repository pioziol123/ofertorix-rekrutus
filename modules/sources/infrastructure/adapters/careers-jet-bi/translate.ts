import type { AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  hasClass,
  readablePage,
  textOf,
} from '../company-list/page.ts'

/** JET BI's site, on which the careers page and every ad page stand. */
export const jetBiOrigin = new URL('https://jetbi.com')

/** The careers page: every ad on one page (CJ-R04). */
export const jetBiCareersPage = new URL('/vacancy', jetBiOrigin)

/**
 * One card of the careers page's list, `article.vacancy-card` in a
 * `.views-row` of `.vacancy-list-rows` (recorded on 2026-12-06): its node id
 * `data-history-node-id`, the link of its `a.vacancy-card__link`
 * (absolute, `/vacancy/{slug}`), the text of its `.vacancy-card__title`,
 * of its `.vacancy-card__meta` (e.g. "Full-time, Remote, B2B") and of its
 * `.vacancy-card__summary`, which one recorded card has. A part the card
 * does not give is null.
 */
export type JetBiCard = {
  id: string | null
  link: string | null
  title: string | null
  meta: string | null
  summary: string | null
}

/**
 * The three blocks of an ad page the description is made of (CJ-R03), each
 * the HTML of its `.field__item` as the page gives it, null when the page
 * has no such block.
 */
export type JetBiAdPage = {
  overview: string | null
  requirements: string | null
  weOffer: string | null
}

/**
 * The cards of the careers page, one per `.views-row` of the list
 * `.vacancy-list-rows`. Null when the page holds no such list: the page
 * layout changed (CJ-R04). A list without rows is the empty list.
 */
export function readJetBiList(html: string): JetBiCard[] | null {
  const page = readablePage(html)
  const list = findElement(page, (e) => hasClass(e, 'vacancy-list-rows'))
  if (!list) return null
  return findElements(list.inner, (e) => hasClass(e, 'views-row')).map(
    (row) => {
      const card = findElement(
        row.inner,
        (e) => e.name === 'article' && hasClass(e, 'vacancy-card'),
      )
      const inner = card?.inner ?? ''
      const anchor = findElement(
        inner,
        (e) => e.name === 'a' && hasClass(e, 'vacancy-card__link'),
      )
      const part = (name: string) => {
        const element = findElement(inner, (e) => hasClass(e, name))
        return element ? text(element.inner) : null
      }
      return {
        id: card?.attributes['data-history-node-id']?.trim() || null,
        link: adLink(anchor?.attributes.href)?.href ?? null,
        title: part('vacancy-card__title'),
        meta: part('vacancy-card__meta'),
        summary: part('vacancy-card__summary'),
      }
    },
  )
}

/**
 * Whether the page shows a link to a next page of the list: an `a` whose
 * `rel` names "next", or a link in the `.pager__item--next` item of the
 * view's pager. Drupal writes its view pagers this way; the careers page
 * was not seen with a pager (ASSUMPTION(oferty-pracy-amk.29/ASM-3)).
 */
export function hasNextPage(html: string): boolean {
  const page = readablePage(html)
  if (
    findElement(
      page,
      (e) =>
        e.name === 'a' &&
        (e.attributes.rel ?? '').toLowerCase().split(/\s+/).includes('next'),
    )
  )
    return true
  return findElements(page, (e) => hasClass(e, 'pager__item--next')).some(
    (item) => findElement(item.inner, (e) => e.name === 'a') !== null,
  )
}

/** An ad link `/vacancy/{slug}` on JET BI's site, made absolute, or null. */
function adLink(href: string | undefined): URL | null {
  if (!href) return null
  try {
    const url = new URL(href, jetBiOrigin)
    if (url.origin !== jetBiOrigin.origin) return null
    if (!/^\/vacancy\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(url.pathname))
      return null
    url.search = ''
    url.hash = ''
    return url
  } catch {
    return null
  }
}

/**
 * Reads the blocks `field--name-field-vacancy-overview`,
 * `-requirements` and `-we-offer` of an ad page (CJ-R03), each the HTML of
 * its `.field__item`, without the page's own label of the block (e.g.
 * "About the role:"): the description gives each the design's heading
 * instead. The page's other blocks, such as "Nice to have", are not read
 * (ASSUMPTION(oferty-pracy-amk.29/ASM-2)). Null when the page has none of
 * the three blocks: a failed read of the ad (CJ-R05).
 */
export function readJetBiAd(html: string): JetBiAdPage | null {
  const page = readablePage(html)
  const block = (field: string): string | null => {
    const element = findElement(page, (e) =>
      hasClass(e, `field--name-field-vacancy-${field}`),
    )
    if (!element) return null
    return findElements(element.inner, (e) => hasClass(e, 'field__item'))
      .map((item) => item.inner.trim())
      .join('\n')
  }
  const read: JetBiAdPage = {
    overview: block('overview'),
    requirements: block('requirements'),
    weOffer: block('we-offer'),
  }
  return read.overview === null &&
    read.requirements === null &&
    read.weOffer === null
    ? null
    : read
}

/**
 * Translates one card into stored ad content without the description
 * (CJ-R03): the node id as the identifier, the link, the title, the work
 * mode and the working time read from the meta terms. The identifier is
 * empty and the title null when the card gives none, so the shared tally
 * rejects it before its page is read. The company name is the entry's; the
 * locations, salary, experience level and dates stay unknown.
 */
export function translateJetBiCard(
  card: JetBiCard,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: card.id ?? '',
    url: card.link,
    title: card.title,
    company: companyName,
    description: '',
    locations: [],
    ...metaTerms(card.meta),
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { card },
  }
}

/**
 * Completes a listed ad with the blocks of its page: the description and
 * the original record, which keeps the card's fields and the three blocks.
 */
export function translateJetBiAd(
  listed: AdContent,
  page: JetBiAdPage,
): AdContent {
  return {
    ...listed,
    description: description(page),
    sourceRecord: { ...record(listed.sourceRecord), page },
  }
}

/**
 * The heading lines "Overview", "Requirements" and "We offer", in the
 * design's order, each followed by its block as the page gives it; parts
 * separated by a blank line, an empty or missing block left out with its
 * heading (ASSUMPTION(oferty-pracy-amk.29/ASM-2)).
 */
function description(page: JetBiAdPage): string {
  return (
    [
      ['Overview', page.overview],
      ['Requirements', page.requirements],
      ['We offer', page.weOffer],
    ] as const
  )
    .filter(([, html]) => html !== null && textOf(html) !== '')
    .map(([heading, html]) => `${heading}\n${html}`)
    .join('\n\n')
}

const modes: Record<string, { isRemote: boolean; isHybrid: boolean }> = {
  remote: { isRemote: true, isHybrid: false },
  hybrid: { isRemote: false, isHybrid: true },
  office: { isRemote: false, isHybrid: false },
  'on-site': { isRemote: false, isHybrid: false },
}

/**
 * The comma-separated meta terms (CJ-R03): the first mode word, compared
 * without case, gives the work mode ("Remote", "Hybrid", "Office" or
 * "On-site"; none gives both flags null), and the other terms, joined with
 * ", ", the working time (null when none is left).
 */
function metaTerms(meta: string | null): {
  isRemote: boolean | null
  isHybrid: boolean | null
  contractTime: string | null
} {
  const terms = (meta ?? '')
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean)
  const mode = terms.map((term) => modes[term.toLowerCase()]).find(Boolean)
  const others = terms.filter((term) => !modes[term.toLowerCase()])
  return {
    isRemote: mode?.isRemote ?? null,
    isHybrid: mode?.isHybrid ?? null,
    contractTime: others.length ? others.join(', ') : null,
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (html: string): string | null => textOf(html) || null
