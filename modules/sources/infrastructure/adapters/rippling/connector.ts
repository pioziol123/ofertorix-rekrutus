import {
  companySourceId,
  type RipplingCompanySource,
} from '../../../domain/company-sources.ts'
import {
  AdReadFailedError,
  createCompanyListRequest,
  createCompanyListTally,
  readListedAdsOneByOne,
  type CompanyListTransport,
} from '../company-list/company-list.ts'
import {
  ConnectorError,
  throwIfAborted,
  type AdContent,
  type ConnectorResult,
  type ScopeParameters,
  type SourceConnector,
} from '../connector.ts'
import {
  groupRipplingItems,
  translateRipplingAd,
  translateRipplingListing,
} from './translate.ts'

const adapterVersion = 1

/** The page size of every list request (RP-R05). */
export const ripplingPageSize = 1000

/** The message stored with a sync of a list Rippling does not know (CL-R10). */
export const ripplingListNotFound = 'Company list not found on Rippling'

const boardsBase = 'https://api.rippling.com/platform/api/ats/v2/board/'

/**
 * The list request of a board: the first page without a page number, a
 * later one with its `page` (RP-R05).
 */
export function ripplingListUrl(board: string, page?: number): URL {
  const url = new URL(`${boardsBase}${encodeURIComponent(board)}/jobs`)
  url.searchParams.set('pageSize', String(ripplingPageSize))
  if (page !== undefined) url.searchParams.set('page', String(page))
  return url
}

/** The separate read of one ad of a board (RP-R04). */
export const ripplingAdUrl = (board: string, id: string): URL =>
  new URL(
    `${boardsBase}${encodeURIComponent(board)}/jobs/${encodeURIComponent(id)}`,
  )

/**
 * One company list on Rippling ATS (RP). Ignores the scope a request
 * carries: every list is read whole (CL-R04, RP-R01), and the schedule
 * requests it and a complete sync marks absent ads unavailable (CL-R05,
 * CL-R06). The first page gives the number of pages and of entries; every
 * other page is read in turn (RP-R05). A later page answered with an error
 * or an unexpected shape ends the reading of pages, and fewer or more
 * entries than the first page reported make the sync incomplete; the ads
 * read are stored. Entries with the same identifier are one job with all
 * their locations (RP-R03). Then each job ad is read once, one after
 * another, and read ads are handed over in batches; an entry that is not a
 * job ad by its title is not read (RP-R04, CL-R13). A read answered with
 * anything but 200 and a JSON object skips its ad and makes the sync
 * incomplete; any other failure of a request (no answer after the retries,
 * a body over the limit, a deferral beyond the limit) ends the fetch.
 * HTTP 404 to the first list request is a missing list (CL-R10); the request
 * limits are those of every company list (CL-R11).
 */
export function createRipplingConnector(
  entry: RipplingCompanySource,
  transport: CompanyListTransport = {},
): SourceConnector {
  const request = createCompanyListRequest('Rippling', transport)
  const headers = { accept: 'application/json' }
  return {
    name: companySourceId(entry),
    infersUnavailabilityFromAbsence: true,
    scheduled: true,
    enabled: () => entry.enabled,
    scopeParameters: () => ({
      service: entry.service,
      company: entry.company,
      adapterVersion,
    }),
    async fetch(parameters, onBatch, signal) {
      throwIfAborted(signal)
      const board = readBoard(parameters, entry)
      const first = await request(ripplingListUrl(board), { headers }, signal)
      if (first.status === 404) throw new ConnectorError(ripplingListNotFound)
      if (!first.ok) throw new ConnectorError(`Rippling HTTP ${first.status}`)
      const listing = await readPages(
        parseFirstPage(first.body),
        async (page) => {
          // ASSUMPTION(oferty-pracy-amk.9/ASM-4): a later page fails when it
          // is answered with an error status after the retries or with an
          // unexpected shape; no answer after the retries, a body over the
          // limit or a deferral beyond the limit ends the fetch (CL-R11).
          const answer = await request(
            ripplingListUrl(board, page),
            { headers },
            signal,
          )
          if (!answer.ok) return `HTTP ${answer.status}`
          return parseItems(answer.body) ?? 'an unexpected shape'
        },
        signal,
      )
      const tally = createCompanyListTally({ filtered: false })
      await readListedAdsOneByOne(
        groupRipplingItems(listing.items).map((items) =>
          translateRipplingListing(items, entry.companyName),
        ),
        async (ad: AdContent, signal) => {
          const read = await request(
            ripplingAdUrl(board, ad.jobOfferKey.trim()),
            { headers },
            signal,
          )
          if (read.status !== 200)
            throw new AdReadFailedError(`Rippling ad HTTP ${read.status}`)
          const content = translateRipplingAd(ad, parseJson(read.body))
          if (!content) throw new AdReadFailedError(unexpectedAdShape)
          return content
        },
        tally,
        onBatch,
        signal,
      )
      return withListing(tally.result(), listing)
    },
  }
}

type FirstPage = { totalItems: number; totalPages: number; items: unknown[] }

type Listing = FirstPage & {
  pages: number
  /** The page that failed and how, when one did. */
  failed?: { page: number; reason: string }
}

/**
 * Reads the pages after the first one, numbered from 0 as the first answer
 * is, up to the first answer's `totalPages` (RP-R05). A page that fails ends
 * the reading.
 */
async function readPages(
  first: FirstPage,
  page: (page: number) => Promise<unknown[] | string>,
  signal: AbortSignal,
): Promise<Listing> {
  const listing: Listing = { ...first, items: [...first.items], pages: 1 }
  // ASSUMPTION(oferty-pracy-amk.9/ASM-3): Rippling numbers pages from 0, so
  // the pages after the first are 1 to totalPages - 1.
  for (let number = 1; number < first.totalPages; number++) {
    throwIfAborted(signal)
    const answer = await page(number)
    if (typeof answer === 'string') {
      listing.failed = { page: number, reason: answer }
      return listing
    }
    listing.pages++
    listing.items.push(...answer)
  }
  return listing
}

/**
 * The tally's outcome, incomplete also when a page failed or the pages held
 * another number of entries than the first page reported (RP-R05). The
 * diagnostics add the reported numbers, the entries listed and the pages
 * read.
 */
function withListing(result: ConnectorResult, listing: Listing) {
  const diagnostics = {
    ...result.diagnostics,
    totalItems: listing.totalItems,
    totalPages: listing.totalPages,
    listed: listing.items.length,
    pages: listing.pages,
  }
  const issues = [
    !result.complete && result.reason,
    // ASSUMPTION(oferty-pracy-amk.9/ASM-3): pages are numbered from 0, so the
    // page shown to the owner counts from 1.
    listing.failed &&
      `Rippling page ${listing.failed.page + 1} of ${listing.totalPages} failed with ${listing.failed.reason}; availability unchanged`,
    listing.items.length !== listing.totalItems &&
      `Rippling listed ${listing.items.length} of ${listing.totalItems} entries; availability unchanged`,
  ].filter((issue): issue is string => !!issue)
  if (!issues.length) return { ...result, diagnostics }
  return {
    complete: false as const,
    reason: issues.join('; '),
    diagnostics,
  }
}

const unexpectedShape = 'Rippling response has an unexpected shape'
const unexpectedAdShape = 'Rippling ad response has an unexpected shape'

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    return undefined
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/** The entries of a list page: a JSON object with the array `items`. */
function parseItems(body: Buffer): unknown[] | null {
  const items = record(parseJson(body)).items
  return Array.isArray(items) ? items : null
}

/**
 * The first page also gives the number of entries and of pages of the
 * whole list; anything else is an unexpected shape.
 */
function parseFirstPage(body: Buffer): FirstPage {
  const value = record(parseJson(body))
  const { items, totalItems, totalPages } = value
  if (!Array.isArray(items) || !count(totalItems) || !count(totalPages))
    throw new ConnectorError(unexpectedShape)
  return { items, totalItems, totalPages }
}

/** The board fixed at the request, checked to be this list's. */
function readBoard(
  parameters: ScopeParameters,
  entry: RipplingCompanySource,
): string {
  if (
    parameters.service !== 'rippling' ||
    parameters.company !== entry.company ||
    parameters.adapterVersion !== adapterVersion
  )
    throw new ConnectorError('Invalid Rippling scope')
  return entry.company
}
