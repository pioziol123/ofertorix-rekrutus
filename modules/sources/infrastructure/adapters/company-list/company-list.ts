import { isNotJobAdTitle } from '../../../domain/not-job-ad.ts'
import {
  ConnectorAbortedError,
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
  /** Counts one separate read of an ad that failed. */
  readFailed(): void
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
  return {
    take(ads) {
      const kept: ConnectorAd[] = []
      for (const ad of ads) {
        counts.received++
        const id = ad.jobOfferKey.trim()
        const title = typeof ad.title === 'string' ? ad.title.trim() : ''
        // An entry that is not a job ad is skipped before the completeness
        // check, whatever else it lacks.
        if (title && (isNotJobAdTitle(title) || options.isNotJobAd?.(ad)))
          counts.skipped++
        else if (!id || !title) counts.rejected++
        else if (ids.has(id)) counts.duplicated++
        else {
          ids.add(id)
          counts.stored++
          kept.push(toConnectorAd(ad))
        }
      }
      return kept
    },
    readFailed() {
      counts.failed++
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
 * Reads ads one at a time, for services that give an ad's content only in
 * a separate read, and hands them over in batches as they are read. A read
 * that throws, other than an abort, skips that ad and counts as failed; the
 * others are stored.
 */
export async function readAdsOneByOne<T>(
  references: readonly T[],
  read: (reference: T, signal: AbortSignal) => Promise<AdContent>,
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
      batch.push(await read(reference, signal))
    } catch (error) {
      if (error instanceof ConnectorAbortedError) throw error
      tally.readFailed()
    }
    if (batch.length >= batchSize) await handOver()
  }
  await handOver()
}
