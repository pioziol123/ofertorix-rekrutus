import { describe, expect, it, vi } from 'vitest'
import {
  builtPost,
  greenhouseService,
  recordedBoard,
  recordedBody,
  recordedNotFound,
  type Post,
} from '../../../../../tests/fixtures/greenhouse/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type GreenhouseCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createGreenhouseConnector,
  greenhouseListNotFound,
} from './connector.ts'

const entry = (
  company: string,
  changes: Partial<GreenhouseCompanySource> = {},
): GreenhouseCompanySource => ({
  service: 'greenhouse',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

async function sync(
  list: GreenhouseCompanySource,
  answer: Post[] | (() => Response),
) {
  const service = greenhouseService({ [list.company]: answer })
  const connector = createGreenhouseConnector(list, {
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
    first_seen_at: '2026-12-03T10:00:00Z',
    last_seen_at: '2026-12-03T10:00:00Z',
    availability: 'available',
  })

/** The company lists of GH-R01: board identifier and company name. */
const greenhouseLists: readonly (readonly [string, string])[] = [
  ['goodnotes', 'Goodnotes'],
  ['starburst', 'Starburst'],
  ['nebius', 'Nebius'],
  ['smartcatplatforminc', 'Smartcat'],
  ['fundraiseup-usa', 'Fundraise Up'],
  ['binance', 'Binance'],
  ['toloka', 'Toloka'],
  ['remotecom', 'Remote.com'],
  ['canonical', 'Canonical'],
  ['grafanalabs', 'Grafana Labs'],
  ['sourcegraph91', 'Sourcegraph'],
  ['assemblyai', 'AssemblyAI'],
  ['ledgy', 'Ledgy'],
  ['lokalise', 'Lokalise'],
  ['airbnb', 'Airbnb'],
  ['chainguard', 'Chainguard'],
  ['cloudflare', 'Cloudflare'],
  ['coinbase', 'Coinbase'],
  ['customerio', 'Customer.io'],
  ['datadog', 'Datadog'],
  ['elastic', 'Elastic'],
  ['gitlab', 'GitLab'],
  ['mozilla', 'Mozilla'],
  ['stripe', 'Stripe'],
  ['tailscale', 'Tailscale'],
  ['wikimedia', 'Wikimedia Foundation'],
  ['ghost', 'Ghost'],
  ['pulumicorporation', 'Pulumi'],
  ['pandadoc', 'PandaDoc'],
  ['fivetran', 'Fivetran'],
  ['vardaspace', 'Varda Space Industries'],
  ['stokespacetechnologies', 'Stoke Space'],
  ['panthalassa', 'Panthalassa'],
  ['peregrinetechnologies', 'Peregrine Technologies'],
  ['bvnk', 'BVNK'],
  ['withorb', 'Orb'],
  ['karat', 'Karat'],
  ['generallegalllp', 'General Legal'],
  ['aptoslabs', 'Aptos Labs'],
  ['sesolabor', 'Seso'],
  ['omenai', 'Omen AI'],
  ['vivodyne', 'Vivodyne'],
]

describe('the source catalogue of Greenhouse company lists', () => {
  it('GH-AC01: holds the 42 lists of GH-R01, each enabled, as "<company> · Greenhouse"', () => {
    expect(greenhouseLists).toHaveLength(42)
    for (const [board, company] of greenhouseLists) {
      const id = `greenhouse-${board}`
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${company} · Greenhouse`)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toMatchObject({
        service: 'greenhouse',
        company: board,
      })
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('greenhouse-')),
    ).toEqual(greenhouseLists.map(([board]) => `greenhouse-${board}`))
    expect(sourceName('greenhouse-stripe')).toBe('Stripe · Greenhouse')
    expect(sourceName('greenhouse-fivetran')).toBe('Fivetran · Greenhouse')
    expect(sourceName('greenhouse-bvnk')).toBe('BVNK · Greenhouse')
  })

  it('GH-AC01: reads BVNK, whose ad pages are on the EU job board, on the one Greenhouse address', async () => {
    const { requests } = await sync(entry('bvnk'), recordedBoard('remotecom'))
    expect(requests).toEqual([
      'https://boards-api.greenhouse.io/v1/boards/bvnk/jobs?content=true&pay_transparency=true',
    ])
  })

  it('CL-AC01: knows every Greenhouse list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'greenhouse')
    expect(lists).toHaveLength(42)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`greenhouse-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Greenhouse`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
    // PandaDoc keeps a list on Ashby and on Greenhouse: two sources.
    expect(sourceName('ashby-pandadoc')).toBe('PandaDoc · Ashby')
    expect(sourceName('greenhouse-pandadoc')).toBe('PandaDoc · Greenhouse')
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [board] of greenhouseLists) {
      const connector = sourceConnectors.get(`greenhouse-${board}`)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Greenhouse read', () => {
  it('CL-AC04: reads the whole board with content and pay ranges whatever scope the request carries', async () => {
    const list = entry('mozilla')
    const connector = createGreenhouseConnector(list)
    const panel = connector.scopeParameters(
      panelScopeRequest('greenhouse-mozilla'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests } = await sync(list, recordedBoard('mozilla'))
    expect(requests).toEqual([
      'https://boards-api.greenhouse.io/v1/boards/mozilla/jobs?content=true&pay_transparency=true',
    ])
  })

  it('stores every ad of a recorded board and reports it complete', async () => {
    const posts = recordedBoard('mozilla')
    const { ads, result } = await sync(entry('mozilla'), () =>
      Response.json(recordedBody('mozilla')),
    )
    expect(ads.map((ad) => ad.externalId)).toEqual(
      posts.map((p) => String(p.id)),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3 },
    })
  })

  it('GH-AC03: two posts of one job for two countries are two ads, each with its own link and location', async () => {
    const [germany, uk] = recordedBoard('mozilla') as [Post, Post]
    expect(germany.internal_job_id).toBe(uk.internal_job_id)
    const { ads, result } = await sync(entry('mozilla'), [germany, uk])
    expect(result.complete).toBe(true)
    const read2 = ads.map((ad) => read(ad, 'greenhouse-mozilla'))
    expect(read2.map((ad) => [ad.id, ad.url, ad.locations])).toEqual([
      [String(germany.id), germany.absolute_url, ['Remote Germany']],
      [String(uk.id), uk.absolute_url, ['Remote UK']],
    ])
  })
})

describe('Greenhouse ad content', () => {
  const [germany, , ranges] = recordedBoard('mozilla') as [Post, Post, Post]
  const [usa] = recordedBoard('fundraiseup-usa') as [Post]
  const [usOnly] = recordedBoard('chainguard') as [Post]
  const seso = recordedBoard('sesolabor')

  async function readAd(post: Post, list = entry('mozilla')) {
    const { ads } = await sync(list, [post])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('GH-AC02: gives each field of GH-R02 through the read of current ads', async () => {
    const ad = await readAd(
      ranges,
      entry('mozilla', { companyName: 'Mozilla' }),
    )
    expect(ad).toMatchObject({
      id: '8220545',
      title:
        'Contract Staff Software Engineer - Performance Graphics (C++,Rust, WebGL)',
      company: 'Mozilla',
      url: 'https://job-boards.greenhouse.io/mozilla/jobs/8220545',
      locations: ['Remote Canada'],
      mode: null,
      hours: null,
      seniority: null,
      published: '2026-09-22T13:46:21.000Z',
      validTo: null,
    })
    // One salary per pay range, in whole units, with an unknown period.
    expect(ad.salaries).toEqual([
      {
        from: 145800,
        to: 186172,
        currency: 'CAD',
        period: null,
        contract: null,
        origin: 'employer',
      },
      {
        from: 131400,
        to: 154600,
        currency: 'CAD',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('GH-AC02: gives the description, escaped as entities by Greenhouse, as readable text', async () => {
    expect(germany.content).toMatch(/^&lt;h2&gt;&lt;strong&gt;The role/)
    const ad = await readAd(germany)
    expect(ad.description).toMatch(/^The role\n+You will help the Firefox/)
    expect(ad.description).not.toMatch(/<[a-z/]|&lt;|&gt;|&quot;/)
    // Entities of the HTML itself, escaped once more, read as their text.
    const [nbsp] = seso as [Post]
    expect(nbsp.content).toContain('&amp;nbsp;')
    expect((await readAd(nbsp, entry('sesolabor'))).description).not.toMatch(
      /&[a-z]+;/,
    )
  })

  it('GH-AC02: stores the description HTML with the entities decoded once', async () => {
    const { ads } = await sync(entry('mozilla'), [germany])
    const description = ads[0]!.content.description as string
    expect(description).toMatch(/^<h2><strong>The role<\/strong><\/h2>\n<p>/)
    expect(description).toContain('<span style="font-weight: 400;">')
    const { ads: seso1 } = await sync(entry('sesolabor'), [seso[0]!])
    expect(seso1[0]!.content.description).toContain('&nbsp;')
  })

  it("GH-AC02: gives the link to the company's own page and the company name of the entry, whatever the post names", async () => {
    expect(usa.company_name).toBe('Fundraise Up - USA')
    const list = companySources.find(
      (e): e is GreenhouseCompanySource =>
        e.service === 'greenhouse' && e.company === 'fundraiseup-usa',
    )!
    const ad = await readAd(usa, list)
    expect(ad).toMatchObject({
      company: 'Fundraise Up',
      source: 'Fundraise Up · Greenhouse',
      url: 'https://fundraiseup.com/careers/4741315005/?gh_jid=4741315005',
      locations: ['USA (EST and CST) - Remote'],
      published: '2026-10-07T14:13:19.000Z',
      // Greenhouse also gives the range in the company's own `metadata`,
      // which is not read: one salary, from the pay range.
      salaries: [
        {
          from: 106800,
          to: 116250,
          currency: 'USD',
          period: null,
          contract: null,
          origin: 'employer',
        },
      ],
      // The work mode stays unknown, also for a location reading "Remote".
      mode: null,
      hours: null,
      seniority: null,
      validTo: null,
    })
  })

  it('GH-AC02: gives no salary when the post gives no pay range', async () => {
    expect(germany.pay_input_ranges).toEqual([])
    expect((await readAd(germany)).salaries).toEqual([])
  })

  it('GH-AC02: leaves the work mode unknown for a post whose location reads hybrid', async () => {
    const hybrid = seso.find((post) =>
      String(record(post.location).name).startsWith('Hybrid'),
    )!
    expect((await readAd(hybrid, entry('sesolabor'))).mode).toBeNull()
  })

  it('GH-AC02: leaves out a reversed pay range, and the location and publication date unknown when Greenhouse gives none', async () => {
    // ASSUMPTION(oferty-pracy-amk.3/ASM-1): a post built from a recorded one.
    const post = builtPost(ranges, {
      location: { name: '  ' },
      first_published: null,
      pay_input_ranges: [
        { min_cents: 200000, max_cents: 100000, currency_type: 'USD' },
        { min_cents: null, max_cents: 5000000, currency_type: 'USD' },
        { min_cents: null, max_cents: null, currency_type: 'USD' },
      ],
    })
    const ad = await readAd(post)
    expect(ad.locations).toEqual([])
    expect(ad.published).toBeNull()
    expect(ad.salaries).toEqual([
      {
        from: null,
        to: 50000,
        currency: 'USD',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is GreenhouseCompanySource =>
        e.service === 'greenhouse' && e.company === 'mozilla',
    )!
    const ad = await readAd(germany, list)
    expect(ad.company).toBe('Mozilla')
    expect(ad.source).toBe('Mozilla · Greenhouse')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses a recorded ad whose text limits remote work to the United States as excluded', async () => {
    const ad = await readAd(usOnly, entry('chainguard'))
    expect(ad.description).toContain('Location: US Only')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

describe('Greenhouse completeness', () => {
  const [a, b, c] = recordedBoard('mozilla') as [Post, Post, Post]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(entry('mozilla'), [
      a,
      // ASSUMPTION(oferty-pracy-amk.3/ASM-1): a post built from a recorded one.
      builtPost(b, { title: '  ' }),
      c,
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(a.id), String(c.id)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a post without an identifier', async () => {
    // ASSUMPTION(oferty-pracy-amk.3/ASM-1): a post built from a recorded one.
    const { ads, result } = await sync(entry('mozilla'), [
      builtPost(a, { id: undefined }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([String(c.id)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty board, as Remote.com answers it, is complete', async () => {
    expect(recordedBody('remotecom')).toEqual({ jobs: [], meta: { total: 0 } })
    const { ads, result } = await sync(entry('remotecom'), () =>
      Response.json(recordedBody('remotecom')),
    )
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing board fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(greenhouseListNotFound))
    expect(greenhouseListNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const [general] = recordedBoard('sesolabor').filter(
      (post) => post.title === 'General Application',
    ) as [Post]
    const [community] = recordedBoard('sourcegraph91') as [Post]
    const built = [
      'Talent Pool: Fullstack Engineer (m/f/d)',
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
    const response = [
      general,
      community,
      ...[...built, ...kept].map((title, i) =>
        // ASSUMPTION(oferty-pracy-amk.3/ASM-1): a post built from a recorded one.
        builtPost(a, { id: 9_000_000 + i, title }),
      ),
    ]
    const { ads, result } = await sync(entry('mozilla'), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('CL-R13: skips the general application of a recorded board and stores its six jobs, complete', async () => {
    const posts = recordedBoard('sesolabor')
    const { ads, result } = await sync(entry('sesolabor'), posts)
    expect(ads.map((ad) => ad.content.title)).toEqual(
      posts
        .map((post) => post.title.trim())
        .filter((title) => title !== 'General Application'),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 7, skipped: 1, stored: 6 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [
      [],
      { meta: { total: 0 } },
      { jobs: {}, meta: { total: 0 } },
      { jobs: [] },
      { jobs: [], meta: {} },
      { jobs: [], meta: { total: '0' } },
    ])
      await expect(
        sync(entry('mozilla'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Greenhouse response has an unexpected shape'),
      )
    await expect(
      sync(entry('mozilla'), () => new Response('nope', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('mozilla'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Greenhouse HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createGreenhouseConnector(entry('mozilla'), {
      fetch: greenhouseService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'greenhouse', company: 'stripe', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Greenhouse scope')
  })
})

describe('Greenhouse failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createGreenhouseConnector(entry('mozilla'), {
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
    ).rejects.toThrow('Greenhouse HTTP 503')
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
    const connector = createGreenhouseConnector(entry('mozilla'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Greenhouse response too large')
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
    const connector = createGreenhouseConnector(entry('mozilla'), {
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
