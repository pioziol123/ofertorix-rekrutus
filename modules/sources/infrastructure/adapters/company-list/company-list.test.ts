import { describe, expect, it, vi } from 'vitest'
import {
  ConnectorAbortedError,
  ConnectorError,
  type AdContent,
  type ConnectorAd,
} from '../connector.ts'
import {
  AdReadFailedError,
  createCompanyListTally,
  emptyFilterReason,
  readAdsOneByOne,
  readListedAdsOneByOne,
} from './company-list.ts'

const ad = (id: string, title: unknown = `Engineer ${id}`): AdContent => ({
  jobOfferKey: id,
  title,
})

describe('the completeness of a company list (CL-R08, CL-R09, CL-R13)', () => {
  it('stores valid ads and reports a list without issues complete', () => {
    const tally = createCompanyListTally({ filtered: false })
    expect(tally.take([ad('a'), ad('b')]).map((x) => x.externalId)).toEqual([
      'a',
      'b',
    ])
    expect(tally.result()).toEqual({
      complete: true,
      diagnostics: {
        received: 2,
        stored: 2,
        rejected: 0,
        duplicated: 0,
        skipped: 0,
        failed: 0,
      },
    })
  })

  it('rejects ads without an identifier or title and repeated ads, making the list incomplete', () => {
    const tally = createCompanyListTally({ filtered: false })
    const kept = [
      ...tally.take([ad('a'), ad(' '), ad('b', null)]),
      ...tally.take([ad('a', 'Other title'), ad('c')]),
    ]
    expect(kept.map((x) => x.externalId)).toEqual(['a', 'c'])
    expect(tally.result()).toMatchObject({
      complete: false,
      reason: expect.stringContaining('2 without an identifier or title'),
      diagnostics: { rejected: 2, duplicated: 1, stored: 2 },
    })
  })

  it('skips entries that are not job ads, by title or by the service signal, without making the list incomplete', () => {
    const tally = createCompanyListTally({
      filtered: false,
      isNotJobAd: (content) => content.tag === 'talentpool',
    })
    const kept = tally.take([
      ad('a', 'General Application'),
      { ...ad('b'), tag: 'talentpool' },
      ad('c'),
    ])
    expect(kept.map((x) => x.externalId)).toEqual(['c'])
    expect(tally.result()).toMatchObject({
      complete: true,
      diagnostics: { skipped: 2 },
    })
  })

  it('skips an entry that is not a job ad before the identifier check, so one without an identifier keeps the list complete', () => {
    const tally = createCompanyListTally({ filtered: false })
    expect(tally.take([ad('', 'General Application'), ad('c')])).toHaveLength(1)
    expect(tally.result()).toMatchObject({
      complete: true,
      diagnostics: { skipped: 1, rejected: 0, stored: 1 },
    })
  })

  it("skips an entry the service's signal marks as not a job ad also without a title, so the list stays complete", () => {
    const tally = createCompanyListTally({
      filtered: false,
      isNotJobAd: (content) => content.tag === 'talentpool',
    })
    const kept = tally.take([
      { ...ad('a', null), tag: 'talentpool' },
      { ...ad('', '  '), tag: 'talentpool' },
      ad('c'),
    ])
    expect(kept.map((x) => x.externalId)).toEqual(['c'])
    expect(tally.result()).toMatchObject({
      complete: true,
      diagnostics: { skipped: 2, rejected: 0, stored: 1 },
    })
  })

  it('reports an empty list complete without a filter and incomplete with one', () => {
    expect(createCompanyListTally({ filtered: false }).result().complete).toBe(
      true,
    )
    expect(createCompanyListTally({ filtered: true }).result()).toMatchObject({
      complete: false,
      reason: emptyFilterReason,
    })
  })
})

describe('reading ads one at a time', () => {
  it('skips a failed read, hands the others over in batches and reports the list incomplete', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const batches: ConnectorAd[][] = []
    await readAdsOneByOne(
      ['a', 'b', 'c', 'd'],
      async (id) => {
        if (id === 'b') throw new AdReadFailedError('read failed')
        return ad(id)
      },
      tally,
      async (batch) => {
        batches.push(batch)
      },
      new AbortController().signal,
      2,
    )
    expect(batches.map((b) => b.map((x) => x.externalId))).toEqual([
      ['a', 'c'],
      ['d'],
    ])
    expect(tally.result()).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 3 },
    })
  })

  it('stops on an abort', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const onBatch = vi.fn()
    await expect(
      readAdsOneByOne(
        ['a'],
        async () => {
          throw new ConnectorAbortedError()
        },
        tally,
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow(ConnectorAbortedError)
    expect(onBatch).not.toHaveBeenCalled()
  })
})

describe('reading the listed ads one at a time', () => {
  it('reads only the ads the tally admits, once per identifier, and hands the other entries to the tally as listed', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const read = vi.fn(async (listed: AdContent) => ({
      ...listed,
      description: `read ${listed.jobOfferKey}`,
    }))
    const stored: ConnectorAd[] = []
    await readListedAdsOneByOne(
      [
        ad('a'),
        ad('b', 'Open application'),
        ad('', 'Engineer'),
        ad('c', null),
        ad('a'),
        ad('d'),
      ],
      read,
      tally,
      async (batch) => {
        stored.push(...batch)
      },
      new AbortController().signal,
    )
    expect(read.mock.calls.map(([listed]) => listed.jobOfferKey)).toEqual([
      'a',
      'd',
    ])
    expect(stored.map((x) => [x.externalId, x.content.description])).toEqual([
      ['a', 'read a'],
      ['d', 'read d'],
    ])
    expect(tally.result()).toMatchObject({
      complete: false,
      diagnostics: {
        received: 6,
        stored: 2,
        skipped: 1,
        rejected: 2,
        duplicated: 1,
        failed: 0,
      },
    })
  })

  it('with readsTitle, also reads an entry with an identifier and no title on the list, and the tally decides on the read title', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const read = vi.fn(async (listed: AdContent) => ({
      ...listed,
      title: listed.jobOfferKey === 'c' ? null : (listed.title ?? 'From page'),
    }))
    const stored: ConnectorAd[] = []
    await readListedAdsOneByOne(
      [
        ad('a'),
        ad('b', null),
        ad('c', ''),
        ad('', null),
        ad('d', 'Open application'),
        ad('b', null),
      ],
      read,
      tally,
      async (batch) => {
        stored.push(...batch)
      },
      new AbortController().signal,
      { readsTitle: true },
    )
    expect(read.mock.calls.map(([listed]) => listed.jobOfferKey)).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(stored.map((x) => [x.externalId, x.content.title])).toEqual([
      ['a', 'Engineer a'],
      ['b', 'From page'],
    ])
    expect(tally.result()).toMatchObject({
      diagnostics: {
        received: 6,
        stored: 2,
        skipped: 1,
        rejected: 2,
        duplicated: 1,
      },
    })
  })

  it('skips an ad whose read fails and reports the list incomplete', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const stored: ConnectorAd[] = []
    await readListedAdsOneByOne(
      [ad('a'), ad('b')],
      async (listed) => {
        if (listed.jobOfferKey === 'a') throw new AdReadFailedError('gone')
        return listed
      },
      tally,
      async (batch) => {
        stored.push(...batch)
      },
      new AbortController().signal,
    )
    expect(stored.map((x) => x.externalId)).toEqual(['b'])
    expect(tally.result()).toMatchObject({
      complete: false,
      reason: expect.stringContaining('1 failed to read'),
      diagnostics: { failed: 1, stored: 1 },
    })
  })

  it('counts a repeat of an ad whose first read failed as a duplicate, and does not store it unread', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const read = vi.fn(async (listed: AdContent) => {
      if (listed.jobOfferKey === 'a') throw new AdReadFailedError('gone')
      return { ...listed, description: 'read' }
    })
    const stored: ConnectorAd[] = []
    await readListedAdsOneByOne(
      [ad('a'), ad('b'), ad('a')],
      read,
      tally,
      async (batch) => {
        stored.push(...batch)
      },
      new AbortController().signal,
    )
    expect(read).toHaveBeenCalledTimes(2)
    expect(stored.map((x) => [x.externalId, x.content.description])).toEqual([
      ['b', 'read'],
    ])
    expect(tally.result()).toMatchObject({
      complete: false,
      diagnostics: {
        received: 2,
        stored: 1,
        duplicated: 1,
        failed: 1,
      },
    })
  })

  it('ends the reading on an error of a read other than a failed read', async () => {
    const tally = createCompanyListTally({ filtered: false })
    const read = vi.fn(async (listed: AdContent) => {
      if (listed.jobOfferKey === 'a')
        throw new ConnectorError('network error or timeout after retry')
      return listed
    })
    const onBatch = vi.fn()
    await expect(
      readListedAdsOneByOne(
        [ad('a'), ad('b')],
        read,
        tally,
        onBatch,
        new AbortController().signal,
      ),
    ).rejects.toThrow('network error or timeout after retry')
    expect(read).toHaveBeenCalledTimes(1)
    expect(onBatch).not.toHaveBeenCalled()
  })
})
