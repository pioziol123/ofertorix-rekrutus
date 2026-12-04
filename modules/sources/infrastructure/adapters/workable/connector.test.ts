import { describe, expect, it, vi } from 'vitest'
import {
  builtRow,
  recordedBody,
  recordedNotFound,
  recordedResponse,
  recordedRows,
  workableService,
  type Row,
} from '../../../../../tests/fixtures/workable/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type WorkableCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import type { CompanyListTransport } from '../company-list/company-list.ts'
import { createCompanyListConnectors } from '../company-list/connectors.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createWorkableConnector,
  workableListNotFound,
  workableListUrl,
} from './connector.ts'
import { createWorkablePacing } from './pacing.ts'

const entry = (
  company = 'brandbastion',
  changes: Partial<WorkableCompanySource> = {},
): WorkableCompanySource => ({
  service: 'workable',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

/** A pacing that lets every request start at once, for tests of one list. */
const noPause = { wait: async () => {} }

async function sync(
  list: WorkableCompanySource,
  answer: Row[] | (() => Response),
) {
  const service = workableService({ [list.company]: answer })
  const connector = createWorkableConnector(
    list,
    { fetch: service.fetch, sleep: async () => {} },
    noPause,
  )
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

const listUrl = (board: string) =>
  `https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`

/** The company lists of WK-R01: board identifier and company name. */
const workableLists: readonly (readonly [string, string])[] = [
  ['brandbastion', 'BrandBastion'],
  ['feeldco', 'Feeld'],
  ['thesoul-publishing-1', 'TheSoul Publishing'],
  ['infiterra', 'Infiterra'],
  ['huggingface', 'Hugging Face'],
  ['doist', 'Doist'],
  ['usemate', 'Checkmate'],
]

describe('the source catalogue of Workable company lists', () => {
  it('WK-AC01: holds the seven lists of WK-R01, each enabled, as "<company> · Workable"', () => {
    for (const [board, company] of workableLists) {
      const id = `workable-${board}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${company} · Workable`)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toEqual({
        service: 'workable',
        company: board,
        adapterVersion: 1,
      })
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('workable-')),
    ).toEqual(workableLists.map(([board]) => `workable-${board}`))
    expect(
      workableLists.map(([board]) => sourceName(`workable-${board}`)),
    ).toEqual([
      'BrandBastion · Workable',
      'Feeld · Workable',
      'TheSoul Publishing · Workable',
      'Infiterra · Workable',
      'Hugging Face · Workable',
      'Doist · Workable',
      'Checkmate · Workable',
    ])
  })

  it('CL-AC01: knows every Workable list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'workable')
    expect(lists).toHaveLength(7)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`workable-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Workable`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [board] of workableLists) {
      const connector = sourceConnectors.get(`workable-${board}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })

  it('encodes the board identifier as a path segment', () => {
    expect(workableListUrl('thesoul-publishing-1').href).toBe(
      listUrl('thesoul-publishing-1'),
    )
    expect(workableListUrl('a/b c').href).toBe(listUrl('a%2Fb%20c'))
  })
})

describe('Workable read', () => {
  it('CL-AC04: reads the whole board with descriptions whatever scope the request carries', async () => {
    const list = entry('feeldco')
    const connector = createWorkableConnector(list, {}, noPause)
    const panel = connector.scopeParameters(
      panelScopeRequest('workable-feeldco'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests } = await sync(list, recordedResponse('feeldco'))
    expect(requests).toEqual([listUrl('feeldco')])
  })

  it('stores every job of a recorded board and reports it complete', async () => {
    const { ads, result } = await sync(
      entry('feeldco'),
      recordedResponse('feeldco'),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual(['30F3652B9E', '39DCF58868'])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 2, stored: 2 },
    })
  })

  it("WK-AC03: one job in several rows is one ad with every row's location, and the sync is complete", async () => {
    const rows = recordedRows('brandbastion')
    expect(rows.map((row) => row.shortcode)).toEqual([
      ...Array(3).fill('291542AE28'),
      ...Array(6).fill('B7A8DC543E'),
    ])
    const { ads, result } = await sync(
      entry('brandbastion'),
      recordedResponse('brandbastion'),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 2, stored: 2, duplicated: 0 },
    })
    const [director, people] = ads.map((ad) =>
      read(ad, 'workable-brandbastion'),
    )
    expect(director!.locations).toEqual([
      'United States',
      'Canada',
      'London, England, United Kingdom',
    ])
    expect(people!.locations).toEqual([
      'Canada',
      'Finland',
      'Ireland',
      'United Kingdom',
      'Estonia',
      'Poland',
    ])
    // ASSUMPTION(oferty-pracy-amk.6/ASM-2): the original record holds every
    // row of the job, and the one row of a one-row job.
    expect(ads[0]!.content.sourceRecord).toEqual(rows.slice(0, 3))
    const single = await sync(entry('feeldco'), recordedResponse('feeldco'))
    expect(single.ads[0]!.content.sourceRecord).toEqual([
      recordedRows('feeldco')[0],
    ])
  })
})

describe('Workable ad content', () => {
  const [contract, fullTime] = recordedRows('feeldco') as [Row, Row]
  const brandbastion = recordedRows('brandbastion')
  const people = brandbastion[3]!

  async function readAd(rows: Row[], list = entry('feeldco')) {
    const { ads } = await sync(list, rows)
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('WK-AC02: gives each field of WK-R02 through the read of current ads', async () => {
    const ad = await readAd(
      [contract],
      entry('feeldco', { companyName: 'Feeld' }),
    )
    expect(ad).toMatchObject({
      id: '30F3652B9E',
      title: 'Media Relations and Communications Lead (Fixed Term Contract)',
      company: 'Feeld',
      url: 'https://apply.workable.com/j/30F3652B9E',
      locations: ['London, England, United Kingdom'],
      mode: 'remote',
      hours: 'Contract',
      seniority: 'Mid-Senior level',
      published: '2026-12-03T00:00:00.000Z',
      salaries: [],
      validTo: null,
    })
    // The description holds the requirements, as Workable gives them.
    expect(ad.description).toContain('About you:')
    expect(ad.description).toContain(
      'You have experience developing and delivering media relations activity',
    )
    expect((await readAd([fullTime])).hours).toBe('Full-time')
  })

  it('WK-AC02: stores the description HTML as Workable gives it', async () => {
    const { ads } = await sync(entry('feeldco'), [contract])
    expect(ads[0]!.content.description).toBe(contract.description)
    expect(ads[0]!.content).toMatchObject({
      isRemote: true,
      isHybrid: false,
      validTo: null,
      salaries: [],
    })
  })

  it('WK-AC02: leaves the working time and the experience level unknown when Workable gives them empty', async () => {
    expect(people.employment_type).toBe('')
    expect(people.experience).toBe('')
    const ad = await readAd(brandbastion.slice(3), entry('brandbastion'))
    expect(ad).toMatchObject({
      id: 'B7A8DC543E',
      hours: null,
      seniority: null,
      mode: 'remote',
      published: '2026-11-05T00:00:00.000Z',
    })
  })

  it('WK-AC02: leaves the work mode unknown for a job Workable does not mark as remote', async () => {
    // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
    const ad = await readAd([builtRow(contract, { telecommuting: false })])
    expect(ad.mode).toBeNull()
    const { ads } = await sync(entry('feeldco'), [
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(contract, { telecommuting: undefined }),
    ])
    expect(ads[0]!.content).toMatchObject({ isRemote: null, isHybrid: null })
  })

  it('WK-AC02: leaves the locations and the publication date unknown when Workable gives none', async () => {
    // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
    const ad = await readAd([
      builtRow(contract, {
        city: '',
        state: '',
        country: '',
        published_on: 'not a day',
      }),
    ])
    expect(ad.locations).toEqual([])
    expect(ad.published).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is WorkableCompanySource =>
        e.service === 'workable' && e.company === 'thesoul-publishing-1',
    )!
    expect(recordedBody('thesoul-publishing-1').name).toBe('TheSoul Group')
    const [row] = recordedRows('thesoul-publishing-1') as [Row]
    // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one;
    // the board's one recorded entry is a spontaneous application.
    const ad = await readAd([builtRow(row, { title: 'Video Editor' })], list)
    expect(ad.company).toBe('TheSoul Publishing')
    expect(ad.source).toBe('TheSoul Publishing · Workable')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses a remote ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
    const row = builtRow(fullTime, {
      description: `${fullTime.description}<p>Location: US Only</p>`,
    })
    const ad = await readAd([row])
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Workable completeness', () => {
  const [contract, fullTime] = recordedRows('feeldco') as [Row, Row]

  it('CL-AC08: skips a job without a title, stores the others and reports incomplete', async () => {
    const { ads, result } = await sync(entry('feeldco'), [
      contract,
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(fullTime, { title: '  ' }),
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(['30F3652B9E'])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 2, rejected: 1, stored: 1 },
    })
  })

  it('CL-AC08: rejects a row without a job identifier', async () => {
    const { ads, result } = await sync(entry('feeldco'), [
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(contract, { shortcode: undefined }),
      fullTime,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual(['39DCF58868'])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty board, as Infiterra and Doist answer it, is complete', async () => {
    for (const board of ['infiterra', 'doist'] as const) {
      expect(recordedBody(board).jobs).toEqual([])
      const { ads, result } = await sync(entry(board), recordedResponse(board))
      expect(ads).toEqual([])
      expect(result.complete).toBe(true)
    }
  })

  it('CL-AC10: a missing board fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(workableListNotFound))
    expect(workableListNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const built = [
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
    const response = [...built, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.6/ASM-1): a row built from a recorded one.
      builtRow(contract, { shortcode: `BUILT${i}`, title }),
    )
    const { ads, result } = await sync(entry('feeldco'), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it("CL-R13: skips Hugging Face's wild card and TheSoul's spontaneous application, complete", async () => {
    const hf = await sync(entry('huggingface'), recordedResponse('huggingface'))
    expect(hf.ads.map((ad) => ad.content.title)).not.toContain('Wild Card')
    expect(hf.result).toMatchObject({
      complete: true,
      diagnostics: { received: 9, skipped: 1, stored: 8 },
    })
    const soul = await sync(
      entry('thesoul-publishing-1'),
      recordedResponse('thesoul-publishing-1'),
    )
    expect(soul.ads).toEqual([])
    expect(soul.result).toMatchObject({
      complete: true,
      diagnostics: { received: 1, skipped: 1, stored: 0 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [[], { name: 'x' }, { jobs: {} }, null])
      await expect(
        sync(entry('feeldco'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Workable response has an unexpected shape'),
      )
    await expect(
      sync(entry('feeldco'), () => new Response('nope', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('feeldco'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Workable HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createWorkableConnector(
      entry('feeldco'),
      { fetch: workableService({}).fetch },
      noPause,
    )
    await expect(
      connector.fetch(
        { service: 'workable', company: 'doist', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Workable scope')
  })
})

describe('Workable failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createWorkableConnector(
      entry('feeldco'),
      { fetch: fetcher, sleep: async () => {} },
      noPause,
    )
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Workable HTTP 503')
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
    const connector = createWorkableConnector(
      entry('feeldco'),
      { fetch: async () => new Response(body, { status: 200 }) },
      noPause,
    )
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Workable response too large')
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('counts a request without an answer within 30 seconds as failed, the real gate included', async () => {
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
          // Workable never answers; the clock runs to the next timer.
          queueMicrotask(() => {
            const timer = timers.shift()!
            now = timer.at
            timer.callback()
          })
        }),
    )
    const connector = createWorkableConnector(entry('feeldco'), {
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
    // A retry starts more than 10 s after the previous request, so the gate
    // does not delay it.
    expect(aborted).toEqual([30_000, 61_000, 92_000])
    expect(onBatch).not.toHaveBeenCalled()
  })
})

describe('Workable pacing (WK-AC04)', () => {
  /**
   * A fake clock that waiting moves forward; each request is answered at
   * once and its start time recorded.
   */
  function fakeWorkable(answer: () => Response = recordedResponse('doist')) {
    let now = 0
    const starts: { at: number; url: string }[] = []
    const transport: CompanyListTransport = {
      fetch: async (input) => {
        starts.push({ at: now, url: String(input) })
        return answer()
      },
      sleep: async (ms) => {
        now += ms
      },
      clock: {
        now: () => now,
        setTimeout: () => ({}),
        clearTimeout: () => {},
      },
    }
    return { transport, starts, now: () => now }
  }

  const run = (connector: ReturnType<typeof createWorkableConnector>) =>
    connector.fetch(
      connector.scopeParameters(),
      async () => {},
      new AbortController().signal,
    )

  it('two Workable syncs carried out at the same time send their requests 4 to 10 seconds apart', async () => {
    for (const [random, gap] of [
      [0, 4000],
      [0.5, 7000],
      [0.9999, 9999.4],
    ] as const) {
      const { transport, starts } = fakeWorkable()
      const pacing = createWorkablePacing({
        ...transport,
        random: () => random,
      })
      const doist = createWorkableConnector(entry('doist'), transport, pacing)
      const infiterra = createWorkableConnector(
        entry('infiterra'),
        transport,
        pacing,
      )
      await Promise.all([run(doist), run(infiterra)])
      expect(starts.map((s) => s.url)).toEqual([
        listUrl('doist'),
        listUrl('infiterra'),
      ])
      expect(starts[1]!.at - starts[0]!.at).toBeCloseTo(gap, 6)
    }
  })

  it('the Workable lists of the registry share one gate, with a random pause of 4 to 10 seconds', async () => {
    for (let i = 0; i < 20; i++) {
      const { transport, starts } = fakeWorkable()
      const lists = createCompanyListConnectors(
        [entry('doist'), entry('infiterra'), entry('feeldco')],
        transport,
      )
      await Promise.all(lists.map(run))
      expect(starts).toHaveLength(3)
      for (const [previous, next] of [
        [starts[0]!, starts[1]!],
        [starts[1]!, starts[2]!],
      ]) {
        const gap = next.at - previous.at
        expect(gap).toBeGreaterThanOrEqual(4000)
        expect(gap).toBeLessThanOrEqual(10_000)
      }
    }
  })

  it('a retry of a Workable request also waits for its turn at the gate', async () => {
    let answers = 0
    const { transport, starts } = fakeWorkable(() =>
      answers++ === 0
        ? new Response('', { status: 503 })
        : recordedResponse('doist')(),
    )
    const pacing = createWorkablePacing({ ...transport, random: () => 0 })
    const doist = createWorkableConnector(entry('doist'), transport, pacing)
    expect((await run(doist)).complete).toBe(true)
    // The helper waits 1 s before the retry; the gate then holds it until
    // 4 s after the first request started.
    expect(starts.map((s) => s.at)).toEqual([0, 4000])
  })

  it('the first Workable request does not wait', async () => {
    const { transport, starts } = fakeWorkable()
    const doist = createWorkableConnector(entry('doist'), transport)
    await run(doist)
    expect(starts.map((s) => s.at)).toEqual([0])
  })

  it('a request whose run is aborted while it waits is not sent and does not hold the gate', async () => {
    const { transport, starts } = fakeWorkable()
    const pacing = createWorkablePacing({ ...transport, random: () => 0 })
    const doist = createWorkableConnector(entry('doist'), transport, pacing)
    const infiterra = createWorkableConnector(
      entry('infiterra'),
      transport,
      pacing,
    )
    const feeld = createWorkableConnector(entry('feeldco'), transport, pacing)
    const aborted = new AbortController()
    aborted.abort()
    const results = await Promise.allSettled([
      run(doist),
      infiterra.fetch(
        infiterra.scopeParameters(),
        async () => {},
        aborted.signal,
      ),
      run(feeld),
    ])
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
    ])
    expect(starts.map((s) => [s.url, s.at])).toEqual([
      [listUrl('doist'), 0],
      [listUrl('feeldco'), 4000],
    ])
  })
})
