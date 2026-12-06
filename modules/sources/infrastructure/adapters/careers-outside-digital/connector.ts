import {
  companySourceId,
  type CareersPageCompanySource,
} from '../../../domain/company-sources.ts'
import {
  AdReadFailedError,
  createCompanyListRequest,
  createCompanyListTally,
  readListedAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  outsideDigitalAdRead,
  outsideDigitalCareersPage,
  readOutsideDigitalDetails,
  readOutsideDigitalList,
  translateOutsideDigitalAd,
  translateOutsideDigitalJob,
  type OutsideDigitalList,
} from './translate.ts'

const adapterVersion = 1

export const outsideDigitalNotFound =
  'Company list not found on the Outside Digital careers page'
export const outsideDigitalLayoutChanged =
  'Outside Digital careers page layout changed: no list of vacancies'

/**
 * Outside Digital's own careers page (CO), read by a connector made for
 * this page alone. Ignores the scope a request carries, so every sync is
 * the same scope (CL-R04); the schedule requests it and a complete sync
 * marks absent ads unavailable (CL-R05, CL-R06). The list comes in one read
 * of the careers page: the `jobs` of every category in its `__NEXT_DATA__`
 * block, with the site's build number; categories without a job make the
 * empty list (CL-R09). A page without that block, its build number or its
 * categories fails the sync with a message saying the layout changed, and
 * HTTP 404 is the missing list (CL-R10, CO-R04); any other status other
 * than 200 ends the fetch with a connector error. The details of each valid
 * ad come from one separate read under the build number, handed to the
 * batch store in batches as they are read (CO-R05). A read answered 404 is
 * tried once more under the build number of a fresh read of the careers
 * page, which then serves the remaining ads; a second failure, another
 * answer than 200 or a body without the details is a failed read that
 * skips the ad and makes the sync incomplete (CL-R08). Any other failure of
 * a request (no answer after the retries, a body over 20 MB, a
 * `Retry-After` beyond the helper's limit) ends the fetch, as the shared
 * separate read does (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). Redirects are
 * not followed. The request limits are those of every company list
 * (CL-R11).
 */
export function createOutsideDigitalCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest(
    'Outside Digital careers page',
    transport,
  )
  const get = (url: URL, accept: string, signal: AbortSignal) =>
    request(url, { headers: { accept }, redirect: 'manual' }, signal)
  const readList = (signal: AbortSignal) =>
    get(new URL(outsideDigitalCareersPage), 'text/html', signal)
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
      const response = await readList(signal)
      if (response.status === 404)
        throw new ConnectorError(outsideDigitalNotFound)
      if (response.status !== 200)
        throw new ConnectorError(
          `Outside Digital careers page HTTP ${response.status}`,
        )
      const list = readOutsideDigitalList(response.body.toString('utf8'))
      if (!list) throw new ConnectorError(outsideDigitalLayoutChanged)
      let buildId = list.buildId
      /**
       * The build number of a fresh read of the careers page, or null when
       * that read gives none: then the ad whose read answered 404 counts as
       * a failed read (ASSUMPTION(oferty-pracy-amk.30/ASM-2)).
       */
      const freshBuildId = async (
        signal: AbortSignal,
      ): Promise<string | null> => {
        // ASSUMPTION(oferty-pracy-amk.17/ASM-2): the HTTP helper's own
        // errors of this read end the fetch, as for any read of an ad.
        const fresh = await readList(signal)
        if (fresh.status !== 200) return null
        const page: OutsideDigitalList | null = readOutsideDigitalList(
          fresh.body.toString('utf8'),
        )
        return page?.buildId ?? null
      }
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        list.jobs.map((job) =>
          translateOutsideDigitalJob(job, entry.companyName),
        ),
        async (ad, signal) => {
          const id = ad.jobOfferKey.trim()
          const readDetails = (build: string) =>
            get(outsideDigitalAdRead(build, id), 'application/json', signal)
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a body without the details are failed reads that skip
          // the ad; the HTTP helper's own errors (no answer after the
          // retries, a body over 20 MB, a `Retry-After` beyond its limit)
          // end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          let read = await readDetails(buildId)
          if (read.status === 404) {
            // CO-R05: the build number changes with each site update and an
            // old one answers 404, so the ad is read once more under the
            // build number of a fresh read of the careers page, which then
            // serves the remaining ads.
            const fresh = await freshBuildId(signal)
            // ASSUMPTION(oferty-pracy-amk.30/ASM-2): no build number from the
            // fresh read is a failed read of this ad.
            if (fresh === null)
              throw new AdReadFailedError(
                'Outside Digital careers page gave no new build number',
              )
            buildId = fresh
            read = await readDetails(buildId)
          }
          if (read.status !== 200)
            throw new AdReadFailedError(
              `Outside Digital ad HTTP ${read.status}`,
            )
          const details = readOutsideDigitalDetails(read.body.toString('utf8'))
          if (!details)
            throw new AdReadFailedError(
              'Outside Digital ad without its details',
            )
          return translateOutsideDigitalAd(ad, details)
        },
        tally,
        onBatch,
        signal,
      )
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
    throw new ConnectorError('Invalid Outside Digital careers page scope')
}
