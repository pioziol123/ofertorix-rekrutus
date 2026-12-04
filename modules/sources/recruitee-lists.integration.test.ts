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
  builtOffer,
  recruiteeService,
  recordedList,
  recordedNotFound,
  type Offer,
} from '../../tests/fixtures/recruitee/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type RecruiteeCompanySource,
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
import { translateRecruiteeOffer } from './infrastructure/adapters/recruitee/translate.ts'

/**
 * The list of company sources with two Recruitee entries added by the
 * test, and nothing else changed (CL-AC02): an enabled company and a
 * disabled one.
 */
const added = vi.hoisted((): RecruiteeCompanySource[] => [
  {
    service: 'recruitee',
    company: 'acmelabs',
    companyName: 'Acme',
    host: 'jobs.acmelabs.example',
    enabled: true,
  },
  {
    service: 'recruitee',
    company: 'retired',
    companyName: 'Retired Co',
    host: 'retired.recruitee.com',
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

/** Recruitee as the tests' recorded answers give it; nothing leaves the test. */
const recruitee = vi.hoisted(() => ({
  lists: {} as Record<string, Offer[] | (() => Response)>,
}))

/** Every Recruitee list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'recruitee' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (host: string) => `https://${host}/api/offers/`

integration('company lists on Recruitee on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `rc_lists_${suffix}`
  const queueSchema = `rc_lists_q_${suffix}`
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
    recruitee.lists = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      recruiteeService(recruitee.lists).fetch(input),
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

  const acme = 'jobs.acmelabs.example'
  const [a, b, c] = recordedList('hostaway') as [Offer, Offer, Offer]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('recruitee-acmelabs')
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return recruiteeService(recruitee.lists).fetch(input)
    })
    recruitee.lists[acme] = [a, b]
    const run = await syncList('recruitee-acmelabs')
    expect(requests).toEqual([listUrl(acme)])
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Recruitee')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.title, b.title].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'recruitee-acmelabs',
        name: 'Acme · Recruitee',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Recruitee list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toHaveLength(4)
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

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    const offers = recordedList('hostaway')
    const host = 'careers.hostaway.com'
    recruitee.lists[host] = offers
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return recruiteeService(recruitee.lists).fetch(input)
    })
    const panel = await syncList('recruitee-hostaway', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('recruitee-hostaway')
    expect(requests).toEqual([listUrl(host), listUrl(host)])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(
      Object.keys(await availability('recruitee-hostaway')).sort(),
    ).toEqual(offers.map((offer) => String(offer.id)).sort())
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Recruitee list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('recruitee-acmelabs')
    expect(sources).not.toContain('recruitee-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    recruitee.lists[acme] = [a, b]
    await syncList('recruitee-acmelabs')
    recruitee.lists[acme] = [a]
    const run = await syncList('recruitee-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('recruitee-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    recruitee.lists[acme] = [a, b]
    await syncList('recruitee-acmelabs')
    recruitee.lists[acme] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
      builtOffer(c, { title: undefined }),
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): a recorded offer listed twice.
      a,
    ]
    const run = await syncList('recruitee-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('recruitee-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter, as Wallarm answers it, is a complete sync that marks every ad unavailable', async () => {
    recruitee.lists[acme] = [a, b]
    await syncList('recruitee-acmelabs')
    recruitee.lists[acme] = recordedList('wallarm')
    const run = await syncList('recruitee-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('recruitee-acmelabs')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Recruitee list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Recruitee list has a filter: a test company list with one, built
    // on the shared completeness decision and Recruitee's translation.
    let answer: Offer[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-recruitee-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          answer.map((offer) => translateRecruiteeOffer(offer, 'Test')),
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
    answer = recordedList('wallarm')
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-recruitee-filtered')).toEqual({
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
    recruitee.lists[acme] = [...titles.skipped, ...titles.kept].map(
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
      (title, i) => builtOffer(a, { id: 9_000_000 + i, title }),
    )
    const run = await syncList('recruitee-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'recruitee-acmelabs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Recruitee')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it('RC-AC03: a list with a real ad and two offers tagged "talentpool" and "Talent-Pool" stores only the real ad, complete', async () => {
    const offers = recordedList('redsky')
    const real = offers.find((offer) => offer.id === 2839396)!
    const [first, second] = offers.filter((offer) =>
      (offer.tags as string[]).includes('talentpool'),
    ) as [Offer, Offer]
    recruitee.lists['redsky.recruitee.com'] = [
      real,
      first,
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): Red Sky tags its talent pools
      // "talentpool" only; the tag "Talent-Pool" is built.
      builtOffer(second, { tags: ['RRS', 'Talent-Pool'] }),
    ]
    const run = await syncList('recruitee-redsky')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 2, stored: 1 })
    expect(await availability('recruitee-redsky')).toEqual({
      [real.id]: 'available',
    })
    expect((await adsOf('Red Sky · Recruitee')).map((ad) => ad.title)).toEqual([
      real.title,
    ])
  })

  it("CL-R13: Red Sky's whole recorded list stores its eight ads and the sync is complete", async () => {
    recruitee.lists['redsky.recruitee.com'] = recordedList('redsky')
    const run = await syncList('recruitee-redsky')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 7, stored: 8 })
    expect(
      (await adsOf('Red Sky · Recruitee')).map((ad) => ad.title),
    ).not.toContain('Open Call For Founders')
  })

  it('CL-AC10: a missing list fails with a message that the list was not found and keeps the ads available', async () => {
    recruitee.lists[acme] = [a, b]
    await syncList('recruitee-acmelabs')
    recruitee.lists[acme] = recordedNotFound
    const run = await syncList('recruitee-acmelabs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('recruitee-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    recruitee.lists[acme] = [a, b]
    await syncList('recruitee-acmelabs')
    let requests = 0
    recruitee.lists[acme] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('recruitee-acmelabs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('recruitee-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('recruitee-retired')
    // An earlier sync from before the company was withdrawn.
    recruitee.lists['retired.recruitee.com'] = [a]
    const earlier = await admitRun({
      source: 'recruitee-retired',
      parameters: sourceConnectors.get('recruitee-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'recruitee-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['recruitee-retired'])).outcomes).toEqual([
      { source: 'recruitee-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'recruitee-retired',
        name: 'Retired Co · Recruitee',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'recruitee-retired' }),
    )
    const ads = await adsOf('Retired Co · Recruitee')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
