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
  readScalableSolutionsVacancies,
  scalableSolutionsCareersPage,
  translateScalableSolutionsVacancy,
} from './translate.ts'

const adapterVersion = 1

export const scalableSolutionsNotFound =
  'Company list not found on the Scalable Solutions careers page'
export const scalableSolutionsLayoutChanged =
  'Scalable Solutions careers page layout changed: no list of vacancies'

/**
 * Scalable Solutions' own careers page (CC), read by a connector made for
 * this page alone. Ignores the scope a request carries, so every sync is
 * the same scope (CL-R04); the schedule requests it and a complete sync
 * marks absent ads unavailable (CL-R05, CL-R06). The whole list comes in one
 * request of the page, content included: the vacancies are the props of the
 * page's Astro island of the component `JobListing`, in Astro's
 * `[type, value]` encoding; an empty array is the empty list (CL-R09). A
 * page without that island, whose props do not decode or hold no
 * `vacancies` array, fails the sync with a message saying the layout
 * changed, and HTTP 404 is the missing list (CL-R10, CC-R04). Any other
 * status other than 200 ends the fetch with a connector error. The request
 * limits are those of every company list (CL-R11).
 */
export function createScalableSolutionsCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest(
    'Scalable Solutions careers page',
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
        new URL(scalableSolutionsCareersPage),
        { headers: { accept: 'text/html' }, redirect: 'manual' },
        signal,
      )
      if (response.status === 404)
        throw new ConnectorError(scalableSolutionsNotFound)
      if (response.status !== 200)
        throw new ConnectorError(
          `Scalable Solutions careers page HTTP ${response.status}`,
        )
      const vacancies = readScalableSolutionsVacancies(
        response.body.toString('utf8'),
      )
      if (!vacancies) throw new ConnectorError(scalableSolutionsLayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      const ads = tally.take(
        vacancies.map((vacancy) =>
          translateScalableSolutionsVacancy(vacancy, entry.companyName),
        ),
      )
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
    throw new ConnectorError('Invalid Scalable Solutions careers page scope')
}
