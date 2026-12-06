/**
 * The data of a Next.js page as its HTML carries it: the flight rows given
 * in `self.__next_f.push([1, "…"])` scripts, joined in order (CS, the
 * read). A row is `<hex id>:` followed either by `T<hex byte length>,` and
 * that many bytes of UTF-8 text, a text chunk, or by a line up to the next
 * line break, most often JSON. A page split into several scripts may cut a
 * row anywhere, so the scripts are joined before the rows are read.
 */
export type FlightRows = {
  /** The text of each text chunk, by its row id. */
  texts: ReadonlyMap<string, string>
  /** The JSON value of each other row that holds one, in page order. */
  values: readonly unknown[]
}

const pushPattern = /self\.__next_f\.push\((\[[\s\S]*?\])\)\s*<\/script>/g

/** The flight rows of a page, or null when a push script cannot be read. */
export function readFlightRows(html: string): FlightRows | null {
  const parts: string[] = []
  for (const match of html.matchAll(pushPattern)) {
    let pushed: unknown
    try {
      pushed = JSON.parse(match[1]!)
    } catch {
      return null
    }
    if (
      Array.isArray(pushed) &&
      pushed[0] === 1 &&
      typeof pushed[1] === 'string'
    )
      parts.push(pushed[1])
  }
  return parseRows(Buffer.from(parts.join(''), 'utf8'))
}

function parseRows(data: Buffer): FlightRows | null {
  const texts = new Map<string, string>()
  const values: unknown[] = []
  let at = 0
  while (at < data.length) {
    const colon = data.indexOf(0x3a, at)
    if (colon < 0) return null
    const id = data.subarray(at, colon).toString('utf8')
    if (!/^[0-9a-f]*$/.test(id)) return null
    if (data[colon + 1] === 0x54 /* T */) {
      const comma = data.indexOf(0x2c, colon + 2)
      const length = Number.parseInt(
        data.subarray(colon + 2, comma).toString('utf8'),
        16,
      )
      if (comma < 0 || !Number.isSafeInteger(length)) return null
      const end = comma + 1 + length
      if (end > data.length) return null
      texts.set(id, data.subarray(comma + 1, end).toString('utf8'))
      at = end
      continue
    }
    const lineEnd = data.indexOf(0x0a, colon)
    const end = lineEnd < 0 ? data.length : lineEnd
    const line = data.subarray(colon + 1, end).toString('utf8')
    try {
      values.push(JSON.parse(line))
    } catch {
      // Rows of other kinds, e.g. module references `I[…]` and hints
      // `HL[…]`, hold no page data.
    }
    at = end + 1
  }
  return { texts, values }
}

/**
 * Every object inside the given values, depth first in order, for which the
 * predicate holds.
 */
export function findObjects(
  values: readonly unknown[],
  predicate: (value: Record<string, unknown>) => boolean,
): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = []
  const stack: unknown[] = [...values].reverse()
  while (stack.length) {
    const value = stack.pop()
    if (!value || typeof value !== 'object') continue
    const children = Array.isArray(value)
      ? value
      : Object.values(value as Record<string, unknown>)
    if (!Array.isArray(value) && predicate(value as Record<string, unknown>))
      found.push(value as Record<string, unknown>)
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i])
  }
  return found
}
