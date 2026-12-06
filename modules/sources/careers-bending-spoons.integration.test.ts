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
  builtPosition,
  pageWith,
  pageWithoutData,
  recordedNotFound,
  recordedPage,
  recordedPositions,
  bendingSpoonsSite,
  type Position,
} from '../../tests/fixtures/careers-bending-spoons/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import type { CareersPageCompanySource } from './domain/company-sources.ts'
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
import { translateBendingSpoonsPosition } from './infrastructure/adapters/careers-bending-spoons/translate.ts'

/**
 * Bending Spoons' entry of the list of company sources, as the catalogue holds it,
 * with an enabled flag CL-AC05 and CL-AC12 turn off. Nothing else of the
 * list changes.
 */
const bendingSpoons = vi.hoisted((): CareersPageCompanySource => ({
  service: 'careers',
  company: 'bending-spoons',
  companyName: 'Bending Spoons',
  enabled: true,
}))
vi.mock('./domain/company-source-list.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./domain/company-source-list.ts')>()
  const recorded = original.companySources.find(
    (e) => e.service === 'careers' && e.company === 'bending-spoons',
  )
  if (!recorded || !recorded.enabled)
    throw new Error('No enabled Bending Spoons entry')
  return {
    companySources: original.companySources.map((e) =>
      e === recorded ? bendingSpoons : e,
    ),
  }
})

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

/** Bending Spoons' site as the tests' recorded answers give it. */
const site = vi.hoisted(() => ({
  answer: (() => new Response()) as () => Response,
}))

const source = 'careers-bending-spoons'
const name = 'Bending Spoons · strona kariery'
const pageUrl = 'https://jobs.bendingspoons.com/'

integration('the Bending Spoons careers page on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `cb_bspoons_${suffix}`
  const queueSchema = `cb_bspoons_q_${suffix}`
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
    bendingSpoons.enabled = true
    site.answer = recordedPage
    requests = []
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo) => {
      const answer = bendingSpoonsSite(() => site.answer())
      requests.push(String(input))
      return answer.fetch(input)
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
  async function syncList(scopeRequest?: unknown) {
    const run = await requestSync({ source, scopeRequest })
    await deliver(run.id, sourceConnectors)
    return (await readSyncDetails(run.id))!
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

  /** The ads of the list through the read of ads. */
  const ads = async () =>
    (await readCurrentAds()).filter((ad) => ad.source === name)

  /** Availability of each stored ad of the list, by its id at the source. */
  async function availability() {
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

  const [a, b, c] = recordedPositions() as [Position, Position, Position]

  it('CL-AC03: the history, the source health and the panel include the enabled list with its display name', async () => {
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: source,
        name,
        enabled: true,
        marksUnavailable: true,
      }),
    )
    const health = await readSourceHealth()
    expect(health.warnings).toContainEqual(
      expect.objectContaining({ source, name }),
    )
    const result = await requestPanelSyncs([source])
    expect(result.counts).toMatchObject({ requested: 1, skipped: 0 })
    expect((await allSyncs()).map((item) => item.source)).toEqual([source])
  })

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same request and store every ad', async () => {
    const panel = await syncList({ technology: 'PHP', seniority: 'senior' })
    const plain = await syncList()
    expect(requests).toEqual([pageUrl, pageUrl])
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    const ids = recordedPositions().map((p) => p.id)
    expect(Object.keys(await availability()).sort()).toEqual([...ids].sort())
    const read = await ads()
    expect(read).toHaveLength(8)
    expect(read.every((ad) => ad.company === 'Bending Spoons')).toBe(true)
  })

  it('CB-AC02: an ad stored from the recorded page reads through the read of current ads with the fields of CB-R03 (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    await syncList()
    const read = await ads()
    const byId = (id: string) => read.find((ad) => ad.url?.endsWith(`/${id}`))!
    const office = byId('65893b45cc0b3cab8f5473a7')
    expect(office).toMatchObject({
      title: 'Bookkeeper',
      company: 'Bending Spoons',
      source: name,
      url: 'https://jobs.bendingspoons.com/positions/65893b45cc0b3cab8f5473a7',
      locations: ['Milan (Italy)', 'Madrid (Spain)', 'Warsaw (Poland)'],
      mode: 'office',
      hours: 'permanent, fixed_term, full_time',
      salaries: [],
      seniority: null,
      published: null,
      validTo: null,
    })
    expect(office.description).toMatch(
      /^At Bending Spoons, we’re striving to build one of the all-time great companies\./,
    )
    expect(office.description).toContain(
      '\n\nResponsibilities\nManage invoicing and reconciliations.',
    )
    expect(office.description).toContain(
      '\n\nRequirements\nReasoning ability: Given the necessary knowledge',
    )
    expect(office.description).toContain(
      '\n\nWhat we offer\nIncredibly talented, entrepreneurial teams: ',
    )
    expect(byId('6a7997d9b72fd0b9be016bca')).toMatchObject({
      title: 'Legal counsel, US',
      locations: [
        'New York (NY)',
        'Boston (MA)',
        'Miami (FL)',
        'Atlanta (GA)',
        'United States',
      ],
      mode: 'remote',
    })
    expect(read.filter((ad) => ad.mode === 'remote')).toHaveLength(2)
    expect(read.filter((ad) => ad.mode === 'office')).toHaveLength(6)
  })

  it('CB-AC02: a position with neither remote work nor an office reads with no work mode', async () => {
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
    site.answer = () => pageWith([builtPosition(a, { officeLocations: [] })])
    await syncList()
    expect((await ads()).map((ad) => ad.mode)).toEqual([null])
  })

  it('CB-AC04: a page without its data block fails, saying the layout changed, and the ads stay available', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    site.answer = pageWithoutData
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/layout changed/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CB-AC05: a closed position is not stored, a known one that closed becomes unavailable, and the sync is complete', async () => {
    site.answer = () => pageWith([a, b])
    expect((await syncList()).status).toBe('complete')
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): positions built from recorded
    // ones; every recorded position is "active".
    const newId = 'ffffffffffffffffffffffff'
    site.answer = () =>
      pageWith([
        a,
        builtPosition(b, { status: 'closed' }),
        builtPosition(c, { id: newId, status: 'closed' }),
      ])
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 2, stored: 1 })
    expect(run.markedUnavailable).toBe(1)
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
    const revisions = await pool.query<{ external_id: string; n: number }>(
      `SELECT s.external_id, count(r.id)::int AS n FROM source_ads s
       JOIN source_ad_revisions r ON r.source_ad_id = s.id
       WHERE s.source = $1 GROUP BY s.external_id`,
      [source],
    )
    expect(
      Object.fromEntries(revisions.rows.map((r) => [r.external_id, r.n])),
    ).toEqual({ [a.id]: 1, [b.id]: 1 })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
    expect(
      (await ads()).map((ad) => [ad.title, ad.availability]).sort(),
    ).toEqual([
      [a.jobTitle, 'available'],
      [b.jobTitle, 'unavailable'],
    ])
  })

  it('CL-AC05: on a schedule day the schedule requests the enabled list once, and none when it is disabled', async () => {
    const now = new Date('2026-12-06T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = (await allSyncs(now)).filter((item) => item.source === source)
    expect(syncs).toHaveLength(1)
    expect(syncs[0]!.trigger).toBe('scheduled')
    expect(await requestScheduledSyncs({ now })).toEqual([])
    await pool.query('TRUNCATE source_sync_runs, source_scopes CASCADE')
    bendingSpoons.enabled = false
    await requestScheduledSyncs({ now })
    expect(
      (await allSyncs(now)).filter((item) => item.source === source),
    ).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    site.answer = () => pageWith([a])
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC08: a position without a title and a repeated position give an incomplete sync that stores the others once and marks nothing', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    site.answer = () =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
        builtPosition(c, { jobTitle: null }),
        // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a recorded position listed twice.
        a,
      ])
    const run = await syncList()
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({ rejected: 1, duplicated: 1 })
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list is a complete sync that marks every ad unavailable', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): the recorded page with every
    // position left out.
    site.answer = () => pageWith([])
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability()).toEqual({
      [a.id]: 'unavailable',
      [b.id]: 'unavailable',
    })
  })

  it('CL-AC09: an empty list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // The careers page has no filter: a test company list with one, built
    // on the shared completeness decision and Bending Spoons' translation.
    let answer: readonly Position[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-careers-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const stored = tally.take(
          answer.map((v) => translateBendingSpoonsPosition(v, 'Test')),
        )
        if (stored.length) await onBatch(stored)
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
    answer = []
    const run = await syncFiltered()
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    const rows = await pool.query<{ availability: string }>(
      'SELECT availability FROM source_ads WHERE source=$1',
      [filtered.name],
    )
    expect(rows.rows.map((r) => r.availability)).toEqual([
      'available',
      'available',
    ])
  })

  it('CL-AC10: the page answered "not found" fails the sync, saying the list was not found, and the ads stay available', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    site.answer = recordedNotFound
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    site.answer = () => pageWith([a, b])
    await syncList()
    let count = 0
    site.answer = () => {
      count++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList()
    expect(count).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability()).toEqual({
      [a.id]: 'available',
      [b.id]: 'available',
    })
  }, 15_000)

  it('CL-AC12: disabled, the list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    site.answer = () => pageWith([a])
    const earlier = await syncList()
    bendingSpoons.enabled = false
    await expect(requestSync({ source })).rejects.toThrow(SourceDisabledError)
    expect((await requestPanelSyncs([source])).outcomes).toEqual([
      { source, outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({ id: source, name, enabled: false }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source }),
    )
    expect((await ads()).map((ad) => ad.title)).toEqual([a.jobTitle])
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
    site.answer = () =>
      pageWith(
        [...titles.skipped, ...titles.kept].map((title, i) =>
          // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
          builtPosition(a, { id: `built${i}`, jobTitle: title }),
        ),
      )
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = $1 ORDER BY title`,
      [source],
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect((await ads()).map((ad) => ad.title).sort()).toEqual(
      [...titles.kept].sort(),
    )
  })
})
