import type { AdContent } from '../connector.ts'

export const bendingSpoonsCareersPage = 'https://jobs.bendingspoons.com/'

/**
 * Whether a position of the page is open: its `status` is exactly
 * "active". Any other status, or none, is a closed position (CB-R05).
 */
export const isActivePosition = (position: unknown): boolean =>
  record(position).status === 'active'

/**
 * Translates one position of Bending Spoons' careers page into stored ad
 * content (CB-R03). The company name is the entry's. The salary,
 * experience level and dates stay unknown. The identifier is empty and the
 * title null when the page gives none, so the shared tally rejects the
 * position. The original record is the position as the page gives it, its
 * `status` included.
 */
export function translateBendingSpoonsPosition(
  position: unknown,
  companyName: string,
): AdContent {
  const p = record(position)
  const id = text(p.id)
  return {
    jobOfferKey: id ?? '',
    url: id
      ? `${bendingSpoonsCareersPage}positions/${encodeURIComponent(id)}`
      : null,
    title: text(p.jobTitle),
    company: companyName,
    description: description(p),
    locations: locations(p),
    ...workMode(p),
    contractTime: contractTime(p),
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: p,
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

/** The design's headings of the three lists; the page gives none. */
const lists = [
  { key: 'responsibilities', heading: 'Responsibilities' },
  { key: 'requirements', heading: 'Requirements' },
  { key: 'sellingPoints', heading: 'What we offer' },
] as const

/**
 * The description (CB-R03): `highLevelDescription`, then each of the
 * responsibilities, requirements and what the company offers as a heading
 * line followed by its items as list items, in HTML as the page gives it;
 * parts separated by a blank line, empty parts and items left out.
 */
function description(p: Record<string, unknown>): string {
  const parts = [text(p.highLevelDescription)]
  for (const { key, heading } of lists) {
    const items = array(p[key])
      .map(listItem)
      .filter((item): item is string => item !== null)
    if (items.length)
      parts.push(
        `${heading}\n<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`,
      )
  }
  return parts.filter(Boolean).join('\n\n')
}

/**
 * One item of a list as list item content: a text is HTML as the page
 * gives it.
 * ASSUMPTION(oferty-pracy-amk.28/ASM-2): an item the page gives as an
 * object with a `title` and a `description` (every requirement and selling
 * point) is its title in bold, a colon and its description as given; an
 * empty title or description is left out with the colon.
 */
function listItem(item: unknown): string | null {
  if (typeof item === 'string') return text(item)
  const { title, description } = record(item)
  const heading = text(title)
  const body = text(description)
  if (heading && body) return `<strong>${escapeHtml(heading)}</strong>: ${body}`
  return heading ? `<strong>${escapeHtml(heading)}</strong>` : body
}

/**
 * The office locations, then the extra countries the position allows remote
 * work from; empty and repeated values left out (CB-R03).
 * ASSUMPTION(oferty-pracy-amk.28/ASM-2): an office the page gives as an
 * object is its `title` (e.g. "Milan (Italy)"), a country given as an
 * object its `name` (e.g. "United States"); a text is itself.
 */
function locations(p: Record<string, unknown>): string[] {
  const values = [
    ...array(p.officeLocations).map((o) =>
      typeof o === 'string' ? text(o) : text(record(o).title),
    ),
    ...remoteCountries(p),
  ].filter((value): value is string => value !== null)
  return [...new Set(values)]
}

/** The names of the extra countries the position allows remote work from. */
const remoteCountries = (p: Record<string, unknown>): (string | null)[] =>
  array(p.additionalRemoteWorkCountries).map((c) =>
    typeof c === 'string' ? text(c) : text(record(c).name),
  )

/**
 * The work mode (CB-R03): remote when the position allows remote work in
 * the default countries or from an extra country; otherwise the office when
 * it names an office; otherwise unknown.
 */
function workMode(p: Record<string, unknown>): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (
    p.availableAsRemoteInDefaultCountries === true ||
    array(p.additionalRemoteWorkCountries).length > 0
  )
    return { isRemote: true, isHybrid: false }
  if (array(p.officeLocations).length)
    return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

/**
 * The working time (CB-R03): the contract types, then the work schedule,
 * each as the page gives it (e.g. "permanent, fixed_term, full_time"),
 * joined with ", "; null when both are empty.
 */
function contractTime(p: Record<string, unknown>): string | null {
  const values = [...array(p.typesOfContract), p.workSchedule]
    .map(text)
    .filter((value): value is string => value !== null)
  return values.length ? values.join(', ') : null
}
