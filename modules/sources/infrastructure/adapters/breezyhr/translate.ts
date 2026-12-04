import type { AdContent } from '../connector.ts'
import { findElement, hasClass, readablePage } from '../company-list/page.ts'

/**
 * Translates one entry of a Breezy HR list into stored ad content without
 * its description, which only the ad's page gives (BZ-R02, BZ-R03): the
 * identifier (`id`), the link (`url`), the title (`name`), every location,
 * the work mode, the working time (`type.name`) and the publication date
 * (`published_date`). The identifier is empty and the title null when the
 * entry gives none, so the shared tally rejects it before its page is read.
 * The company name is the entry's; the salary (Breezy HR gives it only as
 * text), the experience level and the expiry date stay unknown.
 */
export function translateBreezyHrListing(
  value: unknown,
  companyName: string,
): AdContent {
  const listing = record(value)
  const places = list(listing.locations).map(record)
  return {
    jobOfferKey: text(listing.id) ?? '',
    url: text(listing.url),
    title: text(listing.name),
    company: companyName,
    description: '',
    locations: locations(places),
    ...workMode(places),
    contractTime: text(record(listing.type).name),
    experienceLevel: null,
    validFrom: moment(listing.published_date),
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    // ASSUMPTION(oferty-pracy-amk.11/ASM-2): the original record is the list
    // entry as Breezy HR gave it; the ad page's description is added to it,
    // not the page's HTML.
    sourceRecord: { listing: value },
  }
}

/**
 * The description of a Breezy HR ad page: the inner HTML of its element
 * `div.description`, as the page gives it. Null when the page has no such
 * element or the element is empty, which is a failed read of the ad
 * (BZ-R03).
 */
export function readBreezyHrDescription(html: string): string | null {
  const element = findElement(
    readablePage(html),
    (e) => e.name === 'div' && hasClass(e, 'description'),
  )
  const description = element?.inner.trim()
  return description ? description : null
}

/**
 * Completes a listed ad with the description of its own page (BZ-R02). The
 * original record keeps the list entry and the description read
 * (ASSUMPTION(oferty-pracy-amk.11/ASM-2)).
 */
export function translateBreezyHrAd(
  listed: AdContent,
  description: string,
): AdContent {
  return {
    ...listed,
    description,
    // ASSUMPTION(oferty-pracy-amk.11/ASM-2)
    sourceRecord: { ...record(listed.sourceRecord), page: { description } },
  }
}

/**
 * Every location Breezy HR gives (BZ-R02): of each entry of `locations[]`,
 * its `city`, its state's and its country's `name` joined by ", ", empty
 * parts left out; empty and repeated values left out.
 */
function locations(places: readonly Record<string, unknown>[]): string[] {
  const values = places
    .map((place) =>
      [text(place.city), named(place.state), named(place.country)]
        .filter((part): part is string => part !== null)
        .join(', '),
    )
    .filter(Boolean)
  return [...new Set(values)]
}

/**
 * The work mode as Breezy HR marks it on the primary location, or on the
 * first one when none is primary (BZ-R02): `remote` or `remote-location` is
 * remote work, `hybrid` is hybrid work, and anything else, the mark absent
 * included, leaves the mode unknown.
 */
function workMode(places: readonly Record<string, unknown>[]): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  const place = places.find((p) => p.primary === true) ?? places[0] ?? {}
  const mark = record(place.remote_details).value
  if (mark === 'remote' || mark === 'remote-location')
    return { isRemote: true, isHybrid: false }
  if (mark === 'hybrid') return { isRemote: false, isHybrid: true }
  return { isRemote: null, isHybrid: null }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** The `name` of a part such as `{ id: 'NY', name: 'New York' }`, or its text. */
const named = (value: unknown): string | null =>
  typeof value === 'string' ? text(value) : text(record(value).name)

/** An ISO moment as an ISO string in UTC, or null. */
function moment(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value))
    return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}
