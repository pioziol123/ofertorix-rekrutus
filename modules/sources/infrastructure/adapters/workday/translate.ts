import type { AdContent } from '../connector.ts'

/**
 * Translates one entry of a Workday list page into stored ad content
 * without its own read: the identifier is the entry's `externalPath`, the
 * path of its separate read, and the title its list title, so the shared
 * tally can skip an entry that is not a job ad, reject one without a path or
 * a title, and count a repeated path before any ad is read (WD-R04, WD-R05).
 */
export function translateWorkdayListing(
  posting: unknown,
  companyName: string,
): AdContent {
  const p = record(posting)
  return {
    jobOfferKey: text(p.externalPath) ?? '',
    url: null,
    title: text(p.title),
    company: companyName,
    description: '',
    locations: [],
    isRemote: null,
    isHybrid: null,
    contractTime: null,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { listing: posting },
  }
}

/**
 * The stored content of a Workday ad from its own read (WD-R02): every field
 * comes from `jobPostingInfo`, its identifier included, which stays the same
 * when the title, and with it the path, changes. Returns null when the read
 * has no `jobPostingInfo`, which is a failed read. The original record keeps
 * the list entry and the read's `jobPostingInfo`.
 */
export function translateWorkdayAd(
  listed: AdContent,
  read: unknown,
): AdContent | null {
  const info = record(record(read).jobPostingInfo)
  if (!Object.keys(info).length) return null
  const mode = workMode(info.remoteType)
  return {
    ...listed,
    jobOfferKey: text(info.id) ?? '',
    url: text(info.externalUrl),
    title: text(info.title),
    description:
      typeof info.jobDescription === 'string' ? info.jobDescription : '',
    locations: locations(info.location, info.additionalLocations),
    isRemote: mode.isRemote,
    isHybrid: mode.isHybrid,
    contractTime: text(info.timeType),
    experienceLevel: null,
    validFrom: day(info.startDate),
    validTo: day(info.endDate),
    salaries: [],
    sourceRecord: {
      ...record(listed.sourceRecord),
      jobPostingInfo: info,
    },
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/**
 * Workday's remote-work label of the tenant: `Remote` is remote work,
 * `Hybrid` hybrid, `In Office` the office, and Zendesk's `Fully Flexible`
 * remote work (owner, 2026-11-27). Absent or any other label leaves both
 * unknown.
 */
const workModes: Record<
  string,
  { isRemote: boolean; isHybrid: boolean } | undefined
> = {
  Remote: { isRemote: true, isHybrid: false },
  Hybrid: { isRemote: false, isHybrid: true },
  'In Office': { isRemote: false, isHybrid: false },
  'Fully Flexible': { isRemote: true, isHybrid: false },
}

function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  const label = text(value)
  const mode = label === null ? undefined : workModes[label]
  return mode ?? { isRemote: null, isHybrid: null }
}

/**
 * The main location, then each other one; empty and repeated values are
 * left out.
 */
function locations(main: unknown, others: unknown): string[] {
  const all = [main, ...(Array.isArray(others) ? others : [])]
    .map(text)
    .filter((value): value is string => value !== null)
  return [...new Set(all)]
}

/** `YYYY-MM-DD` as the start of that day in UTC, or null. */
function day(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
    ? date.toISOString()
    : null
}
