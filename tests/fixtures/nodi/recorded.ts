import { readFileSync } from 'node:fs'

/**
 * Answers recorded from Nodi's public read of a company's active job offers
 * (`https://api.nodi.global/job-offers/active/company/{company}`) on
 * 2026-12-05, each offer whole as Nodi gave it, its `evaluation_framework`
 * included.
 *
 * - `dlocal.json` (the list of ND-R01): seven of dLocal's 71 offers.
 *   ebffbb87 hybrid in South Africa with an annual ZAR salary; bfad411a
 *   hybrid with an annual EUR salary; cbbf1c44 remote without a location,
 *   with a currency and frequency but no amounts; 04bd4485 remote in
 *   "Spain / Estonia"; 822e3ff4 hybrid with a monthly UYU currency but no
 *   amounts; 637569df without a seniority; ba1c10f9 without currency or
 *   frequency. Every one of the 71 offers was `Hybrid` or `Remote` and
 *   `Full-time`; the four with amounts were all annual.
 * - `unknown.json`: the whole answer to a company Nodi does not know
 *   (`no-such-company-xyz-123`), HTTP 200 with an empty array, the same as
 *   a company without ads (ND-R03).
 */
export type Offer = Record<string, unknown> & { id: string; title: string }

const file = (name: string): string =>
  readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

/** The offers of dLocal's recorded list, a JSON array as Nodi gives it. */
export const recordedOffers = (): Offer[] => JSON.parse(file('dlocal.json'))

/** One recorded offer of dLocal's list by the start of its id. */
export function recordedOffer(id: string): Offer {
  const offer = recordedOffers().find((o) => o.id.startsWith(id))
  if (!offer) throw new Error(`No offer ${id} in dlocal.json`)
  return offer
}

/** Nodi's recorded answer to a company it does not know: 200 and `[]`. */
export const recordedUnknown = (): Response =>
  new Response(file('unknown.json'), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

/** dLocal's recorded list answered whole, as Nodi gave it. */
export const recordedResponse = (): Response =>
  new Response(file('dlocal.json'), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

/**
 * An offer built from a recorded one with the given fields replaced, or left
 * out where the value is undefined, for cases no recorded list shows
 * (ASSUMPTION(oferty-pracy-amk.18/ASM-1)).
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

const prefix = '/job-offers/active/company/'

/**
 * A fetch answering Nodi's read of the offers of each company from
 * `companies`, keyed by the company. Every request is recorded; a company
 * not given answers Nodi's recorded answer to an unknown company, an empty
 * array. A list of offers is answered as Nodi's body, a JSON array.
 */
export function nodiService(
  companies: Record<string, readonly Offer[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const company =
      url.hostname === 'api.nodi.global' && url.pathname.startsWith(prefix)
        ? decodeURIComponent(url.pathname.slice(prefix.length))
        : undefined
    const answer =
      company !== undefined && Object.hasOwn(companies, company)
        ? companies[company]
        : undefined
    if (answer === undefined) return recordedUnknown()
    if (typeof answer === 'function') return answer()
    return Response.json(answer)
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
