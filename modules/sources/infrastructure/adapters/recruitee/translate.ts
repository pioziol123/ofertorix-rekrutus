import type { AdContent } from '../connector.ts'

/**
 * Translates one Recruitee offer into stored ad content (RC-R02). The
 * company name is the entry's, not the offer's `company_name`. Missing
 * information stays null or empty; the identifier is empty and the title
 * null when Recruitee gives none, so the shared tally rejects the offer.
 */
export function translateRecruiteeOffer(
  offer: unknown,
  companyName: string,
): AdContent {
  const o = record(offer)
  const marked = o.remote === true || o.hybrid === true || o.on_site === true
  return {
    jobOfferKey: identifier(o.id),
    url: text(o.careers_url),
    title: text(o.title),
    company: companyName,
    description: description(o),
    locations: locations(o),
    isRemote: marked ? o.remote === true : null,
    isHybrid: marked ? o.hybrid === true : null,
    contractTime: text(o.employment_type_code),
    experienceLevel: text(o.experience_code),
    validFrom: moment(o.published_at),
    validTo: moment(o.close_at),
    salaries: salaries(o.salary),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: offer,
  }
}

/**
 * Whether the offer carries the tag "talentpool", in any case and with or
 * without spaces or hyphens: a talent pool, not a job ad, whatever its
 * title (RC-R03).
 */
export function isTalentPoolOffer(offer: unknown): boolean {
  return list(record(offer).tags).some(
    (tag) =>
      typeof tag === 'string' &&
      tag.toLowerCase().replace(/[\s-]/g, '') === 'talentpool',
  )
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** The offer id as text; Recruitee gives it as a number. */
function identifier(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value))
    return String(value)
  return text(value) ?? ''
}

/**
 * HTML whose text is blank, e.g. Red Sky's requirements `<p> </p>`, is an
 * empty part.
 */
const html = (value: unknown): string | null =>
  typeof value === 'string' &&
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
    ? value.trim()
    : null

/**
 * The description, then the heading line "Requirements" and the
 * requirements; parts separated by a blank line, empty parts left out.
 */
function description(o: Record<string, unknown>): string {
  const requirements = html(o.requirements)
  return [html(o.description), requirements && `Requirements\n${requirements}`]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * Every location Recruitee gives: the name of each entry of `locations`,
 * empty and repeated names left out, or `location` when no entry has a
 * name.
 */
function locations(o: Record<string, unknown>): string[] {
  // ASSUMPTION(oferty-pracy-amk.7/ASM-2): each entry of `locations` is an
  // object whose `name` is the one text of that location; its names replace
  // the summary `location`, which reads "Remote job" for a remote offer.
  const names = [
    ...new Set(
      list(o.locations)
        .map((entry) => text(record(entry).name))
        .filter((name): name is string => name !== null),
    ),
  ]
  if (names.length) return names
  const location = text(o.location)
  return location ? [location] : []
}

/**
 * A moment as Recruitee writes it, `YYYY-MM-DD HH:MM:SS UTC`, as an ISO
 * moment, or null.
 */
function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const utc = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/.exec(value.trim())
  const date = new Date(utc ? `${utc[1]}T${utc[2]}Z` : value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/** A number Recruitee gives as text, e.g. "120000", or null. */
function amount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !value.trim()) return null
  const number = Number(value.trim())
  return Number.isFinite(number) ? number : null
}

const periods: Record<string, string> = { year: 'Year', month: 'Month' }

/**
 * One salary given by the employer when its minimum or maximum is a
 * number; a range with the minimum above the maximum is left out.
 */
function salaries(value: unknown): Record<string, unknown>[] {
  const salary = record(value)
  const from = amount(salary.min)
  const to = amount(salary.max)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  const period = text(salary.period)
  return [
    {
      from,
      to,
      currency: text(salary.currency),
      period: (period && periods[period.toLowerCase()]) ?? null,
      origin: 'employer',
    },
  ]
}
