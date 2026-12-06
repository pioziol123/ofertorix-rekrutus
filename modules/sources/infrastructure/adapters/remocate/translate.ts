import { ConnectorError, type AdContent } from '../connector.ts'
import { findElements, readablePage, textOf } from '../company-list/page.ts'
import { parseXml } from '../company-list/xml.ts'

/** remocate's site, on which every list and ad page is read. */
export const remocateOrigin = new URL('https://www.remocate.app')

/** The message of a sitemap or a page without the shape the reads expect. */
export const remocateUnexpectedShape = 'remocate page has an unexpected shape'

/** The address of an ad's page on remocate. */
export const remocateAdUrl = (slug: string): string =>
  new URL(`/jobs/${slug}`, remocateOrigin).href

const adPath = /^\/jobs\/([A-Za-z0-9][A-Za-z0-9_-]*)$/

/**
 * The list of all ad pages (the sitemap `jobs.xml`): the `lastmod` of each
 * ad by the slug of its page address, null when an entry gives none. An entry
 * whose `loc` is not an ad page of remocate is left out. A body that is not
 * an XML sitemap (`urlset`) throws a connector error.
 */
export function readRemocateSitemap(xml: string): Map<string, string | null> {
  const root = parseXml(xml, remocateUnexpectedShape)
  if (root.name !== 'urlset') throw new ConnectorError(remocateUnexpectedShape)
  const marks = new Map<string, string | null>()
  for (const entry of root.children) {
    if (entry.name !== 'url') continue
    const loc = entry.children.find((child) => child.name === 'loc')
    const lastmod = entry.children.find((child) => child.name === 'lastmod')
    const slug = loc ? slugOf(loc.text.trim()) : null
    if (slug === null) continue
    marks.set(slug, lastmod?.text.trim() || null)
  }
  return marks
}

function slugOf(address: string): string | null {
  try {
    const url = new URL(address, remocateOrigin)
    if (url.origin !== remocateOrigin.origin) return null
    return adPath.exec(url.pathname)?.[1] ?? null
  } catch {
    return null
  }
}

const jobsFound = /\b(\d[\d,]*) jobs? found\b/

/**
 * A category page: the slug of each ad it lists, in its order, repeats
 * included, and the number of jobs the category holds as the page counts
 * them, or null for a page without the list. The list is the page's section
 * that counts the jobs found ("93 jobs found", "0 jobs found"); each ad of
 * it is a link to its page `/jobs/{slug}`.
 */
export function readRemocateCategoryPage(
  html: string,
): { slugs: string[]; total: number } | null {
  const page = readablePage(html)
  const list = findElements(page, (element) => element.name === 'section')
    .reverse()
    .find((section) => jobsFound.test(textOf(section.inner)))
  if (!list) return null
  const total = Number(
    jobsFound.exec(textOf(list.inner))![1]!.replaceAll(',', ''),
  )
  const slugs = findElements(
    list.inner,
    (element) =>
      element.name === 'a' && adPath.test(element.attributes.href ?? ''),
  ).map((link) => adPath.exec(link.attributes.href!)![1]!)
  return { slugs, total }
}

/** The `JobPosting` block of an ad page as remocate gives it. */
export type RemocateJobPosting = Record<string, unknown>

/**
 * The `JobPosting` block of an ad page (its JSON-LD), or null for a page
 * without one.
 */
export function readRemocateAd(html: string): RemocateJobPosting | null {
  for (const [, json] of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi,
  )) {
    let block: unknown
    try {
      block = JSON.parse(json!)
    } catch {
      continue
    }
    for (const candidate of Array.isArray(block) ? block : [block])
      if (
        candidate &&
        typeof candidate === 'object' &&
        (candidate as Record<string, unknown>)['@type'] === 'JobPosting'
      )
        return candidate as RemocateJobPosting
  }
  return null
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const moment = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

/**
 * Stored ad content of a remocate ad (RM-R02): read from the `JobPosting`
 * block of its page, keyed by the slug of the page address. The company is
 * the employer the ad names, not a company of the list of company sources.
 * The `lastmod` the sitemap gave the ad, null when it gave none, is kept in
 * the original record with the block, which holds the original ad's `url`.
 */
export function translateRemocateAd(
  slug: string,
  posting: RemocateJobPosting,
  lastmod: string | null,
): AdContent {
  const places = Array.isArray(posting.applicantLocationRequirements)
    ? posting.applicantLocationRequirements
    : [posting.applicantLocationRequirements]
  const employmentType = Array.isArray(posting.employmentType)
    ? posting.employmentType.map(text).filter((t) => t !== null)
    : [text(posting.employmentType)].filter((t) => t !== null)
  const remote = posting.jobLocationType === 'TELECOMMUTE'
  return {
    jobOfferKey: slug,
    url: remocateAdUrl(slug),
    title: text(posting.title),
    company: text(record(posting.hiringOrganization)?.name),
    description:
      typeof posting.description === 'string' ? posting.description : null,
    locations: places
      .map((place) => text(record(place)?.name))
      .filter((name) => name !== null),
    isRemote: remote ? true : null,
    isHybrid: null,
    contractTime: employmentType.length ? employmentType.join(', ') : null,
    experienceLevel: null,
    validFrom: moment(posting.datePosted),
    validTo: moment(posting.validThrough),
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { ...posting, lastmod },
  }
}
