import { describe, expect, it, vi } from 'vitest'
import {
  builtJob,
  builtRead,
  idOf,
  jobsOf,
  listPage,
  outsideDigitalSite,
  pageWithData,
  pageWithoutData,
  recordedAnswers,
  recordedBuildId,
  recordedNotFound,
  titleOf,
  type Job,
  type SiteAnswer,
} from '../../../../../tests/fixtures/careers-outside-digital/recorded.ts'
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
  createOutsideDigitalCareersConnector,
  outsideDigitalLayoutChanged,
  outsideDigitalNotFound,
} from './connector.ts'

const outsideDigital = companySources.find(
  (e): e is CareersPageCompanySource =>
    e.service === 'careers' && e.company === 'outside-digital',
)!

const site = 'https://outside.digital'
const pageUrl = `${site}/career`
const readUrl = (job: Job, build = recordedBuildId) =>
  `${site}/_next/data/${build}/career/${idOf(job)}.json`

const recorded = recordedAnswers()
const jobs = jobsOf(recorded.list)
const byTitle = (title: string) => jobs.find((j) => titleOf(j) === title)!

/** Experience "2 years+", a description and three parts in `skills`. */
const sales = byTitle('Sales Development Representative')
/** Experience "3+ years", a city different from its full city. */
const head = byTitle('Head of Sales')
/** Experience empty. */
const backend = byTitle('Backend Developer (node.js)')
/** Experience null. */
const fullstack = byTitle('Fullstack Developer')
const marketing = byTitle('Marketing Specialist')

async function sync(answer: SiteAnswer | (() => SiteAnswer)) {
  const service = outsideDigitalSite(
    typeof answer === 'function' ? answer : () => answer,
  )
  const connector = createOutsideDigitalCareersConnector(outsideDigital, {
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

/** The recorded jobs given, with the recorded read of each ad. */
const answer = (...chosen: Job[]): SiteAnswer => ({
  list: chosen,
  ads: recorded.ads,
})

/** Reads a stored ad of the list through the projection of the ad read. */
const read = (ad: ConnectorAd) =>
  projectSourceAd({
    id: ad.externalId,
    source: 'careers-outside-digital',
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-06T10:00:00Z',
    last_seen_at: '2026-12-06T10:00:00Z',
    availability: 'available',
  })

async function readOne(job: Job, ads = recorded.ads) {
  const { ads: stored } = await sync({ list: [job], ads })
  expect(stored).toHaveLength(1)
  return { ad: read(stored[0]!), stored: stored[0]! }
}

const detailsOf = (job: Job) =>
  JSON.parse(recorded.ads[idOf(job)]!).pageProps.vacancyDetails as Record<
    string,
    unknown
  >

describe('the source catalogue: Outside Digital careers page', () => {
  it('CO-AC01: holds "Outside Digital · strona kariery" with the identifier careers-outside-digital, enabled', () => {
    expect(
      companySources.filter(
        (e) => e.service === 'careers' && e.company === 'outside-digital',
      ),
    ).toEqual([
      {
        service: 'careers',
        company: 'outside-digital',
        companyName: 'Outside Digital',
        enabled: true,
      },
    ])
    const id = 'careers-outside-digital'
    expect(companySourceId(outsideDigital)).toBe(id)
    expect(sourceName(id)).toBe('Outside Digital · strona kariery')
    expect(sourceConnectors.get(id).enabled()).toBe(true)
  })

  it('CL-AC01: knows the page by its id and display name, and no two sources share an id', () => {
    const id = companySourceId(outsideDigital)
    expect(id).not.toContain(',')
    expect(sourceConnectors.get(id).name).toBe(id)
    expect(sourceName(id)).toBe(companySourceName(outsideDigital))
    expect(sourceConnectors.names()).toContain(id)
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the page is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('careers-outside-digital')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Outside Digital careers page read', () => {
  it('CL-AC04: reads the whole page whatever scope the request carries', () => {
    const connector = createOutsideDigitalCareersConnector(outsideDigital)
    const panel = connector.scopeParameters(
      panelScopeRequest('careers-outside-digital'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(connector.scopeParameters()).toEqual({
      service: 'careers',
      company: 'outside-digital',
      adapterVersion: 1,
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('CO-R04, CO-R05: reads the recorded careers page once and each of its six ads once under its build number, and stores them, complete', async () => {
    expect(jobs).toHaveLength(6)
    const { ads, result, requests } = await sync({
      list: recorded.list,
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, ...jobs.map((job) => readUrl(job))])
    expect(ads.map((ad) => ad.externalId)).toEqual(jobs.map(idOf))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, stored: 6, failed: 0 },
    })
  })
})

describe('Outside Digital ad content', () => {
  it('CO-AC02: gives each field of CO-R03 of a recorded ad through the read of current ads', async () => {
    const { ad, stored } = await readOne(sales)
    expect(ad).toMatchObject({
      id: '3',
      title: 'Sales Development Representative',
      company: 'Outside Digital',
      source: 'Outside Digital · strona kariery',
      url: 'https://outside.digital/career/3',
      locations: ['USA, Los Angeles'],
      seniority: '2 years+',
      published: '2022-11-10T21:44:05.045Z',
      mode: null,
      hours: null,
      salaries: [],
      validTo: null,
    })
    expect(ad.description).toMatch(
      /^At Outside Digital, we are rebels and non-conformists/,
    )
    expect(ad.description).not.toMatch(/<[a-z/]/)
    expect(stored.content).toMatchObject({
      description: detailsOf(sales).description,
      isRemote: null,
      isHybrid: null,
      contractTime: null,
      experienceLevel: '2 years+',
      validFrom: '2022-11-10T21:44:05.045Z',
      validTo: null,
      salaries: [],
      skills: [],
      qualificationUnknown: [],
    })
    expect(stored.validTo).toBeNull()
  })

  it('CO-AC02: gives the experience level as the ad states it, and none when its field is empty or null', async () => {
    expect((await readOne(head)).ad.seniority).toBe('3+ years')
    expect((await readOne(backend)).ad.seniority).toBeNull()
    expect((await readOne(fullstack)).ad.seniority).toBeNull()
  })

  it('CO-R03: takes the city of the details, and the title of the list when the details give no name', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): reads built from recorded
    // ones without the name or the city; every recorded ad gives both.
    const { ad } = await readOne(head, {
      [idOf(head)]: builtRead(recorded.ads[idOf(head)]!, (d) => ({
        ...d,
        name: '',
        city: ' ',
      })),
    })
    expect(ad.title).toBe('Head of Sales')
    expect(ad.locations).toEqual(['San Diego, CA'])
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a job built from a recorded
    // one with another city on the list.
    const moved = await readOne(builtJob(head, { city: 'Somewhere' }))
    expect(moved.ad.locations).toEqual(['San Diego, CA'])
  })

  it('CO-R03: keeps the details as the original record, the skills and the category there only, and the description is the description field alone (ASSUMPTION(oferty-pracy-amk.30/ASM-3))', async () => {
    const { ad, stored } = await readOne(head)
    const details = detailsOf(head)
    expect(stored.content.sourceRecord).toEqual(details)
    expect(details.skills).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Qualifications' }),
      ]),
    )
    expect(stored.content.description).toBe(details.description)
    expect(ad.description).not.toContain('Qualifications')
    expect(ad.description).not.toContain('Minimum 3 years')
    expect(ad.skills).toEqual([])
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const { ad } = await readOne(marketing)
    expect(ad.company).toBe('Outside Digital')
    expect(ad.source).toBe('Outside Digital · strona kariery')
    expect(ad.remoteEligibility?.status).toBeDefined()
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a read built from a recorded
    // one; no recorded ad's description states the limit in words.
    const { ad } = await readOne(marketing, {
      [idOf(marketing)]: builtRead(recorded.ads[idOf(marketing)]!, (d) => ({
        ...d,
        description: `<p>This is a remote role. Location: US Only.</p>${String(d.description)}`,
      })),
    })
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Outside Digital reads under a changed build number (CO-AC05)', () => {
  /**
   * The careers page first gives an old build number, as before a site
   * update; every later read of it gives the recorded one, under which the
   * site answers the reads of ads.
   */
  // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page given first
  // with an old build number and then with `fresh`, as a site update would
  // give it; the reads under another build number than the recorded one
  // are answered the site's recorded 404.
  const staleThenFresh = (chosen: Job[], fresh = recordedBuildId) => {
    let lists = 0
    return {
      answer: (): SiteAnswer => ({
        list: () => {
          lists++
          return new Response(
            listPage(chosen, lists === 1 ? 'oldBuild123' : fresh),
          )
        },
        ads: recorded.ads,
      }),
      lists: () => lists,
    }
  }

  it('reads an ad answered "not found" once more under the build number of a fresh read of the page, stores it, and the sync is complete', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a built site update.
    const stale = staleThenFresh([sales, head, marketing])
    const { ads, result, requests } = await sync(stale.answer)
    expect(requests).toEqual([
      pageUrl,
      readUrl(sales, 'oldBuild123'),
      pageUrl,
      readUrl(sales),
      // The fresh build number serves the remaining ads.
      readUrl(head),
      readUrl(marketing),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      [sales, head, marketing].map(idOf),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { stored: 3, failed: 0 },
    })
  })

  it('skips an ad whose second read fails too, and the sync is incomplete', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a built site update.
    // The fresh page gives the same old build number again.
    const stale = staleThenFresh([sales, head], 'oldBuild123')
    const { ads, result, requests } = await sync(stale.answer)
    expect(requests).toEqual([
      pageUrl,
      readUrl(sales, 'oldBuild123'),
      pageUrl,
      readUrl(sales, 'oldBuild123'),
      readUrl(head, 'oldBuild123'),
      pageUrl,
      readUrl(head, 'oldBuild123'),
    ])
    expect(ads).toEqual([])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 failed to read'),
      diagnostics: { failed: 2, stored: 0 },
    })
  })

  it("skips an ad the site does not have, answered with the site's 404 under the current build number, after one fresh read of the page", async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a job built from a recorded
    // one with an id the site does not have, answered its recorded 404.
    const gone = builtJob(sales, { id: 99999 })
    const { ads, result, requests } = await sync(answer(head, gone))
    expect(requests).toEqual([
      pageUrl,
      readUrl(head),
      readUrl(gone),
      pageUrl,
      readUrl(gone),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(head)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('fails the sync as the first read of the page does when the fresh read of the page is answered otherwise than 200 or without the list (CO-R04, CL-R10)', async () => {
    const cases: [() => Response, string | ConnectorError][] = [
      // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the fresh page answered the
      // site's recorded 404 page of another address.
      [recordedNotFound, new ConnectorError(outsideDigitalNotFound)],
      [
        () => new Response('', { status: 500 }),
        new ConnectorError('Outside Digital careers page HTTP 500'),
      ],
      // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the fresh page without its
      // data block.
      [
        () => new Response(pageWithoutData()),
        new ConnectorError(outsideDigitalLayoutChanged),
      ],
    ]
    for (const [fresh, error] of cases) {
      let lists = 0
      const onBatch = vi.fn()
      const service = outsideDigitalSite(() => ({
        list: () => {
          lists++
          // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page with
          // an old build number, as before a site update.
          return lists === 1
            ? new Response(listPage([sales, head], 'oldBuild123'))
            : fresh()
        },
        ads: recorded.ads,
      }))
      const connector = createOutsideDigitalCareersConnector(outsideDigital, {
        fetch: service.fetch,
        sleep: async () => {},
      })
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          onBatch,
          new AbortController().signal,
        ),
      ).rejects.toThrow(error)
      // The first ad's read and the fresh read of the page; no ad after it.
      expect(service.requests.filter((url) => url !== pageUrl)).toEqual([
        readUrl(sales, 'oldBuild123'),
      ])
      expect(onBatch).not.toHaveBeenCalled()
    }
  })
})

describe('Outside Digital completeness', () => {
  it('CO-R05: a read answered otherwise than 200 or without the details is a failed read', async () => {
    let served = 0
    const { ads, result, requests } = await sync({
      list: [sales, head, backend, fullstack],
      ads: {
        [idOf(sales)]: recorded.ads[idOf(sales)]!,
        [idOf(head)]: () => {
          served++
          return new Response('', { status: 503 })
        },
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): reads built from a
        // recorded one without its details, and a body that is no JSON.
        [idOf(backend)]: builtRead(
          recorded.ads[idOf(backend)]!,
          () => undefined,
        ),
        [idOf(fullstack)]: '<html></html>',
      },
    })
    expect(served).toBe(3)
    expect(requests.filter((url) => url === pageUrl)).toHaveLength(1)
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(sales)])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('3 failed to read'),
      diagnostics: { failed: 3, stored: 1 },
    })
  })

  it('CO-R03: reads a job the list gives no title and stores it under the name its details give', async () => {
    const { ads, result, requests } = await sync({
      // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a job built from a recorded
      // one without its title on the list.
      list: [builtJob(head, { without: ['job'] }), backend],
      ads: recorded.ads,
    })
    expect(requests).toEqual([pageUrl, readUrl(head), readUrl(backend)])
    expect(ads.map((ad) => [ad.externalId, ad.content.title])).toEqual([
      [idOf(head), titleOf(head)],
      [idOf(backend), titleOf(backend)],
    ])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { rejected: 0, stored: 2 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose read fails, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync({
      list: [
        sales,
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a job built from a
        // recorded one without its title on the list.
        builtJob(head, { without: ['job'] }),
        backend,
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a recorded job listed twice.
        sales,
        fullstack,
      ],
      ads: {
        ...recorded.ads,
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded read of the
        // ad without a title on the list, with an empty name.
        [idOf(head)]: builtRead(recorded.ads[idOf(head)]!, (d) => ({
          ...d,
          name: '',
        })),
        // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the read of the fourth ad
        // answered with the site's recorded 404 of an ad it does not have.
        [idOf(fullstack)]: recordedNotFound,
      },
    })
    expect(ads.map((ad) => ad.externalId).sort()).toEqual(
      [sales, backend].map(idOf).sort(),
    )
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

  it('CL-AC08: rejects a job without an id that can stand in an address without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): jobs built from a recorded one
    // without an id, or with one that is no identifier.
    const { ads, result, requests } = await sync(
      answer(
        builtJob(sales, { without: ['id'] }),
        builtJob(backend, { id: '../x' }),
        head,
      ),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(head)])
    expect(requests).toEqual([pageUrl, readUrl(head)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 2, stored: 1 },
    })
  })

  it('CL-AC09: a careers page whose categories hold no job is complete with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page with every
    // job left out; the page was never seen without ads.
    const empty = listPage([])
    expect(jobsOf(empty)).toEqual([])
    const { ads, result, requests } = await sync({ list: empty, ads: {} })
    expect(ads).toEqual([])
    expect(requests).toEqual([pageUrl])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC10: the careers page answered "not found" fails with a message that the list was not found', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the careers page answered the
    // site's recorded 404 page of another address.
    const onBatch = vi.fn()
    const service = outsideDigitalSite(() => ({
      list: recordedNotFound,
      ads: {},
    }))
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
      fetch: service.fetch,
    })
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(outsideDigitalNotFound))
    expect(outsideDigitalNotFound).toMatch(/not found/)
    expect(service.requests).toEqual([pageUrl])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('CO-AC04: a page without the list fails, saying the page layout changed, and reads no ad', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): the recorded page without its
    // data block, without its build number, without its categories, with
    // a category without its jobs, and a body that is no page.
    const pages = [
      pageWithoutData(),
      pageWithData((data) => ({ ...data, buildId: undefined })),
      pageWithData((data) => ({ ...data, props: { pageProps: {} } })),
      pageWithData((data) => ({
        ...data,
        props: { pageProps: { vacancies: [{ id: 1, title: 'Strategy' }] } },
      })),
      '<script id="__NEXT_DATA__" type="application/json">{"props":</script>',
      '',
    ]
    for (const body of pages) {
      const { fetch, requests } = outsideDigitalSite(() => ({
        list: () => new Response(body),
        ads: recorded.ads,
      }))
      const connector = createOutsideDigitalCareersConnector(outsideDigital, {
        fetch,
      })
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          vi.fn(),
          new AbortController().signal,
        ),
      ).rejects.toThrow(new ConnectorError(outsideDigitalLayoutChanged))
      expect(requests).toEqual([pageUrl])
    }
    expect(outsideDigitalLayoutChanged).toMatch(/layout changed/)
  })

  it('another status of the careers page fails the sync', async () => {
    for (const status of [301, 403, 410])
      await expect(
        sync({ list: () => new Response(null, { status }), ads: {} }),
      ).rejects.toThrow(
        new ConnectorError(`Outside Digital careers page HTTP ${status}`),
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
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): jobs built from a recorded one
    // with the titles of CL-AC13 and new ids, each kept ad's read the
    // recorded read with that title.
    const list = all.map((title, i) =>
      builtJob(backend, { id: 900 + i, job: title }),
    )
    const reads = Object.fromEntries(
      all.map((title, i) => [
        String(900 + i),
        builtRead(recorded.ads[idOf(backend)]!, (d) => ({
          ...d,
          id: 900 + i,
          name: title,
        })),
      ]),
    )
    const { ads, result, requests } = await sync({ list, ads: reads })
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(requests).toHaveLength(1 + kept.length)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
      fetch: outsideDigitalSite(() => answer()).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'careers', company: 'jet-bi', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Outside Digital careers page scope')
  })
})

describe('Outside Digital failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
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
    ).rejects.toThrow('Outside Digital careers page HTTP 503')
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
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
      fetch: async () => oversized(),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Outside Digital careers page response too large')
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
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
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

  /** A sync of two ads where the read of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const service = outsideDigitalSite(() => answer(sales, head))
    const requests: string[] = []
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
      fetch: (input, init) => {
        requests.push(String(input))
        return String(input) === readUrl(sales)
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

  it('ends the fetch when the read of an ad gets no answer on any attempt, as the shared separate read does (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const { fetched, onBatch, requests } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError(
        'Outside Digital careers page network error or timeout after retry',
      ),
    )
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the read of an ad is larger than 20 MB, or deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const large = await syncWithRead(async () => oversized())
    await expect(large.fetched).rejects.toThrow(
      'Outside Digital careers page response too large',
    )
    const deferred = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(deferred.fetched).rejects.toThrow(RetryDeferredError)
  })

  it('ends the fetch when the fresh read of the page after a 404 gets no answer, as a list request does', async () => {
    // ASSUMPTION(oferty-pracy-amk.30/ASM-1): a built site update; the reads
    // under the recorded build number are answered the site's recorded 404.
    let lists = 0
    const service = outsideDigitalSite(() => ({
      list: [sales, head],
      ads: recorded.ads,
      buildId: 'newer',
    }))
    const connector = createOutsideDigitalCareersConnector(outsideDigital, {
      fetch: (input, init) => {
        if (String(input) === pageUrl && ++lists > 1)
          return Promise.reject(new DOMException('aborted', 'AbortError'))
        return service.fetch(input, init)
      },
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorError)
    expect(onBatch).not.toHaveBeenCalled()
  })
})
