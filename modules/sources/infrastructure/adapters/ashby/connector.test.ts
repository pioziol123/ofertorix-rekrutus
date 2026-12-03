import { describe, expect, it, vi } from 'vitest'
import {
  ashbyService,
  builtJob,
  recordedBoard,
  recordedNotFound,
  type Job,
} from '../../../../../tests/fixtures/ashby/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type AshbyCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { ashbyListNotFound, createAshbyConnector } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<AshbyCompanySource> = {},
): AshbyCompanySource => ({
  service: 'ashby',
  company,
  companyName: company,
  enabled: true,
  ...changes,
})

async function sync(
  list: AshbyCompanySource,
  answer: Job[] | (() => Response),
) {
  const service = ashbyService({ [list.company]: answer })
  const connector = createAshbyConnector(list, {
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

/** The company lists of AS-R01: board name as written and company name. */
const ashbyLists: readonly (readonly [string, string])[] = [
  ['block-labs', 'Block Labs'],
  ['Cyberhaven', 'Cyberhaven'],
  ['lemlist', 'lemlist'],
  ['ruby-labs', 'Ruby Labs'],
  ['chilipiper', 'Chili Piper'],
  ['roompricegenie', 'RoomPriceGenie'],
  ['theydo', 'TheyDo'],
  ['zapier', 'Zapier'],
  ['keyrock', 'Keyrock'],
  ['tigerdata', 'Tiger Data'],
  ['patrianna', 'Patrianna'],
  ['1password', '1Password'],
  ['lightdash', 'Lightdash'],
  ['deepnote', 'Deepnote'],
  ['goteleport', 'Teleport'],
  ['kit', 'Kit'],
  ['linear', 'Linear'],
  ['localstack', 'LocalStack'],
  ['mazedesign', 'Maze'],
  ['mistral.ai', 'Mistral AI'],
  ['n8n', 'n8n'],
  ['supabase', 'Supabase'],
  ['triggerdev', 'Trigger.dev'],
  ['expensify', 'Expensify'],
  ['helpscout', 'Help Scout'],
  ['kraken.com', 'Kraken'],
  ['nango', 'Nango'],
  ['oyster', 'Oyster'],
  ['revenuecat', 'RevenueCat'],
  ['testgorilla', 'TestGorilla'],
  ['clickhouse', 'ClickHouse'],
  ['docker', 'Docker'],
  ['elevenlabs', 'ElevenLabs'],
  ['resend', 'Resend'],
  ['temporal', 'Temporal'],
  ['posthog', 'PostHog'],
  ['buffer', 'Buffer'],
  ['weaviate', 'Weaviate'],
  ['stickermule', 'Sticker Mule'],
  ['duck-duck-go', 'DuckDuckGo'],
  ['pandadoc', 'PandaDoc'],
  ['raycast', 'Raycast'],
  ['hadrian-automation', 'Hadrian'],
  ['baseten', 'Baseten'],
  ['whoop', 'WHOOP'],
  ['cowboyspace', 'Cowboy Space'],
  ['brainco', 'BrainCo'],
  ['AeroVect', 'AeroVect'],
  ['parallel', 'Parallel'],
  ['swarmaero', 'Swarm Aero'],
  ['Abridge', 'Abridge'],
  ['omni', 'Omni'],
  ['sunday', 'Sunday'],
  ['XDOF', 'XDOF'],
  ['periodic-labs', 'Periodic Labs'],
  ['cuspai', 'CuspAI'],
  ['droyd', 'Droyd'],
  ['chaidiscovery', 'Chai Discovery'],
  ['aiuc', 'AIUC'],
  ['Applied Compute', 'Applied Compute'],
  ['Capable', 'Capable'],
  ['generalintuition-medal', 'General Intuition'],
  ['town', 'Town'],
  ['luminai', 'Luminai'],
  ['superdial', 'SuperDial'],
  ['adaptivesecurity', 'Adaptive Security'],
  ['veeda-ai', 'Veeda AI'],
  ['welltheory', 'Well Theory'],
  ['Lance', 'Lance'],
  ['lapel', 'Lapel'],
  ['laurel', 'Laurel'],
  ['lightspark', 'Lightspark'],
  ['mystenlabs', 'Mysten Labs'],
  ['Raindrop', 'Raindrop'],
  ['sabi', 'Sabi'],
  ['American Terawatt', 'American Terawatt'],
  ['titan', 'Titan'],
  ['critical-energy', 'Critical Energy'],
  ['dittoai', 'Ditto AI'],
  ['MotherDuck', 'MotherDuck'],
  ['gridwise', 'Gridwise'],
  ['poolside', 'Poolside'],
  ['theacademysf', 'The Academy SF'],
  ['publicinterestco', 'Public Interest Co'],
  ['tachyon', 'Tachyon'],
  ['guild', 'Guild'],
  ['synctera', 'Synctera'],
]

const ashbyId = (board: string) =>
  `ashby-${board.toLowerCase().replaceAll(' ', '-')}`

describe('the source catalogue of Ashby company lists', () => {
  it('AS-AC01: holds the 87 lists of AS-R01, each enabled, with the identifier of AS-R03 and the display name "<company> · Ashby"', () => {
    expect(ashbyLists).toHaveLength(87)
    for (const [board, company] of ashbyLists) {
      const id = ashbyId(board)
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(`${company} · Ashby`)
      expect(connector.enabled(), id).toBe(true)
      // The list is read with the board name as written.
      expect(connector.scopeParameters()).toMatchObject({
        service: 'ashby',
        company: board,
      })
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('ashby-')),
    ).toEqual(ashbyLists.map(([board]) => ashbyId(board)))
    expect(sourceName('ashby-zapier')).toBe('Zapier · Ashby')
    expect(sourceName('ashby-mistral.ai')).toBe('Mistral AI · Ashby')
    expect(sourceName('ashby-applied-compute')).toBe('Applied Compute · Ashby')
    expect(sourceName('ashby-raycast')).toBe('Raycast · Ashby')
    expect(sourceName('ashby-cyberhaven')).toBe('Cyberhaven · Ashby')
  })

  it('CL-AC01: knows every Ashby list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'ashby')
    expect(lists).toHaveLength(87)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(ashbyId(list.company))
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Ashby`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [board] of ashbyLists) {
      const connector = sourceConnectors.get(ashbyId(board))
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Ashby read', () => {
  it('CL-AC04: reads the whole board with compensation whatever scope the request carries', async () => {
    const list = entry('clickhouse')
    const connector = createAshbyConnector(list)
    const panel = connector.scopeParameters(
      panelScopeRequest('ashby-clickhouse'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests } = await sync(list, recordedBoard('clickhouse'))
    expect(requests).toEqual([
      'https://api.ashbyhq.com/posting-api/job-board/clickhouse?includeCompensation=true',
    ])
  })

  it('AS-R03: reads a board whose name holds a space with the name as written', async () => {
    const list = entry('Applied Compute')
    expect(companySourceId(list)).toBe('ashby-applied-compute')
    const { requests } = await sync(list, recordedBoard('raycast'))
    expect(requests).toEqual([
      'https://api.ashbyhq.com/posting-api/job-board/Applied%20Compute?includeCompensation=true',
    ])
  })

  it('stores every ad of a recorded board and reports it complete', async () => {
    const jobs = recordedBoard('clickhouse')
    const { ads, result } = await sync(entry('clickhouse'), jobs)
    expect(ads.map((ad) => ad.externalId)).toEqual(jobs.map((j) => j.id))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 2, stored: 2 },
    })
  })
})

describe('Ashby ad content', () => {
  const [tiered, remoteNull] = recordedBoard('clickhouse') as [Job, Job]
  const [hybrid] = recordedBoard('aerovect') as [Job]
  const [none] = recordedBoard('xdof') as [Job]
  const [hourly] = recordedBoard('sunday') as [Job]
  const [intern] = recordedBoard('generalintuition-medal') as [Job]
  const [bonus, twice] = recordedBoard('temporal') as [Job, Job]
  const [once] = recordedBoard('lance') as [Job]

  async function readAd(job: Job, list = entry('clickhouse')) {
    const { ads } = await sync(list, [job])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('AS-AC02: gives each field of AS-R02 through the read of current ads', async () => {
    const ad = await readAd(
      tiered,
      entry('clickhouse', { companyName: 'ClickHouse' }),
    )
    expect(ad).toMatchObject({
      id: tiered.id,
      title: 'Langfuse - Senior Product Designer',
      company: 'ClickHouse',
      url: tiered.jobUrl,
      locations: [
        'Germany',
        'Poland',
        'Portugal',
        'France',
        'United Kingdom',
        'Spain',
        'Italy',
        'Eastern US',
        'The Netherlands',
        'Switzerland',
      ],
      mode: 'remote',
      hours: 'FullTime',
      published: '2026-11-20T14:38:33.614Z',
      seniority: null,
      validTo: null,
    })
    // Three tiers, each with a yearly salary; equity is not salary.
    expect(ad.salaries).toEqual([
      {
        from: 158000,
        to: 216500,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
      {
        from: 142200,
        to: 194850,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
      {
        from: 90000,
        to: 160000,
        currency: 'EUR',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
    // The description as Ashby gives it, read as plain text.
    expect(ad.description).toContain('Why Design at Langfuse')
    expect(ad.description).not.toMatch(/<[a-z]/)
  })

  it('AS-AC02: stores the description HTML as Ashby gives it', async () => {
    const { ads } = await sync(entry('clickhouse'), [tiered])
    expect(ads[0]!.content.description).toBe(
      (tiered.descriptionHtml as string).trim(),
    )
  })

  it('AS-AC02: gives the work mode of each workplace type, a hybrid job flagged remote as hybrid, unknown when none is given', async () => {
    expect(tiered.isRemote).toBe(true)
    expect((await readAd(tiered)).mode).toBe('remote')
    expect(remoteNull.isRemote).toBeNull()
    expect((await readAd(remoteNull)).mode).toBe('remote')
    expect([hybrid.workplaceType, hybrid.isRemote]).toEqual(['Hybrid', true])
    expect((await readAd(hybrid, entry('AeroVect'))).mode).toBe('hybrid')
    expect((await readAd(hourly, entry('sunday'))).mode).toBe('office')
    expect(none.workplaceType).toBeNull()
    expect((await readAd(none, entry('XDOF'))).mode).toBeNull()
  })

  it('AS-AC02: gives the working time as the employment type', async () => {
    expect((await readAd(intern, entry('generalintuition-medal'))).hours).toBe(
      'Intern',
    )
    expect((await readAd(once, entry('Lance'))).hours).toBe('Contract')
  })

  it('AS-AC02: gives the main and every other location, trimmed, empty and repeated ones left out', async () => {
    expect((await readAd(hybrid, entry('AeroVect'))).locations).toEqual([
      'Hybrid',
      'Italy',
      'Poland',
      'London',
      'Paris',
      'Remote',
      'Toronto  - Remote',
      'Atlanta - Hybrid',
      'South San Francisco - Hybrid',
    ])
    expect((await readAd(none, entry('XDOF'))).locations).toEqual([
      'Jakarta Onsite',
    ])
    // Ashby repeats the main location among the other ones.
    expect((await readAd(twice, entry('temporal'))).locations).toEqual([
      'United States (Remote)',
      'Seattle, Washington',
    ])
    // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
    const empty = builtJob(intern, {
      secondaryLocations: [{ location: ' ' }, {}, { location: 'London' }],
    })
    expect(
      (await readAd(empty, entry('generalintuition-medal'))).locations,
    ).toEqual(['New York City', 'London'])
  })

  it('AS-AC02: gives an hourly, a monthly and a one-time salary with their periods, and no salary without compensation', async () => {
    expect((await readAd(hourly, entry('sunday'))).salaries).toEqual([
      {
        from: 32,
        to: 32,
        currency: 'USD',
        period: 'Hour',
        contract: null,
        origin: 'employer',
      },
    ])
    expect(
      (await readAd(intern, entry('generalintuition-medal'))).salaries,
    ).toEqual([
      {
        from: 4000,
        to: 15000,
        currency: 'USD',
        period: 'Month',
        contract: null,
        origin: 'employer',
      },
    ])
    // A period Ashby gives other than a year, month, week, day or hour.
    expect((await readAd(once, entry('Lance'))).salaries).toEqual([
      {
        from: 900,
        to: 900,
        currency: 'USD',
        period: null,
        contract: null,
        origin: 'employer',
      },
    ])
    // Ashby gives compensation without tiers.
    expect(none.compensation).toMatchObject({ compensationTiers: [] })
    expect((await readAd(none, entry('XDOF'))).salaries).toEqual([])
    expect((await readAd(remoteNull)).salaries).toEqual([])
  })

  it('AS-AC02: gives one salary per range, identical ranges once, and no salary from a bonus or equity', async () => {
    expect((await readAd(bonus, entry('temporal'))).salaries).toEqual([
      {
        from: 266700,
        to: 350000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
      {
        from: 240000,
        to: 315000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('AS-AC02: gives a yearly and an hourly salary of one tier', async () => {
    // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
    const job = builtJob(hourly, {
      compensation: {
        compensationTiers: [
          {
            components: [
              {
                compensationType: 'Salary',
                interval: '1 YEAR',
                currencyCode: 'USD',
                minValue: 60000,
                maxValue: 70000,
              },
              {
                compensationType: 'Salary',
                interval: '1 HOUR',
                currencyCode: 'USD',
                minValue: 30,
                maxValue: null,
              },
            ],
          },
        ],
      },
    })
    expect((await readAd(job, entry('sunday'))).salaries).toEqual([
      {
        from: 60000,
        to: 70000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
      {
        from: 30,
        to: null,
        currency: 'USD',
        period: 'Hour',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('AS-AC02: gives no salary from an equity-only or a bonus-only compensation, nor from a reversed range', async () => {
    const only = (components: Record<string, unknown>[]) =>
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      builtJob(bonus, { compensation: { compensationTiers: [{ components }] } })
    const equity = {
      compensationType: 'EquityCashValue',
      interval: '1 YEAR',
      currencyCode: 'USD',
      minValue: 10000,
      maxValue: 20000,
    }
    const bonusOnly = { ...equity, compensationType: 'Bonus' }
    const reversed = { ...equity, compensationType: 'Salary', minValue: 30000 }
    const percentage = {
      compensationType: 'EquityPercentage',
      interval: 'NONE',
      currencyCode: null,
      minValue: null,
      maxValue: null,
    }
    for (const components of [[equity], [percentage], [bonusOnly], [reversed]])
      expect(
        (await readAd(only(components), entry('temporal'))).salaries,
      ).toEqual([])
    // A salary component without a numeric bound is no salary.
    expect(
      (
        await readAd(
          only([
            {
              ...equity,
              compensationType: 'Salary',
              minValue: null,
              maxValue: null,
            },
          ]),
          entry('temporal'),
        )
      ).salaries,
    ).toEqual([])
  })

  it('AS-AC02: leaves the publication date unknown when Ashby gives no valid date', async () => {
    // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
    const job = builtJob(hourly, { publishedAt: 'not a date' })
    expect((await readAd(job, entry('sunday'))).published).toBeNull()
    expect((await readAd(hourly, entry('sunday'))).published).toBe(
      '2025-12-30T19:24:28.048Z',
    )
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = companySources.find(
      (e): e is AshbyCompanySource =>
        e.service === 'ashby' && e.company === 'clickhouse',
    )!
    const ad = await readAd(tiered, list)
    // Ashby gives no company name: the entry's name is the ad's company.
    expect(ad.company).toBe('ClickHouse')
    expect(ad.source).toBe('ClickHouse · Ashby')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const ad = await readAd(
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      builtJob(tiered, {
        descriptionHtml:
          '<p>This is a remote role.</p><p>Candidates must be located in the United States.</p>',
        // The original record's plain description says nothing about the
        // restriction: the assessment reads the stored content.
      }),
    )
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Ashby completeness', () => {
  const [a, b] = recordedBoard('clickhouse') as [Job, Job]
  const [c] = recordedBoard('aerovect') as [Job]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(entry('clickhouse'), [
      a,
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      builtJob(b, { title: '  ' }),
      c,
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.id, c.id])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC09: an empty board, as Raycast answers it, is complete', async () => {
    const empty = recordedBoard('raycast')
    expect(empty).toEqual([])
    const { ads, result } = await sync(entry('raycast'), empty)
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing board fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(ashbyListNotFound))
    expect(ashbyListNotFound).toMatch(/not found/)
  })

  it('CL-AC13: stores exactly the real titles and reports the list complete', async () => {
    const titles = {
      skipped: [
        'General Application',
        'Talent Pool: Fullstack Engineer (m/f/d)',
        'Join our Talent Community to learn about future job opportunities!',
        'Account Executive - EMEA - Future opportunities',
        'Please send us your CV - Spontaneous Application',
      ],
      kept: [
        'General Counsel',
        'Application Security Engineer',
        'Talent Acquisition Partner',
        'Experienced Software Engineer',
        'Top talent wanted',
      ],
    }
    const response = [...titles.skipped, ...titles.kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.2/ASM-1): a job built from a recorded one.
      builtJob(a, { id: `job-${i}`, title }),
    )
    const { ads, result } = await sync(entry('clickhouse'), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(titles.kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('CL-R13: skips the six talent pools of a recorded board and stores its five jobs, complete', async () => {
    const jobs = recordedBoard('roompricegenie')
    const pools = jobs.filter((job) => job.title.startsWith('Talent Pool:'))
    expect(pools).toHaveLength(6)
    const { ads, result } = await sync(entry('roompricegenie'), jobs)
    expect(ads.map((ad) => ad.externalId)).toEqual(
      jobs.filter((job) => !pools.includes(job)).map((job) => job.id),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 11, skipped: 6, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [[], { apiVersion: '1' }, { jobs: {} }])
      await expect(
        sync(entry('clickhouse'), () => Response.json(body)),
      ).rejects.toThrow(
        new ConnectorError('Ashby response has an unexpected shape'),
      )
    await expect(
      sync(entry('clickhouse'), () => new Response('nope', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('clickhouse'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Ashby HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createAshbyConnector(entry('clickhouse'), {
      fetch: ashbyService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'ashby', company: 'zapier', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Ashby scope')
  })
})

describe('Ashby failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createAshbyConnector(entry('clickhouse'), {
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
    ).rejects.toThrow('Ashby HTTP 503')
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
    const connector = createAshbyConnector(entry('clickhouse'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Ashby response too large')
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
    const connector = createAshbyConnector(entry('clickhouse'), {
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
