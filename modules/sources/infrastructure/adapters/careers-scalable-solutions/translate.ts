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
  if (!isRecord(props)) return null
  const encoded = props.vacancies
  // Only an array, Astro's type 1, is a list of vacancies.
  if (!Array.isArray(encoded) || encoded[0] !== 1) return null
  const vacancies = decodeAstro(encoded)
  return Array.isArray(vacancies) ? vacancies : null
}

/** A value Astro's encoding of island props cannot give. */
const undecodable = Symbol('undecodable')

/** Each item decoded, or undecodable when one of them is. */
function decodeItems(value: unknown): unknown[] | typeof undecodable {
  if (!Array.isArray(value)) return undecodable
  const items = value.map((item) => {
    const decoded = decodeAstro(item)
    // An undefined item of an array stands as null, as in JSON.
    return decoded === undefined ? null : decoded
  })
  return items.includes(undecodable) ? undecodable : items
}

const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((n) => typeof n === 'number')

/**
 * One value of Astro's `[type, value]` encoding of island props, as Astro's
 * serializer writes it (`astro/dist/runtime/server/serialize.js`), decoded
 * into a value the original record can hold as JSON:
 * - 0 the value itself, an object's values each encoded in turn, and `[0]`
 *   alone an undefined value, left out of its object;
 * - 1 an array, each item encoded;
 * - 2 a RegExp, 6 a BigInt and 7 a URL, written as their text, kept as it;
 * - 3 a Date, written as its ISO text, kept as it;
 * - 4 a Map, written as its encoded [key, value] pairs, and 5 a Set, written
 *   as its encoded items, each kept as the array of what it holds;
 * - 8 to 10 typed arrays, written as their numbers, kept as them;
 * - 11 Infinity, written 1 or -1, kept as the text "Infinity" or
 *   "-Infinity", which JSON has no number for.
 * Any other type number, a pair of another length or a value of another
 * shape than its type's does not decode.
 */
function decodeAstro(encoded: unknown): unknown {
  if (!Array.isArray(encoded)) return undecodable
  if (encoded.length === 1 && encoded[0] === 0) return undefined
  if (encoded.length !== 2) return undecodable
  const [type, value] = encoded as [unknown, unknown]
  switch (type) {
    case 0: {
      if (Array.isArray(value)) return undecodable
      if (!isRecord(value)) return value
      const entries = Object.entries(value).map(
        ([key, item]) => [key, decodeAstro(item)] as const,
      )
      if (entries.some(([, item]) => item === undecodable)) return undecodable
      return Object.fromEntries(
        entries.filter(([, item]) => item !== undefined),
      )
    }
    case 1:
    case 5:
      return decodeItems(value)
    case 4: {
      const pairs = decodeItems(value)
      return pairs !== undecodable &&
        pairs.every((pair) => Array.isArray(pair) && pair.length === 2)
        ? pairs
        : undecodable
    }
    case 2:
    case 3:
    case 6:
    case 7:
      return typeof value === 'string' ? value : undecodable
    case 8:
    case 9:
    case 10:
      return isNumbers(value) ? value : undecodable
    case 11:
      return value === 1 ? 'Infinity' : value === -1 ? '-Infinity' : undecodable
    default:
      return undecodable
  }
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
