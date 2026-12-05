import type { AdContent } from '../connector.ts'

/**
 * Translates one Pinpoint posting into stored ad content (PP-R02). Each
 * posting is its own ad, also one of several postings of one job (PP-R03),
 * so its key is the posting id, never the job's. The company name is the
 * entry's; Pinpoint gives none. The publication date and the experience
 * level stay unknown: Pinpoint's list gives neither. The salary is stored
 * only when Pinpoint marks it as shown to candidates. The identifier is
 * empty and the title null when Pinpoint gives none, so the shared tally
 * rejects the posting.
 */
export function translatePinpointPosting(
  posting: unknown,
  origin: URL,
  companyName: string,
): AdContent {
  const p = record(posting)
  const location = text(record(p.location).name)
  return {
    jobOfferKey: identifier(p.id),
    url: link(p.url, origin),
    title: text(p.title),
    company: companyName,
    description: description(p),
    locations: location ? [location] : [],
    ...workMode(p.workplace_type),
    contractTime: text(p.employment_type_text),
    experienceLevel: null,
    validFrom: null,
    validTo: moment(p.deadline_at),
    salaries: salaries(p),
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

/** The posting id as text; Pinpoint gives it as a numeric string. */
function identifier(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value))
    return String(value)
  return text(value) ?? ''
}

/** The posting's link, made absolute on the board's host when relative. */
function link(value: unknown, origin: URL): string | null {
  const url = text(value)
  if (!url) return null
  try {
    return new URL(url, origin).href
  } catch {
    return null
  }
}

function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/** HTML whose text is blank is an empty part. */
const html = (value: unknown): string | null =>
  typeof value === 'string' &&
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
    ? value.trim()
    : null

/** The sections after the description, each with the field of its heading. */
const sections = [
  ['key_responsibilities', 'key_responsibilities_header'],
  ['skills_knowledge_expertise', 'skills_knowledge_expertise_header'],
  ['benefits', 'benefits_header'],
] as const

/**
 * `description`, then the responsibilities, the skills and the benefits,
 * each with its heading as a heading line; parts separated by a blank line,
 * empty parts left out, also with their heading.
 */
function description(p: Record<string, unknown>): string {
  const parts: string[] = []
  const lead = html(p.description)
  if (lead) parts.push(lead)
  for (const [field, header] of sections) {
    const content = html(p[field])
    if (!content) continue
    const heading = text(p[header])
    parts.push(heading ? `${heading}\n${content}` : content)
  }
  return parts.join('\n\n')
}

/** The work mode from `workplace_type`; unknown when absent or another value. */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'remote') return { isRemote: true, isHybrid: false }
  if (value === 'hybrid') return { isRemote: false, isHybrid: true }
  if (value === 'onsite') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

/**
 * Pinpoint's salary periods (`compensation_frequency`). `month` and `year`
 * are confirmed by the recorded lists of 2026-12-05; the others follow the
 * design's proposal.
 */
const periods: Record<string, string> = {
  year: 'Year',
  yearly: 'Year',
  annually: 'Year',
  month: 'Month',
  monthly: 'Month',
  week: 'Week',
  weekly: 'Week',
  day: 'Day',
  daily: 'Day',
  hour: 'Hour',
  hourly: 'Hour',
}

/**
 * One salary given by the employer, only when Pinpoint marks it as shown to
 * candidates and gives a numeric minimum or maximum; a range with the
 * minimum above the maximum is left out.
 */
function salaries(p: Record<string, unknown>): Record<string, unknown>[] {
  if (p.compensation_visible !== true) return []
  const from = finite(p.compensation_minimum)
  const to = finite(p.compensation_maximum)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  const frequency = text(p.compensation_frequency)?.toLowerCase()
  return [
    {
      from,
      to,
      currency: text(p.compensation_currency),
      period:
        frequency && Object.hasOwn(periods, frequency)
          ? periods[frequency]
          : null,
      origin: 'employer',
    },
  ]
}
