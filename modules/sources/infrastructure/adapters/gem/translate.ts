import type { AdContent } from '../connector.ts'

/**
 * Translates one Gem job post into stored ad content (GM-R02). The company
 * name is the entry's; Gem gives none. The description is Gem's HTML as
 * given. The salary, the experience level and the expiry date stay
 * unknown: Gem gives no field for them. The identifier is empty and the
 * title null when Gem gives none, so the shared tally rejects the post.
 */
export function translateGemPost(
  post: unknown,
  companyName: string,
): AdContent {
  const p = record(post)
  return {
    jobOfferKey: identifier(p.id),
    url: text(p.absolute_url),
    title: text(p.title),
    company: companyName,
    description: typeof p.content === 'string' ? p.content : '',
    locations: locations(p),
    ...workMode(p.location_type),
    contractTime: text(p.employment_type),
    experienceLevel: null,
    validFrom: moment(p.first_published_at),
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: post,
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** The post id as text; Gem gives it as a string. */
function identifier(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value))
    return String(value)
  return text(value) ?? ''
}

function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/**
 * `location.name`, then the name of each office; empty and repeated values
 * left out.
 */
function locations(p: Record<string, unknown>): string[] {
  const names = [
    text(record(p.location).name),
    ...(Array.isArray(p.offices)
      ? p.offices.map((office) => text(record(office).name))
      : []),
  ]
  return [...new Set(names.filter((name): name is string => name !== null))]
}

/**
 * The work mode from `location_type`: remote or hybrid; unknown when absent
 * or any other value (GM-R02), `in_office` included.
 */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'remote') return { isRemote: true, isHybrid: false }
  if (value === 'hybrid') return { isRemote: false, isHybrid: true }
  return { isRemote: null, isHybrid: null }
}
