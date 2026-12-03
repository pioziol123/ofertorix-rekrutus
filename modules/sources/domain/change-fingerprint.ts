import { hash } from './canonical-hash.ts'

/**
 * The fingerprint that decides whether an ad changed (RV-R01): the canonical
 * hash of the stored ad content without the service's original record
 * (`sourceRecord`). The content is taken in its stored JSON form, so content
 * about to be saved and the same content read back from a revision's
 * payload have one fingerprint.
 */
export function changeFingerprint(content: Record<string, unknown>): string {
  const stored = JSON.parse(JSON.stringify(content)) as Record<string, unknown>
  delete stored.sourceRecord
  return hash(stored)
}
