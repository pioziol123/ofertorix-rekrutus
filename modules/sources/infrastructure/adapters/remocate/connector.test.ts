import { describe, expect, it, vi } from 'vitest'
import {
  adUrl,
  builtAdPage,
  builtSitemap,
  categoryPage,
  categoryUrl,
  postingOf,
  recordedAdNotFound,
  recordedAds,
  recordedCategoryPage,
  recordedEmptyList,
  recordedNotFound,
  recordedSitemap,
  remocateService,
  sitemapMarks,
  slugsOf,
  withJobsFound,
  type RemocateAnswers,
} from '../../../../../tests/fixtures/remocate/recorded.ts'
import { projectSourceAd } from '../../../domain/ad-projection.ts'
import { missingAdCompany } from '../../../source-ad.ts'
import { companySources } from '../../../domain/company-sources.ts'
import { panelScopeRequest } from '../../../domain/panel-syncs.ts'
import { describeSource, sourceName } from '../../../domain/source-names.ts'
import {
  ConnectorError,
  RetryDeferredError,
  type ConnectorAd,
  type KnownAds,
} from '../connector.ts'
import { sourceConnectors } from '../source-connectors.ts'
import { createRemocateConnector, remocateListNotFound } from './connector.ts'

const remocate = 'https://www.remocate.app'
const sitemapUrl = `${remocate}/sitemaps/jobs.xml`

const ads = recordedAds()
const marks = sitemapMarks()
const dev15 = recordedCategoryPage('development-15')
const dev50 = recordedCategoryPage('development-50')
const qa5 = recordedCategoryPage('qa-5')
const manager21 = recordedCategoryPage('manager-21')
const devSlugs = [...slugsOf(dev15), ...slugsOf(dev50)]
const qaSlugs = slugsOf(qa5)
const managerSlugs = slugsOf(manager21)
const talentPool = 'talent-pool-benchling-expert-quantori'

/** Remote ("TELECOMMUTE"), Cyprus, full time, by Exness. */
const exness = 'qa-engineer-5'
/** No work mode and no applicant location given, by DataArt. */
const dataArt = 'senior-android-developer-dataart'
/** No employment type given, remote, Cyprus, by Plata Card. */
const plata = 'database-administrator-plata-card'

/**
 * The recorded answers: the sitemap, development in two pages, QA and
 * manager in one page each, and every recorded ad page.
 * ASSUMPTION(oferty-pracy-amk.23/ASM-1): development is answered its
 * recorded page 15 as its first page and its recorded last page, trimmed,
 * as its second; QA and manager their recorded last pages, trimmed, as
 * their only pages.
 */
const recorded = (changes: Partial<RemocateAnswers> = {}): RemocateAnswers => ({
  sitemap: recordedSitemap(),
  categories: { development: [dev15, dev50], qa: [qa5], manager: [manager21] },
  ads,
  ...changes,
})

/** No ad stored yet. */
const nothingKnown = () => new Map<string, string | null>()

async function sync(
  answers: RemocateAnswers,
  known: ReadonlyMap<string, string | null> = nothingKnown(),
) {
  const service = remocateService(answers)
  const connector = createRemocateConnector({
    fetch: service.fetch,
    sleep: async () => {},
  })
  const stored: ConnectorAd[] = []
  const seen: string[] = []
  const knownAds: KnownAds = {
    marks: known,
    onSeen: async (ids) => {
      seen.push(...ids)
    },
  }
  const result = await connector.fetch(
    connector.scopeParameters(),
    async (batch) => {
      stored.push(...batch)
    },
    new AbortController().signal,
    knownAds,
  )
  return { stored, seen, result, requests: service.requests }
}

/** Reads a stored ad through the projection of the ad read. */
const read = (ad: ConnectorAd) =>
  projectSourceAd({
    id: ad.externalId,
    source: 'remocate',
    url: ad.url,
    valid_to: ad.validTo,
    payload: ad.content,
    first_seen_at: '2026-12-06T10:00:00Z',
    last_seen_at: '2026-12-06T10:00:00Z',
    availability: 'available',
  })

const byId = (stored: ConnectorAd[], id: string) =>
  stored.find((ad) => ad.externalId === id)!

describe('the remocate source in the source catalogue', () => {
  it('RM-AC01: holds the source remocate, "remocate", enabled, scheduled and marking unavailable ads', () => {
    const connector = sourceConnectors.get('remocate')
    expect(connector.name).toBe('remocate')
    expect(sourceName('remocate')).toBe('remocate')
    expect(connector.enabled()).toBe(true)
    expect(connector.scheduled).toBe(true)
    expect(connector.infersUnavailabilityFromAbsence).toBe(true)
    // Its ads carry the source name and the assessment of company lists.
    expect(describeSource('remocate')).toEqual({
      name: 'remocate',
      assessment: 'stored-content',
    })
    // Not an entry of the list of company sources (RM-R01).
    expect(
      companySources.some((entry) => entry.companyName === 'remocate'),
    ).toBe(false)
  })

  it('CL-AC01: knows remocate by its id and display name, and no two sources share an id', () => {
    const names = sourceConnectors.names()
    expect(names.filter((name) => name === 'remocate')).toEqual(['remocate'])
    expect(new Set(names).size).toBe(names.length)
    expect('remocate').not.toContain(',')
  })

  it('CL-AC04: fixes the scope to the three categories, whatever the request carries', () => {
    const connector = sourceConnectors.get('remocate')
    const fixed = {
      categories: ['development', 'qa', 'manager'],
      adapterVersion: 1,
    }
    expect(connector.scopeParameters()).toEqual(fixed)
    expect(connector.scopeParameters(panelScopeRequest)).toEqual(fixed)
    expect(connector.readsKnownAds).toBe(true)
  })
})

describe('the remocate read', () => {
  it('RM-AC03: reads the sitemap, then each category page by page, one category per request, then the page of each ad, and is complete', async () => {
    const { requests, result, stored, seen } = await sync(recorded())
    expect(requests.slice(0, 5)).toEqual([
      sitemapUrl,
      categoryUrl('development', 1),
      categoryUrl('development', 2),
      categoryUrl('qa', 1),
      categoryUrl('manager', 1),
    ])
    for (const request of requests.slice(1, 5))
      expect(new URL(request).searchParams.getAll('category')).toHaveLength(1)
    const all = [...devSlugs, ...qaSlugs, ...managerSlugs]
    expect(requests.slice(5)).toEqual(all.map(adUrl))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: {
        categories: {
          development: { pages: 2, ads: 25 },
          qa: { pages: 1, ads: 5 },
          manager: { pages: 1, ads: 5 },
        },
        new: 35,
        changed: 0,
        notInSitemap: 0,
        unchanged: 0,
        read: 35,
        skipped: 1,
        stored: 34,
      },
    })
    expect(seen).toEqual([])
    // The talent pool is read and skipped by its title (CL-R13).
    expect(stored.map((ad) => ad.externalId)).toEqual(
      all.filter((slug) => slug !== talentPool),
    )
  })

  it('RM-AC03: stores an ad listed in development and manager once, and the sync is complete', async () => {
    const shared = devSlugs[1]!
    const { stored, result, requests } = await sync(
      recorded({
        categories: {
          development: [dev15, dev50],
          qa: [qa5],
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): no ad was listed in two
          // categories; manager's page lists a recorded development ad too.
          manager: [categoryPage([...managerSlugs, shared], 'manager-21')],
        },
      }),
    )
    expect(result.complete).toBe(true)
    expect(stored.filter((ad) => ad.externalId === shared)).toHaveLength(1)
    expect(requests.filter((r) => r === adUrl(shared))).toHaveLength(1)
  })

  it('RM-R04: an ad repeated on two pages of one category is stored once and makes the sync incomplete', async () => {
    const repeated = devSlugs[3]!
    const { stored, result } = await sync(
      recorded({
        categories: {
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): page 2 of development
          // lists a recorded ad of page 1 again.
          development: [
            dev15,
            categoryPage([...slugsOf(dev50), repeated], 'development-50'),
          ],
          qa: [qa5],
          manager: [manager21],
        },
      }),
    )
    expect(stored.filter((ad) => ad.externalId === repeated)).toHaveLength(1)
    expect(result).toMatchObject({
      complete: false,
      reason: 'Skipped ads: 1 repeated; availability unchanged',
      diagnostics: { duplicated: 1, stored: 34 },
    })
  })

  it('RM-R04: a category of one full page ends at the 404 remocate answers past the end, complete (ASSUMPTION(oferty-pracy-amk.23/ASM-2))', async () => {
    const { requests, result, stored } = await sync(
      recorded({
        // Development's recorded page 15 as its only page, counting 20 jobs
        // (ASSUMPTION(oferty-pracy-amk.23/ASM-1)): page 2 answers remocate's
        // recorded 404 page past the end.
        categories: {
          development: [withJobsFound(dev15, 20)],
          qa: [qa5],
          manager: [manager21],
        },
      }),
    )
    expect(requests).toContain(categoryUrl('development', 2))
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { categories: { development: { pages: 1, ads: 20 } } },
    })
    expect(stored).toHaveLength(29)
  })

  it('RM-R04: a 404 after a full page before the category counted its jobs fails the sync (ASSUMPTION(oferty-pracy-amk.23/ASM-2))', async () => {
    // Development's recorded page 15, counting 999 jobs, as its only page:
    // page 2 answers remocate's recorded 404 page.
    await expect(
      sync(
        recorded({
          categories: { development: [dev15], qa: [qa5], manager: [manager21] },
        }),
      ),
    ).rejects.toThrow(new ConnectorError('remocate HTTP 404'))
  })

  it('RM-R06: an empty QA category makes the sync incomplete and the other ads are stored', async () => {
    const { result, stored } = await sync(
      recorded({
        categories: {
          development: [dev15, dev50],
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): remocate's recorded page
          // of QA searched for a word no ad holds, "0 jobs found".
          qa: [recordedEmptyList()],
          manager: [manager21],
        },
      }),
    )
    expect(result).toMatchObject({
      complete: false,
      reason: 'The category qa matched no ads; availability unchanged',
    })
    expect(stored).toHaveLength(29)
  })

  it('CL-AC09: every category empty gives an incomplete sync with no ads', async () => {
    // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the recorded page without ads.
    const empty = recordedEmptyList()
    const { result, stored, requests } = await sync(
      recorded({
        categories: { development: [empty], qa: [empty], manager: [empty] },
      }),
    )
    expect(result.complete).toBe(false)
    expect(!result.complete && result.reason).toBe(
      ['development', 'qa', 'manager']
        .map((c) => `The category ${c} matched no ads; availability unchanged`)
        .join('; '),
    )
    expect(stored).toEqual([])
    expect(requests).toHaveLength(4)
  })
})

describe('the change rule (RM-R05)', () => {
  it('RM-AC04: reads the page of a new, a changed and an unlisted ad only, and hands an unchanged ad over as seen without content', async () => {
    const [unchanged, changed, fresh, unlisted, noMark] = qaSlugs as [
      string,
      string,
      string,
      string,
      string,
    ]
    const known = new Map<string, string | null>([
      [unchanged, marks[unchanged]!],
      [changed, '2026-01-01T00:00:00.000Z'],
      [unlisted, marks[unlisted]!],
      [noMark, null],
    ])
    const { requests, seen, stored, result } = await sync(
      recorded({
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): the recorded sitemap
        // without one ad's entry.
        sitemap: builtSitemap({ [unlisted]: null }),
        categories: {
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
          // remocate's recorded page listing no ad, so only QA's ads are read.
          development: [recordedEmptyList()],
          qa: [qa5],
          manager: [recordedEmptyList()],
        },
      }),
      known,
    )
    expect(requests.filter((r) => r.includes('/jobs/'))).toEqual(
      [changed, fresh, unlisted, noMark].map(adUrl),
    )
    expect(seen).toEqual([unchanged])
    expect(stored.map((ad) => ad.externalId)).toEqual([
      changed,
      fresh,
      unlisted,
      noMark,
    ])
    // The sitemap's date is kept with the content read; null when absent.
    expect(byId(stored, changed).content.sourceRecord).toMatchObject({
      lastmod: marks[changed],
    })
    expect(byId(stored, unlisted).content.sourceRecord).toMatchObject({
      lastmod: null,
    })
    expect(result.diagnostics).toMatchObject({
      new: 2,
      changed: 1,
      notInSitemap: 1,
      unchanged: 1,
      read: 4,
    })
  })

  it('hands every unchanged ad over before reading any page, and reads nothing when all are unchanged', async () => {
    const known = new Map(
      [...devSlugs, ...qaSlugs, ...managerSlugs]
        .filter((slug) => slug !== talentPool)
        .map((slug) => [slug, marks[slug]!] as const),
    )
    const { requests, seen, stored, result } = await sync(recorded(), known)
    // The talent pool is never stored, so it is new and read each time.
    expect(requests.filter((r) => r.includes('/jobs/'))).toEqual([
      adUrl(talentPool),
    ])
    expect(seen).toHaveLength(34)
    expect(stored).toEqual([])
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { unchanged: 34, new: 1, skipped: 1 },
    })
  })

  it.todo(
    'an ad whose date alone changed is read once: the next sync hands it over as seen without content (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))',
  )

  it('a date changed with the content unchanged reads the ad again in each sync while its version keeps the earlier date, the interim behaviour (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))', async () => {
    const [ad] = qaSlugs as [string]
    // The version stored before keeps the earlier date (RV-R02).
    const known = new Map([[ad, '2026-01-01T00:00:00.000Z']])
    const answers = recorded({
      categories: {
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
        // remocate's recorded page listing no ad, so only QA's ads are read.
        development: [recordedEmptyList()],
        qa: [categoryPage([ad], 'qa-5')],
        manager: [recordedEmptyList()],
      },
    })
    for (let i = 0; i < 2; i++) {
      const { requests, seen } = await sync(answers, known)
      expect(requests).toContain(adUrl(ad))
      expect(seen).toEqual([])
    }
  })

  it.todo(
    'an ad first read while absent from the sitemap, then listed with a date, is read once: the next sync hands it over as seen without content (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))',
  )

  it('an ad first read while absent from the sitemap, then listed with a date, counts as new and is read in each sync, the interim behaviour (FOLLOW-UP(oferty-pracy-amk.23/DEV-1))', async () => {
    const [ad] = qaSlugs as [string]
    const answers = recorded({
      categories: {
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
        // remocate's recorded page listing no ad, so only QA's ads are read.
        development: [recordedEmptyList()],
        qa: [categoryPage([ad], 'qa-5')],
        manager: [recordedEmptyList()],
      },
    })
    // The version stored when the ad was read while absent from the
    // sitemap keeps no date (RV-R02 keeps it when the content is equal).
    const known = new Map<string, string | null>([[ad, null]])
    for (let i = 0; i < 2; i++) {
      const { requests, seen, result } = await sync(answers, known)
      expect(requests).toContain(adUrl(ad))
      expect(seen).toEqual([])
      expect(result.diagnostics).toMatchObject({ new: 1, unchanged: 0 })
    }
  })
})

describe('the stored content of a remocate ad (RM-R02)', () => {
  it('RM-AC02: gives each field of a recorded remote ad through the read of current ads', async () => {
    const { stored } = await sync(recorded())
    const ad = byId(stored, exness)
    const posting = postingOf(ads[exness]!)
    expect(read(ad)).toMatchObject({
      title: 'QA Engineer',
      url: adUrl(exness),
      company: 'Exness',
      locations: ['Cyprus'],
      mode: 'remote',
      hours: 'FULL_TIME',
      published: new Date(posting.datePosted as string).toISOString(),
      validTo: new Date(posting.validThrough as string).toISOString(),
      salaries: [],
      seniority: null,
      source: 'remocate',
    })
    expect(read(ad).description).toContain(
      (posting.description as string).replace(/<[^>]*>/g, '').slice(0, 40),
    )
    expect(ad.content.description).toBe(posting.description)
    expect(ad.content).toMatchObject({ isRemote: true, isHybrid: null })
    // The original record is the JobPosting block with its original ad's
    // link and the sitemap's date.
    expect(ad.content.sourceRecord).toEqual({
      ...posting,
      lastmod: marks[exness],
    })
    expect((ad.content.sourceRecord as { url: string }).url).toMatch(
      /^https:\/\/(?!www\.remocate\.app)/,
    )
  })

  it('RM-AC02: leaves the work mode unknown and the locations empty for a recorded ad that gives neither, and the working time unknown when none is given', async () => {
    const { stored } = await sync(recorded())
    expect(read(byId(stored, dataArt))).toMatchObject({
      company: 'DataArt',
      mode: null,
      locations: [],
      hours: 'FULL_TIME',
    })
    expect(byId(stored, dataArt).content).toMatchObject({
      isRemote: null,
      isHybrid: null,
    })
    expect(read(byId(stored, plata))).toMatchObject({
      company: 'Plata Card',
      hours: null,
      mode: 'remote',
      locations: ['Cyprus'],
    })
  })

  it('RM-AC02: leaves the company unknown when the ad names no employer, and joins several employment types and places', async () => {
    const [ad] = qaSlugs as [string]
    const answers = recorded({
      categories: {
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
        // remocate's recorded page listing no ad, so only QA's ads are read.
        development: [recordedEmptyList()],
        qa: [categoryPage([ad], 'qa-5')],
        manager: [recordedEmptyList()],
      },
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): every recorded ad names its
      // employer and gives one employment type and one place; the page is
      // built without the employer, with two of each and an empty name.
      ads: {
        [ad]: builtAdPage(ads[ad]!, {
          hiringOrganization: undefined,
          employmentType: ['FULL_TIME', 'CONTRACTOR'],
          applicantLocationRequirements: [
            { '@type': 'Country', name: 'Poland' },
            { '@type': 'Country', name: ' ' },
            { '@type': 'Country', name: 'Germany' },
          ],
          jobLocationType: 'OTHER',
        }),
      },
    })
    const { stored } = await sync(answers)
    const projected = read(stored[0]!)
    expect(stored[0]!.content.company).toBeNull()
    expect(projected).toMatchObject({
      hours: 'FULL_TIME, CONTRACTOR',
      locations: ['Poland', 'Germany'],
      mode: null,
    })
    // The read of ads shows its unknown company.
    expect(projected.company).toBe(missingAdCompany)
  })

  it('CL-AC07: carries the company the ad names, the display name of its source and a remote-work assessment', async () => {
    const { stored } = await sync(recorded())
    const ad = read(byId(stored, exness))
    expect(ad.company).toBe('Exness')
    expect(ad.source).toBe('remocate')
    expect(ad.remoteEligibility?.status).toMatch(/allowed|excluded|unknown/)
  })

  it('CL-AC07: assesses an ad whose text limits remote work to the United States as excluded', async () => {
    const posting = postingOf(ads[exness]!)
    const answers = recorded({
      categories: {
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
        // remocate's recorded page listing no ad, so only QA's ads are read.
        development: [recordedEmptyList()],
        qa: [categoryPage([exness], 'qa-5')],
        manager: [recordedEmptyList()],
      },
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): no recorded ad limits remote
      // work to the United States; a sentence saying so is put before the
      // recorded description.
      ads: {
        [exness]: builtAdPage(ads[exness]!, {
          description: `<p>This role is US Only.</p>${posting.description as string}`,
        }),
      },
    })
    const { stored } = await sync(answers)
    expect(read(stored[0]!).remoteEligibility?.status).toBe('excluded')
  })
})

describe('remocate failures', () => {
  /** QA alone, its first two ads, with `pages` answering their pages. */
  const twoAds = (pages: Record<string, string | (() => Response)>) => {
    const [first, second] = qaSlugs as [string, string]
    return {
      first,
      second,
      answers: recorded({
        categories: {
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
          // remocate's recorded page listing no ad, so only QA's ads are read.
          development: [recordedEmptyList()],
          qa: [categoryPage([first, second], 'qa-5')],
          manager: [recordedEmptyList()],
        },
        ads: { [second]: ads[second]!, ...pages },
      }),
    }
  }

  it("RM-R06: an ad page answered with remocate's 404 is a failed read: the ad is skipped, the other stored, and the sync incomplete", async () => {
    const { first, second, answers } = twoAds({})
    const { stored, result } = await sync(answers)
    expect(stored.map((ad) => ad.externalId)).toEqual([second])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { failed: 1, stored: 1 },
    })
    expect(!result.complete && result.reason).toContain('1 failed to read')
    expect(stored.some((ad) => ad.externalId === first)).toBe(false)
  })

  it('RM-R06: an ad page without its JobPosting block, without its title, or answered with a server error after its retries is a failed read', async () => {
    for (const page of [
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): recorded pages built without
      // the block and without the title.
      builtAdPage(ads[qaSlugs[0]!]!, 'withoutPosting'),
      builtAdPage(ads[qaSlugs[0]!]!, { title: undefined }),
      builtAdPage(ads[qaSlugs[0]!]!, { title: ' ' }),
      () => new Response('', { status: 503 }),
      recordedAdNotFound,
    ]) {
      const { first, answers } = twoAds({})
      answers.ads[first] = page
      const { stored, result } = await sync(answers)
      expect(stored).toHaveLength(1)
      expect(result).toMatchObject({
        complete: false,
        diagnostics: { failed: 1 },
      })
    }
  })

  it('CL-AC08: an ad without a title, a repeated ad and a failed read give an incomplete sync that stores the others once', async () => {
    const [a, b, c, d] = qaSlugs as [string, string, string, string]
    const { stored, result } = await sync(
      recorded({
        categories: {
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
          // remocate's recorded page listing no ad, so only QA's ads are read.
          development: [recordedEmptyList()],
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): a recorded ad listed twice.
          qa: [categoryPage([a, b, c, d, a], 'qa-5')],
          manager: [recordedEmptyList()],
        },
        ads: {
          [a]: ads[a]!,
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): built without its title.
          [b]: builtAdPage(ads[b]!, { title: undefined }),
          [d]: ads[d]!,
        },
      }),
    )
    expect(stored.map((ad) => ad.externalId)).toEqual([a, d])
    expect(result).toMatchObject({
      complete: false,
      diagnostics: { duplicated: 1, failed: 2, stored: 2 },
    })
  })

  it('CL-AC13: stores exactly the real titles and reports the sync complete', async () => {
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
    const all = [...titles.skipped, ...titles.kept]
    const slugs = devSlugs.slice(0, all.length)
    const { stored, result } = await sync(
      recorded({
        categories: {
          development: [categoryPage(slugs, 'development-15')],
          qa: [qa5],
          manager: [manager21],
        },
        // ASSUMPTION(oferty-pracy-amk.23/ASM-1): recorded ad pages with the
        // titles of CL-AC13.
        ads: {
          ...ads,
          ...Object.fromEntries(
            slugs.map((slug, i) => [
              slug,
              builtAdPage(ads[slug]!, { title: all[i] }),
            ]),
          ),
        },
      }),
    )
    expect(result).toMatchObject({
      complete: true,
      diagnostics: { skipped: 5 },
    })
    const kept = stored
      .filter((ad) => slugs.includes(ad.externalId))
      .map((ad) => ad.content.title)
    expect(kept).toEqual(titles.kept)
  })

  it('RM-R06: a sitemap answered with another status than 200, or that is not a sitemap, fails the sync before any category is read', async () => {
    for (const [sitemap, message] of [
      [recordedNotFound, 'remocate sitemap HTTP 404'],
      // ASSUMPTION(oferty-pracy-amk.23/ASM-1): remocate answered no sitemap
      // other than its list; an HTML page and an RSS root stand for one.
      [recordedEmptyList(), 'remocate page has an unexpected shape'],
      [
        '<?xml version="1.0"?><rss></rss>',
        'remocate page has an unexpected shape',
      ],
    ] as const) {
      const service = remocateService(recorded({ sitemap }))
      const connector = createRemocateConnector({
        fetch: service.fetch,
        sleep: async () => {},
      })
      const onBatch = vi.fn()
      await expect(
        connector.fetch(
          connector.scopeParameters(),
          onBatch,
          new AbortController().signal,
          { marks: nothingKnown(), onSeen: vi.fn() },
        ),
      ).rejects.toThrow(new ConnectorError(message))
      expect(service.requests).toEqual([sitemapUrl])
      expect(onBatch).not.toHaveBeenCalled()
    }
  })

  it("CL-AC10: the first page of development answered with remocate's 404 fails with a message that the list was not found", async () => {
    await expect(
      sync(
        recorded({
          categories: {
            development: [recordedNotFound],
            qa: [qa5],
            manager: [manager21],
          },
        }),
      ),
    ).rejects.toThrow(new ConnectorError(remocateListNotFound))
    expect(remocateListNotFound).toMatch(/not found/)
  })

  it('a later category answered 404 on its first page, another status, or a page without the list ends the fetch', async () => {
    for (const [qa, message] of [
      [recordedNotFound, 'remocate HTTP 404'],
      [() => new Response('', { status: 403 }), 'remocate HTTP 403'],
      [
        // A recorded ad page answered to a category page: a 200 page
        // without the list.
        ads[exness]!,
        'remocate page has an unexpected shape',
      ],
    ] as const) {
      await expect(
        sync(
          recorded({
            categories: {
              development: [dev15, dev50],
              qa: [qa],
              manager: [manager21],
            },
          }),
        ),
      ).rejects.toThrow(new ConnectorError(message))
    }
  })

  it('refuses scope parameters of another source and a fetch without its known ads', async () => {
    const connector = createRemocateConnector({ fetch: vi.fn() })
    await expect(
      connector.fetch(
        { categories: ['development'], adapterVersion: 1 },
        vi.fn(),
        new AbortController().signal,
        { marks: nothingKnown(), onSeen: vi.fn() },
      ),
    ).rejects.toThrow('Invalid remocate scope')
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorError)
  })
})

describe('remocate request limits (CL-AC11)', () => {
  const known = (): KnownAds => ({ marks: nothingKnown(), onSeen: vi.fn() })

  it('fails after three requests answered with a server error', async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response('', { status: 503 }),
    )
    const connector = createRemocateConnector({
      fetch: fetcher,
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
        known(),
      ),
    ).rejects.toThrow('remocate sitemap HTTP 503')
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onBatch).not.toHaveBeenCalled()
  })

  const large = () => {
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
    const connector = createRemocateConnector({ fetch: async () => large() })
    const onBatch = vi.fn()
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
        known(),
      ),
    ).rejects.toThrow('remocate response too large')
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
          queueMicrotask(() => {
            const timer = timers.shift()!
            now = timer.at
            timer.callback()
          })
        }),
    )
    const connector = createRemocateConnector({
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
    await expect(
      connector.fetch(
        connector.scopeParameters(),
        vi.fn(),
        new AbortController().signal,
        known(),
      ),
    ).rejects.toThrow(ConnectorError)
    expect(aborted).toEqual([30_000, 61_000, 92_000])
  })

  /** A sync of QA's first two ads where the page of the first answers `page`. */
  const withFirstPage = (page: () => Promise<Response>) => {
    const [first, second] = qaSlugs as [string, string]
    const service = remocateService(
      recorded({
        categories: {
          // ASSUMPTION(oferty-pracy-amk.23/ASM-1): development and manager answer
          // remocate's recorded page listing no ad, so only QA's ads are read.
          development: [recordedEmptyList()],
          qa: [categoryPage([first, second], 'qa-5')],
          manager: [recordedEmptyList()],
        },
      }),
    )
    const connector = createRemocateConnector({
      fetch: (input, init) =>
        String(input) === adUrl(first) ? page() : service.fetch(input, init),
      sleep: async () => {},
    })
    const onBatch = vi.fn()
    return {
      onBatch,
      fetched: connector.fetch(
        connector.scopeParameters(),
        onBatch,
        new AbortController().signal,
        known(),
      ),
    }
  }

  it('ends the fetch when the page of an ad gets no answer on any attempt, is larger than 20 MB, or is deferred beyond the retry limit (ASSUMPTION(oferty-pracy-amk.17/ASM-2))', async () => {
    const silent = withFirstPage(() =>
      Promise.reject(new DOMException('aborted', 'AbortError')),
    )
    await expect(silent.fetched).rejects.toThrow(
      new ConnectorError('remocate network error or timeout after retry'),
    )
    expect(silent.onBatch).not.toHaveBeenCalled()
    await expect(withFirstPage(async () => large()).fetched).rejects.toThrow(
      'remocate response too large',
    )
    await expect(
      withFirstPage(
        async () =>
          new Response('', { status: 429, headers: { 'retry-after': '3600' } }),
      ).fetched,
    ).rejects.toThrow(RetryDeferredError)
  })
})
