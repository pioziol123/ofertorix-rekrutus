import type { AdContent } from '../connector.ts'

/**
 * Translates one Lever posting into stored ad content (L1-R02). Missing
 * information stays null or empty; the identifier is empty and the title
 * null when Lever gives none, so the shared tally rejects the posting.
 */
export function translateLeverPosting(
  posting: unknown,
  companyName: string,
): AdContent {
  const p = record(posting)
  const categories = record(p.categories)
  const mode = workMode(p.workplaceType)
  return {
    jobOfferKey: text(p.id) ?? '',
    url: text(p.hostedUrl),
    title: text(p.text),
    company: companyName,
    description: description(p),
    locations: locations(categories),
    isRemote: mode.isRemote,
    isHybrid: mode.isHybrid,
    contractTime: text(categories.commitment),
    experienceLevel: null,
    validFrom:
      typeof p.createdAt === 'number' && Number.isFinite(p.createdAt)
        ? new Date(p.createdAt).toISOString()
        : null,
    validTo: null,
    salaries: salaries(p.salaryRange),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: posting,
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/**
 * The main description, each list under its heading line, then the
 * additional information; parts separated by a blank line, empty parts
 * left out.
 */
function description(p: Record<string, unknown>): string {
  const lists = Array.isArray(p.lists) ? p.lists : []
  return [
    text(p.descriptionPlain),
    ...lists.map((list) => {
      const { text: heading, content } = record(list)
      return [text(heading), text(content)].filter(Boolean).join('\n') || null
    }),
    text(p.additionalPlain),
  ]
    .filter(Boolean)
    .join('\n\n')
}

function locations(categories: Record<string, unknown>): string[] {
  const all = Array.isArray(categories.allLocations)
    ? categories.allLocations
    : []
  return (all.length ? all : [categories.location])
    .map(text)
    .filter((value): value is string => value !== null)
}

function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'remote') return { isRemote: true, isHybrid: false }
  if (value === 'hybrid') return { isRemote: false, isHybrid: true }
  if (value === 'onsite') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

const periods: Record<string, string> = {
  'per-year-salary': 'Year',
  'per-month-salary': 'Month',
  'per-week-salary': 'Week',
  'per-day-wage': 'Day',
  'per-hour-wage': 'Hour',
}

function salaries(value: unknown): Record<string, unknown>[] {
  const range = record(value)
  const from = finite(range.min)
  const to = finite(range.max)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  return [
    {
      from,
      to,
      currency: text(range.currency),
      period:
        typeof range.interval === 'string' &&
        Object.hasOwn(periods, range.interval)
          ? periods[range.interval]
          : null,
      origin: 'employer',
    },
  ]
}
