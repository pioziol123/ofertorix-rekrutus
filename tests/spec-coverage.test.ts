import { describe, expect, it } from 'vitest'
import {
  compareTrackerCriteria,
  findCoverageIssues,
} from '../scripts/spec-coverage.ts'

const sharedSection = (rows: string[]) => [
  '<a id="shared-requirements"></a>',
  '',
  '## Shared requirements',
  '',
  ...(rows.length
    ? [
        '| Requirement ID | Requirement | Source |',
        '| --- | --- | --- |',
        ...rows,
      ]
    : ['None.']),
  '',
]

const taskSection = (
  code: string,
  parts: {
    requirements?: string[]
    criteria?: string[]
    excluded?: string[]
    decisions?: string[]
    nonGoals?: string[]
  } = {},
) => {
  const table = (
    header: string,
    separator: string,
    rows: string[] | undefined,
  ) => (rows && rows.length ? [header, separator, ...rows] : ['None.'])
  return [
    `<a id="${code.toLowerCase()}"></a>`,
    '',
    `## ${code}. Task ${code} (\`oferty-pracy-x.1\`)`,
    '',
    '### Goal',
    '',
    'The owner sees ads of the service.',
    '',
    '### Non-goals',
    '',
    ...(parts.nonGoals ?? ['- Syncing on another schedule']),
    '',
    '### Requirements',
    '',
    ...table(
      '| Requirement ID | Requirement | Source |',
      '| --- | --- | --- |',
      parts.requirements ?? [`| ${code}-R01 | A rule. | owner, 2026-12-03 |`],
    ),
    '',
    '### Acceptance criteria',
    '',
    ...table(
      '| Criterion ID | Requirement ID | Condition | Check |',
      '| --- | --- | --- | --- |',
      parts.criteria ?? [
        `| ${code}-AC01 | ${code}-R01 | Given A, when B, then C. | Automated test |`,
      ],
    ),
    '',
    '### Excluded shared requirements',
    '',
    ...table(
      '| Shared requirement ID | Reason |',
      '| --- | --- |',
      parts.excluded,
    ),
    '',
    '### Decisions and open questions',
    '',
    ...(parts.decisions ?? ['None.']),
    '',
  ]
}

const doc = (...blocks: string[][]) =>
  [
    '# Sources — Requirements',
    '',
    'Links: [PRD](PRD.md).',
    '',
    ...blocks.flat(),
  ].join('\n')

const rules = (text: string) =>
  findCoverageIssues(text).issues.map((i) => i.rule)

describe('findCoverageIssues', () => {
  it('accepts a document that follows the guide', () => {
    const text = doc(
      sharedSection([
        '| SR-R01 | Every list marks absent ads unavailable. | owner, 2026-11-27 |',
        '| SR-R02 | A separate read that fails makes the sync incomplete. | owner, 2026-11-27 |',
      ]),
      taskSection('WD', {
        criteria: [
          '| WD-AC01 | WD-R01, SR-R01 | Given A, when B, then C. | Automated test on a real database |',
          '| WD-AC02 | SR-R02 | A failed read gives an incomplete sync. | Automated test |',
        ],
        decisions: [
          '- Confirmed (owner, 2026-11-27): three companies.',
          '- Observed (2026-11-27): Zendesk had 130 ads.',
          '- Default, does not block: unknown labels give an unknown work mode;',
          '  a later label changes one mapping.',
        ],
      }),
      taskSection('AS', {
        excluded: [
          "| SR-R02 | Ashby gives an ad's content in the list itself. |",
        ],
        criteria: [
          '| AS-AC01 | AS-R01, SR-R01 | Given A, when B, then C. | Automated test |',
        ],
      }),
    )
    const result = findCoverageIssues(text)
    expect(result.issues).toEqual([])
    expect(
      result.tasks.map((t) => [
        t.code,
        t.trackerId,
        t.criteria.map((c) => c.id),
      ]),
    ).toEqual([
      ['WD', 'oferty-pracy-x.1', ['WD-AC01', 'WD-AC02']],
      ['AS', 'oferty-pracy-x.1', ['AS-AC01']],
    ])
  })

  it('reports a requirement no criterion checks', () => {
    const text = doc(
      sharedSection([]),
      taskSection('WD', {
        requirements: [
          '| WD-R01 | A rule. | owner, 2026-12-03 |',
          '| WD-R02 | Another rule. | owner, 2026-12-03 |',
        ],
      }),
    )
    expect(findCoverageIssues(text).issues).toEqual([
      expect.objectContaining({
        rule: 'uncovered requirement',
        message: 'WD-R02 is cited by no criterion of WD',
      }),
    ])
  })

  it('reports a shared requirement a task neither checks nor excludes', () => {
    const text = doc(
      sharedSection(['| SR-R01 | A shared rule. | owner, 2026-12-03 |']),
      taskSection('WD'),
    )
    expect(findCoverageIssues(text).issues.map((i) => i.message)).toEqual([
      'WD neither checks nor excludes SR-R01',
    ])
  })

  it('reports an exclusion without a fact, an unknown one and one that is also checked', () => {
    const text = doc(
      sharedSection(['| SR-R01 | A shared rule. | owner, 2026-12-03 |']),
      taskSection('WD', {
        criteria: [
          '| WD-AC01 | WD-R01, SR-R01 | Given A, when B, then C. | Automated test |',
        ],
        excluded: [
          '| SR-R01 | Not applicable |',
          '| SR-R09 | The service has no pages. |',
        ],
      }),
    )
    expect(rules(text)).toEqual([
      'exclusion reason',
      'exclusion',
      'unknown requirement',
    ])
  })

  it('reports a criterion citing nothing known, a superseded requirement and a review check', () => {
    const text = doc(
      sharedSection([]),
      taskSection('WD', {
        requirements: [
          '| WD-R01 | A rule. | owner, 2026-12-03 |',
          '| WD-R02 | Superseded (owner, 2026-12-03): replaced by WD-R01. | owner, 2026-11-27 |',
        ],
        criteria: [
          '| WD-AC01 | WD-R01 | Given A, when B, then C. | Review |',
          '| WD-AC02 | WD-R02, CL-R01 | Given A. | Automated test |',
          '| WD-AC03 | WD-R01 | Superseded (owner, 2026-12-03): merged into WD-AC01. | Automated test |',
        ],
      }),
    )
    expect(rules(text)).toEqual([
      'check',
      'superseded requirement',
      'unknown requirement',
    ])
  })

  it('reports wrong IDs, a missing source and duplicates', () => {
    const text = doc(
      sharedSection(['| CL-R01 | A shared rule. | owner |']),
      taskSection('WD', {
        requirements: [
          '| WD-R01 | A rule. | owner, 2026-12-03 |',
          '| WD-R01 | Again. | owner, 2026-12-03 |',
        ],
        criteria: [
          '| AC-01 | WD-R01 | Given A. | Automated test |',
          '| WD-AC01 | WD-R01 | Given A. | Automated test |',
        ],
      }),
    )
    expect(rules(text)).toEqual(['ID', 'duplicate ID', 'ID'])
  })

  it('reports a missing, empty or misordered subsection and a missing anchor', () => {
    const lines = taskSection('WD')
    const broken = lines
      .filter((l) => l !== '<a id="wd"></a>')
      .map((l) => (l === 'The owner sees ads of the service.' ? '' : l))
    const swapped = broken
      .join('\n')
      .replace('### Goal', '### Non-goals TMP')
      .replace('### Non-goals\n', '### Goal\n')
      .replace('### Non-goals TMP', '### Non-goals')
    expect(rules(doc(sharedSection([]), swapped.split('\n')))).toEqual([
      'anchor',
      'subsections',
      'empty section',
    ])
  })

  it('reports decision items without a state and items that block the hand-off', () => {
    const text = doc(
      sharedSection([]),
      taskSection('WD', {
        decisions: [
          '- Open, does not block: Postman labels.',
          '- Proposed: one read per ad.',
          '- Open, blocks: which filter.',
          'Loose text.',
        ],
      }),
    )
    expect(rules(text)).toEqual([
      'decision state',
      'not ready',
      'not ready',
      'decisions',
    ])
  })

  it('reports sections the guide does not have and a wrong title', () => {
    const text = [
      '# Sources',
      '',
      '<a id="words"></a>',
      '',
      '## Words',
      '',
      'Company list: a source.',
      ...sharedSection([]),
    ].join('\n')
    expect(rules(text)).toEqual(['title', 'section', 'section order'])
  })

  it('reports a reused or reserved code and ignores fenced blocks', () => {
    const text = doc(
      sharedSection([]),
      ['```markdown', '## Not a section', '```', ''],
      taskSection('WD'),
      taskSection('WD').map((l) =>
        l.replace('WD-R01', 'WD-R02').replace('WD-AC01', 'WD-AC02'),
      ),
      taskSection('SR'),
    )
    expect(rules(text)).toEqual(['code', 'code'])
  })
})

describe('compareTrackerCriteria', () => {
  const expected = [
    { id: 'WD-AC01', condition: 'Given A, when B, then C.' },
    { id: 'WD-AC02', condition: 'A failed read gives an incomplete sync.' },
  ]

  it('accepts the criteria copied word for word', () => {
    expect(
      compareTrackerCriteria(
        expected,
        'WD-AC01: Given A, when B, then C.\nWD-AC02: A failed read gives an incomplete sync.\n',
      ),
    ).toEqual([])
  })

  it('reports paraphrased, missing and extra criteria', () => {
    expect(
      compareTrackerCriteria(
        expected,
        'WD-AC01: Given A, then C.\nCL-AC06: Absent ads become unavailable.\nzrobić testy',
      ),
    ).toEqual([
      'line "zrobić testy" is not "<Criterion ID>: <Condition>"',
      'WD-AC01 differs from the document',
      'WD-AC02 is missing',
      'CL-AC06 is not a criterion of the section, or is superseded',
    ])
  })
})
