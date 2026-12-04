import {
  companySourceId,
  type ComeetCompanySource,
} from '../../../domain/company-sources.ts'
import {
  createCompanyListRequest,
  createCompanyListTally,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { translateComeetPosition, type ComeetPosition } from './translate.ts'

const adapterVersion = 1

/**
 * The message stored with a sync of a list Comeet does not know or whose
 * key it refuses (CL-R10).
 */
export const comeetListNotFound =
  'Company list not found on Comeet, or its key was refused'

/** The message stored with a sync whose careers page gave no key (CM-R03). */
export const comeetKeyNotRead =
  'Comeet key could not be read from the company careers page'

export const unexpectedShape = 'Comeet response has an unexpected shape'

/** A Comeet company UID, e.g. `FA.001`. */
const uidPattern = /^[0-9A-Z]{2}\.[0-9A-Z]{3}$/i

/**
 * The read of one company list: every position with its description
 * sections in one request without paging or filter, with the key read in
 * the same sync. The key is a query parameter, so this address is never
 * written to a message.
 */
export function comeetListUrl(uid: string, key: string): URL {
  if (!uidPattern.test(uid))
    throw new ConnectorError('Invalid Comeet company UID')
  const url = new URL(
    `https://www.comeet.co/careers-api/2.0/company/${uid}/positions`,
  )
  url.searchParams.set('token', key)
  // ASSUMPTION(oferty-pracy-amk.13/ASM-3): without `details=true` Comeet's
  // list gives no description sections.
  url.searchParams.set('details', 'true')
  return url
}

/**
 * One company list on Comeet (CM). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). Each sync first reads the company's careers page and takes the
 * key of its Comeet widget from it; a page that cannot be read or holds no
 * key ends the fetch before Comeet is asked (CM-R03). The list is one JSON
 * array read in one request; an empty array is the empty list (CL-R09),
 * Comeet's refusal of the company or the key is a missing list (CL-R10),
 * and any other status or a body that is not an array ends the fetch with a
 * connector error. No message names the key. The request limits are those
 * of every company list (CL-R11).
 */
export function createComeetConnector(
  entry: ComeetCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const pageRequest = createCompanyListRequest('Comeet careers page', transport)
  const request = createCompanyListRequest('Comeet', transport)
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      uid: entry.uid,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      checkScope(parameters, entry)
      const key = await readKey(entry, pageRequest, signal)
      const response = await request(
        comeetListUrl(entry.uid, key),
        { headers: { accept: 'application/json' } },
        signal,
      )
      // ASSUMPTION(oferty-pracy-amk.13/ASM-2): Comeet answers an unknown
      // company and a refused key with HTTP 400; 401, 403 and 404 are the
      // design's proposal, kept.
      if ([400, 401, 403, 404].includes(response.status))
        throw new ConnectorError(comeetListNotFound)
      if (!response.ok)
        throw new ConnectorError(
          `Comeet HTTP ${response.status} for company ${entry.uid}`,
        )
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        readPositions(response.body.toString('utf8')).map((position) =>
          translateComeetPosition(position, entry.companyName, key),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/** The positions of a Comeet list: a JSON array, anything else unexpected. */
export function readPositions(body: string): ComeetPosition[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    throw new ConnectorError(unexpectedShape)
  }
  if (!Array.isArray(parsed)) throw new ConnectorError(unexpectedShape)
  return parsed.map((position) =>
    position && typeof position === 'object' && !Array.isArray(position)
      ? (position as ComeetPosition)
      : {},
  )
}

/**
 * Reads the company's careers page and the key of its Comeet widget. Any
 * failure of the page's request, an answer other than 200, or a page
 * without the key ends the fetch with a message saying the key could not
 * be read.
 */
async function readKey(
  entry: ComeetCompanySource,
  pageRequest: ReturnType<typeof createCompanyListRequest>,
  signal: AbortSignal,
): Promise<string> {
  let page
  try {
    page = await pageRequest(
      entry.careersPage,
      { headers: { accept: 'text/html' } },
      signal,
    )
  } catch (error) {
    if (!(error instanceof ConnectorError)) throw error
    throw new ConnectorError(`${comeetKeyNotRead}: ${error.message}`)
  }
  if (page.status !== 200)
    throw new ConnectorError(`${comeetKeyNotRead}: HTTP ${page.status}`)
  const key = findComeetKey(page.body.toString('utf8'), entry.uid)
  if (!key) throw new ConnectorError(comeetKeyNotRead)
  return key
}

/**
 * The widget key a careers page gives for the company's UID, or null. The
 * recorded pages give it in three places, each with the company's UID
 * close by: the widget's set-up (`token: '…'` next to `'company-uid'`),
 * a page setting (`"comeet_token":"…"` next to `"comeet_company_uid"`) and
 * the Comeet address of each listed ad (`…/company/<uid>/positions/…?token=…`).
 * A key is letters and digits; one without the UID within 300 characters
 * belongs to something else and is passed over.
 */
export function findComeetKey(page: string, uid: string): string | null {
  const keyPattern =
    /(?:\bcomeet_token|\btoken)["']?\s*[:=]\s*["']?([0-9A-Za-z]{16,})/gi
  for (const match of page.matchAll(keyPattern)) {
    const around = page.slice(
      Math.max(0, match.index - 300),
      match.index + match[0].length + 300,
    )
    if (around.includes(uid)) return match[1]!
  }
  return null
}

/** The scope fixed at the request, checked to belong to this list. */
function checkScope(
  parameters: ScopeParameters,
  entry: ComeetCompanySource,
): void {
  if (
    parameters.service !== 'comeet' ||
    parameters.company !== entry.company ||
    parameters.uid !== entry.uid ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Comeet scope')
}
