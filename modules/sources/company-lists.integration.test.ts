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
  builtPosting,
  leverService,
  recordedList,
  recordedNotFound,
  type Posting,
} from '../../tests/fixtures/lever/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import type { LeverCompanySource } from './domain/company-sources.ts'
import { panelScopeRequest } from './domain/panel-syncs.ts'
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
import { translateLeverPosting } from './infrastructure/adapters/lever/translate.ts'

/**
 * The list of company sources with three entries added by the test, and
 * nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): LeverCompanySource[] => [
  {
    service: 'lever',
    company: 'acme',
    companyName: 'Acme',
    region: 'us',
    enabled: true,
  },
  {
    service: 'lever',
    company: 'retired',
    companyName: 'Retired Co',
    region: 'eu',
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

/** Lever as the tests' recorded answers give it; nothing leaves the test. */
const lever = vi.hoisted(() => ({
  lists: {} as Record<string, unknown[] | (() => Response)>,
}))

const nine = [
  ['lever-1inch', '1inch · Lever'],
  ['lever-contentsquare', 'Contentsquare · Lever'],
  ['lever-truv', 'Truv · Lever'],
  ['lever-metabase', 'Metabase · Lever'],
  ['lever-superside', 'Superside · Lever'],
  ['lever-toptal', 'Toptal · Lever'],
  ['lever-fly', 'Fly.io · Lever'],
  ['lever-coinspaid', 'Coinspaid · Lever'],
  ['lever-pnlfin', 'Finom · Lever'],
] as const

integration('company lists on Lever on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `company_lists_${suffix}`
  const queueSchema = `company_lists_q_${suffix}`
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
    lever.lists = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      leverService(lever.lists).fetch(input),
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

  const postings = recordedList('contentsquare') as [Posting, Posting, Posting]
  const [a, b, c] = postings

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('lever-acme')
    lever.lists['api.lever.co/acme'] = [a, b]
    const run = await syncList('lever-acme')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Lever')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.text, b.text].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: 'lever-acme', name: 'Acme · Lever' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Lever list with its display name', async () => {
    const history = await readSyncHistory({ period: 'all' })
    for (const [id, name] of nine)
      expect(history.sources).toContainEqual(
        expect.objectContaining({
          id,
          name,
          enabled: true,
          marksUnavailable: true,
        }),
      )
    const health = await readSourceHealth()
    for (const [id, name] of nine)
      expect(health.warnings).toContainEqual(
        expect.objectContaining({ source: id, name }),
      )
    const ids = nine.map(([id]) => id)
    const result = await requestPanelSyncs(ids)
    expect(result.counts).toMatchObject({ requested: 9, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    lever.lists['api.lever.co/truv'] = recordedList('truv')
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return leverService(lever.lists).fetch(input)
    })
    const panel = await syncList(
      'lever-truv',
      panelScopeRequest('lever-truv') ?? {
        technology: 'PHP',
        seniority: 'senior',
      },
    )
    const plain = await syncList('lever-truv')
    expect(requests).toEqual([
      'https://api.lever.co/v0/postings/truv?mode=json',
      'https://api.lever.co/v0/postings/truv?mode=json',
    ])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('lever-truv')).sort()).toEqual(
      recordedList('truv')
        .map((p) => p.id)
        .sort(),
    )
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Lever list once and no disabled one', async () => {
    const now = new Date('2026-12-03T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of nine)
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('lever-acme')
    expect(sources).not.toContain('lever-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    lever.lists['api.lever.co/acme'] = [a, b]
    await syncList('lever-acme')
    lever.lists['api.lever.co/acme'] = [a]
    const run = await syncList('lever-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('lever-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    lever.lists['api.lever.co/acme'] = [a, b]
    await syncList('lever-acme')
    lever.lists['api.lever.co/acme'] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      builtPosting(c, { text: undefined }),
      a,
    ]
    const run = await syncList('lever-acme')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('lever-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter is a complete sync that marks every ad unavailable', async () => {
    lever.lists['api.lever.co/acme'] = [a, b]
    await syncList('lever-acme')
    lever.lists['api.lever.co/acme'] = recordedList('1inch')
    const run = await syncList('lever-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('lever-acme')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Lever list has a filter: a test company list with one, built on
    // the shared completeness decision as every company list connector is.
    let answer: Posting[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          answer.map((posting) => translateLeverPosting(posting, 'Test')),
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
    answer = []
    const run = await syncFiltered()
    // Nothing was stored, so the module's status rule records the
    // incomplete fetch as failed, with the fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-filtered')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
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
    lever.lists['api.lever.co/acme'] = [...titles.skipped, ...titles.kept].map(
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      (text, i) => builtPosting(a, { id: `posting-${i}`, text }),
    )
    const run = await syncList('lever-acme')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'lever-acme' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Acme · Lever')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-AC10: a missing list fails with a message that the list was not found and keeps the ads available', async () => {
    lever.lists['api.lever.co/acme'] = [a, b]
    await syncList('lever-acme')
    lever.lists['api.lever.co/acme'] = recordedNotFound
    const run = await syncList('lever-acme')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('lever-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    lever.lists['api.lever.co/acme'] = [a, b]
    await syncList('lever-acme')
    let requests = 0
    lever.lists['api.lever.co/acme'] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('lever-acme')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('lever-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('lever-retired')
    // An earlier sync from before the company was withdrawn.
    lever.lists['api.eu.lever.co/retired'] = [a]
    const earlier = await admitRun({
      source: 'lever-retired',
      parameters: sourceConnectors.get('lever-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'lever-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['lever-retired'])).outcomes).toEqual([
      { source: 'lever-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'lever-retired',
        name: 'Retired Co · Lever',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'lever-retired' }),
    )
    const ads = await adsOf('Retired Co · Lever')
    expect(ads.map((ad) => ad.title)).toEqual([a.text])
  })
})
