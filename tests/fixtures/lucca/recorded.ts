import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Lucca's public job board
 * `https://jobs.world.luccasoftware.com` on 2026-12-06 and trimmed: every
 * script, style block and stylesheet link is left out; the rest of each
 * page is kept as recorded. A company's file holds its list page (`list`),
 * answered with HTTP 200 at `/<company>`, and the page of each listed ad
 * (`ads`), keyed by the ad's UUID, answered with HTTP 200 at the ad's link
 * `/<company>/<slug>-<uuid>`.
 *
 * - `tremau` (LC-R01): the whole list, four entries, with the page of each
 *   of the three job ads. Every ad page says "Remote working" and gives
 *   its date as "On M/D/YYYY" ("On 11/19/2026", "On 11/2/2026", "On
 *   10/21/2026"); only "Online Safety Data & Analytics Intern" has a
 *   contract tag, "Internship | 4 months". The fourth entry, "Please send
 *   us your CV - Spontaneous Application", has no page recorded: it is not
 *   read.
 * - `lucca` (Lucca's own board, outside LC-R01, recorded as a company the
 *   tests add): four of its 27 entries, with the page of each of the three
 *   job ads. The board is written in French: remote work "Télétravail",
 *   "Télétravail partiel" and "Présentiel", contracts "CDI" and "Stage | 6
 *   mois", a salary tag, and the date as "Le DD/MM/YYYY". The fourth entry,
 *   "Candidature spontanée", has no page recorded.
 * - `other-pages.json`: the whole page answered with HTTP 404 to the list
 *   of a company Lucca does not know (`missingList`, "Cette page n'existe
 *   pas.") and to an ad Tremau does not have (`adNotFound`).
 */
export type RecordedCompany = 'tremau' | 'lucca'

export type RecordedAnswers = {
  /** The list page, as recorded and trimmed. */
  list: string
  /** The page of each ad, by its UUID. */
  ads: Record<string, string>
}

const read = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

const otherPages = (): Record<'missingList' | 'adNotFound', string> =>
  JSON.parse(read('other-pages.json'))

/** The recorded list page of a company and the pages of its ads. */
export const recordedCompany = (name: RecordedCompany): RecordedAnswers =>
  JSON.parse(read(`${name}.json`))

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

/** Lucca's answer to the list of a company it does not know (HTTP 404). */
export const recordedMissingList = (): Response =>
  html(otherPages().missingList, 404)

/** Lucca's answer to the page of an ad it does not have (HTTP 404). */
export const recordedAdNotFound = (): Response =>
  html(otherPages().adNotFound, 404)

const itemPattern = /<li class="jobBoard-offers-item[\s\S]*?<\/li>\s*/g

/** The `li` entries of a list page, each as recorded. */
export const itemsOf = (page: string): string[] =>
  [...page.matchAll(itemPattern)].map((m) => m[0])

/** The UUID at the end of an entry's link. */
export const idOf = (item: string): string =>
  /href="[^"]*-([0-9a-f]{8}-[0-9a-f-]{27})"/.exec(item)![1]!

/** The title of an entry, as its link shows it. */
export const titleOf = (item: string): string =>
  /card-link"\s+href="[^"]*">\s*([\s\S]*?)\s*<\/a>/
    .exec(item)![1]!
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replaceAll('&amp;', '&')

/**
 * A list page holding the given entries: the recorded page of Tremau with
 * its entries replaced (or of `company`). With recorded entries of that
 * company only, it is the recorded page trimmed to them; with none, or with
 * an entry built from a recorded one, it is a built page
 * (ASSUMPTION(oferty-pracy-amk.20/ASM-1)).
 */
export function listPage(
  items: readonly string[],
  company: RecordedCompany = 'tremau',
): string {
  const page = recordedCompany(company).list
  const start = page.indexOf('<li class="jobBoard-offers-item')
  const end = page.lastIndexOf('</li>') + '</li>'.length
  return `${page.slice(0, start)}${items.join('')}${page.slice(end)}`
}

/**
 * A list entry built from a recorded one with its title or its UUID
 * changed, or without its link or title (ASSUMPTION(oferty-pracy-amk.20/ASM-1)).
 */
export function builtItem(
  base: string,
  changes: {
    title?: string
    id?: string
    withoutTitle?: boolean
    withoutLink?: boolean
  },
): string {
  let item = base
  if (changes.id !== undefined) item = item.replaceAll(idOf(base), changes.id)
  if (changes.title !== undefined)
    item = item.replace(
      /(card-link"\s+href="[^"]*">)[\s\S]*?(<\/a>)/,
      (_, open: string, close: string) =>
        `${open}${changes.title!.replaceAll('&', '&amp;')}${close}`,
    )
  if (changes.withoutTitle)
    item = item.replace(/(card-link"\s+href="[^"]*">)[\s\S]*?(<\/a>)/, '$1$2')
  if (changes.withoutLink) item = item.replace(/\s+href="[^"]*"/, '')
  return item
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.20/ASM-1)):
 * with text put before its description, its title replaced, without its
 * remote-work tag, its publication date replaced, or without its title
 * element.
 */
export function builtAdPage(
  base: string,
  changes: {
    descriptionStart?: string
    title?: string
    withoutRemoteWork?: boolean
    publicationDate?: string
    withoutTitle?: boolean
    withoutExpectedProfile?: boolean
  },
): string {
  let page = base
  if (changes.descriptionStart !== undefined)
    page = page.replace(
      /(<p data-testid="job-offer-description">)/,
      (open: string) => `${open}${changes.descriptionStart}`,
    )
  if (changes.title !== undefined)
    page = page.replace(
      /(data-testid="job-offer-title">)[^<]*/,
      (_, open: string) => `${open}${changes.title!.replaceAll('&', '&amp;')}`,
    )
  if (changes.withoutRemoteWork)
    page = page.replace(
      /<span[^>]*data-testid="job-offer-remote-work">[^<]*<\/span>/,
      '',
    )
  if (changes.publicationDate !== undefined)
    page = page.replace(
      /(data-testid="job-offer-publication-date">)[^<]*/,
      (_, open: string) => `${open}${changes.publicationDate}`,
    )
  if (changes.withoutTitle)
    page = page.replace(/<h1[^>]*data-testid="job-offer-title">[^<]*<\/h1>/, '')
  if (changes.withoutExpectedProfile)
    page = page.replace(
      /(<p data-testid="job-offer-expected-profile">)[\s\S]*?(<\/p>\s*<h2>)/,
      (_, open: string, close: string) => `${open}${close}`,
    )
  if (page === base) throw new Error('nothing changed')
  return page
}

/**
 * What Lucca answers for a company: its list page and ad pages, or a
 * response to its list page.
 */
export type CompanyAnswer =
  | {
      /** The list page, or the entries it holds (see `listPage`). */
      list: string | readonly string[]
      ads: Record<string, string | (() => Response | Promise<Response>)>
    }
  | (() => Response)

/**
 * A fetch answering the list page and ad pages of each company of
 * `companies` on Lucca's job board. Every request is recorded. A company
 * not given answers as Lucca answers a company it does not know (404); an
 * ad without a page answers as Lucca answers an ad it does not have (404).
 * An ad page is found by the UUID at the end of its address.
 */
export function luccaService(companies: Record<string, CompanyAnswer>) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('Lucca redirects must not be followed')
    if (url.hostname !== 'jobs.world.luccasoftware.com')
      throw new Error(`unexpected request ${url.href}`)
    const [, company, slug, ...rest] = url.pathname.split('/')
    if (rest.length) throw new Error(`unexpected request ${url.href}`)
    const answer = companies[company!]
    if (answer === undefined) return recordedMissingList()
    if (typeof answer === 'function') {
      if (slug === undefined) return answer()
      throw new Error(`unexpected request ${url.href}`)
    }
    if (slug === undefined)
      return html(
        typeof answer.list === 'string' ? answer.list : listPage(answer.list),
      )
    const id = /([0-9a-f]{8}-[0-9a-f-]{27})$/.exec(slug)?.[1]
    const page = id === undefined ? undefined : answer.ads[id]
    if (page === undefined) return recordedAdNotFound()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/**
 * Recorded list entries with their links moved to another company's path,
 * for a company the tests add without recorded pages of its own
 * (ASSUMPTION(oferty-pracy-amk.20/ASM-1)).
 */
export const onCompany = (
  items: readonly string[],
  company: string,
): string[] =>
  items.map((item) => item.replace(/href="\/[^/"]+\//, `href="/${company}/`))
