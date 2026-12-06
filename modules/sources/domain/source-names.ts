import { companySourceName, findCompanySource } from './company-sources.ts'
import { jobspyCatalog } from './jobspy-catalog.ts'
import { polishCatalog } from './polish-catalog.ts'
import { remocateSource } from './remocate-source.ts'

/**
 * What the application says about a catalogue source, from the one place
 * that describes every one of them (company list connectors, part 2): its
 * display name and how its ads are read.
 */
export type SourceDescription = {
  /** The display name; a source without one shows its id. */
  name: string
  /**
   * Whether a read ad carries its source name and remote-work assessment,
   * and what the assessment reads: the service's original record (the
   * portals and Himalayas) or the stored title, description and work mode
   * (company lists, whose services name their fields differently).
   */
  assessment: 'source-record' | 'stored-content' | null
}

/**
 * SOLID.Jobs, Himalayas and remocate, which have no catalogue of their own.
 * SOLID.Jobs ads carry no source name or assessment. remocate's ads carry
 * both, its assessment reading the stored title, description and work mode
 * as a company list's does (RM, the company list rules apply to it).
 */
const ownSources: Record<string, SourceDescription> = {
  'solid-jobs': { name: 'SOLID.Jobs', assessment: null },
  himalayas: { name: 'Himalayas', assessment: 'source-record' },
  [remocateSource.id]: {
    name: remocateSource.name,
    assessment: 'stored-content',
  },
}

export function describeSource(source: string): SourceDescription {
  if (Object.hasOwn(ownSources, source)) return ownSources[source]!
  if (Object.hasOwn(jobspyCatalog, source))
    return {
      name: jobspyCatalog[source as keyof typeof jobspyCatalog].name,
      assessment: 'source-record',
    }
  if (Object.hasOwn(polishCatalog, source))
    return {
      name: polishCatalog[source as keyof typeof polishCatalog].name,
      assessment: 'source-record',
    }
  const company = findCompanySource(source)
  if (company)
    return { name: companySourceName(company), assessment: 'stored-content' }
  return { name: source, assessment: null }
}

/** The display name of a source (T1 approach, item 1). */
export function sourceName(source: string): string {
  return describeSource(source).name
}
