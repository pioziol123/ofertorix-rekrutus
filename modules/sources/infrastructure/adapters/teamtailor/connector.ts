import {
  companySourceId,
  type TeamtailorCompanySource,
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
import { readFeedItems } from './feed.ts'
import { translateTeamtailorItem } from './translate.ts'

const adapterVersion = 1

/** The most ads Teamtailor is asked for in one answer (TT-R03). */
export const teamtailorPageSize = 1000

/** The message stored with a sync of a list Teamtailor does not know (CL-R10). */
export const teamtailorListNotFound = 'Company list not found on Teamtailor'

/**
 * The read of one page of a company list on the careers site's host: up to
 * 1000 ads, continuing after the `offset` ads already read. No other
 * parameter is sent; no Teamtailor list has a filter (CL-R04).
 */
export function teamtailorPageUrl(host: string, offset: number): URL {
  const url = new URL('https://teamtailor.com/jobs.rss')
  url.hostname = host
  if (url.hostname !== host.toLowerCase())
    throw new ConnectorError('Invalid Teamtailor host')
  url.searchParams.set('per_page', String(teamtailorPageSize))
  url.searchParams.set('offset', String(offset))
  return url
}

/**
 * One company list on Teamtailor (TT). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). Teamtailor gives no total and no order, so the list is read in
 * pages of up to 1000 ads, each continuing after the ads already read,
 * until a page holds fewer (TT-R03); an ad met again on a later page is a
 * duplicate and makes the sync incomplete (CL-R08). Each page's ads are
 * handed over as it is read. HTTP 404 is a missing list (CL-R10); the
 * request limits are those of every company list (CL-R11).
 */
export function createTeamtailorConnector(
  entry: TeamtailorCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Teamtailor', transport)
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      host: entry.host,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const host = readHost(parameters, entry)
      const tally = createCompanyListTally({ filtered: false })
      // ASSUMPTION(oferty-pracy-amk.5/ASM-2): every guid read so far, used
      // only by the stop on a full page that brings no new ad.
      const guids = new Set<string>()
      for (let offset = 0; ;) {
        throwIfAborted(signal)
        const response = await request(
          teamtailorPageUrl(host, offset),
          { headers: { accept: 'application/rss+xml, application/xml' } },
          signal,
        )
        if (response.status === 404)
          throw new ConnectorError(teamtailorListNotFound)
        if (!response.ok)
          throw new ConnectorError(`Teamtailor HTTP ${response.status}`)
        const items = readFeedItems(response.body.toString('utf8'))
        const ads = tally.take(
          items.map((item) => translateTeamtailorItem(item, entry.companyName)),
        )
        if (ads.length) await onBatch(ads)
        if (items.length < teamtailorPageSize) return tally.result()
        // ASSUMPTION(oferty-pracy-amk.5/ASM-2): a full page that brings no
        // ad not read before means Teamtailor ignores the offset and would
        // answer the same page forever: the reading stops, incomplete.
        const seen = guids.size
        for (const item of items)
          if (typeof item.guid === 'string') guids.add(item.guid.trim())
        if (guids.size === seen) {
          const result = tally.result()
          return {
            complete: false,
            reason:
              'Teamtailor repeated a full page; the list was not read whole, availability unchanged',
            diagnostics: result.diagnostics,
          }
        }
        offset += items.length
      }
    },
  }
}

/** The host fixed at the request, checked to belong to this list. */
function readHost(
  parameters: ScopeParameters,
  entry: TeamtailorCompanySource,
): string {
  if (
    parameters.service !== 'teamtailor' ||
    parameters.company !== entry.company ||
    parameters.host !== entry.host ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Teamtailor scope')
  return entry.host
}
