import { readFileSync } from 'node:fs'

/**
 * Feeds recorded from Teamtailor's public job feed
 * (`/jobs.rss?per_page=1000&offset=0` on each careers host) on 2026-12-04,
 * each the whole feed with every description, entity-escaped as Teamtailor
 * gives it, shortened at a paragraph end.
 *
 * - `tecalliance` (`career.tecalliance.net`): 16 ads with each
 *   `remoteStatus` (`fully`, `hybrid`, `onsite`, `none`) and ads with one
 *   and with several locations.
 * - `noda` (`join.noda.live`): three ads, two of them "(Talent Pool)".
 * - `playnetic` (`careers.playnetic.com`): eight ads whose locations have an
 *   empty `tt:name`, given by city and country.
 * - `fxcintel` (`fxcintel.teamtailor.com`): an empty list, a channel
 *   without items.
 * - `not-found.txt`: the 404 page of a host Teamtailor does not know.
 */
export type RecordedFeed = 'tecalliance' | 'noda' | 'playnetic' | 'fxcintel'

/** A recorded feed as Teamtailor gives it. */
export const recordedFeed = (name: RecordedFeed): string =>
  readFileSync(new URL(`./${name}.xml`, import.meta.url), 'utf8')

/** The items of a recorded feed, each as its XML. */
export const recordedItems = (name: RecordedFeed): string[] =>
  recordedFeed(name).match(/<item>[\s\S]*?<\/item>/g) ?? []

export const recordedNotFound = (): Response =>
  new Response(
    readFileSync(new URL('./not-found.txt', import.meta.url), 'utf8'),
    { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } },
  )

const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const unescape = (value: string) =>
  value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')

/** The text of an item's first element of that name, unescaped, or null. */
export function field(item: string, name: string): string | null {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)
  return match ? unescape(match[1]!) : null
}

export const guidOf = (item: string): string => field(item, 'guid')!
export const titleOf = (item: string): string => field(item, 'title')!

/**
 * An item built from a recorded one with the given elements' text replaced,
 * or the element left out where the value is null, for cases no recorded
 * feed shows (ASSUMPTION(oferty-pracy-amk.5/ASM-1)).
 */
export function builtItem(
  base: string,
  changes: Record<string, string | null>,
): string {
  let item = base
  for (const [name, value] of Object.entries(changes)) {
    const element = new RegExp(
      `\\s*<${name}>[\\s\\S]*?</${name}>|\\s*<${name}/>`,
    )
    if (!element.test(item)) throw new Error(`No ${name} in the item`)
    item = item.replace(
      element,
      value === null ? '' : `\n      <${name}>${escape(value)}</${name}>`,
    )
  }
  return item
}

/** A feed of the given items in the channel of a recorded feed. */
export function feed(items: readonly string[], channel = 'Acme'): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:tt="https://teamtailor.com/locations">',
    '  <channel>',
    `    <title>${escape(channel)}</title>`,
    '    <description>Current job openings</description>',
    '    <link>https://example.teamtailor.com/jobs</link>',
    ...items.map((item) => `    ${item}`),
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}

/**
 * A fetch answering Teamtailor's feed of each host from `hosts`. A list of
 * items is answered page by page as Teamtailor does: up to `per_page` items
 * (100 without it) after the first `offset`. Every request is recorded; a
 * host not given answers Teamtailor's 404 page.
 */
export function teamtailorService(
  hosts: Record<string, readonly string[] | ((url: URL) => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const answer = url.pathname === '/jobs.rss' ? hosts[url.host] : undefined
    if (answer === undefined) return recordedNotFound()
    if (typeof answer === 'function') return answer(url)
    const size = Number(url.searchParams.get('per_page') ?? 100)
    const offset = Number(url.searchParams.get('offset') ?? 0)
    return new Response(feed(answer.slice(offset, offset + size)), {
      status: 200,
      headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
    })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/** A recorded feed answered whole, as one response. */
export const recordedResponse = (name: RecordedFeed) => () =>
  new Response(recordedFeed(name), {
    status: 200,
    headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
  })
