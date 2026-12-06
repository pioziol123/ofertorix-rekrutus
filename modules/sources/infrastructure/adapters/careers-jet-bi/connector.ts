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
  type ConnectorResult,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  hasNextPage,
  jetBiCareersPage,
  readJetBiAd,
  readJetBiList,
  translateJetBiAd,
  translateJetBiCard,
} from './translate.ts'

const adapterVersion = 1

export const jetBiNotFound = 'Company list not found on the JET BI careers page'
export const jetBiLayoutChanged =
  'JET BI careers page layout changed: no list of vacancies'
export const jetBiNextPageReason =
  'The careers page links to a next page of the list, which is not read; availability unchanged'

/**
 * JET BI's own careers page (CJ), read by a connector made for this page
 * alone. Ignores the scope a request carries, so every sync is the same
 * scope (CL-R04); the schedule requests it and a complete sync marks absent
 * ads unavailable (CL-R05, CL-R06). The list comes in one read of the
 * careers page: each `.views-row` of `.vacancy-list-rows` is one ad, and a
 * list without rows is the empty list (CL-R09). A page without that list
 * fails the sync with a message saying the layout changed, and HTTP 404 is
 * the missing list (CL-R10, CJ-R04); any other status other than 200 ends
 * the fetch with a connector error. The description of each valid ad comes
 * from one read of its own page, handed to the batch store in batches as
 * the pages are read (CJ-R05): an answer other than 200 or a page without
 * any of the three blocks is a failed read that skips the ad and makes the
 * sync incomplete (CL-R08); any other failure of a read (no answer after the
 * retries, a body over 20 MB, a `Retry-After` beyond the helper's limit)
 * ends the fetch, as the shared separate read does
 * (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). A page linking to a next page of
 * the list gives an incomplete sync, because the reader reads one page
 * (CJ-R04). Redirects are not followed. The request limits are those of
 * every company list (CL-R11).
 */
export function createJetBiCareersConnector(
  entry: CareersPageCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('JET BI careers page', transport)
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
      const response = await get(new URL(jetBiCareersPage), signal)
      if (response.status === 404) throw new ConnectorError(jetBiNotFound)
      if (response.status !== 200)
        throw new ConnectorError(`JET BI careers page HTTP ${response.status}`)
      const html = response.body.toString('utf8')
      const cards = readJetBiList(html)
      if (!cards) throw new ConnectorError(jetBiLayoutChanged)
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        cards.map((card) => translateJetBiCard(card, entry.companyName)),
        async (ad, signal) => {
          if (typeof ad.url !== 'string')
            throw new AdReadFailedError('JET BI ad without a link')
          // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than
          // 200 and a page without any of the three blocks are failed reads
          // that skip the ad; the HTTP helper's own errors (no answer after
          // the retries, a body over 20 MB, a `Retry-After` beyond its
          // limit) end the fetch (CL-R11), as the shared split of
          // `readAdsOneByOne` does.
          const read = await get(new URL(ad.url), signal)
          if (read.status !== 200)
            throw new AdReadFailedError(`JET BI ad HTTP ${read.status}`)
          const page = readJetBiAd(read.body.toString('utf8'))
          if (!page)
            throw new AdReadFailedError('JET BI ad page without its blocks')
          return translateJetBiAd(ad, page)
        },
        tally,
        onBatch,
        signal,
      )
      const result = tally.result()
      return hasNextPage(html) ? withNextPage(result) : result
    },
  }
}

/**
 * The outcome of a list that links to a next page: incomplete, with the
 * reason saying so before any other reason of the tally (CJ-R04).
 */
function withNextPage(result: ConnectorResult): ConnectorResult {
  const reason = result.complete
    ? jetBiNextPageReason
    : `${jetBiNextPageReason}. ${result.reason}`
  return { ...result, complete: false, reason }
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
    throw new ConnectorError('Invalid JET BI careers page scope')
}
