import type { AdContent } from '../connector.ts'

/**
 * Translates one Ashby job into stored ad content (AS-R02). Missing
 * information stays null or empty; the identifier is empty and the title
 * null when Ashby gives none, so the shared tally rejects the job. Ashby's
 * `isRemote` is not read: it is also true for hybrid jobs.
 */
export function translateAshbyJob(
  job: unknown,
  companyName: string,
): AdContent {
  const j = record(job)
  const mode = workMode(j.workplaceType)
  return {
    jobOfferKey: text(j.id) ?? '',
    url: text(j.jobUrl),
    title: text(j.title),
    company: companyName,
    description: text(j.descriptionHtml) ?? '',
    locations: locations(j),
    isRemote: mode.isRemote,
    isHybrid: mode.isHybrid,
    contractTime: text(j.employmentType),
    experienceLevel: null,
    validFrom: moment(j.publishedAt),
    validTo: null,
    salaries: salaries(j.compensation),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: job,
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

function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/** The main location, then each other location; empty and repeated left out. */
function locations(j: Record<string, unknown>): string[] {
  const all = [
    text(j.location),
    ...list(j.secondaryLocations).map((s) => text(record(s).location)),
  ]
  return [...new Set(all.filter((value): value is string => value !== null))]
}

function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'Remote') return { isRemote: true, isHybrid: false }
  if (value === 'Hybrid') return { isRemote: false, isHybrid: true }
  if (value === 'OnSite') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

const periods: Record<string, string> = {
  '1 YEAR': 'Year',
  '1 MONTH': 'Month',
  '1 WEEK': 'Week',
  '1 DAY': 'Day',
  '1 HOUR': 'Hour',
}

/**
 * One salary per component of type `Salary` with a numeric bound, over all
 * tiers; identical ranges kept once, a range with the minimum above the
 * maximum left out. Equity, commission and bonus are not salary.
 */
function salaries(value: unknown): Record<string, unknown>[] {
  const components = list(record(value).compensationTiers).flatMap((tier) =>
    list(record(tier).components).map(record),
  )
  const seen = new Set<string>()
  const result: Record<string, unknown>[] = []
  for (const component of components) {
    if (component.compensationType !== 'Salary') continue
    const from = finite(component.minValue)
    const to = finite(component.maxValue)
    if (from === null && to === null) continue
    if (from !== null && to !== null && from > to) continue
    const salary = {
      from,
      to,
      currency: text(component.currencyCode),
      period:
        typeof component.interval === 'string' &&
        Object.hasOwn(periods, component.interval)
          ? periods[component.interval]!
          : null,
      origin: 'employer',
    }
    const key = JSON.stringify(salary)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(salary)
  }
  return result
}
