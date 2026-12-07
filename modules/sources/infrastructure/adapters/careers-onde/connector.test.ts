import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtItem,
  itemsOf,
  listPage,
  ondeSite,
  pageWithoutList,
  pageWithRenamedItems,
  recordedAdNotFound,
  recordedNotFound,
  recordedPages,
  slugOf,
  titleOf,
  type SiteAnswer,
} from '../../../../../tests/fixtures/careers-onde/recorded.ts'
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
import {
  ConnectorError,
  RetryDeferredError,
  type ConnectorAd,
} from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createOndeCareersConnector,
  ondeLayoutChanged,
  ondeNotFound,
} from './connector.ts'

const onde = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'onde',
)!

const site = 'https://onde.app'
const pageUrl = `${site}/careers`
const adUrl = (item: string) => `${site}/careers/${slugOf(item)}`

const recorded = recordedPages()
const items = itemsOf(recorded.list)
// ASSUMPTION(oferty-pracy-amk.33/ASM-2): items are found by their title element.
const byTitle = (title: string) => items.find((i) => titleOf(i) === title)!

/** Tags "Full-time". */
const analyst = byTitle('Senior Data Analyst')
/** Tags "Full-time"; an "&" in its title. */
const head = byTitle('Head of Business Development & Growth')
/** Tags "DevOps" and "Full-time". */
const devops = byTitle('Senior DevOps Engineer')

async function sync(answer: SiteAnswer, entry = onde) {
  const service = ondeSite(() => answer)
  const connector = createOndeCareersConnector(entry, {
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

/** The recorded items with the recorded page of each ad. */
const answer = (...chosen: string[]): SiteAnswer => ({
  list: chosen,
  ads: recorded.ads,
})

/** Reads a stored ad of the list through the projection of the ad read. */
const read = (ad: ConnectorAd) =>
  projectSourceAd({
    id: ad.externalId,
    source: 'careers-onde',
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-07T10:00:00Z',
    last_seen_at: '2026-12-07T10:00:00Z',
    availability: 'available',
  })

async function readOne(item: string, ads = recorded.ads) {
  const { ads: stored } = await sync({ list: [item], ads })
  expect(stored).toHaveLength(1)
  return { ad: read(stored[0]!), stored: stored[0]! }
}

describe('the source catalogue: Onde careers page', () => {
  it('CN-AC01: holds "Onde · strona kariery" with the identifier careers-onde, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'onde',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'onde',
        companyName: 'Onde',
        enabled: true,
      },
    ])
    const id = 'careers-onde'
    expect(companySourceId(onde)).toBe(id)
    expect(sourceName(id)).toBe('Onde · strona kariery')
    expect(sourceConnectors.get(id).enabled()).toBe(true)
  })

  it('CL-AC01: knows the page by its id and display name, and no two sources share an id', () => {
    const id = companySourceId(onde)
    expect(id).not.toContain(',')
    expect(sourceConnectors.get(id).name).toBe(id)
    expect(sourceName(id)).toBe(companySourceName(onde))
    expect(sourceConnectors.names()).toContain(id)
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the page is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-onde')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Onde careers page read', () => {
  it('CL-AC04: reads the whole page whatever scope the request carries', () => {
    const connector = createOndeCareersConnector(onde)
    const panel = connector.scopeParameters(panelScopeRequest('careers-onde'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'onde',
      adapterVersion: 1,
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('CN-R04, CN-R05: reads the recorded careers page once and the page of each of its three ads once, and stores them, complete', async () => {
    expect(items).toHaveLength(3)
    const { ads, result, requests } = await sync({
      list: recorded.list,
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, ...items.map(adUrl)])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      'data-analyst',
      'head-of-business-development-growth',
      'senior-devops-engineer',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3, failed: 0 },
    })
  })
})

describe('Onde ad content', () => {
  it('CN-AC02: gives each field of CN-R03 of a recorded ad through the read of current ads, every other field unknown (ASSUMPTION(oferty-pracy-amk.33/ASM-2))', async () => {
    const { ad, stored } = await readOne(devops)
    expect(ad).toMatchObject({
      id: 'senior-devops-engineer',
      // ASSUMPTION(oferty-pracy-amk.33/ASM-2): the title is the list link's title element,
      // without the tagline the link also shows.
      title: 'Senior DevOps Engineer',
      company: 'Onde',
      source: 'Onde · strona kariery',
      url: 'https://onde.app/careers/senior-devops-engineer',
      locations: [],
      mode: null,
      hours: null,
      seniority: null,
      published: null,
      salaries: [],
      validTo: null,
    })
    expect(stored.content).toMatchObject({
      isRemote: null,
      isHybrid: null,
      contractTime: null,
      experienceLevel: null,
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(stored.validTo).toBeNull()
  })

  it("CN-AC02: the description is the page's description block as given", async () => {
    const { ad, stored } = await readOne(analyst)
    const description = stored.content.description as string
    expect(description).toMatch(
      /^<h2><strong>Description:<\/strong><\/h2><p>B2B product with 400\+ business partners/,
    )
    expect(description).toMatch(/<\/ul>$/)
    expect(recorded.ads['data-analyst']).toContain(description)
    // The page's tagline is not the description's.
    expect(description).not.toContain('Make Data Move Business')
    expect(ad.description).toMatch(/^Description:\nB2B product/)
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('CN-AC02: keeps the title, the tags in page order and the description as the original record, not the HTML pages (ASSUMPTION(oferty-pracy-amk.33/ASM-2))', async () => {
    const { stored } = await readOne(devops)
    expect(stored.content.sourceRecord).toEqual({
      // ASSUMPTION(oferty-pracy-amk.33/ASM-2): the title is the list link's title element,
      // without the tagline the link also shows.
      title: 'Senior DevOps Engineer',
      tags: ['DevOps', 'Full-time'],
      description: stored.content.description,
    })
    const other = await readOne(head)
    expect(other.stored.content.sourceRecord).toMatchObject({
      // ASSUMPTION(oferty-pracy-amk.33/ASM-2): the title is the list link's title element,
      // without the tagline the link also shows.
      title: 'Head of Business Development & Growth',
      tags: ['Full-time'],
    })
    expect(JSON.stringify(stored.content.sourceRecord)).not.toContain('<html')
  })

  it("CN-R03: the title is the list link's title element, without the tagline the link also shows (ASSUMPTION(oferty-pracy-amk.33/ASM-2))", async () => {
    expect(analyst).toContain('Make Data Move Business')
    const { ad } = await readOne(analyst)
    expect(ad.title).toBe('Senior Data Analyst')
  })

  it("CN-R03: the title is the list's before the page's h1", async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an item built from a recorded
    // one with another title; every recorded item shows its page's h1.
    const { ad } = await readOne(builtItem(analyst, { title: 'Data Analyst' }))
    expect(ad.title).toBe('Data Analyst')
  })

  it("CN-R03: an item without a title on the list is read, and takes the page's h1 as its title (ASSUMPTION(oferty-pracy-amk.33/ASM-2))", async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an item built from a recorded
    // one without its title.
    const { ad, stored } = await readOne(
      // ASSUMPTION(oferty-pracy-amk.33/ASM-2): without its title element the item has no title on
      // the list; its tagline is not read as one.
      builtItem(devops, { withoutTitle: true }),
    )
    expect(ad.title).toBe('Senior DevOps Engineer')
    expect(stored.content.sourceRecord).toMatchObject({
      title: 'Senior DevOps Engineer',
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const { ad } = await readOne(head)
    expect(ad.company).toBe('Onde')
    expect(ad.source).toBe('Onde · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an ad page built from a
    // recorded one; no recorded Onde ad states the limit in words.
    const page = builtAdPage(recorded.ads[slugOf(head)]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ad } = await readOne(head, { [slugOf(head)]: page })
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Onde completeness', () => {
  it("CN-R05: an ad page answered with the site's 404 skips that ad, stores the others, and the sync is incomplete", async () => {
    const { ads, result, requests } = await sync({
      list: [analyst, head, devops],
      ads: { ...recorded.ads, [slugOf(head)]: recordedAdNotFound },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      [analyst, devops].map(slugOf),
    )
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('CN-R05: an ad page without the description block is a failed read', async () => {
    const { ads, result } = await sync({
      list: [analyst, devops],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an ad page built from a
        // recorded one without its description block.
        [slugOf(analyst)]: builtAdPage(recorded.ads[slugOf(analyst)]!, {
          withoutDescription: true,
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(devops)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result, requests } = await sync({
      list: [
        analyst,
        // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an item built from a
        // recorded one without its title, whose page has no h1 either.
        // ASSUMPTION(oferty-pracy-amk.33/ASM-2): without its title element the item has no title on
        // the list; its tagline is not read as one.
        builtItem(head, { withoutTitle: true }),
        devops,
        // ASSUMPTION(oferty-pracy-amk.33/ASM-1): a recorded item listed twice.
        analyst,
        // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an item built from a
        // recorded one with another slug, whose page the site answers with
        // its recorded 404.
        builtItem(devops, { slug: 'no-such-vacancy-xyz' }),
      ],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the recorded page without
        // its h1.
        [slugOf(head)]: builtAdPage(recorded.ads[slugOf(head)]!, {
          withoutTitle: true,
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual(
      [analyst, devops].map(slugOf),
    )
    expect(requests).toEqual([
      pageUrl,
      adUrl(analyst),
      adUrl(head),
      adUrl(devops),
      `${site}/careers/no-such-vacancy-xyz`,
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

  it('CL-AC08: rejects an item without a link without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): an item built from a recorded
    // one without its link.
    const { ads, result, requests } = await sync(
      answer(builtItem(analyst, { withoutLink: true }), devops),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(devops)])
    expect(requests).toEqual([pageUrl, adUrl(devops)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with a redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync({
      list: [analyst, head, devops],
      ads: {
        [slugOf(analyst)]: recorded.ads[slugOf(analyst)]!,
        [slugOf(head)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [slugOf(devops)]: () =>
          new Response(null, {
            status: 301,
            headers: { location: '/careers' },
          }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(analyst)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC09, CN-AC04: a careers page whose list holds no items is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the recorded page with every
    // item left out; the page was never seen without ads.
    const empty = listPage([])
    expect(itemsOf(empty)).toEqual([])
    expect(empty).toMatch(/<ul\s+class="careers-hiring__items vacancies"/)
    const { ads, result, requests } = await sync({ list: empty, ads: {} })
    expect(ads).toEqual([])
    expect(requests).toEqual([pageUrl])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC09, CN-AC04: a list whose items lost their classes is not the empty list: the sync is not complete and stores no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the recorded page with its
    // items' classes renamed; the site was never seen with other classes.
    const renamed = pageWithRenamedItems()
    expect(renamed).not.toMatch(/vacancies__/)
    expect(renamed).toMatch(/<ul\s+class="careers-hiring__items vacancies"/)
    expect(itemsOf(renamed)).toHaveLength(items.length)
    const { ads, result, requests } = await sync({
      list: () => new Response(renamed),
      ads: recorded.ads,
    })
    expect(ads).toEqual([])
    expect(requests).toEqual([pageUrl])
    expect(result.complete).toBe(false)
  })

  it('CL-AC09: an item is read whatever the class of its li', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the recorded page with only its
    // items' li class renamed.
    const renamed = pageWithRenamedItems(['item'])
    expect(renamed).not.toMatch(/vacancies__item\b(?!-)/)
    const { ads, result } = await sync({
      list: () => new Response(renamed),
      ads: recorded.ads,
    })
    expect(ads.map((a) => a.externalId).sort()).toEqual(
      items.map(slugOf).sort(),
    )
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: the careers page answered "not found" fails with a message that the list was not found', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    const onBatch = vi.fn()
    const service = ondeSite(() => ({ list: recordedNotFound, ads: {} }))
    const connector = createOndeCareersConnector(onde, {
      fetch: service.fetch,
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(ondeNotFound))
    expect(ondeNotFound).toMatch(/not found/)
    expect(service.requests).toEqual([pageUrl])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('CN-AC04: a page without the list fails, saying the page layout changed, and reads no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): the recorded page without its
    // list.
    for (const body of [pageWithoutList(), ''])
      await expect(
        sync({ list: () => new Response(body), ads: recorded.ads }),
      ).rejects.toThrow(new ConnectorError(ondeLayoutChanged))
    expect(ondeLayoutChanged).toMatch(/layout changed/)
  })

  it('another status of the careers page fails the sync', async () => {
    for (const status of [301, 403, 410])
      await expect(
        sync({ list: () => new Response(null, { status }), ads: {} }),
      ).rejects.toThrow(new ConnectorError(`Onde careers page HTTP ${status}`))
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
    // ASSUMPTION(oferty-pracy-amk.33/ASM-1): items built from a recorded one
    // with the titles of CL-AC13 and new slugs, each kept ad's page the
    // recorded page of the item it was built from.
    const list = all.map((title, i) =>
      builtItem(devops, { slug: `built-${i}`, title }),
    )
    const pages = Object.fromEntries(
      all.map((_, i) => [`built-${i}`, recorded.ads[slugOf(devops)]!]),
    )
    const { ads, result, requests } = await sync({ list, ads: pages })
    // ASSUMPTION(oferty-pracy-amk.33/ASM-2): the stored titles are the items' title elements.
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createOndeCareersConnector(onde, {
      fetch: ondeSite(() => answer()).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'skyro', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Onde careers page scope')
  })
})

describe('Onde failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createOndeCareersConnector(onde, {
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
    ).rejects.toThrow('Onde careers page HTTP 503')
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onBatch).not.toHaveBeenCalled()
  })

  const oversized = () => {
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
  }

  it('fails on a response larger than 20 MB', async () => {
    const connector = createOndeCareersConnector(onde, {
      fetch: async () => oversized(),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Onde careers page response too large')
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
    const connector = createOndeCareersConnector(onde, {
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

  /** A sync of two ads where the page of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const service = ondeSite(() => answer(devops, analyst))
    const requests: string[] = []
    const connector = createOndeCareersConnector(onde, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl(devops)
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
    return { fetched, onBatch, requests }
  }

  it('ends the fetch when the page of an ad gets no answer on any attempt, as the shared separate read does (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const { fetched, onBatch, requests } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError(
        'Onde careers page network error or timeout after retry',
      ),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => oversized())
    await expect(large.fetched).rejects.toThrow(
      'Onde careers page response too large',
    )
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })
})
