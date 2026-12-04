import { describe, expect, it, vi } from 'vitest'
import {
  bambooHrService,
  builtListing,
  builtRead,
  recordedList,
  recordedListBody,
  recordedMissingList,
  type CompanyAnswer,
  type Listing,
} from '../../../../../tests/fixtures/bamboohr/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type BambooHrCompanySource,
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
import { bambooHrListNotFound, createBambooHrConnector } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<BambooHrCompanySource> = {},
): BambooHrCompanySource => ({
  service: 'bamboohr',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

async function sync(list: BambooHrCompanySource, answer: CompanyAnswer) {
  const service = bambooHrService({ [list.company]: answer })
  const connector = createBambooHrConnector(list, {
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
    first_seen_at: '2026-12-03T10:00:00Z',
    last_seen_at: '2026-12-03T10:00:00Z',
    availability: 'available',
  })

const listUrl = (company: string) =>
  `https://${company}.bamboohr.com/careers/list`
const adUrl = (company: string, id: string) =>
  `https://${company}.bamboohr.com/careers/${id}/detail`

/** The company lists of BH-R01: company identifier and company name. */
const bambooHrLists: readonly (readonly [string, string])[] = [
  ['chainstack', 'Chainstack'],
  ['mercuryo', 'Mercuryo'],
  ['toyou', 'ToYou'],
  ['prezi', 'Prezi'],
  ['wildix', 'Wildix'],
  ['appewa', 'Appewa'],
  ['verto', 'Verto'],
]

describe('the source catalogue of BambooHR company lists', () => {
  it("BH-AC01: holds the seven lists of BH-R01, each enabled and read on its company's address", async () => {
    for (const [company, name] of bambooHrLists) {
      const id = `bamboohr-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · BambooHR`)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toMatchObject({
        service: 'bamboohr',
        company,
      })
      const list = companySources.find(
        (e): e is BambooHrCompanySource =>
          e.service === 'bamboohr' && e.company === company,
      )!
      const { requests } = await sync(list, recordedList('appewa'))
      expect(requests).toEqual([listUrl(company)])
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('bamboohr-')),
    ).toEqual(bambooHrLists.map(([company]) => `bamboohr-${company}`))
    expect(
      bambooHrLists.map(([company]) => sourceName(`bamboohr-${company}`)),
    ).toEqual([
      'Chainstack · BambooHR',
      'Mercuryo · BambooHR',
      'ToYou · BambooHR',
      'Prezi · BambooHR',
      'Wildix · BambooHR',
      'Appewa · BambooHR',
      'Verto · BambooHR',
    ])
  })

  it('CL-AC01: knows every BambooHR list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'bamboohr')
    expect(lists).toHaveLength(7)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`bamboohr-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · BambooHR`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of bambooHrLists) {
      const connector = sourceConnectors.get(`bamboohr-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('BambooHR read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', async () => {
    const list = entry('prezi')
    const connector = createBambooHrConnector(list)
    const panel = connector.scopeParameters(panelScopeRequest('bamboohr-prezi'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('BH-AC03: reads the list once and then each of its three ads once, and stores them with their descriptions, complete', async () => {
    const prezi = recordedList('prezi')
    expect(prezi.listings).toHaveLength(3)
    const { ads, result, requests } = await sync(entry('prezi'), prezi)
    expect(requests).toEqual([
      listUrl('prezi'),
      ...prezi.listings.map((l) => adUrl('prezi', l.id)),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      prezi.listings.map((l) => l.id),
    )
    for (const ad of ads)
      expect(ad.content.description).toBe(
        prezi.reads[ad.externalId]!.result.jobOpening.description,
      )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3, failed: 0 },
    })
  })

  it('does not read an entry that is not a job ad', async () => {
    const chainstack = recordedList('chainstack')
    const { ads, requests, result } = await sync(
      entry('chainstack'),
      chainstack,
    )
    expect(requests).toEqual([
      listUrl('chainstack'),
      adUrl('chainstack', '133'),
      adUrl('chainstack', '143'),
      adUrl('chainstack', '148'),
    ])
    expect(ads.map((ad) => ad.content.title)).toEqual([
      'Account Manager',
      'Senior Software Engineer (Golang)',
      'Product Engineer (Data Indexing)',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, skipped: 1, stored: 3 },
    })
  })

  it('accepts the recorded list body as BambooHR gives it', async () => {
    const body = recordedListBody('prezi')
    expect(body.meta.totalCount).toBe(3)
    const { reads } = recordedList('prezi')
    const service = bambooHrService({ prezi: recordedList('prezi') })
    const connector = createBambooHrConnector(entry('prezi'), {
      fetch: async (input, init) =>
        String(input) === listUrl('prezi')
          ? Response.json(body)
          : service.fetch(input, init),
    })
    const ads: ConnectorAd[] = []
    await connector.fetch(
      connector.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(ads.map((ad) => ad.externalId)).toEqual(Object.keys(reads))
  })
})

describe('BambooHR ad content', () => {
  const prezi = recordedList('prezi')
  const toyou = recordedList('toyou')

  async function readAd(
    company: string,
    listing: Listing,
    reads = { ...prezi.reads, ...toyou.reads },
    list = entry(company),
  ) {
    const { ads } = await sync(list, { listings: [listing], reads })
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('BH-AC02: gives each field of BH-R02 of a remote ad through the read of current ads', async () => {
    const listing = prezi.listings.find((l) => l.id === '123')!
    const ad = await readAd(
      'prezi',
      listing,
      prezi.reads,
      entry('prezi', { companyName: 'Prezi' }),
    )
    expect(ad).toMatchObject({
      id: '123',
      title: 'Client Relations Specialist (1-year contract)',
      company: 'Prezi',
      source: 'Prezi · BambooHR',
      url: 'https://prezi.bamboohr.com/careers/123',
      locations: ['Latvia'],
      mode: 'remote',
      hours: 'Regular - Full-Time',
      seniority: 'Entry-level',
      published: '2026-03-25T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    // The description comes from the ad's own read, as readable text.
    expect(ad.description).toMatch(
      /^Location: remote in Latvia\.\s+The Infogram Client Relations Specialist/,
    )
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('BH-AC02: gives an office ad located by its city and region, with no minimum experience as unknown', async () => {
    const listing = toyou.listings.find((l) => l.id === '240')!
    expect(listing.locationType).toBe('0')
    const ad = await readAd('toyou', listing)
    expect(ad).toMatchObject({
      title: 'Merchant Onboarding Specialist',
      url: 'https://toyou.bamboohr.com/careers/240',
      locations: ['Amman, Jordan'],
      mode: 'office',
      hours: 'Full-Time',
      seniority: null,
      published: '2023-06-14T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    expect(ad.description).toMatch(/^ToYou\s+is a leading online Saudi food/)
  })

  it('BH-AC02: joins the city, the province and the country of a location, and the city, the state and the country', async () => {
    const remote = toyou.listings.find((l) => l.id === '408')!
    expect((await readAd('toyou', remote)).locations).toEqual([
      'Limassol, 3021, Cyprus',
    ])
    const wildix = recordedList('wildix')
    expect(
      (await readAd('wildix', wildix.listings[0]!, wildix.reads)).locations,
    ).toEqual(['Chicago, Illinois, United States'])
    const verto = recordedList('verto')
    const office = await readAd('verto', verto.listings[0]!, verto.reads)
    expect(office).toMatchObject({
      locations: ['Firenze, FI'],
      mode: 'office',
      hours: 'Temporary Employee',
      seniority: 'Entry-level',
    })
  })

  it('BH-AC02: gives the link to the ad on BambooHR, and a recorded ad without a minimum experience has it unknown', async () => {
    const mercuryo = recordedList('mercuryo')
    const ad = await readAd('mercuryo', mercuryo.listings[0]!, mercuryo.reads)
    // BambooHR writes the address with the company's capital; the read of
    // ads gives the link in its normal form.
    expect(mercuryo.reads['465']!.result.jobOpening.jobOpeningShareUrl).toBe(
      'https://Mercuryo.bamboohr.com/careers/465',
    )
    expect(ad).toMatchObject({
      url: 'https://mercuryo.bamboohr.com/careers/465',
      locations: ['United States'],
      seniority: null,
      hours: 'Full-Time LC',
      published: '2026-12-03T00:00:00.000Z',
    })
  })

  it('BH-AC02: leaves no location when BambooHR gives none', async () => {
    const chainstack = recordedList('chainstack')
    const listing = chainstack.listings.find((l) => l.id === '143')!
    const ad = await readAd('chainstack', listing, chainstack.reads)
    expect(ad).toMatchObject({ locations: [], mode: 'remote' })
  })

  it('BH-AC02: leaves the work mode unknown when BambooHR marks neither remote nor office', async () => {
    const listing = prezi.listings.find((l) => l.id === '123')!
    // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
    const ad = await readAd(
      'prezi',
      builtListing(listing, { locationType: undefined }),
    )
    expect(ad.mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
    const other = await readAd(
      'prezi',
      builtListing(listing, { locationType: '2' }),
    )
    expect(other.mode).toBeNull()
  })

  it('BH-AC02: leaves the publication date unknown when the read gives none', async () => {
    const listing = prezi.listings.find((l) => l.id === '123')!
    // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a read built from a recorded one.
    const reads = {
      '123': builtRead(prezi.reads['123']!, { datePosted: null }),
    }
    expect((await readAd('prezi', listing, reads)).published).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is BambooHrCompanySource =>
        e.service === 'bamboohr' && e.company === 'toyou',
    )!
    const ad = await readAd(
      'toyou',
      toyou.listings.find((l) => l.id === '408')!,
      toyou.reads,
      list,
    )
    expect(ad.company).toBe('ToYou')
    expect(ad.source).toBe('ToYou · BambooHR')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const wildix = recordedList('wildix')
    const listing = wildix.listings[0]!
    expect(listing.locationType).toBe('1')
    const recorded = wildix.reads[listing.id]!
    // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a read built from a recorded one;
    // no recorded BambooHR ad states the limit in words.
    const reads = {
      [listing.id]: builtRead(recorded, {
        description: `<p>This is a remote role. Location: US Only.</p>${recorded.result.jobOpening.description as string}`,
      }),
    }
    const ad = await readAd('wildix', listing, reads)
    expect(ad.description).toContain('Location: US Only')
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('BambooHR completeness', () => {
  const prezi = recordedList('prezi')
  const [a, b, c] = prezi.listings as [Listing, Listing, Listing]

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const chainstack = recordedList('chainstack')
    const gone = chainstack.listings.find((l) => l.id === '148')!
    const { ads, result, requests } = await sync(entry('prezi'), {
      listings: [
        a,
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
        builtListing(b, { jobOpeningName: '  ' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a repeat of a recorded entry.
        a,
        // An ad of the list whose read answers "not found", as BambooHR
        // answers an ad that is gone.
        gone,
      ],
      reads: prezi.reads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(requests).toEqual([
      listUrl('prezi'),
      adUrl('prezi', a.id),
      adUrl('prezi', c.id),
      adUrl('prezi', gone.id),
    ])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: {
        received: 4,
        rejected: 1,
        duplicated: 1,
        failed: 1,
        stored: 2,
      },
    })
  })

  it('CL-AC08: counts a repeat of an ad whose read failed as repeated and does not store it', async () => {
    const { ads, result, requests } = await sync(entry('prezi'), {
      listings: [
        a,
        b,
        // ASSUMPTION(oferty-pracy-amk.4/ASM-1): a repeat of a recorded entry.
        a,
      ],
      // The read of a answers "not found", as BambooHR answers an ad gone.
      reads: { [b.id]: prezi.reads[b.id]! },
    })
    expect(requests).toEqual([
      listUrl('prezi'),
      adUrl('prezi', a.id),
      adUrl('prezi', b.id),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([b.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 2, duplicated: 1, failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: rejects an entry without an identifier without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
    const { ads, result, requests } = await sync(entry('prezi'), {
      listings: [builtListing(a, { id: undefined }), c],
      reads: prezi.reads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(requests).toEqual([listUrl('prezi'), adUrl('prezi', c.id)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts a read answered with a server error after its retries, or without the ad, as failed', async () => {
    let served = 0
    const { ads, result } = await sync(entry('prezi'), {
      listings: [a, b, c],
      reads: {
        [a.id]: prezi.reads[a.id]!,
        [b.id]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [c.id]: () => Response.json({ meta: [], result: {} }),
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

  it('CL-AC09: an empty list, as Appewa answers it, is complete', async () => {
    expect(recordedListBody('appewa')).toEqual({
      meta: { totalCount: 0 },
      result: [],
    })
    const { ads, result, requests } = await sync(entry('appewa'), () =>
      Response.json(recordedListBody('appewa')),
    )
    expect(ads).toEqual([])
    expect(requests).toEqual([listUrl('appewa')])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing list, answered by a redirect to the main site, fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-company'), recordedMissingList),
    ).rejects.toThrow(new ConnectorError(bambooHrListNotFound))
    expect(bambooHrListNotFound).toMatch(/not found/)
  })

  it('a redirect to the same address is an unexpected status, not a missing list', async () => {
    await expect(
      sync(
        entry('prezi'),
        () =>
          new Response(null, {
            status: 301,
            headers: { location: '/careers' },
          }),
      ),
    ).rejects.toThrow(new ConnectorError('BambooHR HTTP 301'))
  })

  it('a redirect without a readable target is an unexpected status, not a missing list', async () => {
    for (const headers of [{}, { location: 'http://[' }] as Record<
      string,
      string
    >[])
      await expect(
        sync(
          entry('prezi'),
          () => new Response(null, { status: 302, headers }),
        ),
      ).rejects.toThrow(new ConnectorError('BambooHR HTTP 302'))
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
    const listings = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.4/ASM-1): an entry built from a recorded one.
      builtListing(a, { id: String(9000 + i), jobOpeningName: title }),
    )
    const reads = Object.fromEntries(
      listings.map((l) => [l.id, prezi.reads[a.id]!]),
    )
    const { ads, result, requests } = await sync(entry('prezi'), {
      listings,
      reads,
    })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('CL-R13: skips the recorded open application and stores the other ads, complete', async () => {
    const { ads, result } = await sync(entry('toyou'), recordedList('toyou'))
    expect(ads.map((ad) => ad.content.title)).toEqual([
      'Merchant Onboarding Specialist',
      'Engineering Manager (Operations)',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 1, stored: 2 },
    })
  })

  it('ends with a connector error on an unexpected shape or status of the list', async () => {
    for (const body of [
      [],
      { meta: { totalCount: 0 } },
      { meta: { totalCount: 0 }, result: {} },
      { result: [] },
      { meta: {}, result: [] },
      { meta: { totalCount: '0' }, result: [] },
    ])
      await expect(
        sync(entry('prezi'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('BambooHR response has an unexpected shape'),
      )
    await expect(
      sync(entry('prezi'), () => new Response('<html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('prezi'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('BambooHR HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createBambooHrConnector(entry('prezi'), {
      fetch: bambooHrService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'bamboohr', company: 'wildix', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid BambooHR scope')
  })
})

describe('BambooHR failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createBambooHrConnector(entry('prezi'), {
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
    ).rejects.toThrow('BambooHR HTTP 503')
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
    const connector = createBambooHrConnector(entry('prezi'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('BambooHR response too large')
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
    const connector = createBambooHrConnector(entry('prezi'), {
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

  /** A sync of Prezi's a and b where the read of a is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const prezi = recordedList('prezi')
    const [a, b] = prezi.listings as [Listing, Listing]
    const service = bambooHrService({
      prezi: { listings: [a, b], reads: prezi.reads },
    })
    const requests: string[] = []
    const connector = createBambooHrConnector(entry('prezi'), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl('prezi', a.id)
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
    return { fetched, onBatch, requests, a }
  }

  it('ends the fetch when a read of an ad gets no answer on any attempt', async () => {
    const { fetched, onBatch, requests, a } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError('BambooHR network error or timeout after retry'),
    )
    // The list, then three attempts of the first read; no further ad is read.
    expect(requests).toEqual([
      listUrl('prezi'),
      ...Array(3).fill(adUrl('prezi', a.id)),
    ])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when a read of an ad is larger than 20 MB', async () => {
    const { fetched, requests } = await syncWithRead(async () => {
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
    })
    await expect(fetched).rejects.toThrow('BambooHR response too large')
    expect(requests).toHaveLength(2)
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
