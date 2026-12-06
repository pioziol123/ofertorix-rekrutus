import { transaction } from '../../lib/db.ts'
import { changeFingerprint } from './domain/change-fingerprint.ts'
import type { ConnectorAd } from './infrastructure/adapters/connector.ts'
import {
  addCurrentRevision,
  insertObservation,
  markKnownAdObserved,
  readRevisionPayload,
  replaceRevisionContentHash,
  upsertObservedAd,
} from './infrastructure/persistence/source-ads.ts'
import { addBatchToRunCounters } from './infrastructure/persistence/sync-runs.ts'

/** The run a batch belongs to. */
export type BatchRun = { id: string; scopeId: string; source: string }

export type BatchSummary = {
  /** Ads seen for the first time in this run. */
  newObservations: number
  /** Ads the run had already seen, in this batch or an earlier one. */
  repeatedObservations: number
  newRevisions: number
}

/** Saving a batch failed and nothing of it was kept; `cause` holds why. */
export class BatchSaveError extends Error {
  override name = 'BatchSaveError'
  constructor(cause: unknown) {
    super('Saving the batch of source ads failed', { cause })
  }
}

/**
 * Saves one batch of a run's ads: each ad is upserted as observed and
 * available with the source's expiry, the run's observation is recorded and
 * changed content becomes a new current revision. Content that differs only
 * in the service's original record has not changed (RV-R01, RV-R02). Ads
 * outside the batch keep their availability (F2-12). Repeated ads do not
 * stop the save (F2-03).
 *
 * The whole batch, with the run's counters, is one transaction: on its own a
 * transaction per batch, inside a running transaction a part of it. Any
 * failure rolls the batch back and is thrown as `BatchSaveError`.
 */
export async function saveBatch(
  run: BatchRun,
  ads: ConnectorAd[],
): Promise<BatchSummary> {
  try {
    return await transaction(async () => {
      const summary: BatchSummary = {
        newObservations: 0,
        repeatedObservations: 0,
        newRevisions: 0,
      }
      for (const ad of ads) {
        const stored = await upsertObservedAd({
          source: run.source,
          externalId: ad.externalId,
          url: ad.url,
          validTo: ad.validTo,
          scopeId: run.scopeId,
        })
        if (await insertObservation(run.id, stored.id))
          summary.newObservations++
        else summary.repeatedObservations++
        const fingerprint = changeFingerprint(ad.content)
        if (fingerprint === stored.currentContentHash) continue
        // A revision stored before the change fingerprint has a hash that
        // covers the original record; with otherwise equal content it is
        // brought to the fingerprint instead of getting a successor (RV-R03).
        if (
          stored.currentRevisionId !== null &&
          changeFingerprint(
            await readRevisionPayload(stored.currentRevisionId),
          ) === fingerprint
        ) {
          await replaceRevisionContentHash(
            stored.currentRevisionId,
            fingerprint,
          )
          continue
        }
        await addCurrentRevision(stored.id, fingerprint, ad.content)
        summary.newRevisions++
      }
      await addBatchToRunCounters(run.id, {
        uniqueAds: summary.newObservations,
        revisions: summary.newRevisions,
      })
      return summary
    })
  } catch (error) {
    throw new BatchSaveError(error)
  }
}

/** An ad handed over as seen without content is not known to the store. */
export class UnknownSeenAdError extends Error {
  override name = 'UnknownSeenAdError'
  constructor(public readonly externalId: string) {
    super('An ad seen without content is not stored for the source')
  }
}

/**
 * Saves one batch of a run's ads seen without content (remocate's change
 * rule, RM-R05): each known ad gets the run's observation and becomes
 * available as any seen ad, and keeps its current content, link and expiry;
 * no version is created. An ad the store does not know cannot be handed
 * over this way: the whole batch is rolled back and `BatchSaveError` thrown,
 * its cause `UnknownSeenAdError`. One transaction with the run's counters,
 * as `saveBatch`.
 */
export async function saveSeenAds(
  run: BatchRun,
  externalIds: readonly string[],
): Promise<BatchSummary> {
  try {
    return await transaction(async () => {
      const summary: BatchSummary = {
        newObservations: 0,
        repeatedObservations: 0,
        newRevisions: 0,
      }
      for (const externalId of externalIds) {
        const id = await markKnownAdObserved({
          source: run.source,
          externalId,
          scopeId: run.scopeId,
        })
        if (id === null) throw new UnknownSeenAdError(externalId)
        if (await insertObservation(run.id, id)) summary.newObservations++
        else summary.repeatedObservations++
      }
      await addBatchToRunCounters(run.id, {
        uniqueAds: summary.newObservations,
        revisions: 0,
      })
      return summary
    })
  } catch (error) {
    throw new BatchSaveError(error)
  }
}
