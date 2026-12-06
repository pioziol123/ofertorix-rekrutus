import { describe, expect, it, vi } from 'vitest'
import {
  answerWith,
  builtAd,
  hibobService,
  recordedAd,
  recordedAds,
  recordedHiBobAds,
  recordedHiBobResponse,
  recordedNotFound,
  recordedResponse,
  recordedUnknown,
  type HiBobAd,
} from '../../../../../tests/fixtures/hibob/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type HiBobCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createHiBobConnector,
  hibobAdUrl,
  hibobListNotFound,
  hibobListUrl,
} from './connector.ts'

const entry = (
  company: string,
  changes: Partial<HiBobCompanySource> = {},
): HiBobCompanySource => ({
  service: 'hibob',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

const tangem = companySources.find(
  (e): e is HiBobCompanySource =>
    e.service === 'hibob' && e.company === 'join-tangem',
)!

async function sync(
  list: HiBobCompanySource,
  answer: readonly HiBobAd[] | (() => Response),
) {
  const service = hibobService({ [list.company]: answer })
  const connector = createHiBobConnector(list, {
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
  projectSourceAd(
    {
      id: ad.externalId,
      source,
      url: ad.url,
      valid_to: ad.validTo,
      payload: ad.content,
      first_seen_at: '2026-12-06T10:00:00Z',
      last_seen_at: '2026-12-06T10:00:00Z',
      availability: 'available',
    },
    new Date('2026-12-06T12:00:00Z'),
  )

async function readAd(ad: HiBobAd) {
  const { ads } = await sync(tangem, [ad])
  expect(ads).toHaveLength(1)
  return read(ads[0]!, companySourceId(tangem))
}

const listRequest = (company: string) => ({
  url: `https://${company}.careers.hibob.com/api/job-ad`,
  companyIdentifier: company,
})

describe('the source catalogue of HiBob company lists', () => {
  it('HB-AC01: holds Tangem as "Tangem · HiBob", enabled and without a filter', () => {
    expect(companySources.filter((e) => e.service === 'hibob')).toEqual([
      {
        service: 'hibob',
        company: 'join-tangem',
        companyName: 'Tangem',
        enabled: true,
      },
    ])
    const connector = sourceConnectors.get('hibob-join-tangem')
    expect(sourceName('hibob-join-tangem')).toBe('Tangem · HiBob')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toEqual({
      service: 'hibob',
      company: 'join-tangem',
      adapterVersion: 1,
    })
  })

  it('CL-AC01: knows every HiBob list by its id and display name, and no two sources share an id', () => {
    for (const hibob of companySources.filter((e) => e.service === 'hibob')) {
      const id = companySourceId(hibob)
      expect(id).toBe(`hibob-${hibob.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(hibob))
      expect(sourceName(id)).toBe(`${hibob.companyName} · HiBob`)
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('hibob-')),
    ).toEqual(['hibob-join-tangem'])
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('CL-AC02: a list extended by one HiBob entry and nothing else knows that list and syncs it', async () => {
    const added = entry('careers', { companyName: 'HiBob' })
    const service = hibobService({ careers: recordedHiBobResponse })
    const connectors = createCompanyListConnectors([...companySources, added], {
      fetch: service.fetch,
      sleep: async () => {},
    })
    const connector = connectors.find((c) => c.name === 'hibob-careers')!
    expect(companySourceName(added)).toBe('HiBob · HiBob')
    expect(connector.enabled()).toBe(true)
    const ads: ConnectorAd[] = []
    const result = await connector.fetch(
      connector.scopeParameters(),
      async (batch) => {
        ads.push(...batch)
      },
      new AbortController().signal,
    )
    expect(service.requests).toEqual([listRequest('careers')])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, skipped: 1, stored: 5 },
    })
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedHiBobAds()
        .filter((a) => !a.title.includes('Talent Community'))
        .map((a) => a.id),
    )
    expect(ads.every((ad) => ad.content.company === 'HiBob')).toBe(true)
    expect(ads[0]!.url).toBe(
      'https://careers.careers.hibob.com/jobs/1117e463-ff21-4b8d-a06f-2ccc8f3c9f54',
    )
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('hibob-join-tangem')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })

  it('reads the list on the company careers host and refuses an identifier that is not a host label', () => {
    expect(hibobListUrl('join-tangem').href).toBe(
      'https://join-tangem.careers.hibob.com/api/job-ad',
    )
    expect(hibobAdUrl('join-tangem', 'a/b')).toBe(
      'https://join-tangem.careers.hibob.com/jobs/a%2Fb',
    )
    for (const company of ['', ' ', 'a.b', 'a/b', '-a', 'a-', 'evil.com#'])
      expect(() => hibobListUrl(company)).toThrow(ConnectorError)
  })
})

describe('HiBob read', () => {
  it('CL-AC04: reads the whole list with the company identifier whatever scope the request carries', async () => {
    const connector = createHiBobConnector(tangem)
    const panel = connector.scopeParameters(
      panelScopeRequest('hibob-join-tangem'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests, ads, result } = await sync(tangem, recordedResponse)
    expect(requests).toEqual([listRequest('join-tangem')])
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedAds().map((a) => a.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, stored: 6 },
    })
  })
})

describe('HiBob ad content (HB-AC02)', () => {
  const android = recordedAd('3d9b428f')

  it('gives each field of HB-R02 through the read of current ads', async () => {
    const ad = await readAd(android)
    expect(ad).toMatchObject({
      id: '3d9b428f-cb49-49ae-aa10-08116df134b0',
      title: 'Android Developer',
      company: 'Tangem',
      source: 'Tangem · HiBob',
      url: 'https://join-tangem.careers.hibob.com/jobs/3d9b428f-cb49-49ae-aa10-08116df134b0',
      locations: ['Remote', 'Switzerland'],
      // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the mode is read from
      // workspaceTypeId.
      mode: 'remote',
      hours: 'Permanent',
      seniority: null,
      published: '2026-09-29T12:48:12.852Z',
      validTo: null,
      salaries: [],
    })
    expect((await readAd(recordedAd('d27cae9a'))).hours).toBe('Contractor')
  })

  it('gives the description and its three sections, each after its heading', async () => {
    const { ads } = await sync(tangem, [android])
    expect(android.sectionLabels).toEqual({})
    expect(ads[0]!.content.description).toBe(
      [
        String(android.description),
        `Responsibilities\n${String(android.responsibilities)}`,
        `Requirements\n${String(android.requirements)}`,
        `Benefits\n${String(android.benefits)}`,
      ].join('\n\n'),
    )
    const text = (await readAd(android)).description
    expect(text).toContain('Tangem is a high-tech company')
    expect(text).toContain('Development of Tangem')
    expect(text).toContain('Strong knowledge of Kotlin')
    expect(text).toContain('Unlimited vacation')
    expect(text).not.toMatch(/<[a-z/!]/)
  })

  it('gives each part the label HiBob gives it as its heading', async () => {
    // ASSUMPTION(oferty-pracy-amk.19/ASM-3): HiBob's own labels are the
    // headings.
    const design = recordedAd('d27cae9a')
    const { ads } = await sync(tangem, [design, recordedAd('fe4008a6')])
    expect(ads[0]!.content.description).toBe(
      [
        String(design.description),
        `Responsibilities\n${String(design.responsibilities)}`,
        `Requirements\n${String(design.requirements)}`,
        `What we offer:\n${String(design.benefits)}`,
      ].join('\n\n'),
    )
    expect(ads[1]!.content.description).toMatch(
      /^System Analyst \(Investment & Growth Products\)\n/,
    )
  })

  it('leaves out an empty section with its heading', async () => {
    const apj = recordedAd('1117e463')
    expect([apj.responsibilities, apj.requirements, apj.benefits]).toEqual([
      '',
      '',
      '',
    ])
    const { ads } = await sync(tangem, [apj, recordedAd('4dfb9969')])
    // ASSUMPTION(oferty-pracy-amk.19/ASM-3): HiBob's label of the
    // description is its heading.
    expect(ads[0]!.content.description).toBe(
      `Customer Experience Specialist, APJ\n${String(apj.description).trim()}`,
    )
    const support = ads[1]!.content.description as string
    expect(recordedAd('4dfb9969').responsibilities).toBeNull()
    expect(support).not.toContain('Responsibilities')
    expect(support).toContain('\n\nRequirements\n')
    expect(support).toContain('\n\nBenefits\n')
  })

  it('gives the site and the country as locations, a repeated value once', async () => {
    expect((await readAd(recordedAd('1117e463'))).locations).toEqual([
      'Australia',
    ])
    expect((await readAd(recordedAd('7b30ec3f'))).locations).toEqual([
      'US',
      'United States',
    ])
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): ads built from a recorded one.
    const none = builtAd(android, { site: '', country: undefined })
    expect((await readAd(none)).locations).toEqual([])
  })

  it('gives the work mode for remote and on-site, and none when HiBob gives none or another value', async () => {
    expect((await readAd(android)).mode).toBe('remote')
    // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the mode is read from
    // workspaceTypeId.
    const onSite = recordedAd('f6cc0a9c')
    expect(onSite).toMatchObject({
      workspaceTypeId: 'on_site',
      workspaceType: 'On site',
      site: 'Remote',
    })
    expect((await readAd(onSite)).mode).toBe('office')
    const hybrid = recordedAd('7b30ec3f')
    expect(hybrid.workspaceTypeId).toBe('hybrid')
    expect((await readAd(hybrid)).mode).toBeNull()
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): ads built from a recorded one.
    for (const workspaceTypeId of [undefined, null, 'Remote', 'office']) {
      const ad = await readAd(builtAd(android, { workspaceTypeId }))
      expect(ad.mode).toBeNull()
    }
  })

  it('keeps the experience level, the expiry date and the salary unknown when HiBob gives none, and leaves out the fifth titled part', async () => {
    const lead = recordedAd('57a4a7da')
    expect(lead).toMatchObject({
      payTransparencyMinSalary: null,
      payTransparencyMaxSalary: null,
    })
    expect(lead.payTransparencySalaryAdditionalInfo).toContain(
      'Competitive salary',
    )
    expect(lead.sectionLabels).toMatchObject({
      payTransparencySalary: 'What we offer',
    })
    const ad = await readAd(lead)
    expect(ad).toMatchObject({ seniority: null, validTo: null, salaries: [] })
    // ASSUMPTION(oferty-pracy-amk.19/ASM-6): the fifth titled part HiBob
    // gives in payTransparencySalaryAdditionalInfo is left out.
    expect(ad.description).not.toContain('What we offer')
    expect(ad.description).not.toContain('Remote work from any location')
    expect(ad.description).not.toContain('Competitive salary')
  })

  it('gives an annual salary HiBob gives, with its currency', async () => {
    // ASSUMPTION(oferty-pracy-amk.19/ASM-5): the salary is read once HiBob
    // gives one.
    expect((await readAd(recordedAd('7b30ec3f'))).salaries).toEqual([
      {
        from: 102000,
        to: 130000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
    expect((await readAd(recordedAd('3eda8396'))).salaries).toEqual([
      {
        from: 165000,
        to: 215000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('keeps one end of a range, gives no period for another one, and leaves out a reversed range', async () => {
    // ASSUMPTION(oferty-pracy-amk.19/ASM-5) and
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): ads built from a recorded one.
    const annual = recordedAd('7b30ec3f')
    const oneEnd = builtAd(annual, {
      payTransparencyMaxSalary: null,
      payTransparencySalaryPayPeriod: 'Weekly',
    })
    expect((await readAd(oneEnd)).salaries).toEqual([
      {
        from: 102000,
        to: null,
        currency: 'USD',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
    const reversed = builtAd(annual, {
      payTransparencyMinSalary: 9,
      payTransparencyMaxSalary: 1,
    })
    expect((await readAd(reversed)).salaries).toEqual([])
  })

  it('keeps the ad as HiBob gave it as the original record', async () => {
    const { ads } = await sync(tangem, [android])
    expect(ads[0]!.content).toMatchObject({
      experienceLevel: null,
      validTo: null,
      skills: [],
      qualificationUnknown: [],
    })
    expect(ads[0]!.content.sourceRecord).toEqual(android)
    expect(ads[0]!.validTo).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(recordedAd('9ddd3d02'))
    expect(ad.company).toBe('Tangem')
    expect(ad.source).toBe('Tangem · HiBob')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // A remote ad whose stored description says nothing of working from
    // anywhere: its "Remote work from any location" stands in the fifth
    // titled part, which is left out (ASSUMPTION(oferty-pracy-amk.19/ASM-6)).
    const lead = recordedAd('57a4a7da')
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
    const usOnly = builtAd(lead, {
      description: `<p>This is a remote role. Location: US Only.</p>${String(lead.description)}`,
    })
    const ad = await readAd(usOnly)
    // ASSUMPTION(oferty-pracy-amk.19/ASM-2): the mode is read from
    // workspaceTypeId.
    expect(ad.mode).toBe('remote')
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('HiBob completeness', () => {
  const [a, b, c] = recordedAds() as [HiBobAd, HiBobAd, HiBobAd]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(tangem, [
      a,
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
      builtAd(b, { title: '  ' }),
      c,
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): a recorded ad listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects an ad without an identifier', async () => {
    const { ads, result } = await sync(tangem, [
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
      builtAd(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty jobAdDetails is a complete sync with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.19/ASM-1): Tangem's recorded answer with
    // no ads, the design's proposed empty list.
    const { ads, result } = await sync(tangem, () =>
      Response.json(answerWith([])),
    )
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a careers host HiBob does not know fails with a message saying the list was not found', async () => {
    const unknown = entry('no-such-company-xyz')
    await expect(sync(unknown, recordedUnknown)).rejects.toThrow(
      new ConnectorError(hibobListNotFound),
    )
    expect(hibobListNotFound).toBe('Company list not found on HiBob')
    // ASSUMPTION(oferty-pracy-amk.19/ASM-4): HiBob's 404 "Could not find
    // resource" is a missing list too.
    await expect(sync(entry('yotpo'), recordedNotFound)).rejects.toThrow(
      new ConnectorError(hibobListNotFound),
    )
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const kept = [
      'General Counsel',
      'Application Security Engineer',
      'Talent Acquisition Partner',
      'Experienced Software Engineer',
      'Top talent wanted',
    ]
    const response = [
      'General Application',
      'Talent Pool: Fullstack Engineer (m/f/d)',
      'Join our Talent Community to learn about future job opportunities!',
      'Account Executive - EMEA - Future opportunities',
      'Please send us your CV - Spontaneous Application',
      ...kept,
    ].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.19/ASM-1): an ad built from a recorded one.
      builtAd(a, { id: `built-${i}`, title }),
    )
    const { ads, result } = await sync(tangem, response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('CL-R13: skips HiBob’s recorded talent community without making the sync incomplete', async () => {
    const pool = recordedAd('199d8269')
    const { ads, result } = await sync(tangem, [pool, a])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 1, stored: 1 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [{}, { jobAdDetails: {} }, [], null, 'ads'])
      await expect(sync(tangem, () => Response.json(body))).rejects.toThrow(
        new ConnectorError('HiBob response has an unexpected shape'),
      )
    await expect(
      sync(tangem, () => new Response('<html></html>', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    for (const status of [204, 400, 403])
      await expect(
        sync(tangem, () => new Response(null, { status })),
      ).rejects.toThrow(`HiBob HTTP ${status}`)
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createHiBobConnector(tangem, {
      fetch: hibobService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'hibob', company: 'acme', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid HiBob scope')
  })
})

describe('HiBob failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createHiBobConnector(tangem, {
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
    ).rejects.toThrow('HiBob HTTP 503')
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
    const connector = createHiBobConnector(tangem, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('HiBob response too large')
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
    const connector = createHiBobConnector(tangem, {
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
})
