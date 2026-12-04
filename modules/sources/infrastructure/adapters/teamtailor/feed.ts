import { ConnectorError } from '../connector.ts'
import {
  parseXml,
  xmlRecord,
  type XmlRecord,
  type XmlValue,
} from '../company-list/xml.ts'

/**
 * The value of one XML element of the feed: its text when it holds no
 * element, otherwise an object of its child elements by name, a name given
 * more than once holding an array. Attributes are not kept.
 */
export type FeedValue = XmlValue
export type FeedRecord = XmlRecord

export const unexpectedShape = 'Teamtailor response has an unexpected shape'

/**
 * Reads a Teamtailor feed, RSS 2.0 XML with an `rss` root holding a
 * `channel`, and returns each `item` of the channel in its order. Anything
 * else, malformed XML included, is an unexpected shape.
 */
export function readFeedItems(xml: string): FeedRecord[] {
  const root = parseXml(xml, unexpectedShape)
  if (root.name !== 'rss') throw new ConnectorError(unexpectedShape)
  const channels = root.children.filter((child) => child.name === 'channel')
  if (channels.length !== 1) throw new ConnectorError(unexpectedShape)
  return channels[0]!.children
    .filter((child) => child.name === 'item')
    .map(xmlRecord)
}
