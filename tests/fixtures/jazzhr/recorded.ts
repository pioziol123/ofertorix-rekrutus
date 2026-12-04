import { readFileSync } from 'node:fs'

/**
 * Pages recorded from JazzHR's public job pages on 2026-12-04 and trimmed.
 * A company's file holds its list page (`list`) and the page of each listed
 * ad (`ads`), keyed by the ad's id. A list page keeps its title, its `body`
 * tag and its `main` element, where the job list is; scripts, styles and
 * the page's head are left out. An ad page keeps its title, its `body` tag,
 * the ad's header (`.job-header`) and its description (`#job-description`);
 * the welcome message, the application form and the page's head, with its
 * structured data, are left out.
 *
 * - `digitalalchemylimited`: the whole list, nine ads, every one read; six
 *   in an office (Bangkok or Manila) and three remote by their location,
 *   all "Full Time", experience "Experienced" or "Mid Level". Two pairs of
 *   ads share a title ("Campaign Developer", "Campaign Consultant") with
 *   different ids.
 * - `codekeeper`: six of its 29 entries with their ads, each remote and
 *   "Full Time": "Frontend Developer (React)", "Back End Engineer", "Full
 *   Stack Developer (Javascript)", "QA & Verifications Engineer", "Sales
 *   Development Representative (US Time Zone)" and "Talent & Performance
 *   Coordinator". Its entries carry a department; the first of each
 *   department also carries the department's heading.
 * - `other-pages.json`: the list page of a company without ads
 *   (`emptyList`, JazzHR's own board at `careers.applytojob.com`), the page
 *   of an account no longer active (`inactiveAccount`, answered with 200 at
 *   e.g. `demo.applytojob.com`), and the page of an unknown ad (`adGone`,
 *   answered with 410).
 *
 * An unknown company was answered with HTTP 302 to
 * `https://info.jazzhr.com/job-seekers.html` and an empty body
 * (`recordedMissingList`). Every recorded ad page gives the experience
 * field.
 */
export type RecordedCompany = 'digitalalchemylimited' | 'codekeeper'

export type RecordedPages = {
  /** The list page. */
  list: string
  /** The page of each ad, by its id. */
  ads: Record<string, string>
}

const json = (name: string) =>
  JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'))

/** The recorded list page of a company and the pages of its ads. */
export const recordedCompany = (name: RecordedCompany): RecordedPages =>
  json(name)

type OtherPages = {
  emptyList: string
  inactiveAccount: string
  adGone: string
}

const otherPages = (): OtherPages => json('other-pages')

/** The recorded list page of a company without ads. */
export const recordedEmptyList = (): string => otherPages().emptyList

/** The recorded page of an account no longer active, answered with 200. */
export const recordedInactiveAccount = (): string =>
  otherPages().inactiveAccount

/** JazzHR's answer to a company it does not know (JZ-R04). */
export const recordedMissingList = (): Response =>
  new Response(null, {
    status: 302,
    headers: { location: 'https://info.jazzhr.com/job-seekers.html' },
  })

/** JazzHR's answer to the page of an ad it no longer has. */
export const recordedAdGone = (): Response =>
  new Response(otherPages().adGone, {
    status: 410,
    headers: { 'content-type': 'text/html; charset=UTF-8' },
  })

const itemStart = '<li class="list-group-item">'
const listStart = "<ul class='list-group'>"

/** The entries of a list page, each its `li.list-group-item` as recorded. */
export function listItems(page: string): string[] {
  const start = page.indexOf(listStart)
  if (start < 0) return []
  const end = page.indexOf('</div>', page.lastIndexOf(itemStart))
  const inner = page.slice(
    start + listStart.length,
    page.lastIndexOf('</ul>', end),
  )
  return inner
    .split(itemStart)
    .slice(1)
    .map((item) => itemStart + item.trimEnd())
}

/** The id of a list entry, from its link. */
export const itemId = (item: string): string =>
  /\/apply\/([A-Za-z0-9]+)\//.exec(item)![1]!

/** The title of a list entry, as JazzHR writes it. */
export const itemTitle = (item: string): string =>
  /<a [^>]*>\s*([\s\S]*?)\s*<\/a>/.exec(item)![1]!

/**
 * The recorded list page `page` with its entries replaced by `items`,
 * keeping the rest of the page as recorded.
 */
export function listPage(page: string, items: readonly string[]): string {
  const start = page.indexOf(listStart) + listStart.length
  const end = page.lastIndexOf(
    '</ul>',
    page.indexOf('</div>', page.lastIndexOf(itemStart)),
  )
  return `${page.slice(0, start)}\n${items.join('\n')}\n${page.slice(end)}`
}

/**
 * A recorded page with its links moved to another company's address, so a
 * recorded list can stand for a company the test adds. Only the address
 * changes, which the links name (ASSUMPTION(oferty-pracy-amk.10/ASM-1)).
 */
export const onCompanyAddress = (page: string, company: string): string =>
  page.replace(
    /\/\/[a-z0-9-]+\.applytojob\.com\//g,
    `//${company}.applytojob.com/`,
  )

/**
 * A list entry built from a recorded one with its id or its title replaced,
 * for cases no recorded list shows (ASSUMPTION(oferty-pracy-amk.10/ASM-1)).
 * An empty title leaves the entry's heading without text.
 */
export function builtItem(
  base: string,
  changes: { id?: string; title?: string },
): string {
  let item = base
  if (changes.id !== undefined)
    item = item.replace(/(\/apply\/)[A-Za-z0-9]+\//, `$1${changes.id}/`)
  if (changes.title !== undefined)
    item = item.replace(
      /(<a [^>]*>)[\s\S]*?(<\/a>)/,
      `$1${changes.title.replaceAll('&', '&amp;')}$2`,
    )
  return item
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.10/ASM-1)):
 * without its experience field, or with text put before its description.
 */
export function builtAdPage(
  base: string,
  changes: { withoutExperience?: boolean; descriptionStart?: string },
): string {
  let page = base
  if (changes.withoutExperience)
    page = page.replace(
      /<div id='resumator-job-experience'[^>]*>[\s\S]*?<\/div>/,
      '',
    )
  if (changes.descriptionStart !== undefined)
    page = page.replace(
      /(<div [^>]*id="job-description"[^>]*>\n?)/,
      `$1${changes.descriptionStart}`,
    )
  return page
}

/** What a company's job pages answer: a list page and ad pages, or a response. */
export type CompanyAnswer =
  | {
      list: string
      ads: Record<string, string | (() => Response | Promise<Response>)>
    }
  | (() => Response)

const html = (body: string) =>
  new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=UTF-8' },
  })

/**
 * A fetch answering the JazzHR job pages of each company from `companies`,
 * keyed by the company identifier. Every request is recorded. A company
 * not given answers its list as JazzHR answers an unknown company; an ad
 * without a page answers 410 as JazzHR answers an ad gone. A company given
 * as a response answers its list with it.
 */
export function jazzHrService(companies: Record<string, CompanyAnswer>) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    // JazzHR's missing list is a redirect, which the connector must not
    // follow; a test fetch cannot follow it, so it checks the option.
    if (init?.redirect !== 'manual')
      throw new Error('JazzHR redirects must not be followed')
    const company = url.hostname.replace(/\.applytojob\.com$/, '')
    const answer = companies[company]
    if (answer === undefined) return recordedMissingList()
    if (typeof answer === 'function') {
      if (url.pathname === '/apply') return answer()
      throw new Error(`unexpected request ${url.href}`)
    }
    if (url.pathname === '/apply') return html(answer.list)
    const id = /^\/apply\/([^/]+)\/[^/]+$/.exec(url.pathname)?.[1]
    const page = id === undefined ? undefined : answer.ads[id]
    if (page === undefined) return recordedAdGone()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
