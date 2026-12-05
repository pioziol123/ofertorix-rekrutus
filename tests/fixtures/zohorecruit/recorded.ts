import { readFileSync } from 'node:fs'

/**
 * Pages recorded from Zoho Recruit on 2026-12-05 and trimmed. A company's
 * file holds its careers page (`list`), answered with HTTP 200 at
 * `https://<host>/jobs/Careers`, and the page of each listed ad (`ads`),
 * keyed by the job's id, answered with HTTP 200 at
 * `https://<host>/jobs/Careers/<id>/<slug>?source=CareerSite`. A careers
 * page keeps its title and the hidden input `#jobs` as recorded; an ad page
 * keeps its title and the script line `var jobs = JSON.parse('…');` as
 * recorded. Every other part (some 1.7 MB of scripts, styles, the page's
 * other data and a session token) is left out.
 *
 * - `effvision` (careers.effvision.com, ZH-R01): the whole list, 20 jobs,
 *   with the page of each. Nineteen are marked remote without a city or
 *   country; "Collection specialist (Spanish/portoguese speaker)" is not
 *   remote, in Cairo, Egypt. Job types "Full time", "Part time" and
 *   "Freelance"; experience "1-3 years", "3-5 years" and "5+ years"; the
 *   salary null on every ad but "Video Editor & Motion Graphic Designer",
 *   whose salary is the text "Negotiable".
 * - `zylker` (zylker.zohorecruit.com, Zoho's demonstration company Zylker
 *   Corp., outside ZH-R01, recorded as a company the tests add): its whole
 *   list, four jobs, with the page of each; two remote, two not, two
 *   without an experience level.
 * - `other-pages.json`: the careers page of talent.zohorecruit.com, an
 *   existing company whose `#jobs` holds `[]` (`emptyList`, trimmed as
 *   above); the whole page answered with HTTP 200 to the careers page of a
 *   company Zoho Recruit does not know, titled "Page does not exist"
 *   (`missingList`); and the whole page answered with HTTP 200 to the page
 *   of an ad Effvision does not have, "This job posting is no longer
 *   available." (`adGone`).
 *
 * An ad's page answered the same for the slug Zoho Recruit's site writes,
 * another slug (`x`) and none.
 */
export type RecordedCompany = 'effvision' | 'zylker'

/** One job of a Zoho Recruit list, as recorded. */
export type Job = Record<string, unknown> & {
  id: string
  Posting_Title: string
}

export type RecordedAnswers = {
  /** The careers page, as recorded and trimmed. */
  list: string
  /** The page of each ad, by its id. */
  ads: Record<string, string>
}

const read = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

const otherPages = (): Record<'emptyList' | 'missingList' | 'adGone', string> =>
  JSON.parse(read('other-pages.json'))

/** The recorded careers page of a company and the pages of its ads. */
export const recordedCompany = (name: RecordedCompany): RecordedAnswers =>
  JSON.parse(read(`${name}.json`))

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html;charset=UTF-8' },
  })

/** The careers page of an existing company without ads. */
export const recordedEmptyList = (): string => otherPages().emptyList

/** Zoho Recruit's answer to the careers page of a company it does not know. */
export const recordedMissingList = (): Response =>
  html(otherPages().missingList)

/** Zoho Recruit's answer to the page of an ad it no longer has. */
export const recordedAdGone = (): Response => html(otherPages().adGone)

const jobsInput = /<input type="hidden" value="([^"]*)" id="jobs">/

/** The jobs of a careers page, as the page gives them. */
export function jobsOf(page: string): Job[] {
  const value = jobsInput.exec(page)?.[1]
  if (value === undefined) throw new Error('not a careers page')
  return JSON.parse(
    value
      .replaceAll('&#34;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&amp;', '&'),
  )
}

/**
 * A careers page holding the given jobs, the recorded page of Effvision
 * with its `#jobs` input replaced. With recorded jobs only, it is the
 * recorded page trimmed to them; with a job built from a recorded one, it
 * is a built page (ASSUMPTION(oferty-pracy-amk.17/ASM-1)).
 */
export function careersPage(jobs: readonly unknown[]): string {
  const value = JSON.stringify(jobs)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&#34;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return recordedCompany('effvision').list.replace(
    jobsInput,
    () => `<input type="hidden" value="${value}" id="jobs">`,
  )
}

const embedded = /var jobs = JSON\.parse\('((?:[^'\\]|\\[\s\S])*)'\);/

/** The job an ad page embeds, as the page gives it. */
export function jobOf(page: string): Record<string, unknown> {
  const literal = embedded.exec(page)?.[1]
  if (literal === undefined) throw new Error('not an ad page')
  const value = literal.replace(
    /\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g,
    (_, e: string) =>
      e.length > 1
        ? String.fromCharCode(Number.parseInt(e.slice(1), 16))
        : e === 'n'
          ? '\n'
          : e,
  )
  return (JSON.parse(value) as Record<string, unknown>[])[0]!
}

/**
 * A list job built from a recorded one with only the named fields changed,
 * or left out when given as undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.17/ASM-1)).
 */
export function builtJob(
  base: Job,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries({ ...base, ...changes }).filter(
      ([, value]) => value !== undefined,
    ),
  )
}

/**
 * An ad page built from a recorded one (ASSUMPTION(oferty-pracy-amk.17/ASM-1)):
 * with its job's fields changed (e.g. another `id`, or text put before its
 * description), or without the embedded job.
 */
export function builtAdPage(
  base: string,
  changes: {
    job?: Record<string, unknown>
    descriptionStart?: string
    withoutJob?: boolean
  },
): string {
  if (!embedded.test(base)) throw new Error('not an ad page')
  if (changes.withoutJob)
    return base.replace(/<script>var jobs = [\s\S]*?<\/script>/, '')
  const job = jobOf(base)
  const changed = {
    ...job,
    ...changes.job,
    Job_Description: `${changes.descriptionStart ?? ''}${String(job.Job_Description)}`,
  }
  const literal = JSON.stringify([changed])
    .replaceAll('\\', '\\\\')
    .replaceAll("'", '\\x27')
    .replaceAll('"', '\\x22')
  return base.replace(embedded, () => `var jobs = JSON.parse('${literal}');`)
}

/**
 * What a careers host answers: a careers page and ad pages, or a response
 * to its careers page.
 */
export type CompanyAnswer =
  | {
      /** The careers page, or the jobs it holds (see `careersPage`). */
      list: string | readonly unknown[]
      ads: Record<string, string | (() => Response | Promise<Response>)>
    }
  | (() => Response)

/**
 * A fetch answering the careers pages and ad pages of each careers host
 * from `hosts`. Every request is recorded. A host not given answers as Zoho
 * Recruit answers a company it does not know ("Page does not exist", 200);
 * an ad without a page answers as Zoho Recruit answers an ad it no longer
 * has ("no longer available", 200). An ad page is found by the job id in
 * its address, whatever its slug.
 */
export function zohoRecruitService(hosts: Record<string, CompanyAnswer>) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('Zoho Recruit redirects must not be followed')
    const answer = hosts[url.hostname]
    if (answer === undefined) return recordedMissingList()
    if (typeof answer === 'function') {
      if (url.pathname === '/jobs/Careers') return answer()
      throw new Error(`unexpected request ${url.href}`)
    }
    if (url.pathname === '/jobs/Careers')
      return html(
        typeof answer.list === 'string'
          ? answer.list
          : careersPage(answer.list),
      )
    const id = /^\/jobs\/Careers\/(\d+)(?:\/[^/]*)?$/.exec(url.pathname)?.[1]
    const page = id === undefined ? undefined : answer.ads[id]
    if (page === undefined) return recordedAdGone()
    return typeof page === 'function' ? page() : html(page)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
