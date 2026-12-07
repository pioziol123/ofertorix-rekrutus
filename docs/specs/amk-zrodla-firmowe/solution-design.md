# Company lists and other new sources — Solution design

Basis: [PRD](PRD.md) and [requirements](requirements.md). Concepts: [glossary](../../../GLOSSARY.md), [ADR 0003](../../adr/0003-zrodlo-to-strona-z-ogloszeniami.md). The rules of the [Sources module](../../../modules/sources/README.md) about syncs, scopes, completeness and availability bind every connector of this epic; this design adds to them and changes none.

Sections marked *Agreed* are constraints the implementation keeps. Sections marked *Observed* describe the code or the service as found on 2026-11-27 and guide the implementer.

<a id="cl"></a>

## Company list connectors

Covers the [company list rules](requirements.md#cl). Every connector task of the epic builds on this section; a service section states only its read, its field mapping and the cases this section leaves to it.

### Existing code the connectors build on (Observed)

- A source is known to the application as one registered connector instance with a stable name; the registry is built once when the server and the worker start, and every catalogue-wide read (history, source health, panel requests, schedule) iterates its names. The Polish portals already follow the pattern this task needs: one connector factory, one instance per entry of a catalogue held in the module's domain code.
- Each instance declares whether the schedule requests it, whether it infers unavailability from absence, and whether it is enabled. SOLID.Jobs is today the only source with both of the first two set.
- The display name of a source, and whether a read ad carries its source name and remote-work assessment, are decided today by checking the SOLID.Jobs/Himalayas special cases, the JobSpy catalogue and the Polish catalogue one by one, in the source-name lookup and in the ad projection.
- The shared HTTP helper for connectors gives per-attempt timeouts, retries of network errors, timeouts, 429 and 5xx (two retries by default, honouring `Retry-After` up to 60 s), and a body size limit; any other status is returned to the caller.
- Stored ad content uses the field names the projection reads: `title`, `company`, `description`, `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries`/`salary`, `skills`, `qualificationUnknown`, `sourceRecord`, keyed by `jobOfferKey`. Salary periods are written `Year`, `Month`, `Week`, `Day`, `Hour`.
- Source names are not constrained in the database; no migration is needed. The history filter of the page "Synchronizacje" separates source ids by commas, so an id holds no comma.

### Parts and what each owns (Agreed)

1. **The list of company sources** is domain data of the Sources module, held in code. It is the one owner of the source id, the company name, the service, the company's identifier on the service, the region or host and the enabled flag of every company list ([CL-R01](requirements.md#cl)). The display name `<company name> · <service display name>` is derived from it ([CL-R02](requirements.md#cl)); the service display name (e.g. "Lever") is held once per service. Task L1 introduces it; each later task adds its entries.
2. **One place that describes every catalogue source** answers, for any source id, its display name and whether its ads carry the source name and the remote-work assessment. The source-name lookup and the ad projection read it instead of checking each catalogue. Company lists enter it from the list of company sources, all with source name and assessment ([CL-R07](requirements.md#cl)); the existing sources keep their names and their present answer (the JobSpy portals, the Polish portals and Himalayas carry the source name and assessment, SOLID.Jobs does not). Task L1 introduces it.
3. **One connector per service** reads one company list of that service and translates it into stored ad content. One instance is registered per enabled or disabled entry of that service; the instance takes its id, enabled flag, company identifier, company name and region or host from the entry. Every company list instance declares that the schedule requests it and that it infers unavailability from absence ([CL-R05](requirements.md#cl), [CL-R06](requirements.md#cl)); they are properties of the connector, not of the entry.
4. **Shared decisions of every company list connector** (owner, 2026-12-03). Task L1 builds them once, and every later connector, remocate and each careers page connector uses them instead of building its own: the title rule of [entries that are not job ads](#cl) as one list of patterns; the decision whether a fetch is complete, taken over ads already translated into stored ad content ([completeness and failures](#cl)); and the read of ads one at a time for services that give an ad's content only in a separate read, where one failed read skips that ad, the others are stored, and the count of failed reads goes to the diagnostics. Each connector supplies to them what differs per service: where the identifier and the title come from, its own extra signals of an entry that is not a job ad (today only Recruitee's tag), joining entries of one job before the repeat check (Workable, Rippling), the read of one ad and what counts as its failure, and how an empty and a missing list are recognised.

Nothing outside the Sources module changes; the public read of ads keeps its contract.

### Flow (Agreed)

1. The panel of the page "Synchronizacje", the command line or the schedule requests a sync through the existing request operation. A company list instance ignores the request's scope input and returns fixed scope parameters: the company identifier, the region or host and an adapter version. Equal parameters give the same scope fingerprint, so every sync of a list is the same scope ([CL-R04](requirements.md#cl)).
2. The worker carries out the run through the existing job. The connector reads the whole list in the way its service section states and hands valid ads to the batch store; a connector that needs a separate read per ad hands them over in batches as they are read.
3. The connector returns complete or incomplete; the existing run ending marks absent ads unavailable only for a complete run, and records how many it marked.

The schedule requests all enabled company lists in the same pass; the worker runs them in parallel up to its pool size.

### Translation shared by every service (Agreed)

- `company` is the company name of the list's entry, whatever the service gives.
- Missing information is null or empty, never guessed; `experienceLevel` and `validTo` are filled only from a structured field of the service.
- Description HTML is stored as the service gives it, joined from its sections in the service's order with each section's heading as a heading line; the projection turns it into plain text.
- A salary is stored only from structured fields, with `origin` `employer`; periods use `Year`, `Month`, `Week`, `Day`, `Hour`, any other value giving null. A range with the minimum above the maximum is left out.
- `skills` and `qualificationUnknown` are empty: a company list sync applies no search criteria.
- The remote-work assessment of an ad of a company list reads the stored `title`, `description` and `isRemote`, never `sourceRecord`, because each service names its fields differently (owner, 2026-12-03). Part 2 gives this answer for every company list.

### Entries that are not job ads (Agreed)

One title rule, shared by every connector, decides [CL-R13](requirements.md#cl). The title is trimmed and matched case-insensitively against:

any of these alternatives (regular expressions):

- `\b(general|open|spontaneous|speculative|unsolicited)\s+(interest\s+|internship\s+)?applications?\b`
- `^\s*general\s+interest\s*$`
- `\btalents?\s+(pool|community|network|pipeline)\b`
- `\bexpression\s+of\s+interest\b`
- `\bfuture\s+(\w+\s+)?(opportunit\w*|openings)\b`
- `\bdon.?t\s+see\s+(your|a|the)\s+(role|position|job)`
- `\bcan.?t\s+find\s+(a|the|your)\s+(role|position|job)`
- `^\s*wild\s*card\s*$`
- `\bgeneral\s+inquir(y|ies)\b`
- `\bopen\s+call\b`
- `initiativbewerbung`
- `blindbewerbung`
- `candidature\s+spontan`

A matching entry is skipped before the completeness check and counted in the diagnostics as skipped, not rejected. Descriptions are not matched: the same phrases occur in real ads. Single words such as "general", "application", "talent" or "future" are never enough ("General Counsel", "Application Security Engineer", "Talent Acquisition Partner", "General Manager", "General Partner" are jobs). The rule was tested on about 9 000 titles of 2026-11-27 without a false match. Known misses accepted by the owner: Brilliant "Future Engineer" and Wildix "Join Wildix: Your Opportunity Awaits!". The Recruitee connector also skips an offer with a tag equal to "talentpool" after lowercasing and removing spaces and hyphens.

### Filters (Agreed)

A list's filter is part of its entry in the list of company sources and of its scope parameters. A service section names the filter of each list that has one; every other list has none. A filtered list's empty answer ends the fetch as incomplete with a reason saying the filter matched nothing ([CL-R09](requirements.md#cl)).

### Completeness and failures (Agreed)

- The fetch is complete when the service returned the whole list, every ad has a non-empty identifier and title, no identifier repeats, and every separate read of an ad succeeded ([CL-R08](requirements.md#cl)). A rejected ad, a duplicate or a failed separate read is skipped and counted, makes the fetch incomplete with a reason naming it, and leaves the other ads stored. Diagnostics record the numbers received, rejected, duplicated and failed.
- An empty list is a complete fetch with no ads for a list without a filter, and an incomplete fetch for a list with one ([CL-R09](requirements.md#cl)).
- A missing list ends the fetch with a connector error whose stored message says the list was not found ([CL-R10](requirements.md#cl)); the service section states how its missing list is recognised.
- Every request goes through the shared HTTP helper with a 30 s timeout per attempt, two retries and a 20 MB body limit ([CL-R11](requirements.md#cl)). A body over the limit, a `Retry-After` beyond the helper's limit, repeated network errors, or a list request answered with an unexpected status or shape end the fetch with a connector error, so the run fails when it stored nothing.

### Decisions

**D1. One list of company sources for every service.** Chosen: a single list whose entries name their service. Discarded: a separate catalogue per service, as the JobSpy and Polish portals have today. Reason: the source name and the remote-work assessment are today decided by checking every catalogue in turn in several places, so each new service would have to be added in each of them and could be missed (a fixed list with two owners, architecture rules, cost 4). Consequence accepted: the list of company sources and the description of catalogue sources (part 2) become the one place every later connector task extends.

**D2. The list is held in code.** Chosen: adding or withdrawing a company is a change to the list in the code. Discarded: adding companies from inside the application. Reason (owner): the application's view stays as it is for now. Consequence accepted: a new company needs a small code change and a deployment.

**D3. One request for the whole list where the service allows it.** Chosen: a single request without paging. Discarded: reading the list in pages. Reason: the list may change between pages, so an ad could be missed or read twice and a complete sync could not be stated honestly. Consequence accepted: the body size limit of 20 MB bounds the largest list. A service that offers no single request states its paging and how it keeps completeness in its section.

**D4. A withdrawn company is disabled, not removed.** Chosen: the entry stays with its enabled flag off. Discarded: removing the entry. Reason: after removal the history and the ads would show the raw id, e.g. `lever-1inch`, instead of the display name.

**D5. All company lists are scheduled in the same pass.** Chosen: the existing schedule requests every enabled company list at the schedule time. Discarded: spreading them over the day. Reason: the lists of this epic are short requests; spreading belongs to the epic `oferty-pracy-7un`.

### Situations per operation (Agreed)

- **Request of a sync, concurrent or repeated.** The existing rule holds: a list has at most one unfinished sync, and a request that meets it returns that sync.
- **Carrying out a sync, repeated delivery or a lost worker.** The existing rule holds: an attempt that finds its run in progress takes it over and keeps the ads stored before; three attempts in all.
- **Resource limit.** 30 s per request and 20 MB per response; nothing is stored from a response over the limit. A run's attempt keeps its existing one-hour limit, which bounds services with a separate read per ad.
- **Empty or malformed input.** As in Completeness and failures.
- **A list entry with a company identifier the service does not know**, or a wrong region or host: the missing-list outcome.

### Rollout

No migration. After deployment a task's lists appear on the page "Synchronizacje" and in "Synchronizuj wszystkie"; until a list's first complete sync the source warning lists it as never checked in full. The first scheduled sync stores every ad of each list as new.

### Verification of the company list criteria

| Criterion | Verification |
| --- | --- |
| CL-AC01, CL-AC02 | Unit tests over the registry built from the list of company sources, and one over a list extended in the test by one entry of the service. |
| CL-AC03, CL-AC05, CL-AC12 | Integration tests on a real database through the history read, the source health read, the panel request and the schedule request, with the service's fetch replaced by recorded responses. |
| CL-AC04, CL-AC06, CL-AC08, CL-AC09, CL-AC10 | Integration tests that carry out runs through the worker's job with recorded responses and read back ads, availability and the run's status and count. |
| CL-AC07 | A unit test reading a translated ad through the projection, with a recorded ad limited to the United States. |
| CL-AC11 | Unit tests of the connector with an injected fetch and a fake clock: two 503 retries, an oversized body and a timeout. |
| CL-AC13 | A unit test of the shared title rule over the titles CL-AC13 names, the skipped ones and the kept ones, and one test per connector that a recorded response with one such entry stores the other ads, counts the entry as skipped and gives a complete fetch. |

Recorded responses are trimmed copies of real answers of the service. The repository holds none yet: the implementing task records them from the live service, from its sandbox, which reaches the internet (checked on 2026-12-03), and keeps them with its tests. Where a response the task needs (an empty or a missing list, a refused key) cannot be produced, the task builds it from a recorded one as the service section describes and records that as an assumption. Their shape is the one in the service section.

<a id="rv"></a>

## RV. A change of an ad ignores the service's original record

Covers [RV](requirements.md#rv).

### Existing code (Observed)

The batch save upserts each ad, records its observation and compares the canonical hash of the whole stored ad content, `sourceRecord` included, with the `content_hash` of the ad's current revision, read after the row lock; a different hash adds a revision with the hash and the full content and makes it current. Match assessments are stale when the revision they assessed is no longer the ad's current revision.

### Contract (Agreed)

- **Change fingerprint.** The hash compared and stored as `content_hash` is the canonical hash of the stored ad content without its `sourceRecord` key. The revision's payload still holds the whole content, `sourceRecord` included.
- **Equal fingerprint.** No revision is added; the current revision, its payload included, stays unchanged. The observation is recorded and the run's counters count the ad as seen and no revision, as today.
- **Revisions stored before the task.** Their `content_hash` covers `sourceRecord`. When the new fingerprint differs from the stored `content_hash`, the save reads the current revision's payload and computes its fingerprint without `sourceRecord`; when that equals the new fingerprint, it replaces the current revision's `content_hash` with the new fingerprint and adds no revision; otherwise it adds a revision. Each ad is thus brought to the new fingerprint at its first sync, inside the batch's transaction, and no deployment step is needed.
- **History.** Revisions already stored are neither removed nor merged.

### Decisions

**D1. Stored fingerprints are corrected at an ad's first sync, not at deployment.** Chosen: the save corrects the fingerprint of the current revision when it first meets an ad stored before the task. Discarded: recomputing every stored fingerprint once at deployment. Reason: the canonical hash is computed in the application's code, so a deployment step would have to run that code over every stored ad before the worker starts; the correction at the first sync gives the owner the same result without that step, at the cost of one extra read of a payload per ad, once.

### Verification

| Criterion | Verification |
| --- | --- |
| RV-AC01, RV-AC02 | Integration tests on a real database through the batch save with two batches of one ad, reading back the ad's revisions and the run's counters. |
| RV-AC03 | An integration test that stores a revision whose `content_hash` covers `sourceRecord`, as before the task, with an assessment of it, then saves a batch with the same content and a changed record, then one with a changed description, reading back revisions and the assessment's stale flag through the public reads. |
| RV-AC04 | An integration test with two stored revisions differing only in `sourceRecord`, reading the version list after a save. |

<a id="l1"></a>

## L1. Lever and the list of company sources

Covers [L1](requirements.md#l1). Introduces parts 1 and 2 of [Company list connectors](#cl) and the Lever connector.

### Contract: the Lever read (Agreed, response shape Observed)

- **Request.** `GET https://api.lever.co/v0/postings/{company}?mode=json` for the US region, `https://api.eu.lever.co/v0/postings/{company}?mode=json` for the EU region, without `skip` or `limit`. The company identifier is URL-encoded as a path segment.
- **Missing list.** HTTP 404.
- **Body.** A JSON array of postings; anything else is an unexpected shape.
- **Posting fields used.** `id` (string), `text` (title), `hostedUrl`, `createdAt` (milliseconds since the epoch), `categories.commitment`, `categories.location`, `categories.allLocations` (array of strings), `workplaceType` (`remote`, `hybrid`, `onsite`, or absent/`unspecified`), `descriptionPlain`, `lists` (array of `{ text, content }`, `content` in HTML), `additionalPlain`, `salaryRange` (`{ min, max, currency, interval }`, optional).

### Contract: stored content of a Lever ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `hostedUrl`. |
| `title` | `text`. |
| `description` | `descriptionPlain`, then for each list its `text` as a heading line and its `content`, then `additionalPlain`; parts separated by a blank line, empty parts left out. |
| `locations` | `categories.allLocations`, or `[categories.location]` when the array is missing, empty values left out. |
| `isRemote`, `isHybrid` | `remote`: true, false. `hybrid`: false, true. `onsite`: false, false. Absent or `unspecified`: both null. |
| `contractTime` | `categories.commitment` as given, or null. |
| `validFrom` | `createdAt` as an ISO moment, or null when not a finite number. |
| `salaries` | From `salaryRange` when it has a numeric `min` or `max`: `from`, `to`, `currency`, `period` from `interval` (`per-year-salary` → `Year`, `per-month-salary` → `Month`, `per-week-salary` → `Week`, `per-day-wage` → `Day`, `per-hour-wage` → `Hour`). |

### Verification

| Criterion | Verification |
| --- | --- |
| L1-AC01 | A unit test over the source catalogue. |
| L1-AC02 | Unit tests of the translation over a recorded response covering each `workplaceType`, a salary range and its absence, read through the projection. |

<a id="as"></a>

## AS. Ashby

Covers [AS](requirements.md#as).

### Contract: the Ashby read (Agreed, response shape Observed)

- **Request.** `GET https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true`, one request for the whole list, no paging. The board name is the one in the entry, URL-encoded as a path segment (`Applied%20Compute`); Ashby ignores its case.
- **Source identifier.** `ashby-` + the board name lower-cased with each space replaced by `-` ([AS-R03](requirements.md#as)).
- **Missing list.** HTTP 404 with the plain-text body `Not Found`.
- **Body.** A JSON object with the array `jobs` (and `apiVersion`); anything else is an unexpected shape. An empty board (Raycast) answers an empty `jobs`. Largest body on 2026-11-27: Mistral AI, 267 jobs, 3.4 MB.
- **Job fields used.** `id` (UUID), `title`, `jobUrl`, `descriptionHtml` (one block), `location` (text), `secondaryLocations[].location`, `workplaceType` (`Remote`, `Hybrid`, `OnSite` or null), `employmentType` (`FullTime`, `PartTime`, `Contract`, `Intern`), `publishedAt` (ISO), `compensation.compensationTiers[].components[]` with `compensationType`, `interval`, `currencyCode`, `minValue`, `maxValue`.
- **Fields not used.** `isRemote` (true also for hybrid jobs), `descriptionPlain`, `address`, `department`, `team`, `isListed` (true on every job seen). Ashby gives no company name, seniority or expiry.

### Contract: stored content of an Ashby ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `jobUrl`. |
| `title` | `title`. |
| `description` | `descriptionHtml`. |
| `locations` | `location`, then each `secondaryLocations[].location`; empty and repeated values left out. |
| `isRemote`, `isHybrid` | `Remote`: true, false. `Hybrid`: false, true. `OnSite`: false, false. Null, absent or other: both null. |
| `contractTime` | `employmentType` as given, or null. |
| `experienceLevel`, `validTo` | null. |
| `validFrom` | `publishedAt` as an ISO moment, or null when not a valid date. |
| `salaries` | One per component with `compensationType` `Salary` and a numeric `minValue` or `maxValue`, over all tiers: `from` `minValue`, `to` `maxValue`, `currency` `currencyCode`, `period` from `interval` (`1 YEAR` → `Year`, `1 MONTH` → `Month`, `1 WEEK` → `Week`, `1 DAY` → `Day`, `1 HOUR` → `Hour`, any other value including `NONE` → null); identical ranges kept once. Other compensation types are not salary. |

### Completeness

Nothing beyond the [shared rule](#cl).

### Verification

| Criterion | Verification |
| --- | --- |
| AS-AC01 | A unit test over the source catalogue, including the identifiers of `Cyberhaven` and `Applied Compute`. |
| AS-AC02 | Unit tests of the translation over a recorded response covering each `workplaceType` (one `Hybrid` job with `isRemote` true), a salary tier with yearly and hourly components, an equity-only compensation and no compensation, read through the projection. |

<a id="gh"></a>

## GH. Greenhouse

Covers [GH](requirements.md#gh).

### Contract: the Greenhouse read (Agreed, response shape Observed)

- **Request.** `GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true&pay_transparency=true`, one request for the whole list, no paging; the board identifier is URL-encoded as a path segment. Every board, BVNK included, is read on this address (verified 2026-11-27; `boards-api.eu.greenhouse.io` does not resolve).
- **Missing list.** HTTP 404 with `{"status":404,"error":"Job not found"}`.
- **Body.** A JSON object with the array `jobs` and `meta.total` (equal to the number of jobs on every board seen); anything else is an unexpected shape. An empty board answers 200 `{"jobs":[],"meta":{"total":0}}` (Remote.com). Largest body on 2026-11-27: Cloudflare, 9.5 MB.
- **Job fields used.** `id` (post id), `title`, `absolute_url` (on many boards the company's own site), `content` (HTML escaped as HTML entities, one block), `location.name` (free text), `first_published` (ISO), `pay_input_ranges[]` with `min_cents`, `max_cents`, `currency_type`.
- **Fields not used.** `internal_job_id` (repeats across per-country posts, [GH-R03](requirements.md#gh)), `company_name` (may carry a trailing space or a suffix such as "- USA"), `offices[]`, `metadata[]` (each company's own fields, the only place of work mode, employment type or seniority), `departments[]`, `language`, `updated_at`, `application_deadline` (null on every post), the range's `title` and `blurb` (the only place of its period).

### Contract: stored content of a Greenhouse ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id` as text. |
| URL | `absolute_url`. |
| `title` | `title`. |
| `description` | `content` with HTML entities decoded once, giving the HTML. |
| `locations` | `[location.name]`, or empty when missing or blank. |
| `isRemote`, `isHybrid` | null, null. |
| `contractTime`, `experienceLevel`, `validTo` | null. |
| `validFrom` | `first_published` as an ISO moment, or null. |
| `salaries` | One per entry of `pay_input_ranges` with a numeric `min_cents` or `max_cents`: `from` `min_cents / 100`, `to` `max_cents / 100`, `currency` `currency_type`, `period` null. |

### Completeness

Nothing beyond the [shared rule](#cl). Posts of one job have distinct `id`s, so they are separate ads and never duplicates ([GH-R03](requirements.md#gh)).

### Verification

| Criterion | Verification |
| --- | --- |
| GH-AC01 | A unit test over the source catalogue, including BVNK's region. |
| GH-AC02 | Unit tests of the translation over a recorded response with an entity-escaped description, an `absolute_url` on the company's site, a post with two pay ranges, one with none, and a `company_name` with the suffix "- USA", read through the projection. |
| GH-AC03 | An integration test that carries out a run through the worker's job with a recorded response holding two posts sharing an `internal_job_id`. |

<a id="bh"></a>

## BH. BambooHR

Covers [BH](requirements.md#bh).

### Contract: the BambooHR read (Agreed, response shape Observed)

- **List request.** `GET https://{board}.bamboohr.com/careers/list` with `Accept: application/json`, one request, no paging. The board identifier is the host label.
- **Ad request.** `GET https://{board}.bamboohr.com/careers/{id}/detail`, one per ad of the list, sent one after another after the list was read; read ads are handed to the batch store in batches as they are read ([BH-R03](requirements.md#bh)).
- **Missing list.** HTTP 302 to `www.bamboohr.com` with an empty body. Redirects are not followed: a 3xx answer to the list request whose target is not on the board's own host is the missing list ([BH-R04](requirements.md#bh)); any other 3xx is an unexpected status.
- **List body.** `{ meta: { totalCount }, result: [] }`; anything else is an unexpected shape. An empty list answers 200 with `totalCount` 0 (Appewa). Largest list 4.5 KB.
- **Ad body.** `{ result: { jobOpening } }`. An unknown ad answers 404 with a JSON `not_found`. A non-200 answer after the helper's retries, or a body without `result.jobOpening`, is a failed read of that ad: the ad is skipped and counted as failed, and the fetch is incomplete. Largest ad 35.6 KB.
- **List fields used.** `id` (text), `jobOpeningName`, `employmentStatusLabel` (free text), `atsLocation` (`country`, `state`, `province`, `city`), `location` (`city`, `state`), `locationType` (`"1"` remote, `"0"` on site; no other value seen).
- **Ad fields used.** `jobOpening.description` (HTML), `jobOpening.jobOpeningShareUrl`, `jobOpening.datePosted` (`YYYY-MM-DD`), `jobOpening.minimumExperience` (`Entry-level`, `Mid-level`, `Experienced`, `Manager`, `Supervisor` or null).
- **Fields not used.** `isRemote` and `employmentType` of the list (null on every ad), `departmentLabel`, `compensation` (null on every ad), `jobOpeningStatus`. The company-information read is not used: the company name comes from the entry.

### Contract: stored content of a BambooHR ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | List `id`. |
| URL | `jobOpeningShareUrl`. |
| `title` | `jobOpeningName`. |
| `description` | `description` of the ad read. |
| `locations` | One value: `atsLocation.city`, `atsLocation.state` or else `atsLocation.province`, and `atsLocation.country`, joined by ", " with empty parts left out; when all are empty, `location.city` and `location.state` the same way; empty when nothing remains. |
| `isRemote`, `isHybrid` | `locationType` `"1"`: true, false. `"0"`: false, false. Any other value: both null. |
| `contractTime` | `employmentStatusLabel` as given, or null. |
| `experienceLevel` | `minimumExperience` as given, or null. |
| `validFrom` | `datePosted` as the start of that day in UTC, or null. |
| `validTo`, `salaries` | null, empty. |

### Completeness

Beyond the [shared rule](#cl): every ad read must succeed. The list is checked first (identifier, title, repeats); only valid list entries are read. Reads run one at a time; at 30 s per request, Wildix's 14 requests stay far inside the run's one-hour limit.

### Verification

| Criterion | Verification |
| --- | --- |
| BH-AC01 | A unit test over the source catalogue. |
| BH-AC02 | Unit tests of the translation over a recorded list and recorded ad reads covering `locationType` `"1"`, `"0"` and absent, and `minimumExperience` given and null, read through the projection. |
| BH-AC03 | An integration test that carries out a run through the worker's job with an injected fetch recording the requests sent. |

<a id="tt"></a>

## TT. Teamtailor

Covers [TT](requirements.md#tt).

### Contract: the Teamtailor read (Agreed, response shape Observed)

- **Request.** `GET https://{host}/jobs.rss?per_page=1000&offset={n}`, `n` starting at 0 and growing by the number of items read. The host comes from the entry; no other parameter is sent.
- **Paging.** Teamtailor gives no total and no order; without `per_page` it caps the answer at 100 items. Reading stops at the first page with fewer than 1000 items. Every list of 2026-11-27 fits one page (largest TecAlliance, 17 items, 128 KB). A `guid` seen on an earlier page is a duplicate under [Completeness and failures](#cl).
- **Missing list.** HTTP 404 (an HTML page).
- **Empty list.** HTTP 200 with an RSS channel without `item`.
- **Body.** RSS 2.0 XML with a `channel`; anything else is an unexpected shape.
- **Item fields used.** `guid` (UUID), `title`, `link` (ad page), `description` (HTML, entity-escaped inside the XML), `pubDate` (RFC 822), `remoteStatus` (`none`, `onsite`, `hybrid`, `fully`), `tt:locations/tt:location[]` with `tt:name`, `tt:city`, `tt:country`. `tt:department` and `tt:role` stay only in `sourceRecord`. The channel title (company name) is not used.

### Contract: stored content of a Teamtailor ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `guid`. |
| URL | `link`. |
| `title` | `title`. |
| `description` | `description` after XML unescaping, i.e. the HTML Teamtailor gives. |
| `locations` | For each `tt:location`: `tt:name`, or `tt:city` and `tt:country` joined with ", " when the name is empty; empty values left out. |
| `isRemote`, `isHybrid` | `fully`: true, false. `hybrid`: false, true. `onsite`: false, false. `none`, absent or any other value: both null. |
| `validFrom` | `pubDate` as an ISO moment, or null when it does not parse. |
| `contractTime`, `experienceLevel`, `validTo` | null. |
| `salaries` | empty. |

### Completeness

Beyond the [shared rule](#cl): the list is whole only when the last page read is shorter than 1000 items; a `guid` repeated on a later page is skipped as a duplicate and makes the fetch incomplete ([TT-R03](requirements.md#tt)).

### Verification

| Criterion | Verification |
| --- | --- |
| TT-AC01 | A unit test over the source catalogue. |
| TT-AC02 | Unit tests of the translation over a recorded feed covering each `remoteStatus`, read through the projection. |
| TT-AC03 | Unit tests of the connector with an injected fetch answering two pages, once with distinct `guid`s and once with a `guid` repeated on the second page. |

<a id="wk"></a>

## WK. Workable

Covers [WK](requirements.md#wk).

### Contract: the Workable read (Agreed, response shape Observed)

- **Request.** `GET https://apply.workable.com/api/v1/widget/accounts/{board}?details=true`, one request for the whole list, no paging; the board identifier is URL-encoded as a path segment. Without `details=true` the jobs carry no description. The paged v3 read and the per-job v2 read are not used.
- **Pacing.** The worker process keeps one gate for Workable: a request starts after a pause drawn at random between 4 and 10 s since the previous Workable request started (owner, 2026-12-03); a waiting request holds its run, not the worker's other runs ([WK-R04](requirements.md#wk)). A 429 is retried by the shared HTTP helper, honouring `Retry-After`.
- **Missing list.** HTTP 404 with the plain-text body `Not Found`.
- **Body.** A JSON object `{ name, description, jobs: [] }`; anything else is an unexpected shape. An empty list answers 200 with an empty `jobs` (Infiterra, Doist). Largest body 101 KB.
- **Job fields used.** `shortcode` (job identifier), `title`, `url` (`apply.workable.com/j/{shortcode}`), `description` (HTML, includes the requirements), `city`, `state`, `country`, `telecommuting` (boolean), `employment_type` (`Full-time`, `Contract`, `Other` or empty), `experience` (e.g. `Mid-Senior level`), `published_on` (a date).
- **Fields not used.** The account `name` and `description`, `locations[]` (each row's own fields are used instead), `department`. Workable gives no salary or expiry.

### Contract: stored content of a Workable ad (Agreed)

Rows are grouped by `shortcode` before validation; each group is one ad built from its first row, with the locations of all rows ([WK-R03](requirements.md#wk)).

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `shortcode`. |
| URL | `url`. |
| `title` | `title`. |
| `description` | `description`. |
| `locations` | For each row, `city`, `state` and `country` joined by ", " with empty parts left out; empty and repeated values left out. |
| `isRemote`, `isHybrid` | `telecommuting` true: true, false. Otherwise both null. |
| `contractTime` | `employment_type`, or null when empty. |
| `experienceLevel` | `experience`, or null when empty. |
| `validFrom` | `published_on` as the start of that day in UTC, or null. |
| `validTo`, `salaries` | null, empty. |

### Completeness

Beyond the [shared rule](#cl): rows sharing a `shortcode` are merged, not counted as duplicates. A row without `shortcode` or `title` is rejected.

### Verification

| Criterion | Verification |
| --- | --- |
| WK-AC01 | A unit test over the source catalogue. |
| WK-AC02 | Unit tests of the translation over a recorded response with `telecommuting` true and false and an empty `employment_type`, read through the projection. |
| WK-AC03 | An integration test that carries out a run through the worker's job with BrandBastion's recorded response (one job in six rows), trimmed to three rows. |
| WK-AC04 | A unit test with an injected fetch and a fake clock running two Workable fetches at once and recording the start time of each request. |

<a id="rc"></a>

## RC. Recruitee

Covers [RC](requirements.md#rc).

### Contract: the Recruitee read (Agreed, response shape Observed)

- **Request.** `GET https://{host}/api/offers/`, one request for the whole list, no paging. The host is the entry's host; the company identifier is used only in the source identifier.
- **Missing list.** HTTP 404 with `{"error":"Not Found"}`.
- **Body.** A JSON object with the array `offers`; anything else is an unexpected shape. An empty list answers 200 with an empty `offers` (Wallarm). Largest body 265 KB.
- **Offer fields used.** `id` (integer), `title`, `careers_url`, `description` (HTML), `requirements` (HTML), `location`, `locations[]`, `remote`, `hybrid`, `on_site` (booleans), `employment_type_code` (e.g. `fulltime_permanent`, `contract`), `salary` (`min`, `max`, `period` `year` or `month`, `currency`, values as text), `experience_code`, `published_at` (`YYYY-MM-DD HH:MM:SS UTC`), `close_at` (null on every offer seen), `tags`.
- **Fields not used.** `company_name`, `city`, `country`, `min_hours_per_week`, `max_hours_per_week`, `department`, `status` (`published` on every offer seen).
- **Not a job ad.** Besides the shared title rule, an offer with a tag equal to `talentpool` after lowercasing and removing spaces and hyphens is skipped and counted as skipped ([RC-R03](requirements.md#rc)).

### Contract: stored content of a Recruitee ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id` as text. |
| URL | `careers_url`. |
| `title` | `title`. |
| `description` | `description`, then the heading line "Requirements" and `requirements`; parts separated by a blank line, empty parts left out. |
| `locations` | `[location]`, empty when blank. Open: the research did not record the shape of a `locations[]` entry; if the recorded response shows one text per location, those texts replace `[location]`. Blocks nothing. |
| `isRemote`, `isHybrid` | When any of `remote`, `hybrid`, `on_site` is true: `isRemote` = `remote`, `isHybrid` = `hybrid`. Otherwise both null. |
| `contractTime` | `employment_type_code` as given, or null. |
| `experienceLevel` | `experience_code` as given, or null. |
| `validFrom` | `published_at` as an ISO moment, or null. |
| `validTo` | `close_at` as an ISO moment when given, or null. |
| `salaries` | When `salary.min` or `salary.max` parses as a number: `from`, `to` as numbers, `currency`, `period` from `period` (`year` → `Year`, `month` → `Month`, other → null). |

### Completeness

Nothing beyond the [shared rule](#cl); offers skipped for their tag do not make the fetch incomplete.

### Verification

| Criterion | Verification |
| --- | --- |
| RC-AC01 | A unit test over the source catalogue, including each entry's host. |
| RC-AC02 | Unit tests of the translation over a recorded response covering each work-mode flag and none, a salary given as text numbers and none, and a `close_at` given and null, read through the projection. |
| RC-AC03 | An integration test that carries out a run through the worker's job with Red Sky's recorded response trimmed to one real ad and two tagged offers. |

<a id="wd"></a>

## WD. Workday

Covers [WD](requirements.md#wd).

### Contract: the Workday read (Agreed, response shape Observed)

- **Entry.** Company identifier (the Workday tenant, e.g. `zendesk`), host label (`zendesk.wd1`), site (`zendesk`), and for Zendesk the filter `{"jobFamilyGroup":["5c7e2781e58b013cfae0600047618a63","1815d3ad6904104bcf0cc0ab3f006a3b"]}` (Engineering and Information Technology Group). The filter is part of the scope parameters.
- **List request.** `POST https://{tenant}.{wdN}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` with the JSON body `{"limit":20,"offset":N,"searchText":"","appliedFacets":{...}}`, `appliedFacets` empty for a list without a filter. `limit` above 20 is answered 400. `searchText` is never used (it searches descriptions).
- **Paging.** `total` is given only on the page at `offset` 0 (later pages give 0). Pages are read at `offset` 0, 20, 40, … while fewer than `total` distinct `externalPath` values have been read. Past the end Workday answers the first page again, so `total` is the only stop. A page with no `jobPostings` before `total` is reached ends the reading and makes the fetch incomplete.
- **Ad read.** `GET https://{tenant}.{wdN}.myworkdayjobs.com/wday/cxs/{tenant}/{site}{externalPath}` → `jobPostingInfo`. Ads whose list `title` matches the shared title rule are skipped before this read. Missing ad: HTTP 404 with `errorCode` `S21`, which counts as a failed separate read.
- **Missing list.** HTTP 404 with `errorCode` `S21` (unknown site) or HTTP 422 (unknown tenant) on the list request ([WD-R06](requirements.md#wd)).
- **Empty list.** `total` 0 and no `jobPostings`. For Zendesk's filtered list this is the incomplete outcome of [Filters](#cl).
- **Body.** List: a JSON object with `total` and the array `jobPostings`; ad: a JSON object with `jobPostingInfo`. Anything else is an unexpected shape.
- **Fields used.** List: `title`, `externalPath`. Ad: `id`, `title`, `jobDescription` (HTML), `externalUrl`, `location`, `additionalLocations[]`, `remoteType`, `timeType`, `startDate` (`YYYY-MM-DD`), `endDate` (rare, 1 of 130). Not used: `postedOn` (relative text), `bulletFields`, `jobReqId`, `country`, `hiringOrganization.name` (legal entity).

### Contract: stored content of a Workday ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `jobPostingInfo.id` (Proposed: stable when the title, and with it `externalPath`, changes). |
| URL | `externalUrl`. |
| `title` | `jobPostingInfo.title`. |
| `description` | `jobDescription`. |
| `locations` | `location`, then each of `additionalLocations`; empty and repeated values left out. |
| `isRemote`, `isHybrid` | `Remote`: true, false. `Hybrid`: false, true. `In Office`: false, false. `Fully Flexible` (Zendesk): true, false (owner, 2026-11-27: remote work). Absent or any other label: both null. |
| `contractTime` | `timeType` as given, or null. |
| `validFrom` | `startDate` as a date, or null. |
| `validTo` | `endDate` as a date when given, otherwise null. |
| `experienceLevel` | null. |
| `salaries` | empty. |

### Completeness

Beyond the [shared rule](#cl): the list is whole only when `total` distinct ads were read; an `externalPath` repeated on a later page is skipped as a duplicate and makes the fetch incomplete; a failed ad read skips that ad and makes the fetch incomplete. Ads are handed to the batch store in batches as their reads succeed. Request counts on 2026-11-27: Zendesk 1 + 10, Semrush 1 + 6, Postman 3 + 47, far inside the run attempt's one-hour limit at 30 s per request.

### Verification

| Criterion | Verification |
| --- | --- |
| WD-AC01 | A unit test over the source catalogue, including Zendesk's filter. |
| WD-AC02 | Unit tests of the translation over recorded ad reads covering each `remoteType` label of Zendesk and Semrush (`Fully Flexible` giving remote) and its absence, with and without `endDate`, read through the projection. |
| WD-AC03 | A unit test of the connector with an injected fetch asserting the request body for Zendesk under the scope PHP · senior and no scope, and for Semrush. |
| WD-AC04 | Unit tests of the connector with an injected fetch answering 20 + 20 + 5 jobs with `total` 45 on the first page and the first page again at `offset` 60, and a variant repeating an `externalPath`. |
| WD-AC05 | An integration test carrying out runs through the worker's job with a recorded 404 `S21` and a recorded 422 list answer. |

<a id="rp"></a>

## RP. Rippling ATS

Covers [RP](requirements.md#rp).

### Contract: the Rippling read (Agreed, response shape Observed)

- **List request.** `GET https://api.rippling.com/platform/api/ats/v2/board/{board}/jobs?pageSize=1000`, the board identifier URL-encoded as a path segment.
- **Paging.** The body gives `page`, `pageSize`, `totalItems`, `totalPages`. The first answer's `totalPages` and `totalItems` are kept; pages 2 to `totalPages` are requested in turn with the same `pageSize` and a `page` parameter, and a page past the end answers with an empty `items` (Observed). Every list of 2026-11-27 fits one page, so the numbering of `page` (whether the first page is 1) is checked against a recorded answer by the implementing task ([RP-R05](requirements.md#rp)).
- **Ad read.** `GET https://api.rippling.com/platform/api/ats/v2/board/{board}/jobs/{id}`, once per distinct `id`. Entries whose `name` matches the shared title rule are skipped before this read. A failed read counts as a failed separate read.
- **Missing list.** HTTP 404 with `{"error_code":"RESOURCE_NOT_FOUND","message":"Job Board not found"}`.
- **Empty list.** HTTP 200 with an empty `items`.
- **Body.** List: a JSON object with the array `items`; ad: a JSON object. Anything else is an unexpected shape.
- **Fields used.** List items: `id` (UUID), `name` (may end in spaces), `url` (`https://ats.rippling.com/{board}/jobs/{id}`), `locations[]` with `name`, `workplaceType` (`ON_SITE`, `HYBRID`, `REMOTE`). Ad: `description.company`, `description.role` (HTML), `employmentType.label` (`SALARIED_FT`, `HOURLY_FT`, `CONTRACTOR`, `TEMP`), `createdOn` (ISO), `payRangeDetails[]` with `currency`, `frequency`, `rangeStart`, `rangeEnd`. Not used: `department`, `language`, `workLocations`, `companyName`.

### Contract: stored content of a Rippling ad (Agreed)

List items with the same `id` are merged into one ad before the completeness check; they are not duplicates ([RP-R03](requirements.md#rp)).

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `url`. |
| `title` | `name` trimmed. |
| `description` | `description.company`, then `description.role`, separated by a blank line, empty parts left out. |
| `locations` | `locations[].name` of every item of the job, empty and repeated values left out. |
| `isRemote`, `isHybrid` | From the `workplaceType` values of the job's locations ([RP-R02](requirements.md#rp)): `isRemote` true when any is `REMOTE`, `isHybrid` true when any is `HYBRID`, each false otherwise; both null when no location gives a value. |
| `contractTime` | `employmentType.label`: `SALARIED_FT` and `HOURLY_FT` → "Full-time", `CONTRACTOR` → "Contractor", `TEMP` → "Temporary", any other value as given (Proposed). |
| `validFrom` | `createdOn` as an ISO moment, or null. |
| `salaries` | One per `payRangeDetails` entry with a numeric `rangeStart` or `rangeEnd`: `from`, `to`, `currency`, `period` from `frequency` (`YEAR` → `Year`, `MONTH` → `Month`, `WEEK` → `Week`, `DAY` → `Day`, `HOUR` → `Hour`, other → null; only `YEAR` was seen); identical ranges kept once. |
| `experienceLevel`, `validTo` | null. |

### Completeness

Beyond the [shared rule](#cl): a failed ad read skips that ad and makes the fetch incomplete; a failed page, or a number of list items read across all pages other than the first answer's `totalItems`, makes it incomplete and keeps the ads already read. Request counts on 2026-11-27: at most 1 + 12 (Chess.com).

### Verification

| Criterion | Verification |
| --- | --- |
| RP-AC01 | A unit test over the source catalogue. |
| RP-AC02 | Unit tests of the translation over recorded list items and ad reads covering each `workplaceType`, a job with mixed values, each `employmentType.label` and a pay range and its absence, read through the projection. |
| RP-AC03 | A unit test of the connector with an injected fetch: two items with one `id` in two locations, asserting one ad read and one stored ad. |
| RP-AC04 | Unit tests of the connector with an injected fetch answering `totalPages` 2: both pages answered (one ad per page stored, fetch complete), and the second page failing (the first page's ad stored, fetch incomplete). |

<a id="jz"></a>

## JZ. JazzHR

Covers [JZ](requirements.md#jz).

### Contract: the JazzHR read (Agreed, page shape Observed)

- **List request.** `GET https://{board}.applytojob.com/apply`, redirects not followed. One HTML page holds every ad; no paging.
- **List items.** Each `li.list-group-item` holds the title, a link `/apply/{id}/{slug}` (`id` 10 characters), the location and the department.
- **Ad read.** `GET https://{board}.applytojob.com/apply/{id}/{slug}` per ad, redirects not followed. Items whose title matches the shared title rule are skipped before this read. Any answer other than 200 with the fields below (an unknown ad answers 410) counts as a failed separate read.
- **Ad fields used.** `.job-header h2` (title), `div[title=Location]`, `#resumator-job-employment` (e.g. "Full Time"), `#resumator-job-experience`, `#job-description` (HTML). No date, no salary and no `JobPosting` structured data; `div[title=Department]` and the `Organization` block are not used.
- **Missing list.** HTTP 302 to `info.jazzhr.com/job-seekers.html` (any redirect off the board's host).
- **Empty list.** Not observed. Proposed: a list page whose job list holds no `li.list-group-item`. A 200 page without the job list at all is an unexpected shape.

### Contract: stored content of a JazzHR ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | The `id` from the ad link. |
| URL | `https://{board}.applytojob.com/apply/{id}/{slug}`. |
| `title` | `.job-header h2` text, trimmed; the list title when the ad page has none. |
| `description` | `#job-description` HTML. |
| `locations` | `div[title=Location]` text, or empty. |
| `isRemote`, `isHybrid` | null. |
| `contractTime` | `#resumator-job-employment` text, or null. |
| `experienceLevel` | `#resumator-job-experience` text, or null. |
| `validFrom`, `validTo` | null. |
| `salaries` | empty. |

`sourceRecord` keeps the list item's and the ad page's extracted fields (title and description for the remote-work assessment), not the raw HTML.

### Completeness

Beyond the [shared rule](#cl): a failed ad read skips that ad and makes the fetch incomplete. Request counts on 2026-11-27: at most 1 + 29 (Codekeeper).

### Verification

| Criterion | Verification |
| --- | --- |
| JZ-AC01 | A unit test over the source catalogue. |
| JZ-AC02 | Unit tests of the translation over a recorded list page and recorded ad pages, one with and one without the experience field, read through the projection. |

<a id="bz"></a>

## BZ. Breezy HR

Covers [BZ](requirements.md#bz).

### Contract: the Breezy HR read (Agreed, response shape Observed)

- **List request.** `GET https://{board}.breezy.hr/json`, one request, no paging. The board identifier is the host label.
- **Ad page request.** `GET` of the ad's `url` (`https://{board}.breezy.hr/p/{friendly_id}`), one per ad of the list, sent one after another after the list was read; read ads are handed to the batch store in batches as they are read ([BZ-R03](requirements.md#bz)). A page URL on another host is a failed read.
- **Missing list.** HTTP 404 with an HTML page.
- **List body.** A bare JSON array; anything else is an unexpected shape. An empty list is assumed to be `[]` (not observed).
- **Ad page body.** HTML; the description is the inner HTML of the element `div.description`. A non-200 answer after the helper's retries, or a page without that element or with it empty, is a failed read of that ad: the ad is skipped and counted as failed, and the fetch is incomplete. The page has no JSON-LD.
- **List fields used.** `id`, `name` (title), `url`, `locations[]` with `city`, `state`, `country.name`, `primary`, `remote_details.value` (`remote`, `remote-location`, `hybrid`), `type.name` (e.g. "Full-Time"), `published_date` (ISO).
- **Fields not used.** `salary` (text, empty on every ad), `location`, `department`, `company.name`, `type.id`, `is_remote` (`remote_details` is used instead).

### Contract: stored content of a Breezy HR ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `url`. |
| `title` | `name`. |
| `description` | The page's `div.description` inner HTML. |
| `locations` | For each entry of `locations[]`, `city`, `state` and `country.name` joined by ", " with empty parts left out; empty and repeated values left out. |
| `isRemote`, `isHybrid` | From the `primary` location, or the first one when none is primary: `remote_details.value` `remote` or `remote-location`: true, false. `hybrid`: false, true. Anything else or absent: both null. |
| `contractTime` | `type.name`, or null. |
| `validFrom` | `published_date` as an ISO moment, or null. |
| `experienceLevel`, `validTo`, `salaries` | null, null, empty. |

### Completeness

Beyond the [shared rule](#cl): every page read must succeed and yield a description. The list is checked first (identifier, title, repeats); only valid list entries are read. Reads run one at a time; Social Discovery Group's 26 requests stay far inside the run's one-hour limit.

### Verification

| Criterion | Verification |
| --- | --- |
| BZ-AC01 | A unit test over the source catalogue. |
| BZ-AC02 | Unit tests of the translation over a recorded list and recorded ad pages covering `remote`, `remote-location`, `hybrid` and no `remote_details`, read through the projection. |
| BZ-AC03 | An integration test that carries out a run through the worker's job with an injected fetch recording the requests sent, once with three good pages and once with one page lacking `div.description`. |

<a id="ps"></a>

## PS. Personio

Covers [PS](requirements.md#ps).

### Contract: the Personio read (Agreed, response shape Observed)

- **Request.** `GET https://{board}.jobs.personio.de/xml`, one request for the whole list with descriptions, no paging and no total. No `language` parameter: `?language=de` drops the descriptions. Personio ignores filter parameters.
- **Missing list.** HTTP 404 with an HTML page.
- **Body.** XML (`text/xml`) with the root `workzag-jobs` and one `position` element per ad; a body that is not well-formed XML or has another root is an unexpected shape. An empty list is assumed to be `workzag-jobs` with no `position` (not observed). Body on 2026-11-27: 154 KB.
- **Position fields used.** `id`, `name` (title), `jobDescriptions/jobDescription[]` with `name` and `value` (HTML in CDATA), `office`, `additionalOffices/office[]`, `employmentType` (e.g. `permanent`), `schedule` (e.g. `full-time`), `seniority` (`experienced`, `entry-level`), `createdAt` (ISO), `salaryInformation` with `min`, optional `max`, `currencyCode`, `type` (`yearly` on every ad seen).
- **Fields not used.** `subcompany` (a legal entity, on 4 of 17), `yearsOfExperience`, `keywords`, `department`. Personio gives no ad URL, work mode, company name or expiry.

### Contract: stored content of a Personio ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `https://{board}.jobs.personio.de/job/{id}`. |
| `title` | `name`. |
| `description` | For each `jobDescription` in order, its `name` as a heading line and its `value`; parts separated by a blank line, empty parts left out. |
| `locations` | `office`, then each `additionalOffices/office`; empty and repeated values left out. |
| `isRemote`, `isHybrid` | null, null. |
| `contractTime` | `schedule` and `employmentType` joined by ", ", empty parts left out, or null. |
| `experienceLevel` | `seniority` as given, or null. |
| `validFrom` | `createdAt` as an ISO moment, or null. |
| `validTo` | null. |
| `salaries` | When `salaryInformation` has a numeric `min` or `max`: `from`, `to`, `currency` `currencyCode`, `period` from `type` (`yearly` → `Year`; `monthly` → `Month`, `weekly` → `Week`, `daily` → `Day`, `hourly` → `Hour` (Proposed, not seen); other → null). |

### Completeness

Nothing beyond the [shared rule](#cl).

### Verification

| Criterion | Verification |
| --- | --- |
| PS-AC01 | A unit test over the source catalogue. |
| PS-AC02 | Unit tests of the translation over Vivid Money's recorded response trimmed to ads with several description sections, additional offices, a salary with both ends, one with a minimum only and one without salary, read through the projection. |

<a id="cm"></a>

## CM. Comeet

Covers [CM](requirements.md#cm).

### Contract: the Comeet read (Agreed, response shape Observed)

- **Entry.** Company identifier (Comeet slug), Comeet company UID and the address of the company's careers page that carries the widget token: Muse Group `musegroup`, `FA.001`, `https://www.mu.se/vacancies`; SuperPlay `superplay`, `28.003`, `https://superplay.co/careers/`; Chaos Labs `chaoslabs`, `E8.007`, `https://chaoslabs.xyz/careers`. The entry holds no token.
- **Token read (owner, 2026-11-27).** Each fetch first sends `GET` to the entry's careers page through the shared HTTP helper and takes the widget token from the Comeet widget embedded in it; the exact place of the token in each page is fixed from the recorded pages. Discarded: holding the token in the entry ([CM-R03](requirements.md#cm)). Consequence accepted: every sync makes one more request, to a page that is not the source; a rotated key is picked up at the next sync without a code change.
- **Key not read.** A careers page answered with a non-200 status after the helper's retries, or one in which no token is found, ends the fetch with a connector error whose stored message says the key could not be read; no request is sent to Comeet, so the run stores nothing and the known ads keep their availability.
- **Chaos Labs without ads (owner, 2026-12-05).** Chaos Labs' recorded page carries the token only in the Comeet address of each listed ad, so a page listing no ad gives no token and takes the key-not-read path above ([CM-R04](requirements.md#cm)). The connector does not treat that page as an empty list. Discarded: reading the page's own ad list as an empty list (a second, fragile read of ads from a page that is not the source, against [CM-R03](requirements.md#cm)); a fallback token in the entry (discarded above); removing or disabling the Chaos Labs entry. Consequence accepted: while Chaos Labs has no openings every sync of its list fails, and its closed ads stay available until it lists an ad again.
- **Token secrecy.** The token is not part of the scope parameters and is never written to the run's message, its diagnostics, an error's text or `sourceRecord`; a message built from a failed Comeet request names the company UID, not the request address with its token.
- **Request.** `GET https://www.comeet.co/careers-api/2.0/company/{uid}/positions?token={token}` with the token read in the same fetch, one request for the whole list, no paging, no filter.
- **Missing list, refused key, empty list.** Not recorded (Open). Proposed: HTTP 200 with an empty array is an empty list; HTTP 401, 403 or 404 is the missing-list outcome, with a message saying the list was not found or the key was refused; any other status or shape is an unexpected answer.
- **Body.** A JSON array of positions; anything else is an unexpected shape.
- **Position fields used.** `uid`, `name`, `url_active_page` (ad on the company's page), `url_comeet_hosted_page`, `custom_fields.details[]` with `name`, `value` (HTML), `order`, `location` with `name`, `city`, `country`, `is_remote`, `workplace_type` (`Remote`, `Hybrid`, `On-site`), `employment_type`, `experience_level`. Not used: `time_updated` (last change, not publication), `department`, `company_name`. Field names are those seen in Comeet's hosted page data of 2026-11-27; the recorded keyed response confirms them.

### Contract: stored content of a Comeet ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `uid`. |
| URL | `url_active_page`, or `url_comeet_hosted_page` when it is empty. |
| `title` | `name`. |
| `description` | `custom_fields.details` sorted by `order`, each `name` as a heading line followed by its `value`; empty parts left out. |
| `locations` | `location.name`, or `location.city` and `location.country` joined with ", " when the name is empty. |
| `isRemote`, `isHybrid` | `Remote`: true, false. `Hybrid`: false, true. `On-site`: false, false. Absent or other: true, false when `location.is_remote` is true, otherwise both null. |
| `contractTime` | `employment_type` as given, or null. |
| `experienceLevel` | `experience_level` as given, or null. |
| `validFrom`, `validTo` | null. |
| `salaries` | empty. |

### Completeness

The [shared rule](#cl), except that a Chaos Labs page listing no ad gives a failed run, not an empty list ([CM-R04](requirements.md#cm)).

### Verification

| Criterion | Verification |
| --- | --- |
| CM-AC01 | A unit test over the source catalogue, including Chaos Labs. |
| CM-AC02 | Unit tests of the translation over a recorded keyed response covering each `workplace_type`, an empty `url_active_page` and several `details` out of order, read through the projection. |
| CM-AC03 | A unit test over the source catalogue asserting no entry holds a token, and a unit test of the connector with an injected fetch answering the recorded careers page and then Comeet, asserting the page is read first, the UID and the token read from that page are in the Comeet request, and a 401 answer's stored message and diagnostics do not contain the token. |
| CM-AC04 | An integration test that carries out a run through the worker's job with a recorded careers page stripped of its widget token, asserting the failed run's message, that no Comeet request was sent and that the stored ads stay available; and the same for Chaos Labs' recorded page with every listed ad removed from its page data. |

<a id="pp"></a>

## PP. Pinpoint

Covers [PP](requirements.md#pp).

### Contract: the Pinpoint read (Agreed, response shape Observed)

- **Request.** `GET https://{board}.pinpointhq.com/postings.json`, one request for the whole list with descriptions, no paging, no filter. Not the jobs list, which lists jobs, not postings, and misses some.
- **Missing list.** HTTP 404 (an HTML page).
- **Empty list.** Not observed. Proposed: HTTP 200 with an empty `data`.
- **Body.** A JSON object with the array `data`; anything else is an unexpected shape.
- **Posting fields used.** `id` (numeric string), `title`, `url` (`/en/postings/{uuid}`, made absolute on the board's host when relative), `description`, `key_responsibilities` with `key_responsibilities_header`, `skills_knowledge_expertise` with `skills_knowledge_expertise_header`, `benefits` with `benefits_header` (HTML), `location.name`, `workplace_type` (`onsite`, `remote`, `hybrid`), `employment_type_text`, `compensation_minimum`, `compensation_maximum`, `compensation_currency`, `compensation_frequency`, `compensation_visible`, `deadline_at`. Not used: `job` (its `id` groups postings of one job), `employment_type`. No publication date (only in the ad page's structured data, not read) and no company name.

### Contract: stored content of a Pinpoint ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `url` (absolute). |
| `title` | `title`. |
| `description` | `description`, then each of key responsibilities, skills and benefits with its `_header` as a heading line; empty parts left out. |
| `locations` | `[location.name]`, or empty. |
| `isRemote`, `isHybrid` | `remote`: true, false. `hybrid`: false, true. `onsite`: false, false. Absent or other: both null. |
| `contractTime` | `employment_type_text` as given, or null. |
| `validTo` | `deadline_at` as an ISO moment when given, otherwise null. |
| `validFrom`, `experienceLevel` | null. |
| `salaries` | Only when `compensation_visible` is true and `compensation_minimum` or `compensation_maximum` is numeric: `from`, `to`, `currency` from `compensation_currency`, `period` from `compensation_frequency` (Proposed: `year`/`yearly`/`annually` → `Year`, `month`/`monthly` → `Month`, `week`/`weekly` → `Week`, `day`/`daily` → `Day`, `hour`/`hourly` → `Hour`, other → null; Open until the recorded response shows the values). |

### Completeness

Nothing beyond the [shared rule](#cl). Postings of one job have different `id`s, so each is its own ad and never a duplicate, also when they differ only in location (owner, 2026-11-27, [PP-R03](requirements.md#pp)); `job` is not used to join them.

### Verification

| Criterion | Verification |
| --- | --- |
| PP-AC01 | A unit test over the source catalogue. |
| PP-AC02 | Unit tests of the translation over a recorded response covering each `workplace_type`, a visible and a hidden salary and a `deadline_at`, read through the projection. |
| PP-AC03 | An integration test that carries out a run through the worker's job with a recorded response holding two postings sharing a `job` in two locations. |

<a id="gm"></a>

## GM. Gem

Covers [GM](requirements.md#gm).

### Contract: the Gem read (Agreed, response shape Observed)

- **Request.** `GET https://api.gem.com/job_board/v0/{board}/job_posts/`, the board identifier URL-encoded as a path segment; one request for the whole list with descriptions, no paging, no filter.
- **Missing list.** HTTP 404 with a JSON message "Job board with vanity URL path … not found".
- **Empty list.** Not observed. Proposed: HTTP 200 with an empty array.
- **Body.** A JSON array of job posts; anything else is an unexpected shape.
- **Post fields used.** `id`, `title`, `absolute_url`, `content` (HTML), `location.name`, `offices[]` (names), `location_type` (`remote`, `hybrid` seen), `employment_type` (e.g. `full_time`), `first_published_at` (ISO). Not used: `content_plain`, `departments`. No salary, seniority, expiry or company name.

### Contract: stored content of a Gem ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `absolute_url`. |
| `title` | `title`. |
| `description` | `content`. |
| `locations` | `location.name`, then each office name; empty and repeated values left out. |
| `isRemote`, `isHybrid` | `remote`: true, false. `hybrid`: false, true. Absent or any other value: both null. |
| `contractTime` | `employment_type` as given, or null. |
| `validFrom` | `first_published_at` as an ISO moment, or null. |
| `experienceLevel`, `validTo` | null. |
| `salaries` | empty. |

### Completeness

Nothing beyond the [shared rule](#cl).

### Verification

| Criterion | Verification |
| --- | --- |
| GM-AC01 | A unit test over the source catalogue. |
| GM-AC02 | Unit tests of the translation over a recorded response covering `remote`, `hybrid` and no `location_type`, read through the projection. |

<a id="zh"></a>

## ZH. Zoho Recruit

Covers [ZH](requirements.md#zh).

### Contract: the Zoho Recruit read (Agreed, page shape Observed)

- **Entry.** Company identifier `effvision` and careers host `careers.effvision.com`. Source identifier: `zohorecruit-effvision`, the service written as one word.
- **List request.** `GET https://{host}/jobs/Careers`. The list is the value of a hidden input: an HTML-entity-escaped JSON array of jobs. No paging.
- **List fields used.** `id`, `Posting_Title`, `Remote_Job` (boolean), `Job_Type`, `City`, `Country`. Not used: `Publish`.
- **Ad read.** `GET https://{host}/jobs/Careers/{id}/{slug}?source=CareerSite` per job. The ad page holds `var jobs = JSON.parse('…')` with `\xHH` escapes. Fields used: `Job_Description` (HTML), `Date_Opened`, `Work_Experience`; `Salary` kept in `sourceRecord` only (Open). Jobs whose `Posting_Title` matches the shared title rule are skipped before this read. A 200 page saying "no longer available", a page without the embedded job, or any other failure counts as a failed separate read. Slug: Proposed, the title lower-cased with runs of non-alphanumeric characters replaced by `-`; Open whether Zoho Recruit requires its own slug.
- **Missing list.** HTTP 200 with a page saying "Page does not exist" and no hidden list input ([ZH-R04](requirements.md#zh)).
- **Empty list.** Not observed. Proposed: the hidden input holds an empty array.
- **Unexpected shape.** A 200 page that neither says the page does not exist nor holds a parsable list.

### Contract: stored content of a Zoho Recruit ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | The ad page address as read, without the `source` parameter. |
| `title` | `Posting_Title`. |
| `description` | `Job_Description`. |
| `locations` | `City` and `Country` joined with ", ", empty parts left out; empty when both are. |
| `isRemote`, `isHybrid` | `Remote_Job` true: true, false. Otherwise both null. |
| `contractTime` | `Job_Type` as given, or null. |
| `experienceLevel` | `Work_Experience` as given, or null. |
| `validFrom` | `Date_Opened` as a date, or null when it does not parse (format confirmed by the recorded pages). |
| `validTo` | null. |
| `salaries` | empty (Open). |

`sourceRecord` keeps the list job and the parsed ad object.

### Completeness

Beyond the [shared rule](#cl): a failed ad read skips that ad and makes the fetch incomplete. Request count on 2026-11-27: 1 + 20.

### Verification

| Criterion | Verification |
| --- | --- |
| ZH-AC01 | A unit test over the source catalogue. |
| ZH-AC02 | Unit tests of the translation over a recorded list page and recorded ad pages with `Remote_Job` true and false, read through the projection. |
| ZH-AC03 | Integration tests carrying out runs through the worker's job with a recorded "Page does not exist" list page, and with one recorded "no longer available" ad page among good ones. |
| ZH-AC04 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |

<a id="nd"></a>

## ND. Nodi

Covers [ND](requirements.md#nd).

### Contract: the Nodi read (Agreed, response shape Observed)

- **Request.** `GET https://api.nodi.global/job-offers/active/company/{company}`, the company identifier URL-encoded as a path segment; one request for the whole list with descriptions, no paging, no filter.
- **Missing list.** Not recognisable: an unknown company answers HTTP 200 with `[]`, like an empty list. Any other status is an unexpected answer ([ND-R03](requirements.md#nd)).
- **Empty list.** HTTP 200 with `[]`: a complete fetch with no ads.
- **Body.** A JSON array of job offers; anything else is an unexpected shape.
- **Offer fields used.** `id` (UUID), `title`, `magic_link` (ad page), `description` (HTML), `location` (text), `modality` (`Hybrid`, `Remote`), `type` (e.g. `Full-time`), `seniority` (text), `min_salary`, `max_salary`, `currency`, `frequency` (`Annual`, `Monthly`), `created_at`. Not used: `updated_at`, `department`, `company`.
- **Not kept.** `evaluation_framework` is internal to Nodi; it is removed from the offer before the offer is kept in `sourceRecord`.

### Contract: stored content of a Nodi ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `magic_link`. |
| `title` | `title`. |
| `description` | `description`. |
| `locations` | `[location]`, or empty. |
| `isRemote`, `isHybrid` | `Remote`: true, false. `Hybrid`: false, true. Absent or any other value: both null. |
| `contractTime` | `type` as given, or null. |
| `experienceLevel` | `seniority` as given, or null. |
| `validFrom` | `created_at` as an ISO moment, or null. |
| `validTo` | null. |
| `salaries` | When `min_salary` or `max_salary` is numeric: `from`, `to`, `currency`, `period` from `frequency` (`Annual` → `Year`, `Monthly` → `Month`, other → null). |

### Completeness

Nothing beyond the [shared rule](#cl). An empty answer is a complete fetch, as for any list without a filter.

### Verification

| Criterion | Verification |
| --- | --- |
| ND-AC01 | A unit test over the source catalogue. |
| ND-AC02 | Unit tests of the translation over a recorded response covering each `modality`, an annual and a monthly salary and none, read through the projection, and asserting `sourceRecord` holds no `evaluation_framework`. |

<a id="hb"></a>

## HB. HiBob

Covers [HB](requirements.md#hb).

### Contract: the HiBob read (Agreed, response shape Observed)

- **Request.** `GET https://{company}.careers.hibob.com/api/job-ad` with the header `companyIdentifier: {company}` (`join-tangem`); one request for the whole list with descriptions, no paging, no filter.
- **Missing list.** HTTP 401 (an HTML page).
- **Empty list.** Not observed. Proposed: HTTP 200 with an empty `jobAdDetails`.
- **Body.** A JSON object with the array `jobAdDetails`; anything else is an unexpected shape.
- **Ad fields used.** `id` (UUID), `title`, `description`, `responsibilities`, `requirements`, `benefits` (HTML), `site` (office), `country`, `workspaceType` (`remote`, `on_site`), `employmentType` (`Permanent`, `Contractor`), `publishedAt` (ISO). Kept only in `sourceRecord`: the `payTransparency…` fields (null on every ad), `department`. HiBob gives no ad link and no company name in this answer.

### Contract: stored content of a HiBob ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `https://{company}.careers.hibob.com/jobs/{id}` (checked on 2026-11-27). |
| `title` | `title`. |
| `description` | `description`, then `responsibilities`, `requirements` and `benefits`, each after a heading line "Responsibilities", "Requirements", "Benefits" (Proposed: HiBob gives no section headings); empty parts left out. |
| `locations` | `site` and `country`, each as given; empty and repeated values left out. |
| `isRemote`, `isHybrid` | `remote`: true, false. `on_site`: false, false. Absent or any other value: both null. |
| `contractTime` | `employmentType` as given, or null. |
| `validFrom` | `publishedAt` as an ISO moment, or null. |
| `experienceLevel`, `validTo` | null. |
| `salaries` | empty (Open). |

### Completeness

Nothing beyond the [shared rule](#cl).

### Verification

| Criterion | Verification |
| --- | --- |
| HB-AC01 | A unit test over the source catalogue. |
| HB-AC02 | Unit tests of the translation over a recorded response covering each `workspaceType` and its absence and an ad with an empty section, read through the projection. |

<a id="lc"></a>

## LC. Lucca

Covers [LC](requirements.md#lc).

### Contract: the Lucca read (Agreed, page shape Observed)

- **List request.** `GET https://jobs.world.luccasoftware.com/{company}`, server-rendered HTML; one page, no paging, no filter.
- **List items.** `ul.jobBoard-offers-list > li.jobBoard-offers-item`, each with `a.jobBoard-offers-item-link` (link and title), `.jobBoard-offers-item-time` (date text) and `span.tag` (location, contract, "Remote working"). The ad id is the UUID at the end of the link's slug.
- **Ad read.** `GET` of the item's link, per ad. Items whose title matches the shared title rule are skipped before this read. Any answer other than 200 with a `job-offer-title` element counts as a failed separate read.
- **Ad fields used** (by `data-testid`). `job-offer-title`, `job-offer-location`, `job-offer-remote-work`, `job-offer-description`, `job-offer-expected-profile`, `job-offer-company-description` (HTML), `job-offer-publication-date` ("On M/D/YYYY", e.g. "On 11/2/2026").
- **Missing list.** HTTP 404 (an HTML page).
- **Empty list.** Not observed. Proposed: a 200 page with `ul.jobBoard-offers-list` holding no item, or the page's empty-board state when the recorded page shows one. A 200 page with neither is an unexpected shape.

### Contract: stored content of a Lucca ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | The UUID at the end of the ad link. |
| URL | The ad link, absolute. |
| `title` | `job-offer-title` text, trimmed. |
| `description` | `job-offer-description`, then `job-offer-expected-profile`, then `job-offer-company-description`, each with the heading the page shows for it as a heading line; empty parts left out. |
| `locations` | `job-offer-location` text, or the list item's location tag; empty when neither. |
| `isRemote`, `isHybrid` | `job-offer-remote-work` (or the list tag) reading "Remote working": true, false. Any other wording or none: both null (Open). |
| `contractTime` | The list item's contract tag text, or null. |
| `validFrom` | `job-offer-publication-date` read as month/day/year, or null when it does not match. |
| `experienceLevel`, `validTo` | null. |
| `salaries` | empty. |

`sourceRecord` keeps the list item's and the ad page's extracted fields, not the raw HTML.

### Completeness

Beyond the [shared rule](#cl): a failed ad read skips that ad and makes the fetch incomplete. Request count on 2026-11-27: 1 + 3.

### Verification

| Criterion | Verification |
| --- | --- |
| LC-AC01 | A unit test over the source catalogue. |
| LC-AC02 | Unit tests of the connector with an injected fetch over a recorded list page (with the spontaneous application) and recorded ad pages, one with and one without remote working, asserting no read of the skipped entry, read through the projection. |
| LC-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |

<a id="rm"></a>

## RM. remocate

Covers [RM](requirements.md#rm). Adds the remocate connector, one source outside the list of company sources, and one addition to the batch store of the Sources module.

### The source (Agreed)

`remocate` is described in the one place that describes every catalogue source (part 2 of [Company list connectors](#cl)) with the display name "remocate", source name and remote-work assessment carried, enabled, scheduled and inferring unavailability from absence. Its enabled flag is held in code beside that description, as an entry's flag is. Its fixed scope parameters are the three categories in a fixed order and an adapter version; the scope input of a request is ignored.

### Contract: the remocate read (Agreed, response shape Observed)

A sync makes three kinds of request, in this order:

1. **List of all ad pages.** `GET https://www.remocate.app/sitemaps/jobs.xml`. An XML sitemap whose `url` entries give `loc` (the ad's page, `https://www.remocate.app/jobs/{slug}`) and `lastmod`. Any status other than 200, or a body that is not such a sitemap, ends the fetch with a connector error (RM-R06).
2. **Category pages.** For each of `development`, `qa`, `manager` in turn: `GET https://www.remocate.app/?category={category}&page={n}` from `n` = 1, one category per request. Each page is HTML listing up to 20 ads, each with a link to `/jobs/{slug}`. Paging stops at the first page with fewer than 20 ads. A first page with no ads is an empty category. A 404 on the first page of the first category is the missing list (RM-R07); any other non-200 status, or a page without the list, ends the fetch with a connector error. The research observed `category` (one value per request) and `page` (20 per page) separately; their combination in one request is confirmed when the responses are recorded, and if it does not page a category, the task stops with that finding.
3. **Ad pages.** `GET https://www.remocate.app/jobs/{slug}` for each ad the change rule selects. The page holds a `JobPosting` JSON-LD block. Fields used: `title`, `description` (HTML), `identifier`, `url` (the original ad on the company's service), `hiringOrganization.name`, `datePosted`, `validThrough`, `employmentType`, `jobLocationType`, `applicantLocationRequirements` (one place or an array; each place's `name`). A non-200 answer, or a page without a `JobPosting` block or without a title, is a failed read of that ad.

The ad's identifier is the `{slug}` of its page address, taken from the category page.

### Change rule (Agreed: the owner's decision S4 of 2026-11-27, read an ad page only for a new or changed ad)

[RD](#rd) changes where the kept `lastmod` lives: from that task on, it is the ad's connector state, not its current content's source record. The bullets below give the rule as RM delivered it.

- Before the fetch, the run hands the connector the source's known ads: each one's identifier and the `lastmod` kept in its current content's source record.
- After the category reads, each distinct ad is one of: **new** (not known, or known without a kept `lastmod`), **changed** (its sitemap `lastmod` differs from the kept one), **not in the sitemap**, or **unchanged** (equal `lastmod`). Pages are read for the first three; the ad's sitemap `lastmod` is stored in `sourceRecord.lastmod` with the content read.
- An unchanged ad is handed to the batch store as **seen without content**. This is an addition to the batch store: such an ad gets its observation for the run and becomes available as any seen ad, and keeps its current content, link and expiry; no version is created. An ad the store does not know cannot be handed over this way.
- Ads are handed over in batches as they are read, so an attempt that ends early keeps them, and the next attempt finds them known and unchanged.

### Contract: stored content of a remocate ad (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | The `{slug}` of the ad's page address. |
| URL | The ad's page on remocate. |
| `title` | `title`. |
| `company` | `hiringOrganization.name`, or null. This replaces the shared rule that takes `company` from the entry. |
| `description` | `description` as given. |
| `locations` | The `name` of each place in `applicantLocationRequirements`, empty values left out. |
| `isRemote`, `isHybrid` | `jobLocationType` `TELECOMMUTE`: true, null. Anything else or absent: both null. |
| `contractTime` | `employmentType` as given (an array joined with ", "), or null. |
| `validFrom` | `datePosted` as an ISO moment, or null. |
| `validTo` | `validThrough` as an ISO moment, or null. |
| `salaries`, `experienceLevel` | Empty and null. |
| `sourceRecord` | The `JobPosting` block, with the original ad's `url`. Until [RD](#rd) it also held `lastmod` from the sitemap. |

### Completeness (Agreed)

- Distinct ads are counted across the three categories; an ad seen in a second category is not a duplicate. An ad seen twice within one category is counted as a duplicate and makes the fetch incomplete with a reason naming it.
- The fetch is incomplete when a category is empty (reason: the filter matched nothing for that category), when an ad's page read failed (reason names the count), or when a page of an ad lacks its title. It is complete otherwise.
- Diagnostics record per category the pages and ads read, and for the sync the ads new, changed, not in the sitemap, unchanged, read, failed and skipped as not job ads.
- The title rule for entries that are not job ads applies to the title read from the ad's page; an unchanged ad was checked when its content was read.
- Accepted risk (owner, 2026-11-27): an ad removed from a category between two page reads shifts the later ads one place up, so another ad can move onto a page already read and be missed with no duplicate to reveal it. The fetch can still end complete, and that ad is then marked unavailable until the next sync sees it. No further check is made for this ([RM-R04](requirements.md#rm)).

### Verification

| Criterion | Verification |
| --- | --- |
| RM-AC01 | A unit test over the source catalogue and the description of catalogue sources. |
| RM-AC02 | Unit tests of the translation over a recorded ad page, one marked `TELECOMMUTE` and one without, read through the projection. |
| RM-AC03 | An integration test with recorded sitemap and category pages that asserts the requests sent and the ads stored. |
| RM-AC04 | An integration test with two runs: the first stores A, B and D; the second uses a sitemap that moves B's `lastmod`, and asserts the page requests, the versions and the availability. |
| RM-AC05 | Integration tests, one per case, with an injected fetch failing the selected request. |

Recorded responses are trimmed copies of the sitemap, category pages and ad pages of 2026-11-27.

<a id="rd"></a>

## RD. remocate keeps the date of an ad's last read with the ad

Covers [RD](requirements.md#rd). Adds a connector state to each source ad, written through the batch save and handed to the connector with the known ads, and moves remocate's kept `lastmod` there.

### Existing code (Observed, 2026-12-06)

- The source ads table holds one row per ad of a source; the batch save upserts that row for every ad it saves (URL, last seen, availability, expiry), whether or not a revision is added. Revisions are separate rows; the row points at the current one.
- The batch save adds no revision when the change fingerprint (content without `sourceRecord`, [RV](#rv)) equals the current revision's. The current revision's payload, `sourceRecord` included, then stays as stored.
- Before the fetch of each run attempt, the run hands a connector that reads known ads (only remocate) every ad of the source, whatever its availability, with the `lastmod` text read from its current revision's `sourceRecord`, or null. An ad seen without content gets its observation and availability only.
- The remocate connector stores the sitemap `lastmod` of each ad it reads in `sourceRecord.lastmod`, null for an ad absent from the sitemap. Its change rule counts a known ad without a kept `lastmod` as new and one whose sitemap `lastmod` differs as changed. Both comparisons, the stored null and four interim tests carry the marker `FOLLOW-UP(oferty-pracy-amk.23/DEV-1)`; four `it.todo` tests name the target.
- Migrations are forward-only SQL run by node-pg-migrate in the deployment's migrate step, which completes before the web application and the worker start.

### Contract: connector state (Agreed)

- **Column.** The source ads table gets a nullable `connector_state` `jsonb` column. It is null for every existing ad of every source except those the migration below fills. It follows the architecture rules' default for adapter state: the Sources module stores it and hands it on, and does not interpret it; it is not part of the module's public contract and no other module reads it.
- **Value.** A JSON object. Each connector that uses it defines the type of its own keys and checks them when it reads them.
- **Writing.** An ad handed to the batch save may carry a connector state, a JSON object. When it does, the save merges it into the stored state at the first level of keys in the same upsert of the ad's row, inside the batch's transaction (`jsonb` concatenation, a null stored state taken as an empty object): each key given replaces the stored value of that key, keys not given stay, a nested value is replaced whole. The merge happens whether or not a revision is added. An ad handed over without a connector state, and an ad seen without content, leave the stored state as it is. A batch that fails rolls its states back with the rest of it.
- **Reading.** The known ads the run hands a connector carry, for each ad, its stored connector state, or null, in place of the `lastmod` read from the revision. Nothing else of the run's hand-over changes: it is read before the fetch of each attempt, for connectors that read known ads only.

### Contract: remocate's state and change rule (Agreed)

- **remocate's key.** `lastmod`: the sitemap `lastmod` text of the ad when its page was last read. The connector reads only this key and ignores every other key of the state.
- **Kept date.** The kept `lastmod` of a known ad is its state's `lastmod` when that is a string; a null state, a missing key or a value of any other type is no kept date. An ad with no kept date counts as new and has its page read; this is not an error.
- **Written date.** An ad whose page is read and whose sitemap gives a `lastmod` is handed over with the state `{"lastmod": <that text>}`. An ad read while absent from the sitemap is handed over without a connector state, so it keeps the date of its last read that had one ([RD-R02](requirements.md#rd)).
- **Change rule.** As in [RM](#rm), except that the kept `lastmod` comes from the state: an ad is new when it is not known or known without a kept `lastmod`, changed when its sitemap `lastmod` differs from the kept one, not in the sitemap, or unchanged.
- **Stored content.** `sourceRecord` no longer holds `lastmod`; the rest of the stored content of a remocate ad is as [RM](#rm) gives it. Because the change fingerprint leaves out `sourceRecord`, this change creates no revision of an ad whose other content is unchanged.

### Migration (Agreed)

One forward-only migration adds `connector_state` and, for every ad of the source `remocate` whose current revision's payload holds a string at `sourceRecord.lastmod`, sets its state to `{"lastmod": <that string>}`. Every other ad keeps a null state. Revisions, their payloads and their fingerprints are not changed. The migration completes before the worker starts, so the first remocate sync after the deployment reads the moved dates.

### Decisions

**D1. The kept date lives outside the ad's versions.** Chosen: a connector state on the ad's row, written whether or not a revision is added. Discarded: replacing `sourceRecord.lastmod` of the current revision in place when the fingerprint is equal. Reason (owner): the change history of an ad would be rewritten, and RV-R02 would need an exception for remocate. Discarded: keeping the repeated page reads. Reason (owner): their number grows with every re-dated ad, and once they take longer than the one-hour limit of a run attempt, every attempt runs out and the remocate sync fails every day.

**D2. The connector state is a JSON column for every connector, and a write merges into it.** Chosen: one `jsonb` column on the source ads table, merged at the first level of keys. Discarded: a place for remocate's date alone. Reason (owner): other connectors can keep their own information there without another change of the database. Discarded: replacing the whole state on each write. Reason (owner): merging is the less colliding rule in the long run, since it never removes keys that another writer put there, even though today only the connector writes the state; recorded as [good practice 2](../../architecture/good-practices.md). Cost accepted (owner): a feature without a consumer, since only remocate uses the column today.

**D3. The migration moves the existing dates.** Chosen: the migration copies `sourceRecord.lastmod` of each remocate ad's current revision into its state. Discarded: leaving the states empty, so the first sync after the deployment reads the page of every known remocate ad (about 1 500) once. Reason (owner): a migration stands outside the rules of the code's architecture; it uses no module's code, but may know a module's stored data to carry out its operation, as a migration that creates a module's columns or an enum knows them; recorded in [good practice 1](../../architecture/good-practices.md). Cost accepted: the migration knows the shape of remocate's state once; it is never run again.

**D4. remocate stops writing `lastmod` into `sourceRecord`.** Chosen: the date is kept in the connector state only. Discarded: writing it into both. Reason (owner): the copy in the version would go stale whenever only the date changes, since no revision is then added.

### Verification

| Criterion | Verification |
| --- | --- |
| RD-AC01 | An integration test with three runs over recorded responses: the second moves only the ad's sitemap `lastmod`, the third repeats it; asserts the ad-page requests of each run, the ad's revisions and its availability. Replaces the case-1 interim tests and `it.todo` tests. |
| RD-AC02 | An integration test with three runs: the first lists the ad in a category but not in the sitemap, the second gives it a `lastmod`, the third repeats it; asserts the ad-page requests, the revisions and the availability. Replaces the case-2 interim tests and `it.todo` tests. |
| RD-AC03 | An integration test with three runs: the ad listed with `lastmod` X, then absent from the sitemap, then listed with X; asserts the ad-page requests of each run. |
| RD-AC04 | An integration test that stores two remocate ads as before the task (one revision with `sourceRecord.lastmod`, one without, null states), applies the migration's statement, then syncs; asserts the ad-page requests and that no revision is added. |
| RD-AC05 | An integration test reading the stored content of an ad read after the task and of a revision stored before it. |
| RD-AC06 | A search of the repository for the marker finds none; the interim tests are removed. |

Unit tests of the batch save and of remocate's reading of the state cover the merge (a key given replaces, a key not given stays, an ad without a state and an ad seen without content leave it) and a state without a string `lastmod` counting as no kept date.

<a id="cs"></a>

## CS. Skyro

Covers [CS](requirements.md#cs). Adds the Skyro careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **Request.** `GET https://www.skyro.io/career-and-culture`, one request.
- **Body.** HTML of a Next.js page whose data arrives in `self.__next_f.push(...)` flight chunks. The list is the object with `anchorId` `"open-roles"`; its `vacancies` array holds the ads. Each vacancy's description is a reference to another text chunk of the same response, holding plain text.
- **Empty list.** `vacancies: []`.
- **Missing list.** HTTP 404 (not observed on 2026-11-27).
- **Layout changed.** No object with `anchorId` `"open-roles"`, or one without a `vacancies` array: a connector error whose message says the page layout changed.
- **Vacancy fields used.** `documentId` (24 characters), `title`, `department`, `locations` (array), `workSiteType` (`Onsite`, `Remote`), the description reference.
- A description reference that does not resolve to a text chunk rejects that vacancy as a failed read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `documentId`. |
| URL | `https://www.skyro.io/career-and-culture/vacancy/{documentId}`. |
| `title` | `title`. |
| `description` | The referenced text chunk as given. |
| `locations` | Each value of `locations`, empty ones left out. |
| `isRemote`, `isHybrid` | `Remote`: true, false. `Onsite`: false, false. Anything else or absent: both null. |
| `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Null or empty. |
| `sourceRecord` | The vacancy with its resolved description; `department` is kept here only. |

### Verification

| Criterion | Verification |
| --- | --- |
| CS-AC01 | A unit test over the source catalogue. |
| CS-AC02 | Unit tests of the translation over the recorded page, with vacancies set to each `workSiteType` and to none, read through the projection. |
| CS-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CS-AC04 | Integration tests through the worker's job with the recorded page trimmed of the `open-roles` object, and with one description reference broken. |

<a id="cb"></a>

## CB. Bending Spoons

Covers [CB](requirements.md#cb). Adds the Bending Spoons careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **Request.** `GET https://jobs.bendingspoons.com/`, one request.
- **Body.** HTML of a Next.js page with a `__NEXT_DATA__` JSON block; the list is `props.pageProps.list`, an array of positions with full content.
- **Empty list.** `list: []` (not observed).
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `__NEXT_DATA__` block or no `props.pageProps.list` array: a connector error whose message says the page layout changed.
- **Position fields used.** `id` (24 hex characters), `jobTitle`, `highLevelDescription`, `responsibilities[]`, `requirements[]`, `sellingPoints[]`, `officeLocations[]`, `availableAsRemoteInDefaultCountries` (boolean), `additionalRemoteWorkCountries[]`, `typesOfContract[]`, `workSchedule`, `status`.
- **Closed positions (owner, 2026-11-27).** A position whose `status` is not exactly `"active"` (also a missing `status`) is skipped before the completeness check and counted in the diagnostics as skipped, as an entry matching the shared title rule is; it is not handed to the batch store, so a known ad that is now closed is absent and becomes unavailable when the fetch is complete ([CB-R05](requirements.md#cb)). The values seen are recorded with the page.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `https://jobs.bendingspoons.com/positions/{id}`. |
| `title` | `jobTitle`. |
| `description` | `highLevelDescription`, then the heading lines "Responsibilities", "Requirements" and "What we offer" each followed by its array as list items; empty parts left out. The heading words are this design's, the page gives none. |
| `locations` | `officeLocations`, then `additionalRemoteWorkCountries`, empty and repeated values left out. |
| `isRemote`, `isHybrid` | `availableAsRemoteInDefaultCountries` true or `additionalRemoteWorkCountries` not empty: true, false. Otherwise `officeLocations` not empty: false, false. Otherwise both null. |
| `contractTime` | `typesOfContract` and `workSchedule` joined with ", ", or null when both are empty. |
| `experienceLevel`, `validFrom`, `validTo`, `salaries` | Null or empty. |
| `sourceRecord` | The position; `status` is kept here. |

### Verification

| Criterion | Verification |
| --- | --- |
| CB-AC01 | A unit test over the source catalogue. |
| CB-AC02 | Unit tests of the translation over the recorded page, with positions set to each work-mode case, read through the projection. |
| CB-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CB-AC04 | An integration test through the worker's job with the recorded page stripped of its data block. |
| CB-AC05 | An integration test with two runs through the worker's job: the first stores A and B as active; the second uses the recorded page with B's and a new position C's `status` set to another value, and asserts the stored ads, the availability and the complete status. |

<a id="cj"></a>

## CJ. JET BI

Covers [CJ](requirements.md#cj). Adds the JET BI careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://jetbi.com/vacancy`. HTML of a Drupal view: `.vacancy-list-rows .views-row article.vacancy-card[data-history-node-id]`, each with `.vacancy-card__title`, `.vacancy-card__meta` (e.g. "Full-time, Remote, B2B") and a link to `/vacancy/{slug}`.
- **Empty list.** `.vacancy-list-rows` with no `.views-row`.
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `.vacancy-list-rows`: a connector error whose message says the page layout changed. A view pager link to a next page makes the fetch incomplete with a reason saying so.
- **Ad request.** `GET https://jetbi.com/vacancy/{slug}` per ad. Fields used: the blocks `field--name-field-vacancy-overview`, `field--name-field-vacancy-requirements`, `field--name-field-vacancy-we-offer` (HTML). A non-200 answer or a page without any of the three blocks is a failed read of that ad.
- Ads are handed to the batch store in batches as their pages are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `data-history-node-id`. |
| URL | `https://jetbi.com/vacancy/{slug}`. |
| `title` | `.vacancy-card__title` text. |
| `description` | The heading lines "Overview", "Requirements", "We offer", each followed by its block as given; empty blocks left out. |
| `isRemote`, `isHybrid` | From the comma-separated meta terms, case-insensitive: "Remote": true, false. "Hybrid": false, true. "Office" or "On-site": false, false. None: both null. |
| `contractTime` | The meta terms other than the mode word, joined with ", ", or null. |
| `locations`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The card's fields and the three blocks. |

### Verification

| Criterion | Verification |
| --- | --- |
| CJ-AC01 | A unit test over the source catalogue. |
| CJ-AC02 | Unit tests of the translation over the recorded list and an ad page, with one card's meta stripped of its mode, read through the projection. |
| CJ-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CJ-AC04 | Integration tests through the worker's job with the list block removed, and with a pager link added. |

<a id="co"></a>

## CO. Outside Digital

Covers [CO](requirements.md#co). Adds the Outside Digital careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://outside.digital/career`. HTML of a Next.js page with a `__NEXT_DATA__` JSON block: `buildId`, and `props.pageProps.vacancies[]`, categories each with `jobs[]` of `{ id, job, city }`.
- **Empty list.** No category with a job (not observed).
- **Missing list.** HTTP 404 on the list request (not observed).
- **Layout changed.** No `__NEXT_DATA__`, no `buildId` or no `vacancies` array: a connector error whose message says the page layout changed.
- **Ad request.** `GET https://outside.digital/_next/data/{buildId}/career/{id}.json` per ad, JSON. Fields used from `pageProps.vacancyDetails`: `name`, `category.name`, `city`, `expirience` (spelled so by the site), `description` (HTML), `skills[]`, `published_at`. On 404 the list page is read once more for a new `buildId` and the ad is read again with it; the fresh `buildId` serves the remaining ads. A second failure, another non-200 answer or a body without `vacancyDetails` is a failed read of that ad.
- Ads are handed to the batch store in batches as they are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | `https://outside.digital/career/{id}`. |
| `title` | `name`, or the list's `job` when `name` is empty. |
| `description` | `description` as given. |
| `locations` | `[city]` from the details, or from the list, empty left out. |
| `experienceLevel` | `expirience` as given, or null. |
| `validFrom` | `published_at` as an ISO moment, or null. |
| `isRemote`, `isHybrid`, `contractTime`, `validTo`, `salaries` | Null or empty. |
| `sourceRecord` | The details; `category.name` and `skills` are kept here only. |

### Verification

| Criterion | Verification |
| --- | --- |
| CO-AC01 | A unit test over the source catalogue. |
| CO-AC02 | Unit tests of the translation over the recorded list and details, read through the projection. |
| CO-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CO-AC04 | An integration test through the worker's job with the recorded page stripped of its data block. |
| CO-AC05 | Integration tests with an injected fetch answering 404 under the first build number, and then the success or a second failure. |

<a id="c9"></a>

## C9. B9

Covers [C9](requirements.md#c9). Adds the B9 careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://bnine.com/careers`. Static HTML (Astro): an `h2` with the text "Open positions" followed by a `ul` whose `li > a[href^="/careers/"]` each hold an `h3` title and a `p` teaser. Observed on 2026-12-06: an `li` may hold the `h3` and `p` without the link, in a `div`; it is an entry read from the list alone ([C9-R06](requirements.md#c9)).
- **Empty list.** The heading with a `ul` holding no such link, or with no `ul` (not observed).
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `h2` "Open positions": a connector error whose message says the page layout changed.
- **Ad request.** `GET https://bnine.com/careers/{slug}` per ad with a link, redirects not followed; an entry without a link is not requested. Fields used: `h1`, then each `h2` and the content up to the next `h2` (paragraphs and `ul li`). A 302 to `/careers`, any other non-200 answer or a page without `h1` is a failed read of that ad.
- Ads are handed to the batch store in batches as their pages are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `{slug}`. An entry without a link: `list:` followed by its `h3` text lowercased, each run of characters other than `a`–`z` and `0`–`9` replaced by one hyphen, leading and trailing hyphens dropped (`list:credit-risk-analyst-b9-advance`). A slug never holds `:`, so the two cannot meet; two entries without a link and with the same key are a repeated ad under CL-R08, and an empty `h3` is an ad without a title. |
| URL | `https://bnine.com/careers/{slug}`; an entry without a link: `https://bnine.com/careers`. |
| `title` | The list's `h3` text. |
| `description` | The ad page's sections from the first `h2` on, each `h2` as a heading line, HTML as given. An entry without a link: `<p>Firma nie opublikowała osobnej strony tego ogłoszenia; opis pochodzi z listy stanowisk na stronie kariery.</p>` followed by the list's `p` as given. |
| `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The list's title and teaser and the page's `h1` and sections; an entry without a link: the list's title and teaser. |

### Verification

| Criterion | Verification |
| --- | --- |
| C9-AC01 | A unit test over the source catalogue. |
| C9-AC02 | Unit tests of the translation over the recorded list and an ad page, read through the projection. |
| C9-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| C9-AC04 | Integration tests through the worker's job with the heading removed, and with an injected 302 for one ad page. |
| C9-AC05 | An integration test through the worker's job over the list recorded on 2026-12-06, with the five ad pages recorded and every other ad page request failing the test. |

<a id="cc"></a>

## CC. Scalable Solutions

Covers [CC](requirements.md#cc). Adds the Scalable Solutions careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **Request.** `GET https://scalablesolutions.io/careers/vacancies`, one request.
- **Body.** HTML with an Astro island for the `JobListing` component whose props are JSON in Astro's `[type, value]` encoding; decoded, they hold `vacancies[]` with full content.
- **Empty list.** `vacancies` decoded as an empty array (not observed).
- **Missing list.** HTTP 404 (not observed for the list; a missing ad page answers 404 "Not found").
- **Layout changed.** No `JobListing` island, props that do not decode, or no `vacancies` array: a connector error whose message says the page layout changed.
- **Vacancy fields used.** `documentId`, `slug`, `name`, `location` (text), `time`, `experience`, `publishedAt`, `markdown`, `category.name`. The numeric `id` is not used as the identifier.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `documentId`. |
| URL | `https://scalablesolutions.io/careers/vacancy/{slug}`. |
| `title` | `name`. |
| `description` | `markdown` as given. |
| `locations` | `[location]`, empty left out. |
| `contractTime` | `time` as given, or null. |
| `experienceLevel` | `experience` as given, or null. |
| `validFrom` | `publishedAt` as an ISO moment, or null. |
| `isRemote`, `isHybrid`, `validTo`, `salaries` | Null or empty. |
| `sourceRecord` | The decoded vacancy; `category.name`, `createdAt` and `updatedAt` are kept here only. |

### Verification

| Criterion | Verification |
| --- | --- |
| CC-AC01 | A unit test over the source catalogue. |
| CC-AC02 | Unit tests of the decoding and translation over the recorded page, read through the projection. |
| CC-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CC-AC04 | An integration test through the worker's job with the island removed from the recorded page. |

<a id="cn"></a>

## CN. Onde

Covers [CN](requirements.md#cn). Adds the Onde careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://onde.app/careers`. Static HTML: `ul.vacancies li.vacancies__item a.vacancies__link-item`, each link to `/careers/{slug}` with the ad's title as its text.
- **Empty list.** `ul.vacancies` with no `li`.
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `ul.vacancies`: a connector error whose message says the page layout changed.
- **Ad request.** `GET https://onde.app/careers/{slug}` per ad. Fields used: `h1.vacancy-hero__title`, `.vacancy-hero__tags .tags__title` (each tag's text), `.vacancy-description__content` (HTML). A non-200 answer or a page without the description block is a failed read of that ad.
- Ads are handed to the batch store in batches as their pages are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `{slug}`. |
| URL | `https://onde.app/careers/{slug}`. |
| `title` | The list link's text; the page's `h1` when that is empty. |
| `description` | `.vacancy-description__content` as given. |
| `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The title, the tags in page order and the description. |

### Verification

| Criterion | Verification |
| --- | --- |
| CN-AC01 | A unit test over the source catalogue. |
| CN-AC02 | Unit tests of the translation over the recorded list and an ad page, read through the projection. |
| CN-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CN-AC04 | Integration tests through the worker's job with the list removed, and with its items removed. |

<a id="ci"></a>

## CI. Immigram

Covers [CI](requirements.md#ci). Adds the Immigram careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://www.immigram.io/career`. Webflow HTML: under `#career_open-position` two collection lists (promoted, regular) of `a.section_career-vacancies_card`, each linking to `/career/{slug}`, with an `h6` title and `.section_career-vacancies_card_param` items (type, mode).
- **Empty list.** Each list shows `.w-dyn-empty` and no card.
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `#career_open-position`: a connector error whose message says the page layout changed.
- **Ad request.** `GET https://www.immigram.io/career/{slug}` per ad. Fields used: `h1`, `.section_career-params_item` (experience, type, mode, each as label and value), `.w-richtext` (HTML). A non-200 answer or a page without `.w-richtext` is a failed read of that ad.
- Cards are keyed by `{slug}`; a slug in both lists is one ad and is not counted as a duplicate. Ads are handed to the batch store in batches as their pages are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `{slug}`. |
| URL | `https://www.immigram.io/career/{slug}`. |
| `title` | The card's `h6` text. |
| `description` | `.w-richtext` as given. |
| `isRemote`, `isHybrid` | The mode parameter, case-insensitive: "Remote": true, false. "Hybrid": false, true. "Office": false, false. Anything else or none: both null. |
| `contractTime` | The type parameter as given, or null. |
| `experienceLevel` | The experience parameter as given, or null. |
| `locations`, `validFrom`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The card, the page's `h1`, its parameters and the description. |

### Verification

| Criterion | Verification |
| --- | --- |
| CI-AC01 | A unit test over the source catalogue. |
| CI-AC02 | Unit tests of the translation over the recorded list and ad pages, with the mode parameter set to each word and removed, read through the projection. |
| CI-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CI-AC04 | Integration tests through the worker's job with one card copied into the promoted list, and with the open-positions block removed. |

<a id="cf"></a>

## CF. Framer

Covers [CF](requirements.md#cf). Adds the Framer careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **List request.** `GET https://www.framer.com/careers/`. HTML built by Framer: each role is `a[data-framer-name="Role"][href="./{slug}"]` containing elements `[data-framer-name="Role"]`, `[data-framer-name="Team"]` and `[data-framer-name="Location"]`, each with a `p` text.
- **Empty list.** None: no element marks the list itself, so a page with no role cannot be told from a changed layout and is never a complete fetch with no ads (owner, 2026-11-27, [CF-R04](requirements.md#cf)).
- **Missing list.** HTTP 404 (not observed).
- **List not found.** A 200 page with no role link, whether Framer has no role or the layout changed: a connector error whose stored message says the list was not found; the run stores nothing and the known ads keep their availability.
- **Ad request.** `GET https://www.framer.com/careers/{slug}` per ad. The description is the page's main text, whose bounds are Open. A non-200 answer or a page without that text is a failed read of that ad.
- Ads are handed to the batch store in batches as their pages are read.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `{slug}`. |
| URL | `https://www.framer.com/careers/{slug}`. |
| `title` | The `Role` text. |
| `description` | The ad page's main text, HTML as given (bounds Open). |
| `locations` | `[Location text]`, empty left out. |
| `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Null or empty. |
| `sourceRecord` | The role's three texts and the description; `Team` is kept here only. |

### Verification

| Criterion | Verification |
| --- | --- |
| CF-AC01 | A unit test over the source catalogue. |
| CF-AC02 | Unit tests of the translation over the recorded list and an ad page, read through the projection. |
| CF-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CF-AC04 | An integration test through the worker's job with every role link removed from the recorded page, after a run that stored ads, asserting the failed run's message and the availability. |

<a id="ct"></a>

## CT. Better Stack

Covers [CT](requirements.md#ct). Adds the Better Stack careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **Request.** `GET https://betterstack.com/careers`, one request.
- **Body.** HTML; each role is `div[data-careers-roles-target="roleContent"]` with `data-role` (identifier) and `data-role-title`, holding the role's visible heading, its full description, the values `salaryBase` and `salaryHardcore`, and `remoteLocation` and `onsiteLocation`.
- **Empty list.** None: a page with no role block cannot be told from a changed layout and is never a complete fetch with no ads (owner, 2026-11-27, [CT-R04](requirements.md#ct)).
- **Missing list.** HTTP 404 (not observed).
- **List not found.** A 200 page with no role block, whether Better Stack has no role or the layout changed: a connector error whose stored message says the list was not found; the run stores nothing and the known ads keep their availability.
- **Fields used.** `data-role`, the visible heading text of the block (`data-role-title` is not used: owner, 2026-11-27), the description HTML, `remoteLocation`, `onsiteLocation`. The element holding the visible heading is fixed from the recorded page.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `data-role`. |
| URL | `https://betterstack.com/careers`. |
| `title` | The block's visible heading text. |
| `description` | The block's description as given. |
| `locations` | `remoteLocation`, then `onsiteLocation`, empty left out. |
| `isRemote`, `isHybrid` | `remoteLocation` not empty, also with `onsiteLocation` given: true, false (owner, 2026-11-27). Only `onsiteLocation`: false, false. Neither: both null. |
| `salaries` | Empty until the salary question is settled. |
| `contractTime`, `experienceLevel`, `validFrom`, `validTo` | Null. |
| `sourceRecord` | The role's attributes and texts, `salaryBase` and `salaryHardcore` included. |

### Verification

| Criterion | Verification |
| --- | --- |
| CT-AC01 | A unit test over the source catalogue. |
| CT-AC02 | Unit tests of the translation over the recorded page, with one block's `data-role-title` changed to differ from its heading and blocks set to each location case (remote only, remote and on-site, on-site only, neither), read through the projection. |
| CT-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CT-AC04 | An integration test through the worker's job with every role block removed, after a run that stored ads, asserting the failed run's message and the availability. |

<a id="ca"></a>

## CA. Automattic

Covers [CA](requirements.md#ca). Adds the Automattic careers page connector and its entry in the list of company sources.

### Contract: the read (Agreed, response shape Observed)

- **Request.** `GET https://automattic.com/work-with-us/jobs/`, one request.
- **Body.** HTML with an inline script assigning `ghJobsData = [...]`, an array of Greenhouse job objects.
- **Empty list.** `ghJobsData = []` (not observed).
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** No `ghJobsData` assignment, or one that does not parse as a JSON array: a connector error whose message says the page layout changed.
- **Job fields used.** `id`, `title`, `slug`, `href`, `content` (HTML, entity-escaped), `metadata`.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id` as a string. |
| URL | `href`, made absolute against `https://automattic.com`. |
| `title` | `title`. |
| `description` | `content` with its HTML entities decoded once, so it is HTML as Greenhouse gives it. |
| `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validFrom`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The job object; `slug` and `metadata` are kept here. |

### Verification

| Criterion | Verification |
| --- | --- |
| CA-AC01 | A unit test over the source catalogue. |
| CA-AC02 | Unit tests of the translation over the recorded page, read through the projection, asserting the description holds no escaped markup. |
| CA-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| CA-AC04 | An integration test through the worker's job with the script removed from the recorded page. |

<a id="c3"></a>

## C3. 37signals

Covers [C3](requirements.md#c3). Adds the 37signals jobs feed connector and its entry in the list of company sources.

### Contract: the read (Agreed, feed shape from the Atom standard; entries not observed)

- **Request.** `GET https://37signals.com/feed/jobs.xml`, one request.
- **Body.** An Atom feed (`feed` root in the Atom namespace). Observed on 2026-11-27 with no `entry`.
- **Empty list.** A feed with no `entry` (observed).
- **Missing list.** HTTP 404 (not observed).
- **Layout changed.** A body that is not an Atom feed: a connector error whose message says the page layout changed.
- **Entry fields used.** `id`, `title`, `link[rel="alternate"]` (or the first `link`) `href`, `content` (or `summary` when there is no content), `published` (or `updated`). Taken from the Atom standard; the first real entry confirms them.

### Contract: stored content (Agreed)

| Field | Value |
| --- | --- |
| `jobOfferKey`, external id | `id`. |
| URL | The link's `href`. |
| `title` | `title` text. |
| `description` | `content`, or `summary`, as given. |
| `validFrom` | `published`, or `updated`, as an ISO moment, or null. |
| `locations`, `isRemote`, `isHybrid`, `contractTime`, `experienceLevel`, `validTo`, `salaries` | Empty or null. |
| `sourceRecord` | The entry's elements. |

### Verification

| Criterion | Verification |
| --- | --- |
| C3-AC01 | A unit test over the source catalogue. |
| C3-AC02 | Unit tests of the translation over a feed entry written by hand to the Atom standard, read through the projection. |

Test responses for this task (owner, 2026-11-27): the feed held no entry on 2026-11-27, so the recorded empty feed serves the empty and failure cases, and every test that needs an ad, C3-AC02 and the company list criteria included, uses a feed whose entries are written by hand to the Atom standard. This is an exception to SH-AC03's recorded responses for this task only; no test contacts the site.
| C3-AC03 | None: superseded by the owner on 2026-12-03 (the terms of use are not checked in this task). |
| C3-AC04 | Integration tests through the worker's job with the recorded empty feed and with an HTML answer. |
