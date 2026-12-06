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
  type AdContent,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import { findObjects, readFlightRows } from './flight.ts'
import {
  skyroCareersPage,
  translateSkyroVacancy,
  vacancyDescription,
} from './translate.ts'

const adapterVersion = 1

export const skyroNotFound = 'Company list not found on the Skyro careers page'
export const skyroLayoutChanged =
  'Skyro careers page layout changed: no list of open roles'

/**
 * Skyro's own careers page (CS), read by a connector made for this page
 * alone. Ignores the scope a request carries, so every sync is the same
 * scope (CL-R04); the schedule requests it and a complete sync marks absent
 * ads unavailable (CL-R05, CL-R06). The whole list comes in one request of
 * the page, descriptions included: the list of open roles is the object of
 * the page's data with `anchorId` "open-roles" and a `vacancies` array; an
 * empty array is the empty list (CL-R09). A page without that object, or
 * with no `vacancies` array in it, fails the sync with a message saying the
 * layout changed, and HTTP 404 is the missing list (CL-R10, CS-R04). Any
 * other status other than 200 ends the fetch with a connector error. A
 * vacancy whose description is not found in the page is skipped as a failed
 * read and makes the sync incomplete (CL-R08). The request limits are those
 * of every company list (CL-R11).
 */
export function createSkyroCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Skyro careers page', transport)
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
        new URL(skyroCareersPage),
        { headers: { accept: 'text/html' }, redirect: 'manual' },
        signal,
      )
      if (response.status === 404) throw new ConnectorError(skyroNotFound)
      if (response.status !== 200)
        throw new ConnectorError(`Skyro careers page HTTP ${response.status}`)
      const rows = readFlightRows(response.body.toString('utf8'))
      const list = rows
        ? findObjects(
            rows.values,
            (o) => o.anchorId === 'open-roles' && Array.isArray(o.vacancies),
          )[0]
        : undefined
      if (!rows || !list) throw new ConnectorError(skyroLayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      const read: AdContent[] = []
      for (const vacancy of list.vacancies as unknown[]) {
        const description = vacancyDescription(
          (vacancy as { description?: unknown } | null)?.description,
          rows.texts,
        )
        const ad = translateSkyroVacancy(
          vacancy,
          description ?? '',
          entry.companyName,
        )
        // A vacancy the tally would store but whose description is not in
        // the page is a failed read; any other is handed to the tally, which
        // skips or rejects it as listed.
        if (description === null && tally.admits(ad)) tally.readFailed()
        else read.push(ad)
      }
      const ads = tally.take(read)
      if (ads.length) await onBatch(ads)
      return tally.result()
    },
  }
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
    throw new ConnectorError('Invalid Skyro careers page scope')
}
