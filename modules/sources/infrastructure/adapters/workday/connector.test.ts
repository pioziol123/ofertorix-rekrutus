import { describe, expect, it, vi } from 'vitest'
import {
  builtPosting,
  builtRead,
  recordedAdNotFound,
  recordedList,
  recordedPages,
  recordedSiteNotFound,
  recordedTenantNotFound,
  workdayService,
  type AdRead,
  type CompanyAnswer,
  type Posting,
} from '../../../../../tests/fixtures/workday/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type WorkdayCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { emptyFilterReason } from '../company-list/company-list.ts'
import {
  ConnectorError,
  RetryDeferredError,
  type ConnectorAd,
} from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createWorkdayConnector, workdayListNotFound } from './connector.ts'

const zendeskFilter = {
  jobFamilyGroup: [
    '5c7e2781e58b013cfae0600047618a63',
    '1815d3ad6904104bcf0cc0ab3f006a3b',
  ],
}

const entry = (
  company: string,
  changes: Partial<WorkdayCompanySource> = {},
): WorkdayCompanySource => ({
  service: 'workday',
  company,
  companyName: company,
  host: `${company}.wd1`,
  site: 'careers',
  enabled: true,
  ...changes,
})

const catalogueEntry = (company: string) =>
  companySources.find(
    (e): e is WorkdayCompanySource =>
      e.service === 'workday' && e.company === company,
  )!

async function sync(
  list: WorkdayCompanySource,
  answer: CompanyAnswer,
  scopeRequest?: unknown,
) {
  const service = workdayService({ [list.company]: answer })
  const connector = createWorkdayConnector(list, {
    fetch: service.fetch,
    sleep: async () => {},
  })
  const ads: ConnectorAd[] = []
  const result = await connector.fetch(
    connector.scopeParameters(scopeRequest),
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

const site = (list: WorkdayCompanySource) =>
  `https://${list.host}.myworkdayjobs.com/wday/cxs/${list.company}/${list.site}`
const listRequest = (
  list: WorkdayCompanySource,
  offset: number,
  appliedFacets: unknown = {},
) => ({
  url: `${site(list)}/jobs`,
  method: 'POST',
  body: { limit: 20, offset, searchText: '', appliedFacets },
})
const adRequest = (list: WorkdayCompanySource, path: string) => ({
  url: `${site(list)}${path}`,
  method: 'GET',
})

const postman = recordedList('postman')
const [a, b, c] = postman.postings as [Posting, Posting, Posting]
/** A list of the given recorded entries of Postman with their reads. */
const answer = (...postings: Posting[]): CompanyAnswer => ({
  postings,
  reads: postman.reads,
})
const idOf = (posting: Posting) =>
  postman.reads[posting.externalPath]!.jobPostingInfo.id as string

/** The company lists of WD-R01: tenant, company name, host and site. */
const workdayLists = [
  ['zendesk', 'Zendesk', 'zendesk.wd1', 'zendesk'],
  ['semrush', 'Semrush', 'semrush.wd5', 'semrushcareers'],
  ['postman', 'Postman', 'postman.wd108', 'careers'],
] as const

describe('the source catalogue of Workday company lists', () => {
  it('WD-AC01: holds the three lists of WD-R01, each enabled and read from its host and site, with the filter of WD-R03 on Zendesk only', async () => {
    for (const [company, name, host, siteName] of workdayLists) {
      const id = `workday-${company}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${name} · Workday`)
      expect(connector.enabled(), id).toBe(true)
      const list = catalogueEntry(company)
      expect(list).toMatchObject({ host, site: siteName })
      // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an empty list, as the design
      // describes it; no recorded Workday list was empty.
      const { requests } = await sync(list, { postings: [], reads: {} })
      expect(requests).toEqual([
        {
          url: `https://${host}.myworkdayjobs.com/wday/cxs/${company}/${siteName}/jobs`,
          method: 'POST',
          body: {
            limit: 20,
            offset: 0,
            searchText: '',
            appliedFacets: company === 'zendesk' ? zendeskFilter : {},
          },
        },
      ])
    }
    expect(catalogueEntry('zendesk').filter).toEqual(zendeskFilter)
    expect(catalogueEntry('semrush').filter).toBeUndefined()
    expect(catalogueEntry('postman').filter).toBeUndefined()
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('workday-')),
    ).toEqual(['workday-zendesk', 'workday-semrush', 'workday-postman'])
    expect(workdayLists.map(([c]) => sourceName(`workday-${c}`))).toEqual([
      'Zendesk · Workday',
      'Semrush · Workday',
      'Postman · Workday',
    ])
  })

  it('CL-AC01: knows every Workday list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'workday')
    expect(lists).toHaveLength(3)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`workday-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Workday`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [company] of workdayLists) {
      const connector = sourceConnectors.get(`workday-${company}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Workday read', () => {
  it('CL-AC04: every sync of a list is the same scope whatever the request carries', () => {
    for (const [company] of workdayLists) {
      const connector = sourceConnectors.get(`workday-${company}`)
      const plain = hash(connector.scopeParameters())
      expect(
        hash(
          connector.scopeParameters(panelScopeRequest(`workday-${company}`)),
        ),
      ).toBe(plain)
      expect(
        hash(
          connector.scopeParameters({ technology: 'PHP', seniority: 'senior' }),
        ),
      ).toBe(plain)
    }
    expect(sourceConnectors.get('workday-zendesk').scopeParameters()).toEqual(
      expect.objectContaining({ filter: zendeskFilter }),
    )
  })

  it("WD-AC03: a sync of Zendesk's recorded list, under the panel's scope and under none, sends its one list request with the two job family groups and stores its 13 ads, complete", async () => {
    const zendesk = catalogueEntry('zendesk')
    const recorded = recordedList('zendesk')
    expect(recorded.total).toBe(13)
    for (const scope of [panelScopeRequest('workday-zendesk'), undefined]) {
      const { requests, ads, result } = await sync(
        zendesk,
        {
          postings: [],
          pages: recordedPages('zendesk'),
          reads: recorded.reads,
        },
        scope,
      )
      expect(requests).toEqual([
        listRequest(zendesk, 0, zendeskFilter),
        ...recorded.postings.map((p) => adRequest(zendesk, p.externalPath)),
      ])
      expect(ads.map((ad) => ad.content.title)).toEqual(
        recorded.postings.map((p) => p.title),
      )
      expect(result).toMatchObject({
        complete: true,
        diagnostics: { stored: 13, total: 13, pages: 1 },
      })
    }
  })

  it("WD-AC03: every list request of a Zendesk sync carries the two job family groups, also on a later page, under the panel's scope and under none", async () => {
    const zendesk = catalogueEntry('zendesk')
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): Postman's recorded entries stand
    // for a filtered list of 25 ads, read in two pages.
    const postings = postman.postings.slice(0, 25)
    const reads = postman.reads
    for (const scope of [
      panelScopeRequest('workday-zendesk'),
      { technology: 'PHP', seniority: 'senior' },
      undefined,
    ]) {
      const { requests, ads, result } = await sync(
        zendesk,
        { postings, reads },
        scope,
      )
      const lists = requests.filter((r) => r.method === 'POST')
      expect(lists).toEqual([
        listRequest(zendesk, 0, zendeskFilter),
        listRequest(zendesk, 20, zendeskFilter),
      ])
      expect(ads).toHaveLength(25)
      expect(result.complete).toBe(true)
    }
  })

  it('WD-AC03: no request of a Semrush or Postman sync carries a filter', async () => {
    for (const company of ['semrush', 'postman'] as const) {
      const list = catalogueEntry(company)
      const recorded = recordedList(company)
      const { requests } = await sync(
        list,
        { postings: [], pages: recordedPages(company), reads: recorded.reads },
        panelScopeRequest(`workday-${company}`),
      )
      const lists = requests.filter((r) => r.method === 'POST')
      expect(lists).toEqual(
        company === 'semrush'
          ? [listRequest(list, 0)]
          : [
              listRequest(list, 0),
              listRequest(list, 20),
              listRequest(list, 40),
            ],
      )
      for (const request of requests.filter((r) => r.method === 'GET'))
        expect(request).not.toHaveProperty('body')
    }
  })

  it("CL-R13, WD-R05: Semrush's recorded list skips its talent pool without reading it and stores its three ads, complete", async () => {
    const list = catalogueEntry('semrush')
    const recorded = recordedList('semrush')
    const pool = recorded.postings.find(
      (p) => p.title === 'Join Our Talent Pool',
    )!
    expect(pool).toBeDefined()
    const { ads, result, requests } = await sync(list, {
      postings: [],
      pages: recordedPages('semrush'),
      reads: recorded.reads,
    })
    expect(requests).toEqual([
      listRequest(list, 0),
      ...recorded.postings
        .filter((p) => p !== pool)
        .map((p) => adRequest(list, p.externalPath)),
    ])
    expect(ads.map((ad) => ad.content.title)).toEqual([
      'Enterprise Solutions Consultant - French Speaking',
      'Global Head of Product Marketing PLG (Marketing Team)',
      'Technical Support Specialist (Technical Support Team)',
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 4, skipped: 1, stored: 3 },
    })
  })

  it("reads Postman's recorded list in its three pages, then each of its 49 ads once, and stores them complete", async () => {
    const list = catalogueEntry('postman')
    const pages = recordedPages('postman')
    expect(Object.keys(pages).sort()).toEqual(['0', '20', '40', '60'])
    expect(postman.total).toBe(49)
    expect(postman.postings).toHaveLength(49)
    const { ads, result, requests } = await sync(list, {
      postings: [],
      pages,
      reads: postman.reads,
    })
    expect(requests).toEqual([
      listRequest(list, 0),
      listRequest(list, 20),
      listRequest(list, 40),
      ...postman.postings.map((p) => adRequest(list, p.externalPath)),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(postman.postings.map(idOf))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 49, stored: 49, total: 49, pages: 3 },
    })
  })

  it('WD-AC04: a list of 45 whose fourth page repeats the first stores the 45 ads once after reading three pages, complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): 45 of Postman's recorded entries
    // with a total of 45; past the end the page repeats the first.
    const postings = postman.postings.slice(0, 45)
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings,
      reads: postman.reads,
    })
    const lists = requests.filter((r) => r.method === 'POST')
    expect(lists).toEqual([
      listRequest(list, 0),
      listRequest(list, 20),
      listRequest(list, 40),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(postings.map(idOf))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 45, stored: 45, duplicated: 0, pages: 3 },
    })
    // The fourth page, had it been read, would repeat the first.
    const service = workdayService({ postman: { postings, reads: {} } })
    const fourth = await service.fetch(`${site(list)}/jobs`, {
      method: 'POST',
      body: JSON.stringify({ limit: 20, offset: 60 }),
    })
    expect(
      ((await fourth.json()) as { jobPostings: Posting[] }).jobPostings,
    ).toEqual(postings.slice(0, 20))
  })

  it('WD-AC04: an ad of an earlier page repeated on a later one is stored once, every other ad is stored once, and the sync is incomplete', async () => {
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): 45 recorded entries of Postman,
    // the 30th replaced by a repeat of the 5th, with a total of 45.
    const postings = postman.postings.slice(0, 45)
    const repeated = postings[4]!
    const dropped = postings[29]!
    postings[29] = repeated
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings,
      reads: postman.reads,
    })
    // ASSUMPTION(oferty-pracy-amk.8/ASM-2): 44 distinct ads never reach the
    // total of 45, so the reading ends where the next page would start past
    // the total, instead of reading the first page again without end.
    expect(requests.filter((r) => r.method === 'POST')).toEqual([
      listRequest(list, 0),
      listRequest(list, 20),
      listRequest(list, 40),
    ])
    const stored = ads.map((ad) => ad.externalId)
    expect(new Set(stored).size).toBe(stored.length)
    expect(stored).toHaveLength(44)
    expect(stored).toContain(idOf(repeated))
    expect(stored).not.toContain(idOf(dropped))
    // The repeated ad is read once.
    expect(
      requests.filter((r) => r.url.endsWith(repeated.externalPath)),
    ).toHaveLength(1)
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 repeated'),
      diagnostics: { duplicated: 1, stored: 44, total: 45, pages: 3 },
    })
  })

  it('a page without ads before the total is reached ends the reading, and the sync is incomplete', async () => {
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings: postman.postings.slice(0, 20),
      // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a total above the entries given.
      total: 30,
      pages: { 20: { total: 0, jobPostings: [] } },
      reads: postman.reads,
    })
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(2)
    expect(ads).toHaveLength(20)
    expect(result).toMatchObject({
      complete: false,
      reason: 'Workday listed 20 of 30 ads; availability unchanged',
    })
  })
})

describe('Workday ad content', () => {
  async function readAd(
    posting: Posting,
    adRead: AdRead = postman.reads[posting.externalPath]!,
    list = entry('postman', { companyName: 'Postman' }),
  ) {
    const { ads } = await sync(list, {
      postings: [posting],
      reads: { [posting.externalPath]: adRead },
    })
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('WD-AC02: gives each field of WD-R02 of a recorded ad through the read of current ads', async () => {
    const info = postman.reads[a.externalPath]!.jobPostingInfo
    expect(info).not.toHaveProperty('remoteType')
    expect(info).not.toHaveProperty('endDate')
    const ad = await readAd(a)
    expect(ad).toMatchObject({
      id: info.id,
      title: info.title,
      company: 'Postman',
      source: 'Postman · Workday',
      url: info.externalUrl,
      locations: [info.location],
      mode: null,
      hours: 'Full time',
      published: `${info.startDate as string}T00:00:00.000Z`,
      validTo: null,
      seniority: null,
      salaries: [],
    })
    expect(info.externalUrl).toMatch(
      /^https:\/\/postman\.wd108\.myworkdayjobs\.com\/careers\/job\//,
    )
    expect(ad.description.length).toBeGreaterThan(100)
    expect(ad.description).not.toMatch(/<[a-z/]/)
  })

  const zendesk = recordedList('zendesk')
  const zendeskAd = (title: string) =>
    zendesk.postings.find((p) => p.title === title)!

  it.each([
    ['Hybrid', 'Principal IAM Engineer', 'hybrid'],
    ['Fully Flexible', 'Senior Backend Engineer', 'remote'],
    [undefined, 'Senior Software Engineer - AI Copilot (Backend)', null],
  ])(
    "WD-AC02: gives Zendesk's recorded work mode %s as %s",
    async (remoteType, title, mode) => {
      const posting = zendeskAd(title)
      const adRead = zendesk.reads[posting.externalPath]!
      expect(adRead.jobPostingInfo.remoteType).toBe(remoteType)
      const ad = await readAd(
        posting,
        adRead,
        entry('zendesk', { companyName: 'Zendesk' }),
      )
      expect(ad.mode).toBe(mode)
    },
  )

  it.each([
    ['Remote', 'remote'],
    ['In Office', 'office'],
    ['Flexible', null],
  ])('WD-AC02: gives the work mode %s as %s', async (remoteType, mode) => {
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built from a recorded
    // one with a label no recorded ad gives: Semrush's "Remote" and
    // Zendesk's "In Office" of 2026-11-27, and one the design does not name.
    const adRead = builtRead(postman.reads[a.externalPath]!, { remoteType })
    expect((await readAd(a, adRead)).mode).toBe(mode)
  })

  const recordedPosting = (path: string) =>
    postman.postings.find((p) => p.externalPath === path)!

  it('WD-AC02: gives the main location and every other one of a recorded ad', async () => {
    const posting = recordedPosting(
      '/job/Remote-DC-US/Key-Account-Director_JR1000072-1',
    )
    const ad = await readAd(posting)
    expect(ad.locations).toEqual(['Remote, DC, US', 'NYC, NY, US'])
    expect(ad.validTo).toBeNull()
  })

  it('WD-AC02: gives the expiry date of a recorded ad that has one', async () => {
    const posting = recordedPosting(
      '/job/NYC-NY-US/Engineering-Manager---Fern_JR1000130',
    )
    const ad = await readAd(posting)
    expect(ad).toMatchObject({
      title: 'Engineering Manager - Fern',
      locations: ['NYC, NY, US'],
      published: '2026-12-02T00:00:00.000Z',
      validTo: '2027-04-30T00:00:00.000Z',
    })
  })

  it('leaves empty and repeated locations out', async () => {
    const recorded = postman.reads[a.externalPath]!
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built from a recorded one.
    const adRead = builtRead(recorded, {
      additionalLocations: [
        'Remote, WA, US',
        ' ',
        'NYC, NY, US',
        'Bangalore, India',
      ],
      endDate: '2027-01-15',
    })
    const ad = await readAd(a, adRead)
    expect(ad.locations).toEqual([
      'NYC, NY, US',
      'Remote, WA, US',
      'Bangalore, India',
    ])
    expect(ad.validTo).toBe('2027-01-15T00:00:00.000Z')
  })

  it('stores the ad under the identifier of its read, with the list entry and the read as its original record', async () => {
    const { ads } = await sync(entry('postman'), answer(a))
    const info = postman.reads[a.externalPath]!.jobPostingInfo
    expect(ads[0]).toMatchObject({
      externalId: info.id,
      url: info.externalUrl,
      content: {
        jobOfferKey: info.id,
        sourceRecord: { listing: a, jobPostingInfo: info },
        skills: [],
        qualificationUnknown: [],
      },
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(a, undefined, catalogueEntry('postman'))
    expect(ad.company).toBe('Postman')
    expect(ad.source).toBe('Postman · Workday')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const recorded = postman.reads[b.externalPath]!
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built from a recorded one;
    // no recorded Workday ad states the limit in words.
    const adRead = builtRead(recorded, {
      remoteType: 'Remote',
      jobDescription: `<p>This is a remote role. Location: US Only.</p>${recorded.jobPostingInfo.jobDescription as string}`,
    })
    const ad = await readAd(b, adRead, catalogueEntry('postman'))
    expect(ad.description).toContain('Location: US Only')
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Workday completeness', () => {
  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const gone = postman.postings[3]!
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings: [
        a,
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an entry built from a recorded one.
        builtPosting(b, { title: undefined }),
        c,
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a repeat of a recorded entry.
        a,
        gone,
      ],
      total: 5,
      // The read of `gone` answers 404 S21, as Workday answers an unknown ad.
      reads: {
        [a.externalPath]: postman.reads[a.externalPath]!,
        [c.externalPath]: postman.reads[c.externalPath]!,
        [gone.externalPath]: recordedAdNotFound,
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(a), idOf(c)])
    expect(requests).toEqual([
      listRequest(list, 0),
      adRequest(list, a.externalPath),
      adRequest(list, c.externalPath),
      adRequest(list, gone.externalPath),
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

  it('CL-AC08: counts a read answered with a server error after its retries, or without the ad, as failed', async () => {
    let served = 0
    const { ads, result } = await sync(entry('postman'), {
      postings: [a, b, c],
      reads: {
        [a.externalPath]: postman.reads[a.externalPath]!,
        [b.externalPath]: () => {
          served++
          return new Response('', { status: 503 })
        },
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built without
        // `jobPostingInfo`; no recorded read lacks it.
        [c.externalPath]: () => Response.json({ userAuthenticated: false }),
      },
    })
    expect(served).toBe(3)
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(a)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC08: an entry without a path, or with one leading off the careers site, is not read', async () => {
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings: [
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): entries built from a recorded one.
        builtPosting(a, { externalPath: undefined }),
        builtPosting(b, { externalPath: '/job/../../../other/jobs' }),
        builtPosting(b, { externalPath: 'https://example.com/job/x' }),
        c,
      ],
      total: 4,
      reads: postman.reads,
    })
    expect(requests).toEqual([
      listRequest(list, 0),
      adRequest(list, c.externalPath),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, failed: 2, stored: 1 },
    })
  })

  it('WD-R04: counts only distinct paths against the total, so a list holding a skipped entry without a path is not whole', async () => {
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, {
      postings: [
        a,
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an entry built from a recorded one.
        builtPosting(b, {
          title: 'Join Our Talent Pool',
          externalPath: undefined,
        }),
        c,
      ],
      total: 3,
      reads: postman.reads,
    })
    expect(requests).toEqual([
      listRequest(list, 0),
      adRequest(list, a.externalPath),
      adRequest(list, c.externalPath),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(a), idOf(c)])
    expect(result).toMatchObject({
      complete: false,
      reason: 'Workday listed 2 of 3 ads; availability unchanged',
      diagnostics: { skipped: 1, rejected: 0, stored: 2 },
    })
  })

  it('CL-AC09: an empty list without a filter is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): Postman's recorded page past the
    // end, without ads, with the total 0 of an empty list.
    const empty = { ...recordedPages('postman')['60']!, total: 0 }
    expect(empty.jobPostings).toEqual([])
    const list = entry('postman')
    const { ads, result, requests } = await sync(list, () =>
      Response.json(empty),
    )
    expect(ads).toEqual([])
    expect(requests).toEqual([listRequest(list, 0)])
    expect(result.complete).toBe(true)
  })

  it("CL-AC09: Zendesk's filtered list answered empty is incomplete, with a reason that the filter matched nothing", async () => {
    // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an empty list, as the design
    // describes it; no recorded Workday list was empty.
    const { ads, result } = await sync(catalogueEntry('zendesk'), () =>
      Response.json({ total: 0, jobPostings: [] }),
    )
    expect(ads).toEqual([])
    expect(result).toMatchObject({ complete: false, reason: emptyFilterReason })
  })

  it('WD-AC05: an unknown careers site and an unknown tenant, as Workday answers them, fail with a message that the list was not found', async () => {
    expect(workdayListNotFound).toMatch(/not found/)
    await expect(sync(entry('postman'), recordedSiteNotFound)).rejects.toThrow(
      new ConnectorError(workdayListNotFound),
    )
    await expect(
      sync(entry('postman'), recordedTenantNotFound),
    ).rejects.toThrow(new ConnectorError(workdayListNotFound))
    const site = await recordedSiteNotFound().json()
    expect(site).toMatchObject({ errorCode: 'S21', httpStatus: 404 })
    const tenant = await recordedTenantNotFound().json()
    expect(tenant).toMatchObject({ httpStatus: 422 })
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
    const recorded = postman.reads[a.externalPath]!
    const postings = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.8/ASM-1): an entry built from a recorded one.
      builtPosting(a, { title, externalPath: `/job/Remote/Ad_JR${9000 + i}` }),
    )
    const reads = Object.fromEntries(
      postings.map((p, i) => [
        p.externalPath,
        // ASSUMPTION(oferty-pracy-amk.8/ASM-1): a read built from a recorded one.
        builtRead(recorded, { id: `ad-${i}`, title: p.title }),
      ]),
    )
    const { ads, result, requests } = await sync(entry('postman'), {
      postings,
      reads,
    })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status of the list', async () => {
    for (const body of [
      [],
      {},
      { jobPostings: [] },
      { total: '3', jobPostings: [] },
      { total: -1, jobPostings: [] },
      { total: 3, jobPostings: {} },
    ])
      await expect(
        sync(entry('postman'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Workday response has an unexpected shape'),
      )
    await expect(
      sync(entry('postman'), () => new Response('<html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('postman'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Workday HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createWorkdayConnector(catalogueEntry('zendesk'), {
      fetch: workdayService({}).fetch,
    })
    for (const parameters of [
      sourceConnectors.get('workday-semrush').scopeParameters(),
      { ...connector.scopeParameters(), filter: null },
      { ...connector.scopeParameters(), site: 'other' },
    ])
      await expect(
        connector.fetch(parameters, vi.fn(), new AbortController().signal),
      ).rejects.toThrow('Invalid Workday scope')
  })

  it('refuses a host that would leave Workday', async () => {
    await expect(
      sync(entry('postman', { host: 'evil.example/x' }), answer(a)),
    ).rejects.toThrow('Invalid Workday host')
  })
})

describe('Workday failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createWorkdayConnector(entry('postman'), {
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
    ).rejects.toThrow('Workday HTTP 503')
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
    const connector = createWorkdayConnector(entry('postman'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Workday response too large')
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
    const connector = createWorkdayConnector(entry('postman'), {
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

  /** A sync of Postman's a and b where the read of a is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const list = entry('postman')
    const service = workdayService({ postman: answer(a, b) })
    const requests: string[] = []
    const connector = createWorkdayConnector(list, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === adRequest(list, a.externalPath).url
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
    return { fetched, onBatch, requests, list }
  }

  it('ends the fetch when a read of an ad gets no answer on any attempt', async () => {
    const { fetched, onBatch, requests, list } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError('Workday network error or timeout after retry'),
    )
    expect(requests).toEqual([
      listRequest(list, 0).url,
      ...Array(3).fill(adRequest(list, a.externalPath).url),
    ])
    expect(onBatch).not.toHaveBeenCalled()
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
