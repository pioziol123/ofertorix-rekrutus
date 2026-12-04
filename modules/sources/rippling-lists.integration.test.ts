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
  builtItem,
  builtRead,
  recordedAdNotFound,
  recordedBoard,
  recordedBoardNotFound,
  recordedEmptyList,
  recordedPagesOfFive,
  ripplingService,
  type BoardAnswer,
  type Item,
} from '../../tests/fixtures/rippling/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type RipplingCompanySource,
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
import { createCompanyListTally } from './infrastructure/adapters/company-list/company-list.ts'
import type { SourceConnector } from './infrastructure/adapters/connector.ts'
import { createConnectorRegistry } from './infrastructure/adapters/connector-registry.ts'
import {
  groupRipplingItems,
  translateRipplingListing,
} from './infrastructure/adapters/rippling/translate.ts'
import { sourceConnectors } from './infrastructure/adapters/source-connectors.ts'
import { admitRun } from './sync-run-state.ts'

/**
 * The list of company sources with two Rippling entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): RipplingCompanySource[] => [
  {
    service: 'rippling',
    company: 'acme-careers',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'rippling',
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

/** Rippling as the tests' recorded answers give it; nothing leaves the test. */
const rippling = vi.hoisted(() => ({
  boards: {} as Record<string, BoardAnswer>,
}))

/** Every Rippling list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'rippling' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

integration('company lists on Rippling on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `rp_lists_${suffix}`
  const queueSchema = `rp_lists_q_${suffix}`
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
    rippling.boards = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      ripplingService(rippling.boards).fetch(input, init),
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

  /** Captures every request sent to Rippling from here on. */
  function captureRequests() {
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return ripplingService(rippling.boards).fetch(input, init)
    })
    return requests
  }

  const chess = recordedBoard('chess')
  const [a, b, c] = chess.list.items as [Item, Item, Item]
  /** A board of the given recorded entries of Chess.com with their reads. */
  const answer = (...items: Item[]): BoardAnswer => ({
    items,
    reads: chess.reads,
  })
  const sorted = (states: [string, string][]) =>
    Object.fromEntries(states.sort(([x], [y]) => x.localeCompare(y)))

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('rippling-acme-careers')
    rippling.boards['acme-careers'] = answer(a, b)
    const requests = captureRequests()
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('complete')
    expect(requests[0]).toBe(
      'https://api.rippling.com/platform/api/ats/v2/board/acme-careers/jobs?pageSize=1000',
    )
    const ads = await adsOf('Acme · Rippling')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      [a.name.trim(), b.name.trim()].sort(),
    )
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'rippling-acme-careers',
        name: 'Acme · Rippling',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Rippling list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([
      ['rippling-prisma-careers', 'Prisma · Rippling'],
      ['rippling-chess', 'Chess.com · Rippling'],
      ['rippling-dub', 'Dub · Rippling'],
      ['rippling-highlight-careers', 'Highlight · Rippling'],
    ])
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
    expect(result.counts).toMatchObject({ requested: 4, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync of Chess.com requested with the panel scope and one with no scope send the same requests without a filter and store every ad', async () => {
    rippling.boards.chess = { pages: { 0: chess.list }, reads: chess.reads }
    const requests = captureRequests()
    const panel = await syncList('rippling-chess', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = requests.splice(0)
    expect(once).toEqual([
      'https://api.rippling.com/platform/api/ats/v2/board/chess/jobs?pageSize=1000',
      ...chess.list.items.map(
        (item) =>
          `https://api.rippling.com/platform/api/ats/v2/board/chess/jobs/${item.id}`,
      ),
    ])
    const plain = await syncList('rippling-chess')
    expect(requests).toEqual(once)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('rippling-chess')).sort()).toEqual(
      chess.list.items.map((item) => item.id).sort(),
    )
    expect(await adsOf('Chess.com · Rippling')).toHaveLength(9)
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Rippling list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('rippling-acme-careers')
    expect(sources).not.toContain('rippling-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    rippling.boards['acme-careers'] = answer(a, b)
    await syncList('rippling-acme-careers')
    rippling.boards['acme-careers'] = answer(a)
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('rippling-acme-careers')).toEqual(
      sorted([
        [a.id, 'available'],
        [b.id, 'unavailable'],
      ]),
    )
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    rippling.boards['acme-careers'] = answer(a, b, c)
    await syncList('rippling-acme-careers')
    rippling.boards['acme-careers'] = {
      items: [
        a,
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): an entry built from a recorded one.
        builtItem(b, { name: undefined }),
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a repeat of a recorded entry,
        // one job listed twice, which RP-R03 makes one ad.
        a,
        c,
      ],
      // The read of c answers 404, as Rippling answers a job gone by the
      // time it is read.
      reads: { [a.id]: chess.reads[a.id]!, [c.id]: recordedAdNotFound },
    }
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      failed: 1,
      stored: 1,
      listed: 4,
    })
    expect(Object.values(await availability('rippling-acme-careers'))).toEqual([
      'available',
      'available',
      'available',
    ])
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
    expect(await adsOf('Acme · Rippling')).toHaveLength(3)
  })

  it('RP-AC04: a recorded list of two pages stores both pages; when the second page fails, the first page is stored, incomplete, and nothing is marked', async () => {
    const pages = recordedPagesOfFive()
    // ASSUMPTION(oferty-pracy-amk.9/ASM-3): the first request is answered
    // with page 0 and the next one with page 1.
    rippling.boards.chess = {
      pages: { 0: pages[0]!, 1: pages[1]! },
      reads: chess.reads,
    }
    const whole = await syncList('rippling-chess')
    expect(whole.status).toBe('complete')
    expect(whole.diagnostics).toMatchObject({ stored: 9, pages: 2 })
    rippling.boards.chess = {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      pages: {
        0: pages[0]!,
        1: () =>
          new Response('', { status: 503, headers: { 'retry-after': '0' } }),
      },
      reads: chess.reads,
    }
    const run = await syncList('rippling-chess')
    expect(run.status).toBe('partial')
    expect(run.diagnostics).toMatchObject({ stored: 5, pages: 1 })
    expect(run.markedUnavailable).toBeNull()
    const states = Object.values(await availability('rippling-chess'))
    expect(states).toHaveLength(9)
    expect(states.every((s) => s === 'available')).toBe(true)
  }, 15_000)

  it('CL-AC09: an empty list without a filter, as Rippling answers it, is a complete sync that marks every ad unavailable', async () => {
    rippling.boards['acme-careers'] = answer(a, b)
    await syncList('rippling-acme-careers')
    rippling.boards['acme-careers'] = () => Response.json(recordedEmptyList())
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(Object.values(await availability('rippling-acme-careers'))).toEqual([
      'unavailable',
      'unavailable',
    ])
  })

  it('CL-AC09: an empty Rippling list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Rippling list has a filter: a test company list with one, built on
    // the shared completeness decision and Rippling's translation.
    let items: Item[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-rippling-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'Engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          groupRipplingItems(items).map((job) =>
            translateRipplingListing(job, 'Test'),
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
    // Rippling's recorded answer to a department the board does not have.
    items = recordedEmptyList().items
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-rippling-filtered')).toEqual(
      sorted([
        [a.id, 'available'],
        [b.id, 'available'],
      ]),
    )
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
    const items = [...titles.skipped, ...titles.kept].map((name, i) =>
      // ASSUMPTION(oferty-pracy-amk.9/ASM-1): an entry built from a recorded one.
      builtItem(a, { name, id: `00000000-0000-4000-8000-00000000000${i}` }),
    )
    rippling.boards['acme-careers'] = {
      items,
      reads: Object.fromEntries(
        items.map((item) => [
          item.id,
          // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded one.
          builtRead(chess.reads[a.id]!, { uuid: item.id, name: item.name }),
        ]),
      ),
    }
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'rippling-acme-careers' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Rippling')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it("CL-R13: Prisma's recorded list of two general applications stores nothing and is complete", async () => {
    const prisma = recordedBoard('prisma-careers')
    rippling.boards['prisma-careers'] = {
      pages: { 0: prisma.list },
      reads: prisma.reads,
    }
    const run = await syncList('rippling-prisma-careers')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 2, stored: 0 })
    expect(await adsOf('Prisma · Rippling')).toEqual([])
  })

  it('CL-AC10: a board Rippling does not know, as it answers it, fails the sync with a message that the list was not found and keeps the ads available', async () => {
    rippling.boards['acme-careers'] = answer(a, b)
    await syncList('rippling-acme-careers')
    rippling.boards['acme-careers'] = recordedBoardNotFound
    const run = await syncList('rippling-acme-careers')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(Object.values(await availability('rippling-acme-careers'))).toEqual([
      'available',
      'available',
    ])
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    rippling.boards['acme-careers'] = answer(a, b)
    await syncList('rippling-acme-careers')
    let requests = 0
    rippling.boards['acme-careers'] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('rippling-acme-careers')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(Object.values(await availability('rippling-acme-careers'))).toEqual([
      'available',
      'available',
    ])
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('rippling-retired')
    // An earlier sync from before the company was withdrawn.
    rippling.boards.retired = answer(a)
    const earlier = await admitRun({
      source: 'rippling-retired',
      parameters: sourceConnectors.get('rippling-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'rippling-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['rippling-retired'])).outcomes).toEqual([
      { source: 'rippling-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'rippling-retired',
        name: 'Retired Co · Rippling',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'rippling-retired' }),
    )
    const ads = await adsOf('Retired Co · Rippling')
    expect(ads.map((ad) => ad.title)).toEqual([a.name.trim()])
  })
})
