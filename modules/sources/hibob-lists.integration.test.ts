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
  builtAd,
  hibobService,
  recordedAds,
  recordedHiBobAds,
  recordedHiBobResponse,
  recordedNotFound,
  recordedResponse,
  recordedUnknown,
  type HiBobAd,
  type HiBobRequest,
} from '../../tests/fixtures/hibob/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type HiBobCompanySource,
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
import { translateHiBobAd } from './infrastructure/adapters/hibob/translate.ts'

/**
 * The list of company sources with two HiBob entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company, HiBob's own
 * careers host, and a disabled one.
 */
const added = vi.hoisted((): HiBobCompanySource[] => [
  {
    service: 'hibob',
    company: 'careers',
    companyName: 'HiBob',
    enabled: true,
  },
  {
    service: 'hibob',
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

/** HiBob as the tests' recorded answers give it; nothing leaves the test. */
const hibob = vi.hoisted(() => ({
  companies: {} as Record<string, readonly HiBobAd[] | (() => Response)>,
}))

/** Every HiBob list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'hibob' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listRequest = (company: string): HiBobRequest => ({
  url: `https://${company}.careers.hibob.com/api/job-ad`,
  companyIdentifier: company,
})

integration('company lists on HiBob on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `hb_lists_${suffix}`
  const queueSchema = `hb_lists_q_${suffix}`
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
    hibob.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      hibobService(hibob.companies).fetch(input, init),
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

  /** Records every request the test service receives, with its header. */
  function recordRequests() {
    const requests: HiBobRequest[] = []
    vi.stubGlobal(
      'fetch',
      async (input: URL | RequestInfo, init?: RequestInit) => {
        const service = hibobService(hibob.companies)
        const response = await service.fetch(input, init)
        requests.push(...service.requests)
        return response
      },
    )
    return requests
  }

  // The company the test adds is HiBob's own careers host, answered its
  // recorded ads.
  const own = 'careers'
  const [a, b, c] = recordedHiBobAds() as [HiBobAd, HiBobAd, HiBobAd]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('hibob-careers')
    const requests = recordRequests()
    hibob.companies[own] = recordedHiBobResponse
    const run = await syncList('hibob-careers')
    expect(requests).toEqual([listRequest(own)])
    expect(run.status).toBe('complete')
    const jobAds = recordedHiBobAds().filter(
      (ad) => !ad.title.includes('Talent Community'),
    )
    const ads = await adsOf('HiBob · HiBob')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      jobAds.map((ad) => ad.title).sort(),
    )
    expect(ads.every((ad) => ad.company === 'HiBob')).toBe(true)
    expect(ads.map((ad) => ad.url).sort()).toEqual(
      jobAds
        .map((ad) => `https://careers.careers.hibob.com/jobs/${ad.id}`)
        .sort(),
    )
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: 'hibob-careers', name: 'HiBob · HiBob' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled HiBob list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([['hibob-join-tangem', 'Tangem · HiBob']])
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
    hibob.companies['join-tangem'] = recordedResponse
    const requests = recordRequests()
    const panel = await syncList('hibob-join-tangem', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('hibob-join-tangem')
    expect(requests).toEqual([
      listRequest('join-tangem'),
      listRequest('join-tangem'),
    ])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    const ids = recordedAds().map((ad) => ad.id)
    expect(Object.keys(await availability('hibob-join-tangem')).sort()).toEqual(
      [...ids].sort(),
    )
    const ads = await adsOf('Tangem · HiBob')
    expect(ads).toHaveLength(ids.length)
    expect(ads.every((ad) => ad.company === 'Tangem')).toBe(true)
  })

  it('HB-AC02: an ad stored from a recorded HiBob list reads through the read of current ads with the fields of HB-R02', async () => {
    hibob.companies['join-tangem'] = recordedResponse
    await syncList('hibob-join-tangem')
    const ads = await adsOf('Tangem · HiBob')
    const byId = (id: string) =>
      ads.find((ad) => ad.url?.includes(`/jobs/${id}`))!
    expect(byId('3d9b428f')).toMatchObject({
      title: 'Android Developer',
      company: 'Tangem',
      url: 'https://join-tangem.careers.hibob.com/jobs/3d9b428f-cb49-49ae-aa10-08116df134b0',
      locations: ['Remote', 'Switzerland'],
      // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the mode is read from
      // workspaceTypeId.
      mode: 'remote',
      hours: 'Permanent',
      seniority: null,
      published: '2026-09-29T12:48:12.852Z',
      validTo: null,
      salaries: [],
    })
    const description = byId('3d9b428f').description
    for (const part of [
      'Tangem is a high-tech company',
      'Responsibilities',
      'Development of Tangem',
      'Requirements',
      'Strong knowledge of Kotlin',
      'Benefits',
      'Unlimited vacation',
    ])
      expect(description).toContain(part)
    expect(byId('f6cc0a9c')).toMatchObject({
      // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the mode is read from
      // workspaceTypeId.
      mode: 'office',
      hours: 'Contractor',
    })
    const stored = await pool.query<{ record: Record<string, unknown> }>(
      `SELECT r.payload->'sourceRecord' AS record FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'hibob-join-tangem'`,
    )
    expect(stored.rows.map((row) => row.record.id).sort()).toEqual(
      recordedAds()
        .map((ad) => ad.id)
        .sort(),
    )
  })

  it('HB-AC02: a hybrid ad and an ad without a work mode read with none, and a salary HiBob gives is read', async () => {
    const hybrid = recordedHiBobAds().find((ad) =>
      ad.id.startsWith('7b30ec3f'),
    )!
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
    const none = builtAd(b, { workspaceTypeId: undefined })
    expect(none.id).not.toBe(hybrid.id)
    hibob.companies[own] = [hybrid, none]
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('complete')
    expect(Object.keys(await availability('hibob-careers')).sort()).toEqual(
      [hybrid.id, none.id].sort(),
    )
    const ads = await adsOf('HiBob · HiBob')
    expect(ads).toHaveLength(2)
    const byId = (id: string) => ads.find((ad) => ad.url?.endsWith(id))!
    expect(byId(none.id).mode).toBeNull()
    expect(byId(hybrid.id).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.19/ASM-5): the salary is read once HiBob
    // gives one.
    expect(byId(hybrid.id).salaries).toEqual([
      {
        from: 102000,
        to: 130000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled HiBob list once and no disabled one', async () => {
    const now = new Date('2026-12-06T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('hibob-careers')
    expect(sources).not.toContain('hibob-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    hibob.companies[own] = [a]
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('hibob-careers')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    hibob.companies[own] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
      builtAd(c, { title: null }),
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): a recorded ad listed twice.
      a,
    ]
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('hibob-careers')).toEqual({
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
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): a recorded answer with no ads,
    // the design's proposed empty list.
    hibob.companies[own] = []
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('hibob-careers')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty HiBob list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // HiBob lists have no filter: a test company list with one, built on the
    // shared completeness decision and HiBob's translation.
    let answer: readonly HiBobAd[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-hibob-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          answer.map((ad) =>
            translateHiBobAd(ad, 'Test', (id) => `https://test/jobs/${id}`),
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
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): the design's proposed empty list.
    answer = []
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-hibob-filtered')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC10: a missing list, answered with 401, fails with a message that the list was not found and keeps the ads available', async () => {
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    hibob.companies[own] = recordedUnknown
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('failed')
    expect(run.error).toBe('Company list not found on HiBob')
    expect(await availability('hibob-careers')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC10: a missing list answered with 404 fails the same way (ASSUMPTION(oferty-pracy-amk.19/ASM-4))', async () => {
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    // ASSUMPTION(oferty-pracy-amk.19/ASM-4): HiBob's 404 "Could not find
    // resource" is a missing list.
    hibob.companies[own] = recordedNotFound
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('failed')
    expect(run.error).toBe('Company list not found on HiBob')
    expect(await availability('hibob-careers')).toEqual({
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
    hibob.companies[own] = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
      builtAd(a, { id: `built-${i}`, title }),
    )
    const run = await syncList('hibob-careers')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'hibob-careers' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('HiBob · HiBob')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    hibob.companies[own] = [a, b]
    await syncList('hibob-careers')
    let requests = 0
    hibob.companies[own] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('hibob-careers')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('hibob-careers')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('hibob-retired')
    // An earlier sync from before the company was withdrawn.
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): the disabled company the test
    // adds is answered a recorded HiBob ad.
    hibob.companies.retired = [a]
    const earlier = await admitRun({
      source: 'hibob-retired',
      parameters: sourceConnectors.get('hibob-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'hibob-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['hibob-retired'])).outcomes).toEqual([
      { source: 'hibob-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'hibob-retired',
        name: 'Retired Co · HiBob',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'hibob-retired' }),
    )
    const ads = await adsOf('Retired Co · HiBob')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
