import { readFileSync } from 'node:fs'

/**
 * Responses recorded from BambooHR's public careers reads on 2026-12-03 and
 * trimmed. Each file holds a company's list body, `{ meta: { totalCount },
 * result }`, and the body of each listed ad's own read, `{ meta, result: {
 * jobOpening } }`, keyed by the ad's id. A list keeps the chosen entries,
 * with `totalCount` set to their number; an ad read keeps its
 * `jobOpening` (the application form is left out) with the description
 * shortened at a paragraph end.
 *
 * - `prezi`: the whole list, three remote ads, minimum experience given.
 * - `toyou`: the whole list: "Open application" and an office ad, both
 *   located only by `location`, and a remote ad located by `atsLocation`
 *   with a city, a province and a country; the office ad gives no minimum
 *   experience.
 * - `chainstack`: the whole list, one entry "Expression of Interest -
 *   Account Executive" and three remote ads without any location.
 * - `mercuryo`: an ad without a minimum experience, located by a country.
 * - `verto`: an office ad located by `location`, a city and a state.
 * - `wildix`: a remote ad located by a city, a state and a country.
 * - `appewa`: an empty list, the whole body.
 * - `ad-not-found.json`: the 404 body of a read of an unknown ad.
 *
 * A list that does not exist was answered with HTTP 302 to
 * `https://www.bamboohr.com` and an empty body (`recordedMissingList`).
 */
export type RecordedCompany =
  'prezi' | 'toyou' | 'chainstack' | 'mercuryo' | 'verto' | 'wildix' | 'appewa'

export type Listing = Record<string, unknown> & {
  id: string
  jobOpeningName: string
}

export type AdRead = {
  meta: unknown
  result: { jobOpening: Record<string, unknown> }
}

export type RecordedList = {
  listings: Listing[]
  reads: Record<string, AdRead>
}

type File = {
  list: { meta: { totalCount: number }; result: Listing[] }
  details: Record<string, AdRead>
}

const file = (name: RecordedCompany): File =>
  JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'))

/** The recorded entries of a company's list and the reads of its ads. */
export function recordedList(name: RecordedCompany): RecordedList {
  const { list, details } = file(name)
  return { listings: list.result, reads: details }
}

/** The recorded list body as BambooHR gives it. */
export const recordedListBody = (name: RecordedCompany): File['list'] =>
  file(name).list

/** BambooHR's answer to a list that does not exist (BH-R04). */
export const recordedMissingList = (): Response =>
  new Response(null, {
    status: 302,
    headers: { location: 'https://www.bamboohr.com' },
  })

export const recordedAdNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./ad-not-found.json', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'application/json' } },
  )

/**
 * An entry of a list built from a recorded one with the given fields
 * replaced, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.4/ASM-1)).
 */
export function builtListing(
  base: Listing,
  changes: Record<string, unknown>,
): Listing {
  const listing = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    listing.filter(([, value]) => value !== undefined),
  ) as Listing
}

/**
 * The read of an ad built from a recorded one with fields of its
 * `jobOpening` replaced (ASSUMPTION(oferty-pracy-amk.4/ASM-1)).
 */
export function builtRead(
  base: AdRead,
  changes: Record<string, unknown>,
): AdRead {
  const read = structuredClone(base)
  Object.assign(read.result.jobOpening, changes)
  return read
}

/** What a company's list answers: entries and ad reads, or a response. */
export type CompanyAnswer =
  | {
      listings: Listing[]
      reads: Record<string, AdRead | (() => Response)>
    }
  | (() => Response)

/**
 * A fetch answering BambooHR's reads of each company from `companies`,
 * keyed by the company identifier. Every request is recorded. A company
 * not given answers its list as a list that does not exist; an ad without
 * a read answers 404 as BambooHR does. A list of entries is answered in
 * BambooHR's body, `{ meta: { totalCount }, result }`.
 */
export function bambooHrService(companies: Record<string, CompanyAnswer>) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    // BambooHR's missing list is a redirect, which the connector must not
    // follow; a test fetch cannot follow it, so it checks the option.
    if (init?.redirect !== 'manual')
      throw new Error('BambooHR redirects must not be followed')
    const company = url.hostname.replace(/\.bamboohr\.com$/, '')
    const answer = companies[company]
    if (answer === undefined) return recordedMissingList()
    if (typeof answer === 'function') {
      if (url.pathname === '/careers/list') return answer()
      throw new Error(`unexpected request ${url.href}`)
    }
    if (url.pathname === '/careers/list')
      return Response.json({
        meta: { totalCount: answer.listings.length },
        result: answer.listings,
      })
    const id = /^\/careers\/([^/]+)\/detail$/.exec(url.pathname)?.[1]
    const read = id === undefined ? undefined : answer.reads[id]
    if (read === undefined) return recordedAdNotFound()
    return typeof read === 'function' ? read() : Response.json(read)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
