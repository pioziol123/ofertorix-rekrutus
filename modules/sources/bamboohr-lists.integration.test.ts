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
  bambooHrService,
  builtListing,
  recordedList,
  recordedListBody,
  recordedMissingList,
  type CompanyAnswer,
  type Listing,
} from '../../tests/fixtures/bamboohr/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type BambooHrCompanySource,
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
import {
  createCompanyListTally,
  readListedAdsOneByOne,
} from './infrastructure/adapters/company-list/company-list.ts'
import type { SourceConnector } from './infrastructure/adapters/connector.ts'
import { createConnectorRegistry } from './infrastructure/adapters/connector-registry.ts'
import {
  translateBambooHrAd,
  translateBambooHrListing,
} from './infrastructure/adapters/bamboohr/translate.ts'

/**
 * The list of company sources with two BambooHR entries added by the
 * test, and nothing else changed (CL-AC02): an enabled company and a
 * disabled one.
 */
const added = vi.hoisted((): BambooHrCompanySource[] => [
  {
    service: 'bamboohr',
    company: 'acmelabs',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'bamboohr',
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

/** BambooHR as the tests' recorded answers give it; nothing leaves the test. */
const bamboohr = vi.hoisted(() => ({
  companies: {} as Record<string, CompanyAnswer>,
}))

/** Every BambooHR list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'bamboohr' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (company: string) =>
  `https://${company}.bamboohr.com/careers/list`
const adUrl = (company: string, id: string) =>
  `https://${company}.bamboohr.com/careers/${id}/detail`

integration('company lists on BambooHR on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `bh_lists_${suffix}`
  const queueSchema = `bh_lists_q_${suffix}`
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
    bamboohr.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      bambooHrService(bamboohr.companies).fetch(input, init),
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

  const prezi = recordedList('prezi')
  const [a, b, c] = prezi.listings as [Listing, Listing, Listing]
  /** A list of the given recorded entries of Prezi with their reads. */
  const answer = (...listings: Listing[]): CompanyAnswer => ({
    listings,
    reads: prezi.reads,
  })

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('bamboohr-acmelabs')
    bamboohr.companies.acmelabs = answer(a, b)
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · BambooHR')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      [a.jobOpeningName, b.jobOpeningName].sort(),
    )
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'bamboohr-acmelabs',
        name: 'Acme · BambooHR',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled BambooHR list with its display name', async () => {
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

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    bamboohr.companies.prezi = prezi
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return bambooHrService(bamboohr.companies).fetch(input, init)
    })
    const panel = await syncList('bamboohr-prezi', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = [
      listUrl('prezi'),
      ...prezi.listings.map((l) => adUrl('prezi', l.id)),
    ]
    expect(requests).toEqual(once)
    const plain = await syncList('bamboohr-prezi')
    expect(requests).toEqual([...once, ...once])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('bamboohr-prezi')).sort()).toEqual(
      prezi.listings.map((l) => l.id).sort(),
    )
  })

  it('BH-AC03: a sync of a recorded list of three ads sends one list request and one read per ad, and stores the three ads with their descriptions', async () => {
    bamboohr.companies.prezi = prezi
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return bambooHrService(bamboohr.companies).fetch(input, init)
    })
    const run = await syncList('bamboohr-prezi')
    expect(run.status).toBe('complete')
    expect(requests).toEqual([
      listUrl('prezi'),
      adUrl('prezi', a.id),
      adUrl('prezi', b.id),
      adUrl('prezi', c.id),
    ])
    const stored = await pool.query<{ id: string; description: string }>(
      `SELECT s.external_id AS id, r.payload->>'description' AS description
       FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'bamboohr-prezi' ORDER BY s.external_id`,
    )
    expect(stored.rows).toEqual(
      [a, b, c]
        .map((l) => ({
          id: l.id,
          description: prezi.reads[l.id]!.result.jobOpening.description,
        }))
        .sort((x, y) => x.id.localeCompare(y.id)),
    )
    const ads = await adsOf('Prezi · BambooHR')
    expect(ads).toHaveLength(3)
    for (const ad of ads) expect(ad.description).not.toBe('')
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled BambooHR list once and no disabled one', async () => {
    const now = new Date('2026-12-03T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('bamboohr-acmelabs')
    expect(sources).not.toContain('bamboohr-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    bamboohr.companies.acmelabs = answer(a, b)
    await syncList('bamboohr-acmelabs')
    bamboohr.companies.acmelabs = answer(a)
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('bamboohr-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    bamboohr.companies.acmelabs = answer(a, b, c)
    await syncList('bamboohr-acmelabs')
    bamboohr.companies.acmelabs = {
      listings: [
        a,
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
        builtListing(b, { jobOpeningName: undefined }),
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a repeat of a recorded entry.
        a,
        c,
        // A repeat of the ad whose read failed is a repeat too.
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a repeat of a recorded entry.
        c,
      ],
      // The read of c answers "not found", as BambooHR answers an ad gone
      // by the time it is read.
      reads: { [a.id]: prezi.reads[a.id]! },
    }
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 2,
      failed: 1,
      stored: 1,
    })
    expect(await availability('bamboohr-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
      [c.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter, as Appewa answers it, is a complete sync that marks every ad unavailable', async () => {
    bamboohr.companies.acmelabs = answer(a, b)
    await syncList('bamboohr-acmelabs')
    bamboohr.companies.acmelabs = () =>
      Response.json(recordedListBody('appewa'))
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('bamboohr-acmelabs')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty BambooHR list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No BambooHR list has a filter: a test company list with one, built
    // on the shared decisions and BambooHR's translation.
    let listings: Listing[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-bamboohr-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch, signal) {
        const tally = createCompanyListTally({ filtered: true })
        await readListedAdsOneByOne(
          listings.map((l) => translateBambooHrListing(l, 'Test')),
          async (ad) => translateBambooHrAd(ad, prezi.reads[ad.jobOfferKey])!,
          tally,
          onBatch,
          signal,
        )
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
    listings = recordedList('appewa').listings
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-bamboohr-filtered')).toEqual({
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
    const listings = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
      builtListing(a, { id: String(9000 + i), jobOpeningName: title }),
    )
    bamboohr.companies.acmelabs = {
      listings,
      reads: Object.fromEntries(
        listings.map((l) => [l.id, prezi.reads[a.id]!]),
      ),
    }
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'bamboohr-acmelabs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · BambooHR')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it('CL-R13: recorded lists with an expression of interest and an open application store their other ads and the syncs are complete', async () => {
    bamboohr.companies.chainstack = recordedList('chainstack')
    bamboohr.companies.toyou = recordedList('toyou')
    const chainstack = await syncList('bamboohr-chainstack')
    const toyou = await syncList('bamboohr-toyou')
    expect([chainstack.status, toyou.status]).toEqual(['complete', 'complete'])
    expect(chainstack.diagnostics).toMatchObject({ skipped: 1, stored: 3 })
    expect(toyou.diagnostics).toMatchObject({ skipped: 1, stored: 2 })
    expect(
      (await adsOf('ToYou · BambooHR')).map((ad) => ad.title).sort(),
    ).toEqual([
      'Engineering Manager (Operations)',
      'Merchant Onboarding Specialist',
    ])
  })

  it('CL-AC10: a missing list, answered by a redirect to the main site, fails with a message that the list was not found and keeps the ads available', async () => {
    bamboohr.companies.acmelabs = answer(a, b)
    await syncList('bamboohr-acmelabs')
    bamboohr.companies.acmelabs = recordedMissingList
    const run = await syncList('bamboohr-acmelabs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('bamboohr-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    bamboohr.companies.acmelabs = answer(a, b)
    await syncList('bamboohr-acmelabs')
    let requests = 0
    bamboohr.companies.acmelabs = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('bamboohr-acmelabs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('bamboohr-acmelabs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('bamboohr-retired')
    // An earlier sync from before the company was withdrawn.
    bamboohr.companies.retired = answer(a)
    const earlier = await admitRun({
      source: 'bamboohr-retired',
      parameters: sourceConnectors.get('bamboohr-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'bamboohr-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['bamboohr-retired'])).outcomes).toEqual([
      { source: 'bamboohr-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'bamboohr-retired',
        name: 'Retired Co · BambooHR',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'bamboohr-retired' }),
    )
    const ads = await adsOf('Retired Co · BambooHR')
    expect(ads.map((ad) => ad.title)).toEqual([a.jobOpeningName])
  })
})
