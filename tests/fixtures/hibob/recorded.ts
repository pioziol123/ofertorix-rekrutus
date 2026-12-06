import { readFileSync } from 'node:fs'

/**
 * Answers recorded from HiBob's public read of a company's job ads
 * (`https://{company}.careers.hibob.com/api/job-ad` with the header
 * `companyIdentifier: {company}`) on 2026-12-06, each ad whole as HiBob gave
 * it, with the answer's `filterGroups` and `jobOpeningMetadata`.
 *
 * - `join-tangem.json` (the list of HB-R01): six of Tangem's 20 ads.
 *   3d9b428f remote, Permanent, without section labels; d27cae9a remote,
 *   Contractor, with HiBob's labels of its three sections; fe4008a6 with a
 *   label of its description too; 57a4a7da remote with text in
 *   `payTransparencySalaryAdditionalInfo`; f6cc0a9c on-site (`workspaceTypeId`
 *   `on_site`, `workspaceType` "On site") at the site "Remote"; 9ddd3d02
 *   remote. Every one of the 20 ads was at the site "Remote" in Switzerland,
 *   remote but one, and gave no salary amounts.
 * - `careers.json`: six of the 101 ads of HiBob's own careers host
 *   (`careers`), a company the tests add. 1117e463 hybrid with three empty
 *   sections and a description label equal to its title; 4dfb9969 hybrid
 *   with null responsibilities; 7b30ec3f hybrid with an annual USD salary;
 *   3eda8396 remote with an annual USD salary; 199d8269 "Join our DACH
 *   Talent Community (f/m/d)", a talent pool, with `sectionLabels` null;
 *   ed7b5efc remote with a label of every part. Every salary of the 101
 *   ads was annual.
 * - `unknown-company.html`: HiBob's whole answer to a careers host no
 *   company has (`no-such-company-xyz`), HTTP 401 with an HTML page.
 * - `not-found.json`: HiBob's whole answer to the careers host `yotpo`,
 *   HTTP 404 with `{"message":"Could not find resource"}`; `fiverr`,
 *   `papaya`, `tangem` and others answered the same.
 */
export type HiBobAd = Record<string, unknown> & { id: string; title: string }

type HiBobAnswer = Record<string, unknown> & { jobAdDetails: HiBobAd[] }

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** Tangem's recorded answer, the object HiBob gives. */
export const recordedAnswer = (): HiBobAnswer =>
  JSON.parse(file('join-tangem.json'))

/** The ads of Tangem's recorded list. */
export const recordedAds = (): HiBobAd[] => recordedAnswer().jobAdDetails

/** The ads of HiBob's own recorded list. */
export const recordedHiBobAds = (): HiBobAd[] =>
  (JSON.parse(file('careers.json')) as HiBobAnswer).jobAdDetails

/** One recorded ad of Tangem's or HiBob's own list by the start of its id. */
export function recordedAd(id: string): HiBobAd {
  const ad = [...recordedAds(), ...recordedHiBobAds()].find((a) =>
    a.id.startsWith(id),
  )
  if (!ad) throw new Error(`No ad ${id} in the recorded HiBob lists`)
  return ad
}

/** Tangem's recorded list answered whole, as HiBob gave it. */
export const recordedResponse = (): Response =>
  new Response(file('join-tangem.json'), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

/** HiBob's own recorded list answered whole, as HiBob gave it. */
export const recordedHiBobResponse = (): Response =>
  new Response(file('careers.json'), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

/** HiBob's recorded answer to a careers host no company has: 401. */
export const recordedUnknown = (): Response =>
  new Response(file('unknown-company.html'), {
    status: 401,
    headers: { 'content-type': 'text/html;charset=iso-8859-1' },
  })

/** HiBob's recorded 404 answer "Could not find resource". */
export const recordedNotFound = (): Response =>
  new Response(file('not-found.json'), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  })

/**
 * An ad built from a recorded one with the given fields replaced, or left
 * out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.19/ASM-1)).
 */
export function builtAd(base: HiBobAd, changes: Record<string, unknown>) {
  const ad = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    ad.filter(([, value]) => value !== undefined),
  ) as HiBobAd
}

/**
 * Tangem's recorded answer with its ads replaced by `ads`, an empty list
 * included, for lists no recording shows
 * (ASSUMPTION(oferty-pracy-amk.19/ASM-1)).
 */
export const answerWith = (ads: readonly HiBobAd[]): HiBobAnswer => ({
  ...recordedAnswer(),
  jobAdDetails: [...ads],
})

/** One request the test service received. */
export type HiBobRequest = { url: string; companyIdentifier: string | null }

const suffix = '.careers.hibob.com'

/**
 * A fetch answering HiBob's read of the ads of each company from
 * `companies`, keyed by the company. Every request is recorded with its
 * `companyIdentifier` header; a company not given, or a request whose header
 * does not name the company of its host, answers HiBob's recorded 401. A
 * list of ads is answered as HiBob's body, an object with `jobAdDetails`.
 */
export function hibobService(
  companies: Record<string, readonly HiBobAd[] | (() => Response)>,
) {
  const requests: HiBobRequest[] = []
  const fetch = async (
    input: URL | RequestInfo,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const companyIdentifier = new Headers(init?.headers).get(
      'companyIdentifier',
    )
    requests.push({ url: url.href, companyIdentifier })
    const company =
      url.hostname.endsWith(suffix) && url.pathname === '/api/job-ad'
        ? url.hostname.slice(0, -suffix.length)
        : undefined
    const answer =
      company !== undefined &&
      companyIdentifier === company &&
      Object.hasOwn(companies, company)
        ? companies[company]
        : undefined
    if (answer === undefined) return recordedUnknown()
    if (typeof answer === 'function') return answer()
    return Response.json(answerWith(answer))
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
