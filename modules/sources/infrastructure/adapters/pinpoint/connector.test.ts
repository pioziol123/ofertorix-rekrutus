import { describe, expect, it, vi } from 'vitest'
import {
  builtPosting,
  pinpointService,
  recordedBody,
  recordedNotFound,
  recordedPosting,
  recordedPostings,
  recordedResponse,
  type Posting,
} from '../../../../../tests/fixtures/pinpoint/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type PinpointCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createPinpointConnector,
  pinpointListNotFound,
  pinpointListUrl,
} from './connector.ts'

const entry = (
  company: string,
  changes: Partial<PinpointCompanySource> = {},
): PinpointCompanySource => ({
  service: 'pinpoint',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

const tabby = companySources.find(
  (e): e is PinpointCompanySource =>
    e.service === 'pinpoint' && e.company === 'tabby',
)!

async function sync(
  list: PinpointCompanySource,
  answer: readonly Posting[] | (() => Response),
) {
  const service = pinpointService({ [list.company]: answer })
  const connector = createPinpointConnector(list, {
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

async function readAd(posting: Posting, list = tabby) {
  const { ads } = await sync(list, [posting])
  expect(ads).toHaveLength(1)
  return read(ads[0]!, companySourceId(list))
}

const tabbyUrl = 'https://tabby.pinpointhq.com/postings.json'

describe('the source catalogue of Pinpoint company lists', () => {
  it('PP-AC01: holds Tabby as "Tabby · Pinpoint", enabled and without a filter', () => {
    const lists = companySources.filter((list) => list.service === 'pinpoint')
    expect(lists).toEqual([
      {
        service: 'pinpoint',
        company: 'tabby',
        companyName: 'Tabby',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get('pinpoint-tabby')
    expect(sourceName('pinpoint-tabby')).toBe('Tabby · Pinpoint')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'pinpoint',
      company: 'tabby',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows every Pinpoint list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'pinpoint')
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`pinpoint-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Pinpoint`)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('pinpoint-')),
    ).toEqual(['pinpoint-tabby'])
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a list extended by one Pinpoint entry and nothing else knows that list and syncs it', async () => {
    const acme = entry('acme', { companyName: 'Acme' })
    const service = pinpointService({ acme: recordedResponse('acme') })
    const connectors = createCompanyListConnectors([...companySources, acme], {
      fetch: service.fetch,
      sleep: async () => {},
    })
    const connector = connectors.find((c) => c.name === 'pinpoint-acme')!
    expect(companySourceName(acme)).toBe('Acme · Pinpoint')
    expect(connector.enabled()).toBe(true)
    const ads: ConnectorAd[] = []
    const result = await connector.fetch(
      connector.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(service.requests).toEqual([
      'https://acme.pinpointhq.com/postings.json',
    ])
    expect(result.complete).toBe(true)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPostings('acme').map((p) => p.id),
    )
    expect(ads.every((ad) => ad.content.company === 'Acme')).toBe(true)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('pinpoint-tabby')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })

  it('refuses a board that is not one label of a Pinpoint address', () => {
    for (const board of ['../x', 'a.b', 'x/y', ''])
      expect(() => pinpointListUrl(board)).toThrow(ConnectorError)
  })
})

describe('Pinpoint read', () => {
  it('CL-AC04: reads the whole list of postings whatever scope the request carries', async () => {
    const connector = createPinpointConnector(tabby)
    const panel = connector.scopeParameters(panelScopeRequest('pinpoint-tabby'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(
      tabby,
      recordedResponse('tabby'),
    )
    expect(requests).toEqual([tabbyUrl])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPostings('tabby').map((p) => p.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 8, stored: 8 },
    })
  })

  it('PP-AC03: two postings of one job for two locations are two ads, each with its own link and location, and the list is complete', async () => {
    const remote = recordedPosting('tabby', '599110')
    const serbia = recordedPosting('tabby', '603447')
    expect(record(remote.job).id).toBe(record(serbia.job).id)
    const { ads, result } = await sync(tabby, [remote, serbia])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { duplicated: 0, stored: 2 },
    })
    expect(
      ads
        .map((ad) => read(ad, 'pinpoint-tabby'))
        .map((ad) => [ad.id, ad.url, ad.locations]),
    ).toEqual([
      ['599110', remote.url, ['Remote']],
      ['603447', serbia.url, ['Remote/Serbia']],
    ])
    expect(remote.url).not.toBe(serbia.url)
  })
})

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

describe('Pinpoint ad content (PP-AC02)', () => {
  const shown = recordedPosting('tabby', '454116')

  it('gives each field of PP-R02 through the read of current ads', async () => {
    const ad = await readAd(shown)
    expect(ad).toMatchObject({
      id: '454116',
      title: 'Customer Service Representative Recruitment Day –   Riyadah',
      company: 'Tabby',
      source: 'Tabby · Pinpoint',
      url: 'https://tabby.pinpointhq.com/en/postings/93c79a87-0f4e-41ec-b8af-9f4149cc4804',
      locations: ['KSA'],
      mode: 'office',
      hours: 'Full Time',
      seniority: null,
      published: null,
      validTo: '2026-12-31T19:59:59.000Z',
      salaries: [
        {
          from: 6000,
          to: 7500,
          currency: 'SAR',
          period: 'Month',
          contract: null,
          origin: 'employer',
        },
      ],
    })
  })

  it('gives the description and each section under its heading, leaving out an empty section with its heading', async () => {
    const full = recordedPosting('tabby', '196855')
    const { ads } = await sync(tabby, [full])
    const stored = ads[0]!.content.description as string
    expect(stored).toBe(
      [
        full.description,
        `${full.key_responsibilities_header}\n${full.key_responsibilities}`,
        `${full.skills_knowledge_expertise_header}\n${full.skills_knowledge_expertise}`,
        `${full.benefits_header}\n${full.benefits}`,
      ].join('\n\n'),
    )
    const text = (await readAd(full)).description
    expect(text).toMatch(/^About Tabby\n/)
    expect(text).toContain('What You’ll Do\n')
    expect(text).toContain('What We Offer\n')
    expect(text).toContain('Is This Role Right for You?\n')
    expect(text).not.toMatch(/<[a-z/!]/)
    // An empty benefits section with an empty heading, and benefits absent.
    expect(shown.benefits).toBe('')
    const withoutBenefits = (await readAd(shown)).description
    expect(withoutBenefits).toContain('Key Responsibilities\n')
    expect(withoutBenefits).toContain('What We’re Looking For\n')
    const absent = recordedPosting('tabby', '541833')
    expect(absent.benefits).toBeNull()
    expect(absent.benefits_header).toBe('Job Benefits')
    expect((await readAd(absent)).description).not.toContain('Job Benefits')
  })

  it('gives the work mode for remote, hybrid and on site, and none when Pinpoint gives none', async () => {
    expect((await readAd(recordedPosting('tabby', '599110'))).mode).toBe(
      'remote',
    )
    expect((await readAd(recordedPosting('tabby', '577092'))).mode).toBe(
      'hybrid',
    )
    expect((await readAd(recordedPosting('tabby', '196855'))).mode).toBe(
      'office',
    )
    const unmarked = recordedPosting('kraken', '458351')
    expect(unmarked.workplace_type).toBeNull()
    expect((await readAd(unmarked, entry('kraken'))).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): postings built from a recorded one.
    const absent = builtPosting(shown, { workplace_type: undefined })
    expect((await readAd(absent)).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): postings built from a recorded one.
    const other = builtPosting(shown, { workplace_type: 'flexible' })
    expect((await readAd(other)).mode).toBeNull()
  })

  it('gives a yearly salary shown to candidates', async () => {
    const [remote] = recordedPostings('pod-point')
    expect((await readAd(remote!, entry('pod-point'))).salaries).toEqual([
      {
        from: 55000,
        to: 70000,
        currency: 'GBP',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('gives no salary when it is hidden from candidates or has no amounts', async () => {
    const hidden = recordedPosting('tabby', '196855')
    expect(hidden.compensation_visible).toBe(false)
    expect((await readAd(hidden)).salaries).toEqual([])
    const noAmounts = recordedPosting('tabby', '615879')
    expect(noAmounts.compensation_visible).toBe(true)
    expect(noAmounts.compensation_minimum).toBeNull()
    expect((await readAd(noAmounts)).salaries).toEqual([])
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded
    // one, its amounts kept and the salary marked hidden.
    const hiddenAmounts = builtPosting(shown, { compensation_visible: false })
    expect((await readAd(hiddenAmounts)).salaries).toEqual([])
  })

  it('leaves out a reversed range, and keeps a range with one end and an unknown period', async () => {
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): postings built from a recorded one.
    const reversed = builtPosting(shown, {
      compensation_minimum: 9000,
      compensation_maximum: 7000,
    })
    expect((await readAd(reversed)).salaries).toEqual([])
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): postings built from a recorded one.
    const minimum = builtPosting(shown, {
      compensation_maximum: null,
      compensation_frequency: 'fortnight',
    })
    expect((await readAd(minimum)).salaries).toEqual([
      {
        from: 6000,
        to: null,
        currency: 'SAR',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('gives the expiry date when Pinpoint gives a closing date, and leaves it unknown otherwise', async () => {
    const closing = recordedPosting('tabby', '196855')
    expect(closing.deadline_at).toBe('2026-12-31T23:59:59+04:00')
    expect((await readAd(closing)).validTo).toBe('2026-12-31T19:59:59.000Z')
    const open = recordedPosting('tabby', '577092')
    expect(open.deadline_at).toBeNull()
    const ad = await readAd(open)
    expect(ad).toMatchObject({
      validTo: null,
      published: null,
      seniority: null,
      salaries: [],
      locations: ['Egypt'],
      hours: 'Full Time',
    })
  })

  it('makes a relative link absolute on the board, and gives no location when Pinpoint gives none', async () => {
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded one.
    const relative = builtPosting(shown, {
      url: shown.path,
      location: { name: ' ' },
    })
    const ad = await readAd(relative)
    expect(ad.url).toBe(`https://tabby.pinpointhq.com${String(shown.path)}`)
    expect(ad.locations).toEqual([])
  })

  it('keeps the posting as Pinpoint gave it as the original record', async () => {
    const { ads } = await sync(tabby, [shown])
    expect(ads[0]!.content.sourceRecord).toEqual(shown)
    expect(ads[0]!.content).toMatchObject({
      skills: [],
      qualificationUnknown: [],
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(recordedPosting('tabby', '619381'))
    expect(ad.company).toBe('Tabby')
    expect(ad.source).toBe('Tabby · Pinpoint')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = recordedPosting('tabby', '599110')
    // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded one.
    const usOnly = builtPosting(remote, {
      description: `<p>This is a remote role. Location: US Only.</p>${String(remote.description)}`,
    })
    const ad = await readAd(usOnly)
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Pinpoint completeness', () => {
  const [a, b, c] = recordedPostings('tabby') as [Posting, Posting, Posting]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(tabby, [
      a,
      // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded one.
      builtPosting(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a recorded posting listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a posting without an identifier', async () => {
    const { ads, result } = await sync(tabby, [
      // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded one.
      builtPosting(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as Pinpoint answers it, is complete', async () => {
    expect(recordedBody('zego')).toEqual({ data: [] })
    const { ads, result } = await sync(entry('zego'), recordedResponse('zego'))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing board, answered with 404, fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(pinpointListNotFound))
    expect(pinpointListNotFound).toMatch(/not found/)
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
      // ASSUMPTION(oferty-pracy-amk.14/ASM-1): a posting built from a recorded one.
      builtPosting(a, { id: String(9_000_000 + i), title }),
    )
    const { ads, result } = await sync(tabby, response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [[], {}, { data: {} }, { data: null }, 'data'])
      await expect(sync(tabby, () => Response.json(body))).rejects.toThrow(
        new ConnectorError('Pinpoint response has an unexpected shape'),
      )
    await expect(
      sync(tabby, () => new Response('<html></html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(tabby, () => new Response('', { status: 403 })),
    ).rejects.toThrow('Pinpoint HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createPinpointConnector(tabby, {
      fetch: pinpointService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'pinpoint', company: 'acme', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Pinpoint scope')
  })
})

describe('Pinpoint failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createPinpointConnector(tabby, {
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
    ).rejects.toThrow('Pinpoint HTTP 503')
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
    const connector = createPinpointConnector(tabby, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Pinpoint response too large')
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
    const connector = createPinpointConnector(tabby, {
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
