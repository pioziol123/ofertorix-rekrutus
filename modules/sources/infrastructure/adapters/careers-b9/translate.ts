import type { AdContent } from '../connector.ts'
import {
  findElement,
  findElements,
  readablePage,
  textOf,
} from '../company-list/page.ts'

/** B9's site, on which the careers page and every ad page stand. */
export const b9Origin = new URL('https://bnine.com')

/** The careers page: every ad on one page (C9-R04). */
export const b9CareersPage = new URL('/careers', b9Origin)

/**
 * One entry of the section "Open positions" (recorded on 2026-12-06): an
 * `li` of the list after the heading holding a link `/careers/{slug}`, with
 * the text of the link's `h3` (the title) and of its `p` (the teaser). The
 * slug is empty when the link does not name an ad page of the site; a part
 * the entry does not give is null.
 */
export type B9Listing = {
  slug: string
  link: string | null
  title: string | null
  teaser: string | null
}

/** One section of an ad page: the text of its `h2` and the HTML after it. */
export type B9Section = { heading: string; html: string }

/** What an ad page gives (C9-R03): its `h1` text and its sections. */
export type B9AdPage = { h1: string; sections: B9Section[] }

/**
 * The entries of the section "Open positions": the `li` elements of the
 * first `ul` between the `h2` "Open positions" and the next `h2`, each
 * holding a link to `/careers/…`. Null when the page has no such heading:
 * the page layout changed (C9-R04). A heading followed by no `ul`, or by a
 * `ul` holding no such link, is the empty list.
 *
 * An item of that list without a link to `/careers/…` is not an entry: it
 * is not read and does not make the sync incomplete
 * (ASSUMPTION(oferty-pracy-amk.31/ASM-3)).
 */
export function readB9List(html: string): B9Listing[] | null {
  const page = readablePage(html)
  const heading = [...page.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2\s*>/gi)].find(
    (h2) => textOf(h2[1]!).toLowerCase() === 'open positions',
  )
  if (!heading) return null
  const after = page.slice(heading.index + heading[0].length)
  const next = after.search(/<h2\b/i)
  const section = next < 0 ? after : after.slice(0, next)
  const list = findElement(section, (e) => e.name === 'ul')
  if (!list) return []
  return findElements(list.inner, (e) => e.name === 'li').flatMap((item) => {
    const anchor = findElement(
      item.inner,
      (e) => e.name === 'a' && isCareersHref(e.attributes.href),
    )
    // ASSUMPTION(oferty-pracy-amk.31/ASM-3): an item without a link to an
    // ad page is no entry of the list.
    if (!anchor) return []
    const link = adLink(anchor.attributes.href)
    const part = (name: string) => {
      const element = findElement(anchor.inner, (e) => e.name === name)
      return element ? textOf(element.inner) || null : null
    }
    return [
      {
        slug: link ? link.pathname.slice('/careers/'.length) : '',
        link: link?.href ?? null,
        title: part('h3'),
        teaser: part('p'),
      },
    ]
  })
}

/**
 * Reads an ad page (C9-R03, C9-R05): its `h1` and its sections. A section
 * is a `section` element whose content opens with an `h2`: the heading's
 * text and the HTML after it as the page gives it. The call to apply
 * ("Interested?", whose e-mail links the site writes differently in every
 * answer), the other openings and the footer stand outside such elements
 * and are not read (ASSUMPTION(oferty-pracy-amk.31/ASM-2)). Null when the
 * page has no `h1`: a failed read of the ad.
 */
export function readB9Ad(html: string): B9AdPage | null {
  const page = readablePage(html)
  const h1 = findElement(page, (e) => e.name === 'h1')
  const title = h1 ? textOf(h1.inner) : ''
  if (!title) return null
  // ASSUMPTION(oferty-pracy-amk.31/ASM-2): the ad's sections are the
  // `section` elements opening with an `h2`, in the page's order.
  const sections = findElements(page, (e) => e.name === 'section').flatMap(
    (element) => {
      const open = /^\s*<h2\b[^>]*>([\s\S]*?)<\/h2\s*>/i.exec(element.inner)
      if (!open) return []
      return [
        {
          heading: textOf(open[1]!),
          html: element.inner.slice(open[0].length).trim(),
        },
      ]
    },
  )
  return { h1: title, sections }
}

/**
 * Translates one entry into stored ad content without the description
 * (C9-R03): the slug as the identifier, the link and the list's title. The
 * identifier is empty and the title null when the entry gives none, so the
 * shared tally rejects it before its page is read. The company name is the
 * entry's; every other field stays unknown.
 */
export function translateB9Listing(
  listing: B9Listing,
  companyName: string,
): AdContent {
  return {
    jobOfferKey: listing.slug,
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
    sourceRecord: { listing: { title: listing.title, teaser: listing.teaser } },
  }
}

/**
 * Completes a listed ad with its page: the description and the original
 * record, which keeps the list's title and teaser and the page's `h1` and
 * sections.
 */
export function translateB9Ad(listed: AdContent, page: B9AdPage): AdContent {
  return {
    ...listed,
    description: description(page.sections),
    sourceRecord: { ...record(listed.sourceRecord), page },
  }
}

/**
 * Each section's heading as a heading line followed by its HTML as given,
 * in the page's order, separated by a blank line; a section without text
 * is left out with its heading (ASSUMPTION(oferty-pracy-amk.31/ASM-2)).
 */
function description(sections: readonly B9Section[]): string {
  return sections
    .filter((section) => textOf(section.html) !== '')
    .map((section) => `${section.heading}\n${section.html}`)
    .join('\n\n')
}

/** Whether an `href` points at `/careers/…` on B9's site. */
function isCareersHref(href: string | undefined): boolean {
  if (!href) return false
  try {
    const url = new URL(href, b9Origin)
    return (
      url.origin === b9Origin.origin && url.pathname.startsWith('/careers/')
    )
  } catch {
    return false
  }
}

/** An ad link `/careers/{slug}` on B9's site, made absolute, or null. */
function adLink(href: string | undefined): URL | null {
  if (!href || !isCareersHref(href)) return null
  const url = new URL(href, b9Origin)
  if (!/^\/careers\/[A-Za-z0-9][A-Za-z0-9_-]*$/.test(url.pathname)) return null
  url.search = ''
  url.hash = ''
  return url
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
