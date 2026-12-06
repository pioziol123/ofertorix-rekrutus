import type { AdContent } from '../connector.ts'

export const skyroCareersPage = 'https://www.skyro.io/career-and-culture'

/**
 * The description of a vacancy as the page gives it (CS, the read): a
 * reference `$<row id>` to a text chunk of the same page, read as that
 * chunk's text, or null when it resolves to no text chunk, a failed read.
 * ASSUMPTION(oferty-pracy-amk.27/ASM-2): a description given inline, a
 * string that is no reference (or one starting `$$`, the page's escape of
 * a leading `$`), is the description itself; the page gives a short text
 * inline instead of in a chunk of its own.
 */
export function vacancyDescription(
  value: unknown,
  texts: ReadonlyMap<string, string>,
): string | null {
  if (typeof value !== 'string') return null
  if (value.startsWith('$$')) return value.slice(1)
  if (!value.startsWith('$')) return value
  const reference = /^\$([0-9a-f]+)$/.exec(value)
  return reference ? (texts.get(reference[1]!) ?? null) : null
}

/**
 * Translates one vacancy of Skyro's list of open roles into stored ad
 * content (CS-R03), with its description already read from the page. The
 * company name is the entry's. The working time, salary, experience level
 * and dates stay unknown. The identifier is empty and the title null when
 * the page gives none, so the shared tally rejects the vacancy. The
 * original record is the vacancy with its description read; `department`
 * is kept there only.
 */
export function translateSkyroVacancy(
  vacancy: unknown,
  description: string,
  companyName: string,
): AdContent {
  const v = record(vacancy)
  const id = text(v.documentId)
  return {
    jobOfferKey: id ?? '',
    url: id ? `${skyroCareersPage}/vacancy/${encodeURIComponent(id)}` : null,
    title: text(v.title),
    company: companyName,
    description,
    locations: locations(v.locations),
    ...workMode(v.workSiteType),
    contractTime: null,
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { ...v, description },
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** Each location the page gives, empty ones left out. */
function locations(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(text).filter((v): v is string => v !== null)
}

/**
 * The work mode from `workSiteType`: `Remote` is remote, `Onsite` the
 * office; absent or any other value is unknown (CS-R03).
 */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  if (value === 'Remote') return { isRemote: true, isHybrid: false }
  if (value === 'Onsite') return { isRemote: false, isHybrid: false }
  return { isRemote: null, isHybrid: null }
}
