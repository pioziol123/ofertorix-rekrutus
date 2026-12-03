import {
  companySources,
  type CompanySource,
} from '../../../domain/company-sources.ts'
import type { SourceConnector } from '../connector.ts'
import {
  createLeverConnector,
  type LeverTransport,
} from '../lever/connector.ts'

/**
 * One connector instance per entry of the list of company sources, enabled
 * or disabled, by the entry's service (company list connectors, part 3).
 */
export function createCompanyListConnectors(
  entries: readonly CompanySource[] = companySources,
  transport: LeverTransport = {},
): SourceConnector[] {
  return entries.map((entry) => {
    switch (entry.service) {
      case 'lever':
        return createLeverConnector(entry, transport)
    }
  })
}
