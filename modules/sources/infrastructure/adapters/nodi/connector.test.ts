import { describe, expect, it, vi } from 'vitest'
import {
  builtOffer,
  nodiService,
  recordedOffer,
  recordedOffers,
  recordedResponse,
  recordedUnknown,
  type Offer,
} from '../../../../../tests/fixtures/nodi/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type NodiCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createNodiConnector, nodiListUrl } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<NodiCompanySource> = {},
): NodiCompanySource => ({
  service: 'nodi',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

const dlocal = companySources.find(
  (e): e is NodiCompanySource => e.service === 'nodi' && e.company === 'dlocal',
)!

async function sync(
  list: NodiCompanySource,
  answer: readonly Offer[] | (() => Response),
) {
  const service = nodiService({ [list.company]: answer })
  const connector = createNodiConnector(list, {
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

async function readAd(offer: Offer) {
  const { ads } = await sync(dlocal, [offer])
  expect(ads).toHaveLength(1)
  return read(ads[0]!, companySourceId(dlocal))
}

const listUrl = (company: string) =>
  `https://api.nodi.global/job-offers/active/company/${company}`

describe('the source catalogue of Nodi company lists', () => {
  it('ND-AC01: holds dLocal as "dLocal · Nodi", enabled and without a filter', () => {
    expect(companySources.filter((e) => e.service === 'nodi')).toEqual([
      {
        service: 'nodi',
        company: 'dlocal',
        companyName: 'dLocal',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get('nodi-dlocal')
    expect(sourceName('nodi-dlocal')).toBe('dLocal · Nodi')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'nodi',
      company: 'dlocal',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows every Nodi list by its id and display name, and no two sources share an id', () => {
    for (const nodi of companySources.filter((e) => e.service === 'nodi')) {
      const id = companySourceId(nodi)
      expect(id).toBe(`nodi-${nodi.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(nodi))
      expect(sourceName(id)).toBe(`${nodi.companyName} · Nodi`)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('nodi-')),
    ).toEqual(['nodi-dlocal'])
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a list extended by one Nodi entry and nothing else knows that list and syncs it', async () => {
    const added = entry('acme', { companyName: 'Acme' })
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): the added company is answered
    // dLocal's recorded offers.
    const service = nodiService({ acme: recordedResponse })
    const connectors = createCompanyListConnectors([...companySources, added], {
      fetch: service.fetch,
      sleep: async () => {},
    })
    const connector = connectors.find((c) => c.name === 'nodi-acme')!
    expect(companySourceName(added)).toBe('Acme · Nodi')
    expect(connector.enabled()).toBe(true)
    const ads: ConnectorAd[] = []
    const result = await connector.fetch(
      connector.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(service.requests).toEqual([listUrl('acme')])
    expect(result.complete).toBe(true)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedOffers().map((o) => o.id),
    )
    expect(ads.every((ad) => ad.content.company === 'Acme')).toBe(true)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('nodi-dlocal')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })

  it('reads the company as one URL-encoded path segment and refuses an empty or dot segment', () => {
    expect(nodiListUrl('dlocal').href).toBe(listUrl('dlocal'))
    expect(nodiListUrl('a/b c').href).toBe(listUrl('a%2Fb%20c'))
    for (const company of ['', ' ', '.', '..'])
      expect(() => nodiListUrl(company)).toThrow(ConnectorError)
  })
})

describe('Nodi read', () => {
  it('CL-AC04: reads the whole list of offers whatever scope the request carries', async () => {
    const connector = createNodiConnector(dlocal)
    const panel = connector.scopeParameters(panelScopeRequest('nodi-dlocal'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(dlocal, recordedResponse)
    expect(requests).toEqual([listUrl('dlocal')])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedOffers().map((o) => o.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 7, stored: 7 },
    })
  })
})

describe('Nodi ad content (ND-AC02)', () => {
  const annual = recordedOffer('ebffbb87')

  it('gives each field of ND-R02 through the read of current ads', async () => {
    const ad = await readAd(annual)
    expect(ad).toMatchObject({
      id: 'ebffbb87-4064-4b0c-b13c-1debefd4c0ad',
      title: 'Treasury Operations Analyst - EMEA',
      company: 'dLocal',
      source: 'dLocal · Nodi',
      url: 'https://app.nodi.global/jobs/public/ebffbb87-4064-4b0c-b13c-1debefd4c0ad',
      locations: ['South Africa'],
      mode: 'hybrid',
      hours: 'Full-time',
      seniority: 'Level 2: Analyst / II',
      published: '2026-12-04T21:53:48.140Z',
      validTo: null,
      salaries: [
        {
          from: 620100,
          to: 775125,
          currency: 'ZAR',
          period: 'Year',
          contract: null,
          origin: 'employer',
        },
      ],
    })
  })

  it('gives the description as Nodi gives it', async () => {
    const { ads } = await sync(dlocal, [annual])
    expect(ads[0]!.content.description).toBe(annual.description)
    const text = (await readAd(annual)).description
    expect(text).toContain('Why Join dLocal?')
    expect(text).not.toMatch(/<[a-z/!]/)
  })

  it('gives an empty location list when Nodi gives no location', async () => {
    const remote = recordedOffer('cbbf1c44')
    expect(remote.location).toBeNull()
    expect((await readAd(remote)).locations).toEqual([])
    expect((await readAd(recordedOffer('04bd4485'))).locations).toEqual([
      'Spain / Estonia',
    ])
  })

  it('gives the work mode for remote and hybrid, and none when Nodi gives none or another value', async () => {
    expect((await readAd(recordedOffer('04bd4485'))).mode).toBe('remote')
    expect((await readAd(annual)).mode).toBe('hybrid')
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): offers built from a recorded one.
    for (const modality of [undefined, null, 'On-site', 'remote']) {
      const ad = await readAd(builtOffer(annual, { modality }))
      expect(ad.mode).toBeNull()
    }
  })

  it('gives the experience level as Nodi gives it, and none when Nodi gives none', async () => {
    expect((await readAd(recordedOffer('04bd4485'))).seniority).toBe(
      recordedOffer('04bd4485').seniority,
    )
    const none = recordedOffer('637569df')
    expect(none.seniority).toBeNull()
    expect((await readAd(none)).seniority).toBeNull()
  })

  it('gives a yearly salary with its currency, and none without amounts', async () => {
    expect((await readAd(recordedOffer('bfad411a'))).salaries).toEqual([
      {
        from: 35000,
        to: 49000,
        currency: 'EUR',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
    for (const id of ['cbbf1c44', '822e3ff4', 'ba1c10f9']) {
      const offer = recordedOffer(id)
      expect(offer.min_salary ?? offer.max_salary ?? null).toBeNull()
      expect((await readAd(offer)).salaries).toEqual([])
    }
  })

  it('gives a monthly salary with its currency', async () => {
    const monthly = recordedOffer('822e3ff4')
    expect(monthly.frequency).toBe('Monthly')
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): a recorded monthly offer with
    // amounts added; no recorded offer gives a monthly amount.
    const ad = await readAd(
      builtOffer(monthly, { min_salary: 90000, max_salary: 120000 }),
    )
    expect(ad.salaries).toEqual([
      {
        from: 90000,
        to: 120000,
        currency: 'UYU',
        period: 'Month',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('keeps one end of a range, gives no period for another frequency, and leaves out a reversed range', async () => {
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): offers built from a recorded one.
    const oneEnd = builtOffer(annual, { max_salary: null, frequency: 'Weekly' })
    expect((await readAd(oneEnd)).salaries).toEqual([
      {
        from: 620100,
        to: null,
        currency: 'ZAR',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): offers built from a recorded one.
    const reversed = builtOffer(annual, { min_salary: 9, max_salary: 1 })
    expect((await readAd(reversed)).salaries).toEqual([])
  })

  it('keeps the expiry date unknown and the offer without its evaluation framework as the original record', async () => {
    expect(annual.evaluation_framework).toBeTruthy()
    const { ads } = await sync(dlocal, [annual])
    const { evaluation_framework: _internal, ...kept } = annual
    expect(ads[0]!.content).toMatchObject({
      validTo: null,
      skills: [],
      qualificationUnknown: [],
    })
    expect(ads[0]!.content.sourceRecord).toEqual(kept)
    expect(ads[0]!.content.sourceRecord).not.toHaveProperty(
      'evaluation_framework',
    )
    expect(ads[0]!.validTo).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(recordedOffer('04bd4485'))
    expect(ad.company).toBe('dLocal')
    expect(ad.source).toBe('dLocal · Nodi')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = recordedOffer('04bd4485')
    // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
    const usOnly = builtOffer(remote, {
      description: `<p>This is a remote role. Location: US Only.</p>${String(remote.description)}`,
    })
    const ad = await readAd(usOnly)
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Nodi completeness', () => {
  const [a, b, c] = recordedOffers() as [Offer, Offer, Offer]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(dlocal, [
      a,
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
      builtOffer(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): a recorded offer listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects an offer without an identifier', async () => {
    const { ads, result } = await sync(dlocal, [
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
      builtOffer(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09, ND-R03: an unknown company, answered as an empty list, is a complete sync with no ads', async () => {
    const { ads, result, requests } = await sync(
      entry('no-such-company-xyz-123'),
      recordedUnknown,
    )
    expect(requests).toEqual([listUrl('no-such-company-xyz-123')])
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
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
      // ASSUMPTION(oferty-pracy-amk.18/ASM-1): an offer built from a recorded one.
      builtOffer(a, { id: `built-${i}`, title }),
    )
    const { ads, result } = await sync(dlocal, response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [{}, { data: [] }, null, 'offers'])
      await expect(sync(dlocal, () => Response.json(body))).rejects.toThrow(
        new ConnectorError('Nodi response has an unexpected shape'),
      )
    await expect(
      sync(dlocal, () => new Response('<html></html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    for (const status of [204, 404, 403])
      await expect(
        sync(dlocal, () => new Response(null, { status })),
      ).rejects.toThrow(`Nodi HTTP ${status}`)
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createNodiConnector(dlocal, {
      fetch: nodiService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'nodi', company: 'acme', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Nodi scope')
  })
})

describe('Nodi failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createNodiConnector(dlocal, {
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
    ).rejects.toThrow('Nodi HTTP 503')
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
    const connector = createNodiConnector(dlocal, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Nodi response too large')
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
    const connector = createNodiConnector(dlocal, {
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
