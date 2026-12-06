import { readFileSync } from 'node:fs'

/**
 * Answers recorded from Outside Digital's careers page
 * `https://outside.digital/career` and the separate read of each of its ads
 * on 2026-12-06. Each is kept as one JSON string, so formatting the
 * repository leaves the recorded answers as they are.
 *
 * - `outside-digital.json`: the careers page (`list`), answered with HTTP
 *   200, trimmed: of its head only the charset and the title are kept, and
 *   of its body only the empty `#__next` element and the `__NEXT_DATA__`
 *   block, whole. The block holds the build number `s4ePwzWnimLPe8CUGhaMD`
 *   and seven categories, four of them with jobs: six jobs `{ id, job, city
 *   }` in all. The separate read of each ad (`ads`), keyed by its id, is
 *   the whole JSON body answered with HTTP 200 to
 *   `/_next/data/s4ePwzWnimLPe8CUGhaMD/career/{id}.json`: its
 *   `pageProps.vacancyDetails` gives the name, the category, the city,
 *   `expirience` ("2 years+", "3+ years", "Worldwide", "1+ years", empty on
 *   ad 19 and null on ad 20), the description HTML, the publication date
 *   and `skills`, which on every ad holds titled parts of the ad's text
 *   (e.g. "Key Responsibilities", "Qualifications", "Location"), some with
 *   an empty name.
 * - `other-pages.json`: the site's whole 404 page "404: This page could not
 *   be found" (`notFound`). The site answered it, byte for byte the same,
 *   to an address it does not have (`/career-nope`), to the read of an ad
 *   it does not have under the current build number
 *   (`/_next/data/s4ePwzWnimLPe8CUGhaMD/career/99999.json`) and to the read
 *   of a listed ad under an old build number
 *   (`/_next/data/oldBuild123/career/3.json`).
 */
export type RecordedAnswers = {
  list: string
  ads: Record<string, string>
}

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The recorded careers page and the recorded read of each ad. */
export const recordedAnswers = (): RecordedAnswers =>
  JSON.parse(file('outside-digital.json'))

const otherPages = (): Record<'notFound', string> =>
  JSON.parse(file('other-pages.json'))

export const html = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })

export const json = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  })

/**
 * The site's recorded 404 page: its answer to an address it does not
 * have, to the read of an ad it does not have and to a read under an old
 * build number.
 */
export const recordedNotFound = (): Response => html(otherPages().notFound, 404)

/** The build number of the recorded careers page. */
export const recordedBuildId = 's4ePwzWnimLPe8CUGhaMD'

/** A job of the careers page's list, as the page gives it. */
export type Job = { id?: unknown; job?: unknown; city?: unknown }

type Category = { id: number; title: string; jobs: Job[] }

const dataPattern =
  /(<script id="__NEXT_DATA__" type="application\/json">)([\s\S]*?)(<\/script>)/

/** The `__NEXT_DATA__` block of a careers page, parsed. */
const dataOf = (page: string): Record<string, unknown> =>
  JSON.parse(dataPattern.exec(page)![2]!)

const withData = (page: string, data: unknown): string =>
  page.replace(
    dataPattern,
    (_, open: string, _old: string, close: string) =>
      `${open}${JSON.stringify(data)}${close}`,
  )

const categoriesOf = (page: string): Category[] =>
  (dataOf(page).props as { pageProps: { vacancies: Category[] } }).pageProps
    .vacancies

/** The jobs of a careers page, in the page's order of categories. */
export const jobsOf = (page: string): Job[] =>
  categoriesOf(page).flatMap((category) => category.jobs)

/** The id of a recorded job, as text. */
export const idOf = (job: Job): string => String(job.id)

/** The title of a recorded job, as the list gives it. */
export const titleOf = (job: Job): string => String(job.job)

/**
 * A careers page holding the given jobs: the recorded page with each
 * recorded category holding the given jobs it holds on the recorded page,
 * in the given order and as often as given. With recorded jobs only, it is
 * the recorded page trimmed to them; with none, it is the recorded page
 * with every category left without a job, and a job of another id goes
 * into the category "Development", both built pages; with another build
 * number than the recorded one, it is a built site update
 * (ASSUMPTION(oferty-pracy-amk.30/ASM-1)).
 */
export function listPage(
  jobs: readonly Job[],
  buildId = recordedBuildId,
): string {
  const page = recordedAnswers().list
  const data = dataOf(page)
  const categories = categoriesOf(page)
  const home = new Map(
    categories.flatMap((category) =>
      category.jobs.map((job) => [idOf(job), category] as const),
    ),
  )
  const development = categories.find((c) => c.title === 'Development')!
  const placed = new Map<Category, Job[]>(categories.map((c) => [c, []]))
  for (const job of jobs)
    placed.get(home.get(idOf(job)) ?? development)!.push(job)
  return withData(page, {
    ...data,
    buildId,
    props: {
      ...(data.props as object),
      pageProps: {
        vacancies: categories.map((category) => ({
          ...category,
          jobs: placed.get(category),
        })),
      },
    },
  })
}

/**
 * The recorded careers page without its `__NEXT_DATA__` block, as a
 * changed layout would give it (ASSUMPTION(oferty-pracy-amk.30/ASM-1)): the
 * design's verification of CO-AC04.
 */
export function pageWithoutData(): string {
  const page = recordedAnswers().list
  const changed = page.replace(dataPattern, '')
  if (changed === page) throw new Error('nothing changed')
  return changed
}

/**
 * The recorded careers page with its data block changed by `change`
 * (ASSUMPTION(oferty-pracy-amk.30/ASM-1)): a page without its build number
 * or its categories.
 */
export function pageWithData(
  change: (data: Record<string, unknown>) => unknown,
): string {
  const page = recordedAnswers().list
  return withData(page, change(dataOf(page)))
}

/**
 * A job built from a recorded one (ASSUMPTION(oferty-pracy-amk.30/ASM-1)):
 * with fields replaced, or without some of them.
 */
export function builtJob(
  base: Job,
  changes: Job & { without?: readonly (keyof Job)[] },
): Job {
  const { without = [], ...replaced } = changes
  const job: Job = { ...base, ...replaced }
  for (const field of without) {
    if (field === 'id') delete job.id
    else if (field === 'job') delete job.job
    else delete job.city
  }
  return job
}

/**
 * The recorded read of an ad built anew (ASSUMPTION(oferty-pracy-amk.30/ASM-1)):
 * its details changed by `change`, or none when it returns undefined.
 */
export function builtRead(
  base: string,
  change: (details: Record<string, unknown>) => unknown,
): string {
  const data = JSON.parse(base) as {
    pageProps: { vacancyDetails: Record<string, unknown> }
  }
  const details = change({ ...data.pageProps.vacancyDetails })
  return JSON.stringify({
    ...data,
    pageProps:
      details === undefined
        ? {}
        : { ...data.pageProps, vacancyDetails: details },
  })
}

/** What the site answers to the careers page and to each ad's read. */
export type SiteAnswer = {
  /** The careers page, or the jobs it holds (see `listPage`), or a response. */
  list: string | readonly Job[] | (() => Response)
  /** The read of each ad by its id, or a response to it. */
  ads: Record<string, string | (() => Response | Promise<Response>)>
  /**
   * The build number under which the site answers the reads of ads; a read
   * under another one answers the recorded 404. The recorded one by default.
   */
  buildId?: string
}

/**
 * A fetch answering Outside Digital's careers page and the reads of its
 * ads. Every request is recorded. A read under another build number than
 * the site's, or of an ad without a read, answers as the site does: its
 * 404 page.
 */
export function outsideDigitalSite(answer: () => SiteAnswer) {
  const requests: string[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    if (init?.redirect !== 'manual')
      throw new Error('Outside Digital redirects must not be followed')
    if (url.origin !== 'https://outside.digital' || url.search)
      throw new Error(`unexpected request ${url.href}`)
    const site = answer()
    if (url.pathname === '/career') {
      const { list } = site
      if (typeof list === 'function') return list()
      return html(typeof list === 'string' ? list : listPage(list))
    }
    const read = /^\/_next\/data\/([^/]+)\/career\/([^/]+)\.json$/.exec(
      url.pathname,
    )
    if (!read) throw new Error(`unexpected request ${url.href}`)
    const [, buildId, id] = read
    if (buildId !== (site.buildId ?? recordedBuildId)) return recordedNotFound()
    const body = site.ads[id!]
    if (body === undefined) return recordedNotFound()
    return typeof body === 'function' ? body() : json(body)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
