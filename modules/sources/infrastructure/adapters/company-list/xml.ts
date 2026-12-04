import { ConnectorError } from '../connector.ts'

/**
 * A small reader of the XML the services whose lists are XML give
 * (Teamtailor's RSS feed, TT; Personio's job list, PS): elements, text,
 * entities, CDATA, comments and processing instructions. Namespace prefixes
 * stay part of an element's name, e.g. `tt:location`. Attributes are not
 * kept.
 */

/**
 * The value of one XML element: its text when it holds no element,
 * otherwise an object of its child elements by name, a name given more
 * than once holding an array.
 */
export type XmlValue = string | XmlRecord | XmlValue[]
export type XmlRecord = { [name: string]: XmlValue }

export type XmlElement = { name: string; children: XmlElement[]; text: string }

const token =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g

/**
 * The root element of a well-formed XML document. Anything else, malformed
 * XML or text outside the root included, throws a connector error with the
 * service's message of an unexpected shape.
 */
export function parseXml(xml: string, unexpectedShape: string): XmlElement {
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

/** The value of an element: its text, or its child elements by name. */
export function xmlValue(element: XmlElement): XmlValue {
  if (!element.children.length) return element.text
  const value: XmlRecord = {}
  for (const child of element.children) {
    const previous = value[child.name]
    const next = xmlValue(child)
    if (previous === undefined) value[child.name] = next
    else if (Array.isArray(previous)) previous.push(next)
    else value[child.name] = [previous, next]
  }
  return value
}

/** The value of an element as a record; an element of text only is empty. */
export function xmlRecord(element: XmlElement): XmlRecord {
  const value = xmlValue(element)
  return typeof value === 'string' ? {} : (value as XmlRecord)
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
