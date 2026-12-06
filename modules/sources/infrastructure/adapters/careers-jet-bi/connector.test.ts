import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtCard,
  cardsOf,
  idOf,
  jetBiSite,
  listPage,
  pageWithoutList,
  pageWithPager,
  recordedAdNotFound,
  recordedNotFound,
  recordedPages,
  slugOf,
  titleOf,
  type SiteAnswer,
} from '../../../../../tests/fixtures/careers-jet-bi/recorded.ts'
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
  createJetBiCareersConnector,
  jetBiLayoutChanged,
  jetBiNotFound,
} from './connector.ts'

const jetBi = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'jet-bi',
)!

const site = 'https://jetbi.com'
const pageUrl = `${site}/vacancy`
const adUrl = (card: string) => `${site}/vacancy/${slugOf(card)}`

const recorded = recordedPages()
const cards = cardsOf(recorded.list)
const byTitle = (title: string) => cards.find((c) => titleOf(c) === title)!

/** Overview, we offer and requirements; a summary on its card. */
const sf = byTitle('SF Developer Senior')
/** Overview, nice to have, we offer and requirements. */
const qa = byTitle('QA Middle')
/** Overview, we offer and requirements. */
const net = byTitle('.Net Developer Middle')
const python = byTitle('Python Developer Senior')

async function sync(answer: SiteAnswer, entry = jetBi) {
  const service = jetBiSite(() => answer)
  const connector = createJetBiCareersConnector(entry, {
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

/** The recorded cards with the recorded page of each ad. */
const answer = (...chosen: string[]): SiteAnswer => ({
  list: chosen,
  ads: recorded.ads,
})

/** Reads a stored ad of the list through the projection of the ad read. */
const read = (ad: ConnectorAd) =>
  projectSourceAd({
    id: ad.externalId,
    source: 'careers-jet-bi',
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-06T10:00:00Z',
    last_seen_at: '2026-12-06T10:00:00Z',
    availability: 'available',
  })

async function readOne(card: string, ads = recorded.ads) {
  const { ads: stored } = await sync({ list: [card], ads })
  expect(stored).toHaveLength(1)
  return { ad: read(stored[0]!), stored: stored[0]! }
}

describe('the source catalogue: JET BI careers page', () => {
  it('CJ-AC01: holds "JET BI · strona kariery" with the identifier careers-jet-bi, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'jet-bi',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'jet-bi',
        companyName: 'JET BI',
        enabled: true,
      },
    ])
    const id = 'careers-jet-bi'
    expect(companySourceId(jetBi)).toBe(id)
    expect(sourceName(id)).toBe('JET BI · strona kariery')
    expect(sourceConnectors.get(id).enabled()).toBe(true)
  })

  it('CL-AC01: knows the page by its id and display name, and no two sources share an id', () => {
    const id = companySourceId(jetBi)
    expect(id).not.toContain(',')
    expect(sourceConnectors.get(id).name).toBe(id)
    expect(sourceName(id)).toBe(companySourceName(jetBi))
    expect(sourceConnectors.names()).toContain(id)
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the page is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-jet-bi')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('JET BI careers page read', () => {
  it('CL-AC04: reads the whole page whatever scope the request carries', () => {
    const connector = createJetBiCareersConnector(jetBi)
    const panel = connector.scopeParameters(panelScopeRequest('careers-jet-bi'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'jet-bi',
      adapterVersion: 1,
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('CJ-R04, CJ-R05: reads the recorded careers page once and the page of each of its six ads once, and stores them, complete', async () => {
    expect(cards).toHaveLength(6)
    const { ads, result, requests } = await sync(recordedPagesAnswer())
    expect(requests).toEqual([pageUrl, ...cards.map(adUrl)])
    expect(ads.map((ad) => ad.externalId)).toEqual(cards.map(idOf))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, stored: 6, failed: 0 },
    })
  })
})

const recordedPagesAnswer = (): SiteAnswer => ({
  list: recorded.list,
  ads: recorded.ads,
})

describe('JET BI ad content', () => {
  it('CJ-AC02: gives each field of CJ-R03 of a recorded remote ad through the read of current ads', async () => {
    const { ad, stored } = await readOne(sf)
    expect(ad).toMatchObject({
      id: '545',
      title: 'SF Developer Senior',
      company: 'JET BI',
      source: 'JET BI · strona kariery',
      url: 'https://jetbi.com/vacancy/sf-developer-senior',
      locations: [],
      mode: 'remote',
      hours: 'Full-time, B2B',
      seniority: null,
      published: null,
      salaries: [],
      validTo: null,
    })
    expect(stored.content).toMatchObject({
      isRemote: true,
      isHybrid: false,
      contractTime: 'Full-time, B2B',
      experienceLevel: null,
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(stored.validTo).toBeNull()
  })

  it('CJ-AC02: makes the description of the overview, the requirements and what the company offers, each after its heading line (ASSUMPTION(oferty-pracy-amk.29/ASM-2))', async () => {
    const { ad, stored } = await readOne(qa)
    const description = stored.content.description as string
    const parts = description.split('\n\n')
    expect(parts.map((part) => part.split('\n')[0])).toEqual([
      'Overview',
      'Requirements',
      'We offer',
    ])
    // Each block as the page gives it, without the page's own label.
    expect(parts[0]).toMatch(/^Overview\n<p><span>If you have solid QA/)
    expect(parts[1]).toContain(
      '<li data-list-item-id="e95f735dc8dd6fa6f7b77555a71fbc541"><span>2+ years of experience in testing',
    )
    expect(parts[2]).toContain('<span>work in a team of experienced')
    expect(description).not.toContain('About the role:')
    expect(description).not.toContain('Who we are looking for:')
    expect(description).not.toContain('What we offer:')
    // The block "Nice to have" is not one of CJ-R03's three parts.
    expect(recorded.ads['qa-middle']).toContain('ISTQB certification')
    expect(description).not.toContain('ISTQB certification')
    expect(ad.description).toMatch(/^Overview\nIf you have solid QA experience/)
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('CJ-AC02: leaves a missing block out of the description with its heading', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): an ad page built from a
    // recorded one without its requirements; every recorded page has all three.
    const { stored } = await readOne(net, {
      [slugOf(net)]: builtAdPage(recorded.ads[slugOf(net)]!, {
        without: ['requirements'],
      }),
    })
    const description = stored.content.description as string
    expect(description.split('\n\n').map((p) => p.split('\n')[0])).toEqual([
      'Overview',
      'We offer',
    ])
  })

  it('CJ-AC02: a list entry without a mode reads with an unknown work mode and keeps its other terms as the working time', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): a card built from a recorded
    // one with the mode left out of its meta, as the design's verification
    // asks; every recorded card says "Full-time, Remote, B2B".
    const { ad, stored } = await readOne(
      builtCard(net, { meta: 'Full-time, B2B' }),
    )
    expect(ad.mode).toBeNull()
    expect(ad.hours).toBe('Full-time, B2B')
    expect(stored.content).toMatchObject({ isRemote: null, isHybrid: null })
  })

  it('CJ-R03: reads "Hybrid", "Office" and "On-site" in the meta without case, and a meta of the mode alone as no working time', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): cards built from a recorded
    // one with another mode word; only "Remote" was seen.
    const cases = [
      ['Full-time, Hybrid, B2B', false, true, 'Full-time, B2B', 'hybrid'],
      ['Part-time, office', false, false, 'Part-time', 'office'],
      ['On-site', false, false, null, 'office'],
      ['Full-time, Remote', true, false, 'Full-time', 'remote'],
      ['', null, null, null, null],
    ] as const
    for (const [meta, isRemote, isHybrid, contractTime, mode] of cases) {
      const { ad, stored } = await readOne(builtCard(net, { meta }))
      expect(stored.content).toMatchObject({ isRemote, isHybrid, contractTime })
      expect(ad.mode).toBe(mode)
    }
  })

  it("keeps the card's fields and the three blocks as the original record, not the HTML pages", async () => {
    const { stored } = await readOne(sf)
    expect(stored.content.sourceRecord).toEqual({
      card: {
        id: '545',
        link: 'https://jetbi.com/vacancy/sf-developer-senior',
        title: 'SF Developer Senior',
        meta: 'Full-time, Remote, B2B',
        summary:
          'Build custom Salesforce solutions and integrations for international clients.',
      },
      page: {
        overview: expect.stringContaining('<p>'),
        requirements: expect.stringContaining('<li'),
        weOffer: expect.stringContaining('<li'),
      },
    })
    expect(JSON.stringify(stored.content.sourceRecord)).not.toContain('<html')
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const { ad } = await readOne(python)
    expect(ad.company).toBe('JET BI')
    expect(ad.source).toBe('JET BI · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): an ad page built from a
    // recorded one; no recorded JET BI ad states the limit in words.
    const page = builtAdPage(recorded.ads[slugOf(python)]!, {
      overviewStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ad } = await readOne(python, { [slugOf(python)]: page })
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('JET BI completeness', () => {
  it("CJ-R05: an ad page answered with the site's 404 skips that ad, stores the others, and the sync is incomplete", async () => {
    const { ads, result, requests } = await sync({
      list: [sf, qa, net],
      ads: { ...recorded.ads, [slugOf(qa)]: recordedAdNotFound },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual([sf, net].map(idOf))
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('CJ-R05: an ad page without any of the three blocks is a failed read', async () => {
    const { ads, result } = await sync({
      list: [sf, qa],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.29/ASM-1): an ad page built from a
        // recorded one without its three blocks.
        [slugOf(sf)]: builtAdPage(recorded.ads[slugOf(sf)]!, {
          without: ['overview', 'requirements', 'we-offer'],
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(qa)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result, requests } = await sync({
      list: [
        sf,
        // ASSUMPTION(oferty-pracy-amk.29/ASM-1): a card built from a
        // recorded one without its title.
        builtCard(qa, { withoutTitle: true }),
        net,
        // ASSUMPTION(oferty-pracy-amk.29/ASM-1): a recorded card listed twice.
        sf,
        // ASSUMPTION(oferty-pracy-amk.29/ASM-1): a card built from a
        // recorded one with another node id and slug, whose page the site
        // answers with its recorded 404.
        builtCard(python, { id: '9001', slug: 'no-such-vacancy-xyz' }),
      ],
      ads: recorded.ads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([sf, net].map(idOf))
    expect(requests).toEqual([
      pageUrl,
      adUrl(sf),
      adUrl(net),
      `${site}/vacancy/no-such-vacancy-xyz`,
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

  it('CL-AC08: counts a card without a link as a failed read without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): a card built from a recorded
    // one without its link.
    const { ads, result, requests } = await sync(
      answer(builtCard(sf, { withoutLink: true }), qa),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(qa)])
    expect(requests).toEqual([pageUrl, adUrl(qa)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with a redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync({
      list: [sf, qa, net],
      ads: {
        [slugOf(sf)]: recorded.ads[slugOf(sf)]!,
        [slugOf(qa)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [slugOf(net)]: () =>
          new Response(null, {
            status: 301,
            headers: { location: '/vacancy' },
          }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(sf)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC09: a careers page whose list holds no cards is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): the recorded page with every
    // card left out; the page was never seen without ads.
    const empty = listPage([])
    expect(cardsOf(empty)).toEqual([])
    expect(empty).toContain('vacancy-list-rows')
    const { ads, result, requests } = await sync({ list: empty, ads: {} })
    expect(ads).toEqual([])
    expect(requests).toEqual([pageUrl])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC10: the careers page answered "not found" fails with a message that the list was not found', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    const onBatch = vi.fn()
    const service = jetBiSite(() => ({ list: recordedNotFound, ads: {} }))
    const connector = createJetBiCareersConnector(jetBi, {
      fetch: service.fetch,
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(jetBiNotFound))
    expect(jetBiNotFound).toMatch(/not found/)
    expect(service.requests).toEqual([pageUrl])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('CJ-AC04: a page without the list fails, saying the page layout changed, and reads no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): the recorded page without its
    // list.
    for (const body of [pageWithoutList(), ''])
      await expect(
        sync({ list: () => new Response(body), ads: recorded.ads }),
      ).rejects.toThrow(new ConnectorError(jetBiLayoutChanged))
    expect(jetBiLayoutChanged).toMatch(/layout changed/)
  })

  it('CJ-AC04: a list linking to a next page stores the ads of the page read, and the sync is incomplete (ASSUMPTION(oferty-pracy-amk.29/ASM-3))', async () => {
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): recorded cards on the recorded
    // page with Drupal's view pager added; no pager was seen.
    const { ads, result, requests } = await sync({
      list: pageWithPager([sf, qa]),
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, adUrl(sf), adUrl(qa)])
    expect(ads.map((ad) => ad.externalId)).toEqual([sf, qa].map(idOf))
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringMatching(/next page/),
      diagnostics: { stored: 2 },
    })
    // An empty list with a pager is not complete either.
    const empty = await sync({ list: pageWithPager([]), ads: {} })
    expect(empty.result.complete).toBe(false)
    // The recorded page links to no next page.
    expect((await sync(answer(sf))).result.complete).toBe(true)
  })

  it('another status of the careers page fails the sync', async () => {
    for (const status of [301, 403, 410])
      await expect(
        sync({ list: () => new Response(null, { status }), ads: {} }),
      ).rejects.toThrow(
        new ConnectorError(`JET BI careers page HTTP ${status}`),
      )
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
    // ASSUMPTION(oferty-pracy-amk.29/ASM-1): cards built from a recorded one
    // with the titles of CL-AC13, new node ids and slugs, each kept ad's
    // page the recorded page of the card it was built from.
    const list = all.map((title, i) =>
      builtCard(net, { id: `90${i}`, slug: `built-${i}`, title }),
    )
    const pages = Object.fromEntries(
      all.map((_, i) => [`built-${i}`, recorded.ads[slugOf(net)]!]),
    )
    const { ads, result, requests } = await sync({ list, ads: pages })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createJetBiCareersConnector(jetBi, {
      fetch: jetBiSite(() => answer()).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'skyro', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid JET BI careers page scope')
  })
})

describe('JET BI failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createJetBiCareersConnector(jetBi, {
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
    ).rejects.toThrow('JET BI careers page HTTP 503')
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
    const connector = createJetBiCareersConnector(jetBi, {
      fetch: async () => oversized(),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('JET BI careers page response too large')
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
    const connector = createJetBiCareersConnector(jetBi, {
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
    const service = jetBiSite(() => answer(sf, qa))
    const requests: string[] = []
    const connector = createJetBiCareersConnector(jetBi, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl(sf)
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
        'JET BI careers page network error or timeout after retry',
      ),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => oversized())
    await expect(large.fetched).rejects.toThrow(
      'JET BI careers page response too large',
    )
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })
})
