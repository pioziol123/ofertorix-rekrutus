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
  nodiService,
  recordedOffers,
  recordedResponse,
  recordedUnknown,
  type Offer,
} from '../../tests/fixtures/nodi/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type NodiCompanySource,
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
import { translateNodiOffer } from './infrastructure/adapters/nodi/translate.ts'

/**
 * The list of company sources with two Nodi entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): NodiCompanySource[] => [
  {
    service: 'nodi',
    company: 'acme',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'nodi',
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

/** Nodi as the tests' recorded answers give it; nothing leaves the test. */
const nodi = vi.hoisted(() => ({
  companies: {} as Record<string, readonly Offer[] | (() => Response)>,
}))

/** Every Nodi list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'nodi' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (company: string) =>
  `https://api.nodi.global/job-offers/active/company/${company}`

integration('company lists on Nodi on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `nd_lists_${suffix}`
  const queueSchema = `nd_lists_q_${suffix}`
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
    nodi.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      nodiService(nodi.companies).fetch(input),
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

  // ASSUMPTION(oferty-pracy-amk.18/ASM-1): no other company on Nodi was
  // found, so the company the test adds is answered dLocal's recorded offers.
  const acme = 'acme'
  const [a, b, c] = recordedOffers() as [Offer, Offer, Offer]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('nodi-acme')
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return nodiService(nodi.companies).fetch(input)
    })
    nodi.companies[acme] = recordedResponse
    const run = await syncList('nodi-acme')
    expect(requests).toEqual([listUrl(acme)])
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Nodi')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      recordedOffers()
        .map((o) => o.title)
        .sort(),
    )
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    expect(ads.map((ad) => ad.url).sort()).toEqual(
      recordedOffers()
        .map((o) => o.magic_link)
        .sort(),
    )
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: 'nodi-acme', name: 'Acme · Nodi' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Nodi list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([['nodi-dlocal', 'dLocal · Nodi']])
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
    expect(result.counts).toMatchObject({ requested: 1, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    nodi.companies.dlocal = recordedResponse
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return nodiService(nodi.companies).fetch(input)
    })
    for (const [id, board, name, company] of [
      ['nodi-dlocal', 'dlocal', 'dLocal · Nodi', 'dLocal'],
    ] as const) {
      requests.length = 0
      const panel = await syncList(id, {
        technology: 'PHP',
        seniority: 'senior',
      })
      const plain = await syncList(id)
      expect(requests).toEqual([listUrl(board), listUrl(board)])
      expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
      const ids = recordedOffers().map((o) => o.id)
      expect(Object.keys(await availability(id)).sort()).toEqual(
        [...ids].sort(),
      )
      const ads = await adsOf(name)
      expect(ads).toHaveLength(ids.length)
      expect(ads.every((ad) => ad.company === company)).toBe(true)
    }
  })

  it('ND-AC02: an ad stored from a recorded Nodi list reads through the read of current ads with the fields of ND-R02', async () => {
    nodi.companies.dlocal = recordedResponse
    await syncList('nodi-dlocal')
    const ads = await adsOf('dLocal · Nodi')
    const byId = (id: string) =>
      ads.find((ad) => ad.url?.includes(`/public/${id}`))!
    expect(byId('ebffbb87')).toMatchObject({
      title: 'Treasury Operations Analyst - EMEA',
      company: 'dLocal',
      url: 'https://app.nodi.global/jobs/public/ebffbb87-4064-4b0c-b13c-1debefd4c0ad',
      locations: ['South Africa'],
      mode: 'hybrid',
      hours: 'Full-time',
      seniority: 'Level 2: Analyst / II',
      published: '2026-12-04T21:53:48.140Z',
      validTo: null,
      salaries: [
        {
          from: 620100,
          to: 775125,
          currency: 'ZAR',
          period: 'Year',
          contract: null,
          origin: 'employer',
        },
      ],
    })
    expect(byId('ebffbb87').description).toContain('Why Join dLocal?')
    expect(byId('04bd4485')).toMatchObject({
      mode: 'remote',
      locations: ['Spain / Estonia'],
    })
    expect(byId('cbbf1c44')).toMatchObject({
      mode: 'remote',
      locations: [],
      salaries: [],
    })
    expect(byId('637569df').seniority).toBeNull()
    const stored = await pool.query<{ record: Record<string, unknown> }>(
      `SELECT r.payload->'sourceRecord' AS record FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'nodi-dlocal'`,
    )
    expect(stored.rows).toHaveLength(7)
    for (const row of stored.rows)
      expect(row.record).not.toHaveProperty('evaluation_framework')
  })

  it('ND-AC02: an ad without a work mode and one with a monthly salary read with none and with a monthly salary', async () => {
    const [first, second] = recordedOffers() as [Offer, Offer]
    nodi.companies.dlocal = [
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): offers built from recorded ones.
      builtOffer(first, { modality: undefined }),
      builtOffer(second, {
        min_salary: 1000,
        max_salary: 2000,
        currency: 'USD',
        frequency: 'Monthly',
      }),
    ]
    await syncList('nodi-dlocal')
    const ads = await adsOf('dLocal · Nodi')
    expect(ads.find((ad) => ad.url === first.magic_link)!.mode).toBeNull()
    expect(ads.find((ad) => ad.url === second.magic_link)!.salaries).toEqual([
      {
        from: 1000,
        to: 2000,
        currency: 'USD',
        period: 'Month',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Nodi list once and no disabled one', async () => {
    const now = new Date('2026-12-05T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('nodi-acme')
    expect(sources).not.toContain('nodi-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    nodi.companies[acme] = [a, b]
    await syncList('nodi-acme')
    nodi.companies[acme] = [a]
    const run = await syncList('nodi-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('nodi-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    nodi.companies[acme] = [a, b]
    await syncList('nodi-acme')
    nodi.companies[acme] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
      builtOffer(c, { title: null }),
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): a recorded offer listed twice.
      a,
    ]
    const run = await syncList('nodi-acme')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('nodi-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter, as Nodi answers it (also for an unknown company, ND-R03), is a complete sync that marks every ad unavailable', async () => {
    nodi.companies[acme] = [a, b]
    await syncList('nodi-acme')
    nodi.companies[acme] = recordedUnknown
    const run = await syncList('nodi-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('nodi-acme')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Nodi list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // Nodi lists have no filter: a test company list with one, built on the
    // shared completeness decision and Nodi's translation.
    let answer: readonly Offer[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-nodi-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          answer.map((offer) => translateNodiOffer(offer, 'Test')),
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
        scheduleDay: '2026-12-05',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    answer = await recordedUnknown().json()
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-nodi-filtered')).toEqual({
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
    nodi.companies[acme] = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
      builtOffer(a, { id: `built-${i}`, title }),
    )
    const run = await syncList('nodi-acme')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'nodi-acme' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Acme · Nodi')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    nodi.companies[acme] = [a, b]
    await syncList('nodi-acme')
    let requests = 0
    nodi.companies[acme] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('nodi-acme')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('nodi-acme')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('nodi-retired')
    // An earlier sync from before the company was withdrawn.
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): the disabled company the test
    // adds is answered a recorded dLocal offer.
    nodi.companies.retired = [a]
    const earlier = await admitRun({
      source: 'nodi-retired',
      parameters: sourceConnectors.get('nodi-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'nodi-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['nodi-retired'])).outcomes).toEqual([
      { source: 'nodi-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'nodi-retired',
        name: 'Retired Co · Nodi',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'nodi-retired' }),
    )
    const ads = await adsOf('Retired Co · Nodi')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
