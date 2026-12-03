// Checks a requirements document against the layout and the coverage list of
// the requirements guide of the spec-docs skill: the sections and their order,
// the tables and their columns, the ID formats, and that every requirement is
// checked by a criterion of its task or, for a shared one, excluded with a
// reason.

export interface CoverageIssue {
  line: number
  rule: string
  message: string
}

/** A criterion of a task section that is not superseded, as the tracker must hold it. */
export interface TrackedCriterion {
  id: string
  condition: string
}

export interface TaskCriteria {
  code: string
  trackerId: string | null
  line: number
  criteria: TrackedCriterion[]
}

export interface CoverageResult {
  issues: CoverageIssue[]
  tasks: TaskCriteria[]
}

const SHARED_HEADING = 'Shared requirements'
const SHARED_ANCHOR = 'shared-requirements'
const SHARED_PREFIX = 'SR'
const TASK_HEADING =
  /^## ([A-Z][A-Z0-9]{0,2})\. (.+?)(?: \(`?([^()`\s]+)`?\))?$/
const SUBSECTIONS = [
  'Goal',
  'Non-goals',
  'Requirements',
  'Acceptance criteria',
  'Excluded shared requirements',
  'Decisions and open questions',
] as const
const REQUIREMENT_COLUMNS = ['Requirement ID', 'Requirement', 'Source']
const CRITERION_COLUMNS = [
  'Criterion ID',
  'Requirement ID',
  'Condition',
  'Check',
]
const EXCLUSION_COLUMNS = ['Shared requirement ID', 'Reason']
const CHECKS = new Set([
  'Automated test',
  'Automated test on a real database',
  'Check of the running application',
])
const SOURCE = /^\S.*, \d{4}-\d{2}-\d{2}$/
const SUPERSEDED = /^Superseded \([^,()]+, \d{4}-\d{2}-\d{2}\): \S/
const STATES = [
  /^Confirmed \([^,()]+, \d{4}-\d{2}-\d{2}\): \S/,
  /^Observed \(\d{4}-\d{2}-\d{2}\): \S/,
  /^Default, does not block: \S/,
  /^Open, blocks: \S/,
  /^Proposed: \S/,
]
/** States a document handed for implementation no longer holds. */
const NOT_READY = /^(?:Proposed|Open, blocks):/
/** A reason that names no fact about the task. */
const EMPTY_REASON =
  /^(?:n\/?a|none|-|not applicable|does not apply|irrelevant)\.?$/i

interface Line {
  line: number
  text: string
}

interface Row {
  line: number
  cells: string[]
}

interface Requirement {
  id: string
  line: number
  superseded: boolean
}

/** Splits the document into lines, leaving out fenced blocks. */
function contentLines(text: string): Line[] {
  const lines: Line[] = []
  let fence: string | null = null
  for (const [index, raw] of text.split('\n').entries()) {
    const marker = /^\s*(```+|~~~+)/.exec(raw)?.[1]
    if (fence !== null) {
      if (marker?.startsWith(fence)) fence = null
      continue
    }
    if (marker) {
      fence = marker
      continue
    }
    lines.push({ line: index + 1, text: raw })
  }
  return lines
}

function splitRow(text: string): string[] {
  return text
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'))
}

function meaningful(lines: Line[]): Line[] {
  return lines.filter(
    (l) => l.text.trim() !== '' && !/^<a id="[^"]*"><\/a>$/.test(l.text.trim()),
  )
}

function isNone(lines: Line[]): boolean {
  const body = meaningful(lines)
  return body.length === 1 && body[0]!.text.trim() === 'None.'
}

/**
 * Reads the one table a section holds, or `None.`. Reports a missing table,
 * text beside it, wrong columns and rows with the wrong number of cells.
 */
function readTable(
  lines: Line[],
  columns: string[],
  where: string,
  at: number,
  issues: CoverageIssue[],
): Row[] {
  if (isNone(lines)) return []
  const body = meaningful(lines)
  const table = body.filter((l) => l.text.trim().startsWith('|'))
  for (const l of body)
    if (!l.text.trim().startsWith('|'))
      issues.push({
        line: l.line,
        rule: 'section content',
        message: `${where} holds only its table or None.`,
      })
  if (table.length < 2) {
    issues.push({
      line: at,
      rule: 'table',
      message: `${where} has no table with columns ${columns.join(' | ')}`,
    })
    return []
  }
  const header = splitRow(table[0]!.text)
  if (header.join('|') !== columns.join('|'))
    issues.push({
      line: table[0]!.line,
      rule: 'table',
      message: `${where} columns must be ${columns.join(' | ')}`,
    })
  const rows: Row[] = []
  for (const l of table.slice(2)) {
    const cells = splitRow(l.text)
    if (cells.length !== columns.length) {
      issues.push({
        line: l.line,
        rule: 'table',
        message: `row has ${cells.length} cells, ${columns.length} expected`,
      })
      continue
    }
    rows.push({ line: l.line, cells })
  }
  return rows
}

/** Reads requirement rows, checking ID format, source and the superseded form. */
function readRequirements(
  rows: Row[],
  prefix: string,
  seen: Map<string, number>,
  issues: CoverageIssue[],
): Requirement[] {
  const pattern = new RegExp(`^${prefix}-R\\d{2,}$`)
  return rows.flatMap(({ line, cells: [id, text, source] }) => {
    if (!pattern.test(id!)) {
      issues.push({
        line,
        rule: 'ID',
        message: `requirement ID ${id} must be ${prefix}-R01, ${prefix}-R02, …`,
      })
      return []
    }
    claim(id!, line, seen, issues)
    if (!text)
      issues.push({ line, rule: 'requirement', message: `${id} has no text` })
    if (!SOURCE.test(source!))
      issues.push({
        line,
        rule: 'source',
        message: `${id} source must be "<who>, <YYYY-MM-DD>"`,
      })
    const superseded = text!.startsWith('Superseded')
    if (superseded && !SUPERSEDED.test(text!))
      issues.push({
        line,
        rule: 'superseded',
        message: `${id} must read "Superseded (<who>, <YYYY-MM-DD>): <reason>"`,
      })
    return [{ id: id!, line, superseded }]
  })
}

function claim(
  id: string,
  line: number,
  seen: Map<string, number>,
  issues: CoverageIssue[],
): void {
  const first = seen.get(id)
  if (first !== undefined)
    issues.push({
      line,
      rule: 'duplicate ID',
      message: `${id} already appears on line ${first}`,
    })
  else seen.set(id, line)
}

interface Section {
  heading: Line
  anchor: string | null
  body: Line[]
}

/** Splits the lines after the title into `##` sections, with the anchor right above each heading. */
function sections(lines: Line[]): { preamble: Line[]; sections: Section[] } {
  const result: Section[] = []
  const preamble: Line[] = []
  let current: Section | null = null
  for (const [index, l] of lines.entries()) {
    if (l.text.startsWith('## ')) {
      const above = lines
        .slice(0, index)
        .reverse()
        .find((p) => p.text.trim() !== '')
      const anchor = above
        ? (/^<a id="([^"]*)"><\/a>$/.exec(above.text.trim())?.[1] ?? null)
        : null
      current = { heading: l, anchor, body: [] }
      result.push(current)
    } else if (current) current.body.push(l)
    else preamble.push(l)
  }
  return { preamble, sections: result }
}

/** Splits a section body into its `###` subsections. */
function subsections(body: Line[]): { heading: Line; body: Line[] }[] {
  const result: { heading: Line; body: Line[] }[] = []
  for (const l of body) {
    if (l.text.startsWith('### ')) result.push({ heading: l, body: [] })
    else if (result.length) result.at(-1)!.body.push(l)
  }
  return result
}

export function findCoverageIssues(text: string): CoverageResult {
  const issues: CoverageIssue[] = []
  const tasks: TaskCriteria[] = []
  const lines = contentLines(text)
  const seen = new Map<string, number>()
  const codes = new Map<string, number>()

  const title = lines.find((l) => l.text.trim() !== '')
  if (!title || !/^# .+ — Requirements$/.test(title.text))
    issues.push({
      line: title?.line ?? 1,
      rule: 'title',
      message: 'the first line must be "# <Title> — Requirements"',
    })

  const { sections: all } = sections(lines)
  const shared = all.find((s) => s.heading.text === `## ${SHARED_HEADING}`)
  let sharedRequirements: Requirement[] = []
  if (!shared || all[0] !== shared)
    issues.push({
      line: shared?.heading.line ?? all[0]?.heading.line ?? 1,
      rule: 'section order',
      message: `the first section must be "## ${SHARED_HEADING}"`,
    })
  if (shared) {
    if (shared.anchor !== SHARED_ANCHOR)
      issues.push({
        line: shared.heading.line,
        rule: 'anchor',
        message: `"## ${SHARED_HEADING}" needs <a id="${SHARED_ANCHOR}"></a> above it`,
      })
    const rows = readTable(
      shared.body,
      REQUIREMENT_COLUMNS,
      SHARED_HEADING,
      shared.heading.line,
      issues,
    )
    sharedRequirements = readRequirements(rows, SHARED_PREFIX, seen, issues)
  }

  for (const section of all.filter((s) => s !== shared)) {
    const match = TASK_HEADING.exec(section.heading.text)
    if (!match) {
      issues.push({
        line: section.heading.line,
        rule: 'section',
        message: `"${section.heading.text}" is neither "## ${SHARED_HEADING}" nor "## <Code>. <Title> (<tracker id>)"`,
      })
      continue
    }
    const [, code, , trackerId] = match
    if (code === SHARED_PREFIX)
      issues.push({
        line: section.heading.line,
        rule: 'code',
        message: `the code ${SHARED_PREFIX} is reserved for shared requirements`,
      })
    const firstUse = codes.get(code!)
    if (firstUse !== undefined)
      issues.push({
        line: section.heading.line,
        rule: 'code',
        message: `the code ${code} is already used on line ${firstUse}`,
      })
    else codes.set(code!, section.heading.line)
    if (section.anchor !== code!.toLowerCase())
      issues.push({
        line: section.heading.line,
        rule: 'anchor',
        message: `the section needs <a id="${code!.toLowerCase()}"></a> above it`,
      })
    tasks.push(
      checkTask(
        section,
        code!,
        trackerId ?? null,
        sharedRequirements,
        seen,
        issues,
      ),
    )
  }
  return { issues: issues.sort((a, b) => a.line - b.line), tasks }
}

function checkTask(
  section: Section,
  code: string,
  trackerId: string | null,
  shared: Requirement[],
  seen: Map<string, number>,
  issues: CoverageIssue[],
): TaskCriteria {
  const result: TaskCriteria = {
    code,
    trackerId,
    line: section.heading.line,
    criteria: [],
  }
  const parts = subsections(section.body)
  const names = parts.map((p) => p.heading.text.slice(4).trim())
  if (names.join('|') !== SUBSECTIONS.join('|')) {
    issues.push({
      line: section.heading.line,
      rule: 'subsections',
      message: `${code} must have exactly: ${SUBSECTIONS.join(', ')}, in this order`,
    })
  }
  const part = (name: (typeof SUBSECTIONS)[number]) =>
    parts.find((p) => p.heading.text === `### ${name}`)
  for (const p of parts)
    if (meaningful(p.body).length === 0)
      issues.push({
        line: p.heading.line,
        rule: 'empty section',
        message: `${p.heading.text.slice(4)} of ${code} is empty; write None. when it has nothing to hold`,
      })

  const nonGoals = part('Non-goals')
  if (nonGoals && !isNone(nonGoals.body))
    for (const l of meaningful(nonGoals.body))
      if (!/^\s*[-*] \S|^\s{2,}\S/.test(l.text))
        issues.push({
          line: l.line,
          rule: 'non-goals',
          message: `Non-goals of ${code} is a bulleted list`,
        })

  const own = (() => {
    const p = part('Requirements')
    if (!p) return []
    return readRequirements(
      readTable(
        p.body,
        REQUIREMENT_COLUMNS,
        `Requirements of ${code}`,
        p.heading.line,
        issues,
      ),
      code,
      seen,
      issues,
    )
  })()
  const known = new Map([...shared, ...own].map((r) => [r.id, r]))

  const cited = new Set<string>()
  const criteriaPart = part('Acceptance criteria')
  if (criteriaPart) {
    const rows = readTable(
      criteriaPart.body,
      CRITERION_COLUMNS,
      `Acceptance criteria of ${code}`,
      criteriaPart.heading.line,
      issues,
    )
    const pattern = new RegExp(`^${code}-AC\\d{2,}$`)
    for (const { line, cells } of rows) {
      const [id, refs, condition, check] = cells as [
        string,
        string,
        string,
        string,
      ]
      if (!pattern.test(id)) {
        issues.push({
          line,
          rule: 'ID',
          message: `criterion ID ${id} must be ${code}-AC01, ${code}-AC02, …`,
        })
        continue
      }
      claim(id, line, seen, issues)
      const superseded = condition.startsWith('Superseded')
      if (superseded) {
        if (!SUPERSEDED.test(condition))
          issues.push({
            line,
            rule: 'superseded',
            message: `${id} must read "Superseded (<who>, <YYYY-MM-DD>): <reason>"`,
          })
        continue
      }
      if (!condition)
        issues.push({
          line,
          rule: 'criterion',
          message: `${id} has no condition`,
        })
      if (!CHECKS.has(check))
        issues.push({
          line,
          rule: 'check',
          message: `${id} check must be one of: ${[...CHECKS].join('; ')}`,
        })
      const ids = refs
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean)
      if (!ids.length)
        issues.push({
          line,
          rule: 'criterion',
          message: `${id} cites no requirement`,
        })
      for (const ref of ids) {
        const requirement = known.get(ref)
        if (!requirement)
          issues.push({
            line,
            rule: 'unknown requirement',
            message: `${id} cites ${ref}, which is neither a requirement of ${code} nor a shared requirement`,
          })
        else if (requirement.superseded)
          issues.push({
            line,
            rule: 'superseded requirement',
            message: `${id} cites ${ref}, which is superseded`,
          })
        else cited.add(ref)
      }
      result.criteria.push({ id, condition })
    }
  }

  for (const requirement of own)
    if (!requirement.superseded && !cited.has(requirement.id))
      issues.push({
        line: requirement.line,
        rule: 'uncovered requirement',
        message: `${requirement.id} is cited by no criterion of ${code}`,
      })

  const excluded = new Set<string>()
  const exclusionPart = part('Excluded shared requirements')
  if (exclusionPart) {
    const rows = readTable(
      exclusionPart.body,
      EXCLUSION_COLUMNS,
      `Excluded shared requirements of ${code}`,
      exclusionPart.heading.line,
      issues,
    )
    for (const {
      line,
      cells: [id, reason],
    } of rows) {
      const requirement = shared.find((r) => r.id === id)
      if (!requirement)
        issues.push({
          line,
          rule: 'unknown requirement',
          message: `${code} excludes ${id}, which is not a shared requirement`,
        })
      if (!reason || EMPTY_REASON.test(reason))
        issues.push({
          line,
          rule: 'exclusion reason',
          message: `${code} excludes ${id} without a fact that puts it out of reach`,
        })
      if (cited.has(id!))
        issues.push({
          line,
          rule: 'exclusion',
          message: `${code} both checks and excludes ${id}`,
        })
      if (excluded.has(id!))
        issues.push({
          line,
          rule: 'exclusion',
          message: `${code} excludes ${id} twice`,
        })
      excluded.add(id!)
    }
  }
  for (const requirement of shared)
    if (
      !requirement.superseded &&
      !cited.has(requirement.id) &&
      !excluded.has(requirement.id)
    )
      issues.push({
        line: section.heading.line,
        rule: 'uncovered shared requirement',
        message: `${code} neither checks nor excludes ${requirement.id}`,
      })

  const decisions = part('Decisions and open questions')
  if (decisions && !isNone(decisions.body)) {
    for (const l of meaningful(decisions.body)) {
      if (/^\s{2,}\S/.test(l.text)) continue
      const item = /^\s*[-*] (.*)$/.exec(l.text)?.[1]
      if (item === undefined) {
        issues.push({
          line: l.line,
          rule: 'decisions',
          message: `Decisions and open questions of ${code} is a bulleted list`,
        })
        continue
      }
      if (!STATES.some((state) => state.test(item)))
        issues.push({
          line: l.line,
          rule: 'decision state',
          message:
            'an item starts with Confirmed (<who>, <date>):, Observed (<date>):, Default, does not block:, Open, blocks: or Proposed:',
        })
      else if (NOT_READY.test(item))
        issues.push({
          line: l.line,
          rule: 'not ready',
          message: `${code} still has a ${item.split(':')[0]} item`,
        })
    }
  }
  return result
}

/**
 * Compares the criteria of a task section with the tracker's acceptance
 * criteria, one `<Criterion ID>: <Condition>` per line, word for word.
 */
export function compareTrackerCriteria(
  expected: TrackedCriterion[],
  tracker: string,
): string[] {
  const problems: string[] = []
  const actual = new Map<string, string>()
  for (const raw of tracker.split('\n')) {
    const text = raw.trim()
    if (!text) continue
    const match = /^([A-Z][A-Z0-9]{0,2}-AC\d{2,}): (.*)$/.exec(text)
    if (!match) {
      problems.push(
        `line "${text.slice(0, 60)}" is not "<Criterion ID>: <Condition>"`,
      )
      continue
    }
    actual.set(match[1]!, match[2]!)
  }
  for (const { id, condition } of expected) {
    const found = actual.get(id)
    if (found === undefined) problems.push(`${id} is missing`)
    else if (found !== condition)
      problems.push(`${id} differs from the document`)
    actual.delete(id)
  }
  for (const id of actual.keys())
    problems.push(`${id} is not a criterion of the section, or is superseded`)
  return problems
}
