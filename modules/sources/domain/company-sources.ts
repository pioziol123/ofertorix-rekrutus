/**
 * The list of company sources (CL-R01): every company list the application
 * knows, each one company's list of ads in an external recruitment service.
 * The one owner of a company list's source id, company name, service,
 * company identifier, region and enabled flag; the display name is derived
 * from it (CL-R02). Adding a company on a service with a connector is a new
 * entry here and needs no other change. A withdrawn company is disabled, not
 * removed, so its history and ads keep its display name (CL-R12).
 *
 * Pure data and rules, so the page "Synchronizacje" reads display names
 * through the module's view entry.
 */

/** Every service with a company list connector, with its display name. */
export const companyListServices = {
  lever: { name: 'Lever' },
} as const

export type CompanyListService = keyof typeof companyListServices

/**
 * A filter the service applies itself, as the parameters of its read
 * (CL-R04). A list has one only where its service section names one.
 */
export type CompanyListFilter = Readonly<Record<string, string>>

type Entry = {
  /** The company's identifier on the service; never changes once used. */
  company: string
  /** The company name every ad of the list carries (CL-R07). */
  companyName: string
  enabled: boolean
  filter?: CompanyListFilter
}

/** A company list on Lever, read in its US or EU region (L1-R01). */
export type LeverCompanySource = Entry & {
  service: 'lever'
  region: 'us' | 'eu'
}

export type CompanySource = LeverCompanySource

const lever = (
  company: string,
  companyName: string,
  region: 'us' | 'eu',
): LeverCompanySource => ({
  service: 'lever',
  company,
  companyName,
  region,
  enabled: true,
})

export const companySources: readonly CompanySource[] = [
  lever('1inch', '1inch', 'us'),
  lever('contentsquare', 'Contentsquare', 'us'),
  lever('truv', 'Truv', 'us'),
  lever('metabase', 'Metabase', 'us'),
  lever('superside', 'Superside', 'us'),
  lever('toptal', 'Toptal', 'us'),
  lever('fly', 'Fly.io', 'us'),
  lever('coinspaid', 'Coinspaid', 'eu'),
  lever('pnlfin', 'Finom', 'eu'),
]

/** The source id `<service>-<company identifier>`, e.g. `lever-1inch`. */
export function companySourceId(entry: CompanySource): string {
  return `${entry.service}-${entry.company}`
}

/** The display name `<company name> · <service>`, e.g. "1inch · Lever". */
export function companySourceName(entry: CompanySource): string {
  return `${entry.companyName} · ${companyListServices[entry.service].name}`
}

/** The entry of a company list by its source id, if any. */
export function findCompanySource(id: string): CompanySource | undefined {
  return companySources.find((entry) => companySourceId(entry) === id)
}
