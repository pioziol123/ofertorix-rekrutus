# Sources

The Sources module is responsible for obtaining ads from external sources and keeping their content, origin, change history and availability information. It provides the other parts of the system with data for browsing and assessing offers. The description below sets out the module's responsibilities and the rules for interpreting fetched results.

## What the module covers

The basic object is the **source ad**, i.e. a specific entry published in one source. The same recruitment may be advertised in several places. Each of these ads has its own content, link, history and availability; a change to one does not settle the state of the others.

The module provides a catalogue of supported sources, lets you request a fetch of ads and check its progress and result. It stores the ads found and allows reading their current content and earlier versions.

Linking several ads to one job offer and presenting that offer belong to the Offers module. The Matching module uses the ad content when assessing the fit with the professional profile, and the Companies module when linking ads with organisations. The Sources module provides them with information about publications; it does not decide for them the assessment of an offer or the identity of the employer.

## How fetching works

Fetching concerns a chosen source and a set **scope**. The scope defines which ads are to be checked, for example through a choice of technology, experience level and limits on the number of results. It is set for a given run, so that its result can be related to what was actually meant to be fetched.

An **ad sync** is one execution of such a fetch. Results may arrive in many portions. The module keeps valid ads as they are received, so a later error does not wipe out the data already collected.

| Run state   | Meaning                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Pending     | The fetch has been requested and is waiting to start.                                                     |
| In progress | Fetching and saving of results is under way.                                                              |
| Complete    | The whole set scope was checked.                                                                          |
| Partial     | Useful results were obtained, but the whole scope was not checked or completeness could not be confirmed. |
| Failed      | No useful results could be obtained.                                                                      |

A complete run does not have to mean that all ads existing in a given source were fetched. Completeness refers to the set scope, not to the whole offer market. The result of a limited search may be complete and still not be enough to establish that another ad was removed.

A connector fetches the ads of sources built the same way, so one connector may serve many sources. Sources differ in how they provide data and in the information they pass on. The module takes these differences into account when fetching, but provides the ads in a consistent form, keeping their origin. If a source does not provide some information, its absence stays an unknown.

## Ad identity and history

An ad is recognised by its source and the ID given to it in that source. Fetching the same ad again, also in a different search scope, updates the existing record.

When an ad's content changes, the module keeps the new version without deleting the previous ones. Fetching identical content again does not create another version, and neither does content that differs only in the service's original record, the ad exactly as the service gave it ([RV](../../docs/specs/amk-zrodla-firmowe/requirements.md#rv)): the version keeps the record it was stored with, and each new version keeps the record it came with. Versions stored before this rule stay in the history as they are; the first fetch of such an ad brings the stored fingerprint of its current version to the rule instead of adding a version. This way the history shows changes to the publication, not just the fetch frequency.

Regardless of content changes, an **observation** is recorded: the information that a specific ad was found in a given run. An ad can therefore be observed again without a new version being created. Observations later make it possible to establish which known ads appeared in the sync results.

## How availability is established

Availability concerns a specific ad in its source. We establish it based on information about an ad that was found or, under specific conditions, on its absence from the results. These two situations require different grounds for a decision.

### Information about an ad that was found

Finding an ad in the results of active offers makes it possible to confirm its availability already during the fetch, also when the whole run ends as partial. There is no need to wait for the other ads to use information the source has already passed on.

However, the source returning the content does not always mean that the ad is still active. A source may also provide closed publications or ones whose validity date has already passed. That is why the given status and validity date must be taken into account together with the observation. The presence of an ad in the response does not cancel the information that it has expired.

Information that refers directly to a specific ad does not require a complete sync. If the source gives a validity date, its passing makes it possible to state expiry. If it gives neither a date nor a closed status, this information must not be filled in by guesswork.

### Ad missing from the results

Not finding an ad is not by itself evidence that it is unavailable. It may have been in the part of the results that was not fetched, outside the search scope or beyond the source's response limit.

For sources that allow conclusions to be drawn from an ad's absence, the module makes a separate assessment after the fetch ends. Marking an ad as unavailable requires all of the following:

- confirmation that the run was complete;
- the possibility of inferring unavailability from absence in the results of the given source;
- a comparison of the ads and observations concerning the same source and scope.

Whether an ad belonged to the scope is decided by the history of its observations in runs of that scope, not by the scope in which it was last seen. An ad seen earlier in the scope and absent from a complete run of that scope becomes unavailable. A later observation in any scope restores its availability.

If any of these conditions is not met, a missing observation leaves the ad's current availability unchanged. This applies both to a partial fetch and to a complete search whose results are not a basis for detecting removed ads.

### Example: an interrupted fetch

Suppose ad A was previously unavailable and ad B available. During the next fetch the source returned A as active, but the fetch was interrupted before it reached all the results.

A can be marked as available again: we have new information about its presence. B keeps its current state, because we do not know whether it disappeared or was in the part that was not fetched. Only a full check of the relevant scope, for a source that allows such inference, makes it possible to treat B's absence as grounds for unavailability.

## How to interpret the result

The module provides the ad content together with its history and information about what could be checked. The results of a partial fetch stay useful, but do not allow conclusions about the fate of the ads that were not found.

Unavailability at the source, expiry of an ad and the end of a recruitment are separate pieces of information. The removal or expiry of one publication does not settle the state of the other ads of the same offer or the end of the user's application. An ad's history stays available even when the publication itself is no longer active.

## Requesting a sync

The CLI, the application and the schedule request a sync through one operation. Runs are carried out by the worker through the shared queue and worker libraries ([B5](../../docs/specs/2ba-praca-w-tle/requirements.md#b5)); the rules hold for every source:

- A source has at most one unfinished run, pending or in progress, whatever the scope. A request that meets it creates nothing and returns that run, also when it asked for another scope. Different sources run in parallel, up to the worker's pool size. A request never interrupts a run in progress.
- The run's settings are fixed when it is requested. Equivalent parameters, in any order and from any entry point, are the same scope.
- Carrying out a run has 3 attempts of at most an hour each. An attempt that finds its run in progress, because the previous attempt was ended or lost, takes it over and keeps the ads saved before. When the last attempt fails, also when the worker died in it, the run ends partial when it saved an ad and failed otherwise, with the message "Worker interrupted; request a new import". Nothing else checks unfinished runs.
- The schedule requests each scheduled source (today SOLID.Jobs and every enabled company list) once per schedule day, through the same request, so a source with an unfinished run gets no second one; the occurrence is requested again once that run has finished. A finished manual run of the same day does not hold it back, and fetching again on the same day is allowed.

| Operation                             | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request (`requestSync`)               | Takes the source name, the source-specific scope input and the reason. Returns the run identifier at once and whether the source's existing unfinished run was returned. An unknown source (`UnknownConnectorError`), a disabled source (`SourceDisabledError`) and an invalid scope input end with an error and create nothing.                                                                                                                                                                                                                                                                                                                                                                   |
| Schedule (`requestScheduledSyncs`)    | Requests every enabled scheduled source whose schedule day has no scheduled run yet, and returns the runs it created. Safe to call from several processes at once. The periodic process calls it in each pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Panel request (`requestPanelSyncs`)   | Takes the source ids the page "Synchronizacje" checked ([T3](../../docs/specs/nq3-panel-synchronizacji/requirements.md#t3)) and requests each once, one by one and independently, in the fixed scope PHP · senior (a Polish portal with its present limits), started manually, through the request above. Returns per source requested (with the new run), already running (with the unfinished run), skipped (disabled or not in the catalogue) or not requested (any other failure, the queue’s refusal included, with nothing stored for it), and the counts of each. An empty list, or one with more sources than the catalogue, ends with `InvalidPanelSyncRequestError` and creates nothing. |
| Wait (`waitForSyncRun`)               | Reads the run every second, with no time limit, until it finishes, and returns it. Stopping the wait does not change the run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Run state (`readSyncState`)           | The state of a source: whether it is enabled and scheduled, a run by its identifier or the latest one, and the latest complete run; for the whole source or, given a scope input, for that scope.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Catalogue state (`readSourceCatalog`) | Every JobSpy and Polish portal with its catalogue data and its latest run, for the status commands of the command line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Company lists

A **company list** is a source that is one company's list of ads in an external recruitment service, e.g. the list of 1inch on Lever ([company list rules](../../docs/specs/amk-zrodla-firmowe/requirements.md#cl)). The list of company sources, held in the module's domain code, names for each one its service, the company's identifier there, the company name, the region the service is read from where it needs one and whether it is enabled. It owns the source id `<service>-<company identifier>` (on Ashby, which ignores the case of a board name, the identifier is the board name in lower case with each space replaced by a hyphen) and the display name `<company name> · <service>`; adding a company on a service with a connector is a new entry and needs no other change, and a withdrawn company is disabled, not removed. One place describes every catalogue source: its display name and whether its read ads carry the source name and the remote-work qualification, which for a company list reads the stored title, description and work mode.

Every company list is scheduled and marks ads absent from its complete sync unavailable. It ignores the scope a request carries and always reads its whole list; a filter the service applies exists only where the service's section names one, and no Lever, Ashby, Greenhouse or BambooHR list has one. Shared rules decide what is stored: an entry without an identifier or title, or repeated, is skipped and makes the sync incomplete; an entry whose title says it is not a job ad (an open application, a talent pool, a call for future openings) is skipped without that effect; an empty list is complete without a filter and incomplete with one. A list the service does not know fails the sync with a message saying it was not found. Each request to the service waits at most 30 s, a temporary failure is retried twice and a body over 20 MB fails the sync. The services with a connector are Lever ([L1](../../docs/specs/amk-zrodla-firmowe/requirements.md#l1)), Ashby ([AS](../../docs/specs/amk-zrodla-firmowe/requirements.md#as)), Greenhouse ([GH](../../docs/specs/amk-zrodla-firmowe/requirements.md#gh)), where each post of a board is its own ad, also one of several posts of one job, and BambooHR ([BH](../../docs/specs/amk-zrodla-firmowe/requirements.md#bh)), read on each company's own address. BambooHR gives an ad's content only in a separate read of that ad, so a sync reads the list and then each of its job ads one at a time; a read answered with an error or without the ad skips that ad and makes the sync incomplete, while a read that gets no answer after its retries, is too large or is deferred too long fails the sync. BambooHR answers a list it does not know with a redirect to its main site, which is the missing list.

## Public read of ads

Other modules read ads only through these operations, exported from the module's `index.ts`. They do not query the module's tables and do not interpret the content saved from a source.

| Operation                                  | Contract                                                                                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current ads (`readCurrentAds`)             | Takes a list of ad identifiers and returns those ads with their current content, in one query; unknown identifiers are skipped. Without a list it returns the whole catalogue and raises an error when it holds more than 10 000 ads. |
| Given versions (`readAdVersions`)          | Takes a list of version identifiers and returns, in one query, each version's content with its ad's identifier, observation dates, availability and expiry. Unknown identifiers are skipped.                                          |
| List of versions (`readAdVersionList`)     | Takes an ad identifier and returns the identifier and retrieval time of each of its versions, newest first.                                                                                                                           |
| Current versions (`readCurrentAdVersions`) | Takes a list of ad identifiers and returns, in one query, the identifier of each ad's current version.                                                                                                                                |

An ad in the response carries its identifier, the identifier of the version its content comes from (`versionId`) and the content in a unified form: title, company, link, description as plain text, skills, salaries with the origin of the amount, locations, level, working time, work mode, publication date, expiry date, availability, the first and last observation, whether it has expired, and, for sources in the catalogues, the source name and the remote-work qualification. The module translates the content saved from the source into this form when it reads it, because the saved content stays in the source's own form. An ad has expired when its expiry date passed before the moment of reading.

A title or company name that the source does not give as non-empty text comes back as the fixed text `missingAdTitle` ("Stanowisko bez nazwy") or `missingAdCompany` ("Firma niepodana"); spaces at the ends are removed. A consumer that must tell a missing value apart compares with these exported constants.

The reads take no row locks, so reading never delays a sync. A consumer that needs content and version to match reads the current version first and then the content of that version: the content then always belongs to the version it records, even when the ad changes in between.

## Sync history

The page "Synchronizacje" reads the history of syncs through two operations exported from `index.ts` ([T1](../../docs/specs/nq3-panel-synchronizacji/requirements.md#t1)). Their routes only pass the request on.

| Operation                        | Contract                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync history (`readSyncHistory`) | Takes the page address (sources, states, way of starting, period, page, number per page) and returns one page of runs of every scope, latest requested first, with the total, the page after clamping, the normalised filters and every catalogue source with its display name, whether it is enabled, whether it marks unavailable ads and the id of its queued or running run, if any. A value it cannot read gives its default. |
| Sync details (`readSyncDetails`) | Takes a run id and returns the run with its course, its stored error and its diagnostics as stored, or null for an unknown or malformed id.                                                                                                                                                                                                                                                                                        |

New and changed ads are not stored: a finished run's new ads are the ads it saw whose first observation lies between its start and its finish, and its changed ads are its new content versions less its new ads, never below zero. Both are null while the run is unfinished. The number of ads a run marked unavailable is stored ([T2](../../docs/specs/nq3-panel-synchronizacji/requirements.md#t2)): only a complete run of a source that marks unavailable ads records it, in the transaction that marks them and writes the final status, so an ad already unavailable is never counted; every other run, and every run finished before the count was recorded, keeps none. Both reads return it with each run, and the history read also returns the finish of the earliest run that recorded one, or none. The period is counted in Polish calendar days through the time library. The reads take no row locks; a run ending during a read shows its earlier or later state.

## Source health

The page "Synchronizacje" reads its summary strip and its warning through one operation exported from `index.ts`, `readSourceHealth` ([T4](../../docs/specs/nq3-panel-synchronizacji/requirements.md#t4)); its route only passes the request on. It takes no input and returns the number of queued or running runs and the sum of new ads of the runs finished in the last 24 hours, both over every catalogue source, the number of enabled sources whose latest finished run is partial or failed, and the warning list: each enabled source whose latest complete run finished more than 72 hours ago or never, or whose three latest finished runs failed, with its display name, the finish of its latest complete run or none and its reasons, alphabetically by name. Runs of every scope of a source count, ordered by finish time then id; new ads are counted as in the sync history. The thresholds are fixed in the module. Nothing is stored, and the read takes no row locks.

## Entries and directory layout

Besides the operations above, `index.ts` exports what the CLI scripts, the routes and the worker check or parse before they request a sync: the names of SOLID.Jobs and Himalayas, the JobSpy portal parser and its enabled check, the Polish portal scope input and its source parser, the schedule day under the configured sync time (`currentScheduleDay`, which the worker calls at start to check that time), and the connector registry the server builds at start. It also exports the job of carrying out a run with its job handler and failure handler, which the [Sources module plugin](../../plugins/sources.ts) registers for the worker, and the request the migration step makes for the runs the queue of the former path held. Views run in the browser, so they have a separate entry `view.ts`, which does not reach into server code: the label of the remote-work qualification, the source display names, the history's address rules, texts and grouping by day, the dialog, summary and "Uruchom ponownie" rules of requesting syncs from the panel, and the strip, warning list and warning filter of source health.

| Place                         | Contents                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| operation files               | Requesting, executing, ending and reading runs, saving batches, reading ads; the configured sync time.                                                                                                                                                           |
| `domain/`                     | The ad projection, the source catalogues and the list of company sources, the title rule of entries that are not job ads, the remote-work qualification, the run status, the schedule day, the source display names and the history's address and display rules. |
| `infrastructure/adapters/`    | The connector contract and registry, the shared parts of company list connectors, and one directory per connector with its portal client or helper process runner.                                                                                               |
| `infrastructure/persistence/` | Source ads and sync runs.                                                                                                                                                                                                                                        |
| `infrastructure/worker/`      | The job of carrying out a sync run.                                                                                                                                                                                                                              |
