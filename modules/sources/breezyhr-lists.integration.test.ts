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
  breezyHrService,
  builtAdPage,
  builtEntry,
  onCompanyAddress,
  recordedCompany,
  recordedEmptyList,
  recordedMissingList,
  type CompanyAnswer,
  type Entry,
} from '../../tests/fixtures/breezyhr/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type BreezyHrCompanySource,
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
  readBreezyHrDescription,
  translateBreezyHrAd,
  translateBreezyHrListing,
} from './infrastructure/adapters/breezyhr/translate.ts'

/**
 * The list of company sources with two Breezy HR entries added by the
 * test, and nothing else changed (CL-AC02): an enabled company and a
 * disabled one.
 */
const added = vi.hoisted((): BreezyHrCompanySource[] => [
  {
    service: 'breezyhr',
    company: 'acme-labs',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'breezyhr',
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

/** Breezy HR as the tests' recorded answers give it; nothing leaves the test. */
const breezy = vi.hoisted(() => ({
  companies: {} as Record<string, CompanyAnswer>,
}))

/** Every Breezy HR list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'breezyhr' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (company: string) => `https://${company}.breezy.hr/json`

/**
 * The answers with each list's entries on its company's own address: the
 * tests give a company they add the recorded entries of SD Solutions, moved
 * to its address (ASSUMPTION(oferty-pracy-amk.11/ASM-1)).
 */
const onTheirAddresses = (companies: Record<string, CompanyAnswer>) =>
  Object.fromEntries(
    Object.entries(companies).map(([company, answer]) => [
      company,
      typeof answer === 'function' || typeof answer.list === 'string'
        ? answer
        : {
            ...answer,
            list: answer.list.map((e) =>
              e && typeof e === 'object' && typeof (e as Entry).url === 'string'
                ? onCompanyAddress(e as Entry, company)
                : e,
            ),
          },
    ]),
  )

integration('company lists on Breezy HR on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `bz_lists_${suffix}`
  const queueSchema = `bz_lists_q_${suffix}`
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
    breezy.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      breezyHrService(onTheirAddresses(breezy.companies)).fetch(input, init),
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

  const sd = recordedCompany('sd-solutions')
  const byId = (id: string) => sd.list.find((e) => e.id === id)!
  const a = byId('f5a49934b06701')
  const b = byId('91a29738f15501')
  const c = byId('c5dc555a1a4901')
  /** A list of the given recorded entries of SD Solutions with their pages. */
  const answer = (...chosen: unknown[]): CompanyAnswer => ({
    list: chosen,
    ads: sd.ads,
  })
  /** The page of an entry on the address of the company the test adds. */
  const pageOf = (entry: Entry) => onCompanyAddress(entry, 'acme-labs').url

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('breezyhr-acme-labs')
    breezy.companies['acme-labs'] = answer(a, b)
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Breezy HR')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.name, b.name].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'breezyhr-acme-labs',
        name: 'Acme · Breezy HR',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Breezy HR list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toHaveLength(2)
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
    expect(result.counts).toMatchObject({ requested: 2, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    const alliance = recordedCompany('alliance')
    breezy.companies.alliance = alliance
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return breezyHrService(onTheirAddresses(breezy.companies)).fetch(
        input,
        init,
      )
    })
    const panel = await syncList('breezyhr-alliance', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = [listUrl('alliance'), ...alliance.list.map((e) => e.url)]
    expect(requests).toEqual(once)
    const plain = await syncList('breezyhr-alliance')
    expect(requests).toEqual([...once, ...once])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('breezyhr-alliance')).sort()).toEqual(
      alliance.list.map((e) => e.id).sort(),
    )
    const ads = await adsOf('Alliance · Breezy HR')
    expect(ads).toHaveLength(4)
    for (const ad of ads) expect(ad.description).not.toBe('')
  })

  it('BZ-AC03: a sync of a list of three ads sends one list request and one page read per ad and stores the three with their descriptions', async () => {
    breezy.companies['acme-labs'] = answer(a, b, c)
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return breezyHrService(onTheirAddresses(breezy.companies)).fetch(
        input,
        init,
      )
    })
    const run = await syncList('breezyhr-acme-labs')
    expect(requests).toEqual([
      listUrl('acme-labs'),
      pageOf(a),
      pageOf(b),
      pageOf(c),
    ])
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Breezy HR')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      [a.name, b.name, c.name].sort(),
    )
    expect(
      Object.keys(await availability('breezyhr-acme-labs')).sort(),
    ).toEqual([a.id, b.id, c.id].sort())
    for (const ad of ads) expect(ad.description.length).toBeGreaterThan(100)
  })

  it('BZ-AC03: a page without a description gives an incomplete sync that stores the other two', async () => {
    breezy.companies['acme-labs'] = {
      list: [a, b, c],
      ads: {
        ...sd.ads,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an ad page built from a
        // recorded one without its description element.
        [b.id]: builtAdPage(sd.ads[b.id]!, { withoutDescription: true }),
      },
    }
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('partial')
    expect(run.diagnostics).toMatchObject({ failed: 1, stored: 2 })
    expect(await availability('breezyhr-acme-labs')).toEqual({
      [a.id]: 'available',
      [c.id]: 'available',
    })
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Breezy HR list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('breezyhr-acme-labs')
    expect(sources).not.toContain('breezyhr-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    breezy.companies['acme-labs'] = answer(a, b)
    await syncList('breezyhr-acme-labs')
    breezy.companies['acme-labs'] = answer(a)
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('breezyhr-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed page read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    breezy.companies['acme-labs'] = answer(a, b, c)
    await syncList('breezyhr-acme-labs')
    breezy.companies['acme-labs'] = {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded one.
        builtEntry(b, { name: undefined }),
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): a repeat of a recorded entry.
        a,
        c,
        // A repeat of the ad whose read failed is a repeat too.
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): a repeat of a recorded entry.
        c,
      ],
      // The page of c answers as Breezy HR answers an ad it no longer has.
      ads: { [a.id]: sd.ads[a.id]! },
    }
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 2,
      failed: 1,
      stored: 1,
    })
    expect(await availability('breezyhr-acme-labs')).toEqual({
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

  it('CL-AC09: an empty list without a filter, as Breezy HR answers a company without ads, is a complete sync that marks every ad unavailable', async () => {
    breezy.companies['acme-labs'] = answer(a, b)
    await syncList('breezyhr-acme-labs')
    // Social Discovery Group's recorded answer: an existing list without ads.
    breezy.companies['acme-labs'] = () => new Response(recordedEmptyList())
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('breezyhr-acme-labs')).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Breezy HR list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Breezy HR list has a filter: a test company list with one, built on
    // the shared decisions and Breezy HR's translation.
    let entries: unknown[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-breezyhr-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch, signal) {
        const tally = createCompanyListTally({ filtered: true })
        await readListedAdsOneByOne(
          entries.map((e) => translateBreezyHrListing(e, 'Test')),
          async (ad) =>
            translateBreezyHrAd(
              ad,
              readBreezyHrDescription(sd.ads[ad.jobOfferKey]!)!,
            ),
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
        scheduleDay: '2026-12-04',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    // Social Discovery Group's recorded answer: an existing list without ads.
    entries = JSON.parse(recordedEmptyList())
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-breezyhr-filtered')).toEqual({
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
    const all = [...titles.skipped, ...titles.kept]
    const ids = all.map((_, i) => `b0${String(i).padStart(10, '0')}`)
    breezy.companies['acme-labs'] = {
      list: all.map((name, i) =>
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded one.
        builtEntry(a, { id: ids[i]!, name }),
      ),
      // ASSUMPTION(oferty-pracy-amk.11/ASM-1): each ad's page is a recorded one.
      ads: Object.fromEntries(ids.map((id) => [id, sd.ads[a.id]!])),
    }
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'breezyhr-acme-labs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Breezy HR')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it('CL-AC10: a missing list, answered with 404 and a web page, fails with a message that the list was not found and keeps the ads available', async () => {
    breezy.companies['acme-labs'] = answer(a, b)
    await syncList('breezyhr-acme-labs')
    breezy.companies['acme-labs'] = recordedMissingList
    const run = await syncList('breezyhr-acme-labs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('breezyhr-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    breezy.companies['acme-labs'] = answer(a, b)
    await syncList('breezyhr-acme-labs')
    let requests = 0
    breezy.companies['acme-labs'] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('breezyhr-acme-labs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('breezyhr-acme-labs')).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('breezyhr-retired')
    // An earlier sync from before the company was withdrawn.
    breezy.companies.retired = answer(a)
    const earlier = await admitRun({
      source: 'breezyhr-retired',
      parameters: sourceConnectors.get('breezyhr-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'breezyhr-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['breezyhr-retired'])).outcomes).toEqual([
      { source: 'breezyhr-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'breezyhr-retired',
        name: 'Retired Co · Breezy HR',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'breezyhr-retired' }),
    )
    const ads = await adsOf('Retired Co · Breezy HR')
    expect(ads.map((ad) => ad.title)).toEqual([a.name])
  })
})
