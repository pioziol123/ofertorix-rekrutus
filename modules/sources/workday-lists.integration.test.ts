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
  builtPosting,
  builtRead,
  recordedAdNotFound,
  recordedList,
  recordedPages,
  recordedSiteNotFound,
  recordedTenantNotFound,
  workdayService,
  type CompanyAnswer,
  type Posting,
} from '../../tests/fixtures/workday/recorded.ts'
import {
  deliver,
  prepareSyncRunQueue,
  sourcesMigrations,
} from '../../tests/sync-run.fixtures.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type WorkdayCompanySource,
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

/**
 * The list of company sources with two Workday entries added by the test,
 * and nothing else changed (CL-AC02): an enabled company and a disabled one.
 */
const added = vi.hoisted((): WorkdayCompanySource[] => [
  {
    service: 'workday',
    company: 'acmelabs',
    companyName: 'Acme',
    host: 'acmelabs.wd3',
    site: 'External',
    enabled: true,
  },
  {
    service: 'workday',
    company: 'retired',
    companyName: 'Retired Co',
    host: 'retired.wd1',
    site: 'careers',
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

/** Workday as the tests' recorded answers give it; nothing leaves the test. */
const workday = vi.hoisted(() => ({
  companies: {} as Record<string, CompanyAnswer>,
}))

/** Every Workday list of the catalogue the task brings, without the test's. */
const catalogue = () =>
  companySources
    .filter((list) => list.service === 'workday' && !added.includes(list))
    .map((list) => [companySourceId(list), companySourceName(list)] as const)

const zendeskFilter = {
  jobFamilyGroup: [
    '5c7e2781e58b013cfae0600047618a63',
    '1815d3ad6904104bcf0cc0ab3f006a3b',
  ],
}

integration('company lists on Workday on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `wd_lists_${suffix}`
  const queueSchema = `wd_lists_q_${suffix}`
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
    workday.companies = {}
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) =>
      workdayService(workday.companies).fetch(input, init),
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

  /** Captures every request sent to Workday from here on. */
  function captureRequests() {
    const requests: { url: string; body?: unknown }[] = []
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push({
        url: String(input),
        ...(typeof init?.body === 'string'
          ? { body: JSON.parse(init.body) }
          : {}),
      })
      return workdayService(workday.companies).fetch(input, init)
    })
    return requests
  }

  const postman = recordedList('postman')
  const [a, b, c] = postman.postings as [Posting, Posting, Posting]
  /** A list of the given recorded entries of Postman with their reads. */
  const answer = (...postings: Posting[]): CompanyAnswer => ({
    postings,
    reads: postman.reads,
  })
  const idOf = (posting: Posting) =>
    postman.reads[posting.externalPath]!.jobPostingInfo.id as string

  it('CL-AC02: knows a company added as one entry of the list by its id and display name, and syncs it', async () => {
    expect(sourceConnectors.names()).toContain('workday-acmelabs')
    workday.companies.acmelabs = answer(a, b)
    const requests = captureRequests()
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('complete')
    expect(requests[0]!.url).toBe(
      'https://acmelabs.wd3.myworkdayjobs.com/wday/cxs/acmelabs/External/jobs',
    )
    const ads = await adsOf('Acme · Workday')
    expect(ads.map((ad) => ad.title).sort()).toEqual([a.title, b.title].sort())
    expect(ads.every((ad) => ad.company === 'Acme')).toBe(true)
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'workday-acmelabs',
        name: 'Acme · Workday',
      }),
    )
  })

  it('CL-AC03: the history, the source health and the panel include every enabled Workday list with its display name', async () => {
    const lists = catalogue()
    expect(lists).toEqual([
      ['workday-zendesk', 'Zendesk · Workday'],
      ['workday-semrush', 'Semrush · Workday'],
      ['workday-postman', 'Postman · Workday'],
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

  it('CL-AC04: a sync of Postman requested with the panel scope and one with no scope send the same requests without a filter and store every ad', async () => {
    workday.companies.postman = answer(...postman.postings)
    const requests = captureRequests()
    const panel = await syncList('workday-postman', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = requests.splice(0)
    expect(once.filter((r) => r.body)).toEqual(
      [0, 20, 40].map((offset) => ({
        url: 'https://postman.wd108.myworkdayjobs.com/wday/cxs/postman/careers/jobs',
        body: { limit: 20, offset, searchText: '', appliedFacets: {} },
      })),
    )
    expect(once).toHaveLength(3 + 49)
    const plain = await syncList('workday-postman')
    expect(requests).toEqual(once)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('workday-postman')).sort()).toEqual(
      postman.postings.map(idOf).sort(),
    )
    expect(await adsOf('Postman · Workday')).toHaveLength(49)
  })

  it('CL-AC04, WD-AC03: a sync of Zendesk requested with the panel scope and one with no scope both carry its filter and store every ad', async () => {
    const zendesk = recordedList('zendesk')
    workday.companies.zendesk = {
      postings: [],
      pages: recordedPages('zendesk'),
      reads: zendesk.reads,
    }
    const requests = captureRequests()
    const panel = await syncList('workday-zendesk', {
      technology: 'PHP',
      seniority: 'senior',
    })
    const once = requests.splice(0)
    expect(once.filter((r) => r.body)).toEqual([
      {
        url: 'https://zendesk.wd1.myworkdayjobs.com/wday/cxs/zendesk/zendesk/jobs',
        body: {
          limit: 20,
          offset: 0,
          searchText: '',
          appliedFacets: zendeskFilter,
        },
      },
    ])
    const plain = await syncList('workday-zendesk')
    expect(requests).toEqual(once)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability('workday-zendesk')).sort()).toEqual(
      Object.values(zendesk.reads)
        .map((r) => r.jobPostingInfo.id as string)
        .sort(),
    )
    expect(await adsOf('Zendesk · Workday')).toHaveLength(13)
  })

  it('CL-AC05: on a schedule day the schedule requests every enabled Workday list once and no disabled one', async () => {
    const now = new Date('2026-12-04T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = await allSyncs(now)
    expect(syncs.every((item) => item.trigger === 'scheduled')).toBe(true)
    const sources = syncs.map((item) => item.source)
    for (const [id] of catalogue())
      expect(sources.filter((s) => s === id)).toEqual([id])
    expect(sources).toContain('workday-acmelabs')
    expect(sources).not.toContain('workday-retired')
    expect(await requestScheduledSyncs({ now })).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    workday.companies.acmelabs = answer(a, b)
    await syncList('workday-acmelabs')
    workday.companies.acmelabs = answer(a)
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability('workday-acmelabs')).toEqual(
      Object.fromEntries(
        [
          [idOf(a), 'available'],
          [idOf(b), 'unavailable'],
        ].sort(([x], [y]) => x!.localeCompare(y!)),
      ),
    )
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of one ad give an incomplete sync that stores the others once and marks nothing', async () => {
    workday.companies.acmelabs = answer(a, b, c)
    await syncList('workday-acmelabs')
    workday.companies.acmelabs = {
      postings: [
        a,
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an entry built from a recorded one.
        builtPosting(b, { title: undefined }),
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a repeat of a recorded entry.
        a,
        c,
      ],
      // The read of c answers 404 S21, as Workday answers an ad gone by
      // the time it is read.
      reads: {
        [a.externalPath]: postman.reads[a.externalPath]!,
        [c.externalPath]: recordedAdNotFound,
      },
    }
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 1,
      failed: 1,
      stored: 1,
    })
    expect(Object.values(await availability('workday-acmelabs'))).toEqual([
      'available',
      'available',
      'available',
    ])
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('WD-AC04: a list whose later page repeats an ad of an earlier one stores every other ad once, incomplete, and marks nothing', async () => {
    workday.companies.acmelabs = answer(...postman.postings.slice(0, 45))
    const first = await syncList('workday-acmelabs')
    expect(first.status).toBe('complete')
    expect(first.diagnostics).toMatchObject({ stored: 45, pages: 3 })
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): the 30th of 45 recorded entries
    // replaced by a repeat of the 5th, with a total of 45.
    const postings = postman.postings.slice(0, 45)
    postings[29] = postings[4]!
    workday.companies.acmelabs = answer(...postings)
    // ASSUMPTION(oferty-pracy-amk.8/ASM-2): the reading ends where the next
    // page would start past the total of 45.
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('partial')
    expect(run.diagnostics).toMatchObject({ duplicated: 1, stored: 44 })
    expect(run.diagnostics).toMatchObject({ pages: 3 })
    expect(run.markedUnavailable).toBeNull()
    const states = Object.values(await availability('workday-acmelabs'))
    expect(states).toHaveLength(45)
    expect(states.every((s) => s === 'available')).toBe(true)
  })

  it('CL-AC09: an empty list without a filter is a complete sync that marks every ad unavailable', async () => {
    workday.companies.acmelabs = answer(a, b)
    await syncList('workday-acmelabs')
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an empty list, as the design
    // describes it; no recorded Workday list was empty.
    workday.companies.acmelabs = answer()
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(Object.values(await availability('workday-acmelabs'))).toEqual([
      'unavailable',
      'unavailable',
    ])
  })

  it("CL-AC09: Zendesk's filtered list answered empty is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))", async () => {
    workday.companies.zendesk = {
      postings: [],
      pages: recordedPages('zendesk'),
      reads: recordedList('zendesk').reads,
    }
    expect((await syncList('workday-zendesk')).status).toBe('complete')
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an empty list, as the design
    // describes it; no recorded Workday list was empty.
    workday.companies.zendesk = answer()
    const run = await syncList('workday-zendesk')
    // ASSUMPTION(oferty-pracy-amk.1/ASM-3): nothing was stored, so the
    // module's status rule records the incomplete fetch as failed, with the
    // fetch's reason.
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/filter matched no ads/)
    expect(run.markedUnavailable).toBeNull()
    const states = Object.values(await availability('workday-zendesk'))
    expect(states).toHaveLength(13)
    expect(states.every((state) => state === 'available')).toBe(true)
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
    const recorded = postman.reads[a.externalPath]!
    const postings = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an entry built from a recorded one.
      builtPosting(a, { title, externalPath: `/job/Remote/Ad_JR${9000 + i}` }),
    )
    workday.companies.acmelabs = {
      postings,
      reads: Object.fromEntries(
        postings.map((p, i) => [
          p.externalPath,
          // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built from a recorded one.
          builtRead(recorded, { id: `ad-${i}`, title: p.title }),
        ]),
      ),
    }
    const run = await syncList('workday-acmelabs')
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ skipped: 5, stored: 5 })
    const stored = await pool.query<{ title: string }>(
      `SELECT r.payload->>'title' AS title FROM source_ads s
       JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = 'workday-acmelabs' ORDER BY title`,
    )
    expect(stored.rows.map((row) => row.title)).toEqual([...titles.kept].sort())
    expect(
      (await adsOf('Acme · Workday')).map((ad) => ad.title).sort(),
    ).toEqual([...titles.kept].sort())
  })

  it.each([
    ['an unknown careers site (404 S21)', recordedSiteNotFound],
    ['an unknown tenant (422)', recordedTenantNotFound],
  ])(
    'WD-AC05, CL-AC10: %s fails the sync with a message that the list was not found and keeps the ads available',
    async (_case, missing) => {
      workday.companies.acmelabs = answer(a, b)
      await syncList('workday-acmelabs')
      workday.companies.acmelabs = missing
      const run = await syncList('workday-acmelabs')
      expect(run.status).toBe('failed')
      expect(run.error).toMatch(/not found/)
      expect(Object.values(await availability('workday-acmelabs'))).toEqual([
        'available',
        'available',
      ])
    },
  )

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    workday.companies.acmelabs = answer(a, b)
    await syncList('workday-acmelabs')
    let requests = 0
    workday.companies.acmelabs = () => {
      requests++
      return new Response('', { status: 503, headers: { 'retry-after': '0' } })
    }
    const run = await syncList('workday-acmelabs')
    expect(requests).toBe(3)
    expect(run.status).toBe('failed')
    expect(Object.values(await availability('workday-acmelabs'))).toEqual([
      'available',
      'available',
    ])
  }, 15_000)

  it('CL-AC12: a disabled list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    expect(sourceConnectors.names()).toContain('workday-retired')
    // An earlier sync from before the company was withdrawn.
    workday.companies.retired = answer(a)
    const earlier = await admitRun({
      source: 'workday-retired',
      parameters: sourceConnectors.get('workday-retired').scopeParameters(),
      trigger: 'manual',
      scheduleDay: '2026-11-30',
      sendJob: async () => {},
    })
    await deliver(earlier.id, sourceConnectors)
    await expect(requestSync({ source: 'workday-retired' })).rejects.toThrow(
      SourceDisabledError,
    )
    expect((await requestPanelSyncs(['workday-retired'])).outcomes).toEqual([
      { source: 'workday-retired', outcome: 'skipped' },
    ])
    const history = await readSyncHistory({ period: 'all' })
    expect(history.sources).toContainEqual(
      expect.objectContaining({
        id: 'workday-retired',
        name: 'Retired Co · Workday',
        enabled: false,
      }),
    )
    expect(history.items).toContainEqual(
      expect.objectContaining({ id: earlier.id, source: 'workday-retired' }),
    )
    const ads = await adsOf('Retired Co · Workday')
    expect(ads.map((ad) => ad.title)).toEqual([a.title])
  })
})
