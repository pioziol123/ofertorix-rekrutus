import { readFileSync } from 'node:fs'

/**
 * Answers recorded from Breezy HR on 2026-12-04 and trimmed. A company's
 * file holds its list (`list`), the bare JSON array Breezy HR answers at
 * `https://<company>.breezy.hr/json`, with each entry as recorded, and the
 * page of each listed ad (`ads`), keyed by the ad's id. An ad page keeps
 * its title, its `body` tag, its banner (`div.banner`, the title, working
 * time, location and work mode as the page shows them) and its description
 * (`div.description`, as recorded); the page's head with its structured
 * data, its navigation, the map and the application buttons are left out.
 *
 * - `alliance`: the whole list, four ads, every one read, each in New York
 *   City without a work mode mark (no `remote_details`), "Full-Time", with
 *   an empty salary text. "General Partner" is a real job.
 * - `sd-solutions` (SD Solutions, a company outside BZ-R01, recorded for
 *   the work mode marks the lists of BZ-R01 do not show): six of its 31
 *   entries with their ad pages: "remote" in two locations, one of them
 *   written in Russian (`f5a49934b06701`), "remote-location" in two
 *   (`91a29738f15501`), "hybrid" in two (`c5dc555a1a4901`), no mark in two
 *   locations of one country (`324481e2ec8601`), no mark with the primary
 *   location fourth of five (`23ca9d95d05c01`), and "remote-location" with
 *   the primary location second of three (`53e05054815c01`).
 * - `social-discovery-ventures.json`: Social Discovery Group's list, which
 *   Breezy HR answered with `[]` and HTTP 200: the list exists (its portal
 *   page answered 200) and holds no ads.
 * - `other-pages.json`: the page answered with HTTP 404 to the list of a
 *   company Breezy HR does not know (`missingList`).
 *
 * The page of an ad Breezy HR does not have was answered with HTTP 302 to
 * the company's portal, `/`, and the text "Found. Redirecting to /"
 * (`recordedAdGone`).
 */
export type RecordedCompany = 'alliance' | 'sd-solutions'

/** One entry of a Breezy HR list, as recorded. */
export type Entry = Record<string, unknown> & {
  id: string
  name: string
  url: string
}

export type RecordedAnswers = {
  /** The list, the entries as recorded. */
  list: Entry[]
  /** The page of each ad, by its id. */
  ads: Record<string, string>
}

const read = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded list of a company and the pages of its ads. */
export const recordedCompany = (name: RecordedCompany): RecordedAnswers =>
  JSON.parse(read(`${name}.json`))

/** The recorded answer of a list without ads, Social Discovery Group's. */
export const recordedEmptyList = (): string =>
  read('social-discovery-ventures.json')

/** Breezy HR's answer to the list of a company it does not know. */
export const recordedMissingList = (): Response =>
  new Response(JSON.parse(read('other-pages.json')).missingList, {
    status: 404,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/** Breezy HR's answer to the page of an ad it does not have. */
export const recordedAdGone = (): Response =>
  new Response('Found. Redirecting to /', {
    status: 302,
    headers: { location: '/', 'content-type': 'text/plain; charset=utf-8' },
  })

/**
 * A recorded entry with its links moved to another company's address, so
 * a recorded list can stand for a company the test adds. Only the address
 * changes (ASSUMPTION(oferty-pracy-amk.11/ASM-1)).
 */
export const onCompanyAddress = (entry: Entry, company: string): Entry => ({
  ...entry,
  url: entry.url.replace(
    /\/\/[a-z0-9-]+\.breezy\.hr\//,
    `//${company}.breezy.hr/`,
  ),
})

/**
 * A list entry built from a recorded one with only the named fields
 * changed, or left out when given as undefined, for cases no recorded list
 * shows (ASSUMPTION(oferty-pracy-amk.11/ASM-1)). A new id also moves the
 * entry's link to that id.
 */
export function builtEntry(
  base: Entry,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  const entry: Record<string, unknown> = { ...base }
  if (typeof changes.id === 'string')
    entry.url = base.url.replace(/\/p\/[0-9a-f]+-/, `/p/${changes.id}-`)
  for (const [key, value] of Object.entries(changes))
    if (value === undefined) delete entry[key]
    else entry[key] = value
  return entry
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.11/ASM-1)):
 * without its description element, with the element emptied, or with text
 * put before the description.
 */
export function builtAdPage(
  base: string,
  changes: {
    withoutDescription?: boolean
    emptyDescription?: boolean
    descriptionStart?: string
  },
): string {
  const start = base.indexOf('<div class="description">')
  const end = base.lastIndexOf('</div></body>')
  if (start < 0 || end < start) throw new Error('not a recorded ad page')
  const inner = base.slice(start + '<div class="description">'.length, end)
  if (changes.withoutDescription)
    return base.slice(0, start) + base.slice(end + '</div>'.length)
  if (changes.emptyDescription)
    return `${base.slice(0, start)}<div class="description"> </div>${base.slice(end + '</div>'.length)}`
  return `${base.slice(0, start)}<div class="description">${changes.descriptionStart ?? ''}${inner}</div>${base.slice(end + '</div>'.length)}`
}

/**
 * What a company's Breezy HR address answers: a list and ad pages, or a
 * response to its list.
 */
export type CompanyAnswer =
  | {
      /** The list's entries, or the list's whole body as text. */
      list: readonly unknown[] | string
      ads: Record<string, string | (() => Response | Promise<Response>)>
    }
  | (() => Response)

/**
 * A fetch answering the Breezy HR addresses of each company from
 * `companies`, keyed by the company identifier. Every request is recorded.
 * A company not given answers its list as Breezy HR answers an unknown
 * company (404); an ad without a page answers as Breezy HR answers an ad
 * it does not have (302). A company given as a response answers its list
 * with it.
 */
export function breezyHrService(companies: Record<string, CompanyAnswer>) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    // An ad gone answers a redirect, which the connector must not follow; a
    // test fetch cannot follow it, so it checks the option.
    if (init?.redirect !== 'manual')
      throw new Error('Breezy HR redirects must not be followed')
    const company = url.hostname.replace(/\.breezy\.hr$/, '')
    const answer = companies[company]
    if (answer === undefined) return recordedMissingList()
    if (typeof answer === 'function') {
      if (url.pathname === '/json') return answer()
      throw new Error(`unexpected request ${url.href}`)
    }
    if (url.pathname === '/json')
      return new Response(
        typeof answer.list === 'string'
          ? answer.list
          : JSON.stringify(answer.list),
        {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        },
      )
    const id = /^\/p\/([0-9a-f]+)(?:-[^/]*)?$/.exec(url.pathname)?.[1]
    const page = id === undefined ? undefined : answer.ads[id]
    if (page === undefined) return recordedAdGone()
    return typeof page === 'function'
      ? page()
      : new Response(page, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
