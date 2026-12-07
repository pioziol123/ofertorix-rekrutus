import {
  companySourceId,
  type CareersPageCompanySource,
} from '../../../domain/company-sources.ts'
import {
  AdReadFailedError,
  createCompanyListRequest,
  createCompanyListTally,
  readAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  ondeCareersPage,
  readOndeAd,
  readOndeList,
  translateOndeAd,
  translateOndeListing,
} from './translate.ts'

const adapterVersion = 1

export const ondeNotFound = 'Company list not found on the Onde careers page'
export const ondeLayoutChanged =
  'Onde careers page layout changed: no list of vacancies'

/**
 * Onde's own careers page (CN), read by a connector made for this page
 * alone. Ignores the scope a request carries, so every sync is the same
 * scope (CL-R04); the schedule requests it and a complete sync marks absent
 * ads unavailable (CL-R05, CL-R06). The list comes in one read of the
 * careers page: each `li.vacancies__item` of `ul.vacancies` is one ad, and
 * a list without items is the empty list (CL-R09). A page without that list
 * fails the sync with a message saying the layout changed, and HTTP 404 is
 * the missing list (CL-R10, CN-R04); any other status other than 200 ends
 * the fetch with a connector error. The description of each ad with a link
 * comes from one read of its own page, also when the list gives the ad no
 * title, since the page's `h1` then gives it; an ad whose list title says
 * it is no job ad is not read (CL-R13). The read ads are handed to the
 * batch store in batches as they are read (CN-R05). An answer other than
 * 200 or a page without the description block is a failed read that skips
 * the ad and makes the sync incomplete (CL-R08); any other failure of a
 * read (no answer after the retries, a body over 20 MB, a `Retry-After`
 * beyond the helper's limit) ends the fetch, as the shared separate read
 * does (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). Redirects are not followed.
 * The request limits are those of every company list (CL-R11).
 */
export function createOndeCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Onde careers page', transport)
  const get = (url: URL, signal: AbortSignal) =>
    request(
      url,
      { headers: { accept: 'text/html' }, redirect: 'manual' },
      signal,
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
      const response = await get(new URL(ondeCareersPage), signal)
      if (response.status === 404) throw new ConnectorError(ondeNotFound)
      if (response.status !== 200)
        throw new ConnectorError(`Onde careers page HTTP ${response.status}`)
      const listings = readOndeList(response.body.toString('utf8'))
      if (!listings) throw new ConnectorError(ondeLayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      const reading = new Set<string>()
      await readAdsOneByOne(
        listings.map((listing) =>
          translateOndeListing(listing, entry.companyName),
        ),
        async (ad, signal) => {
          // The title is the list's, or the page's `h1` when the list gives
          // none (design CN, stored content), so an ad with a link is read
          // also without a title on the list, and the tally decides on the
          // read ad's title (CL-R08). An item without a link is handed over
          // as listed and rejected; one whose list title already says it is
          // no job ad is skipped without a read (CL-R13).
          const slug = ad.jobOfferKey
          if (!slug || typeof ad.url !== 'string') return ad
          if (ad.title && !tally.admits(ad)) return ad
          if (reading.has(slug)) {
            tally.repeated()
            return null
          }
          reading.add(slug)
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without the description block are failed reads
          // that skip the ad; the HTTP helper's own errors (no answer after
          // the retries, a body over 20 MB, a `Retry-After` beyond its
          // limit) end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          const read = await get(new URL(ad.url), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`Onde ad HTTP ${read.status}`)
          const page = readOndeAd(read.body.toString('utf8'))
          if (!page)
            throw new AdReadFailedError('Onde ad page without its description')
          return translateOndeAd(ad, page)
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
    throw new ConnectorError('Invalid Onde careers page scope')
}
