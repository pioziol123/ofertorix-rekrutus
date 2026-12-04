import { describe, expect, it, vi } from 'vitest'
import {
  builtItem,
  builtRead,
  recordedAdNotFound,
  recordedBoard,
  recordedBoardNotFound,
  recordedEmptyList,
  recordedPagesOfFive,
  recordedRipplingBoard,
  ripplingService,
  type BoardAnswer,
  type Item,
  type JobRead,
} from '../../../../../tests/fixtures/rippling/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type RipplingCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import {
  ConnectorError,
  RetryDeferredError,
  type ConnectorAd,
} from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createRipplingConnector, ripplingListNotFound } from './connector.ts'

const entry = (
  board: string,
  changes: Partial<RipplingCompanySource> = {},
): RipplingCompanySource => ({
  service: 'rippling',
  company: board,
  companyName: board,
  enabled: true,
  ...changes,
})

const catalogueEntry = (board: string) =>
  companySources.find(
    (e): e is RipplingCompanySource =>
      e.service === 'rippling' && e.company === board,
  )!

async function sync(
  list: RipplingCompanySource,
  answer: BoardAnswer,
  scopeRequest?: unknown,
) {
  const service = ripplingService({ [list.company]: answer })
  const connector = createRipplingConnector(list, {
    fetch: service.fetch,
    sleep: async () => {},
  })
  const ads: ConnectorAd[] = []
  const result = await connector.fetch(
    connector.scopeParameters(scopeRequest),
    async (batch) => {
      ads.push(...batch)
    },
    new AbortController().signal,
  )
  return { ads, result, requests: service.requests.map((r) => r.url) }
}

/** Reads a stored ad of the list through the projection of the ad read. */
const read = (ad: ConnectorAd, source: string) =>
  projectSourceAd({
    id: ad.externalId,
    source,
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-04T10:00:00Z',
    last_seen_at: '2026-12-04T10:00:00Z',
    availability: 'available',
  })

const api = 'https://api.rippling.com/platform/api/ats/v2/board'
const listRequest = (board: string, page?: number) =>
  `${api}/${board}/jobs?pageSize=1000${page === undefined ? '' : `&page=${page}`}`
const adRequest = (board: string, id: string) => `${api}/${board}/jobs/${id}`

const chess = recordedBoard('chess')
const [a, b, c] = chess.list.items as [Item, Item, Item]
/** A board of the given recorded entries of Chess.com with their reads. */
const answer = (...items: Item[]): BoardAnswer => ({
  items,
  reads: chess.reads,
})

const own = recordedRipplingBoard()
/** The recorded entries of one job of Rippling's own board. */
const ownJob = (id: string) => own.items.filter((item) => item.id === id)
const ownAnswer = (...ids: string[]): BoardAnswer => ({
  items: ids.flatMap(ownJob),
  reads: own.reads,
})

/** The company lists of RP-R01: board and company name. */
const ripplingLists = [
  ['prisma-careers', 'Prisma'],
  ['chess', 'Chess.com'],
  ['dub', 'Dub'],
  ['highlight-careers', 'Highlight'],
] as const

describe('the source catalogue of Rippling company lists', () => {
  it('RP-AC01: holds the four lists of RP-R01, each enabled and without a filter', async () => {
    for (const [board, name] of ripplingLists) {
      const id = `rippling-${board}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · Rippling`)
      expect(connector.enabled(), id).toBe(true)
      const list = catalogueEntry(board)
      expect(list).toEqual({
        service: 'rippling',
        company: board,
        companyName: name,
        enabled: true,
      })
      expect(connector.scopeParameters()).toEqual({
        service: 'rippling',
        company: board,
        adapterVersion: 1,
      })
      const { requests } = await sync(list, () =>
        Response.json(recordedEmptyList()),
      )
      expect(requests).toEqual([listRequest(board)])
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('rippling-')),
    ).toEqual([
      'rippling-prisma-careers',
      'rippling-chess',
      'rippling-dub',
      'rippling-highlight-careers',
    ])
    expect(
      ripplingLists.map(([board]) => sourceName(`rippling-${board}`)),
    ).toEqual([
      'Prisma · Rippling',
      'Chess.com · Rippling',
      'Dub · Rippling',
      'Highlight · Rippling',
    ])
  })

  it('CL-AC01: knows every Rippling list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'rippling')
    expect(lists).toHaveLength(4)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`rippling-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Rippling`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [board] of ripplingLists) {
      const connector = sourceConnectors.get(`rippling-${board}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Rippling read', () => {
  it('CL-AC04: every sync of a list is the same scope whatever the request carries', () => {
    for (const [board] of ripplingLists) {
      const connector = sourceConnectors.get(`rippling-${board}`)
      const plain = hash(connector.scopeParameters())
      expect(
        hash(connector.scopeParameters(panelScopeRequest(`rippling-${board}`))),
      ).toBe(plain)
      expect(
        hash(
          connector.scopeParameters({ technology: 'PHP', seniority: 'senior' }),
        ),
      ).toBe(plain)
    }
  })

  it("reads Chess.com's recorded list, then each of its nine ads once, and stores them complete", async () => {
    const list = catalogueEntry('chess')
    for (const scope of [panelScopeRequest('rippling-chess'), undefined]) {
      const { ads, result, requests } = await sync(
        list,
        { pages: { 0: chess.list }, reads: chess.reads },
        scope,
      )
      expect(requests).toEqual([
        listRequest('chess'),
        ...chess.list.items.map((item) => adRequest('chess', item.id)),
      ])
      expect(ads.map((ad) => ad.externalId)).toEqual(
        chess.list.items.map((item) => item.id),
      )
      expect(result).toMatchObject({
        complete: true,
        diagnostics: {
          received: 9,
          stored: 9,
          totalItems: 9,
          totalPages: 1,
          pages: 1,
        },
      })
    }
  })

  it("CL-R13, RP-R04: Prisma's recorded list skips its two general applications without reading them, complete", async () => {
    const prisma = recordedBoard('prisma-careers')
    expect(prisma.list.items.map((item) => item.name)).toEqual([
      'General Applications: Engineering',
      'General Applications: Product',
    ])
    const { ads, result, requests } = await sync(
      catalogueEntry('prisma-careers'),
      {
        pages: { 0: prisma.list },
        reads: prisma.reads,
      },
    )
    expect(requests).toEqual([listRequest('prisma-careers')])
    expect(ads).toEqual([])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 2, stored: 0 },
    })
  })

  it('RP-AC03: a recorded job listed twice, in two locations, is read once and stored as one ad with both locations, complete', async () => {
    const id = '84d388b6-7656-434c-8862-0312eb6b97ac'
    const items = ownJob(id)
    expect(items.map((item) => item.locations[0]!.name)).toEqual([
      'San Francisco, CA',
      'New York, NY',
    ])
    const list = entry('rippling')
    const { ads, result, requests } = await sync(list, ownAnswer(id))
    expect(requests).toEqual([
      listRequest('rippling'),
      adRequest('rippling', id),
    ])
    expect(ads).toHaveLength(1)
    expect(read(ads[0]!, 'rippling-rippling').locations).toEqual([
      'San Francisco, CA',
      'New York, NY',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 1, duplicated: 0, stored: 1, listed: 2 },
    })
  })

  it('a job whose entries come on two pages is one ad with the locations of both', async () => {
    const id = '7300c095-6e06-4429-b2b8-89fb8a15dfc8'
    const [first, second] = ownJob(id) as [Item, Item]
    const page = (number: number, items: Item[]) => ({
      items,
      page: number,
      pageSize: 1000,
      totalItems: 2,
      totalPages: 2,
    })
    const { ads, result } = await sync(entry('rippling'), {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a two-page list built from the
      // recorded entries of one job; no recorded answer splits a job over pages.
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      pages: { 0: page(0, [first]), 1: page(1, [second]) },
      reads: own.reads,
    })
    expect(ads.map((ad) => ad.content.locations)).toEqual([
      ['Remote (United States)', 'San Francisco, CA'],
    ])
    expect(result.complete).toBe(true)
  })
})

describe('Rippling pages (RP-AC04)', () => {
  const pages = recordedPagesOfFive()
  const firstIds = pages[0]!.items.map((item) => item.id)
  const secondIds = pages[1]!.items.map((item) => item.id)

  it('RP-AC04: a recorded list of two pages stores the ads of both pages, complete', async () => {
    expect([pages[0]!.totalPages, pages[0]!.totalItems]).toEqual([2, 9])
    const { ads, result, requests } = await sync(entry('chess'), {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): Rippling answered page 0 and
      // page 1 of the list in pages of five; the first request carries no
      // page number and is answered as page 0.
      pages: { 0: pages[0]!, 1: pages[1]! },
      reads: chess.reads,
    })
    expect(requests).toEqual([
      listRequest('chess'),
      listRequest('chess', 1),
      ...[...firstIds, ...secondIds].map((id) => adRequest('chess', id)),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([...firstIds, ...secondIds])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { stored: 9, totalItems: 9, listed: 9, pages: 2 },
    })
  })

  it('RP-AC04: when the second page fails, the ads of the first page are stored and the sync is incomplete', async () => {
    let served = 0
    const { ads, result, requests } = await sync(entry('chess'), {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      pages: {
        0: pages[0]!,
        1: () => {
          served++
          return new Response('', { status: 503 })
        },
      },
      reads: chess.reads,
    })
    expect(served).toBe(3)
    expect(requests.slice(0, 4)).toEqual([
      listRequest('chess'),
      ...Array(3).fill(listRequest('chess', 1)),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(firstIds)
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining(
        'Rippling page 2 of 2 failed with HTTP 503',
      ),
      diagnostics: { stored: 5, listed: 5, pages: 1 },
    })
  })

  it('RP-R05: a later page with an unexpected shape also ends the reading, incomplete (ASSUMPTION(oferty-pracy-amk.9/ASM-4))', async () => {
    const { ads, result } = await sync(entry('chess'), {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      pages: { 0: pages[0]!, 1: () => Response.json({ jobs: [] }) },
      reads: chess.reads,
    })
    expect(ads).toHaveLength(5)
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('failed with an unexpected shape'),
    })
  })

  it('CL-R11: a later page without an answer after its retries ends the fetch, storing nothing (ASSUMPTION(oferty-pracy-amk.9/ASM-4))', async () => {
    const service = ripplingService({
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      chess: { pages: { 0: pages[0]! }, reads: chess.reads },
    })
    const requests: string[] = []
    const connector = createRipplingConnector(entry('chess'), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === listRequest('chess', 1)
          ? Promise.reject(new TypeError('fetch failed'))
          : service.fetch(input, init)
      },
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(
      new ConnectorError('Rippling network error or timeout after retry'),
    )
    expect(requests).toEqual([
      listRequest('chess'),
      ...Array(3).fill(listRequest('chess', 1)),
    ])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('RP-R05: pages holding fewer entries than the first page reported give an incomplete sync that stores what was read', async () => {
    // Recorded pages: page 1 is answered with Rippling's recorded page past
    // the end, which holds no entries.
    const { ads, result } = await sync(entry('chess'), {
      // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
      pages: { 0: pages[0]!, 1: pages[2]! },
      reads: chess.reads,
    })
    expect(pages[2]!.items).toEqual([])
    expect(ads.map((ad) => ad.externalId)).toEqual(firstIds)
    expect(result).toMatchObject({
      complete: false,
      reason: 'Rippling listed 5 of 9 entries; availability unchanged',
      diagnostics: { listed: 5, pages: 2 },
    })
  })
})

describe('Rippling ad content', () => {
  async function readAd(
    items: Item[],
    reads: Record<string, JobRead> = chess.reads,
    list = entry('chess', { companyName: 'Chess.com' }),
  ) {
    const { ads } = await sync(list, { items, reads })
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('RP-AC02: gives each field of RP-R02 of a recorded ad through the read of current ads', async () => {
    const job = chess.reads[a.id]!
    expect(a.name).toBe('Content Production Director ')
    expect(job.payRangeDetails).toEqual([])
    const ad = await readAd([a])
    expect(ad).toMatchObject({
      id: a.id,
      title: 'Content Production Director',
      company: 'Chess.com',
      source: 'Chess.com · Rippling',
      url: `https://ats.rippling.com/chess/jobs/${a.id}`,
      locations: ['Remote (USA, CAN, UK, ES preferred)'],
      mode: 'remote',
      hours: 'Full-time',
      salaries: [],
      published: new Date(job.createdOn as string).toISOString(),
      seniority: null,
      validTo: null,
    })
    expect(ad.published).toBe('2026-11-18T19:23:06.223Z')
    expect(ad.description).toMatch(/^About Us\s+Chess\.com is one of/)
    expect(ad.description).toContain('About The Role')
    expect(ad.description.indexOf('About Us')).toBeLessThan(
      ad.description.indexOf('About The Role'),
    )
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('RP-AC02: stores the description as the company part, a blank line and the role part, an empty part left out', async () => {
    const job = chess.reads[a.id]!
    const { ads } = await sync(entry('chess'), answer(a))
    expect(ads[0]!.content.description).toBe(
      `${job.description.company}\n\n${job.description.role}`,
    )
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded
    // one without its company part.
    const built = builtRead(job, {
      description: { company: ' ', role: job.description.role },
    })
    const { ads: roleOnly } = await sync(entry('chess'), {
      items: [a],
      reads: { [a.id]: built },
    })
    expect(roleOnly[0]!.content.description).toBe(job.description.role)
  })

  it.each([
    [
      'all remote (Chess.com)',
      'chess',
      a.id,
      ['Remote (USA, CAN, UK, ES preferred)'],
      'remote',
    ],
    [
      'hybrid (Dub)',
      'dub',
      '54912250-e370-4d40-909e-94ba08ec18c3',
      ['Hybrid (New York, New York, US)'],
      'hybrid',
    ],
    [
      'all in the office (Dub)',
      'dub',
      '6ef69355-e875-4c6b-b394-13bf3330cbc5',
      ['New York, NY'],
      'office',
    ],
  ] as const)(
    'RP-AC02: gives the recorded work mode of a job %s',
    async (_case, board, id, locations, mode) => {
      const recorded = recordedBoard(board)
      const items = recorded.list.items.filter((item) => item.id === id)
      const ad = await readAd(items, recorded.reads, entry(board))
      expect(ad).toMatchObject({ locations, mode })
    },
  )

  it.each([
    [
      'remote and in the office',
      '7300c095-6e06-4429-b2b8-89fb8a15dfc8',
      'remote',
    ],
    [
      'hybrid and in the office',
      '51ec1407-4563-4927-8b39-ee89d589dc7c',
      'hybrid',
    ],
    [
      'hybrid only, in two places',
      'df0af28d-c2b1-41e6-8348-a69b04813b95',
      'hybrid',
    ],
    [
      'in the office only, in two places',
      '84d388b6-7656-434c-8862-0312eb6b97ac',
      'office',
    ],
  ])(
    'RP-AC02: gives a recorded job with locations %s the most flexible mode, %s',
    async (_case, id, mode) => {
      const ad = await readAd(ownJob(id), own.reads, entry('rippling'))
      expect(ad.locations).toEqual([
        ...new Set(ownJob(id).map((item) => item.locations[0]!.name.trim())),
      ])
      expect(ad.mode).toBe(mode)
    },
  )

  it('RP-AC02: gives a recorded job with remote and hybrid locations remote work (ASSUMPTION(oferty-pracy-amk.9/ASM-2))', async () => {
    const id = '2158e968-8939-4b6f-b8d0-818dee73ef4b'
    expect(
      ownJob(id)
        .map((item) => item.locations[0]!.workplaceType)
        .sort(),
    ).toEqual(['HYBRID', 'REMOTE'])
    const { ads } = await sync(entry('rippling'), ownAnswer(id))
    // ASSUMPTION(oferty-pracy-amk.9/ASM-2): remote only, not remote and hybrid.
    expect(ads[0]!.content).toMatchObject({ isRemote: true, isHybrid: false })
    expect(read(ads[0]!, 'rippling-rippling').mode).toBe('remote')
  })

  it('RP-AC02: leaves the work mode unknown when no location gives one', async () => {
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): an entry built from a recorded
    // one without a work mode for its location.
    const item = builtItem(a, {
      locations: [{ ...a.locations[0]!, workplaceType: null }],
    })
    expect((await readAd([item])).mode).toBeNull()
  })

  it.each([
    ['SALARIED_FT', 'chess', b.id, 'Full-time'],
    ['TEMP', 'chess', 'a3454ffa-c244-4d38-9357-45d895718899', 'Temporary'],
    ['HOURLY_FT', 'rippling', '15859986-', 'Full-time'],
    ['CONTRACTOR', 'rippling', '1f954223-', 'Contractor'],
  ])(
    'RP-AC02: gives the recorded employment type %s as the working time',
    async (label, board, idStart, hours) => {
      const items =
        board === 'chess'
          ? chess.list.items.filter((item) => item.id.startsWith(idStart))
          : own.items.filter((item) => item.id.startsWith(idStart))
      const reads = board === 'chess' ? chess.reads : own.reads
      const job = reads[items[0]!.id]!
      expect(job.employmentType).toMatchObject({ label })
      expect((await readAd(items, reads, entry(board))).hours).toBe(hours)
    },
  )

  it('RP-AC02: gives an employment type the design does not name as Rippling gives it', async () => {
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded one.
    const job = builtRead(chess.reads[a.id]!, {
      employmentType: { label: 'PART_TIME', id: 'Part-time' },
    })
    expect((await readAd([a], { [a.id]: job })).hours).toBe('PART_TIME')
  })

  it('RP-AC02: gives a recorded pay range with its currency, period and the employer as its origin', async () => {
    const id = '84d388b6-7656-434c-8862-0312eb6b97ac'
    expect(own.reads[id]!.payRangeDetails).toEqual([
      expect.objectContaining({
        currency: 'USD',
        frequency: 'YEAR',
        rangeStart: 185000,
        rangeEnd: 240000,
      }),
    ])
    const ad = await readAd(ownJob(id), own.reads, entry('rippling'))
    expect(ad.salaries).toEqual([
      {
        from: 185000,
        to: 240000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('RP-AC02: gives every recorded pay range, identical ranges once', async () => {
    const three = '4d7299d3-31be-434f-8dc1-4ab23d04a3cb'
    const ad = await readAd(ownJob(three), own.reads, entry('rippling'))
    expect(
      ad.salaries.map((s) => [s.from, s.to, s.currency, s.period]),
    ).toEqual([
      [109200, 163800, 'USD', 'Year'],
      [98280, 147420, 'USD', 'Year'],
      [92820, 139230, 'USD', 'Year'],
    ])
    const twice = '60a0478c-'
    const items = own.items.filter((item) => item.id.startsWith(twice))
    expect(own.reads[items[0]!.id]!.payRangeDetails).toHaveLength(2)
    const once = await readAd(items, own.reads, entry('rippling'))
    expect(once.salaries).toEqual([
      expect.objectContaining({
        from: 198000,
        to: 330000,
        currency: 'USD',
        period: 'Year',
      }),
    ])
  })

  it('leaves out a range starting above its end, and gives a period the design does not name as none', async () => {
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded one.
    const job = builtRead(chess.reads[a.id]!, {
      payRangeDetails: [
        {
          currency: 'EUR',
          frequency: 'YEAR',
          rangeStart: 90000,
          rangeEnd: 60000,
        },
        {
          currency: 'EUR',
          frequency: 'MONTH',
          rangeStart: 5000,
          rangeEnd: 7000,
        },
        { currency: 'EUR', frequency: 'QUARTER', rangeStart: 1, rangeEnd: 2 },
        {
          currency: 'EUR',
          frequency: 'YEAR',
          rangeStart: null,
          rangeEnd: null,
        },
      ],
    })
    const ad = await readAd([a], { [a.id]: job })
    expect(ad.salaries.map((s) => [s.from, s.to, s.period])).toEqual([
      [5000, 7000, 'Month'],
      [1, 2, null],
    ])
  })

  it('stores the ad under its identifier, with the list entries and the read as its original record', async () => {
    const id = '84d388b6-7656-434c-8862-0312eb6b97ac'
    const { ads } = await sync(entry('rippling'), ownAnswer(id))
    expect(ads[0]).toMatchObject({
      externalId: id,
      url: `https://ats.rippling.com/rippling/jobs/${id}`,
      validTo: null,
      content: {
        jobOfferKey: id,
        // ASSUMPTION(oferty-pracy-amk.9/ASM-5): every entry of the job and its read.
        // ASSUMPTION(oferty-pracy-amk.6/ASM-2): every entry of a merged job.
        sourceRecord: { listing: ownJob(id), job: own.reads[id] },
        experienceLevel: null,
        validTo: null,
        skills: [],
        qualificationUnknown: [],
      },
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd([a], chess.reads, catalogueEntry('chess'))
    expect(ad.company).toBe('Chess.com')
    expect(ad.source).toBe('Chess.com · Rippling')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const highlight = recordedBoard('highlight-careers')
    const item = highlight.list.items[0]!
    const recorded = highlight.reads[item.id]!
    expect(item.locations[0]).toMatchObject({
      name: 'Remote (United States)',
      workplaceType: 'REMOTE',
    })
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded one;
    // no recorded Rippling ad states the limit in words the assessment reads.
    const job = builtRead(recorded, {
      description: {
        company: recorded.description.company,
        role: `<p>This is a remote role. Location: US Only.</p>${recorded.description.role}`,
      },
    })
    const ad = await readAd(
      [item],
      { [item.id]: job },
      catalogueEntry('highlight-careers'),
    )
    expect(ad.description).toContain('Location: US Only')
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Rippling completeness', () => {
  it('CL-AC08: skips an ad without a title and an ad whose read fails, stores a repeated one and the others once, and reports incomplete', async () => {
    const gone = chess.list.items[3]!
    const { ads, result, requests } = await sync(entry('chess'), {
      items: [
        a,
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): an entry built from a recorded one.
        builtItem(b, { name: '  ' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a repeat of a recorded entry,
        // one job listed twice, which RP-R03 makes one ad.
        a,
        gone,
      ],
      // The read of `gone` answers 404, as Rippling answers an unknown job.
      reads: {
        [a.id]: chess.reads[a.id]!,
        [c.id]: chess.reads[c.id]!,
        [gone.id]: recordedAdNotFound,
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(requests).toEqual([
      listRequest('chess'),
      adRequest('chess', a.id),
      adRequest('chess', c.id),
      adRequest('chess', gone.id),
    ])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: {
        received: 3,
        rejected: 1,
        duplicated: 0,
        failed: 1,
        stored: 2,
      },
    })
  })

  it('CL-AC08: counts a read answered with a server error after its retries, or with no job, as failed', async () => {
    let served = 0
    const { ads, result } = await sync(entry('chess'), {
      items: [a, b, c],
      reads: {
        [a.id]: chess.reads[a.id]!,
        [b.id]: () => {
          served++
          return new Response('', { status: 503 })
        },
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built as a JSON
        // array; no recorded read is anything but a JSON object.
        [c.id]: () => Response.json([]),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC08: rejects an entry without an identifier without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.9/ASM-1): entries built from a recorded one.
    const { ads, result, requests } = await sync(entry('chess'), {
      items: [builtItem(a, { id: undefined }), builtItem(b, { id: ' ' }), c],
      reads: chess.reads,
    })
    expect(requests).toEqual([listRequest('chess'), adRequest('chess', c.id)])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 2, stored: 1 },
    })
  })

  it('CL-AC09: an empty list without a filter, as Rippling answers it, is complete with no ads', async () => {
    const empty = recordedEmptyList()
    expect(empty).toMatchObject({ items: [], totalItems: 0, totalPages: 0 })
    const { ads, result, requests } = await sync(entry('chess'), () =>
      Response.json(empty),
    )
    expect(ads).toEqual([])
    expect(requests).toEqual([listRequest('chess')])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a board Rippling does not know, as it answers it, fails with a message that the list was not found', async () => {
    expect(ripplingListNotFound).toMatch(/not found/)
    await expect(sync(entry('chess'), recordedBoardNotFound)).rejects.toThrow(
      new ConnectorError(ripplingListNotFound),
    )
    expect(await recordedBoardNotFound().json()).toMatchObject({
      error_code: 'RESOURCE_NOT_FOUND',
      message: 'Job Board not found',
    })
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const skipped = [
      'General Application',
      'Talent Pool: Fullstack Engineer (m/f/d)',
      'Join our Talent Community to learn about future job opportunities!',
      'Account Executive - EMEA - Future opportunities',
      'Please send us your CV - Spontaneous Application',
    ]
    const kept = [
      'General Counsel',
      'Application Security Engineer',
      'Talent Acquisition Partner',
      'Experienced Software Engineer',
      'Top talent wanted',
    ]
    const items = [...skipped, ...kept].map((name, i) =>
      // ASSUMPTION(oferty-pracy-amk.9/ASM-1): an entry built from a recorded one.
      builtItem(a, { name, id: `00000000-0000-4000-8000-00000000000${i}` }),
    )
    const reads = Object.fromEntries(
      items.map((item) => [
        item.id,
        // ASSUMPTION(oferty-pracy-amk.9/ASM-1): a read built from a recorded one.
        builtRead(chess.reads[a.id]!, { uuid: item.id, name: item.name }),
      ]),
    )
    const { ads, result, requests } = await sync(entry('chess'), {
      items,
      reads,
    })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status of the list', async () => {
    for (const body of [
      [],
      {},
      { items: [] },
      { items: {}, totalItems: 0, totalPages: 0 },
      { items: [], totalItems: '0', totalPages: 0 },
      { items: [], totalItems: 0, totalPages: -1 },
    ])
      await expect(
        sync(entry('chess'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Rippling response has an unexpected shape'),
      )
    await expect(
      sync(entry('chess'), () => new Response('<html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('chess'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Rippling HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createRipplingConnector(catalogueEntry('chess'), {
      fetch: ripplingService({}).fetch,
    })
    for (const parameters of [
      sourceConnectors.get('rippling-dub').scopeParameters(),
      { ...connector.scopeParameters(), adapterVersion: 2 },
      { ...connector.scopeParameters(), service: 'workday' },
    ])
      await expect(
        connector.fetch(parameters, vi.fn(), new AbortController().signal),
      ).rejects.toThrow('Invalid Rippling scope')
  })

  it('keeps a board identifier within its path segment', async () => {
    const { requests } = await sync(entry('a/../b?c'), () =>
      Response.json(recordedEmptyList()),
    )
    expect(requests).toEqual([`${api}/a%2F..%2Fb%3Fc/jobs?pageSize=1000`])
  })
})

describe('Rippling failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createRipplingConnector(entry('chess'), {
      fetch: fetcher,
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Rippling HTTP 503')
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('fails on a response larger than 20 MB, also on a later page (ASSUMPTION(oferty-pracy-amk.9/ASM-4))', async () => {
    const oversized = () => {
      const chunk = new Uint8Array(1024 * 1024).fill(32)
      let sent = 0
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent++ > 21) controller.close()
            else controller.enqueue(chunk)
          },
        }),
        { status: 200 },
      )
    }
    const onBatch = vi.fn()
    const connector = createRipplingConnector(entry('chess'), {
      fetch: async () => oversized(),
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Rippling response too large')
    const pages = recordedPagesOfFive()
    await expect(
      sync(entry('chess'), {
        // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages numbered from 0, the next one is page 1.
        pages: { 0: pages[0]!, 1: oversized },
        reads: chess.reads,
      }),
    ).rejects.toThrow('Rippling response too large')
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('counts a request without an answer within 30 seconds as failed', async () => {
    let now = 0
    const timers: { at: number; callback: () => void }[] = []
    const aborted: number[] = []
    const fetcher = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => {
            aborted.push(now)
            reject(new DOMException('aborted', 'AbortError'))
          })
          // The service never answers; the clock runs to the next timer.
          queueMicrotask(() => {
            const timer = timers.shift()!
            now = timer.at
            timer.callback()
          })
        }),
    )
    const connector = createRipplingConnector(entry('chess'), {
      fetch: fetcher,
      sleep: async (ms) => {
        now += ms
      },
      clock: {
        now: () => now,
        setTimeout: (callback, ms) => {
          const timer = { at: now + ms, callback }
          timers.push(timer)
          return timer
        },
        clearTimeout: (timer) => {
          const index = timers.indexOf(timer as (typeof timers)[number])
          if (index >= 0) timers.splice(index, 1)
        },
      },
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorError)
    expect(aborted).toEqual([30_000, 61_000, 92_000])
    expect(onBatch).not.toHaveBeenCalled()
  })

  /** A sync of Chess.com's a and b where the read of a is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const service = ripplingService({ chess: answer(a, b) })
    const requests: string[] = []
    const connector = createRipplingConnector(entry('chess'), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adRequest('chess', a.id)
          ? readA()
          : service.fetch(input, init)
      },
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    const fetched = connector.fetch(
      connector.scopeParameters(),
      onBatch,
      new AbortController().signal,
    )
    return { fetched, onBatch, requests }
  }

  it('ends the fetch when a read of an ad gets no answer on any attempt', async () => {
    const { fetched, onBatch, requests } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError('Rippling network error or timeout after retry'),
    )
    expect(requests).toEqual([
      listRequest('chess'),
      ...Array(3).fill(adRequest('chess', a.id)),
    ])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when a read of an ad is deferred beyond the retry limit', async () => {
    const { fetched, requests } = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(fetched).rejects.toThrow(RetryDeferredError)
    expect(requests).toHaveLength(2)
  })
})
