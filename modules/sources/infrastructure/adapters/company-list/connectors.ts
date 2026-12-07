import {
  companySources,
  type CompanySource,
} from '../../../domain/company-sources.ts'
import { createAshbyConnector } from '../ashby/connector.ts'
import { createBambooHrConnector } from '../bamboohr/connector.ts'
import { createBreezyHrConnector } from '../breezyhr/connector.ts'
import { createB9CareersConnector } from '../careers-b9/connector.ts'
import { createBendingSpoonsCareersConnector } from '../careers-bending-spoons/connector.ts'
import { createJetBiCareersConnector } from '../careers-jet-bi/connector.ts'
import { createImmigramCareersConnector } from '../careers-immigram/connector.ts'
import { createOndeCareersConnector } from '../careers-onde/connector.ts'
import { createOutsideDigitalCareersConnector } from '../careers-outside-digital/connector.ts'
import { createScalableSolutionsCareersConnector } from '../careers-scalable-solutions/connector.ts'
import { createSkyroCareersConnector } from '../careers-skyro/connector.ts'
import { createComeetConnector } from '../comeet/connector.ts'
import type { SourceConnector } from '../connector.ts'
import { createGemConnector } from '../gem/connector.ts'
import { createGreenhouseConnector } from '../greenhouse/connector.ts'
import { createHiBobConnector } from '../hibob/connector.ts'
import { createJazzHrConnector } from '../jazzhr/connector.ts'
import { createLeverConnector } from '../lever/connector.ts'
import { createLuccaConnector } from '../lucca/connector.ts'
import { createNodiConnector } from '../nodi/connector.ts'
import { createPersonioConnector } from '../personio/connector.ts'
import { createPinpointConnector } from '../pinpoint/connector.ts'
import { createRecruiteeConnector } from '../recruitee/connector.ts'
import { createRipplingConnector } from '../rippling/connector.ts'
import { createTeamtailorConnector } from '../teamtailor/connector.ts'
import { createWorkableConnector } from '../workable/connector.ts'
import { createWorkablePacing } from '../workable/pacing.ts'
import { createWorkdayConnector } from '../workday/connector.ts'
import { createZohoRecruitConnector } from '../zohorecruit/connector.ts'
import type { CompanyListTransport } from './company-list.ts'

/**
 * One connector instance per entry of the list of company sources, enabled
 * or disabled, by the entry's service (company list connectors, part 3).
 * The Workable lists share one gate, so their requests start apart however
 * many of them sync at the same time (WK-R04); the registry is built once
 * per process.
 */
export function createCompanyListConnectors(
  entries: readonly CompanySource[] = companySources,
  transport: CompanyListTransport = {},
): SourceConnector[] {
  const workablePacing = createWorkablePacing(transport)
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
      case 'workable':
        return createWorkableConnector(entry, transport, workablePacing)
      case 'recruitee':
        return createRecruiteeConnector(entry, transport)
      case 'workday':
        return createWorkdayConnector(entry, transport)
      case 'rippling':
        return createRipplingConnector(entry, transport)
      case 'jazzhr':
        return createJazzHrConnector(entry, transport)
      case 'breezyhr':
        return createBreezyHrConnector(entry, transport)
      case 'personio':
        return createPersonioConnector(entry, transport)
      case 'comeet':
        return createComeetConnector(entry, transport)
      case 'pinpoint':
        return createPinpointConnector(entry, transport)
      case 'gem':
        return createGemConnector(entry, transport)
      case 'zohorecruit':
        return createZohoRecruitConnector(entry, transport)
      case 'nodi':
        return createNodiConnector(entry, transport)
      case 'hibob':
        return createHiBobConnector(entry, transport)
      case 'lucca':
        return createLuccaConnector(entry, transport)
      case 'careers':
        // A careers page has a connector made for it alone (CS, CB, CJ, CO, C9, CC, CN, CI).
        switch (entry.company) {
          case 'skyro':
            return createSkyroCareersConnector(entry, transport)
          case 'bending-spoons':
            return createBendingSpoonsCareersConnector(entry, transport)
          case 'jet-bi':
            return createJetBiCareersConnector(entry, transport)
          case 'outside-digital':
            return createOutsideDigitalCareersConnector(entry, transport)
          case 'b9':
            return createB9CareersConnector(entry, transport)
          case 'scalable-solutions':
            return createScalableSolutionsCareersConnector(entry, transport)
          case 'onde':
            return createOndeCareersConnector(entry, transport)
          case 'immigram':
            return createImmigramCareersConnector(entry, transport)
        }
    }
  })
}
