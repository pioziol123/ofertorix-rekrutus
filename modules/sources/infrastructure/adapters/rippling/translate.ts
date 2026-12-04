import type { AdContent } from '../connector.ts'

/**
 * The entries of a Rippling list grouped by job: Rippling lists a job once
 * for each of its locations, so entries with the same `id` are one job, in
 * the order the job first appears (RP-R03). An entry without an `id` is a
 * job of its own, for the shared tally to reject.
 */
export function groupRipplingItems(items: readonly unknown[]): unknown[][] {
  const jobs: unknown[][] = []
  const byId = new Map<string, unknown[]>()
  for (const item of items) {
    const id = text(record(item).id)
    const known = id === null ? undefined : byId.get(id)
    if (known) known.push(item)
    else {
      const job = [item]
      jobs.push(job)
      if (id !== null) byId.set(id, job)
    }
  }
  return jobs
}

/**
 * Translates the list entries of one job into stored ad content without its
 * own read (RP-R02): the identifier, link and title of its first entry, every
 * location of its entries and the work mode derived from them, so the shared
 * tally can skip an entry that is not a job ad and reject one without an
 * identifier or a title before any ad is read (RP-R04).
 */
export function translateRipplingListing(
  items: readonly unknown[],
  companyName: string,
): AdContent {
  const entries = items.map(record)
  const first = entries[0] ?? {}
  const places = entries.flatMap((entry) => list(entry.locations).map(record))
  return {
    jobOfferKey: text(first.id) ?? '',
    url: text(first.url),
    title: text(first.name),
    company: companyName,
    description: '',
    locations: [
      ...new Set(
        places
          .map((place) => text(place.name))
          .filter((name): name is string => name !== null),
      ),
    ],
    ...workMode(places.map((place) => place.workplaceType)),
    contractTime: null,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    // ASSUMPTION(oferty-pracy-amk.9/ASM-5): the original record holds every
    // list entry Rippling gave for the job, a job of one entry as one; the
    // read of the job is added to it.
    // ASSUMPTION(oferty-pracy-amk.6/ASM-2): every entry of a job merged from
    // several, the reading of Workable's original record this follows.
    sourceRecord: { listing: [...items] },
  }
}

/**
 * The stored content of a Rippling ad from its own read (RP-R02): the
 * description, working time, publication date and salaries of the read
 * added to what the list gave. Returns null when the read is not a JSON
 * object, which is a failed read. The original record keeps the list
 * entries and the read (ASSUMPTION(oferty-pracy-amk.9/ASM-5)).
 */
export function translateRipplingAd(
  listed: AdContent,
  read: unknown,
): AdContent | null {
  if (!read || typeof read !== 'object' || Array.isArray(read)) return null
  const job = read as Record<string, unknown>
  const description = record(job.description)
  return {
    ...listed,
    description: [description.company, description.role]
      .filter(
        (part): part is string => typeof part === 'string' && !!part.trim(),
      )
      .join('\n\n'),
    contractTime: contractTime(record(job.employmentType).label),
    validFrom: moment(job.createdOn),
    salaries: salaries(job.payRangeDetails),
    sourceRecord: { ...record(listed.sourceRecord), job },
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

/**
 * The work mode of a job from the `workplaceType` of its locations
 * (RP-R02): remote when any location is remote, otherwise hybrid when any is
 * hybrid, otherwise the office; unknown when no location gives one of the
 * three values.
 */
function workMode(types: readonly unknown[]): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  const known = new Set(
    types.filter((type) =>
      ['REMOTE', 'HYBRID', 'ON_SITE'].includes(String(type)),
    ),
  )
  if (!known.size) return { isRemote: null, isHybrid: null }
  const isRemote = known.has('REMOTE')
  // ASSUMPTION(oferty-pracy-amk.9/ASM-2): a job with remote and hybrid
  // locations is remote work only, the most flexible mode of RP-R02.
  return { isRemote, isHybrid: !isRemote && known.has('HYBRID') }
}

/** Rippling's employment types as working time; any other value as given. */
const contractTimes: Record<string, string> = {
  SALARIED_FT: 'Full-time',
  HOURLY_FT: 'Full-time',
  CONTRACTOR: 'Contractor',
  TEMP: 'Temporary',
}

function contractTime(value: unknown): string | null {
  const label = text(value)
  if (label === null) return null
  return Object.hasOwn(contractTimes, label) ? contractTimes[label]! : label
}

/** An ISO moment as an ISO string in UTC, or null. */
function moment(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value))
    return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

const periods: Record<string, string> = {
  YEAR: 'Year',
  MONTH: 'Month',
  WEEK: 'Week',
  DAY: 'Day',
  HOUR: 'Hour',
}

/**
 * One salary per pay range with a numeric start or end, given by the
 * employer; identical ranges kept once, a range starting above its end left
 * out.
 */
function salaries(value: unknown): Record<string, unknown>[] {
  const seen = new Set<string>()
  const result: Record<string, unknown>[] = []
  for (const range of list(value).map(record)) {
    const from = finite(range.rangeStart)
    const to = finite(range.rangeEnd)
    if (from === null && to === null) continue
    if (from !== null && to !== null && from > to) continue
    const frequency = text(range.frequency)
    const salary = {
      from,
      to,
      currency: text(range.currency),
      period:
        frequency !== null && Object.hasOwn(periods, frequency)
          ? periods[frequency]!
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
