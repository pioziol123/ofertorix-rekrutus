# Stage 9: implementation readiness (Goldfish, Mode REVIEW)

Scope: `docs/specs/amk-zrodla-firmowe/solution-design.md` (SD, whole file) and `docs/research/amk-egm-review/tickets-export.md` (TE, DetailedRange). Context read: PRD, requirements (RQ), `docs/agents/implementation-workflow.md` (checklist), architecture rules, code of the Sources module. Checks run read-only: `check-spec-sync.ts oferty-pracy-amk.1` (all three documents identical to `origin/main`), `check-spec-altitude.ts` (exit 0, only identifier warnings in the SD, which the checklist allows), anchors `#l1`..`#c3` resolve in RQ and SD, counts of 87 Ashby and 42 Greenhouse entries match RQ.

Standard applied: a fresh engineer or agent reaches the correct change on the first attempt, with zero design choices. The process contract forbids paths and function names in the SD, so the standard's exact file list is not asked for; "where" is judged at module and mechanism level.

Totals: 1 Blocker, 10 Major, 8 Nit.

---

## 🔴 Blockers

### B1. Framer task carries an open question the documents themselves call blocking
- Where: TE lines 400-474 (task `oferty-pracy-amk.35`, label `ready-for-agent`); SD lines 1299 and 1309 ("The description is the page's main text, whose bounds are Open"); RQ section CF, decisions: "Open, blocks CF-R03 (description): ... settled from the recorded pages before the translation is written".
- Discrepancy: CF-AC02 requires the stored description, but neither document says which part of the ad page is the description (which element, which parts excluded). The RQ marks it as blocking. The readiness checklist item "No open question blocks the task" is therefore not met, yet the ticket is `ready-for-agent`.
- Rationale: the runner agent must choose the extraction boundary itself. Under the process contract a decision that the owner's own text calls blocking is not an assumption it may take (the assumption conditions need sources and a test of the case, and no source exists: there is no recorded Framer page in the repository, see M1). Either the owner decides the boundary (for example "everything inside the page's main content element after the title") or the task should not be handed off.

---

## 🟡 Majors

### M1. The "recorded responses" that nearly every criterion depends on do not exist anywhere the runner can reach, and nothing says who records them or whether the sandbox has network
- Where: SD lines 114 ("Recorded responses are trimmed copies of real answers of the service, gathered on 2026-11-27"), 984, 1430; RQ SH-AC03 ("tests of a connector use responses recorded from the service"); TE: SH-AC03 on every ticket. Repository: `tests/fixtures/` holds `ai`, `jobspy`, `polish`, `profile`, `sources`, `worker` only; `docs/research/odczyty-serwisow-2026-11-27.md` holds summaries (field lists, counts), not response bodies. No document mentions sandbox network access (`implementation-workflow.md` says only that the sandbox sees its worktree and the git data).
- Discrepancy: the SD speaks of existing 2026-11-27 copies; none are in `main`. An agent without network cannot produce any AC02/AC03/AC04-type test. An agent with network records live data on a different day, so counts and shapes quoted in the SD (for example "Wildix 14 requests", "BrandBastion one job in six rows", "Red Sky two tagged offers") will not hold, and it must choose what to trim and how to name and store the fixtures. Cases the SD says were never observed (empty list for ten services, Comeet keyed response, BambooHR hybrid, RP second page) cannot be recorded at all; the SD handles those as "Proposed", so the fixture there is necessarily hand-made, and the rule for hand-made versus recorded exists only for 37signals (SD 1430).
- Rationale: affects all 33 open tasks. The plan has to say one of: fixtures are committed to `main` before hand-off (path and per-service list), or the agent records them from the live service (and the sandbox has network), with a rule for unobservable cases (hand-made, to the documented shape). Rated Major; it becomes a Blocker for every task if the sandbox has no outbound network.

### M2. The remote-work assessment will not see the ad text under the SD's sourceRecord rule
- Where: SD line 45 ("`sourceRecord` keeps the service's record of the ad, which the remote-work assessment reads (title and description)"), line 25 (part 2 reroutes the projection); code `modules/sources/domain/ad-projection.ts` lines 137-153 and `remote-eligibility.ts` lines 6-12; RQ CL-AC07 (a recorded ad limited to the United States must be assessed as excluded); TE: CL-AC07 on all tasks.
- Discrepancy: when `sourceRecord` is an object the projection passes it unchanged to the assessment, which reads only the keys `title`, `description` and `is_remote`. The services' own records use other names: Lever `text` and `descriptionPlain`, Ashby `descriptionHtml`, Greenhouse `content` (entity-escaped), Comeet `name` and `custom_fields`, Workday `title` and `jobDescription`, and so on. With the raw record the assessment gets no text and returns `unknown` for almost every service, so CL-AC07 fails. When `sourceRecord` is absent, the projection falls back to the ad's own `title`/`description` plus `is_remote: isRemote`, which makes every `isRemote:false` ad (hybrid and office) get the negative evidence "marked as not remote"; that is a different outcome from the one a source record gives.
- Rationale: the SD asserts a premise that the code contradicts and leaves the implementer to choose between (a) storing a normalized record with `title`/`description` keys, (b) not storing `sourceRecord` for company lists, (c) changing the projection. L1 must settle this for every later task; it should be a recorded decision with the discarded options.

### M3. "sourceRecord keeps the service's record" feeds the content hash, so volatile service fields create a revision on every change
- Where: SD line 45 and the per-service "kept here only" notes (for example lines 1203, 1312, 1350, 1385), 964 (RM `lastmod` and `url` inside `sourceRecord`), 1385 (Automattic `metadata`); code `save-batch.ts` lines 47-52 and `domain/canonical-hash.ts` (the hash covers the whole content, `sourceRecord` included).
- Discrepancy: a new revision is created whenever any hashed field differs. Raw records carry volatile fields (Greenhouse `updated_at`, Comeet `time_updated`, Workday list `postedOn` relative text, Lever/Ashby counters and ordering, HiBob payTransparency fields, `departments`). The SD never says which parts of the record are kept or excluded, nor accepts the resulting revision churn. It also doubles the stored size of every ad (description appears twice; Cloudflare's board is 9.5 MB).
- Rationale: change history and RM-AC04 ("no new version") depend on stable hashing. The plan must define the `sourceRecord` content per service (or one rule: whitelist of kept fields) rather than "the service's record".

### M4. The source identifier prefix is not defined for most services, and identifiers are immutable
- Where: RQ CL-R02 (`<service>-<company identifier>`, "never changes once ads are stored"); RQ lines 124, 166, 645 give the prefix only for Ashby, Greenhouse (by example), Lever (by example) and Zoho Recruit (`zohorecruit-`); SD Parts, point 1 ("service display name held once per service") gives only the display name; TE: CL-AC01 on every ticket.
- Discrepancy: nothing fixes the prefix for BambooHR, Breezy HR, Rippling ATS, Workday, Teamtailor, JazzHR, Personio, Comeet, Pinpoint, Gem, Nodi, HiBob, Lucca, Recruitee, Workable. Multi-word services (Breezy HR, Rippling ATS, Zoho Recruit) show that the rule "service written as one word" is stated for one service only. Acceptance tests (CL-AC01, AC-xx01) can pass with any prefix.
- Rationale: an irreversible identifier left to the implementer, in 15 tasks; the owner confirmed `ashby-`/`zohorecruit-` explicitly because it matters. Add a table service → identifier prefix to the SD section CL (owned by L1, used by every task).

### M5. Entries for the own-careers-page tasks are not defined in terms of the list of company sources
- Where: SD lines 24-26 (an entry names service, company identifier, region or host; one connector per service); SD sections CS, CB, CJ, CO, C9, CC, CN, CI, CF, CT, CA, C3 ("Adds the X careers page reader and its entry in the list of company sources"); RQ section CS-R02 etc. (identifier `careers-<name>`, service display name "strona kariery"); TE tickets .27-.38.
- Discrepancy: these twelve sources have no external service and no company identifier on a service; each has its own reader. The SD does not say what the entry's service key and company identifier are for them, how a "service" with twelve different readers is dispatched to its reader (by entry? a field naming the reader?), or whether the shared Parts 1-3 apply. RQ says CL-AC02 does not apply, which is consistent, but the connector factory contract L1 builds has to accommodate this from the start (L1 runs first and later tasks have to extend it).
- Rationale: a structural decision left to L1's implementer, with twelve dependants. Specify the entry shape for single-page sources and the reader dispatch in the SD section CL.

### M6. remocate: the connector port and batch store changes are described only as behaviour, and its decisions carry no discarded options
- Where: SD lines 942-947 ("Change rule (Proposed, implementing S4)", "the run hands the connector the source's known ads", "seen without content ... an addition to the batch store"); TE lines 1188-1279 (task .23, label `ready-for-agent`); code `connector.ts` (`fetch(parameters, onBatch, signal)`), `execute-sync-run.ts` lines 150-170, `save-batch.ts`.
- Discrepancy: (a) The port today passes no store information to the connector; "hands the connector the known ads" is a change to a contract shared by every adapter (SOLID.Jobs, Himalayas, JobSpy, Polish) and the architecture rules require one shared contract; the SD does not say whether the port signature changes, a dependency is injected into this connector, or the connector reads the store (and through which public operation, since the rules require access via the owner's public operations). (b) "Seen without content" is a new input kind of the batch store; its contract (what an unknown id does: SD says "cannot be handed over", but the result and the run counters `uniqueAds`/`revisions` are not stated) is open. (c) The section is headed "Proposed" and "S4" appears nowhere in the documents (RQ lines 767, 785 cite it without a definition), while the checklist wants each decision with the owner's discarded options or "none recorded". (d) RQ 787 accepts about 1 500 page reads on the first sync; no request pacing is set ("no pause", RQ 792) although the SD's Workable gate exists for the same reason.
- Rationale: this is the task where the implementer has to design a cross-adapter contract change. State the contract or mark the choice with options.

### M7. The "terms of use first" gate in 14 tasks cannot be carried out or verified by the runner as written
- Where: RQ `ZH-R05`, `LC-R04`, `CS-R01`, `CB-R01`, `CJ-R01`, `CO-R01`, `C9-R01`, `CC-R01`, `CN-R01`, `CI-R01`, `CF-R01`, `CT-R01`, `CA-R01`, `C3-R01`; TE tickets .17, .20, .27-.38 (AC `xx-AC03`/`ZH-AC04`: "The task's record holds, before the reader is built, the terms read, the date and what they say about automated access"; SD verification "Reviewer reads the task record").
- Discrepancy: (a) The agent in the sandbox has no task database and no `bd` (workflow: "bd, delivery and `main` belong to the runner"), so "the task's record" has no location it can write to; the reviewer sees the diff, the documents and the result file. (b) "If they forbid automated access, the task moves to the epic `oferty-pracy-pob`": the agent cannot move a task; no outcome in the classification fits (it is not one of the listed stops) and no criterion tells how the review judges it. (c) "Forbid automated access" is a legal reading with no decision rule (which documents count, what to do with silence or contradictory robots/terms). (d) It needs outbound network and a way to read the terms page.
- Rationale: specify the artifact (for example a committed file path convention or a field of the result file), the exit when terms forbid (finish `blocked` with a state note naming the move), and the rule for "forbid"; or move this check to preparation, where the owner can do it.

### M8. L1 bundles the shared framework and the first connector with several unfixed choices, and the later tasks have no shared test contract
- Where: SD lines 9-114 (Parts 1-3, Flow, Translation, title rule, Filters, Completeness, Decisions, Verification); TE lines 2761-2874 (task .1: L1-AC01..02 + CL-AC01..13 + SH-AC01..03 = 18 criteria); workflow "Split a task when ... needs more than about 15 acceptance criteria, or changes the public contract of more than one module" (the other connector tasks count 18-21 lines each).
- Discrepancy: L1 must create the list of company sources, the description of catalogue sources and the rewiring of the source-name lookup and projection, the shared title rule, validation/completeness accounting, HTTP configuration (30 s, 2 retries, 20 MB), the Lever connector and the generic checks CL-AC01..13. The SD does not say that the shared pieces are one reusable module (shared translation helpers, the title rule, the completeness accounting, the HTTP defaults) that later tasks call, nor that L1 delivers the test harness the later tasks reuse. Verification lines 108-112 say "unit tests over the registry ... and one over a list extended in the test by one entry" but not that the registry or catalogue builder must accept the list as a parameter (CL-AC02 can only be tested that way; `requestPanelSyncs` already takes an injectable `ConnectorProvider`, so the pattern exists but is not named). Without a stated common scaffold, 33 tasks re-derive the CL-AC test pattern independently.
- Rationale: either split L1 (list of company sources and catalogue description; shared connector helpers; Lever) or record in the SD the shared-helper boundary and the test contract. The epic's `shared` metadata already repeats the CL criteria in every task, which removes the AC-count pressure but not the framework decisions.

### M9. Most per-service decisions record no discarded options
- Where: SD sections AS-C3 (for example Workable lines 324-325 "The paged v3 read and the per-job v2 read are not used", Teamtailor 283-285 paging choice, Workday 413-418 paging choice, BambooHR/Breezy "one request after another", Rippling 460, Comeet 632 (this one does record "Discarded: holding the token in the entry"), Pinpoint 676, JazzHR redirect handling); only D1-D5 (SD 82-90) and Comeet's token carry "Discarded" lines.
- Discrepancy: the checklist requires each decision to list the options the owner discarded with the reason or "none recorded". Sections show choices ("Agreed") with the alternatives and reasons only partly in the research file.
- Rationale: it is how the reviewer and the agent tell a recorded rejected option (a mandatory stop) from an open choice. A single line "Discarded: none recorded" per decision would satisfy it; the three or four choices with real alternatives (Workable v2/v3 read, Pinpoint jobs list, Teamtailor default page, Comeet hosted page without a key) should say why they were rejected.

### M10. Comeet: field names and the key location are unverified and the documents disagree about what was recorded
- Where: SD lines 632 ("the exact place of the token in each page is fixed from the recorded pages"), 636 (refused key and unknown company "Not recorded (Open)"), 638 ("Field names are those seen in Comeet's hosted page data of 2026-11-27; the recorded keyed response confirms them"); research `odczyty-serwisow-2026-11-27.md` line 7 ("the Comeet widget token was not used") against line 246 ("careers-api with token worked (Muse 25, SuperPlay 19)"); TE lines 1756-1843 (task .13).
- Discrepancy: the SD relies on a keyed response and recorded careers pages that were not stored (M1), and the keyed API's field names come from a different endpoint (hosted page data). The widget key's location in three different pages is unknown to the plan; CM-AC03/CM-AC04 and the "key could not be read" outcome depend on it. Chaos Labs' key was never read.
- Rationale: the agent must discover the extraction rule and the field mapping from live pages (needs network and the key), and any mismatch with the hosted-page names changes CM-AC02. Add the extraction rule per page, or hand over recorded pages and the keyed answer.

---

## 🟢 Nits

### N1. Automattic: the Open note conflicts with the criterion
- RQ section CA decisions ("if the recorded page also gives a location or a date, the task adds them to the mapping") against CA-R03/CA-AC02 ("every other field unknown") and SD 1384 ("Empty or null"). The agent would either violate the AC or ignore the note. State "unknown, `metadata` kept in `sourceRecord`".

### N2. SD table broken in the 37signals section
- SD lines 1430-1432: a paragraph is inserted between the table rows, so the rows `C3-AC03` and `C3-AC04` detach from the table. Move the paragraph below the table.

### N3. CL-AC13 has no verification entry
- SD lines 104-112: the table maps CL-AC01-12 only; CL-AC13 (RQ: automated test on a real database, load-bearing CL-R13) has no stated check, although the task's shared criteria include it in every ticket.

### N4. Workable pacing gate: the layer is not stated
- SD line 325: the 4 s gate applies to "a request"; the shared HTTP helper (`http-request.ts`) retries 429/5xx internally after at least 1 s. Whether each retry passes the gate (gate around the injected fetch) or only the first attempt does is open; WK-AC04 tests only two fetches.

### N5. Rippling page parameter
- SD line 460: the name and numbering of the page parameter cannot be verified from any list of 2026-11-27 (all fit one page); RP-AC04 passes with any assumption. Recorded as an assumption by RQ line 398; fine, but name the parameter as the unverified item.

### N6. Epic metadata `shared` omits CL-AC02, CL-AC09, CL-AC10
- TE line 35 lists the repeated criteria; the connector tickets repeat CL-AC02, CL-AC09 and CL-AC10 too (about 30 tickets each). The runner counts "at most four other open tasks mentioning the deviation's IDs"; a deviation touching one of these IDs would exceed four and become a stop. Add them, or accept it knowingly.

### N7. Epic is not handed off and its description is stale
- TE lines 1-73: the epic carries `needs-info`, not `ready-for-agent`; the text still says "Zadania nie są jeszcze przygotowane ... trzeba napisać PRD". Closed children .24-.26 carry `needs-info`. The runner takes none of the 34 tasks until the epic hand-off; update the description when it is applied. Also the 12 careers tasks and ZH/LC carry the same `Zależy od .1` text; wiring as native edges is correct (checked in all 32 tickets).

### N8. Better Stack wording
- RQ section CT decisions "Open, blocks the salary" and SD 1348 ("Empty until the salary question is settled"): the task is not blocked (salary empty), but the word "blocks" collides with the checklist. Reword as "does not block the task; blocks only salary".

---

## Checked and sound
- Anchors, task-document links, `spec_id`, dependency edges on `.1`, document sync with `origin/main`, and presence of one verification line per RQ criterion (all 32 sections, except CL-AC13, N3).
- SD "Existing code" claims match the code: connector contract and `scheduled`/`infersUnavailabilityFromAbsence` declarations (SOLID.Jobs alone has both true), `sourceName` special cases, the HTTP helper (2 retries, `Retry-After` up to 60 s, `maxBytes`), no database constraint on source names, `ConnectorProvider` injection in `requestPanelSyncs`.
- The Situations section (SD 92-98) answers the four situations the architecture rules require.
- Requirement-to-design consistency per service (fields, work-mode mappings, filters, completeness rules) found no contradiction other than N1.
- Phasing: each task is one increment that leaves the build green; the standard's exact file allowlist is intentionally absent (process contract).
