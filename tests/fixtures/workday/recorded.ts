import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Workday's public careers read on 2026-12-04 and
 * trimmed. A company's file holds each list page it answered, by offset, as
 * Workday gave it without the `facets` of the page, and the read of each
 * listed ad, keyed by the ad's `externalPath`, as Workday gave it without
 * `similarJobs` and with `jobDescription` shortened at a paragraph end.
 *
 * - `postman`: the whole list of `postman.wd108`, site `careers`: 49 ads
 *   at offsets 0, 20 and 40, and the page at offset 60, past the end, which
 *   answered no ads. Every page gave `total` 49. No ad read gives
 *   `remoteType`; Key Account Director (`JR1000072-1`) gives one other
 *   location in `additionalLocations`, and Engineering Manager - Fern
 *   (`JR1000130`) and Software Engineer (`JR1000159`) give `endDate`.
 * - `zendesk`: the whole list of `zendesk.wd1`, site `zendesk`, under its
 *   filter of WD-R03: one page of 13 ads, `total` 13. Ad reads give
 *   `remoteType` `Hybrid`, `Fully Flexible` or none; none gives `endDate`.
 * - `semrush`: the whole list of `semrush.wd5`, site `semrushcareers`: one
 *   page of four entries, `total` 4, one of them "Join Our Talent Pool"
 *   (also read, for the record); the three ads give `remoteType` `Hybrid`.
 * - `site-not-found.json`: the 404 body of a careers site the tenant does
 *   not have (`errorCode` `S21`), answered on Postman's host.
 * - `tenant-not-found.json`: the 422 body of a tenant Workday does not
 *   know, answered on Postman's host.
 * - `ad-not-found.json`: the 404 body of a read of an unknown ad (`S21`).
 *
 * Every Workday host answered many requests of the sandbox with HTTP 429
 * and a challenge page instead of the read, so the responses were recorded
 * slowly, each retried until it was answered.
 */
export type RecordedCompany = 'postman' | 'zendesk' | 'semrush'

export type Posting = Record<string, unknown> & {
  title: string
  externalPath: string
}

export type ListPage = { total: number; jobPostings?: Posting[] } & Record<
  string,
  unknown
>

export type AdRead = Record<string, unknown> & {
  jobPostingInfo: Record<string, unknown>
}

type File = { pages: Record<string, ListPage>; reads: Record<string, AdRead> }

const file = (name: RecordedCompany): File =>
  JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'))

/** Each recorded list page of a company, by its offset, as Workday gave it. */
export const recordedPages = (
  name: RecordedCompany,
): Record<string, ListPage> => file(name).pages

/** A company's recorded list: its entries in order, its total and its reads. */
export function recordedList(name: RecordedCompany): RecordedList {
  const { pages, reads } = file(name)
  const offsets = Object.keys(pages)
    .map(Number)
    .sort((a, b) => a - b)
  return {
    total: pages['0']!.total,
    postings: offsets.flatMap((offset) => pages[offset]!.jobPostings ?? []),
    reads,
  }
}

export type RecordedList = {
  total: number
  postings: Posting[]
  reads: Record<string, AdRead>
}

const recordedJson = (name: string, status: number) => (): Response =>
  new Response(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8'), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** Workday's answer to a list request for a careers site it does not know. */
export const recordedSiteNotFound = recordedJson('site-not-found.json', 404)

/** Workday's answer to a list request for a tenant it does not know. */
export const recordedTenantNotFound = recordedJson('tenant-not-found.json', 422)

/** Workday's answer to the read of an ad it does not know. */
export const recordedAdNotFound = recordedJson('ad-not-found.json', 404)

/**
 * A list entry built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.8/ASM-1)).
 */
export function builtPosting(
  base: Posting,
  changes: Record<string, unknown>,
): Posting {
  return withChanges(base, changes) as Posting
}

/**
 * The read of an ad built from a recorded one with fields of its
 * `jobPostingInfo` replaced, or left out where the value is undefined
 * (ASSUMPTION(oferty-pracy-amk.8/ASM-1)).
 */
export function builtRead(
  base: AdRead,
  changes: Record<string, unknown>,
): AdRead {
  return {
    ...structuredClone(base),
    jobPostingInfo: withChanges(base.jobPostingInfo, changes),
  }
}

function withChanges(
  base: Record<string, unknown>,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({ ...structuredClone(base), ...changes }).filter(
      ([, value]) => value !== undefined,
    ),
  )
}

/**
 * What a company's list answers. Entries are given in pages of 20 from
 * offset 0, with `total` on the first page and 0 on later ones; a page past
 * the entries answers the first page again, as WD-R04 and the research of
 * 2026-11-27 describe Workday (ASSUMPTION(oferty-pracy-amk.8/ASM-1)): the
 * Postman list recorded on 2026-12-04 instead gave `total` on every page and
 * no ads past the end, which `pages` with `recordedPages('postman')` answers. `total` defaults to the number of entries. `pages` answers the
 * list request at the given offsets instead. A read missing from `reads`
 * answers as an unknown ad does.
 */
export type CompanyAnswer =
  | {
      postings: Posting[]
      total?: number
      pages?: Record<number, ListPage | (() => Response)>
      reads: Record<string, AdRead | (() => Response)>
    }
  | (() => Response)

export type WorkdayRequest = {
  url: string
  method: string
  body?: unknown
}

/**
 * A fetch answering Workday's reads of each tenant from `companies`, keyed
 * by the tenant. Every request is recorded with its method and its JSON
 * body. A tenant not given answers as a tenant Workday does not know.
 */
export function workdayService(companies: Record<string, CompanyAnswer>) {
  const requests: WorkdayRequest[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const method = init?.method ?? 'GET'
    const body =
      typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    requests.push({ url: url.href, method, ...(body ? { body } : {}) })
    const match = /^\/wday\/cxs\/([^/]+)\/([^/]+)(\/.*)$/.exec(url.pathname)
    if (!match) throw new Error(`unexpected request ${url.href}`)
    const [, tenant, , rest] = match as unknown as [
      string,
      string,
      string,
      string,
    ]
    const answer = companies[tenant]
    if (answer === undefined) return recordedTenantNotFound()
    if (rest === '/jobs') {
      if (method !== 'POST') throw new Error('Workday lists are POST requests')
      if (typeof answer === 'function') return answer()
      const offset = Number(body.offset)
      const given = answer.pages?.[offset]
      if (given !== undefined)
        return typeof given === 'function' ? given() : Response.json(given)
      const start = offset < answer.postings.length ? offset : 0
      return Response.json({
        total: offset === 0 ? (answer.total ?? answer.postings.length) : 0,
        jobPostings: answer.postings.slice(start, start + Number(body.limit)),
      })
    }
    if (typeof answer === 'function')
      throw new Error(`unexpected request ${url.href}`)
    const read = answer.reads[rest]
    if (read === undefined) return recordedAdNotFound()
    return typeof read === 'function' ? read() : Response.json(read)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
