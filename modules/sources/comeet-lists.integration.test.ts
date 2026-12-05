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
  builtCareersPage,
  builtPosition,
  careersPageUrl,
  comeetService,
  companyUid,
  fakeKey,
  recordedCareersPage,
  recordedPositions,
  recordedRefused,
  withoutCareersKey,
  chaosLabsPageWithoutAds,
  type ListAnswer,
  type Position,
} from '../../tests/fixtures/comeet/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type ComeetCompanySource,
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
import { readPositions } from './infrastructure/adapters/comeet/connector.ts'
import { translateComeetPosition } from './infrastructure/adapters/comeet/translate.ts'

/**
 * The list of company sources with two Comeet entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): ComeetCompanySource[] => [
  {
    service: 'comeet',
    company: 'acmelabs',
    companyName: 'Acme',
    uid: 'AC.001',
    careersPage: 'https://careers.acme.test/jobs',
    enabled: true,
  },
  {
    service: 'comeet',
    company: 'retired',
    companyName: 'Retired Co',
    uid: 'RT.001',
    careersPage: 'https://retired.test/careers',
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

/** The keys of the companies the test adds. */
const acmeKey = 'ACMETESTKEY000000000000000000001'
const retiredKey = 'RETIREDTESTKEY000000000000000002'

/**
 * Comeet and the careers pages as the tests' recorded answers give them;
 * nothing leaves the test. Each company's page is its recorded page, and
 * each list answers the recorded positions unless a test sets `lists`.
 */
const comeet = vi.hoisted(() => ({
  pages: {} as Record<string, string | (() => Response)>,
  lists: {} as Record<string, ListAnswer>,
}))

/** Every Comeet list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'comeet' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

// ASSUMPTION(oferty-pracy-amk.13/ASM-3): the list is asked with `details=true`,
// which gives the description sections as `details`.
const listUrl = (uid: string, key: string) =>
  `https://www.comeet.co/careers-api/2.0/company/${uid}/positions?token=${key}&details=true`

/** The service as `comeet` holds it now, with every request recorded. */
function service() {
  return comeetService(
    {
      [careersPageUrl.musegroup]: recordedCareersPage('musegroup'),
      [careersPageUrl.superplay]: recordedCareersPage('superplay'),
      [careersPageUrl.chaoslabs]: recordedCareersPage('chaoslabs'),
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): the pages of the companies the
      // test adds are built from Muse Group's recorded page.
      [added[0]!.careersPage]: builtCareersPage(added[0]!.uid, acmeKey),
      [added[1]!.careersPage]: builtCareersPage(added[1]!.uid, retiredKey),
      ...comeet.pages,
    },
    {
      [companyUid.musegroup]: {
        key: fakeKey.musegroup,
        answer: comeet.lists.musegroup ?? recordedPositions('musegroup'),
      },
      [companyUid.superplay]: {
        key: fakeKey.superplay,
        answer: comeet.lists.superplay ?? recordedPositions('superplay'),
      },
      [companyUid.chaoslabs]: {
        key: fakeKey.chaoslabs,
        answer: comeet.lists.chaoslabs ?? recordedPositions('chaoslabs'),
      },
      [added[0]!.uid]: { key: acmeKey, answer: comeet.lists.acmelabs ?? [] },
      [added[1]!.uid]: { key: retiredKey, answer: comeet.lists.retired ?? [] },
    },
  )
}

integration('company lists on Comeet on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `cm_lists_${suffix}`
  const queueSchema = `cm_lists_q_${suffix}`
  const previousQueueSchema = process.env.PG_BOSS_SCHEMA
  let admin: Pool
  let pool: Pool
  let requests: string[] = []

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
    comeet.pages = {}
    comeet.lists = {}
    requests = []
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      const answered = service()
      const response = answered.fetch(input)
      requests.push(...answered.requests)
      return response
    })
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

  /** Every stored record of the syncs and ads, as text. */
  async function storedText() {
    const tables = [
      'source_sync_runs',
      'source_scopes',
      'source_ads',
      'source_ad_revisions',
    ]
    const texts = []
    for (const table of tables) {
      const rows = await pool.query(`SELECT * FROM ${table}`)
      texts.push(JSON.stringify(rows.rows))
    }
    return texts.join('\n')
  }

  // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a company the test adds is
  // answered SuperPlay's recorded positions: a Comeet position holds its
  // company's links, which no test reads.
  const acme = 'acmelabs'
  const [a, b, c] = recordedPositions('superplay') as [
    Position,
    Position,
    Position,
  ]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('comeet-acmelabs')
    comeet.lists[acme] = [a, b]
    const run = await syncList('comeet-acmelabs')
    expect(requests).toEqual([
      'https://careers.acme.test/jobs',
      listUrl('AC.001', acmeKey),
    ])
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Comeet')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.name, b.name].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: 'comeet-acmelabs', name: 'Acme · Comeet' }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Comeet list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([
      ['comeet-musegroup', 'Muse Group · Comeet'],
      ['comeet-superplay', 'SuperPlay · Comeet'],
      ['comeet-chaoslabs', 'Chaos Labs · Comeet'],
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
    expect(result.counts).toMatchObject({ requested: 3, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    const panel = await syncList('comeet-chaoslabs', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('comeet-chaoslabs')
    const both = [
      careersPageUrl.chaoslabs,
      listUrl('E8.007', fakeKey.chaoslabs),
    ]
    expect(requests).toEqual([...both, ...both])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('comeet-chaoslabs')).sort()).toEqual(
      recordedPositions('chaoslabs')
        .map((p) => p.uid)
        .sort(),
    )
    const ads = await adsOf('Chaos Labs · Comeet')
    expect(ads).toHaveLength(6)
    expect(ads.every((ad) => ad.company === 'Chaos Labs')).toBe(true)
  })

  it('CM-AC02: an ad stored from a recorded response reads with the fields of CM-R02', async () => {
    const run = await syncList('comeet-musegroup')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 1, stored: 5 })
    const ad = (await adsOf('Muse Group · Comeet')).find(
      (item) => item.title === 'Information Security Specialist',
    )
    expect(ad).toMatchObject({
      title: 'Information Security Specialist',
      company: 'Muse Group',
      url: 'https://www.mu.se/positions/position-dc_177',
      locations: ['Sofia, Bulgaria'],
      mode: 'hybrid',
      published: null,
      validTo: null,
      salaries: [],
    })
    expect(ad!.description).toMatch(/^Description\n/)
  })

  it('CM-AC03: each sync reads the careers page first and asks Comeet with the UID and that key, and nothing stored holds the key', async () => {
    await syncList('comeet-musegroup')
    expect(requests).toEqual([
      careersPageUrl.musegroup,
      listUrl('FA.001', fakeKey.musegroup),
    ])
    comeet.lists.musegroup = () => new Response('', { status: 503 })
    const failed = await syncList('comeet-musegroup')
    expect(failed.status).toBe('failed')
    expect(failed.error).toBe('Comeet HTTP 503 for company FA.001')
    comeet.lists.musegroup = recordedRefused
    const refused = await syncList('comeet-musegroup')
    expect(refused.status).toBe('failed')
    const stored = await storedText()
    expect(stored).toContain('FA.001')
    expect(stored).not.toContain(fakeKey.musegroup)
  }, 15_000)

  it('CM-AC04: a careers page without the key fails the sync, asks Comeet nothing and keeps every ad available', async () => {
    await syncList('comeet-superplay')
    const before = await availability('comeet-superplay')
    expect(Object.values(before)).toHaveLength(4)
    requests = []
    comeet.pages[careersPageUrl.superplay] = withoutCareersKey('superplay')
    const run = await syncList('comeet-superplay')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/key could not be read/)
    expect(requests).toEqual([careersPageUrl.superplay])
    expect(requests.some((url) => url.includes('comeet.co'))).toBe(false)
    expect(await availability('comeet-superplay')).toEqual(before)
    expect(Object.values(before).every((v) => v === 'available')).toBe(true)
  })

  it('CM-AC04: a Chaos Labs page that lists no ad fails the sync, asks Comeet nothing and keeps every ad available (CM-R04)', async () => {
    await syncList('comeet-chaoslabs')
    const before = await availability('comeet-chaoslabs')
    expect(Object.values(before)).toHaveLength(6)
    expect(Object.values(before).every((v) => v === 'available')).toBe(true)
    requests = []
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Chaos Labs' recorded page with
    // every listed ad removed from its page data.
    comeet.pages[careersPageUrl.chaoslabs] = chaosLabsPageWithoutAds()
    const run = await syncList('comeet-chaoslabs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/key could not be read/)
    expect(run.markedUnavailable).toBeNull()
    expect(requests).toEqual([careersPageUrl.chaoslabs])
    expect(await availability('comeet-chaoslabs')).toEqual(before)
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Comeet list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('comeet-acmelabs')
    expect(sources).not.toContain('comeet-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    comeet.lists[acme] = [a, b]
    await syncList('comeet-acmelabs')
    comeet.lists[acme] = [a]
    const run = await syncList('comeet-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('comeet-acmelabs')).toEqual({
      [a.uid]: 'available',
      [b.uid]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    comeet.lists[acme] = [a, b]
    await syncList('comeet-acmelabs')
    comeet.lists[acme] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      builtPosition(c, { name: undefined }),
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a recorded position listed twice.
      a,
    ]
    const run = await syncList('comeet-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('comeet-acmelabs')).toEqual({
      [a.uid]: 'available',
      [b.uid]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list without a filter is a complete sync that marks every ad unavailable (ASSUMPTION(oferty-pracy-amk.13/ASM-1))', async () => {
    comeet.lists[acme] = [a, b]
    await syncList('comeet-acmelabs')
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): the empty array the design
    // proposes; no Comeet list without ads was recorded.
    comeet.lists[acme] = []
    const run = await syncList('comeet-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('comeet-acmelabs')).toEqual({
      [a.uid]: 'unavailable',
      [b.uid]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Comeet list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // Comeet offers no filter: a test company list with one, built on the
    // shared completeness decision and Comeet's reading and translation.
    let answer = JSON.stringify([a, b])
    const filtered: SourceConnector = {
      name: 'test-comeet-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          readPositions(answer).map((position) =>
            translateComeetPosition(position, 'Test', 'TESTKEY0000000000'),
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
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): the empty array the design proposes.
    answer = '[]'
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-comeet-filtered')).toEqual({
      [a.uid]: 'available',
      [b.uid]: 'available',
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
    comeet.lists[acme] = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      builtPosition(a, { uid: `9${i}.000`, name: title }),
    )
    const run = await syncList('comeet-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'comeet-acmelabs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await adsOf('Acme · Comeet')).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })

  it("CL-R13: Muse Group's recorded list stores its jobs, skipping its talent pool, and the sync is complete", async () => {
    const run = await syncList('comeet-musegroup')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 1, stored: 5 })
    expect(
      (await adsOf('Muse Group · Comeet')).map((ad) => ad.title),
    ).not.toContain('Talent Pool')
  })

  it('CL-AC10: Comeet refusing the company fails with a message that the list was not found and keeps the ads available (ASSUMPTION(oferty-pracy-amk.13/ASM-2))', async () => {
    comeet.lists[acme] = [a, b]
    await syncList('comeet-acmelabs')
    // Comeet's recorded answer to an unknown company and to a wrong key.
    comeet.lists[acme] = recordedRefused
    const run = await syncList('comeet-acmelabs')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('comeet-acmelabs')).toEqual({
      [a.uid]: 'available',
      [b.uid]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    comeet.lists[acme] = [a, b]
    await syncList('comeet-acmelabs')
    let attempts = 0
    comeet.lists[acme] = () => {
      attempts++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('comeet-acmelabs')
    expect(attempts).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('comeet-acmelabs')).toEqual({
      [a.uid]: 'available',
      [b.uid]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('comeet-retired')
    // An earlier sync from before the company was withdrawn.
    comeet.lists.retired = [a]
    const earlier = await admitRun({
      source: 'comeet-retired',
      parameters: sourceConnectors.get('comeet-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'comeet-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['comeet-retired'])).outcomes).toEqual([
      { source: 'comeet-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'comeet-retired',
        name: 'Retired Co · Comeet',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'comeet-retired' }),
    )
    const ads = await adsOf('Retired Co · Comeet')
    expect(ads.map((ad) => ad.title)).toEqual([a.name])
  })
})
