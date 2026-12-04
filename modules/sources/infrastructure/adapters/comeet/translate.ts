import type { AdContent } from '../connector.ts'

/** One position of a Comeet list, as Comeet gives it. */
export type ComeetPosition = Record<string, unknown>

/**
 * Translates one position of a Comeet list into stored ad content (CM-R02).
 * The link is the ad on the company's own page, or on Comeet's hosted page
 * when the company gives none; salary, publication and expiry dates stay
 * unknown, since Comeet gives only the date of the last change. The
 * identifier is empty and the title null when Comeet gives none, so the
 * shared tally rejects the position. The original record is the position as
 * Comeet gave it without the widget key (`withoutKey`).
 */
export function translateComeetPosition(
  position: ComeetPosition,
  companyName: string,
  key: string,
): AdContent {
  const location = record(position.location)
  return {
    jobOfferKey: text(position.uid) ?? '',
    url:
      text(position.url_active_page) ?? text(position.url_comeet_hosted_page),
    title: text(position.name),
    company: companyName,
    description: description(position),
    locations: locations(location),
    ...workMode(text(position.workplace_type), location.is_remote),
    contractTime: text(position.employment_type),
    experienceLevel: text(position.experience_level),
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: withoutKey(position, key),
  }
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/** HTML whose text is blank is an empty part. */
const html = (value: unknown): string | null =>
  typeof value === 'string' &&
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
    ? value.trim()
    : null

/**
 * The description sections sorted by `order`, each `name` as a heading line
 * followed by its `value`; parts separated by a blank line, empty parts
 * left out. A section without an order keeps its place after those with
 * one.
 */
function description(position: ComeetPosition): string {
  // ASSUMPTION(oferty-pracy-amk.13/ASM-3): the keyed list read with
  // `details=true` gives the sections as `details`, not as
  // `custom_fields.details`.
  const sections = Array.isArray(position.details)
    ? position.details.map(record)
    : []
  const order = (section: Record<string, unknown>) =>
    typeof section.order === 'number' && Number.isFinite(section.order)
      ? section.order
      : Number.POSITIVE_INFINITY
  const parts: string[] = []
  for (const section of [...sections].sort((a, b) => order(a) - order(b))) {
    const content = html(section.value)
    if (!content) continue
    const heading = text(section.name)
    parts.push(heading ? `${heading}\n${content}` : content)
  }
  return parts.join('\n\n')
}

/**
 * `location.name`, or its city and country joined with ", " when the name
 * is empty; no location when Comeet gives none.
 */
function locations(location: Record<string, unknown>): string[] {
  const name =
    text(location.name) ??
    ([text(location.city), text(location.country)].filter(Boolean).join(', ') ||
      null)
  return name ? [name] : []
}

/**
 * The work mode from `workplace_type`; when it is absent or another value,
 * remote when `location.is_remote` is true, otherwise unknown.
 */
function workMode(
  workplace: string | null,
  isRemote: unknown,
): { isRemote: boolean | null; isHybrid: boolean | null } {
  if (workplace === 'Remote') return { isRemote: true, isHybrid: false }
  if (workplace === 'Hybrid') return { isRemote: false, isHybrid: true }
  if (workplace === 'On-site') return { isRemote: false, isHybrid: false }
  return isRemote === true
    ? { isRemote: true, isHybrid: false }
    : { isRemote: null, isHybrid: null }
}

/**
 * The position with the widget key taken out of every text it appears in:
 * Comeet's `position_url` carries it as its `token` parameter, which is
 * left out with its name; any other occurrence is removed. The key is never
 * stored (CM-R03).
 */
export function withoutKey<T>(value: T, key: string): T {
  // ASSUMPTION(oferty-pracy-amk.13/ASM-4): the original record is the
  // position as Comeet gave it with the key removed, not left out of it.
  if (!key) return value
  if (typeof value === 'string') {
    const removed = value
      .replace(new RegExp(`([?&])token=${escape(key)}(&?)`, 'g'), (_m, p, a) =>
        a ? p : '',
      )
      .replaceAll(key, '')
    return removed as T
  }
  if (Array.isArray(value))
    return value.map((item: unknown) => withoutKey(item, key)) as T
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [
        name,
        withoutKey(item, key),
      ]),
    ) as T
  return value
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
