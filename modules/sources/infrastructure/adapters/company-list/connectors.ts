import {
  companySources,
  type CompanySource,
} from '../../../domain/company-sources.ts'
import { createAshbyConnector } from '../ashby/connector.ts'
import { createBambooHrConnector } from '../bamboohr/connector.ts'
import type { SourceConnector } from '../connector.ts'
import { createGreenhouseConnector } from '../greenhouse/connector.ts'
import { createLeverConnector } from '../lever/connector.ts'
import { createTeamtailorConnector } from '../teamtailor/connector.ts'
import type { CompanyListTransport } from './company-list.ts'

/**
 * One connector instance per entry of the list of company sources, enabled
 * or disabled, by the entry's service (company list connectors, part 3).
 */
export function createCompanyListConnectors(
  entries: readonly CompanySource[] = companySources,
  transport: CompanyListTransport = {},
): SourceConnector[] {
  return entries.map((entry) => {
    switch (entry.service) {
      case 'lever':
        return createLeverConnector(entry, transport)
      case 'ashby':
        return createAshbyConnector(entry, transport)
      case 'greenhouse':
        return createGreenhouseConnector(entry, transport)
      case 'bamboohr':
        return createBambooHrConnector(entry, transport)
      case 'teamtailor':
        return createTeamtailorConnector(entry, transport)
    }
  })
}
