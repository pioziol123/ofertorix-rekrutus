import type { AdContent } from '../connector.ts'
import { findElement, readablePage, textOf } from '../company-list/page.ts'

/**
 * The list of a Zoho Recruit careers page (ZH): the jobs of the hidden input
 * `#jobs`, an HTML-escaped JSON array, as the page gives them. Null when the
 * page holds no such input; a value that is not a JSON array is an
 * unexpected shape, given as `'unexpected'`.
 */
export function readZohoRecruitList(
  html: string,
): unknown[] | null | 'unexpected' {
  const input = findElement(
    readablePage(html),
    (e) => e.name === 'input' && e.attributes.id === 'jobs',
  )
  if (!input) return null
  try {
    const jobs: unknown = JSON.parse(input.attributes.value ?? '')
    return Array.isArray(jobs) ? jobs : 'unexpected'
  } catch {
    return 'unexpected'
  }
}

/**
 * Whether a page is Zoho Recruit's answer to a careers site it does not know
 * (ZH-R04): HTTP 200 with a page titled "Page does not exist".
 */
export function isZohoRecruitMissingPage(html: string): boolean {
  const title = findElement(html, (e) => e.name === 'title')
  return title !== null && /^page does not exist$/i.test(textOf(title.inner))
}

/**
 * Whether a page is Zoho Recruit's answer to an ad it no longer shows: HTTP
 * 200 with a page saying the job posting is no longer available (ZH-R03).
 */
export const isZohoRecruitAdGone = (html: string): boolean =>
  /no longer available/i.test(textOf(readablePage(html)))

/**
 * The job of a Zoho Recruit ad page with the given identifier: the page
 * embeds its job as `var jobs = JSON.parse('…')`, a JavaScript string with
 * `\xHH` escapes holding a JSON array. Null when the page embeds no job, the
 * embedded value does not parse, or it holds no job with that identifier
 * (a failed read of the ad, ZH-R03).
 */
export function readZohoRecruitAd(
  html: string,
  id: string,
): Record<string, unknown> | null {
  const literal =
    /\bvar\s+jobs\s*=\s*JSON\.parse\('((?:[^'\\]|\\[\s\S])*)'\)/.exec(html)?.[1]
  if (literal === undefined) return null
  let jobs: unknown
  try {
    jobs = JSON.parse(unescapeScriptString(literal))
  } catch {
    return null
  }
  if (!Array.isArray(jobs)) return null
  const job = jobs.map(record).find((j) => identifier(j.id) === id)
  return job ?? null
}

/**
 * Translates one job of a Zoho Recruit list into stored ad content without
 * the parts only the ad's page gives (ZH-R02): the identifier (`id`), the
 * title (`Posting_Title`), the location (`City` and `Country`), the work
 * mode (`Remote_Job`) and the working time (`Job_Type`). The identifier is
 * empty and the title null when the job gives none, so the shared tally
 * rejects it before its page is read. The link is the ad's page on the
 * careers host. The company name is the entry's; the expiry date and the
 * salary stay unknown (Zoho Recruit's `Salary` is text, e.g. "Negotiable",
 * kept only in the original record).
 */
export function translateZohoRecruitListing(
  value: unknown,
  companyName: string,
  host: string,
): AdContent {
  const job = record(value)
  const id = identifier(job.id)
  const title = text(job.Posting_Title)
  return {
    jobOfferKey: id,
    url: id ? zohoRecruitAdUrl(host, id, title).href : null,
    title,
    company: companyName,
    description: '',
    locations: location(job),
    ...workMode(job.Remote_Job),
    contractTime: text(job.Job_Type),
    experienceLevel: null,
    validFrom: null,
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: { listing: value },
  }
}

/**
 * Completes a listed ad with the job of its own page (ZH-R02): the
 * description (`Job_Description`, the HTML as given), the experience level
 * (`Work_Experience` as given) and the publication date (`Date_Opened`).
 * The original record keeps the list job and the page's job.
 */
export function translateZohoRecruitAd(
  listed: AdContent,
  job: Record<string, unknown>,
): AdContent {
  return {
    ...listed,
    description:
      typeof job.Job_Description === 'string' ? job.Job_Description : '',
    experienceLevel: text(job.Work_Experience),
    validFrom: day(job.Date_Opened),
    sourceRecord: { ...record(listed.sourceRecord), job },
  }
}

/**
 * The page of an ad, `https://{host}/jobs/Careers/{id}/{slug}`, as stored:
 * the slug is the title in lower case with each run of other characters
 * than letters and digits replaced by `-` and none at either end. Zoho
 * Recruit answers an ad's page whatever slug it carries, none included
 * (recorded on 2026-12-05).
 */
export function zohoRecruitAdUrl(
  host: string,
  id: string,
  title: string | null,
): URL {
  const url = new URL('https://zohorecruit.com')
  url.hostname = host
  const slug = (title ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  url.pathname = `/jobs/Careers/${encodeURIComponent(id)}/${encodeURIComponent(slug)}`
  return url
}

/** `City` and `Country` joined by ", ", empty parts left out (ZH-R02). */
function location(job: Record<string, unknown>): string[] {
  const value = [text(job.City), text(job.Country)]
    .filter((part): part is string => part !== null)
    .join(', ')
  return value ? [value] : []
}

/**
 * Remote work when Zoho Recruit marks the job remote; otherwise unknown,
 * because Zoho Recruit does not tell office from hybrid work (ZH-R02).
 */
function workMode(value: unknown): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  return value === true
    ? { isRemote: true, isHybrid: false }
    : { isRemote: null, isHybrid: null }
}

/**
 * The value of a JavaScript string literal written between single quotes:
 * `\xHH`, `\uHHHH` and the one-letter escapes decoded, any other escaped
 * character kept as itself (Zoho Recruit writes e.g. `\-` and `\/`).
 */
function unescapeScriptString(literal: string): string {
  const single: Record<string, string> = {
    n: '\n',
    r: '\r',
    t: '\t',
    b: '\b',
    f: '\f',
    v: '\v',
    '0': '\0',
  }
  return literal.replace(
    /\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g,
    (_, escape: string) =>
      escape.length > 1
        ? String.fromCharCode(Number.parseInt(escape.slice(1), 16))
        : (single[escape] ?? escape),
  )
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** A job identifier, given by Zoho Recruit as a string of digits. */
const identifier = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : ''

/** `YYYY-MM-DD` as the start of that day in UTC, or null. */
function day(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
    ? date.toISOString()
    : null
}
