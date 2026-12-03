# Stage 7 structural review: amk-zrodla-firmowe PRD and requirements

Scope: `docs/specs/amk-zrodla-firmowe/PRD.md` (47 lines) and `requirements.md` (1245 lines). Compared with `docs/specs/sq2-zlecenia-ai/` and the document levels in `docs/agents/implementation-workflow.md` (lines 10-32). The altitude script `scripts/check-spec-altitude.ts` exits 0 with no warnings on both files.

Mechanical checks that passed: all 32 task sections (L1 ... C3) have the same four H3 headings in the same order (Scope, Requirements, Acceptance criteria, Decisions and open questions); no heading level is skipped; every table row has the column count of its header; no anchor is duplicated; every `#cl` link and every relative link resolves; every AC row names requirement IDs and every named ID exists in its section; each section's `amk.N` id matches the bd children (33 issues, the epic plus 32 tasks).

## Findings

### 🟡 Major 1. The PRD does not list the tasks, and the requirements numbering has unexplained gaps
- File and lines: `PRD.md:34-36` (Stages); `requirements.md` section headings (L1 `amk.1` ... C3 `amk.38`).
- The Stages section names only `oferty-pracy-amk.1` and says "The order of the remaining tasks is open". The comparison spec (`sq2-zlecenia-ai/PRD.md`) has a stage table that links each task to its requirements section. A reader of this PRD cannot see that the epic is 32 tasks, which sections hold them or which are ordinary connector tasks. The task ids jump (`amk.16`, `21`, `22`, `24`, `25` and `26` have no section and no bd child) and neither document says whether that is deliberate (moved, merged, dropped, or moved to `oferty-pracy-pob`). A fresh reader will look for missing tasks.
- The PRD header (line 3) also gives no "Details: requirements, solution design" links, as the sq2 PRD does.
- Rationale: the PRD is the entry point of the epic and the process contract says the epic is linked to the requirements through the PRD.

### 🟡 Major 2. Open-question vocabulary is inconsistent, and several open items block criteria
- Lines: `requirements.md:106` and the "Decisions and open questions" sections at 360, 644, 746, 1133, 1171. Examples: 746 (LC-AC02), 1133 (CF-R03), 1171 (CT salary).
- The same kind of gap is written five ways: "Open, blocks nothing", "Open, does not block", "Open, blocks X", "Assumption of the task, does not block (owner, 2026-12-03)" (ZH, lines 641-643) and "No open question blocks the task" (L1). Three items say they block a requirement or a criterion (LC-AC02 work mode, CF-R03 description, CT-R03 salary). A task whose criteria are blocked is not implementable as it stands, and the document does not say whether the task stays ready.
- The ZH items use a different form from the other sections: the owner confirms the gap is an assumption of the task. The blocking items could use the same form, or be closed.
- Rationale: a reader cannot tell mechanically which open items stop the task. Use one fixed set of labels (for example "Open, blocks", "Open, does not block", "Assumption of the task"), and for each blocking item say what unblocks it and who settles it.

### 🟡 Major 3. Two names for the set of known sources, and one is undefined
- Lines: `requirements.md:9-18` (Words table); criteria such as `CL-AC01` (line 60), `L1-AC01`, `AS-AC01`, `RM-AC01`, `CT-AC01`.
- The Words table defines "List of company sources". Acceptance criteria and the Decisions sections check "the source catalogue". RM-R01 says remocate "is not an entry of the list of company sources" yet RM-AC01 checks it in "the source catalogue". The glossary has no "source catalogue" entry (grep finds no hit in `GLOSSARY.md`). The reader must guess that the catalogue is the application's full set of sources and the list is its company-list subset.
- Rationale: the relation between the two terms is what makes CL-AC01 and RM-AC01 checkable. Define it in the Words table, or use one term.

### 🟢 Nit 4. Nine requirements are not named in any acceptance-criterion row
- Lines: BH-R04 (197), WD-R05 (339), RP-R04 (379), JZ-R04 (418), ND-R03 (663), RM-R07 (769), CN-R05 (1040), CI-R05 (1077), CF-R05 (1115).
- Each is covered only through the "Company list criteria for ..." line under the table (for example "CL-AC10 with the redirect of BH-R04", or "CL-AC08 with one failed read"). Those lines name the covering shared criterion for most of them (for example BH-R04, ND-R03, RM-R07), but WD-R05, RP-R04, CN-R05, CI-R05 and CF-R05 rest on the generic CL-AC08 mention and no line cites the requirement id.
- Rationale: the requirement-to-criterion mapping is in prose, not in the table's Requirements column. The convention of the file ("Each criterion names the requirements it checks") is broken for these. Either add the IDs to the footer lines or add a row.

### 🟢 Nit 5. Altitude: technical or process content in requirements
- `requirements.md:787` (RM Decisions): "A run attempt keeps its one-hour limit; an attempt that runs out is taken over by the next one" is queue mechanics and belongs to the solution design.
- `requirements.md:643` (ZH Decisions): "the design proposes a list page whose embedded list is empty" makes the requirements cite the design.
- `requirements.md:759` RM-R01 and CS-R02 and CT-R02 give hosts (`www.remocate.app`, `www.skyro.io`, `betterstack.com`); acceptable as identification of a source, but unlike the Lever/Ashby lines they are not marked with `altitude-ok`. The script does not warn, so this is cosmetic.
- `requirements.md:1141-1150` CT-R01 (and its siblings CS-R01 etc.) is a process step of the implementer (read the terms, record the date), not a product requirement. It is checked by a "Review of the task record" criterion, which is allowed, but it is a different level from the rest of the section.
- Rationale: `implementation-workflow.md:21` keeps requirements free of technical detail.

### 🟢 Nit 6. Boilerplate repeated in 32 sections
- Lines: every `Depends on: oferty-pracy-amk.1 (L1).` and every "Shared criteria: SH-AC01, SH-AC02, SH-AC03." line.
- The dependency could be stated once (the PRD already says "every other connector task depends on it", PRD line 36) and the shared-criteria sentence is already the first rule of the "Shared criteria" section. Repeating them costs a future edit of 32 places. Keep the per-section lines only if the runner reads sections in isolation; if so, say it in the intro.

### 🟢 Nit 7. Section prefix scheme for own careers pages is irregular
- Lines: CS, CB, CJ, CO, C9, CC, CN, CI, CF, CT, CA, C3 (lines 796-1213).
- Twelve sections use "C" plus a letter or a digit (C9 for B9, C3 for 37signals) while the earlier sections use the service's initials. `CC` (Scalable Solutions) also reads as a shared "CL-C.." family at first glance, and the anchors `cs`, `ct`, `cc` etc. are not self-explanatory. IDs are stable once published, so this is only worth fixing if it is done before the first task cites them.

### 🟢 Nit 8. PRD has no alternatives or rejected options, and no constraint section
- `PRD.md` (sections Context, Problem, Goal, What changes, Out of scope, Stages, Risks, Success).
- Per the feature-spec standard the alternatives rule asks for rejected designs; here the PRD only has out of scope. The key alternative choices (one connector per service vs one generic reader; filtering by the service vs by the application; one source per company vs one source per service) are recorded only in ADR 0003 and the research. A one-line pointer in the PRD to where the rejections are recorded would satisfy the standard without a new section. Not needed if the owner treats the solution design as the home of alternatives (workflow line 22).

## Counts
- 🔴 Blocker: 0
- 🟡 Major: 3 (1 PRD stages and gaps; 2 inconsistent and blocking open questions; 3 undefined "source catalogue")
- 🟢 Nit: 5 (4 to 8)
