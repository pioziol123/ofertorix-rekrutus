import { describe, expect, it, vi } from 'vitest'
import {
  breezyHrService,
  builtAdPage,
  builtEntry,
  onCompanyAddress,
  recordedAdGone,
  recordedCompany,
  recordedEmptyList,
  recordedMissingList,
  type CompanyAnswer,
  type Entry,
} from '../../../../../tests/fixtures/breezyhr/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type BreezyHrCompanySource,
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
import { breezyHrListNotFound, createBreezyHrConnector } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<BreezyHrCompanySource> = {},
): BreezyHrCompanySource => ({
  service: 'breezyhr',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

async function sync(list: BreezyHrCompanySource, answer: CompanyAnswer) {
  const service = breezyHrService({ [list.company]: answer })
  const connector = createBreezyHrConnector(list, {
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

const listUrl = (company: string) => `https://${company}.breezy.hr/json`

const alliance = recordedCompany('alliance')
const sd = recordedCompany('sd-solutions')
const byId = (answers: { list: Entry[] }, id: string) =>
  answers.list.find((e) => e.id === id)!
const byName = (answers: { list: Entry[] }, name: string) =>
  answers.list.find((e) => e.name === name)!

/** A list of recorded SD Solutions entries with their recorded ad pages. */
const answer = (...entries: unknown[]): CompanyAnswer => ({
  list: entries,
  ads: sd.ads,
})

/** The company lists of BZ-R01: company identifier and company name. */
const breezyHrLists: readonly (readonly [string, string])[] = [
  ['social-discovery-ventures', 'Social Discovery Group'],
  ['alliance', 'Alliance'],
]

describe('the source catalogue of Breezy HR company lists', () => {
  it('BZ-AC01: holds the two lists of BZ-R01 as "Social Discovery Group · Breezy HR" and "Alliance · Breezy HR", each enabled and read on its company\'s address', async () => {
    for (const [company, name] of breezyHrLists) {
      const id = `breezyhr-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · Breezy HR`)
      expect(connector.enabled(), id).toBe(true)
      // Without a filter: the scope names the company and nothing else.
      expect(connector.scopeParameters()).toEqual({
        service: 'breezyhr',
        company,
        adapterVersion: 1,
      })
      const list = companySources.find(
        (e): e is BreezyHrCompanySource =>
          e.service === 'breezyhr' && e.company === company,
      )!
      expect(list).toEqual({
        service: 'breezyhr',
        company,
        companyName: name,
        enabled: true,
      })
      // Read on the company's own address <company>.breezy.hr.
      const { requests, result } = await sync(
        list,
        () => new Response(recordedEmptyList()),
      )
      expect(requests).toEqual([listUrl(company)])
      expect(result.complete).toBe(true)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('breezyhr-')),
    ).toEqual(['breezyhr-social-discovery-ventures', 'breezyhr-alliance'])
  })

  it('CL-AC01: knows every Breezy HR list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'breezyhr')
    expect(lists).toHaveLength(2)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`breezyhr-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Breezy HR`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of breezyHrLists) {
      const connector = sourceConnectors.get(`breezyhr-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Breezy HR read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', async () => {
    const connector = createBreezyHrConnector(entry('alliance'))
    const panel = connector.scopeParameters(
      panelScopeRequest('breezyhr-alliance'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('BZ-R03: reads the recorded list once and then the page of each of its four ads once, and stores them with their descriptions, complete', async () => {
    expect(alliance.list).toHaveLength(4)
    const { ads, result, requests } = await sync(entry('alliance'), alliance)
    expect(requests).toEqual([
      listUrl('alliance'),
      ...alliance.list.map((e) => e.url),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      alliance.list.map((e) => e.id),
    )
    for (const ad of ads) expect(ad.content.description).not.toBe('')
    expect(ads.map((ad) => ad.content.title)).toContain('General Partner')
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, stored: 4, failed: 0 },
    })
  })
})

describe('Breezy HR ad content', () => {
  async function readAd(
    answers: { list: Entry[]; ads: Record<string, string> },
    id: string,
    list: BreezyHrCompanySource,
  ) {
    const { ads } = await sync(list, {
      list: [byId(answers, id)],
      ads: answers.ads,
    })
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('BZ-AC02: gives each field of BZ-R02 of a recorded ad without a work mode mark through the read of current ads', async () => {
    const list = entry('alliance', { companyName: 'Alliance' })
    const ad = await readAd(alliance, '7511b4c8a23a', list)
    expect(ad).toMatchObject({
      id: '7511b4c8a23a',
      title: 'Senior Data Scientist',
      company: 'Alliance',
      source: 'Alliance · Breezy HR',
      url: 'https://alliance.breezy.hr/p/7511b4c8a23a-senior-data-scientist',
      locations: ['New York City, New York, United States'],
      hours: 'Full-Time',
      mode: null,
      published: '2026-07-31T19:56:44.820Z',
      seniority: null,
      salaries: [],
      validTo: null,
    })
    // The description is the ad page's, as readable text.
    expect(ad.description).toMatch(/Senior Data Scientist|data scien/i)
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('BZ-AC02: stores the description HTML as the ad page gives it, and leaves the salary text, experience and expiry unknown', async () => {
    const { ads } = await sync(entry('alliance', { companyName: 'Alliance' }), {
      list: [byName(alliance, 'General Partner')],
      ads: alliance.ads,
    })
    const [ad] = ads
    const description = ad!.content.description as string
    expect(description.startsWith('<p>')).toBe(true)
    expect(description).toContain('Alliance is the leading accelerator')
    expect(alliance.ads[ad!.externalId]).toContain(description)
    expect(ad!.content).toMatchObject({
      title: 'General Partner',
      company: 'Alliance',
      contractTime: 'Full-Time',
      validFrom: '2026-07-29T17:31:05.384Z',
      experienceLevel: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(ad!.validTo).toBeNull()
  })

  it('BZ-AC02: reads an ad marked "remote" as remote work, with every location it gives', async () => {
    const ad = await readAd(sd, 'f5a49934b06701', entry('sd-solutions'))
    expect(ad).toMatchObject({
      title: 'CloudTech Client #1 | Senior DevOps Engineer - MSP',
      mode: 'remote',
      locations: ['Poland', 'Warszawa, Województwo mazowieckie, Польща'],
      hours: 'Full-Time',
    })
    expect(ad.published).toMatch(/^2026-11-13T/)
  })

  it('BZ-AC02: reads an ad marked "remote-location" as remote work', async () => {
    const ad = await readAd(sd, '91a29738f15501', entry('sd-solutions'))
    expect(ad).toMatchObject({
      mode: 'remote',
      locations: ['Georgia', 'Poland'],
    })
  })

  it('BZ-AC02: reads an ad marked "hybrid" as hybrid work', async () => {
    const ad = await readAd(sd, 'c5dc555a1a4901', entry('sd-solutions'))
    expect(ad).toMatchObject({
      mode: 'hybrid',
      locations: ['Warsaw, Poland', 'Wroclaw, Poland'],
    })
  })

  it('BZ-AC02: leaves the work mode of an ad without a mark unknown, not office work', async () => {
    const ad = await readAd(sd, '324481e2ec8601', entry('sd-solutions'))
    expect(ad).toMatchObject({
      mode: null,
      locations: ['Warsaw, Poland', 'Poland'],
    })
    expect(ad.description).not.toBe('')
  })

  it('BZ-AC02: takes the work mode from the primary location, also when it is not the first', async () => {
    const unmarked = byId(sd, '23ca9d95d05c01')
    expect(
      (unmarked.locations as { primary: boolean }[]).findIndex(
        (l) => l.primary,
      ),
    ).toBe(3)
    expect(
      (await readAd(sd, '23ca9d95d05c01', entry('sd-solutions'))).mode,
    ).toBeNull()
    const remote = await readAd(sd, '53e05054815c01', entry('sd-solutions'))
    expect(remote).toMatchObject({
      mode: 'remote',
      locations: ['Colombia', 'Argentina', 'Brazil'],
    })
  })

  it('BZ-AC02: takes the work mode from the first location when none is primary', async () => {
    const base = byId(sd, 'c5dc555a1a4901')
    // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded
    // one with no location primary; every recorded entry has one.
    const built = builtEntry(base, {
      locations: (base.locations as Record<string, unknown>[]).map((l) => ({
        ...l,
        primary: false,
      })),
    })
    const { ads } = await sync(entry('sd-solutions'), answer(built))
    expect(read(ads[0]!, 'breezyhr-sd-solutions').mode).toBe('hybrid')
  })

  it('keeps the list entry as given and the description read as the original record (ASSUMPTION(oferty-pracy-amk.11/ASM-2))', async () => {
    const listed = byId(sd, 'c5dc555a1a4901')
    const { ads } = await sync(entry('sd-solutions'), answer(listed))
    // ASSUMPTION(oferty-pracy-amk.11/ASM-2)
    expect(ads[0]!.content.sourceRecord).toEqual({
      listing: listed,
      page: { description: ads[0]!.content.description },
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is BreezyHrCompanySource =>
        e.service === 'breezyhr' && e.company === 'alliance',
    )!
    const ad = await readAd(alliance, 'e551b6bc1bf6', list)
    expect(ad.company).toBe('Alliance')
    expect(ad.source).toBe('Alliance · Breezy HR')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const remote = byId(sd, 'f5a49934b06701')
    // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an ad page built from a recorded
    // one; no recorded Breezy HR ad states the limit in words.
    const page = builtAdPage(sd.ads[remote.id]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    // ASSUMPTION(oferty-pracy-amk.11/ASM-1): the recorded entry moved to the
    // address of Alliance, a list of the catalogue.
    const { ads } = await sync(entry('alliance'), {
      list: [onCompanyAddress(remote, 'alliance')],
      ads: { [remote.id]: page },
    })
    const ad = read(ads[0]!, 'breezyhr-alliance')
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Breezy HR completeness', () => {
  const [a, b, c] = [
    byId(sd, 'f5a49934b06701'),
    byId(sd, '91a29738f15501'),
    byId(sd, 'c5dc555a1a4901'),
  ] as [Entry, Entry, Entry]

  it('BZ-AC03: a list of three ads sends one list request and one page read per ad, and stores the three with their descriptions', async () => {
    const { ads, result, requests } = await sync(
      entry('sd-solutions'),
      answer(a, b, c),
    )
    expect(requests).toEqual([listUrl('sd-solutions'), a.url, b.url, c.url])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, b.id, c.id])
    for (const ad of ads)
      expect(sd.ads[ad.externalId]).toContain(ad.content.description as string)
    expect(result.complete).toBe(true)
  })

  it('BZ-AC03: a page without a description gives an incomplete sync that stores the other two', async () => {
    const { ads, result, requests } = await sync(entry('sd-solutions'), {
      list: [a, b, c],
      ads: {
        ...sd.ads,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an ad page built from a
        // recorded one without its description element.
        [b.id]: builtAdPage(sd.ads[b.id]!, { withoutDescription: true }),
      },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('BZ-R03: a page whose description element is empty is a failed read', async () => {
    const { ads, result } = await sync(entry('sd-solutions'), {
      list: [a, c],
      ads: {
        ...sd.ads,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an ad page built from a
        // recorded one with its description emptied.
        [a.id]: builtAdPage(sd.ads[a.id]!, { emptyDescription: true }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose page is gone, stores the others once and reports incomplete', async () => {
    const d = byId(sd, '324481e2ec8601')
    const { ads, result, requests } = await sync(entry('sd-solutions'), {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded one.
        builtEntry(b, { name: undefined }),
        c,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): a repeat of a recorded entry.
        a,
        d,
      ],
      // The page of d answers as Breezy HR answers an ad it does not have.
      ads: { [a.id]: sd.ads[a.id]!, [c.id]: sd.ads[c.id]! },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(requests).toEqual([listUrl('sd-solutions'), a.url, c.url, d.url])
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

  it('CL-AC08: rejects an entry without an identifier without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded one.
    const { ads, result, requests } = await sync(
      entry('sd-solutions'),
      answer(builtEntry(a, { id: undefined }), c),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(requests).toEqual([listUrl('sd-solutions'), c.url])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts a page answered with a server error after its retries, an ad gone, or a link off the company address or missing, as failed', async () => {
    let served = 0
    const d = byId(sd, '324481e2ec8601')
    const { ads, result, requests } = await sync(entry('sd-solutions'), {
      list: [
        a,
        b,
        c,
        // ASSUMPTION(oferty-pracy-amk.11/ASM-1): entries built from recorded
        // ones with their link on another host, or without a link.
        builtEntry(d, { url: d.url.replace('sd-solutions', 'alliance') }),
        builtEntry(byId(sd, '23ca9d95d05c01'), { url: undefined }),
      ],
      ads: {
        [a.id]: sd.ads[a.id]!,
        [b.id]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [c.id]: recordedAdGone,
        [d.id]: sd.ads[d.id]!,
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id])
    // No page off the company address is requested.
    expect(
      requests.filter((r) => !r.includes('sd-solutions.breezy.hr')),
    ).toEqual([])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('4 failed to read'),
      diagnostics: { failed: 4, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as Breezy HR answers a company without ads, is complete with no ads', async () => {
    expect(recordedEmptyList().trim()).toBe('[]')
    const { ads, result, requests } = await sync(
      entry('social-discovery-ventures'),
      () => new Response(recordedEmptyList()),
    )
    expect(ads).toEqual([])
    expect(requests).toEqual([listUrl('social-discovery-ventures')])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC10: a missing list, answered with 404 and a web page, fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-company'), recordedMissingList),
    ).rejects.toThrow(new ConnectorError(breezyHrListNotFound))
    expect(breezyHrListNotFound).toMatch(/not found/)
  })

  it('a list body that is not a JSON array, or another status, fails the sync', async () => {
    for (const body of ['{"jobs":[]}', '<html></html>', '', 'null'])
      await expect(
        sync(entry('alliance'), () => new Response(body)),
      ).rejects.toThrow(
        new ConnectorError('Breezy HR response has an unexpected shape'),
      )
    for (const status of [301, 403])
      await expect(
        sync(entry('alliance'), () => new Response(null, { status })),
      ).rejects.toThrow(new ConnectorError(`Breezy HR HTTP ${status}`))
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
    const all = [...skipped, ...kept]
    const ids = all.map((_, i) => `b0${String(i).padStart(10, '0')}`)
    const entries = all.map((name, i) =>
      // ASSUMPTION(oferty-pracy-amk.11/ASM-1): an entry built from a recorded one.
      builtEntry(a, { id: ids[i]!, name }),
    )
    // ASSUMPTION(oferty-pracy-amk.11/ASM-1): each kept ad's page is a recorded one.
    const pages = Object.fromEntries(ids.map((id) => [id, sd.ads[a.id]!]))
    const { ads, result, requests } = await sync(entry('sd-solutions'), {
      list: entries,
      ads: pages,
    })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createBreezyHrConnector(entry('alliance'), {
      fetch: breezyHrService({}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'breezyhr',
          company: 'social-discovery-ventures',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Breezy HR scope')
  })
})

describe('Breezy HR failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createBreezyHrConnector(entry('alliance'), {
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
    ).rejects.toThrow('Breezy HR HTTP 503')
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
    const connector = createBreezyHrConnector(entry('alliance'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Breezy HR response too large')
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
    const connector = createBreezyHrConnector(entry('alliance'), {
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

  /** A sync of two Alliance ads where the page of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const [a, b] = alliance.list as [Entry, Entry]
    const service = breezyHrService({
      alliance: { list: [a, b], ads: alliance.ads },
    })
    const requests: string[] = []
    const connector = createBreezyHrConnector(entry('alliance'), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === a.url ? readA() : service.fetch(input, init)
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

  it('ends the fetch when the page of an ad gets no answer on any attempt', async () => {
    const { fetched, onBatch, requests, a } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError('Breezy HR network error or timeout after retry'),
    )
    // The list, then three attempts of the first page; no further ad is read.
    expect(requests).toEqual([listUrl('alliance'), ...Array(3).fill(a.url)])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB', async () => {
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
    await expect(fetched).rejects.toThrow('Breezy HR response too large')
    expect(requests).toHaveLength(2)
  })

  it('ends the fetch when the page of an ad is deferred beyond the retry limit', async () => {
    const { fetched, requests } = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(fetched).rejects.toThrow(RetryDeferredError)
    expect(requests).toHaveLength(2)
  })
})
