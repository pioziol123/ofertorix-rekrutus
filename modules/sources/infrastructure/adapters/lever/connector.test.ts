import { describe, expect, it, vi } from 'vitest'
import {
  builtPosting,
  leverService,
  recordedList,
  recordedNotFound,
  type Posting,
} from '../../../../../tests/fixtures/lever/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type LeverCompanySource,
} from '../../../domain/company-sources.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createLeverConnector, leverListNotFound } from './connector.ts'

const entry = (
  company: string,
  changes: Partial<LeverCompanySource> = {},
): LeverCompanySource => ({
  service: 'lever',
  company,
  companyName: company === 'truv' ? 'Truv' : company,
  region: 'us',
  enabled: true,
  ...changes,
})

async function sync(
  list: LeverCompanySource,
  answer: unknown[] | (() => Response),
) {
  const host = list.region === 'eu' ? 'api.eu.lever.co' : 'api.lever.co'
  const service = leverService({ [`${host}/${list.company}`]: answer })
  const connector = createLeverConnector(list, {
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

const leverNames = [
  ['lever-1inch', '1inch · Lever', 'us'],
  ['lever-contentsquare', 'Contentsquare · Lever', 'us'],
  ['lever-truv', 'Truv · Lever', 'us'],
  ['lever-metabase', 'Metabase · Lever', 'us'],
  ['lever-superside', 'Superside · Lever', 'us'],
  ['lever-toptal', 'Toptal · Lever', 'us'],
  ['lever-fly', 'Fly.io · Lever', 'us'],
  ['lever-coinspaid', 'Coinspaid · Lever', 'eu'],
  ['lever-pnlfin', 'Finom · Lever', 'eu'],
] as const

describe('the source catalogue of Lever company lists', () => {
  it('L1-AC01: holds the nine lists of L1-R01, each enabled and read in its region', () => {
    for (const [id, name, region] of leverNames) {
      const connector = sourceConnectors.get(id)
      expect(sourceName(id)).toBe(name)
      expect(connector.enabled(), id).toBe(true)
      expect(connector.scopeParameters()).toMatchObject({
        service: 'lever',
        region,
      })
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('lever-')),
    ).toEqual(leverNames.map(([id]) => id))
  })

  it('CL-AC01: knows every company list by its id and display name, and no two sources share an id', () => {
    for (const list of companySources) {
      const id = companySourceId(list)
      // Ashby's identifier is lower-cased (AS-R03); its tests cover it.
      if (list.service === 'lever')
        expect(id).toBe(`${list.service}-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('each list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const [id] of leverNames) {
      expect(sourceConnectors.get(id).scheduled).toBe(true)
      expect(sourceConnectors.get(id).infersUnavailabilityFromAbsence).toBe(
        true,
      )
    }
  })
})

describe('Lever read', () => {
  it('CL-AC04: reads the whole list in its region whatever scope the request carries', async () => {
    const us = createLeverConnector(entry('truv'))
    const panel = us.scopeParameters(panelScopeRequest('lever-truv'))
    const scoped = us.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(us.scopeParameters()))
    expect(hash(scoped)).toBe(hash(us.scopeParameters()))
    const { requests } = await sync(entry('truv'), recordedList('truv'))
    expect(requests).toEqual([
      'https://api.lever.co/v0/postings/truv?mode=json',
    ])
    const eu = await sync(
      entry('coinspaid', { region: 'eu' }),
      recordedList('coinspaid'),
    )
    expect(eu.requests).toEqual([
      'https://api.eu.lever.co/v0/postings/coinspaid?mode=json',
    ])
  })

  it('stores every ad of a recorded list and reports it complete', async () => {
    const postings = recordedList('contentsquare')
    const { ads, result } = await sync(entry('contentsquare'), postings)
    expect(ads.map((ad) => ad.externalId)).toEqual(postings.map((p) => p.id))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, stored: 3 },
    })
  })
})

describe('Lever ad content', () => {
  const [hourly, yearly] = recordedList('truv') as [Posting, Posting]
  const [onsite, hybrid] = recordedList('coinspaid') as [Posting, Posting]

  async function readAd(posting: Posting, list = entry('truv')) {
    const { ads } = await sync(list, [posting])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('L1-AC02: gives each field of L1-R02 through the read of current ads', async () => {
    const ad = await readAd(hourly)
    expect(ad).toMatchObject({
      id: hourly.id,
      title: 'Community & Content Lead',
      company: 'Truv',
      url: hourly.hostedUrl,
      locations: ['Remote'],
      mode: 'remote',
      hours: 'Remote',
      published: new Date(hourly.createdAt as number).toISOString(),
      seniority: null,
      validTo: null,
      salaries: [
        {
          from: 25,
          to: 45,
          currency: 'USD',
          period: 'Hour',
          contract: null,
          origin: 'employer',
        },
      ],
    })
    const lists = hourly.lists as { text: string }[]
    expect(ad.description).toContain(
      (hourly.descriptionPlain as string).slice(0, 60),
    )
    for (const list of lists) expect(ad.description).toContain(list.text)
    expect(ad.description).toContain(
      (hourly.additionalPlain as string).trim().slice(0, 40),
    )
    // The list's HTML becomes plain text.
    expect(ad.description).not.toMatch(/<[a-z]/)
  })

  it('L1-AC02: puts the main text, each list under its heading and the additional information in order', async () => {
    // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
    const posting = builtPosting(yearly, {
      descriptionPlain: 'Main text.',
      lists: [
        { text: 'Requirements', content: '<li>PHP</li><li>SQL</li>' },
        { text: '', content: '' },
      ],
      additionalPlain: 'Additional information.',
    })
    const ad = await readAd(posting)
    expect(ad.description).toBe(
      'Main text.\n\nRequirements\nPHP\nSQL\n\nAdditional information.',
    )
  })

  it('L1-AC02: gives the yearly salary range and no salary without a range', async () => {
    expect((await readAd(yearly)).salaries).toEqual([
      {
        from: 180000,
        to: 270000,
        currency: 'USD',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
    expect((await readAd(onsite, entry('coinspaid'))).salaries).toEqual([])
    expect(
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      (await readAd(builtPosting(yearly, { salaryRange: { min: 9, max: 1 } })))
        .salaries,
    ).toEqual([])
  })

  it('L1-AC02: gives the work mode of each workplace type, unknown when none is given', async () => {
    const list = entry('coinspaid', { region: 'eu' })
    expect((await readAd(yearly)).mode).toBe('remote')
    expect((await readAd(hybrid, list)).mode).toBe('hybrid')
    expect((await readAd(onsite, list)).mode).toBe('office')
    expect(
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      (await readAd(builtPosting(onsite, { workplaceType: undefined }), list))
        .mode,
    ).toBeNull()
    expect(
      (
        await readAd(
          // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
          builtPosting(onsite, { workplaceType: 'unspecified' }),
          list,
        )
      ).mode,
    ).toBeNull()
  })

  it('L1-AC02: gives every location, or the single location without the list', async () => {
    const [many] = recordedList('contentsquare') as [Posting]
    const categories = many.categories as Record<string, unknown>
    expect((await readAd(many, entry('contentsquare'))).locations).toEqual(
      categories.allLocations,
    )
    expect(
      (
        await readAd(
          // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
          builtPosting(many, {
            categories: { ...categories, allLocations: undefined },
          }),
          entry('contentsquare'),
        )
      ).locations,
    ).toEqual([categories.location])
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const list = entry('truv', { companyName: 'Truv Inc.' })
    const ad = await readAd(
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      builtPosting(yearly, { categories: { commitment: 'Full-time' } }),
      list,
    )
    expect(ad.company).toBe('Truv Inc.')
    expect(ad.source).toBe('Truv · Lever')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const ad = await readAd(
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      builtPosting(yearly, {
        descriptionPlain:
          'This is a remote role. Candidates must be located in the United States.',
        // The original record says nothing about the restriction: the
        // assessment reads the stored content.
      }),
    )
    expect(ad.mode).toBe('remote')
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Lever completeness', () => {
  const postings = recordedList('contentsquare') as [Posting, Posting, Posting]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(entry('contentsquare'), [
      postings[0],
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      builtPosting(postings[1], { text: '  ' }),
      postings[2],
      postings[0],
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([
      postings[0].id,
      postings[2].id,
    ])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC09: an empty answer of a list without a filter is complete', async () => {
    const empty = recordedList('1inch')
    expect(empty).toEqual([])
    expect((await sync(entry('1inch'), empty)).result.complete).toBe(true)
  })

  it('CL-AC10: a missing list fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('no-such-board'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(leverListNotFound))
    expect(leverListNotFound).toMatch(/not found/)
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
    const response = [...titles.skipped, ...titles.kept].map((text, i) =>
      // ASSUMPTION(oferty-pracy-amk.1/ASM-1): a posting built from a recorded one.
      builtPosting(postings[0], { id: `posting-${i}`, text }),
    )
    const { ads, result } = await sync(entry('contentsquare'), response)
    expect(ads.map((ad) => ad.content.title)).toEqual(titles.kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    await expect(
      sync(entry('truv'), () => Response.json({ postings: [] })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('truv'), () => new Response('nope', { status: 200 })),
    ).rejects.toThrow(ConnectorError)
    await expect(
      sync(entry('truv'), () => new Response('', { status: 403 })),
    ).rejects.toThrow('Lever HTTP 403')
  })
})

describe('Lever failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const sleep = vi.fn(async () => {})
    const connector = createLeverConnector(entry('truv'), {
      fetch: fetcher,
      sleep,
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Lever HTTP 503')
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
    const connector = createLeverConnector(entry('truv'), {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Lever response too large')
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
    const connector = createLeverConnector(entry('truv'), {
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
