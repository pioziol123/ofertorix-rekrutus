import { describe, expect, it, vi } from 'vitest'
import {
  builtVacancy,
  encodedVacancy,
  careersPageUrl,
  pageWith,
  pageWithComponent,
  pageWithProps,
  pageWithoutIsland,
  recordedNotFound,
  recordedPage,
  recordedPageHtml,
  recordedVacancies,
  recordedVacancy,
  scalableSolutionsSite,
  type Vacancy,
} from '../../../../../tests/fixtures/careers-scalable-solutions/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type CareersPageCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createScalableSolutionsCareersConnector,
  scalableSolutionsLayoutChanged,
  scalableSolutionsNotFound,
} from './connector.ts'
import { readScalableSolutionsVacancies } from './translate.ts'

const scalableSolutions = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'scalable-solutions',
)!

const source = 'careers-scalable-solutions'

async function sync(answer: () => Response) {
  const site = scalableSolutionsSite(answer)
  const connector = createScalableSolutionsCareersConnector(scalableSolutions, {
    fetch: site.fetch,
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
  return { ads, result, requests: site.requests }
}

/** Reads a stored ad of the list through the projection of the ad read. */
const read = (ad: ConnectorAd) =>
  projectSourceAd(
    {
      id: ad.externalId,
      source,
      url: ad.url,
      valid_to: ad.validTo,
      payload: ad.content,
      first_seen_at: '2026-12-07T10:00:00Z',
      last_seen_at: '2026-12-07T10:00:00Z',
      availability: 'available',
    },
    new Date('2026-12-07T12:00:00Z'),
  )

/** The ad of one vacancy of the recorded page, read through the projection. */
async function readRecorded(slug: string) {
  const { ads } = await sync(recordedPage)
  const ad = ads.find((a) => a.url?.endsWith(`/${slug}`))
  expect(ad).toBeDefined()
  return read(ad!)
}

/** The ad of a page listing the given vacancy alone. */
async function readOne(vacancy: Vacancy) {
  const { ads } = await sync(() => pageWith([vacancy]))
  expect(ads).toHaveLength(1)
  return read(ads[0]!)
}

describe('the source catalogue: Scalable Solutions careers page', () => {
  it('CC-AC01: holds "Scalable Solutions · strona kariery" with the identifier careers-scalable-solutions, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'scalable-solutions',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'scalable-solutions',
        companyName: 'Scalable Solutions',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get(source)
    expect(sourceName(source)).toBe('Scalable Solutions · strona kariery')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'scalable-solutions',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows the list by its id and display name, and no two sources share an id', () => {
    expect(companySourceId(scalableSolutions)).toBe(source)
    expect(companySourceName(scalableSolutions)).toBe(
      'Scalable Solutions · strona kariery',
    )
    expect(sourceConnectors.get(source).name).toBe(source)
    const names = sourceConnectors.names()
    expect(names).toContain(source)
    expect(new Set(names).size).toBe(names.length)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get(source)
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Scalable Solutions careers page read', () => {
  it('CL-AC04: reads the whole page in one request whatever scope the request carries', async () => {
    const connector = createScalableSolutionsCareersConnector(scalableSolutions)
    const panel = connector.scopeParameters(panelScopeRequest(source))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(recordedPage)
    expect(requests).toEqual([careersPageUrl])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      'ang8qw0lh1ad3u44sce6o7vt',
      'i1dzcujso0apkb036nkhv7g9',
      'r9bcev585pj8k5651ymxbvfv',
      'fnymtvr042gea1lvdzs1n7t0',
      'gpskyu5vxqq66z8k0yyeemsc',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 5, stored: 5, skipped: 0, failed: 0 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createScalableSolutionsCareersConnector(
      scalableSolutions,
      { fetch: scalableSolutionsSite(recordedPage).fetch },
    )
    await expect(
      connector.fetch(
        { service: 'careers', company: 'skyro', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Scalable Solutions careers page scope')
  })
})

describe('Scalable Solutions page decoding', () => {
  it("decodes the vacancies from the JobListing island's props in Astro's encoding", () => {
    const vacancies = readScalableSolutionsVacancies(recordedPageHtml())!
    expect(vacancies).toEqual(recordedVacancies())
    expect(vacancies).toHaveLength(5)
    expect(vacancies[0]).toMatchObject({
      id: 311,
      name: 'C++ developer',
      documentId: 'ang8qw0lh1ad3u44sce6o7vt',
      category: { id: 107, name: 'Backend' },
      order: null,
      department: null,
      additional_categories: [],
    })
    expect((vacancies[0] as Vacancy).markdown).toMatch(
      /^#### About the role\nWe are looking for a versatile developer/,
    )
  })

  it("reads a vacancy value of each of Astro's other types as the text or numbers Astro writes for it", async () => {
    const vacancy = recordedVacancy('service-desk-specialist')
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a recorded vacancy, encoded as
    // Astro encodes it, with values of types the recorded page does not show.
    const encoded = encodedVacancy(vacancy, {
      publishedAt: [3, '2026-12-01T09:30:00.000Z'],
      updatedAt: [3, '2026-12-02T10:00:00.000Z'],
      link: [7, 'https://scalablesolutions.io/careers'],
      pattern: [2, '^dev'],
      count: [6, '12345678901234567890'],
      tags: [
        5,
        [
          [0, 'remote'],
          [0, 'backend'],
        ],
      ],
      labels: [
        4,
        [
          [
            1,
            [
              [0, 'team'],
              [0, 'core'],
            ],
          ],
        ],
      ],
      bytes: [8, [1, 2, 3]],
      wide: [9, [300]],
      wider: [10, [70000]],
      limit: [11, 1],
      floor: [11, -1],
      order: [0],
    })
    const { ads, result } = await sync(() => pageWith([encoded]))
    expect(result.complete).toBe(true)
    expect(ads).toHaveLength(1)
    expect(ads[0]!.content.validFrom).toBe('2026-12-01T09:30:00.000Z')
    expect(read(ads[0]!).published).toBe('2026-12-01T09:30:00.000Z')
    expect(ads[0]!.content.sourceRecord).toEqual({
      ...Object.fromEntries(
        Object.entries(vacancy).filter(([key]) => key !== 'order'),
      ),
      publishedAt: '2026-12-01T09:30:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
      link: 'https://scalablesolutions.io/careers',
      pattern: '^dev',
      count: '12345678901234567890',
      tags: ['remote', 'backend'],
      labels: [['team', 'core']],
      bytes: [1, 2, 3],
      wide: [300],
      wider: [70000],
      limit: 'Infinity',
      floor: '-Infinity',
    })
  })

  it('reads no list from a page without the island, with props that are no JSON or without a vacancies array', async () => {
    expect(
      readScalableSolutionsVacancies(await pageWithoutIsland().text()),
    ).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the recorded page with its
    // island renamed, or its props replaced.
    for (const page of [
      pageWithComponent('Header'),
      pageWithProps('{"vacancies":'),
      pageWithProps('{"lang":[0,"en"]}'),
      pageWithProps('{"vacancies":[0,{}]}'),
      pageWithProps('{"vacancies":[5,[]]}'),
      pageWithProps('[1,[]]'),
    ])
      expect(readScalableSolutionsVacancies(await page.text())).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the recorded page with every
    // vacancy left out.
    expect(
      readScalableSolutionsVacancies(
        await pageWithProps('{"vacancies":[1,[]]}').text(),
      ),
    ).toEqual([])
  })

  it("reads no list when a vacancy holds a value outside Astro's encoding", async () => {
    const vacancy = recordedVacancy('service-desk-specialist')
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the recorded page with one
    // recorded vacancy holding a value Astro's serializer never writes.
    for (const outside of [
      [12, 'x'],
      [3, '2026-12-01', 'extra'],
      [0, ['raw', 'array']],
      [3, 20261201],
      [8, ['a']],
      [11, 0],
      [4, [[0, 'not a pair']]],
      'raw',
    ])
      expect(
        readScalableSolutionsVacancies(
          await pageWith([
            encodedVacancy(vacancy, { publishedAt: outside }),
          ]).text(),
        ),
      ).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a raw object under type 0, its
    // values not encoded.
    expect(
      readScalableSolutionsVacancies(await pageWith([[0, vacancy]]).text()),
    ).toBeNull()
  })
})

describe('Scalable Solutions ad content (CC-AC02)', () => {
  it('gives each field of CC-R03 through the read of current ads', async () => {
    const ad = await readRecorded('c-plus-plus-developer')
    expect(ad).toMatchObject({
      id: 'ang8qw0lh1ad3u44sce6o7vt',
      title: 'C++ developer',
      company: 'Scalable Solutions',
      source: 'Scalable Solutions · strona kariery',
      url: 'https://scalablesolutions.io/careers/vacancy/c-plus-plus-developer',
      locations: ['Remote'],
      hours: 'Full-time',
      seniority: 'Middle',
      published: '2026-10-05T11:35:11.224Z',
      mode: null,
      salaries: [],
      validTo: null,
    })
    expect(ad.description).toBe(
      String(recordedVacancy('c-plus-plus-developer').markdown),
    )
    expect(ad.description).toContain(
      '#### Job description\n- Develop new and enhance existing product features in the trading core',
    )
  })

  it('stores the markdown as the page gives it, the location, working time and experience as the page writes them', async () => {
    const { ads } = await sync(recordedPage)
    const byDocument = Object.fromEntries(
      ads.map((ad) => [ad.externalId, ad.content]),
    )
    for (const vacancy of recordedVacancies())
      expect(byDocument[vacancy.documentId]).toMatchObject({
        description: vacancy.markdown,
        locations: [vacancy.location],
        contractTime: vacancy.time,
        experienceLevel: vacancy.experience,
        validFrom: vacancy.publishedAt,
        isRemote: null,
        isHybrid: null,
        validTo: null,
        salaries: [],
        skills: [],
        qualificationUnknown: [],
      })
    expect(byDocument['i1dzcujso0apkb036nkhv7g9']).toMatchObject({
      title: 'Project Manager',
      locations: ['Remote/Tbilisi'],
    })
    expect(byDocument['fnymtvr042gea1lvdzs1n7t0']).toMatchObject({
      locations: ['Remote / Tbilisi'],
      experienceLevel: 'Lead',
    })
    expect(byDocument['gpskyu5vxqq66z8k0yyeemsc']).toMatchObject({
      experienceLevel: 'Junior+',
    })
  })

  it('leaves out what a vacancy does not give', async () => {
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a vacancy built from a recorded one.
    const ad = await readOne(
      builtVacancy(recordedVacancy('service-desk-specialist'), {
        location: ' ',
        time: null,
        experience: undefined,
        publishedAt: 'not a date',
        markdown: undefined,
      }),
    )
    expect(ad).toMatchObject({
      locations: [],
      hours: null,
      seniority: null,
      published: null,
      description: '',
    })
  })

  it('keeps the decoded vacancy, its category and dates included, as the original record', async () => {
    const vacancy = recordedVacancy('head-of-infrastructure')
    const { ads } = await sync(recordedPage)
    const ad = ads.find((a) => a.externalId === vacancy.documentId)!
    expect(ad.content.sourceRecord).toEqual(vacancy)
    expect(ad.content.sourceRecord).toMatchObject({
      category: { name: 'Infrastructure' },
      createdAt: '2026-02-09T14:17:33.512Z',
      updatedAt: '2026-10-15T12:39:47.108Z',
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readRecorded('service-desk-specialist')
    expect(ad.company).toBe('Scalable Solutions')
    expect(ad.source).toBe('Scalable Solutions · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const vacancy = recordedVacancy('service-desk-specialist')
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a vacancy built from a recorded
    // one, its markdown starting with a 'US Only' sentence.
    const ad = await readOne(
      builtVacancy(vacancy, {
        markdown: `This is a remote role. Location: US Only.\n\n${String(vacancy.markdown)}`,
      }),
    )
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Scalable Solutions completeness', () => {
  const [a, b, c] = recordedVacancies() as [Vacancy, Vacancy, Vacancy]

  it('CC-AC04: a page without the list fails with a message saying the layout changed', async () => {
    await expect(sync(pageWithoutIsland)).rejects.toThrow(
      new ConnectorError(scalableSolutionsLayoutChanged),
    )
    expect(scalableSolutionsLayoutChanged).toMatch(/layout changed/)
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the recorded page with one
    // vacancy written outside Astro's encoding: a raw object under type 0,
    // its values not encoded, or a value of a type number Astro has not.
    for (const outside of [[0, b], encodedVacancy(b, { name: [12, 'x'] })])
      await expect(sync(() => pageWith([a, outside]))).rejects.toThrow(
        new ConnectorError(scalableSolutionsLayoutChanged),
      )
  })

  it('CL-AC08: skips a vacancy without a title and a repeated vacancy, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a vacancy built from a recorded one.
        builtVacancy(b, { name: '  ' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a recorded vacancy listed twice.
        a,
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.documentId, c.documentId])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a vacancy without a documentId, whatever its numeric id', async () => {
    const { ads, result } = await sync(() =>
      // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a vacancy built from a recorded one.
      pageWith([builtVacancy(a, { documentId: undefined }), c]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([c.documentId])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list is a complete sync with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the recorded page with every
    // vacancy left out.
    const { ads, result } = await sync(() => pageWith([]))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: the page answered "not found" is the missing list', async () => {
    // ASSUMPTION(oferty-pracy-amk.32/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    await expect(sync(recordedNotFound)).rejects.toThrow(
      new ConnectorError(scalableSolutionsNotFound),
    )
    expect(scalableSolutionsNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const kept = [
      'General Counsel',
      'Application Security Engineer',
      'Talent Acquisition Partner',
      'Experienced Software Engineer',
      'Top talent wanted',
    ]
    const vacancies = [
      'General Application',
      'Talent Pool: Fullstack Engineer (m/f/d)',
      'Join our Talent Community to learn about future job opportunities!',
      'Account Executive - EMEA - Future opportunities',
      'Please send us your CV - Spontaneous Application',
      ...kept,
    ].map((name, i) =>
      // ASSUMPTION(oferty-pracy-amk.32/ASM-1): a vacancy built from a recorded one.
      builtVacancy(a, { documentId: `built${i}`, slug: `built-${i}`, name }),
    )
    const { ads, result } = await sync(() => pageWith(vacancies))
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on another status', async () => {
    for (const status of [204, 301, 403, 410])
      await expect(sync(() => new Response(null, { status }))).rejects.toThrow(
        `Scalable Solutions careers page HTTP ${status}`,
      )
  })
})

describe('Scalable Solutions failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createScalableSolutionsCareersConnector(
      scalableSolutions,
      { fetch: fetcher, sleep: async () => {} },
    )
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Scalable Solutions careers page HTTP 503')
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
    const connector = createScalableSolutionsCareersConnector(
      scalableSolutions,
      { fetch: async () => new Response(body, { status: 200 }) },
    )
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Scalable Solutions careers page response too large')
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
          // The site never answers; the clock runs to the next timer.
          queueMicrotask(() => {
            const timer = timers.shift()!
            now = timer.at
            timer.callback()
          })
        }),
    )
    const connector = createScalableSolutionsCareersConnector(
      scalableSolutions,
      {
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
      },
    )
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
