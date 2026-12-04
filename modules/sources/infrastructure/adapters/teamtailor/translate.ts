import type { AdContent } from '../connector.ts'
import type { FeedRecord, FeedValue } from './feed.ts'

/**
 * Translates one item of a Teamtailor feed into stored ad content (TT-R02).
 * The company name is the entry's, not the item's `company_name` or the
 * channel title. Teamtailor's public feed gives no working time, salary,
 * experience level or expiry date, so they stay unknown. The identifier is
 * empty and the title null when Teamtailor gives none, so the shared tally
 * rejects the item. The original record is the item as read from the feed:
 * each element by name, its text or its child elements.
 */
export function translateTeamtailorItem(
  item: FeedRecord,
  companyName: string,
): AdContent {
  const mode = workMode(text(item.remoteStatus))
  return {
    jobOfferKey: text(item.guid) ?? '',
    url: text(item.link),
    title: text(item.title),
    company: companyName,
    description: typeof item.description === 'string' ? item.description : '',
    locations: locations(item['tt:locations']),
    isRemote: mode.isRemote,
    isHybrid: mode.isHybrid,
    contractTime: null,
    experienceLevel: null,
    validFrom: moment(text(item.pubDate)),
    validTo: null,
    salaries: [],
    skills: [],
    qualificationUnknown: [],
    sourceRecord: item,
  }
}

const text = (value: FeedValue | undefined): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const list = (value: FeedValue | undefined): FeedValue[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

const record = (value: FeedValue): FeedRecord =>
  typeof value === 'object' && !Array.isArray(value) ? value : {}

/**
 * One value per `tt:location`: its name, or its city and country joined
 * with ", " when the name is empty; empty values are left out.
 */
function locations(value: FeedValue | undefined): string[] {
  const result: string[] = []
  for (const element of list(value).map(record)) {
    for (const location of list(element['tt:location']).map(record)) {
      const name =
        text(location['tt:name']) ??
        [text(location['tt:city']), text(location['tt:country'])]
          .filter(Boolean)
          .join(', ')
      if (name) result.push(name)
    }
  }
  return result
}

/**
 * `fully` is remote, `hybrid` hybrid and `onsite` office; `none`, no value
 * or any other value leaves the work mode unknown.
 */
function workMode(status: string | null): {
  isRemote: boolean | null
  isHybrid: boolean | null
} {
  switch (status) {
    case 'fully':
      return { isRemote: true, isHybrid: false }
    case 'hybrid':
      return { isRemote: false, isHybrid: true }
    case 'onsite':
      return { isRemote: false, isHybrid: false }
    default:
      return { isRemote: null, isHybrid: null }
  }
}

/** The RFC 822 publication date as an ISO moment, or null. */
function moment(value: string | null): string | null {
  if (value === null) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
