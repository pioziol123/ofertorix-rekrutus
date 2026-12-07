import { companySources } from './company-source-list.ts'

export { companySources }

/**
 * The list of company sources (CL-R01): every company list the application
 * knows, each one company's list of ads in an external recruitment service.
 * The one owner of a company list's source id, company name, service,
 * company identifier, region or host and enabled flag; the display name is derived
 * from it (CL-R02). The entries live in `company-source-list.ts`; adding a
 * company on a service with a connector is a new entry there and needs no
 * other change. A withdrawn company is disabled, not
 * removed, so its history and ads keep its display name (CL-R12).
 *
 * Pure data and rules, so the page "Synchronizacje" reads display names
 * through the module's view entry.
 */

/** Every service with a company list connector, with its display name. */
export const companyListServices = {
  lever: { name: 'Lever' },
  ashby: { name: 'Ashby' },
  greenhouse: { name: 'Greenhouse' },
  bamboohr: { name: 'BambooHR' },
  teamtailor: { name: 'Teamtailor' },
  workable: { name: 'Workable' },
  recruitee: { name: 'Recruitee' },
  workday: { name: 'Workday' },
  rippling: { name: 'Rippling' },
  jazzhr: { name: 'JazzHR' },
  breezyhr: { name: 'Breezy HR' },
  personio: { name: 'Personio' },
  comeet: { name: 'Comeet' },
  pinpoint: { name: 'Pinpoint' },
  gem: { name: 'Gem' },
  zohorecruit: { name: 'Zoho Recruit' },
  nodi: { name: 'Nodi' },
  hibob: { name: 'HiBob' },
  lucca: { name: 'Lucca' },
  careers: { name: 'strona kariery' },
} as const

export type CompanyListService = keyof typeof companyListServices

type Entry = {
  /** The company's identifier on the service; never changes once used. */
  company: string
  /** The company name every ad of the list carries (CL-R07). */
  companyName: string
  enabled: boolean
}

/** A company list on Lever, read in its US or EU region (L1-R01). */
export type LeverCompanySource = Entry & {
  service: 'lever'
  region: 'us' | 'eu'
}

/**
 * A company list on Ashby (AS-R01). `company` is the board name as written,
 * which may hold capitals and spaces, e.g. `Applied Compute`; the list is
 * read with it as given.
 */
export type AshbyCompanySource = Entry & { service: 'ashby' }

/**
 * A company list on Greenhouse (GH-R01). `company` is the board identifier;
 * every board is read on Greenhouse's one address, so no region is needed.
 */
export type GreenhouseCompanySource = Entry & { service: 'greenhouse' }

/**
 * A company list on BambooHR (BH-R01). `company` is the company's
 * identifier, the first label of its own address `<company>.bamboohr.com`,
 * on which its list is read.
 */
export type BambooHrCompanySource = Entry & { service: 'bamboohr' }

/**
 * A company list on Teamtailor (TT-R01). Teamtailor recognises a company by
 * the host of its careers site, often the company's own domain, so the entry
 * names it; `company` is the company's short name, part of the source id.
 */
export type TeamtailorCompanySource = Entry & {
  service: 'teamtailor'
  /** The careers site's host the list is read from, e.g. `join.noda.live`. */
  host: string
}

/**
 * A company list on Workable (WK-R01). `company` is the account's board
 * identifier, e.g. `feeldco`; every board is read on Workable's one address,
 * so no region or host is needed.
 */
export type WorkableCompanySource = Entry & { service: 'workable' }

/**
 * A company list on Recruitee (RC-R01). Each list is read on the company's
 * careers host, `<company>.recruitee.com` or a domain of the company's own,
 * so the entry names it; `company` is the company's identifier on
 * Recruitee, used only in the source id.
 */
export type RecruiteeCompanySource = Entry & {
  service: 'recruitee'
  /** The careers host the list is read from, e.g. `careers.hostaway.com`. */
  host: string
}

/**
 * A company list on Workday (WD-R01). `company` is the Workday tenant, e.g.
 * `zendesk`; the list is read on the tenant's Workday host and from its
 * careers site there. A list with a filter names the facets Workday applies
 * itself (WD-R03); every other list is read whole.
 */
export type WorkdayCompanySource = Entry & {
  service: 'workday'
  /** The host label before `.myworkdayjobs.com`, e.g. `zendesk.wd1`. */
  host: string
  /** The careers site of the tenant, e.g. `zendesk`. */
  site: string
  /**
   * The facets Workday applies to the list, each a facet name with the ids
   * of its values, e.g. `{ jobFamilyGroup: ['5c7e…'] }`; absent for a list
   * without a filter.
   */
  filter?: Readonly<Record<string, readonly string[]>>
}

/**
 * A company list on Rippling ATS (RP-R01). `company` is the board
 * identifier, e.g. `prisma-careers`; every board is read on Rippling's one
 * address, so no region or host is needed.
 */
export type RipplingCompanySource = Entry & { service: 'rippling' }

/**
 * A company list on JazzHR (JZ-R01). `company` is the company's identifier,
 * the first label of its job pages' address `<company>.applytojob.com`, on
 * which its list and its ads are read.
 */
export type JazzHrCompanySource = Entry & { service: 'jazzhr' }

/**
 * A company list on Breezy HR (BZ-R01). `company` is the company's
 * identifier, the first label of its own Breezy HR address
 * `<company>.breezy.hr`, on which its list and its ads are read.
 */
export type BreezyHrCompanySource = Entry & { service: 'breezyhr' }

/**
 * A company list on Personio (PS-R01). `company` is the company's
 * identifier, the first label of its own Personio address
 * `<company>.jobs.personio.de`, on which its list is read and its ads'
 * pages are found.
 */
export type PersonioCompanySource = Entry & { service: 'personio' }

/**
 * A company list on Comeet (CM-R01). `company` is the company's Comeet
 * slug, e.g. `musegroup`, used in the source id; the list is read with the
 * company's Comeet UID and the key of its careers widget, which the entry
 * does not hold: every sync reads it from the company's own careers page
 * (CM-R03).
 */
export type ComeetCompanySource = Entry & {
  service: 'comeet'
  /** The company's UID on Comeet, e.g. `FA.001`. */
  uid: string
  /** The company's careers page that carries the widget key. */
  careersPage: string
}

/**
 * A company list on Pinpoint (PP-R01). `company` is the company's board,
 * the first label of its own Pinpoint address `<company>.pinpointhq.com`,
 * on which its list is read.
 */
export type PinpointCompanySource = Entry & { service: 'pinpoint' }

/**
 * A company list on Gem (GM-R01). `company` is the company's job board,
 * its vanity path on Gem, e.g. `theburntapp-com`, with which its list is
 * read.
 */
export type GemCompanySource = Entry & { service: 'gem' }

/**
 * A company list on Zoho Recruit (ZH-R01). Zoho Recruit serves a company's
 * careers site on a host of its own, often the company's own domain, so the
 * entry names it; `company` is the company's identifier on Zoho Recruit,
 * used only in the source id, written `zohorecruit-<company>`.
 */
export type ZohoRecruitCompanySource = Entry & {
  service: 'zohorecruit'
  /** The careers host the list and the ads are read on, e.g. `careers.effvision.com`. */
  host: string
}

/**
 * A company list on Nodi (ND-R01). `company` is the company's identifier
 * on Nodi, e.g. `dlocal`, with which its list is read. Nodi answers an
 * unknown company as a company without ads (ND-R03).
 */
export type NodiCompanySource = Entry & { service: 'nodi' }

/**
 * A company list on HiBob (HB-R01). `company` is the company's identifier
 * on HiBob, e.g. `join-tangem`, which names its careers host
 * `<company>.careers.hibob.com` and is sent with the read of its list.
 */
export type HiBobCompanySource = Entry & { service: 'hibob' }

/**
 * A company list on Lucca (LC-R01). `company` is the company's path on
 * Lucca's job board, e.g. `tremau`, whose page
 * `https://jobs.world.luccasoftware.com/<company>` lists its ads.
 */
export type LuccaCompanySource = Entry & { service: 'lucca' }

/**
 * A company's own careers page (CS-R02, CB-R02, CJ-R02, CO-R02, C9-R02, CC-R02, CN-R02, CI-R02), read by a connector made for that
 * page alone, so `company` names the page as well as the company and is one
 * of the pages with a connector. Its source id is `careers-<company>`, e.g.
 * `careers-skyro`, and its display name "<company name> · strona kariery".
 */
export type CareersPageCompanySource = Entry & {
  service: 'careers'
  company:
    | 'skyro'
    | 'bending-spoons'
    | 'jet-bi'
    | 'outside-digital'
    | 'b9'
    | 'scalable-solutions'
    | 'onde'
    | 'immigram'
}

export type CompanySource =
  | LeverCompanySource
  | AshbyCompanySource
  | GreenhouseCompanySource
  | BambooHrCompanySource
  | TeamtailorCompanySource
  | WorkableCompanySource
  | RecruiteeCompanySource
  | WorkdayCompanySource
  | RipplingCompanySource
  | JazzHrCompanySource
  | BreezyHrCompanySource
  | PersonioCompanySource
  | ComeetCompanySource
  | PinpointCompanySource
  | GemCompanySource
  | ZohoRecruitCompanySource
  | NodiCompanySource
  | HiBobCompanySource
  | LuccaCompanySource
  | CareersPageCompanySource

/**
 * The source id `<service>-<company identifier>`, e.g. `lever-1inch`. Ashby
 * ignores the case of a board name, so its identifier is the board name in
 * lower case with each space replaced by a hyphen, e.g.
 * `ashby-applied-compute` (AS-R03).
 */
export function companySourceId(entry: CompanySource): string {
  const company =
    entry.service === 'ashby'
      ? entry.company.toLowerCase().replaceAll(' ', '-')
      : entry.company
  return `${entry.service}-${company}`
}

/** The display name `<company name> · <service>`, e.g. "1inch · Lever". */
export function companySourceName(entry: CompanySource): string {
  return `${entry.companyName} · ${companyListServices[entry.service].name}`
}

/** The entry of a company list by its source id, if any. */
export function findCompanySource(id: string): CompanySource | undefined {
  return companySources.find((entry) => companySourceId(entry) === id)
}
