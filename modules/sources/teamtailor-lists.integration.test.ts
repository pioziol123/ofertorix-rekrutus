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
  feed,
  guidOf,
  recordedItems,
  recordedNotFound,
  recordedResponse,
  teamtailorService,
  titleOf,
} from '../../tests/fixtures/teamtailor/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type TeamtailorCompanySource,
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
import { readFeedItems } from './infrastructure/adapters/teamtailor/feed.ts'
import { translateTeamtailorItem } from './infrastructure/adapters/teamtailor/translate.ts'

/**
 * The list of company sources with two Teamtailor entries added by the
 * test, and nothing else changed (CL-AC02): an enabled company and a
 * disabled one.
 */
const added = vi.hoisted((): TeamtailorCompanySource[] => [
  {
    service: 'teamtailor',
    company: 'acme',
    companyName: 'Acme',
    host: 'careers.acme.example',
    enabled: true,
  },
  {
    service: 'teamtailor',
    company: 'retired',
    companyName: 'Retired Co',
    host: 'retired.teamtailor.com',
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

/** Teamtailor as the tests' recorded answers give it; nothing leaves the test. */
const teamtailor = vi.hoisted(() => ({
  hosts: {} as Record<string, readonly string[] | ((url: URL) => Response)>,
}))

/** Every Teamtailor list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'teamtailor' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const pageUrl = (host: string, offset = 0) =>
  `https://${host}/jobs.rss?per_page=1000&offset=${offset}`

const acmeHost = 'careers.acme.example'

integration('company lists on Teamtailor on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `tt_lists_${suffix}`
  const queueSchema = `tt_lists_q_${suffix}`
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
    teamtailor.hosts = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) =>
      teamtailorService(teamtailor.hosts).fetch(input),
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

  const [a, b, c] = recordedItems('tecalliance') as [string, string, string]

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('teamtailor-acme')
    teamtailor.hosts[acmeHost] = [a, b]
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('complete')
    const ads = await adsOf('Acme · Teamtailor')
    expect(ads.map((ad) => ad.title).sort()).toEqual(
      [titleOf(a), titleOf(b)].sort(),
    )
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'teamtailor-acme',
        name: 'Acme · Teamtailor',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Teamtailor list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toHaveLength(9)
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
    expect(result.counts).toMatchObject({ requested: 9, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source).sort()).toEqual(
      [...ids].sort(),
    )
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    const host = 'career.tecalliance.net'
    const items = recordedItems('tecalliance')
    teamtailor.hosts[host] = recordedResponse('tecalliance')
    const requests: string[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      requests.push(String(input))
      return teamtailorService(teamtailor.hosts).fetch(input)
    })
    const panel = await syncList('teamtailor-tecalliance', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const plain = await syncList('teamtailor-tecalliance')
    expect(requests).toEqual([pageUrl(host), pageUrl(host)])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(
      Object.keys(await availability('teamtailor-tecalliance')).sort(),
    ).toEqual(items.map(guidOf).sort())
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Teamtailor list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('teamtailor-acme')
    expect(sources).not.toContain('teamtailor-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    teamtailor.hosts[acmeHost] = [a, b]
    await syncList('teamtailor-acme')
    teamtailor.hosts[acmeHost] = [a]
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('teamtailor-acme')).toEqual({
      [guidOf(a)]: 'available',
      [guidOf(b)]: 'unavailable',
    })
  })

  it('CL-AC08: an ad without a title and a repeated ad give an incomplete sync that stores the others once and marks nothing', async () => {
    teamtailor.hosts[acmeHost] = [a, b]
    await syncList('teamtailor-acme')
    teamtailor.hosts[acmeHost] = [
      a,
      // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
      builtItem(c, { title: null }),
      // ASSUMPTION(oferty-pracy-amk.5/ASM-1): a recorded item listed twice.
      a,
    ]
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability('teamtailor-acme')).toEqual({
      [guidOf(a)]: 'available',
      [guidOf(b)]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('TT-AC03: a list read in two pages stores the ads of both, and a repeat on the second page makes the sync incomplete', async () => {
    const [base, ...rest] = recordedItems('tecalliance') as [
      string,
      ...string[],
    ]
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): 1000 items built from a recorded one.
    const built = Array.from({ length: 999 }, (_, i) =>
      builtItem(base, {
        guid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      }),
    )
    teamtailor.hosts[acmeHost] = [base, ...built, ...rest]
    const whole = await syncList('teamtailor-acme')
    expect(whole.status).toBe('complete')
    expect(whole.diagnostics).toMatchObject({ stored: 1015, duplicated: 0 })
    expect(Object.keys(await availability('teamtailor-acme'))).toHaveLength(
      1015,
    )
    // The second page repeats the first ad of the first page.
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): a recorded item listed on both pages.
    teamtailor.hosts[acmeHost] = (url) =>
      new Response(
        feed(
          url.searchParams.get('offset') === '0'
            ? [base, ...built]
            : [base, ...rest.slice(1)],
        ),
      )
    const repeated = await syncList('teamtailor-acme')
    expect(repeated.status).toBe('partial')
    expect(repeated.markedUnavailable).toBeNull()
    expect(repeated.diagnostics).toMatchObject({
      stored: 1014,
      duplicated: 1,
    })
    const unavailable = Object.values(
      await availability('teamtailor-acme'),
    ).filter((value) => value !== 'available')
    expect(unavailable).toEqual([])
  }, 30_000)

  it('CL-AC09: an empty list without a filter, as FXC Intelligence answers it, is a complete sync that marks every ad unavailable', async () => {
    teamtailor.hosts[acmeHost] = [a, b]
    await syncList('teamtailor-acme')
    teamtailor.hosts[acmeHost] = recordedResponse('fxcintel')
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability('teamtailor-acme')).toEqual({
      [guidOf(a)]: 'unavailable',
      [guidOf(b)]: 'unavailable',
    })
  })

  it('CL-AC09: an empty Teamtailor list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // No Teamtailor list has a filter: a test company list with one, built
    // on the shared completeness decision and Teamtailor's translation.
    let answer = feed([a, b])
    const filtered: SourceConnector = {
      name: 'test-teamtailor-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const ads = tally.take(
          readFeedItems(answer).map((item) =>
            translateTeamtailorItem(item, 'Test'),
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
    answer = await recordedResponse('fxcintel')().text()
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability('test-teamtailor-filtered')).toEqual({
      [guidOf(a)]: 'available',
      [guidOf(b)]: 'available',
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
    teamtailor.hosts[acmeHost] = [...titles.skipped, ...titles.kept].map(
      (title, i) =>
        // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
        builtItem(a, {
          guid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          title,
        }),
    )
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'teamtailor-acme' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Teamtailor')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it("CL-R13: Noda's recorded list with two talent pools stores its one job and the sync is complete", async () => {
    teamtailor.hosts['join.noda.live'] = recordedItems('noda')
    const run = await syncList('teamtailor-noda')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 2, stored: 1 })
    expect((await adsOf('Noda · Teamtailor')).map((ad) => ad.title)).toEqual([
      'Account Manager (Fintech/Payments)',
    ])
  })

  it('CL-AC10: a missing list fails with a message that the list was not found and keeps the ads available', async () => {
    teamtailor.hosts[acmeHost] = [a, b]
    await syncList('teamtailor-acme')
    teamtailor.hosts[acmeHost] = recordedNotFound
    const run = await syncList('teamtailor-acme')
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability('teamtailor-acme')).toEqual({
      [guidOf(a)]: 'available',
      [guidOf(b)]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    teamtailor.hosts[acmeHost] = [a, b]
    await syncList('teamtailor-acme')
    let requests = 0
    teamtailor.hosts[acmeHost] = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('teamtailor-acme')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability('teamtailor-acme')).toEqual({
      [guidOf(a)]: 'available',
      [guidOf(b)]: 'available',
    })
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('teamtailor-retired')
    // An earlier sync from before the company was withdrawn.
    teamtailor.hosts['retired.teamtailor.com'] = [a]
    const earlier = await admitRun({
      source: 'teamtailor-retired',
      parameters: sourceConnectors.get('teamtailor-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'teamtailor-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['teamtailor-retired'])).outcomes).toEqual([
      { source: 'teamtailor-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'teamtailor-retired',
        name: 'Retired Co · Teamtailor',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'teamtailor-retired' }),
    )
    const ads = await adsOf('Retired Co · Teamtailor')
    expect(ads.map((ad) => ad.title)).toEqual([titleOf(a)])
  })
})
