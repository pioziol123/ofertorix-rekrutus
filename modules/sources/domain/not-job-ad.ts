/**
 * The one title rule, shared by every company list connector, remocate and
 * every careers page connector, that recognises an entry which is not a job
 * ad: an open, spontaneous or general application, a talent pool or a call
 * for future openings (CL-R13). The title is trimmed and matched
 * case-insensitively. Descriptions are never matched, and single words such
 * as "general", "application", "talent" or "future" are never enough.
 */
const patterns: readonly RegExp[] = [
  /\b(general|open|spontaneous|speculative|unsolicited)\s+(interest\s+|internship\s+)?applications?\b/i,
  /^\s*general\s+interest\s*$/i,
  /\btalents?\s+(pool|community|network|pipeline)\b/i,
  /\bexpression\s+of\s+interest\b/i,
  /\bfuture\s+(\w+\s+)?(opportunit\w*|openings)\b/i,
  /\bdon.?t\s+see\s+(your|a|the)\s+(role|position|job)/i,
  /\bcan.?t\s+find\s+(a|the|your)\s+(role|position|job)/i,
  /^\s*wild\s*card\s*$/i,
  /\bgeneral\s+inquir(y|ies)\b/i,
  /\bopen\s+call\b/i,
  /initiativbewerbung/i,
  /blindbewerbung/i,
  /candidature\s+spontan/i,
]

export function isNotJobAdTitle(title: string): boolean {
  const trimmed = title.trim()
  return patterns.some((pattern) => pattern.test(trimmed))
}
