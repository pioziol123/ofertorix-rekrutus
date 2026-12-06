import { describe, expect, it, vi } from 'vitest'
import {
  bendingSpoonsSite,
  builtPosition,
  pageWith,
  pageWithoutData,
  recordedNotFound,
  recordedPage,
  recordedPosition,
  recordedPositions,
  type Position,
} from '../../../../../tests/fixtures/careers-bending-spoons/recorded.ts'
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
  bendingSpoonsLayoutChanged,
  bendingSpoonsNotFound,
  createBendingSpoonsCareersConnector,
} from './connector.ts'

const bendingSpoons = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'bending-spoons',
)!

const pageUrl = 'https://jobs.bendingspoons.com/'

async function sync(answer: () => Response) {
  const site = bendingSpoonsSite(answer)
  const connector = createBendingSpoonsCareersConnector(bendingSpoons, {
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
      source: 'careers-bending-spoons',
      url: ad.url,
      valid_to: ad.validTo,
      payload: ad.content,
      first_seen_at: '2026-12-06T10:00:00Z',
      last_seen_at: '2026-12-06T10:00:00Z',
      availability: 'available',
    },
    new Date('2026-12-06T12:00:00Z'),
  )

/** The ad of one position of the recorded page, read through the projection. */
async function readRecorded(id: string) {
  const { ads } = await sync(recordedPage)
  const ad = ads.find((a) => a.externalId.startsWith(id))
  expect(ad).toBeDefined()
  return read(ad!)
}

/** The ad of a page listing the given position alone. */
async function readOne(position: Position) {
  const { ads } = await sync(() => pageWith([position]))
  expect(ads).toHaveLength(1)
  return read(ads[0]!)
}

describe('the source catalogue: Bending Spoons careers page', () => {
  it('CB-AC01: holds "Bending Spoons · strona kariery" with the identifier careers-bending-spoons, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'bending-spoons',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'bending-spoons',
        companyName: 'Bending Spoons',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get('careers-bending-spoons')
    expect(sourceName('careers-bending-spoons')).toBe(
      'Bending Spoons · strona kariery',
    )
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'bending-spoons',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows the list by its id and display name, and no two sources share an id', () => {
    expect(companySourceId(bendingSpoons)).toBe('careers-bending-spoons')
    expect(companySourceName(bendingSpoons)).toBe(
      'Bending Spoons · strona kariery',
    )
    expect(sourceConnectors.get('careers-bending-spoons').name).toBe(
      'careers-bending-spoons',
    )
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('careers-')),
    ).toEqual(['careers-skyro', 'careers-bending-spoons'])
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-bending-spoons')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Bending Spoons careers page read', () => {
  it('CL-AC04: reads the whole page in one request whatever scope the request carries', async () => {
    const connector = createBendingSpoonsCareersConnector(bendingSpoons)
    const panel = connector.scopeParameters(
      panelScopeRequest('careers-bending-spoons'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(recordedPage)
    expect(requests).toEqual([pageUrl])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPositions().map((p) => p.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 8, stored: 8, skipped: 0, failed: 0 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createBendingSpoonsCareersConnector(bendingSpoons, {
      fetch: bendingSpoonsSite(recordedPage).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'skyro', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Bending Spoons careers page scope')
  })
})

describe('Bending Spoons ad content (CB-AC02)', () => {
  it('gives each field of CB-R03 through the read of current ads (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    const ad = await readRecorded('65893b45')
    expect(ad).toMatchObject({
      id: '65893b45cc0b3cab8f5473a7',
      title: 'Bookkeeper',
      company: 'Bending Spoons',
      source: 'Bending Spoons · strona kariery',
      url: 'https://jobs.bendingspoons.com/positions/65893b45cc0b3cab8f5473a7',
      locations: ['Milan (Italy)', 'Madrid (Spain)', 'Warsaw (Poland)'],
      mode: 'office',
      hours: 'permanent, fixed_term, full_time',
      seniority: null,
      salaries: [],
      published: null,
      validTo: null,
    })
  })

  it('gives the description of four parts: the summary, then the responsibilities, requirements and what the company offers under their headings (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    const { description } = await readRecorded('65893b45')
    const parts = description.split('\n\n')
    expect(parts[0]).toMatch(
      /^At Bending Spoons, we’re striving to build one of the all-time great companies\./,
    )
    expect(description).toContain(
      '\n\nResponsibilities\nManage invoicing and reconciliations. Handle transactions and invoicing with third-party vendors',
    )
    expect(description).toContain(
      '\n\nRequirements\nReasoning ability: Given the necessary knowledge, you can solve complex problems.',
    )
    expect(description).toContain(
      '\nDrive: You’re extremely ambitious in everything you do',
    )
    expect(description).toContain(
      '\n\nWhat we offer\nIncredibly talented, entrepreneurial teams: You’ll work in small, result-oriented, autonomous teams',
    )
    expect(description.indexOf('Responsibilities\n')).toBeLessThan(
      description.indexOf('Requirements\n'),
    )
    expect(description.indexOf('Requirements\n')).toBeLessThan(
      description.indexOf('What we offer\n'),
    )
    expect(description).not.toMatch(/<[a-z/!]/i)
  })

  it('stores the description in HTML as the page gives it, its lists as list items (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    const position = recordedPosition('65893b45')
    const { ads } = await sync(recordedPage)
    const ad = ads.find((a) => a.externalId === position.id)!
    const responsibilities = position.responsibilities as string[]
    type Item = { title: string; description: string }
    const requirements = position.requirements as Item[]
    const sellingPoints = position.sellingPoints as Item[]
    const items = (list: Item[]) =>
      list
        .map((i) => `<li><strong>${i.title}</strong>: ${i.description}</li>`)
        .join('')
    expect(ad.content.description).toBe(
      [
        position.highLevelDescription,
        `Responsibilities\n<ul>${responsibilities.map((r) => `<li>${r}</li>`).join('')}</ul>`,
        `Requirements\n<ul>${items(requirements)}</ul>`,
        `What we offer\n<ul>${items(sellingPoints)}</ul>`,
      ].join('\n\n'),
    )
  })

  it('leaves empty parts out of the description (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
    const ad = await readOne(
      builtPosition(recordedPosition('65893b45'), {
        highLevelDescription: ' ',
        responsibilities: [],
        requirements: [
          { title: 'R&D', description: '' },
          { title: '', description: '<span>Only text</span>' },
          { title: ' ', description: null },
        ],
        sellingPoints: undefined,
      }),
    )
    expect(ad.description).toBe('Requirements\nR&D\nOnly text')
  })

  it('gives the work mode remote for an ad allowing remote work, the office for one with offices only, and none otherwise (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    const remote = await readRecorded('6a7997d9')
    expect(remote).toMatchObject({
      title: 'Legal counsel, US',
      mode: 'remote',
      locations: [
        'New York (NY)',
        'Boston (MA)',
        'Miami (FL)',
        'Atlanta (GA)',
        'United States',
      ],
    })
    expect(await readRecorded('6b153b25')).toMatchObject({
      title: 'Legal counsel, employment, Milan',
      mode: 'office',
      locations: ['Milan (Italy)'],
    })
    const office = recordedPosition('6967821f')
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): positions built from a recorded
    // one; the recorded page shows no position allowing remote work in the
    // default countries and none without an office.
    expect(
      await readOne(
        builtPosition(office, { availableAsRemoteInDefaultCountries: true }),
      ),
    ).toMatchObject({
      mode: 'remote',
      locations: ['Milan (Italy)', 'London (UK)'],
    })
    for (const officeLocations of [[], undefined, null])
      expect(
        await readOne(builtPosition(office, { officeLocations })),
      ).toMatchObject({ mode: null, locations: [] })
  })

  it('leaves empty and repeated locations out (ASSUMPTION(oferty-pracy-amk.28/ASM-2))', async () => {
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
    const remote = recordedPosition('6a7997d9')
    const ad = await readOne(
      builtPosition(remote, {
        officeLocations: [
          ...(remote.officeLocations as unknown[]).slice(0, 1),
          { title: ' ' },
          { title: 'United States' },
        ],
      }),
    )
    expect(ad.locations).toEqual(['New York (NY)', 'United States'])
  })

  it('gives the working time from the contract types and the schedule as the page gives them', async () => {
    expect((await readRecorded('6a984ec1')).hours).toBe(
      'fixed_term, internship, full_time',
    )
    expect((await readRecorded('6abcc9f8')).hours).toBe('internship, full_time')
    expect((await readRecorded('67c6dc18')).hours).toBe(
      'permanent, fixed_term, full_time_and_part_time',
    )
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
    expect(
      (
        await readOne(
          builtPosition(recordedPosition('65893b45'), {
            typesOfContract: [],
            workSchedule: null,
          }),
        )
      ).hours,
    ).toBeNull()
  })

  it('keeps the position as the page gives it, its status included, as the original record', async () => {
    const position = recordedPosition('65893b45')
    const { ads } = await sync(recordedPage)
    const ad = ads.find((a) => a.externalId === position.id)!
    expect(ad.content.sourceRecord).toEqual(position)
    expect(ad.content.sourceRecord).toMatchObject({ status: 'active' })
    expect(ad.content).toMatchObject({
      experienceLevel: null,
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readRecorded('6adb2cf6')
    expect(ad.company).toBe('Bending Spoons')
    expect(ad.source).toBe('Bending Spoons · strona kariery')
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = recordedPosition('6adb2cf6')
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded
    // one, its summary starting with a 'US Only' sentence.
    const ad = await readOne(
      builtPosition(remote, {
        highLevelDescription: `<span>This is a remote role. Location: US Only.</span> ${String(remote.highLevelDescription)}`,
      }),
    )
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Bending Spoons completeness', () => {
  const [a, b, c] = recordedPositions() as [Position, Position, Position]

  it('CB-AC05: a position whose status is not "active" is skipped as closed and the sync stays complete', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.28/ASM-1): positions built from recorded
        // ones; every recorded position is "active".
        builtPosition(b, { status: 'closed' }),
        builtPosition(c, { status: 'Active' }),
        builtPosition(c, { id: 'built0', status: undefined }),
        builtPosition(c, { id: 'built1', status: null }),
        builtPosition(c, { id: undefined, jobTitle: '', status: 'paused' }),
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, skipped: 5, stored: 1, rejected: 0 },
    })
  })

  it('CB-AC04: a page without the list fails with a message saying the layout changed', async () => {
    await expect(sync(pageWithoutData)).rejects.toThrow(
      new ConnectorError(bendingSpoonsLayoutChanged),
    )
    expect(bendingSpoonsLayoutChanged).toMatch(/layout changed/)
    for (const page of [
      '<html><body>Jobs</body></html>',
      '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}}}</script>',
      '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"list":{}}}}</script>',
      '<script id="__NEXT_DATA__" type="application/json">{"props":</script>',
    ])
      await expect(sync(() => new Response(page))).rejects.toThrow(
        new ConnectorError(bendingSpoonsLayoutChanged),
      )
  })

  it('CL-AC08: skips a position without a title and a repeated position, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
        builtPosition(b, { jobTitle: '  ' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a recorded position listed twice.
        a,
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a position without an identifier', async () => {
    const { ads, result } = await sync(() =>
      // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
      pageWith([builtPosition(a, { id: undefined }), c]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list is a complete sync with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): the recorded page with every
    // position left out.
    const { ads, result } = await sync(() => pageWith([]))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: the page answered "not found" is the missing list', async () => {
    // ASSUMPTION(oferty-pracy-amk.28/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    await expect(sync(recordedNotFound)).rejects.toThrow(
      new ConnectorError(bendingSpoonsNotFound),
    )
    expect(bendingSpoonsNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const kept = [
      'General Counsel',
      'Application Security Engineer',
      'Talent Acquisition Partner',
      'Experienced Software Engineer',
      'Top talent wanted',
    ]
    const positions = [
      'General Application',
      'Talent Pool: Fullstack Engineer (m/f/d)',
      'Join our Talent Community to learn about future job opportunities!',
      'Account Executive - EMEA - Future opportunities',
      'Please send us your CV - Spontaneous Application',
      ...kept,
    ].map((jobTitle, i) =>
      // ASSUMPTION(oferty-pracy-amk.28/ASM-1): a position built from a recorded one.
      builtPosition(a, { id: `built${i}`, jobTitle }),
    )
    const { ads, result } = await sync(() => pageWith(positions))
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on another status', async () => {
    for (const status of [204, 301, 403, 410])
      await expect(sync(() => new Response(null, { status }))).rejects.toThrow(
        `Bending Spoons careers page HTTP ${status}`,
      )
  })
})

describe('Bending Spoons failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createBendingSpoonsCareersConnector(bendingSpoons, {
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
    ).rejects.toThrow('Bending Spoons careers page HTTP 503')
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
    const connector = createBendingSpoonsCareersConnector(bendingSpoons, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Bending Spoons careers page response too large')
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
    const connector = createBendingSpoonsCareersConnector(bendingSpoons, {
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
