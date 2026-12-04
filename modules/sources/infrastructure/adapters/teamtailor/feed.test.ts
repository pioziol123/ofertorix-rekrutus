import { describe, expect, it } from 'vitest'
import { recordedFeed } from '../../../../../tests/fixtures/teamtailor/recorded.ts'
import { ConnectorError } from '../connector.ts'
import { readFeedItems } from './feed.ts'

describe('reading a Teamtailor feed', () => {
  it('gives each item as its elements, with nested and repeated elements', () => {
    const items = readFeedItems(recordedFeed('tecalliance'))
    expect(items).toHaveLength(16)
    const [first] = items
    expect(first).toMatchObject({
      title: 'Office Management & Reception Coordinator (m/f/d)',
      remoteStatus: 'onsite',
      guid: '7f62dda9-0f7d-4a02-a606-5a6e6a5a8215',
      'tt:locations': {
        'tt:location': {
          'tt:name': 'Barcelona Autotecnic',
          'tt:city': 'Barcelona',
          'tt:zip': '08030',
        },
      },
      'tt:role': '',
    })
    expect(first!.description).toMatch(/^<p><span>We are TecAlliance/)
  })

  it('reads CDATA, numeric references and attributes, and skips comments', () => {
    const [item] = readFeedItems(
      `<?xml version="1.0"?><!-- feed --><rss version="2.0"><channel>
        <item><title>A &#38; B &#x263A;</title>
        <description><![CDATA[<p>x & y</p>]]></description>
        <guid isPermaLink="false">id-1</guid></item>
      </channel></rss>`,
    )
    expect(item).toEqual({
      title: 'A & B ☺',
      description: '<p>x & y</p>',
      guid: 'id-1',
    })
  })

  it('refuses malformed XML and a document that is not an RSS channel', () => {
    for (const body of [
      '<rss><channel><item></channel></rss>',
      '<rss><channel></channel></rss><rss></rss>',
      'text<rss><channel></channel></rss>',
      '<feed><entry/></feed>',
      '<rss version="2.0"/>',
      '<rss><channel></channel>',
      '<rss><channel> a < b </channel></rss>',
    ])
      expect(() => readFeedItems(body), body).toThrow(ConnectorError)
  })
})
