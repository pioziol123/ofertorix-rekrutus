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
  immigramCareersPage,
  readImmigramAd,
  readImmigramList,
  translateImmigramAd,
  translateImmigramCard,
} from './translate.ts'

const adapterVersion = 1

export const immigramNotFound =
  'Company list not found on the Immigram careers page'
export const immigramLayoutChanged =
  'Immigram careers page layout changed: no open-positions block'

/**
 * Immigram's own careers page (CI), read by a connector made for this page
 * alone. Ignores the scope a request carries, so every sync is the same
 * scope (CL-R04); the schedule requests it and a complete sync marks absent
 * ads unavailable (CL-R05, CL-R06). The list comes in one read of the
 * careers page: the cards of the open-positions block's promoted and
 * regular lists, an ad shown in both once (CI-R04); both lists showing the
 * site's "no items" marker is the empty list (CL-R09). A page without the
 * open-positions block, without both lists, or with a list holding neither
 * a card nor that marker fails the sync with a message saying the layout
 * changed, so no ad changes availability (ASSUMPTION(oferty-pracy-amk.34/ASM-4)), and
 * HTTP 404 is the missing list (CL-R10, CI-R04); any other status other
 * than 200 ends the fetch with a connector error. The content of each ad
 * comes from one read of its own page; an ad whose card has no title or
 * whose title says it is no job ad is not read (CL-R08, CL-R13). The read
 * ads are handed to the batch store in batches as they are read (CI-R05).
 * An answer other than 200 or a page without its text block is a failed
 * read that skips the ad and makes the sync incomplete (CL-R08); any other
 * failure of a read (no answer after the retries, a body over 20 MB, a
 * `Retry-After` beyond the helper's limit) ends the fetch, as the shared
 * separate read does (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). Redirects are
 * not followed. The request limits are those of every company list
 * (CL-R11).
 */
export function createImmigramCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Immigram careers page', transport)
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
      const response = await get(new URL(immigramCareersPage), signal)
      if (response.status === 404) throw new ConnectorError(immigramNotFound)
      if (response.status !== 200)
        throw new ConnectorError(
          `Immigram careers page HTTP ${response.status}`,
        )
      const cards = readImmigramList(response.body.toString('utf8'))
      if (!cards) throw new ConnectorError(immigramLayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        cards.map((card) => translateImmigramCard(card, entry.companyName)),
        async (ad, signal) => {
          if (typeof ad.url !== 'string')
            throw new AdReadFailedError('Immigram ad without a link')
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without its text block are failed reads that
          // skip the ad; the HTTP helper's own errors (no answer after the
          // retries, a body over 20 MB, a `Retry-After` beyond its limit)
          // end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          const read = await get(new URL(ad.url), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`Immigram ad HTTP ${read.status}`)
          const page = readImmigramAd(read.body.toString('utf8'))
          if (!page)
            throw new AdReadFailedError('Immigram ad page without its text')
          return translateImmigramAd(ad, page)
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
    throw new ConnectorError('Invalid Immigram careers page scope')
}
