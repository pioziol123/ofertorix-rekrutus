import type { AdContent } from '../connector.ts'

/**
 * Translates one entry of a BambooHR list into stored ad content without
 * its description (BH-R02): the identifier, title, location, work mode and
 * working time come from the list. The identifier is empty and the title
 * null when BambooHR gives none, so the shared tally rejects the entry
 * before its ad is read. The company name is the entry's.
 */
export function translateBambooHrListing(
  listing: unknown,
  companyName: string,
): AdContent {
  const l = record(listing)
  const mode = workMode(l.locationType)
  return {
    jobOfferKey: text(l.id) ?? '',
    url: null,
    title: text(l.jobOpeningName),
    company: companyName,
    description: '',
    locations: location(record(l.atsLocation), record(l.location)),
    isRemote: mode.isRemote,
    isHybrid: mode.isHybrid,
    contractTime: text(l.employmentStatusLabel),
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
 * Completes a listed ad with its own read (BH-R02, BH-R03): the link, the
 * description, the minimum experience and the publication date. Returns
 * null when the read has no `result.jobOpening`, which is a failed read.
 */
export function translateBambooHrAd(
  listed: AdContent,
  read: unknown,
): AdContent | null {
  const opening = record(record(record(read).result).jobOpening)
  if (!Object.keys(opening).length) return null
  return {
    ...listed,
    url: text(opening.jobOpeningShareUrl),
    description:
      typeof opening.description === 'string' ? opening.description : '',
    experienceLevel: text(opening.minimumExperience),
    validFrom: day(opening.datePosted),
    sourceRecord: { ...record(listed.sourceRecord), jobOpening: opening },
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** `"1"` is remote and `"0"` on site; any other value leaves both unknown. */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === '1') return { isRemote: true, isHybrid: false }
  if (value === '0') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

/**
 * One location: the city, the state or else the province, and the country
 * of `atsLocation`; when all are empty, the city and state of `location`.
 * Empty parts are left out; nothing remaining gives no location.
 */
function location(
  ats: Record<string, unknown>,
  plain: Record<string, unknown>,
): string[] {
  const join = (parts: unknown[]) =>
    parts
      .map(text)
      .filter((part): part is string => part !== null)
      .join(', ')
  const value =
    join([ats.city, text(ats.state) ?? ats.province, ats.country]) ||
    join([plain.city, plain.state])
  return value ? [value] : []
}

/** `YYYY-MM-DD` as the start of that day in UTC, or null. */
function day(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
    ? date.toISOString()
    : null
}
