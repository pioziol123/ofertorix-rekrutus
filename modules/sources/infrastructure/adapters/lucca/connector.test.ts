import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtItem,
  idOf,
  itemsOf,
  listPage,
  luccaService,
  recordedAdNotFound,
  recordedCompany,
  recordedMissingList,
  titleOf,
  type CompanyAnswer,
} from '../../../../../tests/fixtures/lucca/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type LuccaCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import {
  ConnectorError,
  RetryDeferredError,
  type ConnectorAd,
} from '../connector.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createLuccaConnector, luccaListNotFound } from './connector.ts'
import { publicationDate } from './translate.ts'

const entry = (
  changes: Partial<LuccaCompanySource> = {},
): LuccaCompanySource => ({
  service: 'lucca',
  company: 'tremau',
  companyName: 'Tremau',
  enabled: true,
  ...changes,
})

async function sync(list: LuccaCompanySource, answer: CompanyAnswer) {
  const service = luccaService({ [list.company]: answer })
  const connector = createLuccaConnector(list, {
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
    first_seen_at: '2026-12-06T10:00:00Z',
    last_seen_at: '2026-12-06T10:00:00Z',
    availability: 'available',
  })

const board = 'https://jobs.world.luccasoftware.com'
const listUrl = (company: string) => `${board}/${company}`

const tremau = recordedCompany('tremau')
const items = itemsOf(tremau.list)
const byTitle = (title: string) => items.find((i) => titleOf(i) === title)!

/** Remote working, contract "Internship | 4 months", "On 11/19/2026". */
const intern = byTitle('Online Safety Data & Analytics Intern')
/** Remote working, no contract tag, "On 11/2/2026". */
const sre = byTitle('Security & SRE Engineer (AppSec / Cloud / Kubernetes)')
/** Remote working, no contract tag, "On 10/21/2026". */
const advisory = byTitle('Advisory Principal')
/** Tremau's spontaneous application, which is not a job ad. */
const spontaneous = byTitle('Please send us your CV - Spontaneous Application')

/** A list page of recorded Tremau entries with their recorded pages. */
const answer = (...chosen: string[]): CompanyAnswer => ({
  list: chosen,
  ads: tremau.ads,
})

describe('the source catalogue of the Lucca company list', () => {
  it('LC-AC01: holds the list of LC-R01 as "Tremau · Lucca", enabled and without a filter', async () => {
    const id = 'lucca-tremau'
    const connector = sourceConnectors.get(id)
    expect(sourceName(id)).toBe('Tremau · Lucca')
    expect(connector.enabled()).toBe(true)
    // Without a filter: the scope names the company only.
    expect(connector.scopeParameters()).toEqual({
      service: 'lucca',
      company: 'tremau',
      adapterVersion: 1,
    })
    const list = companySources.find(
      (e): e is LuccaCompanySource => e.service === 'lucca',
    )!
    expect(list).toEqual({
      service: 'lucca',
      company: 'tremau',
      companyName: 'Tremau',
      enabled: true,
    })
    const { requests } = await sync(list, tremau)
    expect(requests[0]).toBe(listUrl('tremau'))
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('lucca-')),
    ).toEqual([id])
  })

  it('CL-AC01: knows the Lucca list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((l) => l.service === 'lucca')
    expect(lists).toHaveLength(1)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`lucca-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Lucca`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a company added as one entry of the list is known by its id and display name and synced', async () => {
    const lucca = recordedCompany('lucca')
    const added: LuccaCompanySource = {
      service: 'lucca',
      company: 'lucca',
      companyName: 'Lucca',
      enabled: true,
    }
    const service = luccaService({ lucca })
    const [connector] = createCompanyListConnectors([added], {
      fetch: service.fetch,
    })
    expect(connector!.name).toBe('lucca-lucca')
    expect(companySourceName(added)).toBe('Lucca · Lucca')
    const ads: ConnectorAd[] = []
    const result = await connector!.fetch(
      connector!.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, skipped: 1, stored: 3 },
    })
    // Its fourth entry, "Candidature spontanée", is not a job ad.
    expect(ads.map((ad) => ad.externalId)).toEqual(
      itemsOf(lucca.list)
        .slice(0, 3)
        .map((item) => idOf(item)),
    )
    expect(service.requests[0]).toBe(listUrl('lucca'))
    expect(ads.every((ad) => ad.content.company === 'Lucca')).toBe(true)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('lucca-tremau')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Lucca read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', () => {
    const connector = createLuccaConnector(entry())
    const panel = connector.scopeParameters(panelScopeRequest('lucca-tremau'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('LC-R03: reads the recorded list page once and the page of each of its three job ads once, not the spontaneous application, and stores them, complete', async () => {
    expect(items).toHaveLength(4)
    const { ads, result, requests } = await sync(entry(), tremau)
    expect(requests).toEqual([
      listUrl('tremau'),
      ...[intern, sre, advisory].map(
        (item) => `${board}${/href="([^"]*)"/.exec(item)![1]}`,
      ),
    ])
    expect(requests.some((r) => r.includes(idOf(spontaneous)))).toBe(false)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      [intern, sre, advisory].map(idOf),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, skipped: 1, stored: 3, failed: 0 },
    })
  })
})

describe('Lucca ad content', () => {
  async function readAd(item: string, list = entry(), ads = tremau.ads) {
    const { ads: stored } = await sync(list, { list: [item], ads })
    expect(stored).toHaveLength(1)
    return { ad: read(stored[0]!, companySourceId(list)), stored: stored[0]! }
  }

  it('LC-AC02: gives each field of LC-R02 of a recorded remote ad through the read of current ads, and neither reads nor stores the spontaneous application', async () => {
    const { ads, requests } = await sync(entry(), answer(intern, spontaneous))
    expect(requests).toHaveLength(2)
    expect(ads).toHaveLength(1)
    const stored = ads[0]!
    const ad = read(stored, 'lucca-tremau')
    expect(ad).toMatchObject({
      id: '4dc88a10-7393-4a63-9e8a-aa6dd3f5e1e6',
      title: 'Online Safety Data & Analytics Intern',
      company: 'Tremau',
      source: 'Tremau · Lucca',
      url: 'https://jobs.world.luccasoftware.com/tremau/online-safety-data--analytics-intern-4dc88a10-7393-4a63-9e8a-aa6dd3f5e1e6',
      locations: ['Paris, Île-De-France, France'],
      mode: 'remote',
      hours: 'Internship | 4 months',
      seniority: null,
      published: '2026-11-19T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    expect(stored.content).toMatchObject({
      isRemote: true,
      isHybrid: false,
      experienceLevel: null,
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(stored.validTo).toBeNull()
    // The description with its three parts, each after the heading the
    // page shows for it, as readable text.
    const description = stored.content.description as string
    const parts = description.split('\n\n')
    expect(parts.map((part) => part.split('\n')[0])).toEqual([
      'Job description',
      'Profile required',
      'Company description',
    ])
    expect(description).toContain("<p><b><strong>Who We're Looking For")
    expect(ad.description).toMatch(/^Job description/)
    expect(ad.description).toContain('The Role')
    expect(ad.description).toContain("Who We're Looking For")
    expect(ad.description).toContain('Tremau is a Trust & Safety solutions')
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  it('LC-AC02: reads the publication date as month/day/year and leaves the working time unknown without a contract tag', async () => {
    const { ad } = await readAd(sre)
    expect(ad).toMatchObject({
      title: 'Security & SRE Engineer (AppSec / Cloud / Kubernetes)',
      published: '2026-11-02T00:00:00.000Z',
      hours: null,
      mode: 'remote',
    })
    const { ad: other } = await readAd(advisory)
    expect(other.published).toBe('2026-10-21T00:00:00.000Z')
  })

  it('LC-AC02: leaves the work mode unknown for recorded ad pages with another wording than "Remote working"', async () => {
    const lucca = recordedCompany('lucca')
    const { ads } = await sync(entry({ company: 'lucca' }), lucca)
    expect(
      ads.map((ad) => [
        (ad.content.sourceRecord as { page: { remoteWork: string } }).page
          .remoteWork,
        ad.content.isRemote,
        ad.content.isHybrid,
      ]),
    ).toEqual([
      ['Télétravail', null, null],
      ['Télétravail partiel', null, null],
      ['Présentiel', null, null],
    ])
    for (const ad of ads) expect(read(ad, 'lucca-lucca').mode).toBeNull()
  })

  it('LC-AC02: leaves the work mode unknown for an ad page and a list entry giving no remote work', async () => {
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): a list entry and an ad page
    // built from recorded ones without their remote-work tag; every
    // recorded Tremau ad says "Remote working".
    const item = sre.replace(
      /<span class="tag palette-orchid">[^<]*<\/span>/,
      '',
    )
    const { ad, stored } = await readAd(item, entry(), {
      [idOf(sre)]: builtAdPage(tremau.ads[idOf(sre)]!, {
        withoutRemoteWork: true,
      }),
    })
    expect(ad.mode).toBeNull()
    expect(stored.content).toMatchObject({ isRemote: null, isHybrid: null })
  })

  it('LC-AC02: leaves the salary unknown although a page shows a salary tag, and leaves the publication date unknown when it is not "On M/D/YYYY"', async () => {
    const lucca = recordedCompany('lucca')
    const { ads } = await sync(entry({ company: 'lucca' }), lucca)
    const platform = ads.find(
      (ad) => ad.content.title === 'Platform Engineer .NET',
    )!
    expect(tremau.ads).not.toHaveProperty(platform.externalId)
    expect(lucca.ads[platform.externalId]).toContain('46K - 69K')
    expect(platform.content).toMatchObject({
      salaries: [],
      contractTime: 'CDI',
      validFrom: null,
      locations: ['Nantes, Pays De La Loire, France'],
    })
    expect(publicationDate('Le 25/11/2026')).toBeNull()
    expect(publicationDate('On 11/19/2026')).toBe('2026-11-19T00:00:00.000Z')
    expect(publicationDate('On 2/30/2026')).toBeNull()
    expect(publicationDate('On 13/1/2026')).toBeNull()
  })

  it('LC-AC02: leaves an empty part out of the description with its heading', async () => {
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an ad page built from a
    // recorded one with its expected profile emptied.
    const { stored } = await readAd(advisory, entry(), {
      [idOf(advisory)]: builtAdPage(tremau.ads[idOf(advisory)]!, {
        withoutExpectedProfile: true,
      }),
    })
    const description = stored.content.description as string
    expect(description.split('\n\n').map((p) => p.split('\n')[0])).toEqual([
      'Job description',
      'Company description',
    ])
  })

  it('keeps the fields read from the list entry and the ad page as the original record, not the HTML pages', async () => {
    const { stored } = await readAd(intern)
    expect(stored.content.sourceRecord).toEqual({
      listing: {
        id: '4dc88a10-7393-4a63-9e8a-aa6dd3f5e1e6',
        link: 'https://jobs.world.luccasoftware.com/tremau/online-safety-data--analytics-intern-4dc88a10-7393-4a63-9e8a-aa6dd3f5e1e6',
        title: 'Online Safety Data & Analytics Intern',
        time: 'Thursday, November 19, 2026',
        location: 'Paris, Île-De-France, France',
        contract: 'Internship | 4 months',
        remoteWork: 'Remote working',
      },
      page: expect.objectContaining({
        title: 'Online Safety Data & Analytics Intern',
        location: 'Paris, Île-De-France, France',
        remoteWork: 'Remote working',
        publicationDate: 'On 11/19/2026',
        description: expect.objectContaining({ heading: 'Job description' }),
        expectedProfile: expect.objectContaining({
          heading: 'Profile required',
        }),
        companyDescription: expect.objectContaining({
          heading: 'Company description',
        }),
      }),
    })
    expect(JSON.stringify(stored.content.sourceRecord)).not.toContain('<html')
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is LuccaCompanySource => e.service === 'lucca',
    )!
    const { ad } = await readAd(sre, list)
    expect(ad.company).toBe('Tremau')
    expect(ad.source).toBe('Tremau · Lucca')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an ad page built from a
    // recorded one; no recorded Lucca ad states the limit in words.
    const page = builtAdPage(tremau.ads[idOf(sre)]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ad } = await readAd(sre, entry(), { [idOf(sre)]: page })
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Lucca completeness', () => {
  it("LC-R03: an ad page answered with Lucca's 404 skips that ad, stores the others, and the sync is incomplete", async () => {
    const { ads, result, requests } = await sync(entry(), {
      list: [intern, sre, advisory],
      ads: { ...tremau.ads, [idOf(sre)]: recordedAdNotFound },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual([intern, advisory].map(idOf))
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('LC-R03: an ad page without its title is a failed read', async () => {
    const { ads, result } = await sync(entry(), {
      list: [intern, sre],
      ads: {
        ...tremau.ads,
        // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an ad page built from a
        // recorded one without its title element.
        [idOf(intern)]: builtAdPage(tremau.ads[idOf(intern)]!, {
          withoutTitle: true,
        }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(sre)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result, requests } = await sync(entry(), {
      list: [
        intern,
        // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an entry built from a
        // recorded one without its title.
        builtItem(sre, { withoutTitle: true }),
        advisory,
        // ASSUMPTION(oferty-pracy-amk.20/ASM-1): a repeat of a recorded entry.
        intern,
        // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an entry built from a
        // recorded one with another UUID, whose page Lucca answers with 404.
        builtItem(sre, { id: '00000000-0000-4000-8000-000000000001' }),
      ],
      ads: tremau.ads,
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([intern, advisory].map(idOf))
    expect(requests).toHaveLength(1 + 3)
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

  it('CL-AC08: rejects an entry without a link without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): an entry built from a recorded
    // one without its link.
    const { ads, result, requests } = await sync(
      entry(),
      answer(builtItem(intern, { withoutLink: true }), sre),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(sre)])
    expect(requests).toHaveLength(2)
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with a redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync(entry(), {
      list: [intern, sre, advisory],
      ads: {
        [idOf(intern)]: tremau.ads[idOf(intern)]!,
        [idOf(sre)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [idOf(advisory)]: () =>
          new Response(null, { status: 302, headers: { location: '/' } }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(intern)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC09: a list page whose list holds no entries is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): Tremau's recorded list page
    // with every entry left out; no Lucca company without ads was seen.
    const empty = listPage([])
    expect(itemsOf(empty)).toEqual([])
    expect(empty).toContain('jobBoard-offers-list')
    const { ads, result, requests } = await sync(entry(), {
      list: empty,
      ads: {},
    })
    expect(ads).toEqual([])
    expect(requests).toEqual([listUrl('tremau')])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it("CL-AC10: a missing list, answered with Lucca's 404 page, fails with a message that the list was not found", async () => {
    const response = recordedMissingList()
    expect(response.status).toBe(404)
    await expect(sync(entry(), () => response)).rejects.toThrow(
      new ConnectorError(luccaListNotFound),
    )
    expect(luccaListNotFound).toMatch(/not found/)
    // A company the board does not know, answered with that page; no ad
    // is handed over.
    const service = luccaService({})
    const connector = createLuccaConnector(
      entry({ company: 'no-such-company-xyz' }),
      { fetch: service.fetch },
    )
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(luccaListNotFound))
    expect(service.requests).toEqual([listUrl('no-such-company-xyz')])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('a 200 page without the list, or another status, fails the sync', async () => {
    for (const body of [
      // ASSUMPTION(oferty-pracy-amk.20/ASM-1): Tremau's recorded page
      // without its list.
      tremau.list.replace(/<ul class="jobBoard-offers-list[\s\S]*<\/ul>/, ''),
      '',
    ])
      await expect(sync(entry(), () => new Response(body))).rejects.toThrow(
        new ConnectorError('Lucca page has an unexpected shape'),
      )
    for (const status of [301, 403, 410])
      await expect(
        sync(entry(), () => new Response(null, { status })),
      ).rejects.toThrow(new ConnectorError(`Lucca HTTP ${status}`))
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
    const ids = all.map(
      (_, i) =>
        `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
    )
    // ASSUMPTION(oferty-pracy-amk.20/ASM-1): entries built from a recorded
    // one with the titles of CL-AC13 and new UUIDs, each kept ad's page the
    // recorded page with the entry's title.
    const list = all.map((title, i) => builtItem(sre, { id: ids[i]!, title }))
    const pages = Object.fromEntries(
      all.map((title, i) => [
        ids[i]!,
        builtAdPage(tremau.ads[idOf(sre)]!, { title }),
      ]),
    )
    const { ads, result, requests } = await sync(entry(), { list, ads: pages })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createLuccaConnector(entry(), {
      fetch: luccaService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'lucca', company: 'other', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Lucca scope')
  })

  it('refuses a company identifier that is not a path segment of the board', async () => {
    const connector = createLuccaConnector(entry({ company: '../x' }), {
      fetch: luccaService({}).fetch,
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Lucca company identifier')
  })
})

describe('Lucca failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createLuccaConnector(entry(), {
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
    ).rejects.toThrow('Lucca HTTP 503')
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
    const connector = createLuccaConnector(entry(), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Lucca response too large')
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
    const connector = createLuccaConnector(entry(), {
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

  /** A sync of two Tremau ads where the page of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const service = luccaService({ tremau: answer(intern, sre) })
    const requests: string[] = []
    const connector = createLuccaConnector(entry(), {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input).endsWith(idOf(intern))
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
      new ConnectorError('Lucca network error or timeout after retry'),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => {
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
    await expect(large.fetched).rejects.toThrow('Lucca response too large')
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })
})
