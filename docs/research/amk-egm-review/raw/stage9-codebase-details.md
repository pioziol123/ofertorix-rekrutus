# Stage 9 – Codebase details (Goldfish review)

Targets: `docs/specs/amk-zrodla-firmowe/solution-design.md` (SD) and `docs/research/amk-egm-review/tickets-export.md` (tickets).
Standard: implementation-readiness-standard (zero-decision rule, exact file boundary, test plan).
Repository checked: `/Users/piotrziolkowski/Documents/oferty-pracy` (read-only).

Count: 🔴 2 · 🟡 4 · 🟢 5

---

## 🔴 Blockers

### B1. The remote-work assessment cannot read the "service's record" the SD tells every connector to store in `sourceRecord`
- Where in the docs: SD l.45 ("`sourceRecord` keeps the service's record of the ad, which the remote-work assessment reads (title and description)"); every service section's "Contract: stored content" (Lever, Ashby, Greenhouse, BambooHR, Teamtailor, Workable, Recruitee, Workday, Rippling, ...); verification CL-AC07 (SD l.111); tickets: CL-AC07 on every ticket.
- Code it conflicts with:
  - `modules/sources/domain/ad-projection.ts:137-153`: when `payload.sourceRecord` is an object, the assessment gets that object and nothing else. The fallback `{title, description, is_remote}` from the stored ad is used only when `sourceRecord` is absent or not an object.
  - `modules/sources/domain/remote-eligibility.ts:7-12`: the assessment reads exactly the keys `title`, `description`, `is_remote` of that record.
- Discrepancy: a raw service record does not carry those keys for most of the services in the SD. Lever has `text` and `descriptionPlain`. Ashby has `title` but `descriptionHtml`. Greenhouse has `title` but `content`. Rippling and BambooHR keep `name` / `jobOpeningName` and the description in a separate read. Only Teamtailor, Workable and Recruitee happen to match. With the SD's rule the assessment sees no (or only the title) text, so a "US only" description is never found and every ad is `unknown`. The existing precedent does not rescue this: Himalayas and JobSpy store the raw record whose keys happen to be `title`/`description` (`himalayas/api.ts:149`, `jobspy/runner.ts:258`); the Polish connector stores `{listing, detail}` (`polish/runner.ts:295`), where the assessment reads nothing.
- Rationale: the Observed statement "which the remote-work assessment reads (title and description)" is false for the record as the SD defines it. CL-AC07's test ("a recorded ad limited to the United States", SD l.111) fails for Lever, Ashby and Greenhouse if implemented as written, and an implementer must invent the mapping. The SD must say either that `sourceRecord` is not set (so the projection falls back to the stored `title`/`description`/`isRemote`), or that it is the service record plus normalised `title` and `description` keys. Note also that the fallback passes `is_remote: p.isRemote`, which a `sourceRecord` object would bypass.

### B2. Workable pacing: "the worker process keeps one gate" cannot exist in the worker's architecture
- Where: SD l.325 (Pacing, WK-R04), SD l.361 (WK-AC04), ticket `oferty-pracy-amk.6`.
- Code it conflicts with:
  - `lib/workers/pool.ts:56` (`fork(entry, [plugins], ...)`) and `lib/workers/worker.ts:71-104,221`: the worker (parent) forks `WORKER_POOL_SIZE` pool processes (default 2, `compose.yaml:88`, `README.md:82`). Jobs run inside those child processes, one at a time each (`lib/workers/pool-process.ts`). The parent runs no job.
  - `modules/sources/infrastructure/worker/sync-queue.ts:16`: the queue key is `source`, so different Workable companies are different sources and run in parallel in different pool processes.
  - Each pool process loads `plugins/sources.ts` and builds its own `sourceConnectors` (`source-connectors.ts:15`), so module-level state is per process.
  - The only existing pacing (`solid-jobs/api.ts:81-100`, `solid-jobs/connector.ts:34-36`) is explicitly "local to the run".
- Discrepancy: an in-memory gate ("a request starts no earlier than 4 s after the previous Workable request started") only spaces requests inside one pool process. Two Workable runs in two pool processes are not paced against each other. The unit test WK-AC04 (two fetches in one test process) passes while production does not meet WK-R04. "A waiting request holds its run, not the worker's other runs" is also wrong in this model: a waiting run holds its pool process, one of only two by default.
- Rationale: the mechanism for pacing across processes (database lock or timestamp, queue concurrency, a single-flight key) is a design choice the SD leaves open while describing a mechanism that cannot work. Zero-decision rule fails and the stated behaviour contradicts how the worker runs jobs.

---

## 🟡 Majors

### M1. No file boundary: the SD names no repository path to create, modify or delete
- Where: whole SD, especially "Parts and what each owns" (l.22-28) and L1 (l.116-148).
- The SD refers to "the source-name lookup", "the ad projection", "the registry", "the batch store", "the history read", "the source health read", "the panel request", "the schedule" without paths. Files that exist today and that the design must touch: `modules/sources/domain/source-names.ts`, `domain/ad-projection.ts` (lines 137-141), `domain/panel-syncs.ts` (Polish check), `read-sync-state.ts` (`readSourceCatalog` iterates the JobSpy and Polish catalogues only), `infrastructure/adapters/source-connectors.ts`, `save-batch.ts`, `infrastructure/persistence/source-ads.ts`, `modules/sources/README.md` (l.84 "today SOLID.Jobs", l.93, "Entries and directory layout"), `modules/sources/index.ts`, `view.ts`. New files (list of company sources, description of catalogue sources, per-service connector directories, title rule, Workable gate, tests, recorded responses) are not named or marked Create.
- Rationale: the standard requires an exact list with Create/Modify/Delete to enforce a write allowlist. Reported once, not per path. The module README will contradict the code after L1 (it says only SOLID.Jobs is scheduled, and `readSourceCatalog` is described as JobSpy and Polish), and no task owns updating it.

### M2. remocate "change rule" needs a connector-contract change and persistence reads that the SD does not mention; the batch-store addition is understated
- Where: SD l.926 ("one addition to the batch store"), l.942-947 (Change rule), RM-AC04.
- Code:
  - `infrastructure/adapters/connector.ts:61-65`: `fetch(parameters, onBatch, signal)` has no input for "the source's known ads with the `lastmod` kept in their current content". `BatchReceiver = (ads: ConnectorAd[])` (l.31) and `ConnectorAd` (l.14-21) have no "seen without content" form.
  - `infrastructure/persistence/source-ads.ts:24-41` (`upsertObservedAd`): the conflict branch always overwrites `url` and `valid_to` and sets `availability='available'`. The SD requires "keeps its current content, link and expiry", so a separate statement is needed; `save-batch.ts:52-66` always compares content hash and adds revisions.
  - There is no query for the current content of all ads of one source: `findCurrentAds` (`source-ads.ts:~100`) takes ad ids or all ads with a limit; the public `readCurrentAds` returns the projected form without `sourceRecord`.
- Rationale: the change affects the connector interface (shared by all connectors and by `tests/fixtures/sources/connectors.ts`), the executor (`execute-sync-run.ts:200-230`, which supplies the batch callback), the batch store and the persistence layer. The SD marks it "Proposed" and limits it to the batch store; an implementer must design the rest.

### M3. The shared HTTP helper discards the body of every non-2xx answer, but the SD recognises "missing list" cases by body text
- Where: SD Workday l.415-416 ("404 with `errorCode` `S21`", "HTTP 422"), Greenhouse l.200 (`{"status":404,"error":"Job not found"}`), Rippling l.462, Ashby l.160 ("404 with `Not Found`"), BambooHR l.243 ("404 with a JSON `not_found`"), tests WD-AC05.
- Code: `infrastructure/adapters/http-request.ts:122-143`: for a non-ok response the helper returns `body: Buffer.alloc(0)`; only status and headers survive. Statement "any other status is returned to the caller" (SD l.18) is true, the body is not.
- Discrepancy: Workday needs to tell a 404 `S21` from other answers; with the shared helper only the status is available. Either the SD means "status alone" (then say so and drop the `S21` condition from the contract and from what is "recognised"), or the helper changes (a shared file the SD never lists, M1). Left open, it is a design decision for the implementer.

### M4. The list of stored field names "the projection reads" is wrong for `url` and `validTo`, and omits `url`
- Where: SD l.19 ("Stored ad content uses the field names the projection reads: ... `validFrom`, `validTo`, ... keyed by `jobOfferKey`") and the "URL" row of every table.
- Code: the projection does not read `url` or `validTo` from content. It reads the database columns `row.url` and `row.valid_to` (`ad-projection.ts:104-117`, `source-ads.ts:63-71`), filled from `toConnectorAd` (`connector.ts:99-115`), which takes them from `content.url` (string) and `content.validTo` (parsable ISO string, else null). `externalId` comes from `content.jobOfferKey`.
- Discrepancy: the list of field names "the projection reads" is wrong for `url` and `validTo`, and `url` is missing although the "URL" rows of the tables depend on it. Date-only values ("`endDate` as a date", "`startDate` as a date", "`datePosted` as the start of that day in UTC") must be strings `Date.parse` accepts. Anyone who builds `ConnectorAd` directly instead of through `toConnectorAd` will break the expiry (`expired` flag, availability).
- Rationale: stated field names must match the code that consumes them; add `url` and say that `validTo` is read by `toConnectorAd`, not by the projection.

---

## 🟢 Nits

### N1. Command-line entry
SD Flow step 1 (l.32) says the command line requests a sync through the request operation. There is no generic script: `scripts/source-sync.ts` hard-codes `solid-jobs` (`solidJobsSource`), and `himalayas-sync.ts`, `polish-sync.ts`, `jobspy-sync.ts` are per family. A company list cannot be requested from the command line unless a script is added (not listed).

### N2. Panel request body limit
`server/api/sources/syncs/index.post.ts` limits the body to 8192 bytes (`limitedBytes(event, 8192)`). "Synchronizuj wszystkie" sends every enabled source id. Requirement rows give about 187 company lists plus 13 careers pages, remocate and 15 existing sources, about 215 ids at 23-35 bytes each, roughly 5-6 KB. It fits today, with little headroom (about 250-300 sources). The SD says "Nothing outside the Sources module changes" and does not mention the limit.

### N3. `plainDescription` decodes only six entities
`ad-projection.ts:36-56` decodes `&nbsp; &amp; &lt; &gt; &quot; &#39;` only; `<ul>`/`<ol>` have no line breaks. The SD (l.42) says "the projection turns it into plain text" with no caveat; `&rsquo;`, `&#x27;`, `&eacute;` and numeric entities from Workday, Teamtailor, Workable or Recruitee HTML stay literal in the plain text.

### N4. Registry is an import-time constant
`source-connectors.ts:15` builds `sourceConnectors` on import. SD verification for CL-AC01/CL-AC02 ("a list extended in the test by one entry") needs a factory taking the list of company sources. Operations already accept an injected `ConnectorProvider` (`request-sync.ts:50-53`, `read-sync-history.ts:86`), so this is feasible, but the SD does not say the connector factories and the registry take the list as a parameter.

### N5. Tracker consistency
`oferty-pracy-amk.1` BLOCKS `oferty-pracy-amk.16` (Konektor Jobvite, label `needs-info`, no SD/requirements section, not in the export), which `bd show` confirms exists; the epic's description still says tasks are "not yet prepared" and the epic carries `needs-info` while its children are `ready-for-agent`. No code impact, but the export is not the full set of tasks that depend on L1.

---

## Facts marked Observed or stated as current, verified against the code (no discrepancy)

- Registry built once at start, with one name per source, iterated by history, source health, panel request and schedule (`source-connectors.ts`, `read-sync-history.ts:35-53`, `read-source-health.ts:27-33`, `request-panel-syncs.ts:39-47`, `request-scheduled-syncs.ts:34-45`, `server/plugins/source-connectors.ts`).
- Polish and JobSpy portals use one factory with one instance per catalogue entry; SOLID.Jobs is the only connector with `scheduled: true` and `infersUnavailabilityFromAbsence: true`; Himalayas, JobSpy and Polish declare both false.
- Source name and the source name plus assessment decided by separate checks: `domain/source-names.ts` (SOLID.Jobs and Himalayas special names, JobSpy, Polish) and `ad-projection.ts:137-141` (JobSpy, Polish, Himalayas; SOLID.Jobs excluded).
- HTTP helper: per-attempt timeout, two retries by default, retries on network error, timeout, 429, 5xx, `Retry-After` honoured up to 60 s else `RetryDeferredError`, optional `maxBytes` giving a `ConnectorError`, other statuses returned (`http-request.ts`). Default timeout is 5 s and no default body limit, so the 30 s / 20 MB figures must be passed (the SD states them as settings, not as defaults).
- Stored field names used by the projection (`title`, `company`, `description`, `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `salaries`/`salary`, `skills`, `qualificationUnknown`, `sourceRecord`) and salary periods `Year/Month/Week/Day/Hour`, origin `employer`.
- No migration needed: `source text NOT NULL` in `source_scopes`, `source_ads` (`migrations/1770000000001_sources.cjs`), no CHECK on source names; the history filter splits ids by commas (`domain/sync-history.ts:47-53`).
- Run limits: queue `source-sync-run` has 3 attempts and `timeLimitSeconds: 3600` (`queues.json`); an attempt that finds the run in progress takes it over (`execute-sync-run.ts`); a complete run marks absent ads unavailable and stores the count in the same transaction (`execute-sync-run.ts:finish`, `mark-absent-ads-unavailable.ts`); a run that saved nothing and ended incomplete or with a connector error is `failed` (`domain/run-status.ts`).
- Panel request and "Synchronizuj wszystkie" (`request-panel-syncs.ts`, `domain/sync-requests-view.ts`), scope input ignored for non-Polish sources (`domain/panel-syncs.ts:23-27`), disabled sources cannot be requested (`SourceDisabledError`), disabled sources stay registered (D4).
- Links in the SD (`GLOSSARY.md`, `docs/adr/0003-...`, `modules/sources/README.md`, anchors `#cl` ... `#c3`) exist; the architecture rule "fixed list with two owners, cost 4" exists in `docs/architecture/moduly-i-zasady-kodu.md:42`. Ticket links (`requirements.md#..`, `solution-design.md#..`) all resolve to existing anchors.
- Diagnostics are free-form JSON shown as stored (`sync-history-view.ts:328-329`), so the proposed keys (received, rejected, duplicated, failed, skipped) need no schema change.
