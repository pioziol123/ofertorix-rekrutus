import { describe, expect, it, vi } from 'vitest'
import {
  builtOffer,
  recordedBody,
  recordedList,
  recordedNotFound,
  recordedOffer,
  recruiteeService,
  type Offer,
} from '../../../../../tests/fixtures/recruitee/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type RecruiteeCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createRecruiteeConnector, recruiteeListNotFound } from './connector.ts'

/** The entry of RC-R01 read on the host, if any. */
const catalogued = (host: string) =>
  companySources.find(
    (e): e is RecruiteeCompanySource =>
      e.service === 'recruitee' && e.host === host,
  )

const entry = (
  host: string,
  changes: Partial<RecruiteeCompanySource> = {},
): RecruiteeCompanySource => ({
  service: 'recruitee',
  company: catalogued(host)?.company ?? host.split('.')[0]!,
  companyName: catalogued(host)?.companyName ?? host,
  host,
  enabled: true,
  ...changes,
})

/** The recorded lists' careers hosts. */
const hosts = {
  hostaway: 'careers.hostaway.com',
  novakidteachers: 'novakidteachers.recruitee.com',
  redsky: 'redsky.recruitee.com',
  wallarm: 'wallarm.recruitee.com',
  channable: 'jobs.channable.com',
  bunq: 'careers.bunq.com',
  personio: 'personio.recruitee.com',
} as const

async function sync(
  list: RecruiteeCompanySource,
  answer: Offer[] | (() => Response),
) {
  const service = recruiteeService({ [list.host]: answer })
  const connector = createRecruiteeConnector(list, {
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

/** The company lists of RC-R01: identifier, company name and host. */
const recruiteeLists: readonly (readonly [string, string, string])[] = [
  ['hostaway', 'Hostaway', 'careers.hostaway.com'],
  ['novakidteachers', 'Novakid', 'novakidteachers.recruitee.com'],
  ['redsky', 'Red Sky', 'redsky.recruitee.com'],
  ['wallarm', 'Wallarm', 'wallarm.recruitee.com'],
]

describe('the source catalogue of Recruitee company lists', () => {
  it('RC-AC01: holds the four lists of RC-R01, each enabled and read on its host, as "<company> · Recruitee"', async () => {
    for (const [company, name, host] of recruiteeLists) {
      const id = `recruitee-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · Recruitee`)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toMatchObject({
        service: 'recruitee',
        company,
        host,
      })
      const list = companySources.find(
        (e) => companySourceId(e) === id,
      ) as RecruiteeCompanySource
      const { requests } = await sync(list, recordedList('wallarm'))
      expect(requests).toEqual([`https://${host}/api/offers/`])
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('recruitee-')),
    ).toEqual(recruiteeLists.map(([company]) => `recruitee-${company}`))
    expect(sourceName('recruitee-hostaway')).toBe('Hostaway · Recruitee')
    expect(sourceName('recruitee-novakidteachers')).toBe('Novakid · Recruitee')
    expect(sourceName('recruitee-redsky')).toBe('Red Sky · Recruitee')
    expect(sourceName('recruitee-wallarm')).toBe('Wallarm · Recruitee')
  })

  it('CL-AC01: knows every Recruitee list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'recruitee')
    expect(lists).toHaveLength(4)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`recruitee-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Recruitee`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of recruiteeLists) {
      const connector = sourceConnectors.get(`recruitee-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Recruitee read', () => {
  it('CL-AC04: reads the whole list on its host whatever scope the request carries', async () => {
    const list = entry(hosts.hostaway)
    const connector = createRecruiteeConnector(list)
    const panel = connector.scopeParameters(
      panelScopeRequest('recruitee-hostaway'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests } = await sync(list, recordedList('hostaway'))
    expect(requests).toEqual(['https://careers.hostaway.com/api/offers/'])
  })

  it('stores every ad of a recorded list and reports it complete', async () => {
    const offers = recordedList('hostaway')
    const { ads, result } = await sync(entry(hosts.hostaway), () =>
      Response.json(recordedBody('hostaway')),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual(
      offers.map((o) => String(o.id)),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3 },
    })
  })

  it('refuses a host that is not a host name', () => {
    const connector = createRecruiteeConnector(entry('evil.com/x'))
    return expect(
      connector.fetch(
        connector.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorError)
  })
})

describe('Recruitee ad content', () => {
  const backend = recordedOffer('hostaway', 2730663)
  const usOffer = recordedOffer('hostaway', 2803963)
  const hybrid = recordedOffer('redsky', 2839396)
  const office = recordedOffer('personio', 1968676)
  const yearly = recordedOffer('channable', 2830731)
  const monthly = recordedOffer('channable', 2789218)
  const noAmount = recordedOffer('bunq', 2837107)

  async function readAd(offer: Offer, list = entry(hosts.hostaway)) {
    const { ads } = await sync(list, [offer])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('RC-AC02: gives each field of RC-R02 through the read of current ads', async () => {
    const list = companySources.find(
      (e): e is RecruiteeCompanySource =>
        e.service === 'recruitee' && e.company === 'hostaway',
    )!
    const ad = await readAd(backend, list)
    expect(ad).toMatchObject({
      id: '2730663',
      title: 'Senior Backend Engineer, AI Platform - 100% Remote - Europe',
      company: 'Hostaway',
      source: 'Hostaway · Recruitee',
      url: 'https://careers.hostaway.com/o/senior-backend-engineer-ai-platform-100-remote-europe',
      mode: 'remote',
      hours: 'fulltime_permanent',
      seniority: 'experienced',
      published: '2026-09-03T14:51:41.000Z',
      validTo: null,
      salaries: [],
    })
    // Every location Recruitee gives, by the name of each, not the
    // summary "Remote job". ASSUMPTION(oferty-pracy-amk.7/ASM-2)
    expect(backend.location).toBe('Remote job')
    expect(ad.locations).toHaveLength(21)
    expect(ad.locations.slice(0, 3)).toEqual(['Austria', 'Croatia', 'Czechia'])
    expect(ad.locations).toContain('Poland')
    expect(ad.locations).toContain('Italy')
  })

  it('RC-AC02: gives a description made of the main text and the requirements under their heading', async () => {
    const ad = await readAd(backend)
    expect(ad.description).toMatch(/^NOTE: This is a FULLY remote role/)
    expect(ad.description).toContain('Trusted by 20,000+ property managers')
    expect(ad.description).toMatch(
      /\n\nRequirements\n+5\+ years of hands-on backend engineering/,
    )
    expect(ad.description).not.toMatch(/<[a-z/]/)
    const { ads } = await sync(entry(hosts.hostaway), [backend])
    const stored = ads[0]!.content.description as string
    expect(stored.startsWith(String(backend.description).trim())).toBe(true)
    expect(stored).toContain(
      `\n\nRequirements\n${String(backend.requirements).trim()}`,
    )
  })

  it('RC-AC02: leaves out requirements that hold no text', async () => {
    const blank = recordedOffer('redsky', 2707861)
    expect(blank.requirements).toBe('<p> </p>')
    expect(hybrid.requirements).toBeNull()
    const ad = await readAd(blank, entry(hosts.redsky))
    expect(ad.description.length).toBeGreaterThan(100)
    expect(ad.description).not.toContain('Requirements')
  })

  it('RC-AC02: gives the work mode for each of remote, hybrid, office and none marked', async () => {
    expect([backend.remote, backend.hybrid, backend.on_site]).toEqual([
      true,
      false,
      false,
    ])
    expect((await readAd(backend)).mode).toBe('remote')
    expect([hybrid.remote, hybrid.hybrid, hybrid.on_site]).toEqual([
      false,
      true,
      false,
    ])
    expect((await readAd(hybrid, entry(hosts.redsky))).mode).toBe('hybrid')
    expect([office.remote, office.hybrid, office.on_site]).toEqual([
      false,
      false,
      true,
    ])
    expect((await readAd(office, entry(hosts.personio))).mode).toBe('office')
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
    const none = builtOffer(office, { on_site: false })
    expect((await readAd(none, entry(hosts.personio))).mode).toBeNull()
  })

  it('RC-AC02: gives the location of a list in one place and the working time as the employment type', async () => {
    const ad = await readAd(hybrid, entry(hosts.redsky))
    // ASSUMPTION(oferty-pracy-amk.7/ASM-2): the entry's name, not the summary
    // location "Warszawa, Mazowieckie, Poland".
    expect(ad.locations).toEqual(['Warszawa'])
    expect(ad.hours).toBe('fulltime_permanent')
    expect(ad.seniority).toBe('senior_executive')
    const contract = await readAd(
      recordedOffer('novakidteachers', 2731192),
      entry(hosts.novakidteachers),
    )
    expect(contract.hours).toBe('contract')
  })

  it('RC-AC02: gives a salary range given as text with its currency, its period and the employer as origin', async () => {
    expect(yearly.salary).toEqual({
      max: '120000',
      min: '100000',
      period: 'year',
      currency: 'EUR',
    })
    expect((await readAd(yearly, entry(hosts.channable))).salaries).toEqual([
      {
        from: 100000,
        to: 120000,
        currency: 'EUR',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
    expect((await readAd(monthly, entry(hosts.channable))).salaries).toEqual([
      {
        from: 3600,
        to: 5700,
        currency: 'EUR',
        period: 'Month',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('RC-AC02: gives no salary when Recruitee gives no amount', async () => {
    expect(noAmount.salary).toEqual({
      max: null,
      min: null,
      period: 'month',
      currency: 'EUR',
    })
    expect((await readAd(noAmount, entry(hosts.bunq))).salaries).toEqual([])
    expect((await readAd(backend)).salaries).toEqual([])
  })

  it('RC-AC02: leaves out a reversed range and reads another period as unknown', async () => {
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): offers built from a recorded one.
    const reversed = builtOffer(yearly, {
      salary: { min: '9', max: '1', period: 'year', currency: 'EUR' },
    })
    expect((await readAd(reversed, entry(hosts.channable))).salaries).toEqual(
      [],
    )
    const weekly = builtOffer(yearly, {
      salary: { min: null, max: '900', period: 'week', currency: 'EUR' },
    })
    expect((await readAd(weekly, entry(hosts.channable))).salaries).toEqual([
      {
        from: null,
        to: 900,
        currency: 'EUR',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('RC-AC02: gives the expiry date when Recruitee gives a closing date, unknown otherwise', async () => {
    expect(backend.close_at).toBeNull()
    expect((await readAd(backend)).validTo).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
    const closing = builtOffer(backend, { close_at: '2027-01-15 23:00:00 UTC' })
    const { ads } = await sync(entry(hosts.hostaway), [closing])
    expect(ads[0]!.validTo).toEqual(new Date('2027-01-15T23:00:00Z'))
    expect(read(ads[0]!, 'recruitee-hostaway').validTo).toBe(
      '2027-01-15T23:00:00.000Z',
    )
  })

  it("RC-AC02: carries the company name of the entry, not the offer's", async () => {
    const offer = recordedOffer('novakidteachers', 2731192)
    expect(offer.company_name).toBe('Novakid Teachers')
    const list = companySources.find(
      (e): e is RecruiteeCompanySource =>
        e.service === 'recruitee' && e.company === 'novakidteachers',
    )!
    const ad = await readAd(offer, list)
    expect(ad.company).toBe('Novakid')
    expect(ad.source).toBe('Novakid · Recruitee')
  })

  it('leaves the location, the publication date and the work mode unknown when Recruitee gives none', async () => {
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
    const bare = builtOffer(office, {
      locations: [],
      location: ' ',
      published_at: null,
      on_site: undefined,
    })
    const ad = await readAd(bare, entry(hosts.personio))
    expect(ad.locations).toEqual([])
    expect(ad.published).toBeNull()
    expect(ad.mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.7/ASM-2): without a named entry the
    // summary location stands for the offer's location.
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
    const summary = builtOffer(office, { locations: [{ name: ' ' }] })
    expect((await readAd(summary, entry(hosts.personio))).locations).toEqual([
      'Berlin, Berlin, Deutschland',
    ])
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is RecruiteeCompanySource =>
        e.service === 'recruitee' && e.company === 'redsky',
    )!
    const ad = await readAd(hybrid, list)
    expect(ad.company).toBe('Red Sky')
    expect(ad.source).toBe('Red Sky · Recruitee')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
    expect((await readAd(backend)).remoteEligibility?.status).toBe('allowed')
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): the recorded remote offer for the
    // United States, whose text does not state the limit, built with one.
    const limited = builtOffer(usOffer, {
      description: `<p>You must be based in the United States.</p>${String(usOffer.description)}`,
    })
    const ad = await readAd(limited)
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Recruitee completeness', () => {
  const [a, b, c] = recordedList('hostaway') as [Offer, Offer, Offer]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(entry(hosts.hostaway), [
      a,
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
      builtOffer(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): a recorded offer listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(a.id), String(c.id)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects an offer without an identifier', async () => {
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
    const { ads, result } = await sync(entry(hosts.hostaway), [
      builtOffer(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(c.id)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as Wallarm answers it, is complete', async () => {
    expect(recordedBody('wallarm')).toEqual({ offers: [] })
    const { ads, result } = await sync(entry(hosts.wallarm), () =>
      Response.json(recordedBody('wallarm')),
    )
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing list fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('nosuchcompany.recruitee.com'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(recruiteeListNotFound))
    expect(recruiteeListNotFound).toMatch(/not found/)
  })

  it('RC-AC03: skips offers tagged "talentpool" and "Talent-Pool" with job-like titles, stores the real ad, complete', async () => {
    const offers = recordedList('redsky')
    const real = offers.find((o) => o.id === 2839396)!
    const tagged = offers.filter((o) => (o.tags as string[]).length)
    expect(tagged.map((o) => o.tags)).toContainEqual(['RRS', 'talentpool'])
    const [first, second] = tagged as [Offer, Offer]
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): Red Sky tags its talent pools
    // "talentpool" only; the second tag as "Talent-Pool" is built.
    const hyphenated = builtOffer(second, { tags: ['RRS', 'Talent-Pool'] })
    const { ads, result } = await sync(entry(hosts.redsky), [
      real,
      first,
      hyphenated,
    ])
    expect(ads.map((ad) => ad.content.title)).toEqual([real.title])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 2, stored: 1 },
    })
  })

  it('RC-R03: skips a tag "Talent Pool" in any case with spaces, and keeps other tags', async () => {
    // ASSUMPTION(oferty-pracy-amk.7/ASM-1): offers built from a recorded one.
    const { ads, result } = await sync(entry(hosts.hostaway), [
      builtOffer(a, { tags: [' TALENT POOL '] }),
      builtOffer(b, { tags: ['talent', 'pool', 'talentpools'] }),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(b.id)])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 1, stored: 1 },
    })
  })

  it('RC-R03: skips an offer tagged "talentpool" without a title, and the list stays complete', async () => {
    const { ads, result } = await sync(entry(hosts.hostaway), [
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): offers built from a recorded one.
      builtOffer(a, { title: undefined, tags: ['talentpool'] }),
      builtOffer(c, { title: '  ', tags: ['Talent-Pool'] }),
      b,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(b.id)])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 2, rejected: 0, stored: 1 },
    })
  })

  it("CL-R13: Red Sky's whole list stores its eight ads, skipping six talent pools and its open call, complete", async () => {
    const offers = recordedList('redsky')
    expect(offers).toHaveLength(15)
    const { ads, result } = await sync(entry(hosts.redsky), offers)
    expect(ads.map((ad) => ad.content.title)).not.toContain(
      'Open Call For Founders',
    )
    expect(ads).toHaveLength(8)
    expect(
      ads.every(
        (ad) => !((ad.content.sourceRecord as Offer).tags as string[]).length,
      ),
    ).toBe(true)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 15, skipped: 7, stored: 8 },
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
    const response = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.7/ASM-1): an offer built from a recorded one.
      builtOffer(a, { id: 9_000_000 + i, title }),
    )
    const { ads, result } = await sync(entry(hosts.hostaway), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it("CL-R13: skips Channable's recorded open application and stores its jobs, complete", async () => {
    const offers = recordedList('channable')
    const { ads, result } = await sync(entry(hosts.channable), offers)
    expect(ads.map((ad) => ad.content.title)).toEqual(
      offers.map((o) => o.title).filter((t) => t !== 'Open application'),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 1, stored: 2 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [[], {}, { offers: {} }, { offers: null }])
      await expect(
        sync(entry(hosts.hostaway), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Recruitee response has an unexpected shape'),
      )
    await expect(
      sync(entry(hosts.hostaway), () => new Response('nope', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry(hosts.hostaway), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Recruitee HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createRecruiteeConnector(entry(hosts.hostaway), {
      fetch: recruiteeService({}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'recruitee',
          company: 'careers',
          host: 'evil.recruitee.com',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Recruitee scope')
  })
})

describe('Recruitee failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createRecruiteeConnector(entry(hosts.hostaway), {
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
    ).rejects.toThrow('Recruitee HTTP 503')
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
    const connector = createRecruiteeConnector(entry(hosts.hostaway), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Recruitee response too large')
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
    const connector = createRecruiteeConnector(entry(hosts.hostaway), {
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
