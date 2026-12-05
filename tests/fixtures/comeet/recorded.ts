import { readFileSync } from 'node:fs'

/**
 * Answers recorded on 2026-12-04 for the three Comeet lists of CM-R01.
 *
 * - `careers-pages.json`: each company's careers page, trimmed to the part
 *   that carries the key of its Comeet widget, as recorded: Muse Group's
 *   (`https://www.mu.se/vacancies`) widget set-up script `COMEET.init`
 *   with `token` next to `'company-uid': 'FA.001'`, and one apply form;
 *   SuperPlay's (`https://superplay.co/careers/`, answered after a 301 to
 *   `www.superplay.co`) page settings script with `"comeet_token"` next to
 *   `"comeet_company_uid":"28.003"`; Chaos Labs'
 *   (`https://chaoslabs.xyz/careers`) page data script, whose only key is
 *   in the Comeet address of each listed ad, `…/company/E8.007/positions/
 *   <uid>?token=…`.
 * - `<company>.json`: the list Comeet answered at
 *   `https://www.comeet.co/careers-api/2.0/company/<uid>/positions?token=…&details=true`,
 *   each position as recorded. Muse Group: six of its 22 (remote, remote
 *   with a tracking parameter in its link, hybrid in Sofia, hybrid in
 *   "Europe", on-site in Cyprus, and its "Talent Pool"); SuperPlay: four of
 *   its 16 (on-site, hybrid, remote in Poland, and one with an empty first
 *   section); Chaos Labs: the whole list of six, each linking to Comeet's
 *   hosted page.
 * - `refused.json`: Comeet's answer, HTTP 400, to an unknown company UID
 *   and to a known UID with another company's key; both answers were the
 *   same.
 *
 * Each real key is replaced by a stand-in of the same form, the same in a
 * company's page and its list (`fakeKey`), so the repository holds no key.
 */
export type RecordedCompany = 'musegroup' | 'superplay' | 'chaoslabs'

/** One position of a Comeet list, as recorded. */
export type Position = Record<string, unknown> & { uid: string; name: string }

const read = (name: string) =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

export const companyUid: Record<RecordedCompany, string> = {
  musegroup: 'FA.001',
  superplay: '28.003',
  chaoslabs: 'E8.007',
}

export const careersPageUrl: Record<RecordedCompany, string> = {
  musegroup: 'https://www.mu.se/vacancies',
  superplay: 'https://superplay.co/careers/',
  chaoslabs: 'https://chaoslabs.xyz/careers',
}

/** The stand-in of a company's key in its recorded page and list. */
export const fakeKey: Record<RecordedCompany, string> = {
  musegroup: 'FAKEMUSEGROUPKEY0000000000000001',
  superplay: 'FAKESUPERPLAYKEY0000000000000002',
  chaoslabs: 'FAKECHAOSLABSKEY0000000000000003',
}

/** A company's recorded careers page. */
export const recordedCareersPage = (name: RecordedCompany): string =>
  (JSON.parse(read('careers-pages.json')) as Record<string, string>)[name]!

/** The positions of a company's recorded list. */
export const recordedPositions = (name: RecordedCompany): Position[] =>
  JSON.parse(read(`${name}.json`))

/** One recorded position by its UID. */
export function recordedPosition(name: RecordedCompany, uid: string): Position {
  const position = recordedPositions(name).find((p) => p.uid === uid)
  if (!position) throw new Error(`No position ${uid} in ${name}`)
  return position
}

/** Comeet's recorded refusal of an unknown company or a wrong key. */
export function recordedRefused(): Response {
  const { status, body } = JSON.parse(read('refused.json')) as {
    status: number
    body: string
  }
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/** A recorded careers page stripped of its widget key (CM-AC04). */
export function withoutCareersKey(name: RecordedCompany): string {
  const page = recordedCareersPage(name)
  const stripped = page.replaceAll(fakeKey[name], '')
  if (stripped === page) throw new Error(`No key in ${name}'s page`)
  return stripped
}

/**
 * Chaos Labs' recorded careers page with every listed ad removed from its
 * page data, as the page would be once Chaos Labs lists no ad (CM-R04,
 * CM-AC04). Built from the recorded page, which lists six ads
 * (ASSUMPTION(oferty-pracy-amk.13/ASM-1)); its only key was in those ads.
 */
export function chaosLabsPageWithoutAds(): string {
  const page = recordedCareersPage('chaoslabs')
  const script =
    /(<script id="__NEXT_DATA__" type="application\/json">)([\s\S]*?)(<\/script>)/
  const found = script.exec(page)
  if (!found) throw new Error("No page data in Chaos Labs' page")
  const data = JSON.parse(found[2]!) as {
    props: { pageProps: { currentOpenings: { positions: unknown[] } } }
  }
  const openings = data.props.pageProps.currentOpenings
  if (openings.positions.length === 0)
    throw new Error("No listed ad in Chaos Labs' page")
  openings.positions = []
  const built = page.replace(
    script,
    (_, open: string, _data: string, close: string) =>
      `${open}${JSON.stringify(data)}${close}`,
  )
  if (built.includes(fakeKey.chaoslabs))
    throw new Error("Chaos Labs' page still holds its key")
  return built
}

/**
 * A position built from a recorded one with the given fields replaced, or
 * left out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.13/ASM-1)).
 */
export function builtPosition(
  base: Position,
  changes: Record<string, unknown>,
): Position {
  for (const name of Object.keys(changes))
    if (!(name in base)) throw new Error(`No ${name} in the position`)
  return Object.fromEntries(
    Object.entries({ ...structuredClone(base), ...changes }).filter(
      ([, value]) => value !== undefined,
    ),
  ) as Position
}

/**
 * The careers page of a company the test adds, built from Muse Group's
 * recorded page with its UID and key replaced
 * (ASSUMPTION(oferty-pracy-amk.13/ASM-1)).
 */
export function builtCareersPage(uid: string, key: string): string {
  return recordedCareersPage('musegroup')
    .replaceAll(companyUid.musegroup, uid)
    .replaceAll(fakeKey.musegroup, key)
}

export type ListAnswer = readonly unknown[] | (() => Response)

/**
 * Comeet and the companies' careers pages as the tests give them. `pages`
 * answers a careers page by its address; an address not given answers 404.
 * `lists` answers the list of a company UID when the request carries the
 * key given with it, and Comeet's recorded refusal otherwise or for a UID
 * not given. Every request's address is recorded.
 */
export function comeetService(
  pages: Record<string, string | (() => Response)>,
  lists: Record<string, { key: string; answer: ListAnswer }>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const list = /^\/careers-api\/2\.0\/company\/([^/]+)\/positions$/.exec(
      url.pathname,
    )
    if (url.hostname === 'www.comeet.co' && list) {
      const given = lists[decodeURIComponent(list[1]!)]
      if (!given || url.searchParams.get('token') !== given.key)
        return recordedRefused()
      if (typeof given.answer === 'function') return given.answer()
      return new Response(JSON.stringify(given.answer), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const page = pages[url.href]
    if (page === undefined) return new Response('Not Found', { status: 404 })
    if (typeof page === 'function') return page()
    return new Response(page, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/** The recorded page and list of a company, as `comeetService` takes them. */
export function recordedCompany(name: RecordedCompany) {
  return {
    pages: { [careersPageUrl[name]]: recordedCareersPage(name) },
    lists: {
      [companyUid[name]]: {
        key: fakeKey[name],
        answer: recordedPositions(name),
      },
    },
  }
}
