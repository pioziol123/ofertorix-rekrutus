import type { AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  hasClass,
  readablePage,
  textOf,
} from '../company-list/page.ts'

/** Onde's site, on which the careers page and every ad page stand. */
export const ondeOrigin = new URL('https://onde.app')

/** The careers page: every ad on one page (CN-R04). */
export const ondeCareersPage = new URL('/careers', ondeOrigin)

/**
 * One item `li` of the careers page's list `ul.vacancies`, whatever its class
 * (recorded on 2026-12-07): the slug and the absolute link of its
 * `a.vacancies__link-item` (`/careers/{slug}`), and the text of the link's
 * `.vacancies__title`. A part the item does not give is null.
 */
export type OndeListing = {
  slug: string | null
  link: string | null
  title: string | null
}

/**
 * What the ad page gives (CN-R03): the text of its `h1.vacancy-hero__title`
 * (null when empty or absent), the text of each `.vacancy-hero__tags
 * .tags__title` in page order, and the HTML of
 * `.vacancy-description__content` as the page gives it.
 */
export type OndeAdPage = {
  title: string | null
  tags: string[]
  description: string
}

/**
 * The items of the careers page, one per `li` of the list `ul.vacancies`,
 * whatever its class. Null when the page holds no such list: the page layout
 * changed (CN-R04). Only a list holding no `li` is the empty list (CL-R09);
 * an `li` without `a.vacancies__link-item` has no link, so the shared tally
 * rejects it and the sync is incomplete.
 */
export function readOndeList(html: string): OndeListing[] | null {
  const page = readablePage(html)
  const list = findElement(
    page,
    (e) => e.name === 'ul' && hasClass(e, 'vacancies'),
  )
  if (!list) return null
  return findElements(list.inner, (e) => e.name === 'li').map((item) => {
    const anchor = findElement(
      item.inner,
      (e) => e.name === 'a' && hasClass(e, 'vacancies__link-item'),
    )
    const link = adLink(anchor?.attributes.href)
    // ASSUMPTION(oferty-pracy-amk.33/ASM-2): the title is the text of the
    // link's title element, not the link's whole text, which also holds the
    // ad's tagline (`.vacancies__description`, e.g. "Make Data Move
    // Business 🚗").
    const title = anchor
      ? findElement(anchor.inner, (e) => hasClass(e, 'vacancies__title'))
      : null
    return {
      slug: link ? link.pathname.slice('/careers/'.length) : null,
      link: link?.href ?? null,
      title: title ? text(title.inner) : null,
    }
  })
}

/** An ad link `/careers/{slug}` on Onde's site, made absolute, or null. */
function adLink(href: string | undefined): URL | null {
  if (!href) return null
  try {
    const url = new URL(href, ondeOrigin)
    if (url.origin !== ondeOrigin.origin) return null
    if (!/^\/careers\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(url.pathname))
      return null
    url.search = ''
    url.hash = ''
    return url
  } catch {
    return null
  }
}

/**
 * Reads the title, the tags and the description of an ad page (CN-R03).
 * Null when the page has no description block
 * `.vacancy-description__content`: a failed read of the ad (CN-R05).
 */
export function readOndeAd(html: string): OndeAdPage | null {
  const page = readablePage(html)
  const content = findElement(page, (e) =>
    hasClass(e, 'vacancy-description__content'),
  )
  if (!content) return null
  const heading = findElement(
    page,
    (e) => e.name === 'h1' && hasClass(e, 'vacancy-hero__title'),
  )
  const tagList = findElement(page, (e) => hasClass(e, 'vacancy-hero__tags'))
  const tags = tagList
    ? findElements(tagList.inner, (e) => hasClass(e, 'tags__title'))
        .map((tag) => textOf(tag.inner))
        .filter(Boolean)
    : []
  return {
    title: heading ? text(heading.inner) : null,
    tags,
    description: content.inner.trim(),
  }
}

/**
 * Translates one item of the list into stored ad content without the
 * description (CN-R03): the slug as the identifier, the link and the
 * title. The identifier is empty when the item gives no link to an ad
 * page, so the shared tally rejects it without a read. The company name is
 * the entry's; the locations, work mode, working time, salary, experience
 * level and dates stay unknown.
 */
export function translateOndeListing(
  listing: OndeListing,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: listing.slug ?? '',
    url: listing.link,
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
    sourceRecord: { title: listing.title },
  }
}

/**
 * Completes a listed ad with its page: the title is the list's, or the
 * page's `h1` when the list gives none; the description is the page's
 * description block as given; the original record keeps the title, the
 * tags in page order and the description (CN-R03). The tags name the
 * department and the employment type without saying which is which, so the
 * working time stays unknown.
 */
export function translateOndeAd(
  listed: AdContent,
  page: OndeAdPage,
): AdContent {
  const title = listed.title || page.title
  return {
    ...listed,
    title,
    description: page.description,
    sourceRecord: { title, tags: page.tags, description: page.description },
  }
}

const text = (html: string): string | null => textOf(html) || null
