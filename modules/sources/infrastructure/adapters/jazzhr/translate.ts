import { ConnectorError, type AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  hasClass,
  readablePage,
  textOf,
} from '../company-list/page.ts'

export const unexpectedShape = 'JazzHR response has an unexpected shape'

/**
 * One entry of a JazzHR list page as read from its `li.list-group-item`:
 * the ad's identifier and slug from its link `/apply/{id}/{slug}`, its
 * title, location and department. A part the entry does not give is null.
 */
export type JazzHrListing = {
  id: string | null
  slug: string | null
  title: string | null
  location: string | null
  department: string | null
}

/** The fields of an ad page JazzHR gives (JZ-R02); null when not given. */
export type JazzHrAdPage = {
  title: string | null
  location: string | null
  employment: string | null
  experience: string | null
  description: string
}

/**
 * Reads the entries of a JazzHR list page. The job list is the element of
 * class `jobs-list`; each `li.list-group-item` in it is one entry. A page
 * without the job list, e.g. JazzHR's page of an account no longer active,
 * is an unexpected shape. A job list without entries is an empty list:
 * JazzHR then writes "There are no open positions at this time." in place
 * of the entries (ASSUMPTION(oferty-pracy-amk.10/ASM-2)).
 */
export function readJazzHrList(html: string, origin: URL): JazzHrListing[] {
  const page = readablePage(html)
  // ASSUMPTION(oferty-pracy-amk.10/ASM-2): the job list is the `jobs-list`
  // element, present on the recorded page of a company without ads and
  // missing from that of an account no longer active; without entries
  // (with or without their `ul.list-group`) it is the empty list.
  const list = findElement(page, (e) => hasClass(e, 'jobs-list'))
  if (!list) throw new ConnectorError(unexpectedShape)
  return findElements(
    list.inner,
    (e) => e.name === 'li' && hasClass(e, 'list-group-item'),
  ).map((item) => {
    const heading = findElement(
      item.inner,
      (e) => /^h[1-6]$/.test(e.name) && hasClass(e, 'list-group-item-heading'),
    )
    const link = heading && findElement(heading.inner, (e) => e.name === 'a')
    const path = adPath(link?.attributes.href, origin)
    return {
      id: path?.id ?? null,
      slug: path?.slug ?? null,
      title: heading ? text(heading.inner) : null,
      location: detail(item.inner, 'fa-map-marker'),
      department: detail(item.inner, 'fa-sitemap'),
    }
  })
}

/**
 * The identifier and slug of an ad link `/apply/{id}/{slug}` on the board's
 * own address; null for any other link.
 */
function adPath(
  href: string | undefined,
  origin: URL,
): { id: string; slug: string } | null {
  if (!href) return null
  try {
    const url = new URL(href, origin)
    if (url.hostname !== origin.hostname) return null
    const match = /^\/apply\/([A-Za-z0-9]+)\/([^/]+)\/?$/.exec(url.pathname)
    return match ? { id: match[1]!, slug: match[2]! } : null
  } catch {
    return null
  }
}

/** The text of the entry's detail marked by the given icon, e.g. its location. */
function detail(html: string, icon: string): string | null {
  const item = findElements(html, (e) => e.name === 'li').find((li) =>
    findElement(li.inner, (e) => e.name === 'i' && hasClass(e, icon)),
  )
  return item ? text(item.inner) : null
}

/**
 * Reads the fields of a JazzHR ad page (JZ-R02): the `h2` title of the
 * element of class `job-header`, the location (`div[title=Location]`), the
 * working time (`#resumator-job-employment`), the experience level
 * (`#resumator-job-experience`) and the description (`#job-description`,
 * its HTML). A page without the header or the description is not an ad
 * page, so null: a failed read of the ad.
 */
export function readJazzHrAd(html: string): JazzHrAdPage | null {
  const page = readablePage(html)
  const header = findElement(page, (e) => hasClass(e, 'job-header'))
  const description = findElement(
    page,
    (e) => e.attributes.id === 'job-description',
  )
  if (!header || !description) return null
  const field = (matches: Parameters<typeof findElement>[1]) => {
    const element = findElement(header.inner, matches)
    return element ? text(element.inner) : null
  }
  return {
    title: field((e) => e.name === 'h2'),
    location: field(
      (e) => e.name === 'div' && e.attributes.title === 'Location',
    ),
    employment: field((e) => e.attributes.id === 'resumator-job-employment'),
    experience: field((e) => e.attributes.id === 'resumator-job-experience'),
    description: description.inner.trim(),
  }
}

/**
 * Translates one entry of a JazzHR list into stored ad content without the
 * fields of its ad page (JZ-R02): the identifier, the link and the title.
 * The identifier is empty and the title null when the entry gives none, so
 * the shared tally rejects it before its page is read. The company name is
 * the entry's; JazzHR gives no work mode, salary or dates (JZ-R02).
 */
export function translateJazzHrListing(
  listing: JazzHrListing,
  origin: URL,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: listing.id ?? '',
    url:
      listing.id && listing.slug
        ? new URL(`/apply/${listing.id}/${listing.slug}`, origin).href
        : null,
    title: listing.title,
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
    sourceRecord: { listing },
  }
}

/**
 * Completes a listed ad with the fields of its own page (JZ-R02, JZ-R03):
 * the title (the list's when the page has none), the description, the
 * location, the working time and the experience level as JazzHR writes
 * them. The original record keeps the fields read from the list entry and
 * from the ad page, not their HTML.
 */
export function translateJazzHrAd(
  listed: AdContent,
  page: JazzHrAdPage,
): AdContent {
  return {
    ...listed,
    title: page.title ?? listed.title,
    description: page.description,
    locations: page.location ? [page.location] : [],
    contractTime: page.employment,
    experienceLevel: page.experience,
    sourceRecord: { ...record(listed.sourceRecord), page },
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (html: string): string | null => textOf(html) || null
