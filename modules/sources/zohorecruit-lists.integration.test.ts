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
  builtJob,
  jobOf,
  jobsOf,
  recordedAdGone,
  recordedCompany,
  recordedEmptyList,
  recordedMissingList,
  zohoRecruitService,
  type CompanyAnswer,
  type Job,
} from '../../tests/fixtures/zohorecruit/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type ZohoRecruitCompanySource,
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
  translateZohoRecruitAd,
  translateZohoRecruitListing,
} from './infrastructure/adapters/zohorecruit/translate.ts'

/**
 * The list of company sources with two Zoho Recruit entries added by the
 * test, and nothing else changed (CL-AC02): Zoho's demonstration company
 * Zylker, enabled, and a withdrawn entry read on the same careers host,
 * disabled. Both are answered with Zylker's recorded pages.
 */
const added = vi.hoisted((): ZohoRecruitCompanySource[] => [
  {
    service: 'zohorecruit',
    company: 'zylker',
    companyName: 'Zylker',
    host: 'zylker.zohorecruit.com',
    enabled: true,
  },
  {
    service: 'zohorecruit',
    company: 'retired',
    companyName: 'Retired Co',
    host: 'zylker.zohorecruit.com',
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

/** Zoho Recruit as the tests' recorded pages give it; nothing leaves the test. */
const zoho = vi.hoisted(() => ({
  hosts: {} as Record<string, CompanyAnswer>,
}))

const effvisionHost = 'careers.effvision.com'
const zylkerHost = 'zylker.zohorecruit.com'
const source = 'zohorecruit-effvision'

/** Every Zoho Recruit list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'zohorecruit' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (host: string) => `https://${host}/jobs/Careers`

integration('company lists on Zoho Recruit on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `zh_lists_${suffix}`
  const queueSchema = `zh_lists_q_${suffix}`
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
    zoho.hosts = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      zohoRecruitService(zoho.hosts).fetch(input, init),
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

  const effvision = recordedCompany('effvision')
  const jobs = jobsOf(effvision.list)
  const byId = (id: string) => jobs.find((j) => j.id === id)!
  const a = byId('687437000008544020') // Senior Full Stack Developer (Python/React)
  const b = byId('687437000006682081') // Collection specialist, Cairo
  const c = byId('687437000011294552') // Wordpress Full-Stack Developer
  /** Effvision's careers page trimmed to the given recorded jobs, with their pages. */
  const answer = (...chosen: unknown[]): CompanyAnswer => ({
    list: chosen,
    ads: effvision.ads,
  })
  const zylker = recordedCompany('zylker')
  const zylkerJobs = jobsOf(zylker.list)

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('zohorecruit-zylker')
    zoho.hosts[zylkerHost] = zylker
    const run = await syncList('zohorecruit-zylker')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Zylker · Zoho Recruit')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      zylkerJobs.map((j) => j.Posting_Title).sort(),
    )
    expect(ads.every((ad) => ad.company === 'Zylker')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'zohorecruit-zylker',
        name: 'Zylker · Zoho Recruit',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Zoho Recruit list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([[source, 'Effvision · Zoho Recruit']])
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
    zoho.hosts[effvisionHost] = effvision
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return zohoRecruitService(zoho.hosts).fetch(input, init)
    })
    const panel = await syncList(source, {
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(requests).toHaveLength(1 + 20)
    expect(requests[0]).toBe(listUrl(effvisionHost))
    const once = [...requests]
    const plain = await syncList(source)
    expect(requests).toEqual([...once, ...once])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability(source)).sort()).toEqual(
      jobs.map((j) => j.id).sort(),
    )
    const ads = await adsOf('Effvision · Zoho Recruit')
    expect(ads).toHaveLength(20)
    for (const ad of ads) expect(ad.description).not.toBe('')
  })

  it('ZH-AC02: an ad stored from a recorded careers page and ad page reads back with every field of ZH-R02', async () => {
    zoho.hosts[effvisionHost] = answer(a, b)
    expect((await syncList(source)).status).toBe('complete')
    const ads = await adsOf('Effvision · Zoho Recruit')
    const remote = ads.find((ad) => ad.title === a.Posting_Title)!
    expect(remote).toMatchObject({
      title: 'Senior Full Stack Developer (Python/React)',
      company: 'Effvision',
      url: 'https://careers.effvision.com/jobs/Careers/687437000008544020/senior-full-stack-developer-python-react-',
      locations: [],
      mode: 'remote',
      hours: 'Full time',
      seniority: '5+ years',
      published: '2025-04-30T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    expect(remote.description).toContain(
      'backend development using Python and Django',
    )
    const office = ads.find((ad) => ad.title === b.Posting_Title)!
    expect(office).toMatchObject({
      locations: ['Cairo, Egypt'],
      mode: null,
      hours: 'Full time',
      seniority: '1-3 years',
      published: '2024-10-28T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    expect(jobOf(effvision.ads[b.id]!).Job_Description).toContain(
      'The Collection Specialist will manage',
    )
  })

  it('ZH-AC03: a careers page saying the page does not exist fails with a message that the list was not found and keeps the ads available', async () => {
    zoho.hosts[effvisionHost] = answer(a, b)
    await syncList(source)
    zoho.hosts[effvisionHost] = recordedMissingList
    const run = await syncList(source)
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability(source)).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('ZH-AC03: an ad page saying the job is no longer available skips that ad, stores the others, and the sync is incomplete', async () => {
    zoho.hosts[effvisionHost] = {
      list: [a, b, c],
      ads: { ...effvision.ads, [b.id]: recordedAdGone },
    }
    const run = await syncList(source)
    expect(run.status).toBe('partial')
    expect(run.diagnostics).toMatchObject({ failed: 1, stored: 2 })
    expect(await availability(source)).toEqual({
      [a.id]: 'available',
      [c.id]: 'available',
    })
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Zoho Recruit list once and no disabled one', async () => {
    const now = new Date('2026-12-05T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('zohorecruit-zylker')
    expect(sources).not.toContain('zohorecruit-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    zoho.hosts[effvisionHost] = answer(a, b)
    await syncList(source)
    zoho.hosts[effvisionHost] = answer(a)
    const run = await syncList(source)
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability(source)).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed page read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    zoho.hosts[effvisionHost] = answer(a, b, c)
    await syncList(source)
    zoho.hosts[effvisionHost] = {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a job built from a recorded one.
        builtJob(b, { Posting_Title: undefined }),
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a repeat of a recorded job.
        a,
        c,
        // A repeat of the ad whose read failed is a repeat too.
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a repeat of a recorded job.
        c,
      ],
      // The page of c answers as Zoho Recruit answers an ad it no longer has.
      ads: { [a.id]: effvision.ads[a.id]! },
    }
    const run = await syncList(source)
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 2,
      failed: 1,
      stored: 1,
    })
    expect(await availability(source)).toEqual({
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

  it('CL-AC09: an empty list without a filter, as Zoho Recruit answers a company without ads, is a complete sync that marks every ad unavailable', async () => {
    zoho.hosts[effvisionHost] = answer(a, b)
    await syncList(source)
    // talent.zohorecruit.com's recorded careers page: a company without ads.
    zoho.hosts[effvisionHost] = { list: recordedEmptyList(), ads: {} }
    const run = await syncList(source)
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability(source)).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Zoho Recruit list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Zoho Recruit list has a filter: a test company list with one, built
    // on the shared decisions and Zoho Recruit's translation.
    let listed: readonly Job[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-zohorecruit-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch, signal) {
        const tally = createCompanyListTally({ filtered: true })
        await readListedAdsOneByOne(
          listed.map((j) =>
            translateZohoRecruitListing(j, 'Test', effvisionHost),
          ),
          async (ad) =>
            translateZohoRecruitAd(ad, jobOf(effvision.ads[ad.jobOfferKey]!)),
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
        scheduleDay: '2026-12-05',
        sendJob: async () => {},
      })
      await deliver(run.id, connectors)
      return (await readSyncDetails(run.id))!
    }
    expect((await syncFiltered()).status).toBe('complete')
    // talent.zohorecruit.com's recorded careers page: a company without ads.
    listed = jobsOf(recordedEmptyList())
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-zohorecruit-filtered')).toEqual({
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
    const ids = all.map(
      (_, i) => `6874370000990000${String(i).padStart(2, '0')}`,
    )
    zoho.hosts[effvisionHost] = {
      list: all.map((title, i) =>
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a job built from a recorded one.
        builtJob(a, { id: ids[i]!, Posting_Title: title }),
      ),
      // ASSUMPTION(oferty-pracy-amk.17/ASM-1): each ad's page is a recorded
      // one with the job's id.
      ads: Object.fromEntries(
        ids.map((id) => [
          id,
          builtAdPage(effvision.ads[a.id]!, { job: { id } }),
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
    expect(
      (await adsOf('Effvision · Zoho Recruit')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it('CL-AC10: a missing list, a page titled "Page does not exist" answered with 200, fails with a message that the list was not found and keeps the ads available', async () => {
    zoho.hosts[zylkerHost] = zylker
    await syncList('zohorecruit-zylker')
    // The host no longer known: Zoho Recruit's recorded answer to a company
    // it does not know.
    zoho.hosts[zylkerHost] = recordedMissingList
    const run = await syncList('zohorecruit-zylker')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('zohorecruit-zylker')).toEqual(
      Object.fromEntries(zylkerJobs.map((j) => [j.id, 'available'])),
    )
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    zoho.hosts[effvisionHost] = answer(a, b)
    await syncList(source)
    let requests = 0
    zoho.hosts[effvisionHost] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList(source)
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability(source)).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('zohorecruit-retired')
    // An earlier sync from before the company was withdrawn.
    zoho.hosts[zylkerHost] = zylker
    const earlier = await admitRun({
      source: 'zohorecruit-retired',
      parameters: sourceConnectors.get('zohorecruit-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(
      requestSync({ source: 'zohorecruit-retired' }),
    ).rejects.toThrow(SourceDisabledError)
    expect((await requestPanelSyncs(['zohorecruit-retired'])).outcomes).toEqual(
      [{ source: 'zohorecruit-retired', outcome: 'skipped' }],
    )
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'zohorecruit-retired',
        name: 'Retired Co · Zoho Recruit',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({
        id: earlier.id,
        source: 'zohorecruit-retired',
      }),
    )
    const ads = await adsOf('Retired Co · Zoho Recruit')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      zylkerJobs.map((j) => j.Posting_Title).sort(),
    )
  })
})
