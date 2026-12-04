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
  builtRow,
  recordedNotFound,
  recordedResponse,
  recordedRows,
  workableService,
  type Row,
} from '../../tests/fixtures/workable/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type WorkableCompanySource,
} from './domain/company-sources.ts'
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
import { admitRun } from './sync-run-state.ts'
import { createCompanyListTally } from './infrastructure/adapters/company-list/company-list.ts'
import type { SourceConnector } from './infrastructure/adapters/connector.ts'
import { createConnectorRegistry } from './infrastructure/adapters/connector-registry.ts'
import {
  groupWorkableRows,
  translateWorkableJob,
} from './infrastructure/adapters/workable/translate.ts'

/**
 * The list of company sources with two Workable entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): WorkableCompanySource[] => [
  {
    service: 'workable',
    company: 'acme',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'workable',
    company: 'retired',
    companyName: 'Retired Co',
    enabled: false,
  },
])
vi.mock('./domain/company-source-list.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./domain/company-source-list.ts')>()
  return { companySources: [...original.companySources, ...added] }
})

/**
 * The pause between Workable requests (WK-R04) is proved by the connector's
 * unit tests on a fake clock; here every request starts at once.
 */
vi.mock('./infrastructure/adapters/workable/pacing.ts', async () => ({
  createWorkablePacing: () => ({ wait: async () => {} }),
}))

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

/** Workable as the tests' recorded answers give it; nothing leaves the test. */
const workable = vi.hoisted(() => ({
  boards: {} as Record<string, Row[] | (() => Response)>,
}))

/** Every Workable list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'workable' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (board: string) =>
  `https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`

integration('company lists on Workable on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `wk_lists_${suffix}`
  const queueSchema = `wk_lists_q_${suffix}`
  const previousQueueSchema = process.env.PG_BOSS_SCHEMA
  let admin: Pool
  let pool: Pool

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
    workable.boards = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      workableService(workable.boards).fetch(input),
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

  /** Requests a sync of the list and carries its run out as the worker does. */
  async function syncList(source: string, scopeRequest?: unknown) {
    const run = await requestSync({ source, scopeRequest })
    await deliver(run.id, sourceConnectors)
    const details = await readSyncDetails(run.id)
    return details!
  }

  /**
   * Every sync of the history read, page by page: the catalogue holds more
   * sources than one page of the history shows.
   */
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

  /** The ads of a source, by its display name, through the read of ads. */
  const adsOf = async (name: string) =>
    (await readCurrentAds()).filter((ad) => ad.source === name)

  /** Availability of each stored ad of a source, by its id at the source. */
  async function availability(source: string) {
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

  const [a, b] = recordedRows('feeldco') as [Row, Row]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('workable-acme')
    workable.boards.acme = [a, b]
    const run = await syncList('workable-acme')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Workable')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.title, b.title].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'workable-acme',
        name: 'Acme · Workable',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Workable list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toHaveLength(7)
    const history = await readSyncHistory({ period: 'all' })
    for (const [id, name] of lists)
      expect(history.sources).toContainEqual(
        expect.objectContaining({
          id,
          name,
          enabled: true,
          marksUnavailable: true,
        }),
      )
    const health = await readSourceHealth()
    for (const [id, name] of lists)
      expect(health.warnings).toContainEqual(
        expect.objectContaining({ source: id, name }),
      )
    const ids = lists.map(([id]) => id)
    const result = await requestPanelSyncs(ids)
    expect(result.counts).toMatchObject({ requested: 7, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    workable.boards.feeldco = recordedResponse('feeldco')
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return workableService(workable.boards).fetch(input)
    })
    const panel = await syncList('workable-feeldco', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('workable-feeldco')
    expect(requests).toEqual([listUrl('feeldco'), listUrl('feeldco')])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('workable-feeldco')).sort()).toEqual(
      recordedRows('feeldco')
        .map((row) => row.shortcode)
        .sort(),
    )
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Workable list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('workable-acme')
    expect(sources).not.toContain('workable-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    workable.boards.acme = [a, b]
    await syncList('workable-acme')
    workable.boards.acme = [a]
    const run = await syncList('workable-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('workable-acme')).toEqual({
      [a.shortcode]: 'available',
      [b.shortcode]: 'unavailable',
    })
  })

  it('WK-AC03: one job in three rows for three locations is one ad with the three locations, and the sync is complete', async () => {
    const rows = recordedRows('brandbastion').slice(0, 3)
    expect(new Set(rows.map((row) => row.shortcode))).toEqual(
      new Set(['291542AE28']),
    )
    workable.boards.brandbastion = rows
    const run = await syncList('workable-brandbastion')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ stored: 1, duplicated: 0 })
    const ads = await adsOf('BrandBastion · Workable')
    expect(ads).toHaveLength(1)
    expect(ads[0]).toMatchObject({
      url: 'https://apply.workable.com/j/291542AE28',
      company: 'BrandBastion',
      locations: ['United States', 'Canada', 'London, England, United Kingdom'],
    })
  })

  it('CL-AC08: an ad without a title gives an incomplete sync that stores the others and marks nothing', async () => {
    const [c] = recordedRows('brandbastion') as [Row]
    workable.boards.acme = [a, b]
    await syncList('workable-acme')
    workable.boards.acme = [
      a,
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(c, { title: undefined }),
    ]
    const run = await syncList('workable-acme')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, stored: 1 })
    expect(await availability('workable-acme')).toEqual({
      [a.shortcode]: 'available',
      [b.shortcode]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter, as Infiterra answers it, is a complete sync that marks every ad unavailable', async () => {
    workable.boards.acme = [a, b]
    await syncList('workable-acme')
    workable.boards.acme = recordedResponse('infiterra')
    const run = await syncList('workable-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('workable-acme')).toEqual({
      [a.shortcode]: 'unavailable',
      [b.shortcode]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Workable list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Workable list has a filter: a test company list with one, built on
    // the shared completeness decision and Workable's translation.
    let answer: Row[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-workable-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          groupWorkableRows(answer).map((job) =>
            translateWorkableJob(job, 'Test'),
          ),
        )
        if (ads.length) await onBatch(ads)
        return tally.result()
      },
    }
    const connectors = createConnectorRegistry([filtered])
    const syncFiltered = async () => {
      const run = await admitRun({
        source: filtered.name,
        parameters: filtered.scopeParameters(),
        trigger: 'manual',
        scheduleDay: '2026-12-04',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    answer = (await recordedResponse('doist')().json()).jobs
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-workable-filtered')).toEqual({
      [a.shortcode]: 'available',
      [b.shortcode]: 'available',
    })
  })

  it('CL-AC13: a list holding entries that are not job ads stores exactly the real titles and the sync is complete', async () => {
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
    workable.boards.acme = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(a, { shortcode: `BUILT${i}`, title }),
    )
    const run = await syncList('workable-acme')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'workable-acme' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Workable')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it("CL-R13: Hugging Face's recorded list stores its eight jobs without the wild card, complete", async () => {
    workable.boards.huggingface = recordedResponse('huggingface')
    const run = await syncList('workable-huggingface')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 1, stored: 8 })
    const titles = (await adsOf('Hugging Face · Workable')).map(
      (ad) => ad.title,
    )
    expect(titles).toHaveLength(8)
    expect(titles).not.toContain('Wild Card')
  })

  it('CL-AC10: a missing list fails with a message that the list was not found and keeps the ads available', async () => {
    workable.boards.acme = [a, b]
    await syncList('workable-acme')
    workable.boards.acme = recordedNotFound
    const run = await syncList('workable-acme')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('workable-acme')).toEqual({
      [a.shortcode]: 'available',
      [b.shortcode]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    workable.boards.acme = [a, b]
    await syncList('workable-acme')
    let requests = 0
    workable.boards.acme = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('workable-acme')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('workable-acme')).toEqual({
      [a.shortcode]: 'available',
      [b.shortcode]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('workable-retired')
    // An earlier sync from before the company was withdrawn.
    workable.boards.retired = [a]
    const earlier = await admitRun({
      source: 'workable-retired',
      parameters: sourceConnectors.get('workable-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'workable-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['workable-retired'])).outcomes).toEqual([
      { source: 'workable-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'workable-retired',
        name: 'Retired Co · Workable',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'workable-retired' }),
    )
    const ads = await adsOf('Retired Co · Workable')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
