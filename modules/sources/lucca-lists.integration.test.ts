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
  builtAdPage,
  builtItem,
  idOf,
  itemsOf,
  listPage,
  luccaService,
  onCompany,
  recordedCompany,
  recordedMissingList,
  titleOf,
  type CompanyAnswer,
} from '../../tests/fixtures/lucca/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type LuccaCompanySource,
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
  readLuccaAd,
  readLuccaList,
  translateLuccaAd,
  translateLuccaListing,
} from './infrastructure/adapters/lucca/translate.ts'

/**
 * The list of company sources with two Lucca entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company, Lucca's own job
 * board, and a disabled one.
 */
const added = vi.hoisted((): LuccaCompanySource[] => [
  {
    service: 'lucca',
    company: 'lucca',
    companyName: 'Lucca',
    enabled: true,
  },
  {
    service: 'lucca',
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

/** Lucca as the tests' recorded pages give it; nothing leaves the test. */
const lucca = vi.hoisted(() => ({
  companies: {} as Record<string, CompanyAnswer>,
}))

/** Every Lucca list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'lucca' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const board = 'https://jobs.world.luccasoftware.com'

integration('company lists on Lucca on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `lc_lists_${suffix}`
  const queueSchema = `lc_lists_q_${suffix}`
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
    lucca.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      luccaService(lucca.companies).fetch(input, init),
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

  /** Records every request the test service receives. */
  function recordRequests() {
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      async (input: URL | RequestInfo, init?: RequestInit) => {
        const service = luccaService(lucca.companies)
        const response = await service.fetch(input, init)
        requests.push(...service.requests)
        return response
      },
    )
    return requests
  }

  const tremau = recordedCompany('tremau')
  const tremauItems = itemsOf(tremau.list)
  // The company the test adds is Lucca's own job board, answered its
  // recorded pages.
  const own = 'lucca'
  const source = 'lucca-lucca'
  const ownPages = recordedCompany('lucca')
  const [a, b, c, spontaneous] = itemsOf(ownPages.list) as [
    string,
    string,
    string,
    string,
  ]
  const answer = (...items: string[]): CompanyAnswer => ({
    list: listPage(items, 'lucca'),
    ads: ownPages.ads,
  })

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain(source)
    const requests = recordRequests()
    lucca.companies[own] = ownPages
    const run = await syncList(source)
    expect(titleOf(spontaneous)).toBe('Candidature spontanée')
    // The list, then the page of each job ad; not the spontaneous application.
    expect(requests).toEqual([
      `${board}/lucca`,
      ...[a, b, c].map((item) => `${board}${/href="([^"]*)"/.exec(item)![1]}`),
    ])
    expect(run.status).toBe('complete')
    const ads = await adsOf('Lucca · Lucca')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      [a, b, c].map(titleOf).sort(),
    )
    expect(ads.every((ad) => ad.company === 'Lucca')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: source, name: 'Lucca · Lucca' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Lucca list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([['lucca-tremau', 'Tremau · Lucca']])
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

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    lucca.companies.tremau = tremau
    const requests = recordRequests()
    const panel = await syncList('lucca-tremau', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const first = requests.splice(0)
    const plain = await syncList('lucca-tremau')
    expect(requests).toEqual(first)
    expect(first[0]).toBe(`${board}/tremau`)
    expect(first).toHaveLength(1 + 3)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    const ids = tremauItems
      .filter((item) => !titleOf(item).includes('Spontaneous'))
      .map(idOf)
    expect(Object.keys(await availability('lucca-tremau')).sort()).toEqual(
      [...ids].sort(),
    )
    const ads = await adsOf('Tremau · Lucca')
    expect(ads).toHaveLength(ids.length)
    expect(ads.every((ad) => ad.company === 'Tremau')).toBe(true)
  })

  it('LC-AC02: an ad stored from recorded Lucca pages reads through the read of current ads with the fields of LC-R02', async () => {
    lucca.companies.tremau = tremau
    await syncList('lucca-tremau')
    const ads = await adsOf('Tremau · Lucca')
    const intern = ads.find((ad) => ad.title.includes('Intern'))!
    expect(intern).toMatchObject({
      title: 'Online Safety Data & Analytics Intern',
      company: 'Tremau',
      url: `${board}/tremau/online-safety-data--analytics-intern-4dc88a10-7393-4a63-9e8a-aa6dd3f5e1e6`,
      locations: ['Paris, Île-De-France, France'],
      mode: 'remote',
      hours: 'Internship | 4 months',
      seniority: null,
      published: '2026-11-19T00:00:00.000Z',
      validTo: null,
      salaries: [],
    })
    for (const part of [
      'Job description',
      'The Role',
      'Profile required',
      "Who We're Looking For",
      'Company description',
      'Tremau is a Trust & Safety solutions provider',
    ])
      expect(intern.description).toContain(part)
    const sre = ads.find((ad) => ad.title.startsWith('Security'))!
    expect(sre).toMatchObject({
      published: '2026-11-02T00:00:00.000Z',
      hours: null,
    })
    expect(ads.some((ad) => /Spontaneous/.test(ad.title))).toBe(false)
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Lucca list once and no disabled one', async () => {
    const now = new Date('2026-12-06T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain(source)
    expect(sources).not.toContain('lucca-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    lucca.companies[own] = answer(a, b)
    await syncList(source)
    lucca.companies[own] = answer(a)
    const run = await syncList(source)
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability(source)).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed page read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    lucca.companies[own] = answer(a, b, c)
    await syncList(source)
    lucca.companies[own] = {
      list: listPage(
        [
          a,
          // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an entry built from a
          // recorded one without its title.
          builtItem(b, { withoutTitle: true }),
          // ASSUMPTION(oferty-pracy-amk.20/ASM-1): a repeat of a recorded entry.
          a,
          c,
        ],
        'lucca',
      ),
      // The page of c answers as Lucca answers an ad it does not have.
      ads: { [idOf(a)]: ownPages.ads[idOf(a)]! },
    }
    const run = await syncList(source)
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 1,
      failed: 1,
      stored: 1,
    })
    expect(await availability(source)).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
      [idOf(c)]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter is a complete sync that marks every ad unavailable', async () => {
    lucca.companies[own] = answer(a, b)
    await syncList(source)
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): a recorded list page with every
    // entry left out, the design's proposed empty list.
    lucca.companies[own] = answer()
    const run = await syncList(source)
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability(source)).toEqual({
      [idOf(a)]: 'unavailable',
      [idOf(b)]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Lucca list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // Lucca lists have no filter: a test company list with one, built on the
    // shared completeness decision and Lucca's reading and translation.
    let page = listPage([a, b], 'lucca')
    const filtered: SourceConnector = {
      name: 'test-lucca-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const listed = readLuccaList(page, new URL(board))!.map((listing) =>
          translateLuccaListing(listing, 'Test'),
        )
        const ads = tally.take(
          listed.map((ad) =>
            translateLuccaAd(ad, readLuccaAd(ownPages.ads[ad.jobOfferKey]!)!),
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
        scheduleDay: '2026-12-06',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): the design's proposed empty list.
    page = listPage([], 'lucca')
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-lucca-filtered')).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  })

  it("CL-AC10: a missing list, answered with Lucca's 404 page, fails with a message that the list was not found and keeps the ads available", async () => {
    lucca.companies[own] = answer(a, b)
    await syncList(source)
    lucca.companies[own] = recordedMissingList
    const run = await syncList(source)
    expect(run.status).toBe('failed')
    expect(run.error).toBe('Company list not found on Lucca')
    expect(await availability(source)).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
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
    const all = [...titles.skipped, ...titles.kept]
    const ids = all.map(
      (_, i) =>
        `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
    )
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): entries built from a recorded
    // one with the titles of CL-AC13 and new UUIDs, each kept ad's page the
    // recorded page with the entry's title.
    lucca.companies[own] = {
      list: listPage(
        all.map((title, i) => builtItem(a, { id: ids[i]!, title })),
        'lucca',
      ),
      ads: Object.fromEntries(
        all.map((title, i) => [
          ids[i]!,
          builtAdPage(ownPages.ads[idOf(a)]!, { title }),
        ]),
      ),
    }
    const run = await syncList(source)
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = $1 ORDER BY title`,
      [source],
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Lucca · Lucca')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    lucca.companies[own] = answer(a, b)
    await syncList(source)
    let requests = 0
    lucca.companies[own] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList(source)
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability(source)).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('lucca-retired')
    // An earlier sync from before the company was withdrawn.
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): the disabled company the test
    // adds is answered a recorded Tremau entry and page, moved to its path.
    const [intern] = tremauItems as [string]
    lucca.companies.retired = {
      list: listPage(onCompany([intern], 'retired')),
      ads: tremau.ads,
    }
    const earlier = await admitRun({
      source: 'lucca-retired',
      parameters: sourceConnectors.get('lucca-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'lucca-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['lucca-retired'])).outcomes).toEqual([
      { source: 'lucca-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'lucca-retired',
        name: 'Retired Co · Lucca',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'lucca-retired' }),
    )
    const ads = await adsOf('Retired Co · Lucca')
    expect(ads.map((ad) => ad.title)).toEqual([titleOf(intern)])
  })
})
