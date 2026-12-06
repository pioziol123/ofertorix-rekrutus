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
  builtJob,
  builtRead,
  idOf,
  jobsOf,
  listPage,
  outsideDigitalSite,
  pageWithoutData,
  recordedAnswers,
  recordedBuildId,
  recordedNotFound,
  titleOf,
  type Job,
  type SiteAnswer,
} from '../../tests/fixtures/careers-outside-digital/recorded.ts'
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
import { translateOutsideDigitalJob } from './infrastructure/adapters/careers-outside-digital/translate.ts'

/**
 * Outside Digital's entry of the list of company sources, as the catalogue
 * holds it, with an enabled flag CL-AC05 and CL-AC12 turn off. Nothing else
 * of the list changes.
 */
const outsideDigital = vi.hoisted((): CareersPageCompanySource => ({
  service: 'careers',
  company: 'outside-digital',
  companyName: 'Outside Digital',
  enabled: true,
}))
vi.mock('./domain/company-source-list.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./domain/company-source-list.ts')>()
  const recorded = original.companySources.find(
    (e) => e.service === 'careers' && e.company === 'outside-digital',
  )
  if (!recorded || !recorded.enabled)
    throw new Error('No enabled Outside Digital entry')
  return {
    companySources: original.companySources.map((e) =>
      e === recorded ? outsideDigital : e,
    ),
  }
})

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

const recorded = recordedAnswers()

/** Outside Digital's site as the tests' recorded answers give it. */
const site = vi.hoisted(() => ({
  answer: null as unknown as SiteAnswer,
}))

const source = 'careers-outside-digital'
const name = 'Outside Digital · strona kariery'
const pageUrl = 'https://outside.digital/career'
const readUrl = (job: Job, build = recordedBuildId) =>
  `https://outside.digital/_next/data/${build}/career/${idOf(job)}.json`

integration('the Outside Digital careers page on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `co_outside_${suffix}`
  const queueSchema = `co_outside_q_${suffix}`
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
    outsideDigital.enabled = true
    site.answer = { list: recorded.list, ads: recorded.ads }
    requests = []
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return outsideDigitalSite(() => site.answer).fetch(input, init)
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

  /** The recorded jobs given, with the recorded reads of the ads. */
  const listing = (...chosen: Job[]): SiteAnswer => ({
    list: chosen,
    ads: recorded.ads,
  })

  const jobs = jobsOf(recorded.list)
  const [a, b, c, d] = jobs as [Job, Job, Job, Job]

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

  it('CL-AC04: a sync requested with the panel scope and one with no scope send the same requests and store every ad', async () => {
    const panel = await syncList({ technology: 'PHP', seniority: 'senior' })
    const sent = requests
    requests = []
    const plain = await syncList()
    const perSync = [pageUrl, ...jobs.map((job) => readUrl(job))]
    expect(sent).toEqual(perSync)
    expect(requests).toEqual(perSync)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability()).sort()).toEqual(
      jobs.map(idOf).sort(),
    )
    const read = await ads()
    expect(read).toHaveLength(6)
    expect(read.every((ad) => ad.company === 'Outside Digital')).toBe(true)
  })

  it('CO-AC02: an ad stored from the recorded list and ad content reads through the read of current ads with the fields of CO-R03', async () => {
    site.answer = listing(a)
    await syncList()
    const [ad] = await ads()
    expect(ad).toMatchObject({
      title: 'Sales Development Representative',
      company: 'Outside Digital',
      source: name,
      url: 'https://outside.digital/career/3',
      locations: ['USA, Los Angeles'],
      seniority: '2 years+',
      published: '2022-11-10T21:44:05.045Z',
      mode: null,
      hours: null,
      salaries: [],
      validTo: null,
    })
    expect(ad!.description).toMatch(
      /^At Outside Digital, we are rebels and non-conformists/,
    )
  })

  it('CO-AC04: a page without the list fails, saying the page layout changed, and the ads stay available', async () => {
    site.answer = listing(a, b)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page without its
    // data block.
    site.answer = { list: pageWithoutData(), ads: recorded.ads }
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/layout changed/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  })

  /**
   * The careers page first gives an old build number, as before a site
   * update, and every later read of it gives `fresh`; the site answers the
   * reads of ads under the recorded build number only.
   */
  // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page given first
  // with an old build number and then with `fresh`, as a site update would
  // give it; the reads under another build number than the recorded one
  // are answered the site's recorded 404.
  const staleThenFresh = (chosen: Job[], fresh: string): SiteAnswer => {
    let lists = 0
    return {
      list: () => {
        lists++
        return new Response(
          listPage(chosen, lists === 1 ? 'oldBuild123' : fresh),
        )
      },
      ads: recorded.ads,
    }
  }

  it('CO-AC05: an ad whose read answers "not found" is stored after a fresh read of the page gives a new build number, and the sync is complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a built site update.
    site.answer = staleThenFresh([a, b], recordedBuildId)
    const run = await syncList()
    expect(requests).toEqual([
      pageUrl,
      readUrl(a, 'oldBuild123'),
      pageUrl,
      readUrl(a),
      readUrl(b),
    ])
    expect(run.status).toBe('complete')
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  })

  it('CO-AC05: an ad whose second read fails too is skipped and the sync is incomplete', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a built site update.
    site.answer = listing(a, b)
    await syncList()
    requests = []
    // The fresh page gives the old build number again, so the second read
    // of each ad answers "not found" too.
    site.answer = staleThenFresh([a, b], 'oldBuild123')
    const run = await syncList()
    expect(requests).toEqual([
      pageUrl,
      readUrl(a, 'oldBuild123'),
      pageUrl,
      readUrl(a, 'oldBuild123'),
      readUrl(b, 'oldBuild123'),
      pageUrl,
      readUrl(b, 'oldBuild123'),
    ])
    // Nothing was stored, so the module's status rule records the
    // incomplete fetch as failed; no ad changes availability either way.
    expect(run.status).toBe('failed')
    expect(run.diagnostics).toMatchObject({ failed: 2, stored: 0 })
    expect(run.markedUnavailable).toBeNull()
    // With one ad read under the fresh build number and one that fails
    // twice, the sync is incomplete.
    site.answer = {
      ...staleThenFresh([a, b], recordedBuildId),
      ads: { [idOf(b)]: recorded.ads[idOf(b)]! },
    }
    const partial = await syncList()
    expect(partial.status).toBe('partial')
    expect(partial.diagnostics).toMatchObject({ failed: 1, stored: 1 })
    expect(partial.markedUnavailable).toBeNull()
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  })

  it('CL-AC05: on a schedule day the schedule requests the enabled list once, and none when it is disabled', async () => {
    const now = new Date('2026-12-06T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = (await allSyncs(now)).filter((item) => item.source === source)
    expect(syncs).toHaveLength(1)
    expect(syncs[0]!.trigger).toBe('scheduled')
    expect(await requestScheduledSyncs({ now })).toEqual([])
    await pool.query('TRUNCATE source_sync_runs, source_scopes CASCADE')
    outsideDigital.enabled = false
    await requestScheduledSyncs({ now })
    expect(
      (await allSyncs(now)).filter((item) => item.source === source),
    ).toEqual([])
  })

  it('CL-AC06: a complete sync without an earlier ad marks it unavailable and counts one', async () => {
    site.answer = listing(a, b)
    await syncList()
    site.answer = listing(a)
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(1)
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'unavailable',
    })
    expect(
      (await ads()).map((ad) => [ad.title, ad.availability]).sort(),
    ).toEqual(
      [
        [titleOf(a), 'available'],
        [titleOf(b), 'unavailable'],
      ].sort(),
    )
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of an ad give an incomplete sync that stores the others once and marks nothing', async () => {
    site.answer = listing(a, b)
    await syncList()
    site.answer = {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a job built from a
        // recorded one without its title on the list.
        builtJob(c, { without: ['job'] }),
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a recorded job listed twice.
        a,
        d,
      ],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded read of the
        // ad without a title on the list, with an empty name.
        [idOf(c)]: builtRead(recorded.ads[idOf(c)]!, (details) => ({
          ...details,
          name: '',
        })),
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the read of the fourth ad
        // answered with the site's recorded 404 of an ad it does not have,
        // also after a fresh read of the page.
        [idOf(d)]: recordedNotFound,
      },
    }
    const run = await syncList()
    expect(run.status).toBe('partial')
    expect(run.markedUnavailable).toBeNull()
    expect(run.diagnostics).toMatchObject({
      rejected: 1,
      duplicated: 1,
      failed: 1,
      stored: 1,
    })
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list is a complete sync that marks every ad unavailable', async () => {
    site.answer = listing(a, b)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page with every
    // job left out.
    site.answer = { list: listPage([]), ads: {} }
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability()).toEqual({
      [idOf(a)]: 'unavailable',
      [idOf(b)]: 'unavailable',
    })
  })

  it('CL-AC09: an empty list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // The careers page has no filter: a test company list with one, built
    // on the shared completeness decision and Outside Digital's
    // translation of a listed job.
    let answer: readonly Job[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-careers-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const stored = tally.take(
          answer.map((job) => translateOutsideDigitalJob(job, 'Test')),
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
    site.answer = listing(a, b)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    site.answer = { list: recordedNotFound, ads: recorded.ads }
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  })

  it('CL-AC11: a server error to every request fails the sync and keeps the ads available', async () => {
    site.answer = listing(a, b)
    await syncList()
    let count = 0
    site.answer = {
      list: () => {
        count++
        return new Response('', {
          status: 503,
          headers: { 'retry-after': '0' },
        })
      },
      ads: recorded.ads,
    }
    const run = await syncList()
    expect(count).toBe(3)
    expect(run.status).toBe('failed')
    expect(await availability()).toEqual({
      [idOf(a)]: 'available',
      [idOf(b)]: 'available',
    })
  }, 15_000)

  it('CL-AC12: disabled, the list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    site.answer = listing(a)
    const earlier = await syncList()
    outsideDigital.enabled = false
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
    expect((await ads()).map((ad) => [ad.title, ad.source])).toEqual([
      [titleOf(a), name],
    ])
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
    site.answer = {
      // ASSUMPTION(oferty-pracy-amk.30/ASM-1): jobs built from a recorded
      // one with the titles of CL-AC13 and new ids, each read the recorded
      // read with that title.
      list: all.map((title, i) => builtJob(a, { id: 900 + i, job: title })),
      ads: Object.fromEntries(
        all.map((title, i) => [
          String(900 + i),
          builtRead(recorded.ads[idOf(a)]!, (details) => ({
            ...details,
            id: 900 + i,
            name: title,
          })),
        ]),
      ),
    }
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
