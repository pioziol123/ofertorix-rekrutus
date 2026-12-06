import type { AdContent } from '../connector.ts'

/**
 * Translates one HiBob ad into stored ad content (HB-R02). The company name
 * is the entry's: HiBob gives none in its list. HiBob gives no ad link
 * either, so the link is the ad's page made from the company's careers host
 * and the ad's id (`adUrl`). The experience level and the expiry date stay
 * unknown. The identifier is empty and the title null when HiBob gives
 * none, so the shared tally rejects the ad. The original record is the ad
 * as HiBob gave it.
 */
export function translateHiBobAd(
  ad: unknown,
  companyName: string,
  adUrl: (id: string) => string,
): AdContent {
  const a = record(ad)
  const id = text(a.id)
  return {
    jobOfferKey: id ?? '',
    url: id ? adUrl(id) : null,
    title: text(a.title),
    company: companyName,
    description: description(a),
    locations: locations(a),
    ...workMode(a),
    contractTime: text(a.employmentType),
    experienceLevel: null,
    validFrom: moment(a.publishedAt),
    validTo: null,
    salaries: salaries(a),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: ad,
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

function moment(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

/**
 * The parts of the description in HiBob's order, each with the heading line
 * the design names when HiBob gives no label of its own; the description
 * itself has none of the design's.
 */
// ASSUMPTION(oferty-pracy-amk.19/ASM-6): the fifth titled part HiBob gives
// in `payTransparencySalaryAdditionalInfo`, labelled in
// `sectionLabels.payTransparencySalary`, is not a part of the description:
// the design keeps the pay transparency fields only in the original record.
const sections = [
  { key: 'description', heading: null },
  { key: 'responsibilities', heading: 'Responsibilities' },
  { key: 'requirements', heading: 'Requirements' },
  { key: 'benefits', heading: 'Benefits' },
] as const

/**
 * HiBob's description, then its responsibilities, requirements and benefits,
 * each after its heading line; parts separated by a blank line, empty parts
 * left out with their heading (HB-R02).
 */
function description(a: Record<string, unknown>): string {
  const labels = record(a.sectionLabels)
  const parts: string[] = []
  for (const { key, heading: fixed } of sections) {
    const content = typeof a[key] === 'string' ? a[key].trim() : ''
    if (!content) continue
    // ASSUMPTION(oferty-pracy-amk.19/ASM-3): HiBob's own label of the part
    // (`sectionLabels`) is its heading when given; the design's fixed
    // heading otherwise.
    const heading = text(labels[key]) ?? fixed
    parts.push(heading ? `${heading}\n${content}` : content)
  }
  return parts.join('\n\n')
}

/** `site` and `country`, each as given; empty and repeated values left out. */
function locations(a: Record<string, unknown>): string[] {
  const values = [text(a.site), text(a.country)].filter(
    (value): value is string => value !== null,
  )
  return [...new Set(values)]
}

/**
 * The work mode: remote or on-site; unknown when HiBob gives none or
 * another value, hybrid included (HB-R02).
 */
function workMode(a: Record<string, unknown>): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the design's values `remote` and
  // `on_site` are given in `workspaceTypeId`; `workspaceType` holds HiBob's
  // labels "Remote", "On site" and "Hybrid".
  const value = a.workspaceTypeId
  if (value === 'remote') return { isRemote: true, isHybrid: false }
  if (value === 'on_site') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}

/** HiBob's salary periods; any other value gives no period. */
const periods: Record<string, string> = { Annual: 'Year' }

/**
 * One salary given by the employer when HiBob gives a numeric minimum or
 * maximum in its pay transparency fields; a range with the minimum above
 * the maximum is left out, and a currency or period without an amount is
 * no salary. The text of `payTransparencySalaryAdditionalInfo` is not read
 * (ASSUMPTION(oferty-pracy-amk.19/ASM-6)).
 */
function salaries(a: Record<string, unknown>): Record<string, unknown>[] {
  // ASSUMPTION(oferty-pracy-amk.19/ASM-5): HiBob was seen giving a salary,
  // so the salary is read from its pay transparency fields.
  const from = finite(a.payTransparencyMinSalary)
  const to = finite(a.payTransparencyMaxSalary)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  const period =
    typeof a.payTransparencySalaryPayPeriod === 'string'
      ? a.payTransparencySalaryPayPeriod
      : ''
  return [
    {
      from,
      to,
      currency: text(a.payTransparencySalaryCurrency),
      period: Object.hasOwn(periods, period) ? periods[period] : null,
      origin: 'employer',
    },
  ]
}
