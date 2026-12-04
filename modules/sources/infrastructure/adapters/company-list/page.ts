/**
 * A small reader of the public job pages of the services whose ads are read
 * from HTML (JazzHR, JZ; Breezy HR's ad pages, BZ): it finds elements by
 * their name and attributes and gives their inner HTML or their text. It is
 * no general HTML parser: comments, scripts and styles are left out first,
 * and an element's end is the closing tag that balances the tags of the same
 * name opened inside it, which the pages these services write always close.
 */
export type HtmlElement = {
  name: string
  attributes: Record<string, string>
  /** The HTML between the element's opening and closing tags. */
  inner: string
}

/** The page without comments, scripts and styles, whose text is no content. */
export function readablePage(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
}

const voidElements = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
])

const tag =
  /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g

/**
 * Every element of `html` that `matches` accepts, in the order of their
 * opening tags, nested ones included. An element whose closing tag is
 * missing is left out.
 */
export function findElements(
  html: string,
  matches: (element: Omit<HtmlElement, 'inner'>) => boolean,
): HtmlElement[] {
  const found: HtmlElement[] = []
  for (const open of html.matchAll(tag)) {
    const [whole, closing, rawName, rawAttributes, selfClosing] = open
    if (closing) continue
    const name = rawName!.toLowerCase()
    const attributes = readAttributes(rawAttributes ?? '')
    if (!matches({ name, attributes })) continue
    const start = open.index + whole.length
    if (selfClosing || voidElements.has(name)) {
      found.push({ name, attributes, inner: '' })
      continue
    }
    const end = closingIndex(html, name, start)
    if (end !== null)
      found.push({ name, attributes, inner: html.slice(start, end) })
  }
  return found
}

/** The first element `matches` accepts, or null. */
export function findElement(
  html: string,
  matches: (element: Omit<HtmlElement, 'inner'>) => boolean,
): HtmlElement | null {
  return findElements(html, matches)[0] ?? null
}

/** Where the closing tag balancing an element opened before `from` starts. */
function closingIndex(html: string, name: string, from: number): number | null {
  const scan = new RegExp(tag.source, 'g')
  scan.lastIndex = from
  let depth = 1
  for (let match = scan.exec(html); match; match = scan.exec(html)) {
    if (match[2]!.toLowerCase() !== name || match[4]) continue
    depth += match[1] ? -1 : 1
    if (depth === 0) return match.index
  }
  return null
}

function readAttributes(raw: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (const [, name, double, single, bare] of raw.matchAll(
    /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
  ))
    attributes[name!.toLowerCase()] = decodeEntities(
      double ?? single ?? bare ?? '',
    )
  return attributes
}

/** Whether the element's `class` holds the given class name. */
export const hasClass = (
  element: Omit<HtmlElement, 'inner'>,
  name: string,
): boolean => (element.attributes.class ?? '').split(/\s+/).includes(name)

/**
 * The text of a piece of HTML: tags left out, entities decoded, white space
 * collapsed to single spaces and trimmed.
 */
export function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
}

/** Common named entities and numeric references; others stay as written. */
function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name) return named[name.toLowerCase()] ?? entity
      const code = decimal ? Number(decimal) : Number.parseInt(hex!, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
    },
  )
}
