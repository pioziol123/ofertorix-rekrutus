import type { AdContent } from '../connector.ts'

/** Outside Digital's site, on which the careers page and every ad stand. */
export const outsideDigitalOrigin = new URL('https://outside.digital')

/** The careers page: every ad in one read (CO-R04). */
export const outsideDigitalCareersPage = new URL(
  '/career',
  outsideDigitalOrigin,
)

/** One entry of a category's `jobs` on the careers page, as the page gives it. */
export type OutsideDigitalJob = Record<string, unknown>

/**
 * What the careers page holds (recorded on 2026-12-06): the site's build
 * number `buildId`, which the address of each ad's read carries, and the
 * entries of every category's `jobs` in `props.pageProps.vacancies`, in the
 * page's order.
 */
export type OutsideDigitalList = {
  buildId: string
  jobs: OutsideDigitalJob[]
}

const dataBlock =
  /<script\b[^>]*\bid=["']?__NEXT_DATA__["']?[^>]*>([\s\S]*?)<\/script\s*>/i

/**
 * Reads the careers page's `__NEXT_DATA__` JSON block. Null when the page
 * holds no such block, no build number or no `vacancies` array of
 * categories each with its `jobs` array: the page layout changed (CO-R04).
 * Categories without a job leave no entry; a page whose categories hold no
 * job is the empty list.
 */
export function readOutsideDigitalList(
  html: string,
): OutsideDigitalList | null {
  const block = dataBlock.exec(html)
  if (!block) return null
  let data: unknown
  try {
    data = JSON.parse(block[1]!)
  } catch {
    return null
  }
  const buildId = record(data).buildId
  const vacancies = record(record(record(data).props).pageProps).vacancies
  if (typeof buildId !== 'string' || !buildId.trim()) return null
  if (!Array.isArray(vacancies)) return null
  const jobs: OutsideDigitalJob[] = []
  for (const category of vacancies) {
    const listed = record(category).jobs
    if (!Array.isArray(listed)) return null
    jobs.push(...listed.map(record))
  }
  return { buildId: buildId.trim(), jobs }
}

/**
 * The identifier of a listed job: its `id`, a whole number on every
 * recorded entry, as text. Empty when the entry gives none that can stand
 * in an address, so the shared tally rejects it before it is read.
 */
function jobId(job: OutsideDigitalJob): string {
  const id = job.id
  if (typeof id === 'number' && Number.isSafeInteger(id) && id >= 0)
    return String(id)
  if (typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id.trim()))
    return id.trim()
  return ''
}

/** The link of an ad on the site, `https://outside.digital/career/{id}`. */
export const outsideDigitalAdLink = (id: string): string =>
  new URL(`/career/${id}`, outsideDigitalOrigin).href

/**
 * The address of an ad's separate read under a build number (CO-R05):
 * `/_next/data/{buildId}/career/{id}.json`.
 */
export const outsideDigitalAdRead = (buildId: string, id: string): URL =>
  new URL(
    `/_next/data/${encodeURIComponent(buildId)}/career/${id}.json`,
    outsideDigitalOrigin,
  )

/**
 * Translates one listed job into stored ad content without its details
 * (CO-R03): the identifier, the link, the list's title and city. The
 * identifier is empty and the title null when the entry gives none; a job
 * without an identifier is rejected before any read, and one without a
 * title is read and rejected only when its details give no `name` either.
 * The company name is
 * the entry's; the work mode, working time, salary and expiry date stay
 * unknown.
 */
export function translateOutsideDigitalJob(
  job: OutsideDigitalJob,
  companyName: string,
): AdContent {
  const id = jobId(job)
  return {
    jobOfferKey: id,
    url: id ? outsideDigitalAdLink(id) : null,
    title: text(job.job),
    company: companyName,
    description: '',
    locations: locations(job.city),
    isRemote: null,
    isHybrid: null,
    contractTime: null,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { job },
  }
}

/**
 * The details of an ad, `pageProps.vacancyDetails` of its separate read,
 * or null when the body holds none: a failed read of the ad (CO-R05).
 */
export function readOutsideDigitalDetails(
  body: string,
): Record<string, unknown> | null {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return null
  }
  const details = record(record(data).pageProps).vacancyDetails
  return details && typeof details === 'object' && !Array.isArray(details)
    ? (details as Record<string, unknown>)
    : null
}

/**
 * Completes a listed ad with its details (CO-R03): the title `name`, or
 * the list's when it is empty; the description `description` as given; the
 * city of the details, or the list's; the experience level `expirience`
 * (spelled so by the site) as given; the publication date `published_at`.
 * The original record is the details as the site gives them, so the
 * category and the `skills` are kept there only: the description is the
 * `description` field alone, although on every recorded ad `skills` holds
 * titled parts of the ad's text (ASSUMPTION(oferty-pracy-amk.30/ASM-3)).
 */
export function translateOutsideDigitalAd(
  listed: AdContent,
  details: Record<string, unknown>,
): AdContent {
  const city = locations(details.city)
  return {
    ...listed,
    title: text(details.name) ?? listed.title,
    // ASSUMPTION(oferty-pracy-amk.30/ASM-3): the `description` field alone;
    // the titled parts in `skills` stay in the original record.
    description:
      typeof details.description === 'string' ? details.description : '',
    locations: city.length ? city : listed.locations,
    experienceLevel: text(details.expirience),
    validFrom: moment(details.published_at),
    sourceRecord: details,
  }
}

/** The one city an ad gives, as its location; empty left out. */
const locations = (city: unknown): string[] => {
  const value = text(city)
  return value ? [value] : []
}

function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
