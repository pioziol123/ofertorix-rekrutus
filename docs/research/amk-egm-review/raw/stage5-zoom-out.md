# Stage 5 zoom-out: epic oferty-pracy-amk (Skeptical Architect, Goldfish)

Scope: PRD.md, requirements.md, solution-design.md (all in docs/specs/amk-zrodla-firmowe/), tickets-export.md (docs/research/amk-egm-review/). Baseline read: research zrodla-firmowe-ats-2026-11-22.md, implementation-workflow.md, modules/sources code (connector contract, http helper, source-names, queue config), bd show of amk.16 and pob (read only).

Context check (standard section 0): passes. The PRD states what (company lists and portals as sources) and why (ads never reach the job portals the owner reads).

Totals: 2 Blockers, 6 Majors, 8 Nits.

## 🔴 Blockers

### B1. Tickets amk.8 (Workday) and amk.23 (remocate) carry generic CL-AC lines that contradict their own requirements
- Where: tickets-export.md lines 2129 and 2139 (amk.8), 1235, 1241 and 1245 (amk.23); requirements.md CL-R04, CL-R07, CL-R09, WD-R03, RM-R02, RM-R06; requirements.md lines 352 and 781.
- Discrepancy: Every ticket got the same abbreviated shared list. For Workday, CL-AC04 says a sync "reads and stores the whole list" and CL-AC09 says an empty list gives a complete sync that marks all ads unavailable. The requirement says Zendesk's request carries the job-family filter, whatever scope is requested, and an empty answer from a filtered list is incomplete and keeps availability (CL-R09, WD-AC03). For remocate, the ticket has CL-AC04 (whole list), CL-AC09 (empty gives complete) and CL-AC07 (company from the entry). The requirement says remocate has a fixed three-category filter, an empty category makes the sync incomplete (RM-R06, RM-AC05), and the company comes from the ad (RM-R02). The ticket's own RM-AC05 contradicts its CL-AC09.
- Rationale: The runner implements and proves each line of the task's acceptance_criteria with recorded evidence (repository opt-in in AGENTS.md). Two lines that cannot both be true make the task unclosable, or push the agent to satisfy the wrong one. Both tickets are already ready-for-agent. Rewrite the Workday and remocate lines to the requirement wording, or replace the copies with the requirement IDs. Check the other tickets for the same problem. Framer, Better Stack and Nodi were tailored correctly; Comeet has dropped the "form the open question settles" qualifier.

### B2. Shared building blocks of the epic have no owning task, and the critical-path task L1 carries them implicitly
- Where: solution-design.md lines 7-102 ("Company list connectors", "Entries that are not job ads", "Completeness and failures", "Translation shared by every service"); requirements.md lines 108-113 (L1 scope); ticket amk.1.
- Discrepancy: The SD says only that "Task L1 introduces" parts 1 and 2 (the list of company sources and the description of catalogue sources). The L1 requirement scope names the list and Lever. Yet CL-AC13 (the 13-regex title rule), the completeness accounting (received, rejected, duplicated, failed, skipped counters), duplicate and empty-id validation, the batch hand-over for per-ad reads, entity decoding and the salary-period mapping are all used by 30 later tasks. None of them is assigned to a task, and the SD gives no shared base for the roughly 14 connectors that read an ad per request (BH, BZ, WD, RP, JZ, ZH, LC and 8 careers pages).
- Rationale: The runner executes one task at a time, and every connector task depends only on L1. Whoever implements L1 either builds all of this by guess, or each later task builds its own copy of the title rule and the failed-read accounting. That gives 30 variants of the rule the epic calls "one rule shared by every connector". Name the shared blocks in the SD (title rule, completeness accounting, per-ad read loop) and assign them to L1, or to a separate task before L1. Then re-check L1 against the implementation-workflow split guideline (see M1).

## 🟡 Majors

### M1. L1 overloaded, on the critical path of 31 tasks
- Where: requirements.md lines 108-130; ticket amk.1.
- Discrepancy: L1 combines three things. First, the Lever connector and its nine entries. Second, a new registry plus the "one place that describes every catalogue source" refactor, which rewires the source-name lookup and the ad projection for the existing SOLID.Jobs, Himalayas, JobSpy and Polish sources (modules/sources/domain/source-names.ts, ad-projection.ts). Third, the implicit B2 items. It has 18 acceptance lines (2 own, 13 CL, 3 SH) against the workflow guideline of about 15 per task.
- Rationale: A change to existing sources' behaviour (regression risk) sits in the same task as the first new connector. Split the refactor of the existing catalogue from the Lever connector, or state in the SD why they must be one increment.

### M2. remocate change rule (S4) is premature optimisation, and its real scope is under-declared
- Where: solution-design.md lines 924-950 ("Change rule", "seen without content"); requirements.md RM-R05 and the "Consequence accepted" note.
- Discrepancy: The standard rejects optimisation before a proven bottleneck. The first sync reads about 1 500 pages and fits the one-hour limit with takeover. The research found no request limit. Daily reads of 1 500 pages were not shown to be a problem. S4 adds a sitemap request, a known-ads input to the connector, a new "seen without content" operation in the batch store, "not in sitemap" and "new without lastmod" cases, and three open questions (identifier by slug, whether lastmod moves without content change, what a page past the end returns). The SD says "one addition to the batch store", but the connector contract (`fetch(parameters, onBatch, signal)` in infrastructure/adapters/connector.ts) has no input for known ads. The sync run must therefore pass the current content's `lastmod` to the connector, which is a change to the contract of all connectors. The SD heading marks the rule "Proposed" while RM-R05 and RM-AC04 treat it as settled.
- Rationale: The owner chose S4 on 2026-11-27. Recommend still stating the cost of the contract change, or deferring S4 until the plain full read is measured. Whichever is chosen, the SD must say that the connector contract and the run change.

### M3. 14 tasks make an unattended agent judge terms of use first, and a "no" retires the task
- Where: ZH-R05, LC-R04, CS-R01, CB-R01, CJ-R01, CO-R01, C9-R01, CC-R01, CN-R01, CI-R01, CF-R01, CT-R01, CA-R01, C3-R01 in requirements.md; matching "Reviewer reads the task record" criteria in the SD.
- Discrepancy: The check (robots rules plus terms) is a legal judgement, and the research already recorded robots results for most pages. The task is conditional: if the terms forbid reading, it moves to epic pob and nothing is built. The criteria are checked by "review of the task record", which the runner's automated gates do not run. How a task "moves" to another epic is not defined for an unattended runner.
- Rationale: The conditional part is one research pass that the owner or the preparation phase can finish once, and record in docs/research. Ready tasks would then be unconditional, and a task that fails the check would not be handed to the runner at all. Doing it at preparation also removes 14 review-of-record criteria from the gates.

### M4. PRD omits the interaction with epic 7un, and the epic ships about 200 sources
- Where: PRD.md "Out of scope", "Stages", "Risks"; solution-design.md D5 and "Rollout"; ticket amk.26 (closed, moved to 7un).
- Discrepancy: Counted from the requirements: 9 + 87 + 42 + 7 + 9 + 7 + 4 + 3 + 4 + 2 + 2 + 1 + 3 + 1 + 2 + 1 + 1 + 1 + 1 = 187 list sources, plus remocate and 12 own pages, so about 200 sources. All of them appear on the page "Synchronizacje", in "Synchronizuj wszystkie", in the history filter and in the source warning (CL-R03). Every one is requested in the same schedule pass (CL-R05, D5). No task of this epic depends on 7un, and 7un depends on amk.1 only. The PRD says only "until then the page stays as it is". There is no rule about what happens if connectors ship before 7un: the first pass floods the pool with about 200 runs, remocate runs about 1 500 requests unpaced, and the source warning lists every list "never checked in full" until its first sync.
- Rationale: The PRD risks should name this ordering risk, and either set a dependency or a rollout rule (enable entries in waves through the enabled flag, which the design already has). Today "all enabled" is hard-coded in every L1-R01 and AS-R01 style requirement.

### M5. 37signals: a reader for a feed that has never held an entry
- Where: solution-design.md CJ section "C3. 37signals"; requirements.md C3 (lines 1214-1245); ticket amk.38.
- Discrepancy: The feed was empty on the check date, so the field mapping "is taken from the Atom standard", and the SD and requirements add a special exemption to SH-AC03 (hand-written test data). The task will produce a reader, tests on invented data and a terms check for a source with zero ads.
- Rationale: Standard YAGNI. Building the reader once there is a real entry costs the same, and then the mapping can be checked against it. Park the task (keep it in epic pob or as a blocked task), or reduce it to a catalogue entry that reads the empty feed. The owner decided on 2026-11-27, so this is for the orchestrator to raise.

### M6. Only two lists in the epic have a filter, which weakens the PRD's goal
- Where: PRD.md Goal bullet 2; requirements.md CL-R04, WD-R03, RM-R03; research (Greenhouse 4 304 posts, Cloudflare 533, Nebius 367, Binance 226, ClickHouse 205).
- Discrepancy: The PRD says engineering and developer roles only are fetched "where a source can filter its ads itself and the list is large". Effectively that holds for Zendesk and remocate. Large Greenhouse and Ashby lists are fetched whole (owner decision, no server-side filter), and the application never filters afterwards. The PRD goal sentence reads as a general rule. The consequence (thousands of non-engineering ads stored, assessed and shown) is not named as a risk, and the research notes 791 of the 4 304 Greenhouse posts are per-country duplicates.
- Rationale: A reader of the PRD alone expects engineering-only data. Reword the goal to say which two sources are filtered, and add the volume risk (stored ads, job-offer grouping and assessment cost) or the decision to accept it.

## 🟢 Nits

### N1. CL-AC13 has no verification row in the SD
solution-design.md lines 104-115: the verification table lists CL-AC01 to CL-AC12 but not CL-AC13 (the title rule). Add a unit test over the rule with the five skip titles and five real titles of the criterion.

### N2. SD C3 verification table is broken by prose
solution-design.md lines 1427-1432: the paragraph "Test responses for this task (owner, 2026-11-27) ..." sits between the C3-AC02 and C3-AC03 rows, so the table is cut and C3-AC03 and C3-AC04 render outside it. Move the paragraph below the table.

### N3. remocate work-mode mapping differs from every other service
solution-design.md remocate contract table: `TELECOMMUTE` gives `isRemote` true and `isHybrid` null, while every other service writes true, false for remote. RM-R02 only says "unknown otherwise". Align, or say why null.

### N4. The bd epic text is stale against the PRD
tickets-export.md lines 14-25: the epic description still names Built In, startup.jobs and Scribble as sources of the epic, says the tasks "are not yet prepared" and carries the label needs-info. The PRD puts Scribble out of scope as a way of finding sources and the other portals in epic pob (amk.21, amk.22, amk.16, pob.4 under pob). Update the description and label before hand-off.

### N5. PRD counts and out-of-scope list are out of date
PRD.md lines 7 and 28-35: "seventeen others" (20 platforms in the research, 19 in the spec; Jobvite sits in pob) and "nine companies" with their own pages (the spec has 12 readers: Doumo and Tangem moved to pob, Automattic, 37signals, Better Stack and Framer were added). The out-of-scope list should name Jobvite, Built In, startup.jobs and Doumo, which now live in epic pob, so a fresh reader does not take them for omissions.

### N6. Workable pacing and the helper's retries
solution-design.md WK section ("Pacing"): the gate holds one start every 4 s, but a 429 is retried inside the shared helper after at least 1 s, which can start a Workable request inside the 4 s window. State that retries go through the gate, or that WK-R04 applies to first attempts only. The gate is per worker process; say what the design assumes about the number of worker processes.

### N7. Nodi: a wrong or transient empty answer wipes availability
requirements.md ND-R03 and the open item 58: an unknown company, or a glitch that answers `[]`, gives a complete sync that marks every ad unavailable. The owner accepted it and the question is recorded. Keep the item visible in the PRD risks, since it is the only source where the missing-list protection is absent.

### N8. Altitude of the SD
The SD lists thirteen regular expressions, CSS selectors and per-field mappings per service. They are data contracts of external services and the workflow allows them, but the title rule and the repeated "Agreed/Observed/Proposed" per-field detail make the document very long (1 432 lines). The reuse point (one mapping style for all services) could be stated once and the per-service tables kept as appendices. No change is needed for correctness.

## Reuse check (standard section 4)
The claims in "Existing code the connectors build on" match the code: the registry with duplicate-name check and `names()` (connector-registry.ts), the connector contract with `scheduled`, `infersUnavailabilityFromAbsence` and `enabled()` (connector.ts), the shared HTTP helper with `retries` default 2, Retry-After capped at 60 s and a `maxBytes` option (http-request.ts; its default timeout is 5 s, so the 30 s in CL-R11 is a configuration the connectors must set), and the `source-sync-run` queue with 3 attempts and a 3 600 s limit (queues.json). The source-name lookup checks catalogues one by one (source-names.ts), as D1 says. Reuse is sound; the only reuse gap is B2 (no shared connector base for the per-ad read pattern).
