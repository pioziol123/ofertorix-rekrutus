import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtItem,
  immigramSite,
  itemsOf,
  listPage,
  pageWithChangedLists,
  pageWithoutBlock,
  pageWithoutItemsOrMarker,
  recordedAdNotFound,
  recordedNotFound,
  recordedPages,
  slugOf,
  titleOf,
  type SiteAnswer,
} from '../../../../../tests/fixtures/careers-immigram/recorded.ts'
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
  createImmigramCareersConnector,
  immigramLayoutChanged,
  immigramNotFound,
} from './connector.ts'

const immigram = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'immigram',
)!

const site = 'https://www.immigram.io'
const pageUrl = `${site}/career`
const adUrl = (item: string) => `${site}/career/${slugOf(item)}`

const recorded = recordedPages()
const items = itemsOf(recorded.list)
const byTitle = (title: string) => items.find((i) => titleOf(i) === title)!

/** In the promoted list; "1+ years of experience". */
const sales = byTitle('Sales Manager')
/** In the regular list; "2+ years of experience". */
const pr = byTitle('Client PR Manager')
/** In the regular list; "2+ years of experience". */
const copywriter = byTitle('IT Copywriter')

async function sync(answer: SiteAnswer, entry = immigram) {
  const service = immigramSite(() => answer)
  const connector = createImmigramCareersConnector(entry, {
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
    source: 'careers-immigram',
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

describe('the source catalogue: Immigram careers page', () => {
  it('CI-AC01: holds "Immigram · strona kariery" with the identifier careers-immigram, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'immigram',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'immigram',
        companyName: 'Immigram',
        enabled: true,
      },
    ])
    const id = 'careers-immigram'
    expect(companySourceId(immigram)).toBe(id)
    expect(sourceName(id)).toBe('Immigram · strona kariery')
    expect(sourceConnectors.get(id).enabled()).toBe(true)
  })

  it('CL-AC01: knows the page by its id and display name, and no two sources share an id', () => {
    const id = companySourceId(immigram)
    expect(id).not.toContain(',')
    expect(sourceConnectors.get(id).name).toBe(id)
    expect(sourceName(id)).toBe(companySourceName(immigram))
    expect(sourceConnectors.names()).toContain(id)
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the page is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-immigram')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Immigram careers page read', () => {
  it('CL-AC04: reads the whole page whatever scope the request carries', () => {
    const connector = createImmigramCareersConnector(immigram)
    const panel = connector.scopeParameters(
      panelScopeRequest('careers-immigram'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'immigram',
      adapterVersion: 1,
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('CI-R04, CI-R05: reads the recorded careers page once and the page of each ad of both lists once, and stores them, complete', async () => {
    expect(items).toHaveLength(3)
    expect(listPage(items)).toBe(recorded.list)
    const { ads, result, requests } = await sync({
      list: recorded.list,
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, ...items.map(adUrl)])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      'sales-manager',
      'client-pr-manager',
      'it-copywriter',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3, duplicated: 0, failed: 0 },
    })
  })

  it('CI-AC04: an ad shown in both the promoted and the regular list is read and stored once, and the sync is complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with the
    // regular list's first card copied into the promoted list; the site was
    // never seen showing an ad in both lists.
    const page = listPage([pr, copywriter], [sales, pr])
    expect(itemsOf(page).filter((i) => i === pr)).toHaveLength(2)
    const { ads, result, requests } = await sync({
      list: page,
      ads: recorded.ads,
    })
    expect(requests).toEqual([
      pageUrl,
      adUrl(sales),
      adUrl(pr),
      adUrl(copywriter),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      'sales-manager',
      'client-pr-manager',
      'it-copywriter',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3, duplicated: 0 },
    })
  })
})

describe('Immigram ad content', () => {
  it('CI-AC02: gives each field of CI-R03 of a recorded ad through the read of current ads, the others unknown (ASSUMPTION(oferty-pracy-amk.34/ASM-2))', async () => {
    const { ad, stored } = await readOne(pr)
    expect(ad).toMatchObject({
      id: 'client-pr-manager',
      title: 'Client PR Manager',
      company: 'Immigram',
      source: 'Immigram · strona kariery',
      url: 'https://www.immigram.io/career/client-pr-manager',
      locations: [],
      mode: 'remote',
      hours: 'Full-time',
      // ASSUMPTION(oferty-pracy-amk.34/ASM-2): the parameters are told apart by their icons.
      seniority: '2+ years of experience',
      published: null,
      salaries: [],
      validTo: null,
    })
    expect(stored.content).toMatchObject({
      isRemote: true,
      isHybrid: false,
      contractTime: 'Full-time',
      experienceLevel: '2+ years of experience',
      locations: [],
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(stored.validTo).toBeNull()
    const other = await readOne(sales)
    expect(other.stored.content).toMatchObject({
      title: 'Sales Manager',
      experienceLevel: '1+ years of experience',
    })
  })

  it.each([
    ['Remote', 'remote', true, false],
    ['Hybrid', 'hybrid', false, true],
    ['Office', 'office', false, false],
    ['hybrid', 'hybrid', false, true],
    ['On-site', null, null, null],
    [null, null, null, null],
  ])(
    'CI-AC02: the mode parameter %s gives the work mode %s',
    async (word, mode, isRemote, isHybrid) => {
      // ASSUMPTION(oferty-pracy-amk.34/ASM-1): every recorded ad page gives
      // "Remote"; the other words and no mode are built from a recorded page.
      const page =
        word === 'Remote'
          ? recorded.ads[slugOf(copywriter)]!
          : builtAdPage(recorded.ads[slugOf(copywriter)]!, { mode: word })
      const { ad, stored } = await readOne(copywriter, {
        [slugOf(copywriter)]: page,
      })
      expect(stored.content).toMatchObject({ isRemote, isHybrid })
      expect(ad.mode).toBe(mode)
      expect(stored.content.contractTime).toBe('Full-time')
    },
  )

  it("CI-AC02: the work mode is the ad page's, not the card's", async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with its
    // mode "Hybrid"; the card still shows "Remote".
    expect(copywriter).toContain('Remote')
    const { stored } = await readOne(copywriter, {
      [slugOf(copywriter)]: builtAdPage(recorded.ads[slugOf(copywriter)]!, {
        mode: 'Hybrid',
      }),
    })
    expect(stored.content).toMatchObject({ isRemote: false, isHybrid: true })
  })

  it("CI-AC02: the description is the page's text blocks as given, the lead paragraph first (ASSUMPTION(oferty-pracy-amk.34/ASM-3))", async () => {
    const { ad, stored } = await readOne(sales)
    const description = stored.content.description as string
    // ASSUMPTION(oferty-pracy-amk.34/ASM-3): both `.w-richtext` blocks, the
    // lead paragraph and the main text, joined by a blank line.
    expect(description).toMatch(
      /^<p>We are looking for an experienced <strong>Sales Manager<\/strong>[\s\S]*<\/p>\n\n<h5>What you will do:<\/h5>/,
    )
    expect(description).toMatch(/There are no correct answers\.<\/p>$/)
    for (const part of description.split('\n\n'))
      expect(recorded.ads['sales-manager']).toContain(part)
    expect(ad.description).toMatch(/^We are looking for an experienced/)
    expect(ad.description).toContain('What you will do:')
    expect(ad.description).not.toMatch(/<[a-z/]/)
    // The page's tags and its call to apply are not the description's.
    expect(description).not.toContain('New markets')
    expect(description).not.toContain('Apply now')
  })

  it('CI-AC02: keeps the card, the page h1, its parameters and the description as the original record, not the HTML pages (ASSUMPTION(oferty-pracy-amk.34/ASM-2))', async () => {
    const { stored } = await readOne(sales)
    expect(stored.content.sourceRecord).toEqual({
      card: { title: 'Sales Manager', params: ['Full-time', 'Remote'] },
      title: 'Sales Manager',
      // ASSUMPTION(oferty-pracy-amk.34/ASM-2): each parameter named by its icon.
      params: [
        { icon: 'icon-brief', value: '1+ years of experience' },
        { icon: 'icon-clock', value: 'Full-time' },
        { icon: 'icon-map', value: 'Remote' },
      ],
      description: stored.content.description,
    })
    expect(JSON.stringify(stored.content.sourceRecord)).not.toContain('<html')
  })

  it("CI-R03: the title is the card's h6", async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a recorded
    // one with another title; every recorded card shows its page's h1.
    const { ad, stored } = await readOne(builtItem(pr, { title: 'PR Manager' }))
    expect(ad.title).toBe('PR Manager')
    expect(stored.content.sourceRecord).toMatchObject({
      card: { title: 'PR Manager' },
      title: 'Client PR Manager',
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const { ad } = await readOne(copywriter)
    expect(ad.company).toBe('Immigram')
    expect(ad.source).toBe('Immigram · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): an ad page built from a
    // recorded one; no recorded Immigram ad states the limit in words.
    const page = builtAdPage(recorded.ads[slugOf(copywriter)]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ad } = await readOne(copywriter, { [slugOf(copywriter)]: page })
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Immigram completeness', () => {
  it("CI-R05: an ad page answered with the site's 404 skips that ad, stores the others, and the sync is incomplete", async () => {
    const { ads, result, requests } = await sync({
      list: [sales, pr, copywriter],
      ads: { ...recorded.ads, [slugOf(pr)]: recordedAdNotFound },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      [sales, copywriter].map(slugOf),
    )
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('CI-R05: an ad page without its text blocks is a failed read', async () => {
    const { ads, result } = await sync({
      list: [pr, copywriter],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): an ad page built from a
        // recorded one without its `.w-richtext` blocks.
        [slugOf(pr)]: builtAdPage(recorded.ads[slugOf(pr)]!, {
          withoutText: true,
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(copywriter)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result, requests } = await sync({
      list: [
        pr,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a
        // recorded one without its title.
        builtItem(sales, { withoutTitle: true }),
        copywriter,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a recorded card listed
        // twice in the same list.
        pr,
        // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a
        // recorded one with another slug, whose page the site answers with
        // its recorded 404.
        builtItem(copywriter, { slug: 'no-such-vacancy-xyz' }),
      ],
      ads: recorded.ads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([pr, copywriter].map(slugOf))
    expect(requests).toEqual([
      pageUrl,
      adUrl(pr),
      adUrl(copywriter),
      `${site}/career/no-such-vacancy-xyz`,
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

  it('CL-AC08: rejects a card without a link, and an item without a card, without reading them', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): a card built from a recorded
    // one without its link, and an item whose card lost its class.
    const { ads, result, requests } = await sync(
      answer(
        builtItem(pr, { withoutLink: true }),
        copywriter.replace(
          'section_career-vacancies_card ',
          'section_career-vacancies_tile ',
        ),
        sales,
      ),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(sales)])
    expect(requests).toEqual([pageUrl, adUrl(sales)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 2, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with a redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync({
      list: [sales, pr, copywriter],
      ads: {
        [slugOf(sales)]: recorded.ads[slugOf(sales)]!,
        [slugOf(pr)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [slugOf(copywriter)]: () =>
          new Response(null, {
            status: 301,
            headers: { location: '/career' },
          }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(sales)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC09: a careers page whose lists both show "no items" is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with every
    // card left out and Webflow's "no items" marker in each list; the page
    // was never seen without ads.
    const empty = listPage([])
    expect(itemsOf(empty)).toEqual([])
    expect(empty.match(/w-dyn-empty/g)).toHaveLength(2)
    const { ads, result, requests } = await sync({ list: empty, ads: {} })
    expect(ads).toEqual([])
    expect(requests).toEqual([pageUrl])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC09: an empty promoted list beside a regular list with cards reads the regular one, complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with its
    // promoted list emptied.
    const { ads, result } = await sync({
      list: listPage([pr, copywriter], []),
      ads: recorded.ads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([pr, copywriter].map(slugOf))
    expect(result.complete).toBe(true)
  })

  it('CL-AC09: lists holding no card without the "no items" marker are not the empty list: the sync fails, saying the layout changed (ASSUMPTION(oferty-pracy-amk.34/ASM-4))', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page with its
    // items' class renamed, and with its lists left without items or marker.
    for (const renamed of [true, false]) {
      const page = pageWithoutItemsOrMarker(renamed)
      const service = immigramSite(() => ({
        list: () => new Response(page),
        ads: recorded.ads,
      }))
      const onBatch = vi.fn()
      const connector = createImmigramCareersConnector(immigram, {
        fetch: service.fetch,
      })
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          onBatch,
          new AbortController().signal,
        ),
      ).rejects.toThrow(new ConnectorError(immigramLayoutChanged))
      expect(service.requests).toEqual([pageUrl])
      expect(onBatch).not.toHaveBeenCalled()
    }
  })

  it.each([
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): pages built from the recorded
    // one; the site was never seen with another layout of its lists.
    [
      'one list only, showing the "no items" marker',
      () => pageWithChangedLists('onlyPromoted', listPage([])),
    ],
    [
      'the promoted list showing the marker and the regular list renamed',
      () =>
        pageWithChangedLists('regularRenamed', listPage([pr, copywriter], [])),
    ],
    [
      "the promoted list's items renamed beside the regular list's cards",
      () => pageWithChangedLists('promotedItemsRenamed'),
    ],
    [
      "the regular list renamed beside the promoted list's card",
      () => pageWithChangedLists('regularRenamed'),
    ],
  ])(
    'CL-AC08, CL-AC09: a page with %s fails, saying the layout changed, and reads no ad (ASSUMPTION(oferty-pracy-amk.34/ASM-4))',
    async (_, page) => {
      const body = page()
      const service = immigramSite(() => ({
        list: () => new Response(body),
        ads: recorded.ads,
      }))
      const onBatch = vi.fn()
      const connector = createImmigramCareersConnector(immigram, {
        fetch: service.fetch,
      })
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          onBatch,
          new AbortController().signal,
        ),
      ).rejects.toThrow(new ConnectorError(immigramLayoutChanged))
      expect(service.requests).toEqual([pageUrl])
      expect(onBatch).not.toHaveBeenCalled()
    },
  )

  it('CL-AC10: the careers page answered "not found" fails with a message that the list was not found', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    const onBatch = vi.fn()
    const service = immigramSite(() => ({ list: recordedNotFound, ads: {} }))
    const connector = createImmigramCareersConnector(immigram, {
      fetch: service.fetch,
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(immigramNotFound))
    expect(immigramNotFound).toMatch(/not found/)
    expect(service.requests).toEqual([pageUrl])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('CI-AC04: a page without the open-positions block fails, saying the page layout changed, and reads no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): the recorded page without its
    // open-positions block.
    const page = pageWithoutBlock()
    expect(page).not.toContain('career_open-position')
    for (const body of [page, ''])
      await expect(
        sync({ list: () => new Response(body), ads: recorded.ads }),
      ).rejects.toThrow(new ConnectorError(immigramLayoutChanged))
    expect(immigramLayoutChanged).toMatch(/layout changed/)
  })

  it('another status of the careers page fails the sync', async () => {
    for (const status of [301, 403, 410])
      await expect(
        sync({ list: () => new Response(null, { status }), ads: {} }),
      ).rejects.toThrow(
        new ConnectorError(`Immigram careers page HTTP ${status}`),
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
    // ASSUMPTION(oferty-pracy-amk.34/ASM-1): cards built from a recorded one
    // with the titles of CL-AC13 and new slugs, each kept ad's page the
    // recorded page of the card it was built from.
    const list = all.map((title, i) =>
      builtItem(pr, { slug: `built-${i}`, title }),
    )
    const pages = Object.fromEntries(
      all.map((_, i) => [`built-${i}`, recorded.ads[slugOf(pr)]!]),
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
    const connector = createImmigramCareersConnector(immigram, {
      fetch: immigramSite(() => answer()).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'onde', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Immigram careers page scope')
  })
})

describe('Immigram failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createImmigramCareersConnector(immigram, {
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
    ).rejects.toThrow('Immigram careers page HTTP 503')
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
    const connector = createImmigramCareersConnector(immigram, {
      fetch: async () => oversized(),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Immigram careers page response too large')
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
    const connector = createImmigramCareersConnector(immigram, {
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
    const service = immigramSite(() => answer(pr, copywriter))
    const requests: string[] = []
    const connector = createImmigramCareersConnector(immigram, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl(pr)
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
        'Immigram careers page network error or timeout after retry',
      ),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => oversized())
    await expect(large.fetched).rejects.toThrow(
      'Immigram careers page response too large',
    )
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })
})
