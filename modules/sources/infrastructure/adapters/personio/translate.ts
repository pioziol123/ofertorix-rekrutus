import type { AdContent } from '../connector.ts'
import type { XmlRecord, XmlValue } from '../company-list/xml.ts'

/**
 * Translates one `position` of a Personio job list into stored ad content
 * (PS-R02). Personio's list gives no link, work mode, company name or
 * expiry date: the link is the ad's page made from the company identifier
 * and the ad's number, the company name is the entry's, and the work mode
 * and the expiry date stay unknown, also for an office named "Remote",
 * which stays a location. The identifier is empty and the title null when
 * Personio gives none, so the shared tally rejects the position. The
 * original record is the position as read from the list, each element by
 * name with its text or its child elements, as Teamtailor's item is kept.
 */
export function translatePersonioPosition(
  position: XmlRecord,
  origin: URL,
  companyName: string,
): AdContent {
  const id = text(position.id) ?? ''
  return {
    jobOfferKey: id,
    url: id ? personioAdUrl(origin, id) : null,
    title: text(position.name),
    company: companyName,
    description: description(position.jobDescriptions),
    locations: locations(position),
    isRemote: null,
    isHybrid: null,
    contractTime:
      [text(position.schedule), text(position.employmentType)]
        .filter(Boolean)
        .join(', ') || null,
    experienceLevel: text(position.seniority),
    validFrom: moment(text(position.createdAt)),
    validTo: null,
    salaries: salaries(position.salaryInformation),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: position,
  }
}

/** The ad's page on the company's Personio address (PS-R02). */
export function personioAdUrl(origin: URL, id: string): string {
  return new URL(`/job/${encodeURIComponent(id)}`, origin).href
}

const text = (value: XmlValue | undefined): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const list = (value: XmlValue | undefined): XmlValue[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

const record = (value: XmlValue): XmlRecord =>
  typeof value === 'object' && !Array.isArray(value) ? value : {}

/** HTML whose text is blank is an empty part. */
const html = (value: XmlValue | undefined): string | null =>
  typeof value === 'string' &&
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
    ? value.trim()
    : null

/**
 * For each `jobDescription` in order, its `name` as a heading line and its
 * `value`; parts separated by a blank line, empty parts left out.
 */
function description(value: XmlValue | undefined): string {
  const parts: string[] = []
  for (const section of list(value).flatMap((v) =>
    list(record(v).jobDescription),
  )) {
    const content = html(record(section).value)
    if (!content) continue
    const heading = text(record(section).name)
    parts.push(heading ? `${heading}\n${content}` : content)
  }
  return parts.join('\n\n')
}

/**
 * `office`, then each office of `additionalOffices`; empty and repeated
 * values left out.
 */
function locations(position: XmlRecord): string[] {
  const offices = [
    text(position.office),
    ...list(position.additionalOffices).flatMap((v) =>
      list(record(v).office).map(text),
    ),
  ]
  return [...new Set(offices.filter((o): o is string => o !== null))]
}

/** An ISO moment, or null. */
function moment(value: string | null): string | null {
  if (value === null) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/** A number Personio gives as text, e.g. "75000.00", or null. */
function amount(value: XmlValue | undefined): number | null {
  const given = text(value)
  if (given === null) return null
  const number = Number(given)
  return Number.isFinite(number) ? number : null
}

const periods: Record<string, string> = {
  yearly: 'Year',
  monthly: 'Month',
  weekly: 'Week',
  daily: 'Day',
  hourly: 'Hour',
}

/**
 * One salary given by the employer when `salaryInformation` has a numeric
 * `min` or `max`; a range with the minimum above the maximum is left out.
 */
function salaries(value: XmlValue | undefined): Record<string, unknown>[] {
  const salary = record(value ?? {})
  const from = amount(salary.min)
  const to = amount(salary.max)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  const type = text(salary.type)
  return [
    {
      from,
      to,
      currency: text(salary.currencyCode),
      period: (type && periods[type.toLowerCase()]) ?? null,
      origin: 'employer',
    },
  ]
}
