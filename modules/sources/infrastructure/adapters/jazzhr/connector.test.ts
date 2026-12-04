import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtItem,
  itemId,
  itemTitle,
  jazzHrService,
  listItems,
  listPage,
  recordedAdGone,
  recordedCompany,
  recordedEmptyList,
  recordedInactiveAccount,
  recordedMissingList,
  type CompanyAnswer,
} from '../../../../../tests/fixtures/jazzhr/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type JazzHrCompanySource,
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
import { createJazzHrConnector, jazzHrListNotFound } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<JazzHrCompanySource> = {},
): JazzHrCompanySource => ({
  service: 'jazzhr',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

async function sync(list: JazzHrCompanySource, answer: CompanyAnswer) {
  const service = jazzHrService({ [list.company]: answer })
  const connector = createJazzHrConnector(list, {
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

const listUrl = (company: string) => `https://${company}.applytojob.com/apply`
/** The link of a list entry, as the ad page is read and stored. */
const adUrl = (item: string) =>
  /href="([^"]+)"/.exec(item)![1]!.replace('http://', 'https://')

const digitalAlchemy = recordedCompany('digitalalchemylimited')
const codekeeper = recordedCompany('codekeeper')
const daItems = listItems(digitalAlchemy.list)
const ckItems = listItems(codekeeper.list)
const item = (items: string[], title: string) =>
  items.find((i) => itemTitle(i) === title)!

/** A list of recorded Codekeeper entries with their recorded ad pages. */
const answer = (...items: string[]): CompanyAnswer => ({
  list: listPage(codekeeper.list, items),
  ads: codekeeper.ads,
})

/** The company lists of JZ-R01: company identifier and company name. */
const jazzHrLists: readonly (readonly [string, string])[] = [
  ['digitalalchemylimited', 'Digital Alchemy'],
  ['codekeeper', 'Codekeeper'],
]

describe('the source catalogue of JazzHR company lists', () => {
  it('JZ-AC01: holds the two lists of JZ-R01 as "Digital Alchemy · JazzHR" and "Codekeeper · JazzHR", each enabled and without a filter', async () => {
    for (const [company, name] of jazzHrLists) {
      const id = `jazzhr-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · JazzHR`)
      expect(connector.enabled(), id).toBe(true)
      // Without a filter: the scope names the company and nothing else.
      expect(connector.scopeParameters()).toEqual({
        service: 'jazzhr',
        company,
        adapterVersion: 1,
      })
      const list = companySources.find(
        (e): e is JazzHrCompanySource =>
          e.service === 'jazzhr' && e.company === company,
      )!
      expect(list).toEqual({
        service: 'jazzhr',
        company,
        companyName: name,
        enabled: true,
      })
      // ASSUMPTION(oferty-pracy-amk.10/ASM-2): the recorded page of a company
      // without ads is the empty list, so the sync is complete.
      const { requests, result } = await sync(
        list,
        () => new Response(recordedEmptyList()),
      )
      expect(requests).toEqual([listUrl(company)])
      // ASSUMPTION(oferty-pracy-amk.10/ASM-2)
      expect(result.complete).toBe(true)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('jazzhr-')),
    ).toEqual(['jazzhr-digitalalchemylimited', 'jazzhr-codekeeper'])
    expect(
      jazzHrLists.map(([company]) => sourceName(`jazzhr-${company}`)),
    ).toEqual(['Digital Alchemy · JazzHR', 'Codekeeper · JazzHR'])
  })

  it('CL-AC01: knows every JazzHR list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'jazzhr')
    expect(lists).toHaveLength(2)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`jazzhr-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · JazzHR`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of jazzHrLists) {
      const connector = sourceConnectors.get(`jazzhr-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('JazzHR read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', async () => {
    const connector = createJazzHrConnector(entry('codekeeper'))
    const panel = connector.scopeParameters(
      panelScopeRequest('jazzhr-codekeeper'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('JZ-R03: reads the recorded list page once and then the page of each of its nine ads once, and stores them, complete', async () => {
    expect(daItems).toHaveLength(9)
    const { ads, result, requests } = await sync(
      entry('digitalalchemylimited'),
      digitalAlchemy,
    )
    expect(requests).toEqual([
      listUrl('digitalalchemylimited'),
      ...daItems.map(adUrl),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(daItems.map(itemId))
    for (const ad of ads) expect(ad.content.description).not.toBe('')
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 9, stored: 9, failed: 0 },
    })
  })

  it('reads the entries of a recorded list whose entries carry department headings', async () => {
    const { ads, result } = await sync(entry('codekeeper'), codekeeper)
    expect(ads.map((ad) => ad.content.title)).toEqual(
      ckItems.map(itemTitle).map((t) => t.replaceAll('&amp;', '&')),
    )
    expect(ads.map((ad) => ad.content.title)).toContain(
      'Talent & Performance Coordinator',
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, stored: 6 },
    })
  })
})

describe('JazzHR ad content', () => {
  async function readAd(
    pages: { list: string; ads: Record<string, string> },
    company: string,
    title: string,
    list = entry(company),
  ) {
    const items = listItems(pages.list)
    const chosen = items.find((i) => itemTitle(i) === title)!
    const { ads } = await sync(list, {
      list: listPage(pages.list, [chosen]),
      ads: pages.ads,
    })
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('JZ-AC02: gives each field of JZ-R02 of a recorded office ad through the read of current ads', async () => {
    const ad = await readAd(
      digitalAlchemy,
      'digitalalchemylimited',
      'Senior CRM Developer (Salesforce)',
      entry('digitalalchemylimited', { companyName: 'Digital Alchemy' }),
    )
    expect(ad).toMatchObject({
      id: '5pI2ZgwSKj',
      title: 'Senior CRM Developer (Salesforce)',
      company: 'Digital Alchemy',
      source: 'Digital Alchemy · JazzHR',
      url: 'https://digitalalchemylimited.applytojob.com/apply/5pI2ZgwSKj/Senior-CRM-Developer-Salesforce',
      locations: ['Bangkok, Bangkok, Thailand'],
      hours: 'Full Time',
      seniority: 'Experienced',
      mode: null,
      salaries: [],
      published: null,
      validTo: null,
    })
    // The description is the ad page's, as readable text.
    expect(ad.description).toMatch(/Senior CRM Developer/)
    expect(ad.description).toMatch(/Digital Alchemy, A global Marketing/)
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('JZ-AC02: stores the description HTML as the ad page gives it, and the title and location as text', async () => {
    const { ads } = await sync(
      entry('codekeeper'),
      answer(item(ckItems, 'QA &amp; Verifications Engineer')),
    )
    const [ad] = ads
    expect(ad!.content).toMatchObject({
      title: 'QA & Verifications Engineer',
      locations: ['Remote'],
      contractTime: 'Full Time',
      experienceLevel: 'Mid Level',
      isRemote: null,
      isHybrid: null,
      validFrom: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    const page = codekeeper.ads[ad!.externalId]!
    const description = ad!.content.description as string
    expect(description.startsWith('<')).toBe(true)
    expect(page).toContain(description)
    // The original record keeps the fields read, not the pages' HTML.
    expect(ad!.content.sourceRecord).toEqual({
      listing: {
        id: 'VdWi8EHM5e',
        slug: 'QA-Verifications-Engineer',
        title: 'QA & Verifications Engineer',
        location: 'Remote',
        department: 'Customer Success',
      },
      page: {
        title: 'QA & Verifications Engineer',
        location: 'Remote',
        employment: 'Full Time',
        experience: 'Mid Level',
        description,
      },
    })
  })

  it('JZ-AC02: gives a recorded remote ad its location as JazzHR writes it, and leaves the work mode unknown', async () => {
    const ad = await readAd(
      codekeeper,
      'codekeeper',
      'Frontend Developer (React)',
    )
    expect(ad).toMatchObject({
      title: 'Frontend Developer (React)',
      locations: ['Remote'],
      hours: 'Full Time',
      seniority: 'Experienced',
      mode: null,
      salaries: [],
      published: null,
      validTo: null,
    })
  })

  it('JZ-AC02: leaves the experience level unknown when the ad page gives none', async () => {
    const chosen = item(ckItems, 'Back End Engineer')
    const id = itemId(chosen)
    // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an ad page built from a recorded
    // one; every recorded JazzHR ad page gives its experience.
    const page = builtAdPage(codekeeper.ads[id]!, { withoutExperience: true })
    expect(page).not.toContain('resumator-job-experience')
    const { ads } = await sync(entry('codekeeper'), {
      list: listPage(codekeeper.list, [chosen]),
      ads: { [id]: page },
    })
    const ad = read(ads[0]!, 'jazzhr-codekeeper')
    expect(ad).toMatchObject({
      title: 'Back End Engineer',
      seniority: null,
      hours: 'Full Time',
      locations: ['Remote'],
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is JazzHrCompanySource =>
        e.service === 'jazzhr' && e.company === 'codekeeper',
    )!
    const ad = await readAd(
      codekeeper,
      'codekeeper',
      'Full Stack Developer (Javascript)',
      list,
    )
    expect(ad.company).toBe('Codekeeper')
    expect(ad.source).toBe('Codekeeper · JazzHR')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const chosen = item(
      ckItems,
      'Sales Development Representative (US Time Zone)',
    )
    const id = itemId(chosen)
    // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an ad page built from a recorded
    // one; no recorded JazzHR ad states the limit in words.
    const page = builtAdPage(codekeeper.ads[id]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ads } = await sync(entry('codekeeper'), {
      list: listPage(codekeeper.list, [chosen]),
      ads: { [id]: page },
    })
    const ad = read(ads[0]!, 'jazzhr-codekeeper')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('JazzHR completeness', () => {
  const [a, b, c] = [
    item(ckItems, 'Frontend Developer (React)'),
    item(ckItems, 'Back End Engineer'),
    item(ckItems, 'Full Stack Developer (Javascript)'),
  ] as [string, string, string]

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose page is gone, stores the others once and reports incomplete', async () => {
    const qa = item(ckItems, 'QA &amp; Verifications Engineer')
    const { ads, result, requests } = await sync(entry('codekeeper'), {
      list: listPage(codekeeper.list, [
        a,
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an entry built from a recorded one.
        builtItem(b, { title: '' }),
        c,
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): a repeat of a recorded entry.
        a,
        qa,
      ]),
      // The page of the QA ad answers 410, as JazzHR answers an ad gone.
      ads: {
        [itemId(a)]: codekeeper.ads[itemId(a)]!,
        [itemId(c)]: codekeeper.ads[itemId(c)]!,
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([itemId(a), itemId(c)])
    expect(requests).toEqual([
      listUrl('codekeeper'),
      adUrl(a),
      adUrl(c),
      adUrl(qa),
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

  it('CL-AC08: rejects an entry without an ad link without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an entry built from a recorded one.
    const unlinked = b.replace(/href="[^"]*"/, 'href="/apply"')
    const { ads, result, requests } = await sync(
      entry('codekeeper'),
      answer(unlinked, c),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([itemId(c)])
    expect(requests).toEqual([listUrl('codekeeper'), adUrl(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts a page answered with a server error after its retries, a redirect, or a page that is not an ad, as failed', async () => {
    let served = 0
    const qa = item(ckItems, 'QA &amp; Verifications Engineer')
    const { ads, result } = await sync(entry('codekeeper'), {
      list: listPage(codekeeper.list, [a, b, c, qa]),
      ads: {
        [itemId(a)]: codekeeper.ads[itemId(a)]!,
        [itemId(b)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [itemId(c)]: () =>
          new Response(null, {
            status: 302,
            headers: { location: listUrl('codekeeper') },
          }),
        // The page of an ad gone, answered with 200 instead of 410.
        // ASSUMPTION(oferty-pracy-amk.10/ASM-1): a response built from a
        // recorded one; JazzHR answered the recorded ad-gone page with 410.
        [itemId(qa)]: async () =>
          new Response(await recordedAdGone().text(), { status: 200 }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([itemId(a)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('3 failed to read'),
      diagnostics: { failed: 3, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as JazzHR writes a company without ads, is complete (ASSUMPTION(oferty-pracy-amk.10/ASM-2))', async () => {
    expect(recordedEmptyList()).toContain(
      'There are no open positions at this time.',
    )
    expect(listItems(recordedEmptyList())).toEqual([])
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2): this page is the empty list.
    const { ads, result, requests } = await sync(
      entry('careers'),
      () => new Response(recordedEmptyList()),
    )
    expect(ads).toEqual([])
    expect(requests).toEqual([listUrl('careers')])
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2)
    expect(result.complete).toBe(true)
  })

  it('CL-AC09: a job list holding no entries is an empty list too (ASSUMPTION(oferty-pracy-amk.10/ASM-2))', async () => {
    // ASSUMPTION(oferty-pracy-amk.10/ASM-1): a list page built from a recorded
    // one with every entry left out.
    const { ads, result } = await sync(entry('codekeeper'), answer())
    expect(ads).toEqual([])
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2): a job list without entries is the
    // empty list.
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing list, answered by a redirect to the page for job seekers, fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-company'), recordedMissingList),
    ).rejects.toThrow(new ConnectorError(jazzHrListNotFound))
    expect(jazzHrListNotFound).toMatch(/not found/)
  })

  it('a redirect to the same address, or without a readable target, is an unexpected status, not a missing list', async () => {
    for (const headers of [
      { location: '/apply/' },
      {},
      { location: 'http://[' },
    ] as Record<string, string>[])
      await expect(
        sync(
          entry('codekeeper'),
          () => new Response(null, { status: 301, headers }),
        ),
      ).rejects.toThrow(new ConnectorError('JazzHR HTTP 301'))
  })

  it('a page without the job list, as JazzHR answers an account no longer active, is an unexpected shape (ASSUMPTION(oferty-pracy-amk.10/ASM-2))', async () => {
    // ASSUMPTION(oferty-pracy-amk.10/ASM-2): a page without a `jobs-list`
    // element is not a list page.
    for (const page of [recordedInactiveAccount(), '<html></html>', ''])
      await expect(
        sync(entry('codekeeper'), () => new Response(page)),
      ).rejects.toThrow(
        new ConnectorError('JazzHR response has an unexpected shape'),
      )
    await expect(
      sync(entry('codekeeper'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('JazzHR HTTP 403')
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
    const ids = [...skipped, ...kept].map(
      (_, i) => `Built${String(i).padStart(5, '0')}`,
    )
    const items = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.10/ASM-1): an entry built from a recorded one.
      builtItem(a, { id: ids[i]!, title }),
    )
    // ASSUMPTION(oferty-pracy-amk.10/ASM-1): each kept ad's page is a recorded
    // one with its title in the header.
    const pages = Object.fromEntries(
      kept.map((title, i) => [
        ids[skipped.length + i]!,
        codekeeper.ads[itemId(a)]!.replace(
          '<h2>Frontend Developer (React)</h2>',
          `<h2>${title}</h2>`,
        ),
      ]),
    )
    const { ads, result, requests } = await sync(entry('codekeeper'), {
      list: listPage(codekeeper.list, items),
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
    const connector = createJazzHrConnector(entry('codekeeper'), {
      fetch: jazzHrService({}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'jazzhr',
          company: 'digitalalchemylimited',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid JazzHR scope')
  })
})

describe('JazzHR failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createJazzHrConnector(entry('codekeeper'), {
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
    ).rejects.toThrow('JazzHR HTTP 503')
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
    const connector = createJazzHrConnector(entry('codekeeper'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('JazzHR response too large')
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
    const connector = createJazzHrConnector(entry('codekeeper'), {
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

  /** A sync of two Codekeeper ads where the page of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const [a, b] = ckItems as [string, string]
    const service = jazzHrService({ codekeeper: answer(a, b) })
    const requests: string[] = []
    const connector = createJazzHrConnector(entry('codekeeper'), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adUrl(a) ? readA() : service.fetch(input, init)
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
      new ConnectorError('JazzHR network error or timeout after retry'),
    )
    // The list, then three attempts of the first page; no further ad is read.
    expect(requests).toEqual([
      listUrl('codekeeper'),
      ...Array(3).fill(adUrl(a)),
    ])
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
    await expect(fetched).rejects.toThrow('JazzHR response too large')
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
