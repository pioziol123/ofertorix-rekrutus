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
  itemId,
  itemTitle,
  jazzHrService,
  listItems,
  listPage,
  onCompanyAddress,
  recordedCompany,
  recordedEmptyList,
  recordedMissingList,
  type CompanyAnswer,
} from '../../tests/fixtures/jazzhr/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type JazzHrCompanySource,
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
  readJazzHrAd,
  readJazzHrList,
  translateJazzHrAd,
  translateJazzHrListing,
} from './infrastructure/adapters/jazzhr/translate.ts'

/**
 * The list of company sources with two JazzHR entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): JazzHrCompanySource[] => [
  {
    service: 'jazzhr',
    company: 'acmelabs',
    companyName: 'Acme',
    enabled: true,
  },
  {
    service: 'jazzhr',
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

/** JazzHR as the tests' recorded pages give it; nothing leaves the test. */
const jazzhr = vi.hoisted(() => ({
  companies: {} as Record<string, CompanyAnswer>,
}))

/** Every JazzHR list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'jazzhr' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const listUrl = (company: string) => `https://${company}.applytojob.com/apply`
/** The page of an ad of Codekeeper's list as the connector reads it. */
const adUrl = (item: string) => /href="([^"]+)"/.exec(item)![1]!

/**
 * The answers with each list page on its company's own address: the tests
 * give a company they add the recorded pages of Codekeeper, moved to its
 * address (ASSUMPTION(oferty-pracy-amk.10/ASM-1)).
 */
const onTheirAddresses = (companies: Record<string, CompanyAnswer>) =>
  Object.fromEntries(
    Object.entries(companies).map(([company, answer]) => [
      company,
      typeof answer === 'function'
        ? answer
        : { ...answer, list: onCompanyAddress(answer.list, company) },
    ]),
  )

integration('company lists on JazzHR on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `jz_lists_${suffix}`
  const queueSchema = `jz_lists_q_${suffix}`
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
    jazzhr.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      jazzHrService(onTheirAddresses(jazzhr.companies)).fetch(input, init),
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

  const codekeeper = recordedCompany('codekeeper')
  const items = listItems(codekeeper.list)
  const byTitle = (title: string) => items.find((i) => itemTitle(i) === title)!
  const a = byTitle('Frontend Developer (React)')
  const b = byTitle('Back End Engineer')
  const c = byTitle('Full Stack Developer (Javascript)')
  /** A list of the given recorded entries of Codekeeper with their pages. */
  const answer = (...chosen: string[]): CompanyAnswer => ({
    list: listPage(codekeeper.list, chosen),
    ads: codekeeper.ads,
  })

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('jazzhr-acmelabs')
    jazzhr.companies.acmelabs = answer(a, b)
    const run = await syncList('jazzhr-acmelabs')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · JazzHR')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      ['Back End Engineer', 'Frontend Developer (React)'].sort(),
    )
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'jazzhr-acmelabs',
        name: 'Acme · JazzHR',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled JazzHR list with its display name', async () => {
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
    const digitalAlchemy = recordedCompany('digitalalchemylimited')
    const listed = listItems(digitalAlchemy.list)
    jazzhr.companies.digitalalchemylimited = digitalAlchemy
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return jazzHrService(onTheirAddresses(jazzhr.companies)).fetch(
        input,
        init,
      )
    })
    const panel = await syncList('jazzhr-digitalalchemylimited', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = [listUrl('digitalalchemylimited'), ...listed.map(adUrl)]
    expect(requests).toEqual(once)
    const plain = await syncList('jazzhr-digitalalchemylimited')
    expect(requests).toEqual([...once, ...once])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(
      Object.keys(await availability('jazzhr-digitalalchemylimited')).sort(),
    ).toEqual(listed.map(itemId).sort())
    const ads = await adsOf('Digital Alchemy · JazzHR')
    expect(ads).toHaveLength(9)
    for (const ad of ads) expect(ad.description).not.toBe('')
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled JazzHR list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('jazzhr-acmelabs')
    expect(sources).not.toContain('jazzhr-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    jazzhr.companies.acmelabs = answer(a, b)
    await syncList('jazzhr-acmelabs')
    jazzhr.companies.acmelabs = answer(a)
    const run = await syncList('jazzhr-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('jazzhr-acmelabs')).toEqual({
      [itemId(a)]: 'available',
      [itemId(b)]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    jazzhr.companies.acmelabs = answer(a, b, c)
    await syncList('jazzhr-acmelabs')
    jazzhr.companies.acmelabs = {
      list: listPage(codekeeper.list, [
        a,
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an entry built from a recorded one.
        builtItem(b, { title: '' }),
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): a repeat of a recorded entry.
        a,
        c,
        // A repeat of the ad whose read failed is a repeat too.
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): a repeat of a recorded entry.
        c,
      ]),
      // The page of c answers 410, as JazzHR answers an ad gone by the time
      // it is read.
      ads: { [itemId(a)]: codekeeper.ads[itemId(a)]! },
    }
    const run = await syncList('jazzhr-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 2,
      failed: 1,
      stored: 1,
    })
    expect(await availability('jazzhr-acmelabs')).toEqual({
      [itemId(a)]: 'available',
      [itemId(b)]: 'available',
      [itemId(c)]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter, as JazzHR writes a company without ads, is a complete sync that marks every ad unavailable (ASSUMPTION(oferty-pracy-amk.10/ASM-2))', async () => {
    jazzhr.companies.acmelabs = answer(a, b)
    await syncList('jazzhr-acmelabs')
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2): the recorded page of a company
    // without ads is the empty list.
    jazzhr.companies.acmelabs = () => new Response(recordedEmptyList())
    const run = await syncList('jazzhr-acmelabs')
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2)
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('jazzhr-acmelabs')).toEqual({
      [itemId(a)]: 'unavailable',
      [itemId(b)]: 'unavailable',
    })
  })

  it('CL-AC09: an empty JazzHR list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No JazzHR list has a filter: a test company list with one, built on
    // the shared decisions and JazzHR's reading and translation.
    const origin = new URL(listUrl('codekeeper'))
    let page = listPage(codekeeper.list, [a, b])
    const filtered: SourceConnector = {
      name: 'test-jazzhr-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch, signal) {
        const tally = createCompanyListTally({ filtered: true })
        await readListedAdsOneByOne(
          readJazzHrList(page, origin).map((l) =>
            translateJazzHrListing(l, origin, 'Test'),
          ),
          async (ad) =>
            translateJazzHrAd(
              ad,
              readJazzHrAd(codekeeper.ads[ad.jobOfferKey]!)!,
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
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2): the recorded page of a company
    // without ads is the empty list.
    page = recordedEmptyList()
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-jazzhr-filtered')).toEqual({
      [itemId(a)]: 'available',
      [itemId(b)]: 'available',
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
    const ids = all.map((_, i) => `Built${String(i).padStart(5, '0')}`)
    const built = all.map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an entry built from a recorded one.
      builtItem(a, { id: ids[i]!, title }),
    )
    jazzhr.companies.acmelabs = {
      list: listPage(codekeeper.list, built),
      // ASSUMPTION(oferty-pracy-amk.10/ASM-1): each ad's page is a recorded
      // one with the entry's title in its header.
      ads: Object.fromEntries(
        all.map((title, i) => [
          ids[i]!,
          codekeeper.ads[itemId(a)]!.replace(
            '<h2>Frontend Developer (React)</h2>',
            `<h2>${title}</h2>`,
          ),
        ]),
      ),
    }
    const run = await syncList('jazzhr-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'jazzhr-acmelabs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Acme · JazzHR')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it('CL-AC10: a missing list, answered by a redirect to the page for job seekers, fails with a message that the list was not found and keeps the ads available', async () => {
    jazzhr.companies.acmelabs = answer(a, b)
    await syncList('jazzhr-acmelabs')
    jazzhr.companies.acmelabs = recordedMissingList
    const run = await syncList('jazzhr-acmelabs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('jazzhr-acmelabs')).toEqual({
      [itemId(a)]: 'available',
      [itemId(b)]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    jazzhr.companies.acmelabs = answer(a, b)
    await syncList('jazzhr-acmelabs')
    let requests = 0
    jazzhr.companies.acmelabs = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('jazzhr-acmelabs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('jazzhr-acmelabs')).toEqual({
      [itemId(a)]: 'available',
      [itemId(b)]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('jazzhr-retired')
    // An earlier sync from before the company was withdrawn.
    jazzhr.companies.retired = answer(a)
    const earlier = await admitRun({
      source: 'jazzhr-retired',
      parameters: sourceConnectors.get('jazzhr-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'jazzhr-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['jazzhr-retired'])).outcomes).toEqual([
      { source: 'jazzhr-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'jazzhr-retired',
        name: 'Retired Co · JazzHR',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'jazzhr-retired' }),
    )
    const ads = await adsOf('Retired Co · JazzHR')
    expect(ads.map((ad) => ad.title)).toEqual(['Frontend Developer (React)'])
  })
})
