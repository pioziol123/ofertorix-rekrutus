import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { closePool, setPool } from '../lib/db.ts'
import {
  manualContext,
  readMatching,
  saveManualRating,
} from '../modules/matching/index.ts'
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
import { defaultWeights } from '../modules/matching/domain/weights.ts'
import { emptyProfile } from '../modules/profile/view.ts'
import { readAdVersionList } from '../modules/sources/index.ts'
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
import { hash } from '../modules/sources/domain/canonical-hash.ts'
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
import {
  toConnectorAd,
  type AdContent,
} from '../modules/sources/infrastructure/adapters/connector.ts'
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
import { saveBatch, type BatchRun } from '../modules/sources/save-batch.ts'
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
import {
  admitRun,
  finishRun,
  startRun,
  type SyncRun,
} from '../modules/sources/sync-run-state.ts'
import { removePricing } from './ai-test-configuration.ts'
import {
  aiLeaseMigration,
  aiWithoutLeaseMigration,
  assignmentMigrations,
  matchingMigrations,
  migrate,
  pricing,
} from './matching-ai.fixtures.ts'
import { sourcesMigrations } from './sync-run.fixtures.ts'

// The price lists AI keeps in code, replaced for the test.
// ASSUMPTION(oferty-pracy-0mq.12/ASM-1): a test reaches a module's internals.
vi.mock(
  '../modules/ai/model-catalog.ts',
  () => import('./ai-test-configuration.ts'),
)

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

/**
 * An ad stored before the change fingerprint (RV) and assessed by the owner
 * keeps its version and its assessment current when only the service's
 * original record changes (RV-R03).
 */
integration('an ad stored before the change fingerprint (RV-AC03)', () => {
  const schema = `ad_original_record_${randomUUID().replaceAll('-', '')}`
  const source = 'test-source'
  let admin: Pool
  let pool: Pool

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_URL })
    await admin.query(`CREATE SCHEMA ${schema}`)
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      options: `-c search_path=${schema}`,
    })
    for (const name of [
      ...new Set([
        ...matchingMigrations,
        aiLeaseMigration,
        aiWithoutLeaseMigration,
        ...assignmentMigrations,
        ...sourcesMigrations,
      ]),
    ].sort())
      await migrate(pool, [name])
    setPool(pool)
  }, 30_000)

  beforeEach(async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    removePricing(pricing.model)
    await pool.query(
      'TRUNCATE matching_rating_heads,matching_rating_revisions,matching_weight_head,matching_weight_versions,matching_requests,profile_head,profile_versions,source_run_seen,source_ad_revisions,source_ads,source_sync_runs,source_scopes CASCADE',
    )
    const weights = randomUUID()
    await pool.query(
      'INSERT INTO matching_weight_versions(id,weights) VALUES($1,$2)',
      [weights, defaultWeights],
    )
    await pool.query(
      'INSERT INTO matching_weight_head(singleton,version_id) VALUES(true,$1)',
      [weights],
    )
    const profile = randomUUID()
    await pool.query(
      'INSERT INTO profile_versions(id,number,data,command_id,draft_revision) VALUES($1,1,$2,$3,1)',
      [profile, emptyProfile(), randomUUID()],
    )
    await pool.query(
      'INSERT INTO profile_head(singleton,active_version_id) VALUES(true,$1)',
      [profile],
    )
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    await closePool()
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
      await admin.end()
    }
  })

  async function runningRun(): Promise<BatchRun> {
    const { id } = await admitRun({
      source,
      parameters: { source, keyword: 'php' },
      trigger: 'manual',
      scheduleDay: '2026-12-03',
      sendJob: async () => randomUUID(),
    })
    const run = (await startRun(id)) as SyncRun
    return { id, scopeId: run.scopeId, source }
  }

  /** One sync of the ad with the given content. */
  async function sync(content: AdContent) {
    const run = await runningRun()
    const summary = await saveBatch(run, [toConnectorAd(content)])
    await finishRun(run.id, { status: 'complete', error: null })
    return summary
  }

  /** The owner's rating of the ad's current version. */
  async function rate(adId: string) {
    const context = (await manualContext(adId))!
    const assessment = structuredClone(context.assessment)
    assessment.criteria[0] = {
      ...assessment.criteria[0]!,
      state: 'match',
      score: 80,
      reason: 'Znajomość PHP.',
      profileEvidence: null,
      offerEvidence: null,
    }
    return saveManualRating(adId, {
      commandId: randomUUID(),
      expectedRevisionId: context.headId,
      profileVersionId: context.profileVersionId,
      adRevisionId: context.adRevisionId,
      assessment,
      reason: 'Ocena właściciela.',
    })
  }

  const content = (extra: Partial<AdContent> = {}): AdContent => ({
    jobOfferKey: 'nfj-1',
    title: 'Senior PHP Developer',
    description: 'PHP backend',
    url: 'https://example.test/nfj-1',
    sourceRecord: { id: 'nfj-1', daysSincePublication: 1 },
    ...extra,
  })

  it('keeps the version and a current assessment, then versions a changed description', async () => {
    // Stored as before the task: the hash covers the original record.
    const stored = content()
    await sync(stored)
    await pool.query(`UPDATE source_ad_revisions SET content_hash=$1`, [
      hash(stored),
    ])
    const adId = (await pool.query<{ id: string }>('SELECT id FROM source_ads'))
      .rows[0]!.id
    const rating = await rate(adId)
    const before = await readAdVersionList(adId)
    expect(before).toHaveLength(1)
    expect((await readMatching(adId)).current).toMatchObject({
      id: rating.id,
      stale: false,
    })

    expect(
      await sync(
        content({ sourceRecord: { id: 'nfj-1', daysSincePublication: 2 } }),
      ),
    ).toMatchObject({ newObservations: 1, newRevisions: 0 })
    expect(await readAdVersionList(adId)).toEqual(before)
    expect((await readMatching(adId)).current).toMatchObject({
      id: rating.id,
      stale: false,
    })

    expect(
      await sync(
        content({
          description: 'PHP backend and Symfony',
          sourceRecord: { id: 'nfj-1', daysSincePublication: 3 },
        }),
      ),
    ).toMatchObject({ newRevisions: 1 })
    expect(await readAdVersionList(adId)).toHaveLength(2)
    expect((await readMatching(adId)).current).toMatchObject({
      id: rating.id,
      stale: true,
    })
  })
})
