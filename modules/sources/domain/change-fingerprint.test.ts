import { describe, expect, it } from 'vitest'
import { hash } from './canonical-hash.ts'
import { changeFingerprint } from './change-fingerprint.ts'

describe('change fingerprint of ad content', () => {
  const content = {
    jobOfferKey: 'a',
    title: 'Senior PHP',
    sourceRecord: { title: 'Senior PHP', daysSincePublication: 3 },
  }

  it('ignores the original record', () => {
    expect(
      changeFingerprint({
        ...content,
        sourceRecord: { title: 'Senior PHP', daysSincePublication: 4 },
      }),
    ).toBe(changeFingerprint(content))
    expect(changeFingerprint(content)).toBe(
      changeFingerprint({ jobOfferKey: 'a', title: 'Senior PHP' }),
    )
  })

  it('changes with any other field', () => {
    expect(changeFingerprint({ ...content, title: 'Senior Go' })).not.toBe(
      changeFingerprint(content),
    )
  })

  it('is the canonical hash of the content without the record', () => {
    expect(changeFingerprint(content)).toBe(
      hash({ title: 'Senior PHP', jobOfferKey: 'a' }),
    )
  })

  it('is equal for content and the same content read back from storage', () => {
    const fresh = { ...content, salary: undefined, extra: [1, undefined] }
    const readBack = JSON.parse(JSON.stringify(fresh)) as Record<
      string,
      unknown
    >
    expect(changeFingerprint(fresh)).toBe(changeFingerprint(readBack))
  })
})
