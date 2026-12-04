import { readFileSync } from 'node:fs'

/**
 * Responses recorded from Recruitee's public offers read
 * (`https://{host}/api/offers/`) on 2026-12-04 and trimmed: each keeps the
 * chosen offers of its list with the fields the application does not read
 * for its form (`translations`, `open_questions`, `dynamic_fields`,
 * `locations_question`, `sharing_image`, `cover_image`, `mailbox_email`)
 * left out.
 *
 * Lists of RC-R01:
 * - `hostaway` (`careers.hostaway.com`): three remote offers, one with one
 *   location, one with 21 and one for the United States (17 locations).
 * - `novakidteachers`: the whole list, one remote contract offer.
 * - `redsky`: the whole list, fifteen offers: hybrid and remote ones, six
 *   tagged "talentpool" with job-like titles and "Open Call For Founders".
 * - `wallarm`: an empty list, the whole body.
 *
 * Other companies on Recruitee, recorded for the cases the lists of RC-R01
 * do not show:
 * - `channable` (`jobs.channable.com`): two offers with a salary range
 *   given as text, one per year and one per month, and "Open application".
 * - `bunq` (`careers.bunq.com`): an offer whose salary gives a currency
 *   and a period but no amount.
 * - `personio` (`personio.recruitee.com`): an office offer.
 * - `not-found.json`: the 404 body of a host Recruitee does not know.
 */
export type RecordedList =
  | 'hostaway'
  | 'novakidteachers'
  | 'redsky'
  | 'wallarm'
  | 'channable'
  | 'bunq'
  | 'personio'

export type Offer = Record<string, unknown> & { id: number; title: string }

export function recordedList(name: RecordedList): Offer[] {
  return recordedBody(name).offers
}

/** The recorded body as Recruitee gives it, `{ offers }`. */
export function recordedBody(name: RecordedList): { offers: Offer[] } {
  return JSON.parse(
    readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'),
  )
}

/** One recorded offer of a list by its id. */
export function recordedOffer(name: RecordedList, id: number): Offer {
  const offer = recordedList(name).find((o) => o.id === id)
  if (!offer) throw new Error(`No offer ${id} in ${name}`)
  return offer
}

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.json', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'application/json' } },
  )

/**
 * An offer built from a recorded one with the given fields replaced, a
 * field given as undefined left out, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.7/ASM-1)).
 */
export function builtOffer(
  base: Offer,
  changes: Record<string, unknown>,
): Offer {
  const offer = Object.entries({ ...structuredClone(base), ...changes })
  return Object.fromEntries(
    offer.filter(([, value]) => value !== undefined),
  ) as Offer
}

/**
 * A fetch answering Recruitee's read of each list from `lists`, keyed by
 * the careers host. Every request is recorded; a host not given answers
 * 404 as Recruitee does. A list of offers is answered in Recruitee's body,
 * `{ offers }`.
 */
export function recruiteeService(
  lists: Record<string, Offer[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const answer =
      url.pathname === '/api/offers/' ? lists[url.hostname] : undefined
    if (answer === undefined) return recordedNotFound()
    return typeof answer === 'function'
      ? answer()
      : Response.json({ offers: answer })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
