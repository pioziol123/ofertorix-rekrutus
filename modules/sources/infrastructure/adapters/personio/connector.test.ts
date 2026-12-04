import { describe, expect, it, vi } from 'vitest'
import {
  builtPosition,
  field,
  idOf,
  list,
  personioService,
  recordedList,
  recordedNotFound,
  recordedPosition,
  recordedPositions,
  recordedResponse,
  titleOf,
  withLeadingText,
} from '../../../../../tests/fixtures/personio/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type PersonioCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  createPersonioConnector,
  personioListNotFound,
  readPositions,
} from './connector.ts'

/** The entry of PS-R01. */
const vivid = companySources.find(
  (e): e is PersonioCompanySource =>
    e.service === 'personio' && e.company === 'vivid',
)!

const entry = (
  company: string,
  changes: Partial<PersonioCompanySource> = {},
): PersonioCompanySource => ({
  service: 'personio',
  company,
  companyName: company === 'vivid' ? 'Vivid Money' : company,
  enabled: true,
  ...changes,
})

async function sync(
  list: PersonioCompanySource,
  answer: readonly string[] | (() => Response),
) {
  const service = personioService({ [list.company]: answer })
  const connector = createPersonioConnector(list, {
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

describe('the source catalogue of Personio company lists', () => {
  it('PS-AC01: holds the list of PS-R01, enabled and read on its address, as "Vivid Money · Personio"', async () => {
    const connector = sourceConnectors.get('personio-vivid')
    expect(sourceName('personio-vivid')).toBe('Vivid Money · Personio')
    expect(connector.enabled()).toBe(true)
    expect(connector.scopeParameters()).toMatchObject({
      service: 'personio',
      company: 'vivid',
    })
    const { requests } = await sync(vivid, recordedResponse('quantum'))
    expect(requests).toEqual(['https://vivid.jobs.personio.de/xml'])
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('personio-')),
    ).toEqual(['personio-vivid'])
  })

  it('CL-AC01: knows every Personio list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'personio')
    expect(lists).toHaveLength(1)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`personio-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Personio`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the list is scheduled and marks ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    const connector = sourceConnectors.get('personio-vivid')
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
  })
})

describe('Personio read', () => {
  it('CL-AC04: reads the whole list on its address whatever scope the request carries', async () => {
    const connector = createPersonioConnector(vivid)
    const panel = connector.scopeParameters(panelScopeRequest('personio-vivid'))
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
    const { requests } = await sync(vivid, recordedResponse('vivid'))
    expect(requests).toEqual(['https://vivid.jobs.personio.de/xml'])
  })

  it('stores every ad of the recorded list and reports it complete', async () => {
    const { ads, result } = await sync(vivid, recordedResponse('vivid'))
    expect(ads.map((ad) => ad.externalId)).toEqual(
      recordedPositions('vivid').map(idOf),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, stored: 6 },
    })
  })

  it('reads each position as its elements, with repeated elements as a list', () => {
    const [position] = readPositions(
      list([recordedPosition('vivid', '2905674')]),
    )
    expect(position).toMatchObject({
      id: '2905674',
      name: 'Head of Security',
      office: 'Remote',
      additionalOffices: { office: ['Limassol', 'Berlin', 'Barcelona'] },
      salaryInformation: { min: '120000.00', currencyCode: 'EUR' },
    })
  })

  it('refuses a company identifier that is not a host label', () => {
    const connector = createPersonioConnector(entry('evil.com/x'))
    return expect(
      connector.fetch(
        connector.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorError)
  })
})

describe('Personio ad content', () => {
  const sections = recordedPosition('vivid', '2781380')
  const offices = recordedPosition('vivid', '2905674')
  const minimum = recordedPosition('vivid', '2818897')
  const entryLevel = recordedPosition('vivid', '2529293')

  async function readAd(position: string, list = vivid) {
    const { ads } = await sync(list, [position])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(list))
  }

  it('PS-AC02: gives each field of PS-R02 through the read of current ads', async () => {
    const ad = await readAd(offices)
    expect(ad).toMatchObject({
      id: '2905674',
      title: 'Head of Security',
      company: 'Vivid Money',
      source: 'Vivid Money · Personio',
      url: 'https://vivid.jobs.personio.de/job/2905674',
      locations: ['Remote', 'Limassol', 'Berlin', 'Barcelona'],
      mode: null,
      hours: 'full-time, permanent',
      seniority: 'experienced',
      published: new Date(field(offices, 'createdAt')!).toISOString(),
      validTo: null,
      salaries: [
        {
          from: 120000,
          to: 130000,
          currency: 'EUR',
          period: 'Year',
          contract: null,
          origin: 'employer',
        },
      ],
    })
    expect(ad.published).toBe('2026-11-25T14:52:55.000Z')
  })

  it('PS-AC02: makes the link of the company identifier and the ad number', async () => {
    const ad = await readAd(sections)
    expect(ad.url).toBe('https://vivid.jobs.personio.de/job/2781380')
    // Personio's own apply link, not read, points to the same page.
    expect(field(sections, 'applyUrl')).toBe(ad.url)
  })

  it('PS-AC02: gives a description holding every section under its heading, in order', async () => {
    const ad = await readAd(sections)
    const headings = [
      'About The Role',
      'Your Mission',
      'Your Profile',
      'Why Join Vivid?',
      'Compensation range',
      'About Vivid',
    ]
    let at = -1
    for (const heading of headings) {
      const next = ad.description.indexOf(`${heading}\n`, at + 1)
      expect(next, heading).toBeGreaterThan(at)
      at = next
    }
    expect(ad.description).toMatch(/^About The Role\nVivid Money S\.A\. is/)
    expect(ad.description).toContain('Own the commercial plan for Austria')
    expect(ad.description).not.toMatch(/<[a-z/]/)
    const { ads } = await sync(vivid, [sections])
    const stored = ads[0]!.content.description as string
    expect(stored).toMatch(
      /^About The Role\nVivid Money S\.A\. is <strong>establishing a branch/,
    )
    expect(stored).toMatch(/<\/li><\/ul>\n\nYour Profile\n<ul>/)
  })

  it('PS-AC02: leaves out a section without content', async () => {
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
    const empty = sections.replace(
      /(<name>Why Join Vivid\?<\/name>\s*<value>\s*)<!\[CDATA\[[\s\S]*?\]\]>/,
      '$1<![CDATA[<p> </p>]]>',
    )
    expect(empty).not.toBe(sections)
    const ad = await readAd(empty)
    expect(ad.description).not.toContain('Why Join Vivid?')
    expect(ad.description).toContain('Compensation range\n')
  })

  it('PS-AC02: gives the locations of the main office and each additional office, once each', async () => {
    expect((await readAd(offices)).locations).toEqual([
      'Remote',
      'Limassol',
      'Berlin',
      'Barcelona',
    ])
    const remoteAdded = recordedPosition('vivid', '2740249')
    expect((await readAd(remoteAdded)).locations).toEqual([
      'Limassol',
      'Remote',
    ])
    expect((await readAd(sections)).locations).toEqual(['Austria'])
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
    const repeated = offices.replace(
      '<office>Berlin</office>',
      '<office>Remote</office>',
    )
    expect((await readAd(repeated)).locations).toEqual([
      'Remote',
      'Limassol',
      'Barcelona',
    ])
  })

  it('PS-AC02: leaves the work mode unknown, also for an office named "Remote"', async () => {
    const ad = await readAd(offices)
    expect(field(offices, 'office')).toBe('Remote')
    expect(ad.mode).toBeNull()
    expect(ad.locations).toContain('Remote')
  })

  it('PS-AC02: gives a salary with a minimum only with its currency, period and the employer as origin', async () => {
    expect(field(minimum, 'max')).toBeNull()
    expect((await readAd(minimum)).salaries).toEqual([
      {
        from: 80000,
        to: null,
        currency: 'EUR',
        period: 'Year',
        contract: null,
        origin: 'employer',
      },
    ])
  })

  it('PS-AC02: gives no salary when Personio gives none', async () => {
    expect(sections).not.toContain('salaryInformation')
    expect((await readAd(sections)).salaries).toEqual([])
    expect((await readAd(entryLevel)).salaries).toEqual([])
  })

  it('PS-AC02: reads each salary period Personio names and leaves out a reversed range', async () => {
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): positions built from a recorded one.
    const typed = (type: string) =>
      offices.replace('<type>yearly</type>', `<type>${type}</type>`)
    for (const [type, period] of [
      ['monthly', 'Month'],
      ['weekly', 'Week'],
      ['daily', 'Day'],
      ['hourly', 'Hour'],
      ['quarterly', null],
    ] as const)
      expect((await readAd(typed(type))).salaries[0]?.period, type).toBe(period)
    const reversed = offices.replace(
      '<min>120000.00</min>',
      '<min>140000.00</min>',
    )
    expect((await readAd(reversed)).salaries).toEqual([])
  })

  it('PS-AC02: gives the working time and the experience level as Personio writes them', async () => {
    const entryAd = await readAd(entryLevel)
    expect(entryAd.seniority).toBe('entry-level')
    expect(entryAd.hours).toBe('full-time, permanent')
    const acme = recordedPosition('acme', '1967986')
    const part = await readAd(acme, entry('acme'))
    expect(part.hours).toBe('part-time, intern')
    expect(part.seniority).toBe('student')
  })

  it('leaves the working time, experience level, publication date and locations unknown when Personio gives none', async () => {
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
    const bare = builtPosition(entryLevel, {
      schedule: null,
      employmentType: null,
      seniority: null,
      createdAt: 'not a date',
      office: null,
    })
    const ad = await readAd(bare)
    expect(ad.hours).toBeNull()
    expect(ad.seniority).toBeNull()
    expect(ad.published).toBeNull()
    expect(ad.locations).toEqual([])
    expect(ad.salaries).toEqual([])
  })

  it('keeps the position as read as its original record', async () => {
    const { ads } = await sync(vivid, [offices])
    expect(ads[0]!.content.sourceRecord).toEqual(
      readPositions(list([offices]))[0],
    )
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(offices)
    expect(ad.company).toBe('Vivid Money')
    expect(ad.source).toBe('Vivid Money · Personio')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): Vivid's recorded remote ad, whose
    // text does not state the limit, built with one.
    const limited = withLeadingText(
      offices,
      '<p>This role is remote, US Only.</p>',
    )
    const ad = await readAd(limited)
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Personio completeness', () => {
  const [a, b, c] = recordedPositions('vivid') as [string, string, string]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync(vivid, [
      a,
      // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
      builtPosition(b, { name: null }),
      c,
      // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a recorded position listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(a), idOf(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a position without an identifier', async () => {
    // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
    const { ads, result } = await sync(vivid, [
      builtPosition(a, { id: null }),
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([idOf(c)])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 1, stored: 1 },
    })
  })

  it('CL-AC09: an empty list, as Personio answers it, is complete', async () => {
    expect(recordedPositions('quantum')).toEqual([])
    const { ads, result } = await sync(vivid, recordedResponse('quantum'))
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: a missing list fails with a message that the list was not found', async () => {
    await expect(
      sync(entry('nosuchcompany'), recordedNotFound),
    ).rejects.toThrow(new ConnectorError(personioListNotFound))
    expect(personioListNotFound).toMatch(/not found/)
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
    const response = [...skipped, ...kept].map((title, i) =>
      // ASSUMPTION(oferty-pracy-amk.12/ASM-1): a position built from a recorded one.
      builtPosition(a, { id: String(9_000_000 + i), name: title }),
    )
    const { ads, result } = await sync(vivid, response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it("CL-R13: skips Acme's recorded open application and stores its jobs, complete", async () => {
    const positions = recordedPositions('acme')
    const { ads, result } = await sync(entry('acme'), recordedResponse('acme'))
    expect(ads.map((ad) => ad.content.title)).toEqual(
      positions
        .map(titleOf)
        .filter((t) => t !== 'Initiativbewerbung (Festanstellung)'),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { received: 3, skipped: 1, stored: 2 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of [
      '<rss><channel></channel></rss>',
      '<workzag-jobs><position></workzag-jobs>',
      '{"jobs":[]}',
      recordedList('vivid').slice(0, 2000),
    ])
      await expect(
        sync(vivid, () => new Response(body, { status: 200 })),
      ).rejects.toThrow(
        new ConnectorError('Personio response has an unexpected shape'),
      )
    await expect(
      sync(vivid, () => new Response('', { status: 403 })),
    ).rejects.toThrow('Personio HTTP 403')
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createPersonioConnector(vivid, {
      fetch: personioService({}).fetch,
    })
    await expect(
      connector.fetch(
        { service: 'personio', company: 'evil', adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Personio scope')
  })
})

describe('Personio failures (CL-AC11)', () => {
  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createPersonioConnector(vivid, {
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
    ).rejects.toThrow('Personio HTTP 503')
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
    const connector = createPersonioConnector(vivid, {
      fetch: async () => new Response(body, { status: 200 }),
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Personio response too large')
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
    const connector = createPersonioConnector(vivid, {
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
