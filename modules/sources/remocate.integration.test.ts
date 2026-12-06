import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { Pool } from 'pg'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { closePool, setPool } from '../../lib/db.ts'
import { stopQueues } from '../../lib/queues/index.ts'
import {
  adUrl,
  builtAdPage,
  builtSitemap,
  categoryPage,
  categoryUrl,
  recordedAds,
  recordedCategoryPage,
  recordedEmptyList,
  recordedNotFound,
  recordedSitemap,
  remocateService,
  sitemapMarks,
  slugsOf,
  type RemocateAnswers,
} from '../../tests/fixtures/remocate/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  readCurrentAds,
  readSourceHealth,
  readSyncDetails,
  readSyncHistory,
  requestPanelSyncs,
  requestScheduledSyncs,
  requestSync,
  SourceDisabledError,
} from './index.ts'
import { sourceConnectors } from './infrastructure/adapters/source-connectors.ts'
import {
  BatchSaveError,
  saveSeenAds,
  UnknownSeenAdError,
} from './save-batch.ts'
import { admitRun } from './sync-run-state.ts'

/** remocate's enabled flag, which CL-AC12 and CL-AC05 turn off. */
const flag = vi.hoisted(() => ({
  id: 'remocate',
  name: 'remocate',
  enabled: true,
}))
vi.mock('./domain/remocate-source.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./domain/remocate-source.ts')>()),
  remocateSource: flag,
}))

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

const ads = recordedAds()
const marks = sitemapMarks()
const dev15 = recordedCategoryPage('development-15')
const dev50 = recordedCategoryPage('development-50')
const qa5 = recordedCategoryPage('qa-5')
const manager21 = recordedCategoryPage('manager-21')
const devSlugs = [...slugsOf(dev15), ...slugsOf(dev50)]
const qaSlugs = slugsOf(qa5)
const managerSlugs = slugsOf(manager21)
const talentPool = 'talent-pool-benchling-expert-quantori'
const source = 'remocate'

/**
 * The recorded answers: development in two pages, QA and manager in one
 * page each. ASSUMPTION(oferty-pracy-amk.23/ASM-1): development is answered
 * its recorded page 15 and its recorded last page, trimmed; QA and manager
 * their recorded last pages, trimmed.
 */
const recorded = (changes: Partial<RemocateAnswers> = {}): RemocateAnswers => ({
  sitemap: recordedSitemap(),
  categories: { development: [dev15, dev50], qa: [qa5], manager: [manager21] },
  ads,
  ...changes,
})

/**
 * The given recorded QA ads, in QA's recorded page trimmed to them or
 * listing them as given; development answers its trimmed last page alone,
 * without the talent pool, which is never stored and so read in every sync,
 * and manager its trimmed last page.
 */
const onlyQa = (
  slugs: readonly string[],
  changes: Partial<RemocateAnswers> = {},
): RemocateAnswers =>
  recorded({
    categories: {
      development: [dev50],
      qa: [categoryPage(slugs, 'qa-5')],
      manager: [manager21],
    },
    ...changes,
  })

integration('the remocate source on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `rm_${suffix}`
  const queueSchema = `rm_q_${suffix}`
  const previousQueueSchema = process.env.PG_BOSS_SCHEMA
  let admin: Pool
  let pool: Pool
  let answers: RemocateAnswers = recorded()
  let requests: string[] = []

  beforeAll(async () => {
    admin = new Pool({ connectionString: process.env.DATABASE_URL })
    await admin.query(`CREATE SCHEMA ${schema}`)
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      options: `-c search_path=${schema}`,
      max: 6,
    })
    for (const migration of sourcesMigrations) {
      const sql: string[] = []
      createRequire(import.meta.url)(`../../migrations/${migration}.cjs`).up({
        sql: (statement: string) => sql.push(statement),
      })
      await pool.query(sql.join('\n'))
    }
    setPool(pool)
    await prepareSyncRunQueue(queueSchema)
    process.env.PG_BOSS_SCHEMA = queueSchema
  }, 30_000)

  beforeEach(async () => {
    flag.enabled = true
    answers = recorded()
    requests = []
    // The connector's HTTP helper reads the global fetch at each request.
    vi.stubGlobal(
      'fetch',
      async (input: URL | RequestInfo, init?: RequestInit) => {
        const service = remocateService(answers)
        const response = await service.fetch(input, init)
        requests.push(...service.requests)
        return response
      },
    )
    await pool.query(
      'TRUNCATE source_run_seen, source_ad_revisions, source_ads, source_sync_runs, source_scopes CASCADE',
    )
    await admin.query(`DELETE FROM ${queueSchema}.job`)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await stopQueues()
    if (previousQueueSchema === undefined) delete process.env.PG_BOSS_SCHEMA
    else process.env.PG_BOSS_SCHEMA = previousQueueSchema
    await closePool()
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
      await admin.query(`DROP SCHEMA IF EXISTS ${queueSchema} CASCADE`)
      await admin.end()
    }
  })

  /** Requests a sync and carries its run out as the worker does. */
  async function sync(scopeRequest?: unknown) {
    const run = await requestSync({ source, scopeRequest })
    await deliver(run.id, sourceConnectors)
    return (await readSyncDetails(run.id))!
  }

  async function allSyncs(now?: Date) {
    const items = []
    for (let page = 1; ; page++) {
      const read = await readSyncHistory(
        { period: 'all', size: '100', page: String(page) },
        now,
      )
      items.push(...read.items)
      if (page >= read.pages) return items
    }
  }

  const remocateAds = async () =>
    (await readCurrentAds()).filter((ad) => ad.source === 'remocate')

  async function availability() {
    const rows = await pool.query<{
      external_id: string
      availability: string
    }>(
      'SELECT external_id, availability FROM source_ads WHERE source=$1 ORDER BY external_id',
      [source],
    )
    return Object.fromEntries(
      rows.rows.map((row) => [row.external_id, row.availability]),
    )
  }

  async function versions(slug: string) {
    const rows = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM source_ad_revisions r JOIN source_ads a ON a.id=r.source_ad_id
       WHERE a.source=$1 AND a.external_id=$2`,
      [source, slug],
    )
    return rows.rows[0]!.n
  }

  const seenBy = async (runId: string) =>
    (
      await pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
        [runId],
      )
    ).rows[0]!.n

  const adRequests = () => requests.filter((r) => r.includes('/jobs/'))

  const allAvailable = (slugs: readonly string[]) =>
    Object.fromEntries([...slugs].sort().map((s) => [s, 'available']))

  it('RM-AC03: sends one request per page of each category naming one category, stores an ad of development and manager once, and ends complete', async () => {
    const shared = devSlugs[1]!
    answers = recorded({
      categories: {
        development: [dev15, dev50],
        qa: [qa5],
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): no ad was listed in two
        // categories; manager's page lists a recorded development ad too.
        manager: [categoryPage([...managerSlugs, shared], 'manager-21')],
      },
    })
    const run = await sync()
    expect(requests.filter((r) => r.includes('category='))).toEqual([
      categoryUrl('development', 1),
      categoryUrl('development', 2),
      categoryUrl('qa', 1),
      categoryUrl('manager', 1),
    ])
    expect(run.status).toBe('complete')
    const stored = await availability()
    const all = [...devSlugs, ...qaSlugs, ...managerSlugs].filter(
      (slug) => slug !== talentPool,
    )
    expect(stored).toEqual(allAvailable(all))
    expect(await versions(shared)).toBe(1)
    expect(adRequests().filter((r) => r === adUrl(shared))).toHaveLength(1)
  })

  it('RM-AC02: an ad stored from a recorded page reads through the read of current ads with the fields of RM-R02', async () => {
    answers = onlyQa(['qa-engineer-5'])
    await sync()
    const ad = (await remocateAds()).find((a) => a.title === 'QA Engineer')!
    expect(ad).toMatchObject({
      url: adUrl('qa-engineer-5'),
      company: 'Exness',
      locations: ['Cyprus'],
      mode: 'remote',
      hours: 'FULL_TIME',
      salaries: [],
      seniority: null,
      source: 'remocate',
    })
    expect(ad.published).not.toBeNull()
    expect(ad.validTo).not.toBeNull()
    // A recorded ad giving neither a work mode nor a place.
    const roboMarkets = (await remocateAds()).find(
      (a) => a.title === 'Frontend Developer (React, React Native)',
    )!
    expect(roboMarkets).toMatchObject({
      company: 'RoboMarkets',
      mode: null,
      locations: [],
    })
  })

  it('RM-AC04: reads the pages of a changed and a new ad only, keeps an unchanged ad with no new version, stores a new version of the changed one and marks an ad gone unavailable', async () => {
    const [a, b, c, d] = qaSlugs as [string, string, string, string]
    answers = onlyQa([a, b, d])
    expect((await sync()).status).toBe('complete')
    const before = await pool.query<{ url: string; valid_to: Date }>(
      'SELECT url, valid_to FROM source_ads WHERE source=$1 AND external_id=$2',
      [source, a],
    )
    requests = []
    // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the recorded sitemap with B
    // modified later, and B's recorded page with its title changed.
    answers = onlyQa([a, b, c], {
      sitemap: builtSitemap({ [b]: '2026-12-06T08:00:00.000Z' }),
      ads: { ...ads, [b]: builtAdPage(ads[b]!, { title: 'QA Engineer II' }) },
    })
    const run = await sync()
    expect(run.status).toBe('complete')
    expect(adRequests()).toEqual([b, c].map(adUrl))
    expect(await versions(a)).toBe(1)
    expect(await versions(b)).toBe(2)
    expect(await versions(c)).toBe(1)
    expect(await availability()).toMatchObject({
      [a]: 'available',
      [b]: 'available',
      [c]: 'available',
      [d]: 'unavailable',
    })
    // A keeps its content, link and expiry and is seen by the sync.
    const after = await pool.query(
      'SELECT url, valid_to FROM source_ads WHERE source=$1 AND external_id=$2',
      [source, a],
    )
    expect(after.rows[0]).toEqual(before.rows[0])
    const read = await remocateAds()
    expect(read.find((ad) => ad.url === adUrl(b))!.title).toBe('QA Engineer II')
    expect(run.diagnostics).toMatchObject({
      unchanged: 1 + slugsOf(dev50).length + managerSlugs.length,
      changed: 1,
      new: 1,
    })
    expect(run.markedUnavailable).toBe(1)
  })

  it.todo(
    'an ad whose date alone changed is read once, and the next sync keeps it with no page read (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))',
  )

  it('a date changed with the content unchanged gives no new version, and the ad is read again by the next sync, the interim behaviour (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))', async () => {
    const [a] = qaSlugs as [string]
    answers = onlyQa([a])
    await sync()
    // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the recorded sitemap with A
    // modified later; A's page as recorded.
    answers = onlyQa([a], {
      sitemap: builtSitemap({ [a]: '2026-12-06T08:00:00.000Z' }),
    })
    for (let i = 0; i < 2; i++) {
      requests = []
      expect((await sync()).status).toBe('complete')
      expect(adRequests()).toEqual([adUrl(a)])
      expect(await versions(a)).toBe(1)
    }
    const kept = await pool.query<{ lastmod: string }>(
      `SELECT r.payload->'sourceRecord'->>'lastmod' AS lastmod FROM source_ads s
       JOIN source_ad_revisions r ON r.id=s.current_revision_id WHERE s.source=$1 AND s.external_id=$2`,
      [source, a],
    )
    expect(kept.rows[0]!.lastmod).toBe(marks[a])
  })

  it.todo(
    'an ad first read while absent from the sitemap, then listed with a date, is read once, and the next sync keeps it with no page read (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))',
  )

  it('an ad first read while absent from the sitemap, then listed with a date, is read in each later sync and keeps one version without a date, the interim behaviour (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))', async () => {
    const [a] = qaSlugs as [string]
    // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the recorded sitemap without A's
    // entry, then as recorded.
    answers = onlyQa([a], { sitemap: builtSitemap({ [a]: null }) })
    await sync()
    answers = onlyQa([a])
    for (let i = 0; i < 2; i++) {
      requests = []
      const run = await sync()
      expect(run.status).toBe('complete')
      expect(adRequests()).toEqual([adUrl(a)])
      expect(run.diagnostics).toMatchObject({ new: 1 })
      expect(await versions(a)).toBe(1)
    }
    const kept = await pool.query<{ lastmod: string | null }>(
      `SELECT r.payload->'sourceRecord'->>'lastmod' AS lastmod FROM source_ads s
       JOIN source_ad_revisions r ON r.id=s.current_revision_id WHERE s.source=$1 AND s.external_id=$2`,
      [source, a],
    )
    expect(kept.rows[0]!.lastmod).toBeNull()
  })

  it('RM-AC05: a failed read of a new ad page ends the sync incomplete, stores the others, does not store that ad and marks nothing unavailable', async () => {
    const [a, b, c] = qaSlugs as [string, string, string]
    answers = onlyQa([a, b])
    await sync()
    // C's page answers remocate's 404 of an ad it does not have.
    const { [c]: _omitted, ...withoutC } = ads
    answers = onlyQa([a, c], { ads: withoutC })
    const run = await sync()
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ failed: 1 })
    const stored = await availability()
    expect(stored[c]).toBeUndefined()
    expect(stored[b]).toBe('available')
  })

  it('RM-AC05: an empty QA category ends the sync incomplete, stores the other ads and marks nothing unavailable', async () => {
    await sync()
    const before = await availability()
    answers = recorded({
      categories: {
        development: [dev15, dev50],
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): remocate's recorded page
        // listing no ad.
        qa: [recordedEmptyList()],
        manager: [manager21],
      },
    })
    const run = await sync()
    expect(run.status).toBe('partial')
    expect(run.error).toBe(
      'The category qa matched no ads; availability unchanged',
    )
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual(before)
    expect(await seenBy(run.id)).toBe(devSlugs.length - 1 + managerSlugs.length)
  })

  it('RM-AC05: one ad repeated on two pages of development ends the sync incomplete, stores it once and marks nothing unavailable', async () => {
    await sync()
    const before = await availability()
    const repeated = devSlugs[2]!
    answers = recorded({
      categories: {
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): page 2 lists a recorded
        // ad of page 1 again; QA no longer lists its first ad.
        development: [
          dev15,
          categoryPage([...slugsOf(dev50), repeated], 'development-50'),
        ],
        qa: [categoryPage(qaSlugs.slice(1), 'qa-5')],
        manager: [manager21],
      },
    })
    const run = await sync()
    expect(run.status).toBe('partial')
    expect(run.diagnostics).toMatchObject({ duplicated: 1 })
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual(before)
    expect(await versions(repeated)).toBe(1)
  })

  it('RM-AC05: a failed read of the sitemap fails the sync and the stored ads stay available', async () => {
    await sync()
    const before = await availability()
    answers = recorded({ sitemap: recordedNotFound })
    const run = await sync()
    expect(run.status).toBe('failed')
    expect(run.error).toBe('remocate sitemap HTTP 404')
    expect(await availability()).toEqual(before)
  })

  it('CL-AC03: the history, the source health and the panel include remocate with its display name', async () => {
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: source,
        name: 'remocate',
        enabled: true,
        marksUnavailable: true,
      }),
    )
    const health = await readSourceHealth()
    expect(health.warnings).toContainEqual(
      expect.objectContaining({ source, name: 'remocate' }),
    )
    const result = await requestPanelSyncs([source])
    expect(result.counts).toMatchObject({ requested: 1, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source)).toEqual([source])
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    const panel = await sync({ technology: 'PHP', seniority: 'senior' })
    const first = requests.splice(0)
    // Every ad again new to the store, so both syncs read the same pages.
    await pool.query(
      'TRUNCATE source_run_seen, source_ad_revisions, source_ads CASCADE',
    )
    const plain = await sync()
    expect(requests).toEqual(first)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(panel.diagnostics).toMatchObject({ stored: 34 })
    expect(await remocateAds()).toHaveLength(34)
  })

  it('CL-AC05: on a schedule day the schedule requests remocate once, and not when it is disabled', async () => {
    const now = new Date('2026-12-06T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = (await allSyncs(now)).filter((s) => s.source === source)
    expect(syncs).toHaveLength(1)
    expect(syncs[0]!.trigger).toBe('scheduled')
    await pool.query('TRUNCATE source_sync_runs, source_scopes CASCADE')
    flag.enabled = false
    await requestScheduledSyncs({ now })
    expect((await allSyncs(now)).filter((s) => s.source === source)).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    const [a, b] = qaSlugs as [string, string]
    answers = onlyQa([a, b])
    await sync()
    answers = onlyQa([a])
    const run = await sync()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability()).toMatchObject({
      [a]: 'available',
      [b]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read give an incomplete sync that stores the others once and marks nothing', async () => {
    const [a, b, c, d] = qaSlugs as [string, string, string, string]
    answers = onlyQa([a, b, c, d])
    await sync()
    const { [c]: _omitted, ...withoutC } = ads
    answers = onlyQa(
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): a recorded ad listed twice.
      [a, b, c, d, a],
      {
        sitemap: builtSitemap({
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the four ads modified
          // later, so their pages are read again.
          [a]: '2026-12-06T08:00:00.000Z',
          [b]: '2026-12-06T08:00:00.000Z',
          [c]: '2026-12-06T08:00:00.000Z',
          [d]: '2026-12-06T08:00:00.000Z',
        }),
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): B's page built without its
        // title; C's page answers remocate's 404.
        ads: { ...withoutC, [b]: builtAdPage(ads[b]!, { title: undefined }) },
      },
    )
    const run = await sync()
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ duplicated: 1, failed: 2 })
    expect(await availability()).toMatchObject(allAvailable([a, b, c, d]))
    expect(await versions(a)).toBe(1)
  })

  it('CL-AC09: every category empty gives an incomplete sync after which every stored ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    const [a, b] = qaSlugs as [string, string]
    answers = onlyQa([a, b])
    await sync()
    const before = await availability()
    // ASSUMPTION(oferty-pracy-amk.23/ASM-1): remocate's recorded page
    // listing no ad, for each category.
    const empty = recordedEmptyList()
    answers = recorded({
      categories: { development: [empty], qa: [empty], manager: [empty] },
    })
    const run = await sync()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was seen, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/category development matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual(before)
  })

  it("CL-AC10: development's first page answered with remocate's 404 fails with a message that the list was not found and keeps the ads available", async () => {
    await sync()
    const before = await availability()
    answers = recorded({
      categories: {
        development: [recordedNotFound],
        qa: [qa5],
        manager: [manager21],
      },
    })
    const run = await sync()
    expect(run.status).toBe('failed')
    expect(run.error).toBe('Ad list not found on remocate')
    expect(await availability()).toEqual(before)
  })

  it('CL-AC11: a server error to every request fails the sync after three requests and keeps the ads available', async () => {
    await sync()
    const before = await availability()
    let count = 0
    answers = recorded({
      sitemap: () => {
        count++
        return new Response('', {
          status: 503,
          headers: { 'retry-after': '0' },
        })
      },
    })
    const run = await sync()
    expect(count).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability()).toEqual(before)
  }, 15_000)

  it('CL-AC12: disabled, remocate cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    answers = onlyQa([qaSlugs[0]!])
    const earlier = await sync()
    flag.enabled = false
    await expect(requestSync({ source })).rejects.toThrow(SourceDisabledError)
    expect((await requestPanelSyncs([source])).outcomes).toEqual([
      { source, outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: source, name: 'remocate', enabled: false }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source }),
    )
    const stored = await remocateAds()
    expect(stored.length).toBeGreaterThan(0)
    expect(stored.every((ad) => ad.source === 'remocate')).toBe(true)
  })

  it('CL-AC13: an ad page holding a title that is not a job ad is skipped, and exactly the real titles are stored, complete', async () => {
    const titles = {
      skipped: [
        'General Application',
        'Talent Pool: Fullstack Engineer (m/f/d)',
        'Join our Talent Community to learn about future job opportunities!',
        'Account Executive - EMEA - Future opportunities',
        'Please send us your CV - Spontaneous Application',
      ],
      kept: [
        'General Counsel',
        'Application Security Engineer',
        'Talent Acquisition Partner',
        'Experienced Software Engineer',
        'Top talent wanted',
      ],
    }
    const all = [...titles.skipped, ...titles.kept]
    const slugs = devSlugs.slice(0, all.length)
    answers = recorded({
      categories: {
        // Development's recorded page 15 trimmed to its first ten ads.
        development: [categoryPage(slugs, 'development-15')],
        qa: [qa5],
        manager: [manager21],
      },
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): recorded ad pages with the
      // titles of CL-AC13.
      ads: {
        ...ads,
        ...Object.fromEntries(
          slugs.map((slug, i) => [
            slug,
            builtAdPage(ads[slug]!, { title: all[i] }),
          ]),
        ),
      },
    })
    const run = await sync()
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = $1 AND s.external_id = ANY($2) ORDER BY title`,
      [source, slugs],
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
  })

  it('an ad the store does not know cannot be handed over as seen without content', async () => {
    const run = await admitRun({
      source,
      parameters: sourceConnectors.get(source).scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-12-06',
      sendJob: async () => {},
    })
    const { scope_id: scopeId } = (
      await pool.query<{ scope_id: string }>(
        'SELECT scope_id FROM source_sync_runs WHERE id=$1',
        [run.id],
      )
    ).rows[0]!
    const error = await saveSeenAds({ id: run.id, scopeId, source }, [
      'no-such-ad',
    ]).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(BatchSaveError)
    expect((error as BatchSaveError).cause).toBeInstanceOf(UnknownSeenAdError)
    expect(await seenBy(run.id)).toBe(0)
  })
})
