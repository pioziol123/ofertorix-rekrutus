import {
  companySourceId,
  type ZohoRecruitCompanySource,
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
  type AdContent,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  isZohoRecruitAdGone,
  isZohoRecruitMissingPage,
  readZohoRecruitAd,
  readZohoRecruitList,
  translateZohoRecruitAd,
  translateZohoRecruitListing,
} from './translate.ts'

const adapterVersion = 1

/** The message stored with a sync of a list Zoho Recruit does not know (CL-R10). */
export const zohoRecruitListNotFound = 'Company list not found on Zoho Recruit'

const unexpectedShape = 'Zoho Recruit page has an unexpected shape'

/**
 * The careers page of a company on its careers host, which holds the whole
 * list in one page without paging.
 */
export function zohoRecruitListUrl(host: string): URL {
  const url = new URL('https://zohorecruit.com/jobs/Careers')
  url.hostname = host
  if (url.hostname !== host.toLowerCase())
    throw new ConnectorError('Invalid Zoho Recruit host')
  return url
}

/**
 * One company list on Zoho Recruit (ZH). Ignores the scope a request
 * carries, so every sync of the list is the same scope (CL-R04); the
 * schedule requests it and a complete sync marks absent ads unavailable
 * (CL-R05, CL-R06). Zoho Recruit has no data feed: a sync reads the careers
 * page, whose hidden input `#jobs` holds the list, then the page of each
 * valid job of it one after another, handing read ads over in batches
 * (ZH-R03); a job whose title says it is not a job ad is not read
 * (CL-R13). A failed read of an ad page (an answer other than 200 after the
 * helper's retries, a page saying the job is no longer available, or a page
 * without the job embedded) skips that ad and makes the sync incomplete
 * (CL-R08); any other failure of a read (repeated network errors or
 * timeouts, a body over the limit, a `Retry-After` beyond the helper's
 * limit) ends the fetch with a connector error
 * (ASSUMPTION(oferty-pracy-amk.17/ASM-2)). A careers page titled "Page
 * does not exist" without the list is a missing list (ZH-R04, CL-R10); an
 * empty array is the empty list (CL-R09). Redirects are not followed. The
 * request limits are those of every company list (CL-R11).
 */
export function createZohoRecruitConnector(
  entry: ZohoRecruitCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Zoho Recruit', transport)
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
      host: entry.host,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const host = readHost(parameters, entry)
      const response = await get(zohoRecruitListUrl(host), signal)
      if (response.status !== 200)
        throw new ConnectorError(`Zoho Recruit HTTP ${response.status}`)
      const page = response.body.toString('utf8')
      const jobs = readZohoRecruitList(page)
      if (jobs === null && isZohoRecruitMissingPage(page))
        throw new ConnectorError(zohoRecruitListNotFound)
      if (jobs === null || jobs === 'unexpected')
        throw new ConnectorError(unexpectedShape)
      const listed = jobs.map((job) =>
        translateZohoRecruitListing(job, entry.companyName, host),
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        listed,
        (ad, signal) => readAd(ad, signal),
        tally,
        onBatch,
        signal,
      )
      return tally.result()
    },
  }

  /** Reads the page of a listed ad and completes the ad with its job. */
  async function readAd(ad: AdContent, signal: AbortSignal) {
    const page = new URL(ad.url as string)
    page.searchParams.set('source', 'CareerSite')
    // ASSUMPTION(oferty-pracy-amk.17/ASM-2): only an answer other than 200,
    // a page saying the job is no longer available and a page without its
    // job are failed reads that skip the ad; the HTTP helper's own errors
    // (no answer after the retries, a body over 20 MB, a `Retry-After`
    // beyond its limit) end the fetch (CL-R11), as the shared split of
    // `readAdsOneByOne` does.
    const read = await get(page, signal)
    if (read.status !== 200)
      throw new AdReadFailedError(`Zoho Recruit ad HTTP ${read.status}`)
    const html = read.body.toString('utf8')
    const job = readZohoRecruitAd(html, ad.jobOfferKey)
    if (job === null)
      throw new AdReadFailedError(
        isZohoRecruitAdGone(html)
          ? 'Zoho Recruit ad no longer available'
          : 'Zoho Recruit ad page without its job',
      )
    return translateZohoRecruitAd(ad, job)
  }
}

/** The careers host fixed at the request, checked to belong to this list. */
function readHost(
  parameters: ScopeParameters,
  entry: ZohoRecruitCompanySource,
): string {
  if (
    parameters.service !== 'zohorecruit' ||
    parameters.company !== entry.company ||
    parameters.host !== entry.host ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Zoho Recruit scope')
  return entry.host
}
