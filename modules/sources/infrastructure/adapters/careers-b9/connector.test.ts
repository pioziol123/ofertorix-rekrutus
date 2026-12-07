import { describe, expect, it, vi } from 'vitest'
import {
  b9Site,
  builtAdPage,
  builtItem,
  itemsOf,
  listPage,
  pageWithoutHeading,
  recordedAdNotFound,
  recordedNotFound,
  recordedPages,
  slugOf,
  titleOf,
  type SiteAnswer,
} from '../../../../../tests/fixtures/careers-b9/recorded.ts'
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
  b9LayoutChanged,
  b9NotFound,
  createB9CareersConnector,
} from './connector.ts'

const b9 = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'b9',
)!

const site = 'https://bnine.com'
const pageUrl = `${site}/careers`
const adUrl = (item: string) => `${site}/careers/${slugOf(item)}`

const recorded = recordedPages()
const items = itemsOf(recorded.list)
/** The five recorded items that link to an ad page. */
const linked = items.filter((item) => item.includes('href="/careers/'))
const byTitle = (title: string) => linked.find((i) => titleOf(i) === title)!

/** Four sections; a location "Remote" nowhere in the page. */
const support = byTitle('Support Engineer')
/** Six sections, one with `h3` subheadings; "Remote / U.S." under the h1. */
const comms = byTitle('Communications Manager / Communications Analyst')
const lead = byTitle('Tech Lead / Engineering Manager')
const paid = byTitle('Paid Traffic Marketing Manager')

async function sync(answer: SiteAnswer, entry = b9) {
  const service = b9Site(() => answer)
  const connector = createB9CareersConnector(entry, {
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
    source: 'careers-b9',
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-06T10:00:00Z',
    last_seen_at: '2026-12-06T10:00:00Z',
    availability: 'available',
  })

async function readOne(item: string, ads = recorded.ads) {
  const { ads: stored } = await sync({ list: [item], ads })
  expect(stored).toHaveLength(1)
  return { ad: read(stored[0]!), stored: stored[0]! }
}

describe('the source catalogue: B9 careers page', () => {
  it('C9-AC01: holds "B9 · strona kariery" with the identifier careers-b9, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'b9',
      ),
    ).toEqual([
      { service: 'careers', company: 'b9', companyName: 'B9', enabled: true },
    ])
    const id = 'careers-b9'
    expect(companySourceId(b9)).toBe(id)
    expect(sourceName(id)).toBe('B9 · strona kariery')
    expect(sourceConnectors.get(id).enabled()).toBe(true)
  })

  it('CL-AC01: knows the page by its id and display name, and no two sources share an id', () => {
    const id = companySourceId(b9)
    expect(id).not.toContain(',')
    expect(sourceConnectors.get(id).name).toBe(id)
    expect(sourceName(id)).toBe(companySourceName(b9))
    expect(sourceConnectors.names()).toContain(id)
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the page is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-b9')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('B9 careers page read', () => {
  it('CL-AC04: reads the whole page whatever scope the request carries', () => {
    const connector = createB9CareersConnector(b9)
    const panel = connector.scopeParameters(panelScopeRequest('careers-b9'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'b9',
      adapterVersion: 1,
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('C9-R04, C9-R05, C9-R06: reads the recorded careers page once and the page of each of its five linked ads once, and stores the six positions, complete', async () => {
    expect(linked).toHaveLength(5)
    const { ads, result, requests } = await sync({
      list: recorded.list,
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, ...linked.map(adUrl)])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      ...linked.map(slugOf),
      'list:credit-risk-analyst-b9-advance',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, rejected: 0, stored: 6, failed: 0 },
    })
  })
})

describe('B9 position without its own page (C9-R06)', () => {
  const unlinked = items.find((item) => !item.includes('href='))!

  it('C9-AC05: stores the recorded position without a link from the list alone, linked to the careers page, without requesting an ad page', async () => {
    expect(items).toHaveLength(6)
    expect(titleOf(unlinked)).toBe('Credit Risk Analyst – B9 Advance℠')
    const { ads, result, requests } = await sync(answer(unlinked, support))
    expect(requests).toEqual([pageUrl, adUrl(support)])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 2, rejected: 0, stored: 2, failed: 0 },
    })
    const stored = ads.find((ad) => ad.content.title !== 'Support Engineer')!
    expect(stored.externalId).toBe('list:credit-risk-analyst-b9-advance')
    expect(stored.externalId).not.toBe(slugOf(support))
    expect(stored.externalId).toContain(':')
    expect(stored.content.description).toBe(
      '<p>Firma nie opublikowała osobnej strony tego ogłoszenia; opis pochodzi z listy stanowisk na stronie kariery.</p>\n' +
        '<p class="mt-1.5 text-sm leading-relaxed text-navy-soft">2+ years of experience in consumer lending, cash advance, EWA, payday lending, or fintech analytics. Advanced Excel, SQL skills.</p>',
    )
    expect(stored.content.sourceRecord).toEqual({
      listing: {
        title: 'Credit Risk Analyst – B9 Advance℠',
        teaser:
          '2+ years of experience in consumer lending, cash advance, EWA, payday lending, or fintech analytics. Advanced Excel, SQL skills.',
      },
    })
    expect(read(stored)).toMatchObject({
      id: 'list:credit-risk-analyst-b9-advance',
      title: 'Credit Risk Analyst – B9 Advance℠',
      company: 'B9',
      source: 'B9 · strona kariery',
      url: 'https://bnine.com/careers',
      locations: [],
      mode: null,
      hours: null,
      seniority: null,
      published: null,
      salaries: [],
      validTo: null,
    })
    expect(read(stored).description).toMatch(
      /^Firma nie opublikowała osobnej strony tego ogłoszenia; opis pochodzi z listy stanowisk na stronie kariery\.\s+2\+ years of experience in consumer lending/,
    )
  })

  it('CL-R08: rejects a position without a link and with an empty title, and the sync is incomplete', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): the recorded position without
    // a link with its title emptied.
    const untitled = unlinked.replace(/(<h3[^>]*>)[^<]*/, '$1')
    expect(untitled).not.toBe(unlinked)
    const { ads, result, requests } = await sync(answer(untitled, support))
    expect(requests).toEqual([pageUrl, adUrl(support)])
    expect(ads.map((ad) => ad.content.title)).toEqual(['Support Engineer'])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 2, rejected: 1, stored: 1 },
    })
  })

  it('CL-R08: stores once two positions without a link with the same title, and the sync is incomplete', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): the recorded position without
    // a link listed twice.
    const { ads, result, requests } = await sync(answer(unlinked, unlinked))
    expect(requests).toEqual([pageUrl])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      'list:credit-risk-analyst-b9-advance',
    ])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 2, duplicated: 1, stored: 1 },
    })
  })
})

describe('B9 ad content', () => {
  it('C9-AC02: gives each field of C9-R03 of a recorded ad through the read of current ads, every other field unknown', async () => {
    const { ad, stored } = await readOne(support)
    expect(ad).toMatchObject({
      id: 'support-engineer',
      title: 'Support Engineer',
      company: 'B9',
      source: 'B9 · strona kariery',
      url: 'https://bnine.com/careers/support-engineer',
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
    // The page gives the salary and work mode only as text in a section.
    expect(ad.description).toContain('Salary range $2000 – $3000 Gross')
    expect(ad.description).toContain('Full remote')
  })

  it("C9-AC02: makes the description of the page's sections, each after its heading line, HTML as given (ASSUMPTION(oferty-pracy-amk.31/ASM-2))", async () => {
    const { ad, stored } = await readOne(comms)
    const description = stored.content.description as string
    const parts = description.split('\n\n')
    expect(parts.map((part) => part.split('\n')[0])).toEqual([
      'About B9',
      'Role summary',
      'Key responsibilities',
      'Must-have skills',
      'Nice to have',
      'What we offer',
    ])
    expect(parts[0]).toMatch(
      /^About B9\n<div[^>]*> <p[^>]*>B9 is a mobile-first/,
    )
    expect(parts[2]).toContain(
      'Communication performance tracking &amp; optimization</h3>',
    )
    // The call to apply, the other openings and the terms under the h1 are
    // not sections of the ad.
    expect(description).not.toContain('Interested?')
    expect(description).not.toContain('Other openings')
    expect(description).not.toContain('email-protection')
    expect(description).not.toContain('Remote / U.S.')
    expect(ad.description).toMatch(/^About B9\n\s*B9 is a mobile-first payroll/)
    expect(ad.description).not.toMatch(/<[a-z/]/)
    expect(ad.locations).toEqual([])
  })

  it('C9-AC02: gives one description for two answers of a page whose call to apply Cloudflare writes otherwise (ASSUMPTION(oferty-pracy-amk.31/ASM-2))', async () => {
    const page = recorded.ads[slugOf(lead)]!
    expect(page).toContain('email-protection#')
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): a second answer built from the
    // recorded page with other e-mail codes, as Cloudflare writes them anew
    // in every answer (seen on two reads of 2026-12-06).
    const other = page.replaceAll(/email-protection#[0-9a-f]+/g, (m) =>
      m.replace(/[0-9a-f]{6}$/, '000000'),
    )
    expect(other).not.toBe(page)
    const first = await readOne(lead)
    const second = await readOne(lead, { [slugOf(lead)]: other })
    expect(second.stored.content.description).toBe(
      first.stored.content.description,
    )
  })

  it("keeps the list's title and teaser and the page's h1 and sections as the original record, not the HTML pages", async () => {
    const { stored } = await readOne(paid)
    const record = stored.content.sourceRecord as {
      listing: unknown
      page: { h1: string; sections: { heading: string; html: string }[] }
    }
    expect(record.listing).toEqual({
      title: 'Paid Traffic Marketing Manager',
      teaser:
        '5+ years of hands-on experience in paid traffic management for APPs in high-competition industries.',
    })
    // The page's h1 names more than the list's title, which is the title.
    expect(record.page.h1).toBe(
      'Paid Traffic Marketing Manager (Google, TikTok, Meta, ASA)',
    )
    expect(stored.content.title).toBe('Paid Traffic Marketing Manager')
    // ASSUMPTION(oferty-pracy-amk.31/ASM-2): the sections are the page's
    // `section` elements opening with an h2, without "Interested?" and
    // "Other openings".
    expect(record.page.sections.map((s) => s.heading)).toEqual([
      'About B9',
      'About the role',
      'Key responsibilities',
      'What we are looking for',
      'Why join B9?',
    ])
    expect(JSON.stringify(record)).not.toContain('<html')
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const { ad } = await readOne(lead)
    expect(ad.company).toBe('B9')
    expect(ad.source).toBe('B9 · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): an ad page built from a
    // recorded one; the recorded pages state "Remote (USA)" and "Remote /
    // U.S." only under the h1, which is no section of the ad.
    const page = builtAdPage(recorded.ads[slugOf(support)]!, {
      firstSectionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ad } = await readOne(support, { [slugOf(support)]: page })
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('B9 completeness', () => {
  it("C9-AC04: an ad page answered with the site's redirect to the list skips that ad, stores the others, and the sync is incomplete", async () => {
    const { ads, result, requests } = await sync({
      list: [support, lead, paid],
      ads: { ...recorded.ads, [slugOf(lead)]: recordedAdNotFound },
    })
    expect(requests).toEqual([
      pageUrl,
      adUrl(support),
      adUrl(lead),
      adUrl(paid),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([support, paid].map(slugOf))
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('C9-R05: an ad page without its h1 is a failed read', async () => {
    const { ads, result } = await sync({
      list: [support, lead],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.31/ASM-1): an ad page built from a
        // recorded one without its h1.
        [slugOf(support)]: builtAdPage(recorded.ads[slugOf(support)]!, {
          withoutH1: true,
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(lead)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result, requests } = await sync({
      list: [
        support,
        // ASSUMPTION(oferty-pracy-amk.31/ASM-1): an item built from a
        // recorded one without its title.
        builtItem(lead, { withoutTitle: true }),
        paid,
        // ASSUMPTION(oferty-pracy-amk.31/ASM-1): a recorded item listed twice.
        support,
        // ASSUMPTION(oferty-pracy-amk.31/ASM-1): an item built from a
        // recorded one with a slug the site answers with its recorded
        // redirect to the list.
        builtItem(comms, { slug: 'no-such-position-xyz' }),
      ],
      ads: recorded.ads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([support, paid].map(slugOf))
    expect(requests).toEqual([
      pageUrl,
      adUrl(support),
      adUrl(paid),
      `${site}/careers/no-such-position-xyz`,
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

  it('CL-AC08: rejects a link to the careers pages that names no ad page without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): an item built from a recorded
    // one linking to a page below an ad page.
    const { ads, result, requests } = await sync(
      answer(builtItem(support, { slug: 'support-engineer/apply' }), lead),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(lead)])
    expect(requests).toEqual([pageUrl, adUrl(lead)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with another redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync({
      list: [support, lead, paid],
      ads: {
        [slugOf(support)]: recorded.ads[slugOf(support)]!,
        [slugOf(lead)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [slugOf(paid)]: () =>
          new Response(null, { status: 301, headers: { location: '/' } }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([slugOf(support)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC09: a section "Open positions" whose list holds no items is complete with no ads, and so is one without a list', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): the recorded page with every
    // item left out, and with the list itself left out; the page was never
    // seen without ads.
    const empty = listPage([])
    expect(itemsOf(empty)).toEqual([])
    const withoutList = empty.replace(/<ul[^>]*>\s*<\/ul>/, '')
    expect(withoutList).not.toBe(empty)
    for (const list of [empty, withoutList]) {
      const { ads, result, requests } = await sync({ list, ads: {} })
      expect(ads).toEqual([])
      expect(requests).toEqual([pageUrl])
      expect(result).toMatchObject({
        complete: true,
        diagnostics: { received: 0, stored: 0 },
      })
    }
  })

  it('CL-AC10: the careers page answered "not found" fails with a message that the list was not found', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    const onBatch = vi.fn()
    const service = b9Site(() => ({ list: recordedNotFound, ads: {} }))
    const connector = createB9CareersConnector(b9, { fetch: service.fetch })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(b9NotFound))
    expect(b9NotFound).toMatch(/not found/)
    expect(service.requests).toEqual([pageUrl])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('C9-AC04: a page without the section "Open positions" fails, saying the page layout changed, and reads no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): the recorded page with its
    // heading renamed.
    for (const body of [pageWithoutHeading(), ''])
      await expect(
        sync({ list: () => new Response(body), ads: recorded.ads }),
      ).rejects.toThrow(new ConnectorError(b9LayoutChanged))
    expect(b9LayoutChanged).toMatch(/layout changed/)
  })

  it('another status of the careers page fails the sync', async () => {
    for (const status of [301, 403, 410])
      await expect(
        sync({ list: () => new Response(null, { status }), ads: {} }),
      ).rejects.toThrow(new ConnectorError(`B9 careers page HTTP ${status}`))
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
    // ASSUMPTION(oferty-pracy-amk.31/ASM-1): items built from a recorded one
    // with the titles of CL-AC13 and new slugs, each kept ad's page the
    // recorded page of the item it was built from.
    const list = all.map((title, i) =>
      builtItem(support, { slug: `built-${i}`, title }),
    )
    const pages = Object.fromEntries(
      all.map((_, i) => [`built-${i}`, recorded.ads[slugOf(support)]!]),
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
    const connector = createB9CareersConnector(b9, {
      fetch: b9Site(() => answer()).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'skyro', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid B9 careers page scope')
  })
})

describe('B9 failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createB9CareersConnector(b9, {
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
    ).rejects.toThrow('B9 careers page HTTP 503')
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
    const connector = createB9CareersConnector(b9, {
      fetch: async () => oversized(),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('B9 careers page response too large')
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
    const connector = createB9CareersConnector(b9, {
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
    const service = b9Site(() => answer(support, lead))
    const requests: string[] = []
    const connector = createB9CareersConnector(b9, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl(support)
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
        'B9 careers page network error or timeout after retry',
      ),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => oversized())
    await expect(large.fetched).rejects.toThrow(
      'B9 careers page response too large',
    )
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })
})
