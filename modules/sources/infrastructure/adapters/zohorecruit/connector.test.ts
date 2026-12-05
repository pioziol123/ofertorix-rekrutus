import { describe, expect, it, vi } from 'vitest'
import {
  builtAdPage,
  builtJob,
  careersPage,
  jobOf,
  jobsOf,
  recordedAdGone,
  recordedCompany,
  recordedEmptyList,
  recordedMissingList,
  zohoRecruitService,
  type CompanyAnswer,
  type Job,
} from '../../../../../tests/fixtures/zohorecruit/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type ZohoRecruitCompanySource,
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
import {
  createZohoRecruitConnector,
  zohoRecruitListNotFound,
} from './connector.ts'

const effvisionHost = 'careers.effvision.com'

const entry = (
  changes: Partial<ZohoRecruitCompanySource> = {},
): ZohoRecruitCompanySource => ({
  service: 'zohorecruit',
  company: 'effvision',
  companyName: 'Effvision',
  host: effvisionHost,
  enabled: true,
  ...changes,
})

async function sync(list: ZohoRecruitCompanySource, answer: CompanyAnswer) {
  const service = zohoRecruitService({ [list.host]: answer })
  const connector = createZohoRecruitConnector(list, {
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
    first_seen_at: '2026-12-05T10:00:00Z',
    last_seen_at: '2026-12-05T10:00:00Z',
    availability: 'available',
  })

const listUrl = (host: string) => `https://${host}/jobs/Careers`

const effvision = recordedCompany('effvision')
const jobs = jobsOf(effvision.list)
const byId = (id: string) => jobs.find((j) => j.id === id)!
/** The address of an ad's page as read: its stored link with the source. */
const pageUrl = (link: string) => `${link}?source=CareerSite`

/** A careers page of recorded Effvision jobs with their recorded pages. */
const answer = (...chosen: unknown[]): CompanyAnswer => ({
  list: chosen,
  ads: effvision.ads,
})

/** Remote, five years or more, full time. */
const remote = byId('687437000008544020')
/** Not remote, in Cairo, Egypt. */
const cairo = byId('687437000006682081')
/** Salary given as the text "Negotiable". */
const negotiable = byId('687437000007117003')

describe('the source catalogue of the Zoho Recruit company list', () => {
  it('ZH-AC01: holds the list of ZH-R01 as "Effvision · Zoho Recruit", enabled, without a filter and read from its careers host', async () => {
    const id = 'zohorecruit-effvision'
    const connector = sourceConnectors.get(id)
    expect(sourceName(id)).toBe('Effvision · Zoho Recruit')
    expect(connector.enabled()).toBe(true)
    // Without a filter: the scope names the company and its host only.
    expect(connector.scopeParameters()).toEqual({
      service: 'zohorecruit',
      company: 'effvision',
      host: effvisionHost,
      adapterVersion: 1,
    })
    const list = companySources.find(
      (e): e is ZohoRecruitCompanySource => e.service === 'zohorecruit',
    )!
    expect(list).toEqual({
      service: 'zohorecruit',
      company: 'effvision',
      companyName: 'Effvision',
      host: effvisionHost,
      enabled: true,
    })
    // Read from its careers host.
    const { requests, result } = await sync(list, {
      list: recordedEmptyList(),
      ads: {},
    })
    expect(requests).toEqual([listUrl(effvisionHost)])
    expect(result.complete).toBe(true)
    expect(
      sourceConnectors
        .names()
        .filter((name) => name.startsWith('zohorecruit-')),
    ).toEqual([id])
  })

  it('CL-AC01: knows the Zoho Recruit list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((l) => l.service === 'zohorecruit')
    expect(lists).toHaveLength(1)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`zohorecruit-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Zoho Recruit`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a company added as one entry of the list is known by its id and display name and synced from its careers host', async () => {
    const zylker = recordedCompany('zylker')
    const added: ZohoRecruitCompanySource = {
      service: 'zohorecruit',
      company: 'zylker',
      companyName: 'Zylker',
      host: 'zylker.zohorecruit.com',
      enabled: true,
    }
    const service = zohoRecruitService({ 'zylker.zohorecruit.com': zylker })
    const [connector] = createCompanyListConnectors([added], {
      fetch: service.fetch,
    })
    expect(connector!.name).toBe('zohorecruit-zylker')
    expect(companySourceName(added)).toBe('Zylker · Zoho Recruit')
    const ads: ConnectorAd[] = []
    const result = await connector!.fetch(
      connector!.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(result.complete).toBe(true)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      jobsOf(zylker.list).map((j) => j.id),
    )
    expect(service.requests[0]).toBe(listUrl('zylker.zohorecruit.com'))
    expect(ads.every((ad) => ad.content.company === 'Zylker')).toBe(true)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('zohorecruit-effvision')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Zoho Recruit read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', () => {
    const connector = createZohoRecruitConnector(entry())
    const panel = connector.scopeParameters(
      panelScopeRequest('zohorecruit-effvision'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it('ZH-R03: reads the recorded careers page once and then the page of each of its 20 jobs once, and stores them, complete', async () => {
    expect(jobs).toHaveLength(20)
    const { ads, result, requests } = await sync(entry(), effvision)
    expect(requests).toEqual([
      listUrl(effvisionHost),
      ...ads.map((ad) => pageUrl(ad.url!)),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(jobs.map((j) => j.id))
    for (const ad of ads) expect(ad.content.description).not.toBe('')
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 20, stored: 20, failed: 0 },
    })
  })

  it('reads an ad page at its address with the slug made from the title and the source parameter, and stores the link without it', async () => {
    const { ads, requests } = await sync(entry(), answer(remote))
    expect(ads[0]!.url).toBe(
      'https://careers.effvision.com/jobs/Careers/687437000008544020/senior-full-stack-developer-python-react-',
    )
    expect(requests[1]).toBe(
      'https://careers.effvision.com/jobs/Careers/687437000008544020/senior-full-stack-developer-python-react-?source=CareerSite',
    )
  })
})

describe('Zoho Recruit ad content', () => {
  async function readAd(job: Job, list = entry()) {
    const { ads } = await sync(list, answer(job))
    expect(ads).toHaveLength(1)
    return { ad: read(ads[0]!, companySourceId(list)), stored: ads[0]! }
  }

  it('ZH-AC02: gives each field of ZH-R02 of a recorded remote ad through the read of current ads', async () => {
    const { ad, stored } = await readAd(remote)
    expect(ad).toMatchObject({
      id: '687437000008544020',
      title: 'Senior Full Stack Developer (Python/React)',
      company: 'Effvision',
      source: 'Effvision · Zoho Recruit',
      url: 'https://careers.effvision.com/jobs/Careers/687437000008544020/senior-full-stack-developer-python-react-',
      locations: [],
      mode: 'remote',
      hours: 'Full time',
      seniority: '5+ years',
      published: '2025-04-30T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    // The description is the ad page's Job_Description, as readable text.
    expect(ad.description).toMatch(
      /backend development using Python and Django/,
    )
    expect(ad.description).not.toMatch(/<[a-z/]/)
    expect(stored.content.description).toBe(
      jobOf(effvision.ads[remote.id]!).Job_Description,
    )
    expect(stored.validTo).toBeNull()
  })

  it('ZH-AC02: reads a recorded ad not marked remote with its city and country and an unknown work mode', async () => {
    const { ad, stored } = await readAd(cairo)
    expect(ad).toMatchObject({
      title: 'Collection specialist (Spanish/portoguese speaker)',
      locations: ['Cairo, Egypt'],
      mode: null,
      hours: 'Full time',
      seniority: '1-3 years',
      published: '2024-10-28T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    expect(stored.content).toMatchObject({ isRemote: null, isHybrid: null })
    expect(ad.description).toContain('The Collection Specialist will manage')
  })

  it('ZH-AC02: leaves the salary unknown when Zoho Recruit gives it as text, and keeps the list job and the page job as the original record', async () => {
    const { ad, stored } = await readAd(negotiable)
    expect(jobOf(effvision.ads[negotiable.id]!).Salary).toBe('Negotiable')
    expect(ad.salaries).toEqual([])
    expect(stored.content.salaries).toEqual([])
    expect(stored.content.sourceRecord).toEqual({
      listing: negotiable,
      job: jobOf(effvision.ads[negotiable.id]!),
    })
    expect(stored.content).toMatchObject({
      contractTime: 'Full time',
      experienceLevel: '1-3 years',
      validTo: null,
      skills: [],
      qualificationUnknown: [],
    })
  })

  it('ZH-AC02: reads the working time as Zoho Recruit gives it', async () => {
    const hours = new Set<unknown>()
    const { ads } = await sync(entry(), effvision)
    for (const ad of ads) hours.add(ad.content.contractTime)
    expect([...hours].sort()).toEqual(['Freelance', 'Full time', 'Part time'])
  })

  it('ZH-AC02: leaves the experience level unknown when the ad page gives none (Zylker)', async () => {
    const zylker = recordedCompany('zylker')
    const job = jobsOf(zylker.list).find((j) => j.id === '499887000002979001')!
    const { ads } = await sync(
      entry({ company: 'zylker', host: 'zylker.zohorecruit.com' }),
      { list: zylker.list, ads: zylker.ads },
    )
    const ad = ads.find((a) => a.externalId === job.id)!
    expect(ad.content).toMatchObject({
      title: 'Software Engineer',
      experienceLevel: null,
      locations: ['Georgia, India'],
      isRemote: null,
      validFrom: '2024-03-19T00:00:00.000Z',
    })
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is ZohoRecruitCompanySource => e.service === 'zohorecruit',
    )!
    const { ad } = await readAd(remote, list)
    expect(ad.company).toBe('Effvision')
    expect(ad.source).toBe('Effvision · Zoho Recruit')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.17/ASM-1): an ad page built from a recorded
    // one; no recorded Zoho Recruit ad states the limit in words.
    const page = builtAdPage(effvision.ads[remote.id]!, {
      descriptionStart: '<p>This is a remote role. Location: US Only.</p>',
    })
    const { ads } = await sync(entry(), {
      list: [remote],
      ads: { [remote.id]: page },
    })
    const ad = read(ads[0]!, 'zohorecruit-effvision')
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Zoho Recruit completeness', () => {
  const [a, b, c] = [
    remote,
    cairo,
    byId('687437000011294552'), // Wordpress Full-Stack Developer
  ] as [Job, Job, Job]

  it('ZH-AC03: an ad page saying the job is no longer available skips that ad, stores the others, and the sync is incomplete', async () => {
    const { ads, result, requests } = await sync(entry(), {
      list: [a, b, c],
      ads: { ...effvision.ads, [b.id]: recordedAdGone },
    })
    expect(requests).toHaveLength(4)
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 2 },
    })
  })

  it('ZH-AC03: a careers page saying the page does not exist fails with a message that the list was not found', async () => {
    await expect(
      sync(
        entry({ host: 'zzqnonexistentco123.zohorecruit.com' }),
        recordedMissingList,
      ),
    ).rejects.toThrow(new ConnectorError(zohoRecruitListNotFound))
    expect(zohoRecruitListNotFound).toMatch(/not found/)
  })

  it('ZH-R03: an ad page without its job, or embedding another job, is a failed read', async () => {
    const { ads, result } = await sync(entry(), {
      list: [a, b, c],
      ads: {
        ...effvision.ads,
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): ad pages built from recorded
        // ones, without the embedded job and with another job's id.
        [a.id]: builtAdPage(effvision.ads[a.id]!, { withoutJob: true }),
        [b.id]: builtAdPage(effvision.ads[b.id]!, { job: { id: c.id } }),
      },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 2, stored: 1 },
    })
  })

  it('CL-AC08: skips an ad without a title, a repeated ad and an ad whose page is gone, stores the others once and reports incomplete', async () => {
    const d = byId('687437000006682060') // Paralegal
    const { ads, result, requests } = await sync(entry(), {
      list: [
        a,
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a job built from a recorded one.
        builtJob(b, { Posting_Title: undefined }),
        c,
        // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a repeat of a recorded job.
        a,
        d,
      ],
      // The page of d answers as Zoho Recruit answers an ad it no longer has.
      ads: { [a.id]: effvision.ads[a.id]!, [c.id]: effvision.ads[c.id]! },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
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

  it('CL-AC08: rejects a job without an identifier without reading it', async () => {
    // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a job built from a recorded one.
    const { ads, result, requests } = await sync(
      entry(),
      answer(builtJob(a, { id: undefined }), c),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(requests).toHaveLength(2)
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: counts an ad page answered with a server error after its retries, or with a redirect, as failed', async () => {
    let served = 0
    const { ads, result } = await sync(entry(), {
      list: [a, b, c],
      ads: {
        [a.id]: effvision.ads[a.id]!,
        [b.id]: () => {
          served++
          return new Response('', { status: 503 })
        },
        [c.id]: () =>
          new Response(null, { status: 302, headers: { location: '/' } }),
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

  it('CL-AC09: an empty list, as Zoho Recruit answers a company without ads, is complete with no ads', async () => {
    expect(jobsOf(recordedEmptyList())).toEqual([])
    const { ads, result, requests } = await sync(entry(), {
      list: recordedEmptyList(),
      ads: {},
    })
    expect(ads).toEqual([])
    expect(requests).toEqual([listUrl(effvisionHost)])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 0, stored: 0 },
    })
  })

  it('CL-AC10: a missing list, a page titled "Page does not exist" answered with 200, fails with a message that the list was not found', async () => {
    const response = recordedMissingList()
    expect(response.status).toBe(200)
    await expect(sync(entry(), () => response)).rejects.toThrow(
      new ConnectorError(zohoRecruitListNotFound),
    )
  })

  it('a careers page without the list or with a list that is not an array, or another status, fails the sync', async () => {
    const page = effvision.list
    for (const body of [
      // ASSUMPTION(oferty-pracy-amk.17/ASM-1): careers pages built from the
      // recorded one, without its list or with another value in it.
      page.replace(/<input type="hidden" value="[^"]*" id="jobs">/, ''),
      page.replace(/value="[^"]*" id="jobs"/, 'value="{}" id="jobs"'),
      page.replace(/value="[^"]*" id="jobs"/, 'value="[" id="jobs"'),
      '',
    ])
      await expect(sync(entry(), () => new Response(body))).rejects.toThrow(
        new ConnectorError('Zoho Recruit page has an unexpected shape'),
      )
    for (const status of [301, 404])
      await expect(
        sync(entry(), () => new Response(null, { status })),
      ).rejects.toThrow(new ConnectorError(`Zoho Recruit HTTP ${status}`))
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
      (_, i) => `6874370000990000${String(i).padStart(2, '0')}`,
    )
    const list = all.map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.17/ASM-1): a job built from a recorded one.
      builtJob(a, { id: ids[i]!, Posting_Title: title }),
    )
    // ASSUMPTION(oferty-pracy-amk.17/ASM-1): each kept ad's page is a
    // recorded one with the job's id.
    const pages = Object.fromEntries(
      ids.map((id) => [id, builtAdPage(effvision.ads[a.id]!, { job: { id } })]),
    )
    const { ads, result, requests } = await sync(entry(), {
      list,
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
    const connector = createZohoRecruitConnector(entry(), {
      fetch: zohoRecruitService({}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'zohorecruit',
          company: 'effvision',
          host: 'evil.example.com',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Zoho Recruit scope')
  })
})

describe('Zoho Recruit failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createZohoRecruitConnector(entry(), {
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
    ).rejects.toThrow('Zoho Recruit HTTP 503')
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
    const connector = createZohoRecruitConnector(entry(), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Zoho Recruit response too large')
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
    const connector = createZohoRecruitConnector(entry(), {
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

  /** A sync of two Effvision ads where the page of the first is answered by `readA`. */
  async function syncWithRead(readA: () => Promise<Response>) {
    const [a, b] = [remote, cairo]
    const service = zohoRecruitService({
      [effvisionHost]: { list: careersPage([a, b]), ads: effvision.ads },
    })
    const requests: string[] = []
    const connector = createZohoRecruitConnector(entry(), {
      fetch: (input, init) => {
        requests.push(String(input))
        return new URL(String(input)).pathname.includes(a.id)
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

  it('ends the fetch when the page of an ad gets no answer on any attempt (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const { fetched, onBatch, requests } = await syncWithRead(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(fetched).rejects.toThrow(
      new ConnectorError('Zoho Recruit network error or timeout after retry'),
    )
    // The list, then three attempts of the first page; no further ad is read.
    expect(requests).toHaveLength(4)
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('ends the fetch when the page of an ad is larger than 20 MB (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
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
    await expect(fetched).rejects.toThrow('Zoho Recruit response too large')
    expect(requests).toHaveLength(2)
  })

  it('ends the fetch when the page of an ad is deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const { fetched, requests } = await syncWithRead(
      async () =>
        new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
    )
    await expect(fetched).rejects.toThrow(RetryDeferredError)
    expect(requests).toHaveLength(2)
  })
})
