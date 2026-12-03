# Stage 9 style review: Polish ticket terms against English document terms

Scope: solution-design.md (SD), tickets-export.md (tickets), GLOSSARY.md (glossary). Mode: REVIEW. Read-only. Requirements.md was consulted only to confirm one owner decision (finding 3). Only the first 1068 of 2875 ticket lines were read in full; later tickets were checked by grep for ids, display names and shared AC text, which repeat per ticket.

Counts: 0 Blocker, 6 Major, 6 Nit.

## Major

### M1. "Connector" has four names: connector, reader, connector instance, "Konektor" per service
- SD:15, 26 ("one registered connector instance", "One connector per service ... one instance per entry"); SD:990, 1028, 1068, 1105, 1144, 1179, 1218, 1253, 1291, 1327, 1365 ("careers page reader"), SD:1400 ("jobs feed reader"); tickets AC03 of all careers tasks ("before the reader is built"); ticket oferty-pracy-amk.25 ("osobny czytnik na firmę"); glossary "Connector".
- Discrepancy: the glossary defines **Connector** (konektor) as the fetching part, "one connector serves one source or many". The SD and tickets name the same code "reader" for careers pages and feeds and "connector" for ATS services. "Connector instance" is a third unit (one registered object per entry) with no glossary entry. The ticket titles use "Konektor X" for a service and "Własna strona kariery: X" for a careers reader, with no stated mapping of "Konektor" or "czytnik" to "reader".
- Rationale: a fresh reader cannot tell whether the careers-page "reader" is a connector. Tests and registry rules in the SD that say "connector" (CL section, "Every company list instance declares...") would not obviously apply to a "reader". Pick one term (connector), define "connector instance" or drop it, and state in the glossary that the Polish "czytnik" is not a separate concept.

### M2. "Company list", "list of company sources", "source catalogue" and "description of catalogue sources" overlap and are undefined
- SD:9, 24, 25, 928-930, 978; tickets CL-AC01 ("Every company list of the service is in the source catalogue"), L1-AC01 ("nine company lists of L1-R01 as ..."), RM-AC01 ("source catalogue contains the source remocate"); ticket oferty-pracy-amk.1 title ("lista źródeł firmowych"); glossary "Source".
- Discrepancy: the glossary has no entry for "company list". The SD uses "company list" for a firm's ads in a service (a source), "list of company sources" for the code data holding the entries, "the one place that describes every catalogue source" for part 2, and "source catalogue" for an undefined thing that the ACs test. SD:926 says remocate is "outside the list of company sources" while RM-AC01 says the "source catalogue contains" it, so "source catalogue" is the union of parts 1 and 2 plus the existing sources, but this is never stated. "list" also means the ad list, the entry list and the page's list element ("A page without the list").
- Rationale: the same word names the source and the register of sources. The Polish ticket "lista źródeł firmowych" maps to "list of company sources" only by inference. Define "company list" and "source catalogue" in the glossary, then use "company list" only for the source and "source catalogue" only for the register.

### M3. Display name suffix "strona kariery" is Polish in the tickets and absent from the SD
- Tickets C3-AC01, CA-AC01, CT-AC01, CI-AC01, CF-AC01, CN-AC01, CC-AC01, CO-AC01, C9-AC01, CJ-AC01, CS-AC01, CB-AC01 (for example "Skyro · strona kariery"); SD:24 (formula `<company name> · <service display name>`); SD careers sections (986-1433) contain no display name or identifier.
- Discrepancy: requirements.md:826 records the owner's decision that the service display name is "strona kariery" and the id prefix is `careers-`. The SD, which the implementer reads for the entry, never states either, and the glossary does not mention them. Every other service display name is English ("Lever", "Ashby"). The English document set therefore holds one Polish literal that is user-visible data, with no note that it is intentional and not to be translated to "careers page".
- Rationale: an implementer reading only the SD cannot produce the display name that CS-AC01 and the other AC01 rows test. Add the display name and identifier to each careers section (or once to the shared section) and mark the Polish literal as verbatim.

### M4. Ticket "careers page" vs SD "jobs feed" for 37signals, and "page layout changed" for a feed
- Ticket oferty-pracy-amk.38 (description "strony kariery", display name "37signals · strona kariery", C3-AC04 "message says the page layout changed"); SD:1400, 1411 (jobs feed reader, Atom feed, "Layout changed. A body that is not an Atom feed").
- Discrepancy: the ticket calls the source a careers page and its error "page layout changed". The SD calls it a jobs feed. The glossary Source definition covers "own careers page" only.
- Rationale: either the feed counts as the company's careers page (say so) or the display suffix and the error message are wrong for it. Stated mapping needed so C3-AC04 can be tested against one exact message.

### M5. Sync / run / fetch used for one concept; complete/incomplete attached to three different nouns
- SD:32-34 ("a sync", "the existing job", "complete or incomplete", "run ending"), 75-78 ("The fetch is complete when ...", "the run fails when it stored nothing"), 95, 96 ("A run's attempt"); tickets CL-AC06, CL-AC08, CL-AC09, CL-AC10, CL-AC11 ("complete sync", "failed sync", "incomplete sync"); glossary "Ad sync", "Complete source sync", "Failed sync".
- Discrepancy: the glossary defines the **sync**, with states complete, incomplete and failed. The SD alternates "sync", "run" and "fetch" for the same event, and "attempt" for a queue attempt. Ticket AC use "sync" throughout. "Run" and "fetch" have no glossary entry. "A connector error ... so the run fails when it stored nothing" restates the Failed sync definition under a different noun, and CL-AC11 says "fail the sync" without the "stored nothing" condition.
- Rationale: verification rows map "CL-AC04 ... carry out runs" to ACs that say "sync". Use "sync" for the event, "fetch" only for the connector's read, and state once that a connector's fetch result is complete or incomplete and the sync takes that status.

### M6. "Job" collides with the glossary's Avoid rule and with the vacancy sense
- SD:32 ("through the existing job"), and 23 verification rows ("the worker's job"); SD:162, 163, 201, 202 ("jobs", "Job fields", "one job in six rows", "Postings of one job"); glossary "Queue job" (Avoid: "task, job (alone)"), "Job offer", "Job definition".
- Discrepancy: the glossary reserves the bare word "job" against use, and requires "queue job". The SD uses bare "job" for the queue job (23 times) and for a vacancy in the same document (Workable "jobs", Greenhouse "jobs" array, Pinpoint "postings of one job"). "Job" also appears as the glossary's "Job offer" (a shared opportunity), a different concept from the stored "ad".
- Rationale: a reader cannot tell "carries out a run through the worker's job" (queue job) from "one job in six rows" (vacancy). Use "queue job" for the first and the service's own field name in code font for the second.

## Nit

### N1. Three names for the ad read mechanism
- SD:19, 28 ("the projection", "ad projection", "public read of ads"), 37 occurrences of "read through the projection"; tickets "read through the application's read of current ads" (every `-AC02`).
- The tickets never say "projection"; the SD never says "read of current ads" except at line 28 as "public read of ads". Ticket AC02 and SD verification rows describe the same test with different words. Use one term and state its Polish ticket equivalent once.

### N2. Ad field labels differ between tickets and SD, with no mapping
- Tickets: "link", "working time", "publication date", "expiry date", "work mode", "unknown", "experience level", "description as readable text". SD: `URL`, `contractTime`, `validFrom`, `validTo`, `isRemote`/`isHybrid`, "null or empty", `experienceLevel`, "plain text by the projection". The glossary uses "seniority" and "work mode".
- "Working time" (CC-AC02, CO-AC02) maps to `contractTime`, which holds employment type values such as `Contract` and `Intern` (SD:162, 372), so "working time" is the wrong word for part of its content. "Publication date" maps to `createdAt`, `published_on`, `startDate` depending on service, with no statement. "Unknown" in the tickets means null or empty, and also collides with the glossary term "Criterion unknown". Add one field-label table to the SD shared section.

### N3. "company" is not tied to the glossary's Publishing company / Employing company / Client
- SD:40 ("`company` is the company name of the list's entry"); ticket RM-AC02 ("the employer named by the ad as company"); glossary "Publishing company", "Employing company", "Client".
- RM-AC02 says "employer", the SD says `hiringOrganization.name`, the shared rule says "company of the entry". None says which of the three glossary roles the stored `company` holds. State it (for a company list it is the publishing company).

### N4. Duplicate, rejected, failed and skipped have two vocabularies
- Ticket CL-AC08 ("A rejected, repeated or unread ad"); SD:75 ("rejected", "duplicate", "failed separate read", "skipped", "diagnostics record received, rejected, duplicated and failed"); SD:67 ("skipped ... not rejected"); RM section "repeated", "duplicate".
- "Repeated" and "duplicate" and "unread" and "failed separate read" name the same cases; "repeated" and "repeats" also appear in SD:75 as the check wording. Use the SD's counted categories (rejected, duplicate, failed read, skipped as not a job ad) in the ACs.

### N5. Source id vs source identifier vs company identifier; service-native words for the company identifier
- SD:20, 24, 88, 159, 757 ("source id", "source identifier", "company identifier", "board", "tenant", "host label", "slug"); tickets "identifier".
- Ashby, Greenhouse, Workable, Rippling use "board" for the company identifier without saying it is the entry's company identifier (SD:158, 199, 324, 459). BambooHR and Breezy HR use "host label". State the mapping in one line of each connector's Entry bullet or in the shared section.

### N6. Undefined project terms used as if glossed
- SD:3, 32, 36, 102, 20: "panel", "source health", "scope fingerprint", "scope input", "harmonogram"/"schedule", and the page names "Synchronizacje" and "Synchronizuj wszystkie" (Polish UI labels quoted in an English document without saying they are UI labels). The glossary defines "harmonogram" only in the Periodic process entry as "the plan of the daily ad sync" and has no entries for the others. The Polish ticket "harmonogramu" maps to "schedule" without a glossary line. Add one-line glossary entries or point to the Sources module README for them.

## Other observations (not scored)
- SD:1427-1433: the C3 verification table is broken. The paragraph "Test responses for this task ..." sits between rows C3-AC02 and C3-AC03, so C3-AC03 and C3-AC04 render outside the table. Layout only.
- Epic description (tickets:16-21) says "konektor (kod pobierający)", which matches the glossary Connector. This is the one place where the mapping is stated correctly.
