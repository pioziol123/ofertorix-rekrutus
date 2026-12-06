import type { AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  hasClass,
  readablePage,
  textOf,
  type HtmlElement,
} from '../company-list/page.ts'

/**
 * One entry of a Lucca list page as read from its `li.jobBoard-offers-item`:
 * the ad's link (absolute) and its identifier, the UUID at the end of the
 * link's slug, its title, the date text and its tags. Lucca colours each
 * kind of tag with its own palette class, the same on the list and on the
 * ad page, where each also carries its `data-testid` (recorded on
 * 2026-12-06): `palette-glacier` the location (`job-offer-location`),
 * `palette-lime` the contract (`job-offer-work-contract-text`),
 * `palette-orchid` the remote work (`job-offer-remote-work`). A part the
 * entry does not give is null.
 */
export type LuccaListing = {
  id: string | null
  link: string | null
  title: string | null
  time: string | null
  location: string | null
  contract: string | null
  remoteWork: string | null
}

/** One part of an ad page's description, with the heading the page shows. */
export type LuccaSection = { heading: string | null; html: string }

/** The fields of a Lucca ad page (LC-R02); null or empty when not given. */
export type LuccaAdPage = {
  title: string | null
  location: string | null
  remoteWork: string | null
  description: LuccaSection
  expectedProfile: LuccaSection
  companyDescription: LuccaSection
  publicationDate: string | null
}

const uuid = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/**
 * Reads the entries of a Lucca list page: each `li.jobBoard-offers-item` of
 * the list `ul.jobBoard-offers-list` is one entry. Null when the page holds
 * no such list: a page Lucca does not write for a job board, an unexpected
 * shape. A list without entries is the empty list, as the design proposes.
 */
export function readLuccaList(
  html: string,
  origin: URL,
): LuccaListing[] | null {
  const page = readablePage(html)
  const list = findElement(
    page,
    (e) => e.name === 'ul' && hasClass(e, 'jobBoard-offers-list'),
  )
  if (!list) return null
  return findElements(
    list.inner,
    (e) => e.name === 'li' && hasClass(e, 'jobBoard-offers-item'),
  ).map((item) => {
    const anchor = findElement(
      item.inner,
      (e) => e.name === 'a' && hasClass(e, 'jobBoard-offers-item-link'),
    )
    const link = adLink(anchor?.attributes.href, origin)
    const time = findElement(item.inner, (e) =>
      hasClass(e, 'jobBoard-offers-item-time'),
    )
    return {
      id: link ? uuid.exec(link.pathname)![1]!.toLowerCase() : null,
      link: link?.href ?? null,
      title: anchor ? text(anchor.inner) : null,
      time: time ? text(time.inner) : null,
      location: tag(item.inner, 'palette-glacier'),
      contract: tag(item.inner, 'palette-lime'),
      remoteWork: tag(item.inner, 'palette-orchid'),
    }
  })
}

/**
 * An ad link on Lucca's job board, `/{company}/{slug}-{uuid}`, made
 * absolute; null for a link elsewhere or without the UUID at its end.
 */
function adLink(href: string | undefined, origin: URL): URL | null {
  if (!href) return null
  try {
    const url = new URL(href, origin)
    if (url.origin !== origin.origin) return null
    if (!/^\/[^/]+\/[^/]+$/.test(url.pathname) || !uuid.test(url.pathname))
      return null
    url.search = ''
    url.hash = ''
    return url
  } catch {
    return null
  }
}

/** The text of the entry's tag of the given palette class, or null. */
function tag(html: string, palette: string): string | null {
  const element = findElement(
    html,
    (e) => e.name === 'span' && hasClass(e, 'tag') && hasClass(e, palette),
  )
  return element ? text(element.inner) : null
}

/**
 * Reads the fields of a Lucca ad page by their `data-testid` (LC-R02): the
 * title, the location, the remote work, the description, the expected
 * profile and the company description (each its HTML with the `h2` heading
 * the page shows before it) and the publication date text. A page without
 * the `job-offer-title` element is not an ad page, so null: a failed read
 * of the ad (LC-R03).
 */
export function readLuccaAd(html: string): LuccaAdPage | null {
  const page = readablePage(html)
  const byTestId = (id: string) =>
    findElement(page, (e) => e.attributes['data-testid'] === id)
  const title = byTestId('job-offer-title')
  if (!title) return null
  const field = (id: string) => {
    const element = byTestId(id)
    return element ? text(element.inner) : null
  }
  return {
    title: text(title.inner),
    location: field('job-offer-location'),
    remoteWork: field('job-offer-remote-work'),
    description: section(page, byTestId('job-offer-description')),
    expectedProfile: section(page, byTestId('job-offer-expected-profile')),
    companyDescription: section(
      page,
      byTestId('job-offer-company-description'),
    ),
    publicationDate: field('job-offer-publication-date'),
  }
}

/**
 * A part of the description: its HTML, and the text of the heading element
 * the page shows right before it (Lucca writes e.g. `<h2>Job
 * description</h2>` before the element), null when none stands there.
 */
function section(page: string, element: HtmlElement | null): LuccaSection {
  if (!element) return { heading: null, html: '' }
  const id = element.attributes['data-testid']!
  const opening = new RegExp(
    `<[a-z][\\w-]*\\b[^>]*\\bdata-testid\\s*=\\s*["']${id}["'][^>]*>`,
    'i',
  ).exec(page)
  const before = opening ? page.slice(0, opening.index) : ''
  const heading =
    /<(h[1-6])\b[^>]*>((?:(?!<\/?h[1-6]\b)[\s\S])*)<\/\1\s*>\s*$/i.exec(before)
  return {
    heading: heading ? text(heading[2]!) : null,
    html: element.inner.trim(),
  }
}

/**
 * Translates one entry of a Lucca list into stored ad content without the
 * fields of its ad page (LC-R02): the identifier, the link, the title, the
 * location and work mode of its tags and the working time of its contract
 * tag. The identifier is empty and the title null when the entry gives
 * none, so the shared tally rejects it before its page is read. The
 * company name is the entry's; the salary, the experience level and the
 * expiry date stay unknown (LC-R02).
 */
export function translateLuccaListing(
  listing: LuccaListing,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: listing.id ?? '',
    url: listing.link,
    title: listing.title,
    company: companyName,
    description: '',
    locations: listing.location ? [listing.location] : [],
    ...workMode(listing.remoteWork),
    contractTime: listing.contract,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { listing },
  }
}

/**
 * Completes a listed ad with the fields of its own page (LC-R02): the
 * title (the list's when the page's is empty), the description made of
 * the description, the expected profile and the company description, the
 * location (the list tag's when the page gives none), the work mode (the
 * list tag's when the page gives none) and the publication date. The
 * original record keeps the fields read from the list entry and from the
 * ad page, not their HTML pages.
 */
export function translateLuccaAd(
  listed: AdContent,
  page: LuccaAdPage,
): AdContent {
  const listing = record(record(listed.sourceRecord).listing)
  const remoteWork =
    page.remoteWork ??
    (typeof listing.remoteWork === 'string' ? listing.remoteWork : null)
  return {
    ...listed,
    title: page.title ?? listed.title,
    description: description(page),
    locations: page.location ? [page.location] : listed.locations,
    ...workMode(remoteWork),
    validFrom: publicationDate(page.publicationDate),
    sourceRecord: { ...record(listed.sourceRecord), page },
  }
}

/**
 * The description, the expected profile and the company description in the
 * page's order, each after the heading line the page shows for it; parts
 * separated by a blank line, empty parts left out with their heading
 * (LC-R02).
 */
function description(page: LuccaAdPage): string {
  return [page.description, page.expectedProfile, page.companyDescription]
    .filter((part) => textOf(part.html) !== '')
    .map((part) => (part.heading ? `${part.heading}\n${part.html}` : part.html))
    .join('\n\n')
}

/**
 * Remote work when the page (or the list tag) reads "Remote working";
 * any other wording or none is unknown (LC-R02: only that wording was
 * seen; the design leaves others open).
 */
function workMode(value: string | null): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  return value !== null && /^remote working$/i.test(value)
    ? { isRemote: true, isHybrid: false }
    : { isRemote: null, isHybrid: null }
}

/**
 * The publication date "On M/D/YYYY", e.g. "On 11/2/2026", read as
 * month/day/year: the start of that day in UTC. Null for any other text or
 * a day that does not exist.
 */
export function publicationDate(value: string | null): string | null {
  const match = /^on\s+(\d{1,2})\/(\d{1,2})\/(\d{4})$/i.exec(value ?? '')
  if (!match) return null
  const [month, day, year] = [match[1], match[2], match[3]].map(Number) as [
    number,
    number,
    number,
  ]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date.toISOString()
    : null
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (html: string): string | null => textOf(html) || null
