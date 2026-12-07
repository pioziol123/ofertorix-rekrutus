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
  builtItem,
  itemsOf,
  immigramSite,
  listPage,
  pageWithChangedLists,
  pageWithoutBlock,
  pageWithoutItemsOrMarker,
  recordedNotFound,
  recordedPages,
  slugOf,
  titleOf,
  type SiteAnswer,
} from '../../tests/fixtures/careers-immigram/recorded.ts'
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
import { translateImmigramCard } from './infrastructure/adapters/careers-immigram/translate.ts'

/**
 * Immigram's entry of the list of company sources, as the catalogue holds it,
 * with an enabled flag CL-AC05 and CL-AC12 turn off. Nothing else of the
 * list changes.
 */
const immigram = vi.hoisted((): CareersPageCompanySource => ({
  service: 'careers',
  company: 'immigram',
  companyName: 'Immigram',
  enabled: true,
}))
vi.mock('./domain/company-source-list.ts', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./domain/company-source-list.ts')>()
  const recorded = original.companySources.find(
    (e) => e.service === 'careers' && e.company === 'immigram',
  )
  if (!recorded || !recorded.enabled)
    throw new Error('No enabled Immigram entry')
  return {
    companySources: original.companySources.map((e) =>
      e === recorded ? immigram : e,
    ),
  }
})

const integration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip

const recorded = recordedPages()

/** Immigram's site as the tests' recorded answers give it. */
const site = vi.hoisted(() => ({
  answer: null as unknown as SiteAnswer,
}))

const source = 'careers-immigram'
const name = 'Immigram · strona kariery'
const pageUrl = 'https://www.immigram.io/career'

integration('the Immigram careers page on a real database', () => {
  const suffix = randomUUID().replaceAll('-', '')
  const schema = `ci_immigram_${suffix}`
  const queueSchema = `ci_immigram_q_${suffix}`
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
    immigram.enabled = true
    site.answer = { list: recorded.list, ads: recorded.ads }
    requests = []
    // The connectors' HTTP helper reads the global fetch at each request.
    vi.stubGlobal('fetch', (input: URL | RequestInfo, init?: RequestInit) => {
      requests.push(String(input))
      return immigramSite(() => site.answer).fetch(input, init)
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

  /** The recorded items given, with the recorded ad pages. */
  const listing = (...items: string[]): SiteAnswer => ({
    list: items,
    ads: recorded.ads,
  })

  const items = itemsOf(recorded.list)
  const [a, b, c] = items as [string, string, string]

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
    const perSync = [
      pageUrl,
      ...items.map((item) => `https://www.immigram.io/career/${slugOf(item)}`),
    ]
    expect(sent).toEqual(perSync)
    expect(requests).toEqual(perSync)
    expect([panel.status, plain.status]).toEqual(['complete', 'complete'])
    expect(Object.keys(await availability()).sort()).toEqual(
      items.map(slugOf).sort(),
    )
    const read = await ads()
    expect(read).toHaveLength(3)
    expect(read.every((ad) => ad.company === 'Immigram')).toBe(true)
  })

  it('CI-AC02: an ad stored from the recorded list and ad page reads through the read of current ads with the fields of CI-R03 (ASSUMPTION(oferty-pracy-amk.34/ASM-2), ASSUMPTION(oferty-pracy-amk.34/ASM-3))', async () => {
    site.answer = listing(c)
    await syncList()
    const [read] = await ads()
    expect(read).toMatchObject({
      title: 'IT Copywriter',
      company: 'Immigram',
      source: name,
      url: 'https://www.immigram.io/career/it-copywriter',
      locations: [],
      mode: 'remote',
      hours: 'Full-time',
      salaries: [],
      // ASSUMPTION(oferty-pracy-amk.34/ASM-2): the parameters are told apart by their icons.
      seniority: '2+ years of experience',
      published: null,
      validTo: null,
    })
    // ASSUMPTION(oferty-pracy-amk.34/ASM-3): the lead paragraph, then the main text.
    expect(read!.description).toMatch(
      /^We are looking for an experienced IT Copywriter[\s\S]*\n/,
    )
    expect(read!.description).not.toMatch(/<[a-z/]/)
    const stored = await pool.query<{ record: unknown; content: unknown }>(
      `SELECT r.payload->'sourceRecord' AS record, r.payload AS content
       FROM source_ads s JOIN source_ad_revisions r ON r.id = s.current_revision_id
       WHERE s.source = $1`,
      [source],
    )
    expect(stored.rows[0]!.record).toMatchObject({
      card: { title: 'IT Copywriter', params: ['Full-time', 'Remote'] },
      title: 'IT Copywriter',
      params: [
        { icon: 'icon-brief', value: '2+ years of experience' },
        { icon: 'icon-clock', value: 'Full-time' },
        { icon: 'icon-map', value: 'Remote' },
      ],
      description: expect.stringMatching(/^<p>We are looking for/),
    })
    expect(stored.rows[0]!.content).toMatchObject({
      isRemote: true,
      isHybrid: false,
      contractTime: 'Full-time',
      experienceLevel: '2+ years of experience',
      validFrom: null,
      validTo: null,
      salaries: [],
    })
  })

  it('CI-AC02: each mode word of the ad page, and none, reads as its work mode', async () => {
    const words: [string | null, string | null][] = [
      ['Remote', 'remote'],
      ['Hybrid', 'hybrid'],
      ['Office', 'office'],
      [null, null],
    ]
    for (const [word, mode] of words) {
      site.answer = {
        list: [c],
        ads: {
          // ASSUMPTION(oferty-pracy-amk.34/ASM-1): every recorded ad page
          // gives "Remote"; the other words and no mode are built from it.
          [slugOf(c)]:
            word === 'Remote'
              ? recorded.ads[slugOf(c)]!
              : builtAdPage(recorded.ads[slugOf(c)]!, { mode: word }),
        },
      }
      await syncList()
      const [read] = await ads()
      expect(read!.mode).toBe(mode)
    }
  })

  it('CI-AC04: an ad shown in both the promoted and the regular list is stored once and the sync is complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with the
    // regular list's first card copied into the promoted list.
    site.answer = { list: listPage([b, c], [a, b]), ads: recorded.ads }
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.diagnostics).toMatchObject({ stored: 3, duplicated: 0 })
    expect(Object.keys(await availability()).sort()).toEqual(
      [a, b, c].map(slugOf).sort(),
    )
    expect((await ads()).filter((ad) => ad.title === titleOf(b))).toHaveLength(
      1,
    )
  })

  it('CI-AC04: a page without the open-positions block fails, saying the page layout changed, and the ads stay available', async () => {
    site.answer = listing(a, b)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page without its
    // open-positions block.
    site.answer = { list: pageWithoutBlock(), ads: recorded.ads }
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/layout changed/)
    expect(run.markedUnavailable).toBeNull()
    expect(await availability()).toEqual({
      [slugOf(a)]: 'available',
      [slugOf(b)]: 'available',
    })
  })

  it('CL-AC08, CL-AC09: a page whose lists cannot both be read fails the sync, saying the layout changed, and every ad stays available (ASSUMPTION(oferty-pracy-amk.34/ASM-4))', async () => {
    site.answer = listing(a, b, c)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): pages built from the recorded
    // one: items renamed in both lists; one list only, showing the "no
    // items" marker; the promoted list showing the marker and the regular
    // list renamed; the promoted list's items renamed beside the regular
    // list's cards; the regular list renamed beside the promoted list's card.
    const pages = [
      pageWithoutItemsOrMarker(true),
      pageWithChangedLists('onlyPromoted', listPage([])),
      pageWithChangedLists('regularRenamed', listPage([b, c], [])),
      pageWithChangedLists('promotedItemsRenamed'),
      pageWithChangedLists('regularRenamed'),
    ]
    for (const page of pages) {
      site.answer = { list: page, ads: recorded.ads }
      const run = await syncList()
      expect(run.status).toBe('failed')
      expect(run.error).toMatch(/layout changed/)
      expect(run.markedUnavailable).toBeNull()
      expect(await availability()).toEqual({
        [slugOf(a)]: 'available',
        [slugOf(b)]: 'available',
        [slugOf(c)]: 'available',
      })
    }
  })

  it('CL-AC05: on a schedule day the schedule requests the enabled list once, and none when it is disabled', async () => {
    const now = new Date('2026-12-07T12:00:00Z')
    await requestScheduledSyncs({ now })
    const syncs = (await allSyncs(now)).filter((item) => item.source === source)
    expect(syncs).toHaveLength(1)
    expect(syncs[0]!.trigger).toBe('scheduled')
    expect(await requestScheduledSyncs({ now })).toEqual([])
    await pool.query('TRUNCATE source_sync_runs, source_scopes CASCADE')
    immigram.enabled = false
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
      [slugOf(a)]: 'available',
      [slugOf(b)]: 'unavailable',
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

  it('CL-AC08: an ad without a title, a repeated ad and a failed read of an ad page give an incomplete sync that stores the others once and marks nothing', async () => {
    site.answer = listing(a, b)
    await syncList()
    site.answer = {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a
        // recorded one without its title.
        builtItem(c, { withoutTitle: true }),
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a recorded card listed
        // twice in the same list.
        a,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a
        // recorded one with another slug, whose page the site answers with
        // its recorded 404.
        builtItem(b, { slug: 'no-such-vacancy-xyz' }),
      ],
      ads: recorded.ads,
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
      [slugOf(a)]: 'available',
      [slugOf(b)]: 'available',
    })
    const seen = await pool.query(
      'SELECT count(*)::int AS n FROM source_run_seen WHERE run_id=$1',
      [run.id],
    )
    expect(seen.rows[0].n).toBe(1)
  })

  it('CL-AC09: an empty list is a complete sync with no ads that marks every ad unavailable', async () => {
    site.answer = listing(a, b)
    await syncList()
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with every
    // card left out and the "no items" marker in each list.
    site.answer = { list: listPage([]), ads: {} }
    const run = await syncList()
    expect(run.status).toBe('complete')
    expect(run.markedUnavailable).toBe(2)
    expect(await availability()).toEqual({
      [slugOf(a)]: 'unavailable',
      [slugOf(b)]: 'unavailable',
    })
  })

  it('CL-AC09: an empty list with a filter is an incomplete fetch after which every ad stays available (ASSUMPTION(oferty-pracy-amk.1/ASM-3))', async () => {
    // The careers page has no filter: a test company list with one, built
    // on the shared completeness decision and Immigram's translation of an item.
    let answer: readonly string[] = [a, b]
    const filtered: SourceConnector = {
      name: 'test-careers-filtered',
      infersUnavailabilityFromAbsence: true,
      scheduled: true,
      enabled: () => true,
      scopeParameters: () => ({ service: 'test', filter: 'engineering' }),
      async fetch(_parameters, onBatch) {
        const tally = createCompanyListTally({ filtered: true })
        const stored = tally.take(
          answer.map((item) =>
            translateImmigramCard(
              {
                list: 1,
                slug: slugOf(item),
                link: `https://www.immigram.io/career/${slugOf(item)}`,
                title: titleOf(item),
                params: [],
              },
              'Test',
            ),
          ),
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
        scheduleDay: '2026-12-07',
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
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    site.answer = { list: recordedNotFound, ads: recorded.ads }
    const run = await syncList()
    expect(run.status).toBe('failed')
    expect(run.error).toMatch(/not found/)
    expect(await availability()).toEqual({
      [slugOf(a)]: 'available',
      [slugOf(b)]: 'available',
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
      [slugOf(a)]: 'available',
      [slugOf(b)]: 'available',
    })
  }, 15_000)

  it('CL-AC12: disabled, the list cannot be requested, and its earlier syncs and ads keep its display name', async () => {
    site.answer = listing(a)
    const earlier = await syncList()
    immigram.enabled = false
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
    expect((await ads()).map((ad) => ad.title)).toEqual([titleOf(a)])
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
      // ASSUMPTION(oferty-pracy-amk.34/ASM-1): items built from a recorded
      // one with the titles of CL-AC13, new slugs, each page
      // the recorded page of the item it was built from.
      list: all.map((title, i) => builtItem(a, { slug: `built-${i}`, title })),
      ads: Object.fromEntries(
        all.map((_, i) => [`built-${i}`, recorded.ads[slugOf(a)]!]),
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
