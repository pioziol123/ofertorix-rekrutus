# Stage 6 — Comprehension Goldfish report (epic oferty-pracy-amk)

Scope read: PRD.md (47 lines), requirements.md (1245), solution-design.md (1432), tickets-export.md (2874). No glossary, code or linked files. Abbreviations: PRD = PRD.md, REQ = requirements.md, SD = solution-design.md, TX = tickets-export.md.

## What this proposes

The epic makes the application fetch job ads from the careers pages of companies the owner chose. Most companies keep their ads in one of about twenty external recruitment services (Lever, Ashby, Greenhouse and others). Each company's list there becomes its own "source" with the id `<service>-<company id>` and the display name "<Company> · <Service>". One connector per service serves all its companies. The companies are kept in one code-held "list of company sources" (task L1 creates it, every other task extends it). A few own careers pages get a one-off reader each (id prefix `careers-`, display suffix "strona kariery"). One job portal, remocate, is a source of its own with its own filter and change-detection rule.

All sources follow shared rules (CL-R01..R13). The sync ignores the requested scope and always sends the list's fixed filter. Only Zendesk on Workday and remocate have a filter. The application never filters after fetching, except it skips entries that are not job ads (title regex, Recruitee tag, Bending Spoons status).

A sync is complete, incomplete or failed:
- Complete: ads absent from the list become unavailable.
- Incomplete: some ads were skipped or the list was a filtered empty one. Known ads keep their availability.
- Failed: missing list, persistent network/server error, unreadable layout. Known ads keep their availability.

Each service section (L1, AS, GH, ...) gives the field mapping, the missing-list form and the acceptance criteria. Tasks are bd tickets that cite requirement and SD sections and depend on L1.

## How the existing system works, per this document

There is a Sources module with a registry of connector instances. It is built at server/worker start, and every catalogue-wide read iterates it (history, source health, panel requests, schedule). Each instance declares its enabled flag, whether the schedule requests it, and whether absence marks ads unavailable. A shared HTTP helper gives per-attempt timeouts, two retries, `Retry-After` handling and a body-size limit. A worker runs jobs: the connector returns complete or incomplete, and the run ending marks absent ads unavailable only for a complete run. A batch store takes ads, creates versions and observations, and a projection ("read of current ads") turns stored content into the public ad. A separate Offers module groups the same ad from two sources into one job offer.

Source names and the "carries source name and remote-work assessment" flag are today decided by checking several catalogues one by one (SOLID.Jobs/Himalayas special cases, JobSpy, Polish portals). The design replaces that with one description place.

The page "Synchronizacje" and the panel (with a "PHP · senior" scope) already exist and are said to "stay as they are". Source ids are not constrained in the database, so no migration is needed.

Paraphrase check: I could write a paraphrase of every section. No section fell out as unreadable, so there is no Blocker on that ground. The gaps are listed below.

---

## Findings

### 🔴 Blocker
None.

### 🟡 Major

**M1. Tickets paraphrase CL-AC04 and CL-AC09 without the filter variant, so they contradict the same tickets' own criteria.**
- Where: TX Workday .8 lines 2129-2130 (CL-AC04 "stores the whole list") and 2139-2140 (CL-AC09 "empty list gives a complete sync"), against WD-AC03 (2113-2115, Zendesk always carries a filter). TX remocate .23 lines 1235-1236 and 1245-1246, against RM-AC05 (1226-1230, an empty QA category gives an incomplete sync and marks nothing unavailable).
- Discrepancy: REQ CL-R09 (line 50) and CL-AC09 (line 70) have two outcomes, one for a list without a filter and one for a filtered list. REQ CL-AC04 (line 65) says "carrying the list's filter or none". The ticket copies drop the filter case.
- Rationale: A runner that reads the ticket sees "empty list = complete sync, mark all unavailable" and, in the same ticket, "empty QA category = incomplete". For Zendesk and remocate the first rule is the wrong one. The wrong behaviour would mass-mark ads unavailable.

**M2. Ticket oferty-pracy-amk.16 "Konektor Jobvite" exists but has no counterpart in the epic or the specification.**
- Where: TX line 2851 (L1 "BLOCKS ← .16 Konektor Jobvite"). The epic CHILDREN list (TX 37-72) has 35 children and no .16 (nor .21, .22). REQ and SD have no Jobvite section.
- Related: PRD line 7 says "Lever, Ashby, Greenhouse and seventeen others" (20 services), and the epic text (TX 9-11) says "15 rarer" besides the five named. REQ and SD describe 19 services.
- Rationale: One service the PRD counts has a ticket depending on L1 but no requirements, SD or acceptance criteria. Either the ticket should be in the epic with a spec, or it should be closed or moved. The service count in the PRD and the epic is then also wrong.

**M3. Several companies from the closed discovery ticket have no stated home, and the PRD's count of own careers pages is stale.**
- Where: TX .25 lines 1110-1123 lists Doumo (Notion pages), Builder.io, Shopify, Deel, Gumroad and dbt Labs. REQ AS scope (line 116) says "Shopify and Deel (no usable public list)" under Ashby.
- Discrepancy: Doumo, Builder.io, Shopify and Deel appear in no PRD out-of-scope item and no `oferty-pracy-pob` mention. PRD line 7 says "nine companies publish ads only on their own careers page". REQ and SD have twelve own-page sections (CS, CB, CJ, CO, C9, CC, CN, CI, CF, CT, CA, C3). The nine in .25 include Doumo, which has no section, and exclude Automattic, 37signals, Better Stack and Framer.
- Rationale: The reader cannot tell whether Doumo, Builder.io, Shopify and Deel were dropped on purpose. The PRD number does not match what the epic builds.

**M4. The epic ticket text is stale and contradicts the PRD.**
- Where: TX epic lines 8-23, 31.
- Discrepancy:
  - It says tasks "are not yet prepared; a PRD, requirements and design must be written first", and the epic carries `needs-info`. A PRD, requirements and design exist, and all 32 open children are `ready-for-agent`.
  - It names Built In, startup.jobs and Scribble as sources (TX 17-19). PRD line 31 says Scribble is not a source (closed .24, TX 1150-1153), and Built In and startup.jobs appear nowhere in the spec.
  - Closed .26 says only the daily sync moved to epic 7un and the view stays unchanged (TX 1058-1060). PRD line 28 says 7un covers "how more than a hundred sources are shown and synced".
- Rationale: The epic is the entry point a runner or reviewer reads first. Its state labels and scope list point to a different project state than the spec.

**M5. The source id is permanent, but the rule for the service part of the id is not stated.**
- Where: REQ CL-R02 (line 43), AS-R03 (124), ZH decisions (645), SD ZH (757).
- Discrepancy: CL-R02 says the id is `<service>-<company identifier>` and "never changes once ads are stored". Only Lever, Ashby (`ashby-`), Greenhouse (example `greenhouse-fivetran`) and Zoho Recruit (`zohorecruit-`, "written as one word", owner 2026-12-03) show the prefix. The prefix for "Breezy HR", "Rippling ATS" (display name "Rippling"), "BambooHR", "JazzHR", "Pinpoint" and others is not stated. AS-R03 makes the Ashby id lower-cased with spaces turned to hyphens, which CL-R02's "company identifier" does not allow for.
- Rationale: A wrong guess (`breezy-hr` / `breezyhr` / `breezy`) cannot be changed once ads are stored. The Zoho case needing an owner decision suggests the rule is not obvious.

**M6. Rippling work mode: the requirement gives one mode, the design can give two flags.**
- Where: REQ RP-R02 (377) and decision (399, owner 2026-12-03: "most flexible mode"). SD RP mapping (478): "`isRemote` true when any is REMOTE, `isHybrid` true when any is HYBRID, each false otherwise".
- Discrepancy: For a job with a REMOTE and a HYBRID location the design stores remote=true and hybrid=true. The requirement says such a job is "remote" only. RP-AC02 tests "mixed locations".
- Rationale: Other services store one exclusive mode (remote: true,false). The projection's reading of true/true is not defined in these documents.

**M7. Teamtailor completeness rests on an untested assumption that the server honours `per_page=1000`.**
- Where: REQ TT-R03 (231), SD TT (283-284).
- Discrepancy: The SD says without `per_page` Teamtailor caps at 100 and "reading stops at the first page with fewer than 1000". The largest list seen has 17 ads. Nothing shows that the server honours 1000.
- Rationale: If the server's maximum is lower (for example 100), a list above that size would come back as a "short page", be declared complete, and mark the remaining ads unavailable. The design has no check for it, for example comparing the item count with the number requested.

**M8. Rippling paging is to be "checked against a recorded answer" that does not exist.**
- Where: REQ RP decisions (398), RP-R05 (380), SD RP (460).
- Discrepancy: No list has a second page. Whether `page` starts at 1 or 0 is unknown. The requirement says the page request is "checked against a recorded answer"; no such answer exists. SD 460 claims an empty past-the-end answer is "Observed". A test with page 2 (RP-AC04) can only use a constructed fixture, so the numbering stays untested.
- Rationale: A wrong first-page number (0 or 1) would read page 1 twice or skip page 1. Either gives a wrong "complete" or a wrong "incomplete" result for any list above 1000 ads.

**M9. The boundary between "failed" and "incomplete" is unclear for connectors that store ads in batches.**
- Where: REQ CL-R11 (52), CL-R08 (49), RP-R05 (380), BH-R03 (196). SD 78: "a list request answered with an unexpected status or shape end the fetch with a connector error, so the run fails when it stored nothing".
- Discrepancy: CL-R11 says a persisting failure of the service or network "fails the sync". For separate per-ad reads and for Rippling page 2, the same persistent failure gives an incomplete sync (CL-R08, RP-R05). SD 78 implies a run that stored ads before the error is not "failed". Which status a mid-run connector error gets is stated nowhere.
- Rationale: Availability is not affected, but run status and the source warning shown to the owner depend on it. The tests (CL-AC11 vs BH/WD/RP ACs) can disagree.

**M10. Project-specific terms are used without definition in these four documents.**
- "S4" appears as an owner decision tag and as a design name (REQ 767, 785, 787; SD 942). The decision codes E1, W1, W2, F, S7 appear in TX (1105, 1152) without meaning.
- "panel" and "PHP · senior" scope (REQ 45, 65), "schedule day" (REQ 19), "source warning" (PRD 40, SD 102), "source health read", "read of current ads", "batch store", "job offer", the "Offers module", "collection task" (REQ 399, 678: "item 58 of the collection task"), "remote-work assessment" and its level "excluded" (CL-AC07) are not defined.
- REQ line 11 delegates "source ad, ad sync, complete/incomplete/failed sync, ad unavailable at the source" to the glossary. Without it, the meaning of the three sync outcomes comes only from implication in CL-R06..R11.
- Rationale: A new reader cannot tell what "S4" changes or what the "collection task" holds. The change rule for remocate is built on S4.

**M11. remocate filter includes the "manager" category, which does not match the filter definition in CL-R04.**
- Where: REQ CL-R04 (45: filter keeps "senior software engineering and developer roles (development, QA and test engineering, DevOps and platform, data engineering)") vs RM-R03 (765: development, QA and manager) and TX .23 line 1197 ("zarządzanie").
- Rationale: A management category is outside the stated intent. The spec never says why it is included, which kinds of managers it holds, or whether the owner chose it knowingly (417 of the 1514 ads, 28 percent).

**M12. Comeet: "a new company is only a new entry" is contradicted by the key handling.**
- Where: REQ CL-R01 (42), PRD success (47), TX Comeet CL-AC02 (1795-1796) vs REQ CM-R03 (518), CM-AC01 (524), SD CM (632: "the exact place of the token in each page is fixed from the recorded pages").
- Discrepancy: Reading the widget key depends on each careers page (a per-company extraction), and the owner "allowed" the key for three named companies only. CM-AC01 demands "no Comeet list for any other company". CL-AC02 demands that one added entry is enough.
- Rationale: An added Comeet company needs new extraction code and owner approval. The same CL-AC02 test cannot be proved without a page-specific extraction.

**M13. Remocate category paging has an unknown termination case.**
- Where: REQ RM-R04 (766), open item (790), SD RM (937).
- Discrepancy: A category ends at the first page with fewer than 20 ads. If a category has an exact multiple of 20 ads (or remocate repeats or errors on a page past the end), the next request returns an unknown result. The doc marks it "Open, does not block". SD says only a 404 on the first page of the first category is "missing", so a non-200 on a later page is a connector error.
- Rationale: The completeness check of the largest source (about 1500 ad reads on the first sync) rests on this. A repeat of page 1 would give a permanent "incomplete" result, and an error would make the sync fail.

**M14. Tasks marked ready-for-agent carry open items that the documents themselves call blocking.**
- Where: REQ CF "Open, blocks CF-R03 (description)" (1133), TX .35 `ready-for-agent` (462). CT "Open, blocks the salary" (1171).
- Rationale: The text says the missing piece is settled from recorded pages before the translation is written. It is not clear who does that, or whether the runner may proceed without the owner's answer.

### 🟢 Nit

- **N1.** REQ GH decisions (176) say pay ranges appeared "on 12 of 28 boards" and SD GH (202) says "on 14 of 28 boards". The company count is 42, the observation was "every board of GH-R01", and 12 and 14 differ.
- **N2.** REQ PP (570): "59 ads for 31 jobs" and "12 of 30 jobs showed a salary" (31 vs 30).
- **N3.** TX .25 (1113-1114) says Tangem's own page has "two ads" that HiBob lacks. REQ HB (709) says 5 of 17 are not on HiBob.
- **N4.** REQ line 5 says `(owner, <date>)` cites decisions "of 27 November 2026". Many decisions are dated 2026-12-03.
- **N5.** SD C3 (1430-1432): the paragraph in the middle of the verification table splits it. Rows C3-AC03 and C3-AC04 fall outside the table.
- **N6.** SD "Verification of the company list criteria" (104-112) has no row for CL-AC13 (the title rule, load-bearing in TX metadata).
- **N7.** REQ CL-R11 says "one request lasts at most 30 seconds". SD 78 says 30 s "per attempt" with two retries and `Retry-After` up to 60 s, so a request can take much longer.
- **N8.** CL-R01 (42) lists the fields of an entry as service, id, name, region/host, enabled. Entries also hold a Workday site and filter, a Comeet UID and careers-page address, and Teamtailor hosts (SD 412, 631).
- **N9.** CL-AC08 and TT-AC03/WD-AC04 ("every other ad is stored once") do not say whether the first occurrence of a repeated ad is stored. SD 75 says "a duplicate is skipped".
- **N10.** RM-AC04 (778): "A its earlier modification date" is not tied to a reference (earlier than the stored one).
- **N11.** RC-R02 (302) says "every location Recruitee gives". SD RC (384) maps `[location]` only, with the `locations[]` shape "Open", so the design default does not meet the requirement.
- **N12.** SD marks sections "Agreed" but they contain "Proposed" items (Workday `jobOfferKey` 425, Rippling `contractTime` 479, HiBob headings 859, Pinpoint period 695, Personio 610).
- **N13.** SD shared translation (SD 43-45) adds behaviours the requirements do not state: a range with minimum above maximum is dropped, identical ranges are kept once. AS-AC02/RP-R02 say "one salary per range" or "every range".
- **N14.** WK-R04 (267) and SD WK (325): the 4-second gate is "per worker process". If more than one worker process runs, the requirement "also when several lists sync at the same time" is not met. It is not stated whether retries pass the gate.
- **N15.** SD L1 description (136) joins Lever's plain-text description, HTML list content and plain additional text in one field, while the shared rule (SD 42) says description HTML is stored as given.
- **N16.** WD-R03 (337) reads as one group, "Engineering and Information Technology Group". WD-AC03 and SD (412) have two group ids. "Information Technology" is not in CL-R04's list of roles.
- **N17.** WD-R02 (336) and WD-AC02 depend on "a label not named in the design". The requirement is not self-contained.
- **N18.** REQ CM-R02 (517) says work mode is unknown when Comeet gives none. SD CM (649) adds a fallback to remote when `location.is_remote` is true.
- **N19.** TX Lucca .20 and Zoho .17 descriptions do not mention the "terms check first, move to epic pob" rule that REQ LC-R04 and ZH-R05 make the first step. Only the AC03/AC04 records mention the terms. The own-page tickets state it in the description.
- **N20.** SD CB (1038) and CB-R05: the field `status` values were not recorded. The rule "not exactly active is skipped" would skip every ad if the real value were, for instance, "Active" or "published". CB-AC05 uses invented values.

---

## Counts
- 🔴 Blocker: 0
- 🟡 Major: 14 (M1-M14)
- 🟢 Nit: 20 (N1-N20)

## Titles
Blockers: none.

Majors:
- M1 Ticket copies of CL-AC04 and CL-AC09 drop the filter variant
- M2 Ticket .16 Jobvite has no spec and is not in the epic
- M3 Companies without a home; PRD count of own pages is stale
- M4 Epic ticket text is stale and contradicts the PRD
- M5 Service part of the permanent source id is not defined
- M6 Rippling work mode: requirement vs design flags
- M7 Teamtailor `per_page=1000` unverified
- M8 Rippling paging check against a non-existent recorded answer
- M9 Failed vs incomplete boundary unclear
- M10 Undefined project terms (S4, panel, scope, collection task and others)
- M11 remocate "manager" category vs the filter definition
- M12 Comeet "one new entry" vs per-page key extraction
- M13 remocate paging termination case unknown
- M14 ready-for-agent tasks with open blocking items
