import type { AdContent } from '../connector.ts'
import { findElement } from '../company-list/page.ts'

/** Scalable Solutions' site, on which the careers page and every ad stand. */
export const scalableSolutionsOrigin = new URL('https://scalablesolutions.io')

/** The careers page: every ad, content included, on one page (CC-R04). */
export const scalableSolutionsCareersPage = new URL(
  '/careers/vacancies',
  scalableSolutionsOrigin,
)

/**
 * The vacancies of the careers page (CC-R04), decoded from the props of its
 * Astro island of the component `JobListing`, or null when the page holds
 * no such island, its props do not decode or they hold no `vacancies`
 * array: the page layout changed. An empty array is the empty list.
 */
export function readScalableSolutionsVacancies(html: string): unknown[] | null {
  const island = findElement(
    html,
    (e) =>
      e.name === 'astro-island' &&
      e.attributes['component-export'] === 'JobListing',
  )
  const raw = island?.attributes.props
  if (raw === undefined) return null
  let props: unknown
  try {
    props = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(props) || !('vacancies' in props)) return null
  const vacancies = decodeAstro(props.vacancies)
  return Array.isArray(vacancies) ? vacancies : null
}

/** A value Astro's encoding of island props cannot give. */
const undecodable = Symbol('undecodable')

/**
 * One value of Astro's `[type, value]` encoding of island props: type 0 is
 * the value itself, an object's values each encoded in turn; type 1 an
 * array whose items are each encoded. Any other type or shape does not
 * decode.
 */
function decodeAstro(encoded: unknown): unknown {
  if (!Array.isArray(encoded) || encoded.length !== 2) return undecodable
  const [type, value] = encoded as [unknown, unknown]
  if (type === 1) {
    if (!Array.isArray(value)) return undecodable
    const items = value.map(decodeAstro)
    return items.includes(undecodable) ? undecodable : items
  }
  if (type !== 0) return undecodable
  if (Array.isArray(value)) return undecodable
  if (!isRecord(value)) return value
  const entries = Object.entries(value).map(
    ([key, item]) => [key, decodeAstro(item)] as const,
  )
  return entries.some(([, item]) => item === undecodable)
    ? undecodable
    : Object.fromEntries(entries)
}

/**
 * Translates one vacancy of the careers page into stored ad content
 * (CC-R03). The company name is the entry's. The description is the
 * vacancy's `markdown` as the page gives it; the location and the working
 * time are the page's texts and the experience level the vacancy's own
 * field. The work mode, salary and expiry date stay unknown. The identifier
 * is empty and the title null when the vacancy gives none, so the shared
 * tally rejects it. The original record is the decoded vacancy, its
 * category and dates of creation and change kept there only.
 */
export function translateScalableSolutionsVacancy(
  vacancy: unknown,
  companyName: string,
): AdContent {
  const v = isRecord(vacancy) ? vacancy : {}
  const slug = text(v.slug)
  const location = text(v.location)
  return {
    jobOfferKey: text(v.documentId) ?? '',
    url: slug
      ? new URL(
          `/careers/vacancy/${encodeURIComponent(slug)}`,
          scalableSolutionsOrigin,
        ).href
      : null,
    title: text(v.name),
    company: companyName,
    description: typeof v.markdown === 'string' ? v.markdown : '',
    locations: location ? [location] : [],
    isRemote: null,
    isHybrid: null,
    contractTime: text(v.time),
    experienceLevel: text(v.experience),
    validFrom: moment(v.publishedAt),
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: v,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** A date the page gives as an ISO moment, or null when it gives none. */
function moment(value: unknown): string | null {
  const given = text(value)
  if (!given) return null
  const date = new Date(given)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
