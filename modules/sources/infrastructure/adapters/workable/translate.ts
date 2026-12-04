import type { AdContent } from '../connector.ts'

/**
 * Groups the rows of a Workable list into jobs (WK-R03): Workable lists a
 * job once per location, so rows sharing a `shortcode` are one job, in the
 * order its first row appears. A row without a `shortcode` is a job of its
 * own, which the shared tally rejects.
 */
export function groupWorkableRows(rows: readonly unknown[]): unknown[][] {
  const groups: unknown[][] = []
  const byCode = new Map<string, unknown[]>()
  for (const row of rows) {
    const code = text(record(row).shortcode)
    const group = code ? byCode.get(code) : undefined
    if (group) {
      group.push(row)
      continue
    }
    const created = [row]
    groups.push(created)
    if (code) byCode.set(code, created)
  }
  return groups
}

/**
 * Translates one Workable job, given as all its rows, into stored ad content
 * (WK-R02). The ad is built from the first row, with the locations of every
 * row (WK-R03). The company name is the entry's, not the account's name.
 * Workable marks only remote work, so any other job has an unknown work
 * mode; it gives no salary or expiry date. The identifier is empty and the
 * title null when Workable gives none, so the shared tally rejects the job.
 * The original record is the job's rows as Workable gave them.
 */
export function translateWorkableJob(
  rows: readonly unknown[],
  companyName: string,
): AdContent {
  const first = record(rows[0])
  const remote = first.telecommuting === true
  return {
    jobOfferKey: text(first.shortcode) ?? '',
    url: text(first.url),
    title: text(first.title),
    company: companyName,
    description: typeof first.description === 'string' ? first.description : '',
    locations: locations(rows),
    isRemote: remote ? true : null,
    isHybrid: remote ? false : null,
    contractTime: text(first.employment_type),
    experienceLevel: text(first.experience),
    validFrom: day(first.published_on),
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    // ASSUMPTION(oferty-pracy-amk.6/ASM-2): the original record of a job is
    // every row Workable gave for it, a one-row job included, not its first row.
    sourceRecord: [...rows],
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/**
 * One value per row: its `city`, `state` and `country` joined by ", " with
 * empty parts left out; empty and repeated values are left out.
 */
function locations(rows: readonly unknown[]): string[] {
  const result: string[] = []
  for (const row of rows.map(record)) {
    const location = [text(row.city), text(row.state), text(row.country)]
      .filter(Boolean)
      .join(', ')
    if (location && !result.includes(location)) result.push(location)
  }
  return result
}

/** A publication day `YYYY-MM-DD` as the start of that day in UTC, or null. */
function day(value: unknown): string | null {
  const given = text(value)
  if (!given || !/^\d{4}-\d{2}-\d{2}$/.test(given)) return null
  const date = new Date(`${given}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(given)
    ? date.toISOString()
    : null
}
