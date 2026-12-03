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
  ashbyService,
  builtJob,
  recordedBoard,
  recordedNotFound,
  type Job,
} from '../../tests/fixtures/ashby/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type AshbyCompanySource,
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
import { translateAshbyJob } from './infrastructure/adapters/ashby/translate.ts'

/**
 * The list of company sources with two Ashby entries added by the test, and
 * nothing else changed (CL-AC02): an enabled company whose board name holds
 * capitals and a space, and a disabled one.
 */
const added = vi.hoisted((): AshbyCompanySource[] => [
  {
    service: 'ashby',
    company: 'Acme Labs',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'ashby',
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

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

/** Ashby as the tests' recorded answers give it; nothing leaves the test. */
const ashby = vi.hoisted(() => ({
  boards: {} as Record<string, Job[] | (() => Response)>,
}))

/** Every Ashby list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'ashby' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const boardUrl = (board: string) =>
  `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`

integration('company lists on Ashby on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `ashby_lists_${suffix}`
  const queueSchema = `ashby_lists_q_${suffix}`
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
    ashby.boards = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      ashbyService(ashby.boards).fetch(input),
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

  const [a, b] = recordedBoard('clickhouse') as [Job, Job]
  const [c] = recordedBoard('aerovect') as [Job]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('ashby-acme-labs')
    ashby.boards['Acme Labs'] = [a, b]
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Ashby')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.title, b.title].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: 'ashby-acme-labs', name: 'Acme · Ashby' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Ashby list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toHaveLength(87)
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
    expect(result.counts).toMatchObject({ requested: 87, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    const jobs = recordedBoard('clickhouse')
    ashby.boards.clickhouse = jobs
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return ashbyService(ashby.boards).fetch(input)
    })
    const panel = await syncList('ashby-clickhouse', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('ashby-clickhouse')
    expect(requests).toEqual([boardUrl('clickhouse'), boardUrl('clickhouse')])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('ashby-clickhouse')).sort()).toEqual(
      jobs.map((job) => job.id).sort(),
    )
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Ashby list once and no disabled one', async () => {
    const now = new Date('2026-12-03T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('ashby-acme-labs')
    expect(sources).not.toContain('ashby-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    ashby.boards['Acme Labs'] = [a, b]
    await syncList('ashby-acme-labs')
    ashby.boards['Acme Labs'] = [a]
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('ashby-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    ashby.boards['Acme Labs'] = [a, b]
    await syncList('ashby-acme-labs')
    ashby.boards['Acme Labs'] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      builtJob(c, { title: undefined }),
      a,
    ]
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('ashby-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty board without a filter, as Raycast answers it, is a complete sync that marks every ad unavailable', async () => {
    ashby.boards['Acme Labs'] = [a, b]
    await syncList('ashby-acme-labs')
    ashby.boards['Acme Labs'] = recordedBoard('raycast')
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('ashby-acme-labs')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Ashby list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Ashby list has a filter: a test company list with one, built on
    // the shared completeness decision and Ashby's translation.
    let answer: Job[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-ashby-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          answer.map((job) => translateAshbyJob(job, 'Test')),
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
        scheduleDay: '2026-12-03',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    answer = recordedBoard('raycast')
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-ashby-filtered')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC13: a board holding entries that are not job ads stores exactly the real titles and the sync is complete', async () => {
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
    ashby.boards['Acme Labs'] = [...titles.skipped, ...titles.kept].map(
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      (title, i) => builtJob(a, { id: `job-${i}`, title }),
    )
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'ashby-acme-labs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Acme · Ashby')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-R13: a recorded board with six talent pools stores its five jobs and the sync is complete', async () => {
    const jobs = recordedBoard('roompricegenie')
    ashby.boards.roompricegenie = jobs
    const run = await syncList('ashby-roompricegenie')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 6, stored: 5 })
    expect(
      (await adsOf('RoomPriceGenie · Ashby')).map((ad) => ad.title).sort(),
    ).toEqual(
      jobs
        .map((job) => job.title)
        .filter((title) => !title.startsWith('Talent Pool:'))
        .sort(),
    )
  })

  it('CL-AC10: a missing board fails with a message that the list was not found and keeps the ads available', async () => {
    ashby.boards['Acme Labs'] = [a, b]
    await syncList('ashby-acme-labs')
    ashby.boards['Acme Labs'] = recordedNotFound
    const run = await syncList('ashby-acme-labs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('ashby-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    ashby.boards['Acme Labs'] = [a, b]
    await syncList('ashby-acme-labs')
    let requests = 0
    ashby.boards['Acme Labs'] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('ashby-acme-labs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('ashby-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('ashby-retired')
    // An earlier sync from before the company was withdrawn.
    ashby.boards.retired = [a]
    const earlier = await admitRun({
      source: 'ashby-retired',
      parameters: sourceConnectors.get('ashby-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'ashby-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['ashby-retired'])).outcomes).toEqual([
      { source: 'ashby-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'ashby-retired',
        name: 'Retired Co · Ashby',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'ashby-retired' }),
    )
    const ads = await adsOf('Retired Co · Ashby')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
