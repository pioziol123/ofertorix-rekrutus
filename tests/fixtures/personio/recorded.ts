import { readFileSync } from 'node:fs'

/**
 * Lists recorded from Personio's public job list
 * (`https://{company}.jobs.personio.de/xml`) on 2026-12-04, each as
 * Personio gave it.
 *
 * - `vivid` (the list of PS-R01): six of Vivid Money's 17 positions, each
 *   whole: 2781380 with six description sections and no salary, 2905674
 *   in the office "Remote" with three additional offices and a yearly
 *   salary with both ends, 2818897 and 2740249 (a minimum only, and an
 *   additional office "Remote"), 2757412 with a subcompany and 2529293
 *   entry-level without salary.
 * - `quantum` (`quantum.jobs.personio.de`): an empty list, the whole body,
 *   a `workzag-jobs` root without positions.
 * - `acme` (`acme.jobs.personio.de`): the whole list of three positions,
 *   one of them the open application "Initiativbewerbung (Festanstellung)",
 *   one part-time and an internship.
 * - `not-found.txt`: the 404 page of a company Personio does not know.
 */
export type RecordedList = 'vivid' | 'quantum' | 'acme'

/** A recorded list as Personio gives it. */
export const recordedList = (name: RecordedList): string =>
  readFileSync(new URL(`./${name}.xml`, import.meta.url), 'utf8')

/** The positions of a recorded list, each as its XML. */
export const recordedPositions = (name: RecordedList): string[] =>
  recordedList(name).match(/<position>[\s\S]*?<\/position>/g) ?? []

/** One recorded position of a list by its id. */
export function recordedPosition(name: RecordedList, id: string): string {
  const position = recordedPositions(name).find((p) => idOf(p) === id)
  if (!position) throw new Error(`No position ${id} in ${name}`)
  return position
}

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

/** The text of a position's own element of that name, unescaped, or null. */
export function field(position: string, name: string): string | null {
  const match = new RegExp(`\\n    <${name}>([\\s\\S]*?)</${name}>`).exec(
    position,
  )
  return match ? unescape(match[1]!) : null
}

export const idOf = (position: string): string => field(position, 'id')!
export const titleOf = (position: string): string => field(position, 'name')!

/**
 * A position built from a recorded one with the given own elements' text
 * replaced, or the element left out where the value is null, for cases no
 * recorded list shows (ASSUMPTION(oferty-pracy-amk.12/ASM-1)). An element
 * of the position itself is one indented by four spaces, so a section's
 * `name` is not the title.
 */
export function builtPosition(
  base: string,
  changes: Record<string, string | null>,
): string {
  let position = base
  for (const [name, value] of Object.entries(changes)) {
    const element = new RegExp(`\\n    <${name}>[\\s\\S]*?</${name}>`)
    if (!element.test(position)) throw new Error(`No ${name} in the position`)
    position = position.replace(
      element,
      value === null ? '' : `\n    <${name}>${escape(value)}</${name}>`,
    )
  }
  return position
}

/**
 * A position built from a recorded one with a text put before its first
 * description section's content (ASSUMPTION(oferty-pracy-amk.12/ASM-1)).
 */
export function withLeadingText(base: string, html: string): string {
  const position = base.replace('<![CDATA[', `<![CDATA[${html}`)
  if (position === base) throw new Error('No description in the position')
  return position
}

/** A list of the given positions, as Personio writes one. */
export function list(positions: readonly string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '',
    '<workzag-jobs>',
    '',
    ...positions.flatMap((position) => [position, '']),
    '</workzag-jobs>',
  ].join('\n')
}

/**
 * A fetch answering Personio's list of each company from `lists`, keyed by
 * the company identifier. Every request is recorded; a company not given
 * answers Personio's 404 page. A list of positions is answered as one XML
 * document.
 */
export function personioService(
  lists: Record<string, readonly string[] | (() => Response)>,
) {
  const requests: string[] = []
  const fetch = async (input: URL | RequestInfo): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    requests.push(url.href)
    const company = url.hostname.endsWith('.jobs.personio.de')
      ? url.hostname.slice(0, -'.jobs.personio.de'.length)
      : undefined
    const answer =
      company !== undefined && url.pathname === '/xml'
        ? lists[company]
        : undefined
    if (answer === undefined) return recordedNotFound()
    if (typeof answer === 'function') return answer()
    return new Response(list(answer), {
      status: 200,
      headers: { 'content-type': 'text/xml' },
    })
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}

/** A recorded list answered whole, as Personio gave it. */
export const recordedResponse = (name: RecordedList) => () =>
  new Response(recordedList(name), {
    status: 200,
    headers: { 'content-type': 'text/xml' },
  })
