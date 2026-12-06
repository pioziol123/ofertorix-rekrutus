import { describe, expect, it, vi } from 'vitest'
import {
  builtVacancy,
  pageWith,
  pageWithoutDescriptionOf,
  pageWithoutOpenRoles,
  recordedDescription,
  recordedNotFound,
  recordedPage,
  recordedVacancies,
  recordedVacancy,
  skyroSite,
  type Vacancy,
} from '../../../../../tests/fixtures/careers-skyro/recorded.ts'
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
  createSkyroCareersConnector,
  skyroLayoutChanged,
  skyroNotFound,
} from './connector.ts'

const skyro = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'skyro',
)!

const pageUrl = 'https://www.skyro.io/career-and-culture'

async function sync(answer: () => Response) {
  const site = skyroSite(answer)
  const connector = createSkyroCareersConnector(skyro, {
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
      source: 'careers-skyro',
      url: ad.url,
      valid_to: ad.validTo,
      payload: ad.content,
      first_seen_at: '2026-12-06T10:00:00Z',
      last_seen_at: '2026-12-06T10:00:00Z',
      availability: 'available',
    },
    new Date('2026-12-06T12:00:00Z'),
  )

/** The ad of one vacancy of the recorded page, read through the projection. */
async function readRecorded(id: string) {
  const { ads } = await sync(recordedPage)
  const ad = ads.find((a) => a.externalId.startsWith(id))
  expect(ad).toBeDefined()
  return read(ad!)
}

/** The ad of a page listing the given vacancies alone. */
async function readOne(vacancy: Vacancy, texts?: Record<string, string>) {
  const { ads } = await sync(() => pageWith([vacancy], texts))
  expect(ads).toHaveLength(1)
  return read(ads[0]!)
}

describe('the source catalogue: Skyro careers page', () => {
  it('CS-AC01: holds "Skyro · strona kariery" with the identifier careers-skyro, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'skyro',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'skyro',
        companyName: 'Skyro',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get('careers-skyro')
    expect(sourceName('careers-skyro')).toBe('Skyro · strona kariery')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'skyro',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows the list by its id and display name, and no two sources share an id', () => {
    expect(companySourceId(skyro)).toBe('careers-skyro')
    expect(companySourceName(skyro)).toBe('Skyro · strona kariery')
    expect(sourceConnectors.get('careers-skyro').name).toBe('careers-skyro')
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('careers-')),
    ).toContain('careers-skyro')
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-skyro')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Skyro careers page read', () => {
  it('CL-AC04: reads the whole page in one request whatever scope the request carries', async () => {
    const connector = createSkyroCareersConnector(skyro)
    const panel = connector.scopeParameters(panelScopeRequest('careers-skyro'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(recordedPage)
    expect(requests).toEqual([pageUrl])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedVacancies().map((v) => v.documentId),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 40, stored: 40, failed: 0 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createSkyroCareersConnector(skyro, {
      fetch: skyroSite(recordedPage).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'acme', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Skyro careers page scope')
  })
})

describe('Skyro ad content (CS-AC02)', () => {
  it('gives each field of CS-R03 through the read of current ads', async () => {
    const vacancy = recordedVacancy('jtt15y7o')
    const ad = await readRecorded('jtt15y7o')
    expect(ad).toMatchObject({
      id: 'jtt15y7oyltbj0wlemwxfjt1',
      title: 'Risks Portfolio Analyst',
      company: 'Skyro',
      source: 'Skyro · strona kariery',
      url: 'https://www.skyro.io/career-and-culture/vacancy/jtt15y7oyltbj0wlemwxfjt1',
      locations: ['Kazakhstan', 'Armenia', 'Uzbekistan'],
      mode: 'remote',
      hours: null,
      seniority: null,
      salaries: [],
      published: null,
      validTo: null,
    })
    expect(ad.description).toBe(recordedDescription(vacancy))
    expect(ad.description).toMatch(/^Skyro is a rapidly expanding fintech/)
  })

  it('stores the description as the page gives it, in plain text', async () => {
    const { ads } = await sync(recordedPage)
    for (const ad of ads) {
      const vacancy = recordedVacancy(ad.externalId)
      expect(ad.content.description).toBe(recordedDescription(vacancy))
      expect(ad.content.description).not.toMatch(/<[a-z/!]/i)
    }
  })

  it('gives the work mode for remote and office, and none when the page gives none or another value', async () => {
    expect((await readRecorded('cynqm76r')).mode).toBe('remote')
    const office = await readRecorded('vn1bb4m8')
    expect(office).toMatchObject({
      mode: 'office',
      locations: ['Philippines'],
      title: 'Business Development Regional Officer',
    })
    const base = recordedVacancy('vn1bb4m8')
    for (const workSiteType of [undefined, null, 'Hybrid', 'remote', '']) {
      // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a
      // recorded one; the recorded page shows Onsite and Remote only.
      const ad = await readOne(builtVacancy(base, { workSiteType }))
      expect(ad.mode).toBeNull()
    }
  })

  it('leaves empty locations out', async () => {
    // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded one.
    const ad = await readOne(
      builtVacancy(recordedVacancy('uouxu7tl'), {
        locations: ['Armenia', ' ', '', 'Malaysia'],
      }),
    )
    expect(ad.locations).toEqual(['Armenia', 'Malaysia'])
  })

  it('keeps the vacancy with its description read, department included, as the original record', async () => {
    const vacancy = recordedVacancy('jtt15y7o')
    const { ads } = await sync(recordedPage)
    const ad = ads.find((a) => a.externalId === vacancy.documentId)!
    expect(ad.content.sourceRecord).toEqual({
      ...vacancy,
      description: recordedDescription(vacancy),
    })
    expect(ad.content).toMatchObject({
      contractTime: null,
      experienceLevel: null,
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
  })

  it('reads a description the page gives inline as the description (ASSUMPTION(oferty-pracy-amk.27/ASM-2))', async () => {
    const base = recordedVacancy('vn1bb4m8')
    // ASSUMPTION(oferty-pracy-amk.27/ASM-1): vacancies built from a recorded
    // one, their descriptions given inline and in a new text chunk.
    expect(
      (await readOne(builtVacancy(base, { description: 'Short text.' })))
        .description,
    ).toBe('Short text.')
    expect(
      (await readOne(builtVacancy(base, { description: '$$5 a day' })))
        .description,
    ).toBe('$5 a day')
    expect(
      (
        await readOne(builtVacancy(base, { description: '$ff1' }), {
          ff1: 'Zażółć gęślą jaźń\nline two',
        })
      ).description,
    ).toBe('Zażółć gęślą jaźń\nline two')
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readRecorded('cynqm76r')
    expect(ad.company).toBe('Skyro')
    expect(ad.source).toBe('Skyro · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = recordedVacancy('cynqm76r')
    // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded
    // one, its description a new text chunk starting with a 'US Only' sentence.
    const ad = await readOne(builtVacancy(remote, { description: '$ff2' }), {
      ff2: `This is a remote role. Location: US Only. ${recordedDescription(remote)}`,
    })
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Skyro completeness', () => {
  const [a, b, c] = recordedVacancies() as [Vacancy, Vacancy, Vacancy]

  it('CS-AC04: a vacancy whose description is not in the page is skipped as a failed read and the sync is incomplete', async () => {
    const { ads, result } = await sync(() => pageWithoutDescriptionOf(b))
    expect(ads).toHaveLength(39)
    expect(ads.map((ad) => ad.externalId)).not.toContain(b.documentId)
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 39 },
    })
    expect(result.complete || result.reason).toMatch(/1 failed to read/)
  })

  it('CS-AC04: a description referring to no text chunk, or not a text, is a failed read', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.27/ASM-1): vacancies built from recorded ones.
        builtVacancy(b, { description: '$29' }),
        builtVacancy(c, { description: undefined }),
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.documentId])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CS-AC04: a page without the list of open roles fails with a message saying the layout changed', async () => {
    await expect(sync(pageWithoutOpenRoles)).rejects.toThrow(
      new ConnectorError(skyroLayoutChanged),
    )
    expect(skyroLayoutChanged).toMatch(/layout changed/)
    for (const page of [
      '<html><body>Careers</body></html>',
      '<script>self.__next_f.push([1,"0:{\\"anchorId\\":\\"open-roles\\",\\"vacancies\\":\\"$29\\"}\\n"])</script>',
      '<script>self.__next_f.push([1,"0:{\\"anchorId\\":\\"open-roles\\",\\"vacancies\\":[]"])</script><script>self.__next_f.push(broken)</script>',
    ])
      await expect(sync(() => new Response(page))).rejects.toThrow(
        new ConnectorError(skyroLayoutChanged),
      )
  })

  it('CL-AC08: skips a vacancy without a title and a repeated vacancy, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded one.
        builtVacancy(b, { title: '  ' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a recorded vacancy listed twice.
        a,
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.documentId, c.documentId])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a vacancy without an identifier', async () => {
    const { ads, result } = await sync(() =>
      // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded one.
      pageWith([builtVacancy(a, { documentId: undefined }), c]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([c.documentId])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list of open roles is a complete sync with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.27/ASM-1): the recorded page with every
    // vacancy left out.
    const { ads, result } = await sync(() => pageWith([]))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: the page answered "not found" is the missing list', async () => {
    // ASSUMPTION(oferty-pracy-amk.27/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    await expect(sync(recordedNotFound)).rejects.toThrow(
      new ConnectorError(skyroNotFound),
    )
    expect(skyroNotFound).toMatch(/not found/)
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
    ].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded one.
      builtVacancy(a, { documentId: `built${i}`, title }),
    )
    const { ads, result } = await sync(() => pageWith(vacancies))
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('a vacancy that is not a job ad by its title is skipped also when its description is not in the page', async () => {
    const { ads, result } = await sync(() =>
      pageWith([
        a,
        // ASSUMPTION(oferty-pracy-amk.27/ASM-1): a vacancy built from a recorded one.
        builtVacancy(b, { title: 'General Application', description: '$fff' }),
      ]),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([a.documentId])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 1, failed: 0 },
    })
  })

  it('ends with a connector error on another status', async () => {
    for (const status of [204, 301, 403, 410])
      await expect(sync(() => new Response(null, { status }))).rejects.toThrow(
        `Skyro careers page HTTP ${status}`,
      )
  })
})

describe('Skyro failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createSkyroCareersConnector(skyro, {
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
    ).rejects.toThrow('Skyro careers page HTTP 503')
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
    const connector = createSkyroCareersConnector(skyro, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Skyro careers page response too large')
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
    const connector = createSkyroCareersConnector(skyro, {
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
