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
  b9CareersPage,
  b9Origin,
  isB9ListedOnlyKey,
  readB9Ad,
  readB9List,
  translateB9Ad,
  translateB9Listing,
} from './translate.ts'

const adapterVersion = 1

export const b9NotFound = 'Company list not found on the B9 careers page'
export const b9LayoutChanged =
  'B9 careers page layout changed: no section "Open positions"'

/**
 * B9's own careers page (C9), read by a connector made for this page
 * alone. Ignores the scope a request carries, so every sync is the same
 * scope (CL-R04); the schedule requests it and a complete sync marks absent
 * ads unavailable (CL-R05, CL-R06). The list comes in one read of the
 * careers page: each item of the list after the heading "Open positions"
 * is one ad, and a heading without items is the empty list (CL-R09). An
 * item without a link to its own page is an ad read from the list alone,
 * for which no page is requested (C9-R06). A page without that heading
 * fails the sync with a message saying the layout changed, and HTTP 404 is
 * the missing list (CL-R10, C9-R04); any other status other than 200 ends
 * the fetch with a connector error. The description of each other valid ad
 * comes from one read of its own page, handed to the batch store in batches
 * as the pages are read (C9-R05): an answer other than 200, the site's redirect back to the list
 * among them, or a page without its `h1` is a failed read that skips the ad
 * and makes the sync incomplete (CL-R08); any other failure of a read (no
 * answer after the retries, a body over 20 MB, a `Retry-After` beyond the
 * helper's limit) ends the fetch, as the shared separate read does
 * (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). Redirects are not followed. The
 * request limits are those of every company list (CL-R11).
 */
export function createB9CareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('B9 careers page', transport)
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
      const response = await get(new URL(b9CareersPage), signal)
      if (response.status === 404) throw new ConnectorError(b9NotFound)
      if (response.status !== 200)
        throw new ConnectorError(`B9 careers page HTTP ${response.status}`)
      const listings = readB9List(response.body.toString('utf8'))
      if (!listings) throw new ConnectorError(b9LayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listings.map((listing) =>
          translateB9Listing(listing, entry.companyName),
        ),
        async (ad, signal) => {
          if (isB9ListedOnlyKey(ad.jobOfferKey)) return ad
          if (typeof ad.url !== 'string')
            throw new AdReadFailedError('B9 ad without a link')
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without its `h1` are failed reads that skip the
          // ad; the HTTP helper's own errors (no answer after the retries, a
          // body over 20 MB, a `Retry-After` beyond its limit) end the fetch
          // (CL-R11), as the shared split of `readAdsOneByOne` does.
          const read = await get(new URL(ad.url), signal)
          if (isRedirectToList(read.status, read.headers.get('location')))
            throw new AdReadFailedError('B9 ad page redirected to the list')
          if (read.status !== 200)
            throw new AdReadFailedError(`B9 ad HTTP ${read.status}`)
          const page = readB9Ad(read.body.toString('utf8'))
          if (!page) throw new AdReadFailedError('B9 ad page without its title')
          return translateB9Ad(ad, page)
        },
        tally,
        onBatch,
        signal,
      )
      return tally.result()
    },
  }
}

/** Whether an answer redirects to the careers page itself (C9-R05). */
function isRedirectToList(status: number, location: string | null): boolean {
  if (status < 300 || status > 399 || !location) return false
  try {
    const target = new URL(location, b9Origin)
    return (
      target.origin === b9Origin.origin &&
      target.pathname.replace(/\/$/, '') === b9CareersPage.pathname
    )
  } catch {
    return false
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
    throw new ConnectorError('Invalid B9 careers page scope')
}
