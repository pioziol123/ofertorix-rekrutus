import type { AdContent } from '../connector.ts'

/**
 * Translates one Nodi job offer into stored ad content (ND-R02). The company
 * name is the entry's, whatever Nodi gives. The description is Nodi's HTML
 * as given. The expiry date stays unknown. The identifier is empty and the
 * title null when Nodi gives none, so the shared tally rejects the offer.
 * The original record is the offer as Nodi gave it without its
 * `evaluation_framework`, which is internal to Nodi and not kept.
 */
export function translateNodiOffer(
  offer: unknown,
  companyName: string,
): AdContent {
  const o = record(offer)
  const location = text(o.location)
  return {
    jobOfferKey: text(o.id) ?? '',
    url: text(o.magic_link),
    title: text(o.title),
    company: companyName,
    description: typeof o.description === 'string' ? o.description : '',
    locations: location ? [location] : [],
    ...workMode(o.modality),
    contractTime: text(o.type),
    experienceLevel: text(o.seniority),
    validFrom: moment(o.created_at),
    validTo: null,
    salaries: salaries(o),
    skills: [],
    qualificationUnknown: [],
    sourceRecord: withoutEvaluationFramework(offer),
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

function withoutEvaluationFramework(offer: unknown): unknown {
  if (!offer || typeof offer !== 'object' || Array.isArray(offer)) return offer
  const { evaluation_framework: _internal, ...kept } = offer as Record<
    string,
    unknown
  >
  return kept
}

/**
 * The work mode from `modality`: remote or hybrid; unknown when absent or
 * any other value (ND-R02).
 */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'Remote') return { isRemote: true, isHybrid: false }
  if (value === 'Hybrid') return { isRemote: false, isHybrid: true }
  return { isRemote: null, isHybrid: null }
}

/** Nodi's salary periods (`frequency`); any other value gives no period. */
const periods: Record<string, string> = { Annual: 'Year', Monthly: 'Month' }

/**
 * One salary given by the employer when Nodi gives a numeric minimum or
 * maximum; a range with the minimum above the maximum is left out. A
 * currency and period without an amount is no salary.
 */
function salaries(o: Record<string, unknown>): Record<string, unknown>[] {
  const from = finite(o.min_salary)
  const to = finite(o.max_salary)
  if (from === null && to === null) return []
  if (from !== null && to !== null && from > to) return []
  const frequency = typeof o.frequency === 'string' ? o.frequency : ''
  return [
    {
      from,
      to,
      currency: text(o.currency),
      period: Object.hasOwn(periods, frequency) ? periods[frequency] : null,
      origin: 'employer',
    },
  ]
}
