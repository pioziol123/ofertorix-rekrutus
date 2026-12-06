import {
  companySourceId,
  type CareersPageCompanySource,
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
import {
  bendingSpoonsCareersPage,
  isActivePosition,
  translateBendingSpoonsPosition,
} from './translate.ts'

const adapterVersion = 1

export const bendingSpoonsNotFound =
  'Company list not found on the Bending Spoons careers page'
export const bendingSpoonsLayoutChanged =
  'Bending Spoons careers page layout changed: no list of positions'

/**
 * Bending Spoons' own careers page (CB), read by a connector made for this
 * page alone. Ignores the scope a request carries, so every sync is the
 * same scope (CL-R04); the schedule requests it and a complete sync marks
 * absent ads unavailable (CL-R05, CL-R06). The whole list comes in one
 * request of the page, content included: the list is the array
 * `props.pageProps.list` of the page's `__NEXT_DATA__` JSON block; an empty
 * array is the empty list (CL-R09). A page without that block, or without
 * that array in it, fails the sync with a message saying the layout
 * changed, and HTTP 404 is the missing list (CL-R10, CB-R04). Any other
 * status other than 200 ends the fetch with a connector error. A position
 * whose `status` is not "active" is a closed position, skipped as an entry
 * that is not a job ad is, so it does not make the sync incomplete (CB-R05).
 * The request limits are those of every company list (CL-R11).
 */
export function createBendingSpoonsCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest(
    'Bending Spoons careers page',
    transport,
  )
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      checkScope(parameters, entry)
      const response = await request(
        new URL(bendingSpoonsCareersPage),
        { headers: { accept: 'text/html' }, redirect: 'manual' },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(bendingSpoonsNotFound)
      if (response.status !== 200)
        throw new ConnectorError(
          `Bending Spoons careers page HTTP ${response.status}`,
        )
      const list = positionsOf(response.body.toString('utf8'))
      if (!list) throw new ConnectorError(bendingSpoonsLayoutChanged)
      const tally = createCompanyListTally({
        filtered: false,
        isNotJobAd: (ad) => !isActivePosition(ad.sourceRecord),
      })
      const ads = tally.take(
        list.map((position) =>
          translateBendingSpoonsPosition(position, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

const dataBlock =
  /<script\b[^>]*\bid=["']?__NEXT_DATA__["']?[^>]*>([\s\S]*?)<\/script\s*>/i

/** The page's list of positions, or null when the page holds none. */
function positionsOf(html: string): unknown[] | null {
  const block = dataBlock.exec(html)
  if (!block) return null
  let data: unknown
  try {
    data = JSON.parse(block[1]!)
  } catch {
    return null
  }
  const list = (data as { props?: { pageProps?: { list?: unknown } } } | null)
    ?.props?.pageProps?.list
  return Array.isArray(list) ? list : null
}

function checkScope(
  parameters: ScopeParameters,
  entry: CareersPageCompanySource,
): void {
  if (
    parameters.service !== 'careers' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Bending Spoons careers page scope')
}
