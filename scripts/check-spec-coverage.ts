// Usage: node scripts/check-spec-coverage.ts [--bd] <requirements.md>...
// Checks requirements documents against the layout and coverage list of the
// requirements guide of the spec-docs skill. With --bd it also compares each
// task section's criteria with the acceptance criteria of its bd task. Exits
// 1 when any document has an issue, 2 on wrong usage.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compareTrackerCriteria, findCoverageIssues } from './spec-coverage.ts'

const args = process.argv.slice(2)
const withTracker = args.includes('--bd')
const files = args.filter((arg) => arg !== '--bd')
if (!files.length || files.some((file) => file.startsWith('--'))) {
  console.error(
    'Usage: node scripts/check-spec-coverage.ts [--bd] <requirements.md>...',
  )
  process.exit(2)
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function trackerCriteria(id: string): string | Error {
  try {
    const output = execFileSync('bd', ['show', id, '--json'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const issue = (JSON.parse(output) as { acceptance_criteria?: string }[])[0]
    return issue
      ? (issue.acceptance_criteria ?? '')
      : new Error(`no issue ${id} in bd`)
  } catch (error) {
    return new Error(
      (error as { stderr?: string }).stderr?.trim() || (error as Error).message,
    )
  }
}

let failed = false
for (const file of files) {
  const { issues, tasks } = findCoverageIssues(readFileSync(file, 'utf8'))
  for (const issue of issues)
    console.log(`${file}:${issue.line}: ${issue.rule}: ${issue.message}`)
  if (issues.length) failed = true
  if (!withTracker) continue
  for (const task of tasks) {
    if (!task.trackerId) {
      console.log(
        `${file}:${task.line}: tracker: section ${task.code} names no bd task`,
      )
      failed = true
      continue
    }
    const criteria = trackerCriteria(task.trackerId)
    const problems =
      criteria instanceof Error
        ? [`cannot read ${task.trackerId}: ${criteria.message}`]
        : compareTrackerCriteria(task.criteria, criteria).map(
            (problem) => `${task.trackerId}: ${problem}`,
          )
    for (const problem of problems)
      console.log(`${file}:${task.line}: tracker: ${problem}`)
    if (problems.length) failed = true
  }
}
process.exit(failed ? 1 : 0)
