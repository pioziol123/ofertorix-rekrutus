import { describe, expect, it, vi } from 'vitest'
import {
  builtItem,
  feed,
  field,
  guidOf,
  recordedFeed,
  recordedItems,
  recordedNotFound,
  recordedResponse,
  teamtailorService,
  titleOf,
} from '../../../../../tests/fixtures/teamtailor/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type TeamtailorCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createTeamtailorConnector,
  teamtailorListNotFound,
  teamtailorPageUrl,
} from './connector.ts'
import { readFeedItems } from './feed.ts'

const host = 'career.tecalliance.net'

const entry = (
  company = 'tecalliance',
  changes: Partial<TeamtailorCompanySource> = {},
): TeamtailorCompanySource => ({
  service: 'teamtailor',
  company,
  companyName: company,
  host,
  enabled: true,
  ...changes,
})

async function sync(
  list: TeamtailorCompanySource,
  answer: readonly string[] | ((url: URL) => Response),
) {
  const service = teamtailorService({ [list.host]: answer })
  const connector = createTeamtailorConnector(list, {
    fetch: service.fetch,
    sleep: async () => {},
  })
  const ads: ConnectorAd[] = []
  const result = await connector.fetch(
    connector.scopeParameters(),
    async (batch) => {
      ads.push(...batch)
    },
    new AbortController().signal,
  )
  return { ads, result, requests: service.requests }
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

const page = (h: string, offset: number) =>
  `https://${h}/jobs.rss?per_page=1000&offset=${offset}`

/** The company lists of TT-R01: identifier, company name and host. */
const teamtailorLists: readonly (readonly [string, string, string])[] = [
  ['sweatcoin', 'Sweatcoin', 'sweatcoin.teamtailor.com'],
  ['alberblanc', 'Àlber Blanc', 'alberblanc.teamtailor.com'],
  ['noda', 'Noda', 'join.noda.live'],
  ['playnetic', 'Playnetic', 'careers.playnetic.com'],
  ['replika', 'Replika', 'careers.replika.com'],
  ['tecalliance', 'TecAlliance', 'career.tecalliance.net'],
  ['fxcintel', 'FXC Intelligence', 'fxcintel.teamtailor.com'],
  ['utorg', 'Utorg', 'utorg.teamtailor.com'],
  ['korial', 'Korial', 'careers.korial.com'],
]

describe('the source catalogue of Teamtailor company lists', () => {
  it('TT-AC01: holds the nine lists of TT-R01, each enabled, without a filter and read from its host, as "<company> · Teamtailor"', async () => {
    expect(teamtailorLists).toHaveLength(9)
    for (const [company, name, listHost] of teamtailorLists) {
      const id = `teamtailor-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · Teamtailor`)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toEqual({
        service: 'teamtailor',
        company,
        host: listHost,
        adapterVersion: 1,
      })
      const list = companySources.find(
        (e) => companySourceId(e) === id,
      ) as TeamtailorCompanySource
      const { requests } = await sync(list, [])
      expect(requests).toEqual([page(listHost, 0)])
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('teamtailor-')),
    ).toEqual(teamtailorLists.map(([company]) => `teamtailor-${company}`))
    expect(sourceName('teamtailor-alberblanc')).toBe('Àlber Blanc · Teamtailor')
    expect(sourceName('teamtailor-fxcintel')).toBe(
      'FXC Intelligence · Teamtailor',
    )
  })

  it('CL-AC01: knows every Teamtailor list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'teamtailor')
    expect(lists).toHaveLength(9)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`teamtailor-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Teamtailor`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of teamtailorLists) {
      const connector = sourceConnectors.get(`teamtailor-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })

  it('refuses a host that is not a host name', () => {
    expect(() => teamtailorPageUrl('evil.com/path', 0)).toThrow(
      'Invalid Teamtailor host',
    )
    expect(teamtailorPageUrl('join.noda.live', 1000).href).toBe(
      page('join.noda.live', 1000),
    )
  })
})

describe('Teamtailor read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', async () => {
    const list = entry()
    const connector = createTeamtailorConnector(list)
    const panel = connector.scopeParameters(
      panelScopeRequest('teamtailor-tecalliance'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const items = recordedItems('tecalliance')
    const { ads, requests, result } = await sync(list, items)
    expect(requests).toEqual([page(host, 0)])
    expect(ads.map((ad) => ad.externalId)).toEqual(items.map(guidOf))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 16, stored: 16 },
    })
  })

  it('stores every ad of a recorded feed answered whole and reports it complete', async () => {
    const { ads, result } = await sync(entry(), recordedResponse('tecalliance'))
    expect(ads).toHaveLength(16)
    expect(result.complete).toBe(true)
  })

  it('TT-AC03: reads a list of two pages, the first of 1000 ads, and reports it complete', async () => {
    const [base, ...rest] = recordedItems('tecalliance') as [
      string,
      ...string[],
    ]
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): 1000 items built from a recorded one.
    const built = Array.from({ length: 1000 }, (_, i) =>
      builtItem(base, {
        guid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      }),
    )
    const { ads, result, requests } = await sync(entry(), [...built, ...rest])
    expect(requests).toEqual([page(host, 0), page(host, 1000)])
    expect(ads).toHaveLength(1015)
    expect(new Set(ads.map((ad) => ad.externalId)).size).toBe(1015)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 1015, stored: 1015, duplicated: 0 },
    })
  })

  it('TT-AC03: an ad of the first page repeated on the second is stored once and the sync is incomplete', async () => {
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
    const first = [base, ...built]
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): a recorded item listed on both pages.
    const second = [base, ...rest]
    const { ads, result, requests } = await sync(entry(), (url) => {
      const offset = Number(url.searchParams.get('offset'))
      return new Response(feed(offset === 0 ? first : second))
    })
    expect(requests).toEqual([page(host, 0), page(host, 1000)])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      ...first.map(guidOf),
      ...rest.map(guidOf),
    ])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 repeated'),
      diagnostics: { received: 1016, stored: 1015, duplicated: 1 },
    })
  })

  it('stops, incomplete, when a full page brings no ad not read before (ASSUMPTION(oferty-pracy-amk.5/ASM-2))', async () => {
    const [base] = recordedItems('tecalliance') as [string]
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): 1000 items built from a recorded one.
    const built = Array.from({ length: 1000 }, (_, i) =>
      builtItem(base, {
        guid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      }),
    )
    // A service that ignores the offset answers the same page every time.
    const { ads, result, requests } = await sync(
      entry(),
      () => new Response(feed(built)),
    )
    expect(requests).toHaveLength(2)
    expect(ads).toHaveLength(1000)
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { stored: 1000, duplicated: 1000 },
    })
  })
})

describe('Teamtailor ad content', () => {
  const tecalliance = recordedItems('tecalliance')
  const byTitle = (items: string[], title: string) =>
    items.find((item) => titleOf(item) === title)!

  async function readAd(item: string, list = entry()) {
    const { ads } = await sync(list, [item])
    expect(ads).toHaveLength(1)
    return { stored: ads[0]!, ad: read(ads[0]!, companySourceId(list)) }
  }

  it('TT-AC02: gives each field of TT-R02 through the read of current ads, for an on-site ad', async () => {
    const item = byTitle(
      tecalliance,
      'Office Management & Reception Coordinator (m/f/d)',
    )
    const list = companySources.find(
      (e) => companySourceId(e) === 'teamtailor-tecalliance',
    ) as TeamtailorCompanySource
    const { stored, ad } = await readAd(item, list)
    expect(ad).toMatchObject({
      id: '7f62dda9-0f7d-4a02-a606-5a6e6a5a8215',
      title: 'Office Management & Reception Coordinator (m/f/d)',
      company: 'TecAlliance',
      source: 'TecAlliance · Teamtailor',
      url: 'https://career.tecalliance.net/jobs/8820186-office-management-reception-coordinator-m-f-d',
      locations: ['Barcelona Autotecnic'],
      mode: 'office',
      hours: null,
      seniority: null,
      salaries: [],
      published: '2026-12-01T13:04:43.000Z',
      validTo: null,
    })
    // The description is stored as the HTML Teamtailor gives and read as text.
    expect(stored.content.description).toBe(field(item, 'description'))
    expect(stored.content.description).toMatch(/^<p><span>We are TecAlliance/)
    expect(ad.description).toMatch(/^We are TecAlliance/)
    expect(ad.description).not.toMatch(/<[a-z/]|&lt;|&gt;|&amp;/)
    expect(stored.content.sourceRecord).toEqual(readFeedItems(feed([item]))[0])
  })

  it('TT-AC02: reads a fully remote ad as remote, with every location', async () => {
    const { ad } = await readAd(
      byTitle(
        tecalliance,
        'Product Manager, North America TecDataHub & OptiCat MCP',
      ),
    )
    expect(ad).toMatchObject({
      mode: 'remote',
      locations: ['Canada Remote', 'US Remote'],
      published: '2026-11-30T14:42:18.000Z',
    })
  })

  it('TT-AC02: reads a hybrid ad as hybrid', async () => {
    const { ad } = await readAd(
      byTitle(tecalliance, 'Vehicle Data Specialist (m/f/d)'),
    )
    expect(ad).toMatchObject({ mode: 'hybrid', locations: ['Heerlen'] })
  })

  it('TT-AC02: leaves the work mode unknown for an ad whose remote status is none', async () => {
    const item = byTitle(tecalliance, 'Cyber Security Engineer (m/f/d)')
    expect(field(item, 'remoteStatus')).toBe('none')
    const { ad } = await readAd(item)
    expect(ad).toMatchObject({
      mode: null,
      locations: [
        'Barcelona',
        'Heerlen',
        'Netherlands remote',
        'Spain Remote',
        'Tenerife',
      ],
    })
  })

  it('TT-AC02: gives a location without a name as its city and country', async () => {
    const item = byTitle(recordedItems('playnetic'), 'Mid DevOps Engineer')
    const { ad } = await readAd(item, entry('playnetic'))
    expect(ad.locations).toEqual([
      'Hungary',
      'Tbilisi, Georgia',
      'Poland',
      'Bulgaria',
    ])
  })

  it('TT-AC02: leaves the work mode, the locations and the publication date unknown when Teamtailor gives none', async () => {
    const base = byTitle(tecalliance, 'Vehicle Data Specialist (m/f/d)')
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): items built from a recorded one.
    const absent = builtItem(base, {
      remoteStatus: null,
      'tt:locations': null,
      pubDate: null,
    })
    const other = builtItem(base, {
      remoteStatus: 'sometimes',
      pubDate: 'not a date',
    })
    expect((await readAd(absent)).ad).toMatchObject({
      mode: null,
      locations: [],
      published: null,
    })
    expect((await readAd(other)).ad).toMatchObject({
      mode: null,
      published: null,
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e) => companySourceId(e) === 'teamtailor-noda',
    ) as TeamtailorCompanySource
    const [, , manager] = recordedItems('noda') as [string, string, string]
    expect(titleOf(manager)).toBe('Account Manager (Fintech/Payments)')
    const { ad } = await readAd(manager, list)
    expect(ad.company).toBe('Noda')
    expect(ad.source).toBe('Noda · Teamtailor')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses a fully remote ad whose text limits remote work to the United States as excluded', async () => {
    const base = byTitle(
      tecalliance,
      'Product Manager, North America TecDataHub & OptiCat MCP',
    )
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
    const item = builtItem(base, {
      description: `${field(base, 'description')}<p>Location: US Only</p>`,
    })
    const { ad } = await readAd(item)
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Teamtailor completeness', () => {
  const [a, b, c] = recordedItems('tecalliance') as [string, string, string]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(entry(), [
      a,
      // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
      builtItem(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.5/ASM-1): a recorded item listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([guidOf(a), guidOf(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects an ad without an identifier', async () => {
    // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
    const { ads, result } = await sync(entry(), [
      builtItem(a, { guid: null }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([guidOf(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as FXC Intelligence answers it, is complete', async () => {
    expect(readFeedItems(recordedFeed('fxcintel'))).toEqual([])
    const { ads, result, requests } = await sync(
      entry('fxcintel', { host: 'fxcintel.teamtailor.com' }),
      recordedResponse('fxcintel'),
    )
    expect(requests).toHaveLength(1)
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing list fails with a message that the list was not found', async () => {
    await expect(sync(entry(), recordedNotFound)).rejects.toThrow(
      new ConnectorError(teamtailorListNotFound),
    )
    expect(teamtailorListNotFound).toMatch(/not found/)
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
    const response = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.5/ASM-1): an item built from a recorded one.
      builtItem(a, {
        guid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        title,
      }),
    )
    const { ads, result } = await sync(entry(), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it("CL-R13: skips Noda's two talent pools and stores its job, complete", async () => {
    const items = recordedItems('noda')
    const { ads, result } = await sync(entry('noda'), items)
    expect(ads.map((ad) => ad.content.title)).toEqual([
      'Account Manager (Fintech/Payments)',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 2, stored: 1 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [
      '',
      '{"jobs":[]}',
      '<html><body>Jobs</body></html>',
      '<rss version="2.0"></rss>',
      '<rss version="2.0"><channel><item><title>x</title></channel></rss>',
      '<rss version="2.0"><channel></channel><channel></channel></rss>',
    ])
      await expect(sync(entry(), () => new Response(body))).rejects.toThrow(
        new ConnectorError('Teamtailor response has an unexpected shape'),
      )
    await expect(
      sync(entry(), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Teamtailor HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createTeamtailorConnector(entry(), {
      fetch: teamtailorService({}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'teamtailor',
          company: 'tecalliance',
          host: 'join.noda.live',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Teamtailor scope')
  })
})

describe('Teamtailor failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createTeamtailorConnector(entry(), {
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
    ).rejects.toThrow('Teamtailor HTTP 503')
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('fails on a response larger than 20 MB', async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(32)
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ > 21) controller.close()
        else controller.enqueue(chunk)
      },
    })
    const connector = createTeamtailorConnector(entry(), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Teamtailor response too large')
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
    const connector = createTeamtailorConnector(entry(), {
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
})
