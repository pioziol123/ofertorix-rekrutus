import { describe, expect, it, vi } from 'vitest'
import {
  builtPost,
  gemService,
  recordedNotFound,
  recordedPost,
  recordedPosts,
  recordedResponse,
  type Post,
} from '../../../../../tests/fixtures/gem/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type GemCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createGemConnector, gemListNotFound, gemListUrl } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<GemCompanySource> = {},
): GemCompanySource => ({
  service: 'gem',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

const list = (company: string) =>
  companySources.find(
    (e): e is GemCompanySource => e.service === 'gem' && e.company === company,
  )!

const rootly = list('rootly')
const burnt = list('theburntapp-com')

async function sync(
  board: GemCompanySource,
  answer: readonly Post[] | (() => Response),
) {
  const service = gemService({ [board.company]: answer })
  const connector = createGemConnector(board, {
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
  projectSourceAd(
    {
      id: ad.externalId,
      source,
      url: ad.url,
      valid_to: ad.validTo,
      payload: ad.content,
      first_seen_at: '2026-12-05T10:00:00Z',
      last_seen_at: '2026-12-05T10:00:00Z',
      availability: 'available',
    },
    new Date('2026-12-05T12:00:00Z'),
  )

async function readAd(post: Post, board = rootly) {
  const { ads } = await sync(board, [post])
  expect(ads).toHaveLength(1)
  return read(ads[0]!, companySourceId(board))
}

const listUrl = (board: string) =>
  `https://api.gem.com/job_board/v0/${board}/job_posts/`

const hybridId = '4015886007'
const remoteId = 'am9icG9zdDo6WGY8F_J0F1hLFOVgkEKU'
const bayAreaId = 'am9icG9zdDoOj567N2lALN5zfES0Lp2h'

describe('the source catalogue of Gem company lists', () => {
  it('GM-AC01: holds Rootly and Burnt as "Rootly · Gem" and "Burnt · Gem", enabled and without a filter', () => {
    expect(companySources.filter((e) => e.service === 'gem')).toEqual([
      {
        service: 'gem',
        company: 'rootly',
        companyName: 'Rootly',
        enabled: true,
      },
      {
        service: 'gem',
        company: 'theburntapp-com',
        companyName: 'Burnt',
        enabled: true,
      },
    ])
    for (const [id, company, name] of [
      ['gem-rootly', 'rootly', 'Rootly · Gem'],
      ['gem-theburntapp-com', 'theburntapp-com', 'Burnt · Gem'],
    ] as const) {
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(name)
      expect(connector.enabled()).toBe(true)
      expect(connector.scopeParameters()).toEqual({
        service: 'gem',
        company,
        adapterVersion: 1,
      })
    }
  })

  it('CL-AC01: knows every Gem list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((e) => e.service === 'gem')
    for (const gem of lists) {
      const id = companySourceId(gem)
      expect(id).toBe(`gem-${gem.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(gem))
      expect(sourceName(id)).toBe(`${gem.companyName} · Gem`)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('gem-')),
    ).toEqual(['gem-rootly', 'gem-theburntapp-com'])
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a list extended by one Gem entry and nothing else knows that list and syncs it', async () => {
    const added = entry('careers', { companyName: 'Acme' })
    const service = gemService({ careers: recordedResponse('careers') })
    const connectors = createCompanyListConnectors([...companySources, added], {
      fetch: service.fetch,
      sleep: async () => {},
    })
    const connector = connectors.find((c) => c.name === 'gem-careers')!
    expect(companySourceName(added)).toBe('Acme · Gem')
    expect(connector.enabled()).toBe(true)
    const ads: ConnectorAd[] = []
    const result = await connector.fetch(
      connector.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(service.requests).toEqual([listUrl('careers')])
    expect(result.complete).toBe(true)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPosts('careers').map((p) => p.id),
    )
    expect(ads.every((ad) => ad.content.company === 'Acme')).toBe(true)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const id of ['gem-rootly', 'gem-theburntapp-com']) {
      const connector = sourceConnectors.get(id)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })

  it('reads the board as one URL-encoded path segment and refuses an empty or dot segment', () => {
    expect(gemListUrl('theburntapp-com').href).toBe(listUrl('theburntapp-com'))
    expect(gemListUrl('a/b c').href).toBe(listUrl('a%2Fb%20c'))
    for (const board of ['', ' ', '.', '..'])
      expect(() => gemListUrl(board)).toThrow(ConnectorError)
  })
})

describe('Gem read', () => {
  it('CL-AC04: reads the whole list of job posts whatever scope the request carries', async () => {
    const connector = createGemConnector(rootly)
    const panel = connector.scopeParameters(panelScopeRequest('gem-rootly'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(
      rootly,
      recordedResponse('rootly'),
    )
    expect(requests).toEqual([listUrl('rootly')])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPosts('rootly').map((p) => p.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, stored: 4 },
    })
  })

  it("reads Burnt's whole recorded list", async () => {
    const { requests, ads, result } = await sync(
      burnt,
      recordedResponse('theburntapp-com'),
    )
    expect(requests).toEqual([listUrl('theburntapp-com')])
    expect(ads).toHaveLength(4)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, stored: 4 },
    })
  })
})

describe('Gem ad content (GM-AC02)', () => {
  const hybrid = recordedPost('rootly', hybridId)

  it('gives each field of GM-R02 through the read of current ads', async () => {
    const ad = await readAd(hybrid)
    expect(ad).toMatchObject({
      id: hybridId,
      title: 'Senior Product Engineer',
      company: 'Rootly',
      source: 'Rootly · Gem',
      url: 'https://jobs.gem.com/rootly/4015886007',
      locations: ['Toronto, Canada', 'Toronto (Hybrid)'],
      mode: 'hybrid',
      hours: 'full_time',
      published: '2023-04-17T14:11:41.000Z',
      seniority: null,
      validTo: null,
      salaries: [],
    })
  })

  it('gives the description as Gem gives it', async () => {
    const { ads } = await sync(rootly, [hybrid])
    expect(ads[0]!.content.description).toBe(hybrid.content)
    const text = (await readAd(hybrid)).description
    expect(text).toMatch(/^About Rootly\n/)
    expect(text).not.toMatch(/<[a-z/!]/)
  })

  it('gives the location and every office, leaving out empty and repeated names', async () => {
    const bayArea = recordedPost('rootly', bayAreaId)
    expect((await readAd(bayArea)).locations).toEqual([
      'United States - Remote',
      'Bay Area',
    ])
    // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
    const offices = builtPost(bayArea, {
      offices: [
        { name: 'Bay Area' },
        { name: ' ' },
        { name: 'United States - Remote' },
        { name: 'New York' },
      ],
    })
    expect((await readAd(offices)).locations).toEqual([
      'United States - Remote',
      'Bay Area',
      'New York',
    ])
    // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
    const none = builtPost(bayArea, { location: null, offices: [] })
    expect((await readAd(none)).locations).toEqual([])
  })

  it('gives the work mode for remote and hybrid, and none when Gem gives none or another value', async () => {
    expect((await readAd(recordedPost('rootly', remoteId))).mode).toBe('remote')
    expect((await readAd(hybrid)).mode).toBe('hybrid')
    const [office] = recordedPosts('theburntapp-com')
    expect(office!.location_type).toBe('in_office')
    expect((await readAd(office!, burnt)).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.15/ASM-1): posts built from a recorded one.
    const absent = builtPost(hybrid, { location_type: undefined })
    expect((await readAd(absent)).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.15/ASM-1): posts built from a recorded one.
    const empty = builtPost(hybrid, { location_type: null })
    expect((await readAd(empty)).mode).toBeNull()
  })

  it("gives the working time as Gem's employment type", async () => {
    const intern = recordedPosts('theburntapp-com').find(
      (p) => p.employment_type === 'intern',
    )!
    expect((await readAd(intern, burnt)).hours).toBe('intern')
  })

  it('keeps salary, experience level and expiry date unknown, and the post as Gem gave it as the original record', async () => {
    const bayArea = recordedPost('rootly', bayAreaId)
    const { ads } = await sync(rootly, [bayArea])
    expect(ads[0]!.content).toMatchObject({
      salaries: [],
      experienceLevel: null,
      validTo: null,
      skills: [],
      qualificationUnknown: [],
      sourceRecord: bayArea,
    })
    expect(ads[0]!.validTo).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(recordedPost('rootly', remoteId))
    expect(ad.company).toBe('Rootly')
    expect(ad.source).toBe('Rootly · Gem')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = recordedPost('rootly', remoteId)
    // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
    const usOnly = builtPost(remote, {
      content: `<p>This is a remote role. Location: US Only.</p>${String(remote.content)}`,
    })
    const ad = await readAd(usOnly)
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Gem completeness', () => {
  const [a, b, c] = recordedPosts('rootly') as [Post, Post, Post]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(rootly, [
      a,
      // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
      builtPost(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a recorded post listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a post without an identifier', async () => {
    const { ads, result } = await sync(rootly, [
      // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
      builtPost(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as Gem answers it, is complete', async () => {
    expect(recordedPosts('test')).toEqual([])
    const { ads, result } = await sync(entry('test'), recordedResponse('test'))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing board, answered with 404, fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board-xyz-123'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(gemListNotFound))
    expect(gemListNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const kept = [
      'General Counsel',
      'Application Security Engineer',
      'Talent Acquisition Partner',
      'Experienced Software Engineer',
      'Top talent wanted',
    ]
    const response = [
      'General Application',
      'Talent Pool: Fullstack Engineer (m/f/d)',
      'Join our Talent Community to learn about future job opportunities!',
      'Account Executive - EMEA - Future opportunities',
      'Please send us your CV - Spontaneous Application',
      ...kept,
    ].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.15/ASM-1): a post built from a recorded one.
      builtPost(a, { id: `built-${i}`, title }),
    )
    const { ads, result } = await sync(rootly, response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [{}, { data: [] }, null, 'posts'])
      await expect(sync(rootly, () => Response.json(body))).rejects.toThrow(
        new ConnectorError('Gem response has an unexpected shape'),
      )
    await expect(
      sync(rootly, () => new Response('<html></html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(rootly, () => new Response('', { status: 403 })),
    ).rejects.toThrow('Gem HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createGemConnector(rootly, {
      fetch: gemService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'gem', company: 'acme', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Gem scope')
  })
})

describe('Gem failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createGemConnector(rootly, {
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
    ).rejects.toThrow('Gem HTTP 503')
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
    const connector = createGemConnector(rootly, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Gem response too large')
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
    const connector = createGemConnector(rootly, {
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
