import type { CompanySource, LeverCompanySource } from './company-sources.ts'

/**
 * The entries of the list of company sources (CL-R01, L1-R01). Adding a
 * company on a service with a connector is a new entry here and needs no
 * other change; a withdrawn company is disabled, not removed (CL-R12).
 */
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
