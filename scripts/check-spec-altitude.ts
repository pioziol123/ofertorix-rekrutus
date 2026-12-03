// Usage: node scripts/check-spec-altitude.ts [--summary] <document.md>...
// Reports implementation detail in specification documents. Exits 1 when any
// document has an error; warnings name identifiers to review by hand. With
// --summary it lists the errors and only the number of warnings per document.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAltitudeIssues } from './spec-altitude.ts'

const args = process.argv.slice(2)
const summary = args.includes('--summary')
const files = args.filter((arg) => arg !== '--summary')
if (!files.length || files.some((file) => file.startsWith('--'))) {
  console.error(
    'Usage: node scripts/check-spec-altitude.ts [--summary] <document.md>...',
  )
  process.exit(2)
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// Tracked top-level directories that hold code; docs links stay allowed.
const directories = execFileSync(
  'git',
  ['ls-tree', '-d', '--name-only', 'HEAD'],
  { cwd: root, encoding: 'utf8' },
)
  .split('\n')
  .filter((name) => name && !name.startsWith('.') && name !== 'docs')

let errors = 0
for (const file of files) {
  let warnings = 0
  for (const issue of findAltitudeIssues(
    readFileSync(file, 'utf8'),
    directories,
  )) {
    if (issue.severity === 'error') errors++
    else warnings++
    if (!summary || issue.severity === 'error')
      console.log(
        `${file}:${issue.line}: ${issue.severity}: ${issue.rule}: ${issue.match}`,
      )
  }
  if (summary && warnings)
    console.log(
      `${file}: ${warnings} warning(s) to review; run without --summary to list them`,
    )
}
process.exit(errors ? 1 : 0)
