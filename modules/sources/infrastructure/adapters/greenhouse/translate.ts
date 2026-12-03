import type { AdContent } from '../connector.ts'

/**
 * Translates one Greenhouse post into stored ad content (GH-R02). Each post
 * is its own ad, also one of several posts of one job (GH-R03), so its key
 * is the post id, never `internal_job_id`. The company name is the entry's,
 * not the post's `company_name`. Work mode, working time and seniority live
 * only in each company's own `metadata` and the pay period only in the
 * range's text, so they stay unknown. Missing information stays null or
 * empty; the identifier is empty and the title null when Greenhouse gives
 * none, so the shared tally rejects the post.
 */
export function translateGreenhousePost(
  post: unknown,
  companyName: string,
): AdContent {
  const p = record(post)
  const location = text(record(p.location).name)
  return {
    jobOfferKey: identifier(p.id),
    url: text(p.absolute_url),
    title: text(p.title),
    company: companyName,
    description: decodeEntities(typeof p.content === 'string' ? p.content : ''),
    locations: location ? [location] : [],
    isRemote: null,
    isHybrid: null,
    contractTime: null,
    experienceLevel: null,
    validFrom: moment(p.first_published),
    validTo: null,
    salaries: salaries(p.pay_input_ranges),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: post,
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** The post id as text; Greenhouse gives it as a number. */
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

const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

/**
 * Greenhouse gives the description as HTML escaped once more as HTML
 * entities; decoding once, in a single pass, gives the HTML. Entities of the
 * HTML itself, escaped as `&amp;nbsp;`, stay entities of the HTML.
 */
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name) return named[name.toLowerCase()] ?? entity
      const code = decimal ? Number(decimal) : Number.parseInt(hex!, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
    },
  )
}

/**
 * One salary per pay range with a numeric bound, in whole units from cents,
 * given by the employer; the period is unknown because Greenhouse states it
 * only in the range's text. A range with the minimum above the maximum is
 * left out.
 */
function salaries(value: unknown): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = []
  for (const range of list(value).map(record)) {
    const from = finite(range.min_cents)
    const to = finite(range.max_cents)
    if (from === null && to === null) continue
    if (from !== null && to !== null && from > to) continue
    result.push({
      from: from === null ? null : from / 100,
      to: to === null ? null : to / 100,
      currency: text(range.currency_type),
      period: null,
      origin: 'employer',
    })
  }
  return result
}
