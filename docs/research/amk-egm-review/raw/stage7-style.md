# Stage 7 style review: PRD, requirements, glossary (epic oferty-pracy-amk)

Mode: REVIEW. Files: `docs/specs/amk-zrodla-firmowe/PRD.md` (PRD), `docs/specs/amk-zrodla-firmowe/requirements.md` (REQ), `GLOSSARY.md` (GLO). Line numbers refer to those files. Blockers: 0. Majors: 8. Nits: 12.

## Majors

### M1. PRD Context counts do not match the requirements (PRD:7, REQ sections CS to C3)
PRD says "nine companies publish ads only on their own careers page" and "almost every company keeps its ads ... and that list can be read publicly without an account". REQ holds twelve own-page sections (CS Skyro, CB Bending Spoons, CJ JET BI, CO Outside Digital, C9 B9, CC Scalable Solutions, CN Onde, CI Immigram, CF Framer, CT Better Stack, CA Automattic, C3 37signals). The PRD's own out-of-scope list (PRD:30) names services "without a public read", so "can be read publicly" is not true of every list.
Rationale: a claim about the input data that the downstream sections contradict. "Almost every" is also unmeasurable. CALIBRATE: give the counts the research found (lists per service, portals, own pages, unusable links) so they sum to 89, and say "most lists can be read without an account".

### M2. PRD promises fields the requirements leave unknown (PRD:24)
"Ads from company lists show the company, the work mode and, where the service gives one, the salary." Only the salary carries the "where given" condition. GH-R02 (REQ:159), WK-R02, PS-R02, CS-R03 and others set the work mode to unknown, and CL-R07 (REQ:48) says information the service does not give stays unknown.
Rationale: the claim about shown behaviour outruns the evidence. CALIBRATE: "the work mode and the salary, where the service gives them".

### M3. "Never filters after fetching" contradicts the skip rules (PRD:16, REQ:45 vs REQ:54 and CB-R05 at REQ:848)
CL-R04 and the PRD goal say the application never filters ads after fetching. CL-R13 skips entries by title after fetching, and CB-R05 skips closed positions after fetching.
Rationale: the two statements read as contradictory to a fresh reader. CALIBRATE: "does not filter by role, seniority or technology after fetching; entries that are not job ads (CL-R13) and closed positions (CB-R05) are not stored".

### M4. "Application" is used in two meanings (GLO:125 vs PRD and REQ throughout)
GLO defines **Application** as the owner's process of applying for a job. PRD and REQ use "the application" for the software ("the application syncs", "the application knows", SH-AC02 and others).
Rationale: the glossary term and the spec term collide. Rename the software to "the system" (GLO and AGENTS use "system"), or add a note in the Words table (REQ:9-18).

### M5. "Reader" and "connector" mix (PRD:36, REQ:802, 838, 878, 916, 954, 992, 1030, 1068, 1105, 1143, 1182, 1219; GLO:68)
GLO and ADR 0003 name the fetching code a connector. The own-page sections say "a reader made for this page alone", "the reader serves this page only", "before the reader is built". PRD:36 says "the reader of one company's own careers page" next to "one connector".
Rationale: one concept, two names, and the commit history shows the connector rename was a deliberate decision. Use "connector" everywhere.

### M6. Terms used without definition (REQ:5-18, 62, 97 and passim)
Not in GLO and not in the Words table: "source catalogue" (REQ:62, 97, 131 and others, apparently the same thing as "list of company sources", REQ:16), "source record" (REQ:764, 924, 1038, 1113), "source warning" and "history filter" (REQ:44), "the panel's PHP · senior" and "scope" (REQ:45), "schedule day" (REQ:18), "read of current ads", "company list" and "service" (the recruitment service; GLO:9 only says what a source is not). GLO:339 refers to "in Sources" meaning the plan of the daily sync, but GLO has no Sources section.
Rationale: AGENTS.md asks that every label be expanded; REQ opens with "Concepts: domain glossary" but the new concepts are only in a local table. Add company list, list of company sources, enabled source and source record to the glossary, and use one of "source catalogue" or "list of company sources".

### M7. Unexpanded internal labels (REQ:767 "S4", 787 "Consequence accepted with S4", 785 "(S4)", 678 "item 58 of the collection task")
"S4" has no meaning in the documents. "Item 58 of the collection task" gives no id.
Rationale: a fresh reader cannot resolve the reference. Replace "S4" with "reading an ad page only when its modification date changed", and give the bd id of the collection task.

### M8. Acceptance criteria that depend on an undefined list in "the design" (WD-R02 REQ:336, WD-AC02 REQ:347, CS-R04 REQ:811, CB-R04 REQ:847, CJ-R04 REQ:887, CO-R04 REQ:925, CA-R04 REQ:1191)
Examples: "a label not named in the design", "each label named in the design", "in the form the design describes".
Rationale: the requirements are meant to be checkable without the solution design, but the condition is defined in another file. State the labels (Zendesk "Fully Flexible" is already stated) or state that unlisted labels give an unknown work mode and move the label list to the criterion.

### M9. Count inside GH Observed does not match the 42 lists (REQ:176)
"Pay ranges appeared on 12 of 28 boards" while GH-R01 names 42 boards and the same bullet says every board of GH-R01 answered.
Rationale: a claim about tested behaviour with a different denominator than the scope. CALIBRATE: say which 28 boards (or why only 28 were checked) or correct the number.

## Nits

### N1. Date citations contradict the intro (REQ:5)
Intro says `(owner, <date>)` cites decisions "in the conversation of 27 November 2026", but many requirements cite 2026-12-03 (AS-R03 REQ:124, TT-R01 REQ:229, WK-R04 REQ:267, RP-R05 REQ:380, CM-R02 REQ:517, PP-R02 REQ:554, ZH-R03 REQ:623). CALIBRATE: "in the conversations of 27 November and 3 December 2026".

### N2. Garbled attributions (REQ:229, 517, 554, 623)
"(owner, 2026-11-27, also the name "Korial"; identifiers owner, 2026-12-03)" and "(... the salary only when shown to candidates owner, 2026-12-03)" lack punctuation and a verb. Use one parenthesis per date: "(owner, 2026-11-27; identifiers, 2026-12-03)".

### N3. Owner attribution and "Confirmed by the owner" repeated (REQ passim)
Almost every requirement ends with "(owner, 2026-11-27)" and the matching Decisions bullet repeats it as "Confirmed by the owner on 2026-11-27". The twelve own-page sections repeat the same sentence ("the careers page is a source with its own reader; the identifier prefix `careers-` ..."). DROP the per-requirement attribution where the Decisions bullet states it, or state the shared decisions once in the CL section.

### N4. Boilerplate "Assumption of the task" sentence (REQ:433, 467, 500, 537, 571, 572, 605, 642, 643, 710, 711, 747)
"the implementing task settles it from the recorded responses and records a correction as an assumption" is repeated twelve times and is hard to parse ("records a correction as an assumption"). Define the term once in the CL section and let each bullet state only the open fact.

### N5. Inconsistent open-question labels (REQ:142, 213, 359-360, 468, 678, 746, 790-792, 1133, 1171)
"Open. Blocks nothing", "Open, does not block", "Open, blocks nothing if the recorded pages settle it", "Open, blocks CF-R03 (description)", "Open, blocks the salary". Pick one pattern: "Open, does not block" and "Open, blocks <requirement ID>". CF (REQ:1133) and CT (REQ:1171) open questions that block a requirement also say nothing about who settles them and when; add the owner of the decision.

### N6. Subjective "fragility" ratings (REQ:827 "medium", 865 "low", 980 "high", 1131 "high")
No scale or evidence is given. CALIBRATE: replace with the observed fact that drives the decision (e.g. "page data belongs to the framework, a site update can change it"; "bot protection refuses robots.txt") or DROP.

### N7. Subjective wording (REQ:906 "keeps the sync honest", 1132 "A wrong 'all unavailable' is worse than a sync that keeps failing", 116 "no usable public list", 625/730 "although numbered last")
"Honest", "worse" and "usable" are judgments without a measure. State the effect: "a next-page link makes the sync incomplete"; "the owner chose a failed sync over marking every ad unavailable"; "no public list". For ZH-R05 and LC-R04 write "First task step" and drop "although numbered last".

### N8. "Large" is not measured (PRD:16, REQ:45)
"Where ... the list is large" decides whether a filter is used, but no size is given; Semrush (6 ads) has no filter, Zendesk (130) has one, Teamtailor and Rippling could filter and do not. State the rule as the owner's per-service choice, listed in each section, and drop "large".

### N9. AS-R01 is one table cell of 87 entries and includes narrative (REQ:122)
Provenance ("From the owner's list", "found by trying the name and confirmed by the ad text") and observations ("empty on 2026-11-27") sit in a requirement. RELOCATE the provenance and observations to Decisions; present the entries as a list. The same applies to GH-R01 (REQ:158), BH-R01, WK-R01.

### N10. Speculative open items with no reader decision (REQ:790, 791, 867, 1172)
"Whether remocate changes an ad's modification date without changing its content", "an ad can allow remote work 'in default countries'", and "every Better Stack ad has the same link; whether that affects grouping ... is for the Offers module" name no decision. DROP, or RELOCATE the Offers question to the Offers module's backlog.

### N11. PRD claim about existing grouping (PRD:42 vs GLO:17-24; REQ:140, 786)
"the application already groups such ads into one job offer" and "the Offers module groups them". GLO says merges are approved by the owner and recorded. Say which behaviour exists today (automatic linking or owner-approved merge) or CALIBRATE to "can be linked into one job offer (Offers module)".

### N12. Small wording and format
- Mixed date formats (PRD:7 "22 November 2026"; REQ ISO dates).
- PRD:18 "an ad that disappears from a list fully checked" reads awkwardly; use "from a complete sync of the list".
- PRD:20 "a service the application already reads" is not true before L1; say "a service with a connector".
- CL-R11 (REQ:52) "temporary failure" is undefined; name the response classes (network error, 5xx, 429).
- TT-R03 (REQ:231) "a set number of ads per answer" is vague (the observed default is 100, REQ:246).
- GLO "worth practising" (GLO:122) is a judgment; use "to practise".
- Words table (REQ:17-18) and CL-R12 (REQ:53) both define the disabled source's behaviour; keep one.
