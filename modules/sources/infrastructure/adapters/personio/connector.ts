import {
  companySourceId,
  type PersonioCompanySource,
} from '../../../domain/company-sources.ts'
import {
  createCompanyListRequest,
  createCompanyListTally,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import { parseXml, xmlRecord, type XmlRecord } from '../company-list/xml.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { translatePersonioPosition } from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list Personio does not know (CL-R10). */
export const personioListNotFound = 'Company list not found on Personio'

export const unexpectedShape = 'Personio response has an unexpected shape'

/** The company's own Personio address, `<company>.jobs.personio.de` (PS-R01). */
export function personioOrigin(company: string): URL {
  const origin = new URL('https://jobs.personio.de')
  origin.hostname = `${company}.jobs.personio.de`
  if (origin.hostname !== `${company.toLowerCase()}.jobs.personio.de`)
    throw new ConnectorError('Invalid Personio company identifier')
  return origin
}

/**
 * The read of one company list: every ad with its descriptions in one
 * request without paging. No `language` parameter is sent, since it drops
 * the descriptions, and no filter: Personio applies none (CL-R04).
 */
export const personioListUrl = (company: string): URL =>
  new URL('/xml', personioOrigin(company))

/**
 * One company list on Personio (PS). Ignores the scope a request carries,
 * so every sync of the list is the same scope (CL-R04); the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). The list is one XML document read in one request; a
 * `workzag-jobs` root without positions is the empty list (CL-R09), HTTP
 * 404 is a missing list (CL-R10), and any other status or a body that is
 * not a `workzag-jobs` document ends the fetch with a connector error. The
 * request limits are those of every company list (CL-R11).
 */
export function createPersonioConnector(
  entry: PersonioCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Personio', transport)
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
      const company = readCompany(parameters, entry)
      const origin = personioOrigin(company)
      const response = await request(
        personioListUrl(company),
        { headers: { accept: 'text/xml, application/xml' } },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(personioListNotFound)
      if (!response.ok)
        throw new ConnectorError(`Personio HTTP ${response.status}`)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        readPositions(response.body.toString('utf8')).map((position) =>
          translatePersonioPosition(position, origin, entry.companyName),
        ),
      )
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
}

/**
 * Each `position` of a Personio list, in its order: the body is XML with
 * the root `workzag-jobs`; anything else, malformed XML included, is an
 * unexpected shape.
 */
export function readPositions(xml: string): XmlRecord[] {
  const root = parseXml(xml, unexpectedShape)
  if (root.name !== 'workzag-jobs') throw new ConnectorError(unexpectedShape)
  return root.children
    .filter((child) => child.name === 'position')
    .map(xmlRecord)
}

/** The company fixed at the request, checked to belong to this list. */
function readCompany(
  parameters: ScopeParameters,
  entry: PersonioCompanySource,
): string {
  if (
    parameters.service !== 'personio' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Personio scope')
  return entry.company
}
