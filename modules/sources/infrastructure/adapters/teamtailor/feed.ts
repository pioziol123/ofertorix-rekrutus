import { ConnectorError } from '../connector.ts'

/**
 * The value of one XML element of the feed: its text when it holds no
 * element, otherwise an object of its child elements by name, a name given
 * more than once holding an array. Attributes are not kept.
 */
export type FeedValue = string | FeedRecord | FeedValue[]
export type FeedRecord = { [name: string]: FeedValue }

export const unexpectedShape = 'Teamtailor response has an unexpected shape'

/**
 * Reads a Teamtailor feed, RSS 2.0 XML with an `rss` root holding a
 * `channel`, and returns each `item` of the channel in its order. Anything
 * else, malformed XML included, is an unexpected shape.
 */
export function readFeedItems(xml: string): FeedRecord[] {
  const root = parseXml(xml)
  if (root.name !== 'rss') throw new ConnectorError(unexpectedShape)
  const channels = root.children.filter((child) => child.name === 'channel')
  if (channels.length !== 1) throw new ConnectorError(unexpectedShape)
  return channels[0]!.children
    .filter((child) => child.name === 'item')
    .map((item) => {
      const value = toValue(item)
      return typeof value === 'string' ? {} : (value as FeedRecord)
    })
}

type XmlElement = { name: string; children: XmlElement[]; text: string }

const token =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g

/**
 * A small reader of well-formed XML: elements, text, entities, CDATA,
 * comments and processing instructions. Namespace prefixes stay part of an
 * element's name, e.g. `tt:location`.
 */
function parseXml(xml: string): XmlElement {
  const stack: XmlElement[] = []
  let root: XmlElement | undefined
  for (const match of xml.matchAll(token)) {
    const [whole, cdata, close, open, , selfClosing, text] = match
    const current = stack.at(-1)
    if (cdata !== undefined) {
      if (!current) throw new ConnectorError(unexpectedShape)
      current.text += cdata
    } else if (close !== undefined) {
      if (current?.name !== close) throw new ConnectorError(unexpectedShape)
      stack.pop()
    } else if (open !== undefined) {
      const element: XmlElement = { name: open, children: [], text: '' }
      if (current) current.children.push(element)
      else if (root) throw new ConnectorError(unexpectedShape)
      else root = element
      if (!selfClosing) stack.push(element)
    } else if (text !== undefined) {
      if (current) current.text += decodeEntities(text)
      else if (text.trim()) throw new ConnectorError(unexpectedShape)
    } else if (whole === '<') throw new ConnectorError(unexpectedShape)
  }
  if (!root || stack.length) throw new ConnectorError(unexpectedShape)
  return root
}

function toValue(element: XmlElement): FeedValue {
  if (!element.children.length) return element.text
  const value: FeedRecord = {}
  for (const child of element.children) {
    const previous = value[child.name]
    const next = toValue(child)
    if (previous === undefined) value[child.name] = next
    else if (Array.isArray(previous)) previous.push(next)
    else value[child.name] = [previous, next]
  }
  return value
}

const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

/** XML's five named entities and numeric references, in a single pass. */
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name) return named[name] ?? entity
      const code = decimal ? Number(decimal) : Number.parseInt(hex!, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
    },
  )
}
