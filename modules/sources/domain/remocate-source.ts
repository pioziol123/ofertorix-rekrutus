/**
 * The remocate source (RM-R01): the job portal www.remocate.app, read as one
 * source. It is not an entry of the list of company sources, since it has no
 * company of its own; its enabled flag is held here, beside its description
 * in the description of catalogue sources (`source-names.ts`), as an entry's
 * flag is. It is withdrawn by disabling it (CL-R12).
 */
export const remocateSource = {
  id: 'remocate',
  name: 'remocate',
  enabled: true,
}

/**
 * The fixed filter of the source (RM-R03): the three remocate categories, in
 * the order they are read, each read on its own.
 */
export const remocateCategories = ['development', 'qa', 'manager'] as const

export type RemocateCategory = (typeof remocateCategories)[number]
