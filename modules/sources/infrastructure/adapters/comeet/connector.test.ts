import { describe, expect, it, vi } from 'vitest'
import {
  builtCareersPage,
  chaosLabsPageWithoutAds,
  builtPosition,
  careersPageUrl,
  comeetService,
  companyUid,
  fakeKey,
  recordedCareersPage,
  recordedCompany,
  recordedPosition,
  recordedPositions,
  recordedRefused,
  withoutCareersKey,
  type ListAnswer,
  type Position,
  type RecordedCompany,
} from '../../../../../tests/fixtures/comeet/recorded.ts'
import { hash } from '../../../domain/canonical-hash.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import {
  companySourceId,
  companySourceName,
  companySources,
  type ComeetCompanySource,
} from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { sourceName } from '../../../domain/source-names.ts'
import { ConnectorError, type ConnectorAd } from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import {
  comeetKeyNotRead,
  comeetListNotFound,
  createComeetConnector,
  findComeetKey,
} from './connector.ts'

/** The entry of CM-R01 for a recorded company. */
const listOf = (company: RecordedCompany): ComeetCompanySource =>
  companySources.find(
    (e): e is ComeetCompanySource =>
      e.service === 'comeet' && e.company === company,
  )!

const muse = listOf('musegroup')
const chaos = listOf('chaoslabs')

// ASSUMPTION(oferty-pracy-amk.13/ASM-3): the list is asked with `details=true`,
// which gives the description sections as `details`.
const listUrl = (uid: string, key: string) =>
  `https://www.comeet.co/careers-api/2.0/company/${uid}/positions?token=${key}&details=true`

/**
 * Syncs a recorded company's list with its recorded careers page; `answer`
 * replaces its recorded list, `page` its recorded page.
 */
async function sync(
  company: RecordedCompany,
  answer?: ListAnswer,
  page?: string | (() => Response),
) {
  const recorded = recordedCompany(company)
  const service = comeetService(
    page === undefined ? recorded.pages : { [careersPageUrl[company]]: page },
    {
      [companyUid[company]]: {
        key: fakeKey[company],
        answer: answer ?? recordedPositions(company),
      },
    },
  )
  const connector = createComeetConnector(listOf(company), {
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

/** The error a sync ends with. */
async function failure(
  company: RecordedCompany,
  answer?: ListAnswer,
  page?: string | (() => Response),
) {
  const error = await sync(company, answer, page).then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ConnectorError)
  return error as ConnectorError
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

describe('the source catalogue of Comeet company lists', () => {
  it('CM-AC01: holds the three lists of CM-R01, enabled and without a filter, and no other', () => {
    const lists = companySources.filter((list) => list.service === 'comeet')
    expect(
      lists.map((list) => [
        companySourceId(list),
        sourceName(companySourceId(list)),
      ]),
    ).toEqual([
      ['comeet-musegroup', 'Muse Group · Comeet'],
      ['comeet-superplay', 'SuperPlay · Comeet'],
      ['comeet-chaoslabs', 'Chaos Labs · Comeet'],
    ])
    expect(lists.map((list) => list.enabled)).toEqual([true, true, true])
    expect(
      lists.map(
        (list) => list.service === 'comeet' && [list.uid, list.careersPage],
      ),
    ).toEqual([
      ['FA.001', 'https://www.mu.se/vacancies'],
      ['28.003', 'https://superplay.co/careers/'],
      ['E8.007', 'https://chaoslabs.xyz/careers'],
    ])
    for (const list of lists) {
      expect(list).not.toHaveProperty('filter')
      const connector = sourceConnectors.get(companySourceId(list))
      expect(connector.enabled()).toBe(true)
      expect(Object.keys(connector.scopeParameters()).sort()).toEqual([
        'adapterVersion',
        'company',
        'service',
        'uid',
      ])
    }
    expect(
      sourceConnectors.names().filter((name) => name.startsWith('comeet-')),
    ).toEqual(['comeet-musegroup', 'comeet-superplay', 'comeet-chaoslabs'])
  })

  it('CL-AC01: knows every Comeet list by its id and display name, and no two sources share an id', () => {
    const lists = companySources.filter((list) => list.service === 'comeet')
    expect(lists).toHaveLength(3)
    for (const list of lists) {
      const id = companySourceId(list)
      expect(id).toBe(`comeet-${list.company}`)
      expect(id).not.toContain(',')
      expect(sourceConnectors.get(id).name).toBe(id)
      expect(sourceName(id)).toBe(companySourceName(list))
      expect(sourceName(id)).toBe(`${list.companyName} · Comeet`)
    }
    const names = sourceConnectors.names()
    expect(new Set(names).size).toBe(names.length)
  })

  it('the lists are scheduled and mark ads absent from a complete sync unavailable (CL-R05, CL-R06)', () => {
    for (const id of [
      'comeet-musegroup',
      'comeet-superplay',
      'comeet-chaoslabs',
    ]) {
      const connector = sourceConnectors.get(id)
      expect(connector.scheduled).toBe(true)
      expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    }
  })
})

describe('Comeet key (CM-R03)', () => {
  it('CM-AC03: no entry of the list of company sources holds a key', () => {
    for (const list of companySources.filter((l) => l.service === 'comeet')) {
      expect(Object.keys(list).sort()).toEqual([
        'careersPage',
        'company',
        'companyName',
        'enabled',
        'service',
        'uid',
      ])
      expect(JSON.stringify(list)).not.toMatch(/[0-9A-Z]{16,}/i)
      expect(
        JSON.stringify(
          sourceConnectors.get(companySourceId(list)).scopeParameters(),
        ),
      ).not.toMatch(/token|[0-9A-Z]{16,}/i)
    }
  })

  it('CM-AC03: each sync reads the careers page first, then asks Comeet with the UID and the key read from it', async () => {
    for (const company of ['musegroup', 'superplay', 'chaoslabs'] as const) {
      const { requests, result } = await sync(company)
      expect(requests).toEqual([
        careersPageUrl[company],
        listUrl(companyUid[company], fakeKey[company]),
      ])
      expect(result.complete).toBe(true)
    }
  })

  it('CM-AC03: reads the key anew at each sync, so a changed key is used at once', async () => {
    const rotated = 'ROTATEDMUSEGROUPKEY0000000000009'
    const service = comeetService(
      {
        // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Muse Group's recorded page
        // with its key rotated.
        [careersPageUrl.musegroup]: builtCareersPage(
          companyUid.musegroup,
          rotated,
        ),
      },
      {
        [companyUid.musegroup]: {
          key: rotated,
          answer: recordedPositions('musegroup'),
        },
      },
    )
    const connector = createComeetConnector(muse, { fetch: service.fetch })
    await connector.fetch(
      connector.scopeParameters(),
      vi.fn(),
      new AbortController().signal,
    )
    expect(service.requests[1]).toBe(listUrl(companyUid.musegroup, rotated))
  })

  it('finds the key in each recorded page, next to the company UID', () => {
    for (const company of ['musegroup', 'superplay', 'chaoslabs'] as const)
      expect(
        findComeetKey(recordedCareersPage(company), companyUid[company]),
      ).toBe(fakeKey[company])
    // A key next to another company's UID is not this company's.
    expect(
      findComeetKey(recordedCareersPage('musegroup'), companyUid.superplay),
    ).toBeNull()
  })

  it('CM-AC03: a sync that fails stores a message without the key', async () => {
    const key = fakeKey.musegroup
    const errors = [
      await failure('musegroup', () => new Response('', { status: 401 })),
      await failure('musegroup', recordedRefused),
      await failure('musegroup', () => new Response('', { status: 503 })),
      await failure('musegroup', () => new Response('{"positions":[]}')),
      await failure('musegroup', () => {
        throw new TypeError(`fetch failed for ${listUrl('FA.001', key)}`)
      }),
    ]
    for (const error of errors) {
      expect(error.message).not.toContain(key)
      expect(error.message).not.toContain('token')
    }
    expect(errors[2]!.message).toBe('Comeet HTTP 503 for company FA.001')
  })

  it('CM-AC03: no stored ad holds the key; its original record is the position without it', async () => {
    const { ads } = await sync('musegroup')
    for (const ad of ads) {
      expect(JSON.stringify(ad)).not.toContain(fakeKey.musegroup)
      expect(JSON.stringify(ad)).not.toContain('token=')
    }
    const position = recordedPosition('musegroup', 'D5.47E')
    expect(position.position_url).toBe(
      `https://www.comeet.co/careers-api/2.0/company/FA.001/positions/D5.47E?token=${fakeKey.musegroup}`,
    )
    const stored = ads.find((ad) => ad.externalId === 'D5.47E')!
    expect(stored.content.sourceRecord).toEqual({
      ...position,
      // ASSUMPTION(oferty-pracy-amk.13/ASM-4): the key is removed with its parameter name.
      position_url:
        'https://www.comeet.co/careers-api/2.0/company/FA.001/positions/D5.47E',
    })
  })

  it('CM-AC04: a careers page without the key fails the sync before Comeet is asked', async () => {
    for (const company of ['musegroup', 'superplay', 'chaoslabs'] as const) {
      const recorded = recordedCompany(company)
      const service = comeetService(
        { [careersPageUrl[company]]: withoutCareersKey(company) },
        recorded.lists,
      )
      const connector = createComeetConnector(listOf(company), {
        fetch: service.fetch,
      })
      const onBatch = vi.fn()
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          onBatch,
          new AbortController().signal,
        ),
      ).rejects.toThrow(new ConnectorError(comeetKeyNotRead))
      expect(service.requests).toEqual([careersPageUrl[company]])
      expect(onBatch).not.toHaveBeenCalled()
    }
    expect(comeetKeyNotRead).toMatch(/key could not be read/)
  })

  it('CM-AC04: a Chaos Labs page that lists no ad holds no key, so the sync fails before Comeet is asked (CM-R04)', async () => {
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Chaos Labs' recorded page with
    // every listed ad removed from its page data.
    const page = chaosLabsPageWithoutAds()
    expect(findComeetKey(page, companyUid.chaoslabs)).toBeNull()
    const service = comeetService(
      { [careersPageUrl.chaoslabs]: page },
      recordedCompany('chaoslabs').lists,
    )
    const connector = createComeetConnector(chaos, { fetch: service.fetch })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(new ConnectorError(comeetKeyNotRead))
    expect(service.requests).toEqual([careersPageUrl.chaoslabs])
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('CM-R03: a careers page that cannot be read fails the sync with a message that the key could not be read', async () => {
    const missing = await failure(
      'superplay',
      undefined,
      () => new Response('Not Found', { status: 404 }),
    )
    expect(missing.message).toBe(`${comeetKeyNotRead}: HTTP 404`)
    let requests = 0
    const down = await failure('superplay', undefined, () => {
      requests++
      return new Response('', { status: 503 })
    })
    expect(requests).toBe(3)
    expect(down.message).toBe(`${comeetKeyNotRead}: HTTP 503`)
    const unreachable = await failure('superplay', undefined, () => {
      throw new TypeError('fetch failed')
    })
    expect(unreachable.message).toBe(
      `${comeetKeyNotRead}: Comeet careers page network error or timeout after retry`,
    )
  })
})

describe('Comeet read', () => {
  it('CL-AC04: reads the whole list whatever scope the request carries', async () => {
    const connector = createComeetConnector(muse)
    const panel = connector.scopeParameters(
      panelScopeRequest('comeet-musegroup'),
    )
    const scoped = connector.scopeParameters({
      technology: 'PHP',
      seniority: 'senior',
    })
    expect(hash(panel)).toBe(hash(connector.scopeParameters()))
    expect(hash(scoped)).toBe(hash(connector.scopeParameters()))
  })

  it("stores every job ad of each recorded list, skipping Muse Group's talent pool, complete", async () => {
    const museList = await sync('musegroup')
    expect(museList.ads.map((ad) => ad.externalId)).toEqual(
      recordedPositions('musegroup')
        .filter((p) => p.name !== 'Talent Pool')
        .map((p) => p.uid),
    )
    expect(museList.result).toMatchObject({
      complete: true,
      diagnostics: { received: 6, skipped: 1, stored: 5 },
    })
    for (const company of ['superplay', 'chaoslabs'] as const) {
      const { ads, result } = await sync(company)
      expect(ads.map((ad) => ad.externalId)).toEqual(
        recordedPositions(company).map((p) => p.uid),
      )
      expect(result.complete).toBe(true)
    }
  })

  it('refuses a company UID that is not a Comeet UID', async () => {
    const service = comeetService(
      {
        // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Muse Group's recorded page
        // with an invalid UID.
        [careersPageUrl.musegroup]: builtCareersPage(
          '../x',
          'SOMEKEY000000000000',
        ),
      },
      {},
    )
    const checked = createComeetConnector(
      { ...muse, uid: '../x' },
      { fetch: service.fetch },
    )
    await expect(
      checked.fetch(
        checked.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Comeet company UID')
    expect(service.requests).toEqual([careersPageUrl.musegroup])
  })

  it('refuses scope parameters of another list', async () => {
    const connector = createComeetConnector(muse, {
      fetch: comeetService({}, {}).fetch,
    })
    await expect(
      connector.fetch(
        {
          service: 'comeet',
          company: 'musegroup',
          uid: '28.003',
          adapterVersion: 1,
        },
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow('Invalid Comeet scope')
  })
})

describe('Comeet ad content (CM-AC02)', () => {
  const remote = recordedPosition('musegroup', 'D5.47E')
  const hybrid = recordedPosition('musegroup', 'DC.177')
  const office = recordedPosition('musegroup', '8C.C69')

  async function readAd(
    position: Position,
    company: RecordedCompany = 'musegroup',
  ) {
    const { ads } = await sync(company, [position])
    expect(ads).toHaveLength(1)
    return read(ads[0]!, companySourceId(listOf(company)))
  }

  it('gives each field of CM-R02 through the read of current ads', async () => {
    const ad = await readAd(remote)
    expect(ad).toMatchObject({
      id: 'D5.47E',
      title: 'Backend Developer',
      company: 'Muse Group',
      source: 'Muse Group · Comeet',
      url: 'https://www.mu.se/positions/position-d5_47e?click_id=365810b5d21a434bb06eefde863790a4outc1',
      locations: ['Cyprus or Remote'],
      mode: 'remote',
      hours: 'Full-time',
      seniority: 'Senior',
      published: null,
      validTo: null,
      salaries: [],
    })
  })

  it("links to the ad on the company's page, and to Comeet's page when the company gives none", async () => {
    expect((await readAd(hybrid)).url).toBe(hybrid.url_active_page)
    const superplayAd = recordedPosition('superplay', '1A.641')
    expect((await readAd(superplayAd, 'superplay')).url).toBe(
      'https://www.superplay.co/careers-position/1A.641/',
    )
    // Chaos Labs' recorded active page is Comeet's own.
    const chaosAd = recordedPosition('chaoslabs', 'FB.F63')
    expect((await readAd(chaosAd, 'chaoslabs')).url).toBe(
      'https://www.comeet.com/jobs/chaoslabs/E8.007/senior-ai-data-scientist/FB.F63',
    )
    for (const missing of ['', null, undefined]) {
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      const built = builtPosition(hybrid, { url_active_page: missing })
      expect((await readAd(built)).url).toBe(hybrid.url_comeet_hosted_page)
    }
  })

  it('gives a description of every section under its heading, in order, without empty ones', async () => {
    const ad = await readAd(remote)
    const headings = ['Description', 'Key responsibilities', 'Requirements']
    // ASSUMPTION(oferty-pracy-amk.13/ASM-3): the recorded keyed list gives the
    // sections as `details`, and no `custom_fields`.
    expect(remote).not.toHaveProperty('custom_fields')
    expect(remote.details).toHaveLength(4)
    let at = -1
    for (const heading of headings) {
      const next = ad.description.indexOf(`${heading}\n`, at + 1)
      expect(next, heading).toBeGreaterThan(at)
      at = next
    }
    // The recorded Benefits section has no content.
    expect(
      (remote.details as { name: string; value: unknown }[])[3],
    ).toMatchObject({
      name: 'Benefits',
      value: null,
    })
    expect(ad.description).not.toContain('Benefits')
    expect(ad.description).not.toMatch(/<[a-z/]/)
    const { ads } = await sync('musegroup', [remote])
    expect(ads[0]!.content.description).toMatch(
      /^Description\n<p class="editor-paragraph">/,
    )
    expect(ads[0]!.content.description).toMatch(
      /<\/[a-z]+>\n\nKey responsibilities\n</,
    )
    // SuperPlay's recorded first section is empty, and its fifth is null.
    const emptyFirst = recordedPosition('superplay', 'DB.47E')
    expect((await readAd(emptyFirst, 'superplay')).description).toMatch(
      /^Who are we\?\n/,
    )
    const nullSection = recordedPosition('superplay', '88.E47')
    expect((await readAd(nullSection, 'superplay')).description).not.toContain(
      'You get bonus points for:',
    )
  })

  it('orders the sections by their order, not as listed', async () => {
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded
    // one with its sections listed out of order.
    const details = remote.details as { order: number }[]
    const shuffled = builtPosition(remote, {
      details: [details[2], details[0], details[3], details[1]],
    })
    expect((await readAd(shuffled)).description).toBe(
      (await readAd(remote)).description,
    )
  })

  it('gives the location as Comeet names it, or its city and country when the name is empty', async () => {
    expect((await readAd(hybrid)).locations).toEqual(['Sofia, Bulgaria'])
    expect((await readAd(office)).locations).toEqual(['Cyprus'])
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): positions built from a recorded one.
    const location = hybrid.location as Record<string, unknown>
    const unnamed = builtPosition(hybrid, {
      location: { ...location, name: '' },
    })
    expect(location).toMatchObject({ city: 'Sofia', country: 'BG' })
    expect((await readAd(unnamed)).locations).toEqual(['Sofia, BG'])
    const none = builtPosition(hybrid, { location: null })
    expect((await readAd(none)).locations).toEqual([])
  })

  it('gives the work mode for remote, hybrid and on-site, and none when Comeet gives none', async () => {
    expect(remote.workplace_type).toBe('Remote')
    expect((await readAd(remote)).mode).toBe('remote')
    expect(hybrid.workplace_type).toBe('Hybrid')
    expect((await readAd(hybrid)).mode).toBe('hybrid')
    expect(office.workplace_type).toBe('On-site')
    expect((await readAd(office)).mode).toBe('office')
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): positions built from a recorded one.
    const location = office.location as Record<string, unknown>
    expect(location.is_remote).toBe(false)
    const none = builtPosition(office, { workplace_type: undefined })
    expect((await readAd(none)).mode).toBeNull()
    const other = builtPosition(office, { workplace_type: 'Flexible' })
    expect((await readAd(other)).mode).toBeNull()
    const remoteLocation = builtPosition(office, {
      workplace_type: null,
      location: { ...location, is_remote: true },
    })
    expect((await readAd(remoteLocation)).mode).toBe('remote')
  })

  it('gives the working time and experience level as Comeet writes them, or unknown', async () => {
    const entry = recordedPosition('superplay', '78.576')
    const ad = await readAd(entry, 'superplay')
    expect(ad.hours).toBe('Full-time')
    expect(ad.seniority).toBe('Intermediate')
    const bare = recordedPosition('musegroup', '24.277')
    expect(bare.employment_type).toBe('Full-time')
    const unknownLevel = recordedPositions('musegroup').find(
      (p) => p.employment_type === null && p.experience_level === null,
    )
    expect(unknownLevel).toBeDefined()
    const unknown = await readAd(unknownLevel!)
    expect(unknown.hours).toBeNull()
    expect(unknown.seniority).toBeNull()
  })

  it('CL-AC07: carries the company name of its entry, the display name of its source and a remote-work assessment', async () => {
    const ad = await readAd(
      recordedPosition('superplay', '78.576'),
      'superplay',
    )
    expect(ad.company).toBe('SuperPlay')
    expect(ad.source).toBe('SuperPlay · Comeet')
    expect(ad.remoteEligibility?.status).toBeDefined()
    expect(ad.qualificationUnknown).toEqual([])
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Muse Group's recorded remote ad
    // in "US, Remote", whose text does not state the limit (assessed
    // unknown), built with one.
    const usRemote = recordedPosition('musegroup', '14.F62')
    expect(await readAd(usRemote)).toMatchObject({
      mode: 'remote',
      locations: ['US, Remote'],
      remoteEligibility: { status: 'unknown' },
    })
    const details = usRemote.details as Record<string, unknown>[]
    const limited = builtPosition(usRemote, {
      details: [
        {
          ...details[0],
          value: `<p>This role is remote, US Only.</p>${String(details[0]!.value)}`,
        },
        ...details.slice(1),
      ],
    })
    const ad = await readAd(limited)
    expect(ad.remoteEligibility?.status).toBe('excluded')
  })
})

describe('Comeet completeness', () => {
  const [a, b, c] = recordedPositions('superplay') as [
    Position,
    Position,
    Position,
  ]

  it('CL-AC08: skips an ad without a title and a repeated ad, stores the others once and reports incomplete', async () => {
    const { ads, result } = await sync('superplay', [
      a,
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      builtPosition(b, { name: undefined }),
      c,
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a recorded position listed twice.
      a,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([a.uid, c.uid])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { received: 4, rejected: 1, duplicated: 1, stored: 2 },
    })
  })

  it('CL-AC08: rejects a position without an identifier, and an entry that is not an object', async () => {
    const { ads, result } = await sync('superplay', [
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      builtPosition(a, { uid: undefined }),
      'not a position',
      c,
    ])
    expect(ads.map((ad) => ad.externalId)).toEqual([c.uid])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { rejected: 2, stored: 1 },
    })
  })

  it('CL-AC09: an empty list is complete (ASSUMPTION(oferty-pracy-amk.13/ASM-1))', async () => {
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): no Comeet list without ads was
    // recorded; the empty answer is the empty array the design proposes.
    const { ads, result } = await sync('superplay', [])
    expect(ads).toEqual([])
    expect(result.complete).toBe(true)
  })

  it('CL-AC10: Comeet refusing the company or its key fails with a message that the list was not found (ASSUMPTION(oferty-pracy-amk.13/ASM-2))', async () => {
    // The recorded refusal answered to an unknown UID and to a wrong key.
    expect(recordedRefused().status).toBe(400)
    expect((await failure('superplay', recordedRefused)).message).toBe(
      comeetListNotFound,
    )
    // A key read from the page that Comeet does not accept for the company.
    // ASSUMPTION(oferty-pracy-amk.13/ASM-1): Muse Group's recorded page with
    // SuperPlay's UID and another key.
    const page = builtCareersPage(
      companyUid.superplay,
      'OTHERKEY0000000000000000',
    )
    const refused = await failure('superplay', undefined, page)
    expect(refused.message).toBe(comeetListNotFound)
    for (const status of [401, 403, 404])
      expect(
        (await failure('superplay', () => new Response('', { status })))
          .message,
      ).toBe(comeetListNotFound)
    expect(comeetListNotFound).toMatch(/not found/)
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
      // ASSUMPTION(oferty-pracy-amk.13/ASM-1): a position built from a recorded one.
      builtPosition(a, { uid: `9${i}.000`, name: title }),
    )
    const { ads, result } = await sync('superplay', response)
    expect(ads.map((ad) => ad.content.title)).toEqual(kept)
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5, stored: 5 },
    })
  })

  it('ends with a connector error on an unexpected shape or status', async () => {
    for (const body of ['{"positions":[]}', 'null', '<html></html>', '[{"uid"'])
      expect(
        (await failure('superplay', () => new Response(body))).message,
      ).toBe('Comeet response has an unexpected shape')
    expect(
      (await failure('superplay', () => new Response('', { status: 410 })))
        .message,
    ).toBe('Comeet HTTP 410 for company 28.003')
  })
})

describe('Comeet failures (CL-AC11)', () => {
  it('fails after three requests to Comeet answered with a server error', async () => {
    let requests = 0
    const error = await failure('chaoslabs', () => {
      requests++
      return new Response('', { status: 503 })
    })
    expect(requests).toBe(3)
    expect(error.message).toBe('Comeet HTTP 503 for company E8.007')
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
    const error = await failure(
      'chaoslabs',
      () => new Response(body, { status: 200 }),
    )
    expect(error.message).toBe('Comeet response too large')
  })

  it('counts a request without an answer within 30 seconds as failed', async () => {
    let now = 0
    const timers: { at: number; callback: () => void }[] = []
    const aborted: number[] = []
    const page = recordedCareersPage('chaoslabs')
    const fetcher = vi.fn<typeof fetch>((input, init) => {
      if (String(input) === careersPageUrl.chaoslabs)
        return Promise.resolve(new Response(page, { status: 200 }))
      return new Promise((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () => {
          aborted.push(now)
          reject(new DOMException('aborted', 'AbortError'))
        })
        // Comeet never answers; the clock runs to the next timer.
        queueMicrotask(() => {
          const timer = timers.shift()!
          now = timer.at
          timer.callback()
        })
      })
    })
    const connector = createComeetConnector(chaos, {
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
    ).rejects.toThrow(
      new ConnectorError('Comeet network error or timeout after retry'),
    )
    expect(aborted).toEqual([30_000, 61_000, 92_000])
    expect(onBatch).not.toHaveBeenCalled()
  })
})
