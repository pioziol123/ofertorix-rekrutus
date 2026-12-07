import { isNotJobAdTitle } from '../../../domain/not-job-ad.ts'
import {
  throwIfAborted,
  toConnectorAd,
  type AdContent,
  type BatchReceiver,
  type ConnectorAd,
  type ConnectorResult,
} from '../connector.ts'
import { createHttpRequest, type Clock } from '../http-request.ts'

/** The transport of a company list connector; tests inject recorded answers. */
export type CompanyListTransport = {
  fetch?: typeof fetch
  clock?: Clock
  sleep?: (ms: number) => Promise<unknown>
}

export const companyListTimeoutMs = 30_000
export const companyListMaxBytes = 20 * 1024 * 1024

/**
 * The HTTP request of a company list connector (CL-R11): a temporary
 * failure is retried twice, each request waits at most 30 s and a body
 * over 20 MB fails the sync.
 */
export function createCompanyListRequest(
  label: string,
  transport: CompanyListTransport = {},
) {
  return createHttpRequest({
    label,
    timeoutMs: companyListTimeoutMs,
    retries: 2,
    maxBytes: companyListMaxBytes,
    ...transport,
  })
}

/**
 * Shared decisions of every company list connector (company list
 * connectors, part 4): which translated ads are stored and whether the
 * fetch is complete (CL-R08, CL-R09, CL-R13). Each connector translates its
 * service's entries into stored ad content first, with an empty
 * `jobOfferKey` or a missing `title` where the service gave none.
 */
export type CompanyListTally = {
  /**
   * Takes translated ads and returns those to store: an entry whose title
   * says it is not a job ad is skipped first, then an ad without an
   * identifier or a title is rejected, and an identifier seen before is a
   * duplicate.
   */
  take(ads: readonly AdContent[]): ConnectorAd[]
  /**
   * Whether `take` would store an ad that has no identifier repeated:
   * it is a job ad and has an identifier and a title. Counts nothing.
   */
  admits(ad: AdContent): boolean
  /** Counts one separate read of an ad that failed. */
  readFailed(): void
  /**
   * Counts one entry of a list whose identifier was listed before, when it
   * is not handed to `take` (a repeat of an ad whose read is already done,
   * whatever its outcome).
   */
  repeated(): void
  /** The outcome once the whole list was read. */
  result(): ConnectorResult
}

export type CompanyListDiagnostics = {
  received: number
  stored: number
  rejected: number
  duplicated: number
  skipped: number
  failed: number
}

/** The reason of an incomplete fetch whose filter matched nothing. */
export const emptyFilterReason =
  'The list filter matched no ads; availability unchanged'

export function createCompanyListTally(options: {
  /** Whether the list has a filter the service applies (CL-R09). */
  filtered: boolean
  /** The service's own signal of an entry that is not a job ad. */
  isNotJobAd?: (ad: AdContent) => boolean
}): CompanyListTally {
  const ids = new Set<string>()
  const counts: CompanyListDiagnostics = {
    received: 0,
    stored: 0,
    rejected: 0,
    duplicated: 0,
    skipped: 0,
    failed: 0,
  }
  /**
   * An entry that is not a job ad is skipped before the completeness check,
   * whatever else it lacks: by its title when it has one, or by the
   * service's own signal also without a title (RC-R03). Then one without an
   * identifier or a title is rejected.
   */
  const verdict = (ad: AdContent): 'skipped' | 'rejected' | 'valid' => {
    const id = ad.jobOfferKey.trim()
    const title = typeof ad.title === 'string' ? ad.title.trim() : ''
    if ((title && isNotJobAdTitle(title)) || options.isNotJobAd?.(ad))
      return 'skipped'
    return id && title ? 'valid' : 'rejected'
  }
  return {
    take(ads) {
      const kept: ConnectorAd[] = []
      for (const ad of ads) {
        counts.received++
        const id = ad.jobOfferKey.trim()
        const outcome = verdict(ad)
        if (outcome === 'skipped') counts.skipped++
        else if (outcome === 'rejected') counts.rejected++
        else if (ids.has(id)) counts.duplicated++
        else {
          ids.add(id)
          counts.stored++
          kept.push(toConnectorAd(ad))
        }
      }
      return kept
    },
    admits(ad) {
      return verdict(ad) === 'valid'
    },
    readFailed() {
      counts.failed++
    },
    repeated() {
      counts.received++
      counts.duplicated++
    },
    result() {
      const diagnostics = { ...counts }
      const issues = [
        counts.rejected && `${counts.rejected} without an identifier or title`,
        counts.duplicated && `${counts.duplicated} repeated`,
        counts.failed && `${counts.failed} failed to read`,
      ].filter(Boolean)
      if (issues.length)
        return {
          complete: false,
          reason: `Skipped ads: ${issues.join(', ')}; availability unchanged`,
          diagnostics,
        }
      // ASSUMPTION(oferty-pracy-amk.1/ASM-3): the fetch is incomplete; a run
      // that stored nothing is recorded as failed by the module's status rule,
      // and either way no ad of the list changes its availability.
      if (options.filtered && counts.received === 0)
        return { complete: false, reason: emptyFilterReason, diagnostics }
      return { complete: true, diagnostics }
    },
  }
}

/**
 * A failed separate read of one ad, as the connector defines it: the ad is
 * skipped and counted as failed, and the reading goes on. Any other error of
 * a read, e.g. the HTTP helper's repeated network errors or timeouts, a body
 * over the limit or a `Retry-After` beyond its limit, ends the fetch.
 */
export class AdReadFailedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdReadFailedError'
  }
}

/**
 * Reads ads one at a time, for services that give an ad's content only in
 * a separate read, and hands them over in batches as they are read. A read
 * that throws `AdReadFailedError` skips that ad and counts as failed; the
 * others are stored. Any other error ends the fetch. A read that returns
 * null hands nothing over.
 */
export async function readAdsOneByOne<T>(
  references: readonly T[],
  read: (reference: T, signal: AbortSignal) => Promise<AdContent | null>,
  tally: CompanyListTally,
  onBatch: BatchReceiver,
  signal: AbortSignal,
  batchSize = 20,
): Promise<void> {
  let batch: AdContent[] = []
  const handOver = async () => {
    const ads = tally.take(batch)
    batch = []
    if (ads.length) await onBatch(ads)
  }
  for (const reference of references) {
    throwIfAborted(signal)
    try {
      const ad = await read(reference, signal)
      if (ad) batch.push(ad)
    } catch (error) {
      if (!(error instanceof AdReadFailedError)) throw error
      tally.readFailed()
    }
    if (batch.length >= batchSize) await handOver()
  }
  await handOver()
}

/**
 * Reads the content of each ad of a list one at a time, for services whose
 * list gives an ad's identifier and title but its content only in a separate
 * read (company list connectors, part 4). Only an ad the tally admits is
 * read, once per identifier; any other entry of the list (not a job ad, or
 * without an identifier or a title) is handed to the tally as listed, which
 * skips or rejects it. An entry repeating an identifier listed before is
 * counted as a duplicate and not handed over, also when the read of the
 * first one failed. A read that fails as the connector defines it
 * (`AdReadFailedError`) skips its ad and counts as failed.
 *
 * With `readsTitle`, for services whose separate read gives the title when
 * the list gives none (CO, CN), an entry with an identifier and no title on
 * the list is read too, and the tally decides on the read ad's title; an
 * entry whose list title says it is no job ad is still skipped unread.
 */
export async function readListedAdsOneByOne(
  listed: readonly AdContent[],
  read: (ad: AdContent, signal: AbortSignal) => Promise<AdContent>,
  tally: CompanyListTally,
  onBatch: BatchReceiver,
  signal: AbortSignal,
  options: { batchSize?: number; readsTitle?: boolean } = {},
): Promise<void> {
  const reading = new Set<string>()
  const isRead = (ad: AdContent): boolean => {
    if (!options.readsTitle) return tally.admits(ad)
    const title = typeof ad.title === 'string' ? ad.title.trim() : ''
    return ad.jobOfferKey.trim() !== '' && (!title || tally.admits(ad))
  }
  await readAdsOneByOne(
    listed,
    async (ad, signal) => {
      if (!isRead(ad)) return ad
      const id = ad.jobOfferKey.trim()
      if (reading.has(id)) {
        tally.repeated()
        return null
      }
      reading.add(id)
      return read(ad, signal)
    },
    tally,
    onBatch,
    signal,
    options.batchSize,
  )
}
