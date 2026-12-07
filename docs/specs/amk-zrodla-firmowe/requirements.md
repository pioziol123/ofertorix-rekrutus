# Company lists and other new sources — Requirements

Basis: [PRD](PRD.md). Technical solution: [solution-design.md](solution-design.md). Concepts: [domain glossary](../../../GLOSSARY.md) and [ADR 0003](../../adr/0003-zrodlo-to-strona-z-ogloszeniami.md).

Each task of the epic has its own section here. Requirement IDs (`<section>-R..`) and criterion IDs (`<section>-AC..`) are stable, and the task cites its criteria by ID. Each criterion names the requirements it checks and how it is checked. `(owner, <date>)` cites the owner's decisions in the conversation of 27 November 2026.

<a id="words"></a>

## Words

*Source*, *connector*, *source ad*, *ad sync* (here *sync*), *complete source sync*, *incomplete source sync*, *failed sync* and *ad unavailable at the source* have their glossary meaning.

| Term | Meaning here |
| --- | --- |
| Company list | A source that is one company's list of ads in an external recruitment service, e.g. the list of 1inch on Lever. |
| List of company sources | The one list of every company list the application knows: for each, the service, the company's identifier on that service, the company name, the region the service reads it from, and whether it is enabled. |
| Enabled source | A source the application allows to sync. A disabled one keeps its history and ads, cannot be synced and is skipped by the daily schedule. |
| Daily schedule | The application's request of a sync of every scheduled source once per schedule day. |
| Source catalogue | Every source the application knows: the job portals it read before this epic and every company list, remocate and careers page this epic adds. The list of company sources is the part of it that this epic adds for company lists. |
| Job | One position a company recruits for. A service may list one job as several entries, e.g. one per location; whether those entries are one ad or several is stated per service. |
| The application | The job offers program itself, not an application for a job (the glossary's sense of applying). |
| Panel | The part of the page "Synchronizacje" where the owner requests syncs; its scope PHP · senior is the only scope it sends today. |
| Original record | The ad exactly as the service gave it, kept with each version of a source ad. |
| Collection task | The bd task `oferty-pracy-sz5`, which collects things to check or fix later; an item number cites one of them. |

<a id="shared"></a>

## Shared criteria

They apply to every task of the epic and are cited in each of them.

| Criterion | Acceptance condition | Check |
| --- | --- | --- |
| SH-AC01 | All of the project's automated quality checks pass: code rules and formatting, types, the application build, and automated tests including the tests on a real database. | Full run of the quality checks |
| SH-AC02 | Code created in the task belongs to the module that owns its data and rules and uses other modules only through their public operations, in line with the [architecture rules](../../architecture/moduly-i-zasady-kodu.md). | Code review |
| SH-AC03 | No automated test contacts an external service; tests of a connector use responses recorded from the service. | Code review |

<a id="cl"></a>

## Company list rules

Every company list of the epic follows these rules, whatever its service. The owner confirmed them for Lever on 2026-11-27 and extended them to every service the same day. The first task (L1) introduces the list of company sources; each later connector task adds its service's entries to it and proves the criteria below for its own service. A service section states only what differs: its companies, how its fields map, and any rule this section leaves to it.

### Requirements

| ID | Requirement |
| --- | --- |
| CL-R01 | The application knows one list of company sources. Each entry is one company list and names its service, the company's identifier on that service, the company name, the region or host the service is read from where the service needs one, and whether it is enabled. Adding a company on a service that has a connector is a new entry in this list and needs no other change. (owner, 2026-11-27) |
| CL-R02 | Each company list is a source of its own, with the identifier `<service>-<company identifier>`, e.g. `lever-1inch`, and the display name `<company name> · <service>`, e.g. "1inch · Lever". The identifier never changes once ads are stored under it. (owner, 2026-11-27) |
| CL-R03 | A company list appears wherever the application lists sources: the page "Synchronizacje", its choice of sources to sync, "Synchronizuj wszystkie", its history filter and its source warning. |
| CL-R04 | A sync of a company list fetches the ads the service returns for the list's fixed filter, whatever scope the request carries, including the panel's PHP · senior. A list has a filter only where its service section names one: the list is large and a filter the service applies itself keeps senior software engineering and developer roles (development, QA and test engineering, DevOps and platform, data engineering), checked against the list's ads of 2026-11-27. Every other list has no filter and is fetched whole. PHP is never part of a filter. Ads are never filtered by the application after fetching. (owner, 2026-11-27) |
| CL-R05 | The daily schedule requests a sync of every enabled company list once per schedule day. (owner, 2026-11-27) |
| CL-R06 | A company list marks unavailable ads: an ad seen in earlier syncs of the list and absent from its complete sync becomes unavailable at the source. An ad that leaves the list's filter is absent in this sense. (owner, 2026-11-27) |
| CL-R07 | An ad from a company list carries the company name from the list of company sources, shows its source's display name, and gets the assessment of whether it can be done remotely from Poland, as ads from Himalayas and the JobSpy portals get it. Information the service does not give stays unknown; a salary given only as text inside the description is not read. (owner, 2026-11-27) |
| CL-R08 | A sync of a company list is complete when the service returned the whole list, every ad in it has an identifier and a title and appears once, and, where the service gives an ad's content only in a separate read, every such read succeeded. An ad without an identifier or a title, or whose separate read failed, is skipped; the other ads are stored and the sync is incomplete. (owner, 2026-11-27) |
| CL-R09 | A list without a filter that the service returns empty gives a complete sync with no ads, so every known ad of that list becomes unavailable at the source. A list with a filter that comes back empty gives an incomplete sync, and its known ads keep their availability, because a renamed department or category returns an empty answer without an error. (owner, 2026-11-27) |
| CL-R10 | A list the service says does not exist gives a failed sync whose message says the list was not found; the known ads of that list keep their availability. Where the service answers a missing list the same way as an empty one, its section states how the missing list is recognised. (owner, 2026-11-27) |
| CL-R11 | A temporary failure of the service or the network is retried twice; when it persists, the sync fails and the known ads keep their availability. One request to the service lasts at most 30 seconds, and a response larger than 20 MB fails the sync. (owner, 2026-11-27) |
| CL-R12 | A company is withdrawn by disabling its entry, not by removing it, so its history and ads keep its display name. A disabled company list cannot be synced and is skipped by the daily schedule. (owner, 2026-11-27) |
| CL-R13 | An entry of a company list that is not a job ad but an open, spontaneous or general application, a talent pool (also one naming a role, e.g. "Talent Pool: Fullstack Engineer") or a call for future openings is skipped and is not stored; skipping it does not make the sync incomplete. Such entries are recognised by their title alone, by one rule shared by every service; on Recruitee also by the tag "talentpool". A title that names a role without such words is kept even when its description says the opening is permanent or collects candidates (e.g. Automattic "Experienced Software Engineer", lemlist "Top talent wanted"). (owner, 2026-11-27) |

### Acceptance criteria

Each connector task proves these for every company list of its service, with recorded responses of that service.

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CL-AC01 | CL-R01, CL-R02 | Every company list of the service named in the task's section is in the application's source catalogue with the identifier and display name of CL-R02, and no two sources share an identifier. | Automated test |
| CL-AC02 | CL-R01 | A test adds an entry for another company on the service to the list of company sources and nothing else; the application then knows that company list as a source with its identifier and display name, and syncs it. | Automated test |
| CL-AC03 | CL-R03 | The history read of the page "Synchronizacje", its source health read and its request of syncs from the panel include every enabled company list of the service with its display name. | Automated test on a real database |
| CL-AC04 | CL-R04 | A sync of a company list requested with the panel's scope PHP · senior and one requested with no scope both send the same request to the service, carrying the list's filter or none, and store every ad of the recorded response. | Automated test on a real database |
| CL-AC05 | CL-R05, CL-R12 | On a schedule day the schedule requests one sync of every enabled company list of the service, and none of a disabled one. | Automated test on a real database |
| CL-AC06 | CL-R06 | Given a company list whose earlier sync stored ads A and B, when a complete sync returns only A, B becomes unavailable at the source and A stays available, and the sync records one ad marked unavailable. | Automated test on a real database |
| CL-AC07 | CL-R07 | An ad of the service read through the application's read of current ads carries the company name from its entry, its source's display name and a remote-work assessment; an ad whose text says remote work is limited to the United States is assessed as excluded. | Automated test |
| CL-AC08 | CL-R08 | A response with one ad lacking a title and one ad repeated (and, for a service with separate reads of each ad, one such read failing) gives an incomplete sync that stores every other ad once, and no ad of that list becomes unavailable. | Automated test on a real database |
| CL-AC09 | CL-R09 | Given a company list with stored available ads, an empty answer gives, for a list without a filter, a complete sync with no ads that marks every one of those ads unavailable at the source, and, for a list with a filter, an incomplete sync after which each of them stays available. | Automated test on a real database |
| CL-AC10 | CL-R10 | A missing list, in the form the service answers it, gives a failed sync whose message says the list was not found, and each stored ad of the list that was available before the sync stays available. | Automated test on a real database |
| CL-AC11 | CL-R11 | A server error answered to the first request and to both retries fails the sync after three requests; a response larger than 20 MB fails the sync; a request with no answer within 30 seconds counts as failed. In each case the list's stored available ads stay available. | Automated test |
| CL-AC12 | CL-R12 | A disabled company list cannot be requested, its earlier syncs stay in the history with its display name, and its ads keep its display name. | Automated test on a real database |
| CL-AC13 | CL-R13 | A recorded response holding the titles "General Application", "Talent Pool: Fullstack Engineer (m/f/d)", "Join our Talent Community to learn about future job opportunities!", "Account Executive - EMEA - Future opportunities" and "Please send us your CV - Spontaneous Application", and the real titles "General Counsel", "Application Security Engineer", "Talent Acquisition Partner", "Experienced Software Engineer" and "Top talent wanted", stores exactly the five real titles, and the sync is complete. | Automated test on a real database |

<a id="rv"></a>

## RV. A change of an ad ignores the service's original record (`oferty-pracy-amk.39`)

Every source keeps, with each version of an ad, the service's original record: the ad exactly as the service gave it. Some services change that record without changing the ad, e.g. a count of days since publication, so the application stores a new version that differs from the previous one in nothing the owner sees, and the owner's match assessment of the ad becomes stale. In the local database on 2026-12-03, 83 of the 85 later versions of No Fluff Jobs ads were of this kind, as were 39 of Just Join IT, 22 of theprotocol, 9 of Bulldogjob, 4 of Himalayas and 2 of Naukri. Out of scope: removing versions of this kind that are already stored. The connector tasks of this epic depend on this task.

| ID | Requirement |
| --- | --- |
| RV-R01 | For every source, a sync gives an ad a new version only when its content without the service's original record differs from its current version. The original record is still kept with every new version. (owner, 2026-12-03) |
| RV-R02 | An ad whose only change is in the service's original record keeps its current version, record included, and is recorded as seen by the sync as any other ad. (owner, 2026-12-03) |
| RV-R03 | An ad stored before this task gets no new version from its first sync after this task when its content without the service's original record equals its current version, so the owner's match assessments of such ads stay current. (owner, 2026-12-03) |
| RV-R04 | Versions stored before this task stay in the ad change history as they are. (owner, 2026-12-03) |

| ID | Requirements | Criterion | How it is checked |
| --- | --- | --- | --- |
| RV-AC01 | RV-R01, RV-R02 | An ad synced twice, the second time with only its original record changed, has one version, with the record of the first sync, and the second sync records it as seen and counts no new version. | Automated test on a real database |
| RV-AC02 | RV-R01 | An ad synced twice, the second time with a changed title and a changed original record, has two versions, the second holding the new title and the new record. | Automated test on a real database |
| RV-AC03 | RV-R03 | An ad stored as before this task, with a match assessment of its current version, synced with the same content and a changed original record, gets no new version and its assessment is not stale; synced again with a changed description, it gets a new version. | Automated test on a real database |
| RV-AC04 | RV-R04 | An ad with two stored versions that differ only in the original record keeps both in its change history after a sync under this task. | Automated test on a real database |

Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-12-03: the original record is kept; it is ignored when deciding whether an ad changed; the rule holds for every source, not a list of affected ones; the work is its own task before the connector tasks.

<a id="l1"></a>

## L1. Lever and the list of company sources (`oferty-pracy-amk.1`)

Depends on: none. Every other connector task of the epic depends on it.

### Scope

The application syncs the lists of nine companies on Lever, each as its own source, under the [company list rules](#cl). This task introduces the list of company sources that later connector tasks extend. Out of scope: adding a company from inside the application, any change to the page "Synchronizacje", and spreading the syncs of many sources over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| L1-R01 | The list of company sources holds nine company lists on Lever: 1inch (`1inch`), Contentsquare (`contentsquare`), Truv (`truv`), Metabase (`metabase`), Superside (`superside`), Toptal (`toptal`) and Fly.io (`fly`), read in the US region, and Coinspaid (`coinspaid`) and Finom (`pnlfin`), read in the EU region. All are enabled. (owner, 2026-11-27) |
| L1-R02 | An ad from Lever carries: the title; the link to the ad on Lever; a description made of Lever's main description, its lists (such as requirements and responsibilities) and its additional information; every location Lever gives; the work mode (remote, hybrid or office), unknown when Lever gives none; the working time as Lever's text, e.g. "Full-time" or "Contractor"; the salary range with its currency and period, given by the employer, when Lever gives a range; and the publication date. The experience level and the expiry date are unknown. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| L1-AC01 | L1-R01 | The source catalogue contains the nine company lists of L1-R01 as "1inch · Lever", "Contentsquare · Lever", "Truv · Lever", "Metabase · Lever", "Superside · Lever", "Toptal · Lever", "Fly.io · Lever", "Coinspaid · Lever" and "Finom · Lever", each enabled and each read in the region L1-R01 names. | Automated test |
| L1-AC02 | L1-R02 | Each field of an ad stored from a recorded Lever response, read through the application's read of current ads, has the value L1-R02 names: title, link, description containing the main text, the lists and the additional information, locations, work mode for each of remote, hybrid, office and none given, working time, salary with currency, period and employer origin when a range is given and none otherwise, publication date, and unknown experience level and expiry date. | Automated test |

Company list criteria for Lever: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: one task for the connector and the list; all nine companies; the company list rules; adding a company as an entry in code.
- Observed on 2026-11-27: each of the nine lists answered the public read (132 ads in all), and a board that does not exist answered "not found". The recorded responses for the tests are recorded by the task itself (see the design's verification of the company list criteria).
- No open question blocks the task.

<a id="as"></a>

## AS. Ashby (`oferty-pracy-amk.2`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of 87 companies on Ashby, each as its own source, under the [company list rules](#cl). This task adds the Ashby connector and the Ashby entries of the list of company sources. Out of scope: Toggl (moved to epic `oferty-pracy-pob`), Shopify and Deel (no usable public list), and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| AS-R01 | The list of company sources holds these company lists on Ashby, all enabled. From the owner's list: Block Labs (`block-labs`), Cyberhaven (`Cyberhaven`), lemlist (`lemlist`), Ruby Labs (`ruby-labs`), Chili Piper (`chilipiper`), RoomPriceGenie (`roompricegenie`), TheyDo (`theydo`), Zapier (`zapier`), Keyrock (`keyrock`), Tiger Data (`tigerdata`), Patrianna (`patrianna`). From the Async Jobs catalogue: 1Password (`1password`), Lightdash (`lightdash`), Deepnote (`deepnote`), Teleport (`goteleport`), Kit (`kit`), Linear (`linear`), LocalStack (`localstack`), Maze (`mazedesign`), Mistral AI (`mistral.ai`), n8n (`n8n`), Supabase (`supabase`), Trigger.dev (`triggerdev`), Expensify (`expensify`), Help Scout (`helpscout`), Kraken (`kraken.com`), Nango (`nango`), Oyster (`oyster`), RevenueCat (`revenuecat`), TestGorilla (`testgorilla`), ClickHouse (`clickhouse`), Docker (`docker`), ElevenLabs (`elevenlabs`), Resend (`resend`), Temporal (`temporal`), PostHog (`posthog`), Buffer (`buffer`), Weaviate (`weaviate`), Sticker Mule (`stickermule`), DuckDuckGo (`duck-duck-go`), PandaDoc (`pandadoc`). Raycast (`raycast`, empty on 2026-11-27). From the Scribble portfolio: Hadrian (`hadrian-automation`), Baseten (`baseten`), WHOOP (`whoop`), Cowboy Space (`cowboyspace`), BrainCo (`brainco`), AeroVect (`AeroVect`), Parallel (`parallel`), Swarm Aero (`swarmaero`), Abridge (`Abridge`), Omni (`omni`), Sunday (`sunday`), XDOF (`XDOF`), Periodic Labs (`periodic-labs`), CuspAI (`cuspai`), Droyd (`droyd`), Chai Discovery (`chaidiscovery`), AIUC (`aiuc`), Applied Compute (`Applied Compute`), Capable (`Capable`), General Intuition (`generalintuition-medal`), Town (`town`), Luminai (`luminai`), SuperDial (`superdial`), Adaptive Security (`adaptivesecurity`), Veeda AI (`veeda-ai`), Well Theory (`welltheory`), Lance (`Lance`), Lapel (`lapel`), Laurel (`laurel`), Lightspark (`lightspark`), Mysten Labs (`mystenlabs`), Raindrop (`Raindrop`), Sabi (`sabi`), American Terawatt (`American Terawatt`), Titan (`titan`), Critical Energy (`critical-energy`), Ditto AI (`dittoai`), MotherDuck (`MotherDuck`), Gridwise (`gridwise`), Poolside (`poolside`), The Academy SF (`theacademysf`), Public Interest Co (`publicinterestco`), Tachyon (`tachyon`), Guild (`guild`), Synctera (`synctera`). The identifiers of WHOOP, Lightspark, Sabi and Tachyon were found by trying the name and confirmed by the ad text on 2026-11-27. (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| AS-R02 | An ad from Ashby carries: the title; the link to the ad on Ashby; the description as Ashby gives it; the main location and every other location Ashby gives; the work mode (remote, hybrid or office), unknown when Ashby gives none; the working time as Ashby's employment type, e.g. full-time, part-time, contract or internship; every salary range Ashby gives with its currency and period, given by the employer, where equity, commission and bonus are not salary; and the publication date. The experience level and the expiry date are unknown. |
| AS-R03 | Ashby ignores the case of a board name, and two board names contain a space. The source identifier is `ashby-` followed by the board name in lower case with each space replaced by a hyphen, e.g. `ashby-cyberhaven` and `ashby-applied-compute`; the list is read with the board name as written in AS-R01. (owner, 2026-12-03) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| AS-AC01 | AS-R01, AS-R03 | The source catalogue contains the 87 company lists of AS-R01, each enabled, with the identifier of AS-R03 and the display name `<company name> · Ashby` using the company name AS-R01 gives, e.g. "Zapier · Ashby", "Mistral AI · Ashby", "Applied Compute · Ashby" (`ashby-applied-compute`) and "Raycast · Ashby". | Automated test |
| AS-AC02 | AS-R02 | Each field of an ad stored from a recorded Ashby response, read through the application's read of current ads, has the value AS-R02 names: title, link, description, main and other locations, work mode for each of remote, hybrid, office and none given (including a hybrid ad that Ashby also flags as remote, which is hybrid), working time, one salary per salary range with currency and period, no salary from an equity-only or bonus-only compensation, publication date, and unknown experience level and expiry date. | Automated test |

Company list criteria for Ashby: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every Ashby list follows the company list rules with no filter and is fetched whole; the companies of AS-R01 (the owner's list, the Async Jobs catalogue, Raycast and the Scribble portfolio boards found on Ashby); Toggl moves to epic `oferty-pracy-pob`.
- Confirmed by the owner on 2026-11-27: the company names of AS-R01 as written, also those of the Scribble portfolio boards (from Hadrian to Synctera), which were written from the board identifier and the portfolio; they give the display names of AS-AC01.
- Observed on 2026-11-27: every board of AS-R01 answered the public read in one request; the largest, Mistral AI, held 267 ads in 3.4 MB; a board that does not exist answered "not found"; Raycast answered an empty list. Patrianna's list on Breezy HR was empty on 2026-11-22, so Patrianna is read only on Ashby.
- PandaDoc keeps a list on both Ashby and Greenhouse (11 ads each on 2026-11-27); both are sources, and the same ad from both is grouped into one job offer as the PRD's risk "The same ad from two sources" describes.
- Confirmed by the owner on 2026-12-03: AS-R03, the identifier rule for board names with capitals or spaces.
- Open: Proximal's board answered with no ads and may be unlisted; it is left out until the owner confirms the board. Blocks nothing.

<a id="gh"></a>

## GH. Greenhouse (`oferty-pracy-amk.3`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of 42 companies on Greenhouse, each as its own source, under the [company list rules](#cl). This task adds the Greenhouse connector and the Greenhouse entries of the list of company sources. Out of scope: Whatnot (its Greenhouse board is gone), Automattic's own page, and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| GH-R01 | The list of company sources holds these company lists on Greenhouse, all enabled. From the owner's list: Goodnotes (`goodnotes`), Starburst (`starburst`), Nebius (`nebius`), Smartcat (`smartcatplatforminc`), Fundraise Up (`fundraiseup-usa`), Binance (`binance`), Toloka (`toloka`), Remote.com (`remotecom`, empty on 2026-11-27). From the Async Jobs catalogue: Canonical (`canonical`), Grafana Labs (`grafanalabs`), Sourcegraph (`sourcegraph91`), AssemblyAI (`assemblyai`), Ledgy (`ledgy`), Lokalise (`lokalise`), Airbnb (`airbnb`), Chainguard (`chainguard`), Cloudflare (`cloudflare`), Coinbase (`coinbase`), Customer.io (`customerio`), Datadog (`datadog`), Elastic (`elastic`), GitLab (`gitlab`), Mozilla (`mozilla`), Stripe (`stripe`), Tailscale (`tailscale`), Wikimedia Foundation (`wikimedia`), Ghost (`ghost`), Pulumi (`pulumicorporation`), PandaDoc (`pandadoc`). For dbt Labs: Fivetran (`fivetran`). From the Scribble portfolio: Varda Space Industries (`vardaspace`), Stoke Space (`stokespacetechnologies`), Panthalassa (`panthalassa`), Peregrine Technologies (`peregrinetechnologies`), BVNK (`bvnk`), Orb (`withorb`), Karat (`karat`), General Legal (`generallegalllp`), Aptos Labs (`aptoslabs`), Seso (`sesolabor`), Omen AI (`omenai`), Vivodyne (`vivodyne`). The identifiers of Stoke Space and Panthalassa were found by trying the name and confirmed by the ad text on 2026-11-27. (owner, 2026-11-27) |
| GH-R02 | An ad from Greenhouse carries: the title; the link Greenhouse gives for the ad, which on some boards leads to the company's own careers page; the description as Greenhouse gives it; the location as Greenhouse's text; every pay range Greenhouse gives as a structured range, with its currency, given by the employer, and with an unknown period, because Greenhouse states the period only in the range's text; and the publication date. The work mode, the working time, the experience level and the expiry date are unknown: Greenhouse gives them only in fields each company defines for itself, which are not read. The company name comes from the entry, not from the ad. (owner, 2026-11-27) |
| GH-R03 | Each post on a Greenhouse board is its own ad, also when a company publishes one job as several posts, e.g. one per country or language; such posts are not repeated ads in the sense of CL-R08, and joining them is left to the grouping of source ads into job offers. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| GH-AC01 | GH-R01 | The source catalogue contains the 42 company lists of GH-R01, each enabled, as `<company name> · Greenhouse` with the company name GH-R01 gives, e.g. "Stripe · Greenhouse", "Fivetran · Greenhouse" (`greenhouse-fivetran`) and "BVNK · Greenhouse". | Automated test |
| GH-AC02 | GH-R02 | Each field of an ad stored from a recorded Greenhouse response, read through the application's read of current ads, has the value GH-R02 names: title, link (also one leading to the company's own page), description as readable text, location, one salary per pay range with currency, employer origin and unknown period and none when no range is given, publication date, the company name of the entry when the post names the company differently (e.g. with the suffix "- USA"), and unknown work mode, working time, experience level and expiry date. | Automated test |
| GH-AC03 | GH-R03 | A recorded response with two posts of one job for two countries stores two ads, each with its own link and location, and the sync is complete. | Automated test on a real database |

Company list criteria for Greenhouse: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every Greenhouse list follows the company list rules with no filter and is fetched whole; the companies of GH-R01, dbt Labs read as the Fivetran board under the name "Fivetran"; each post is its own ad; the company name comes from the entry.
- Confirmed by the owner on 2026-11-27: the company names of GH-R01 as written, also those of the Scribble portfolio boards (from Varda Space Industries to Vivodyne), which were written from the board identifier and the portfolio; they give the display names of GH-AC01.
- Observed on 2026-11-27: every board of GH-R01 answered the public read in one request; the largest body was Cloudflare's, 533 ads in 9.5 MB; Remote.com answered an empty list; a board that does not exist answered "not found". 791 of 4 304 posts were extra per-country or translated posts of another post's job. Pay ranges appeared on 12 of 28 boards; pay written only inside the description is not read (CL-R07).
- PandaDoc keeps a list on both Ashby and Greenhouse; both are sources, and the same ad from both is grouped into one job offer.
- Observed on 2026-11-27: Greenhouse has one read address; BVNK, whose ad pages are on the EU job board, answers on it with 43 ads.

<a id="bh"></a>

## BH. BambooHR (`oferty-pracy-amk.4`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of seven companies on BambooHR, each as its own source, under the [company list rules](#cl). This task adds the BambooHR connector and the BambooHR entries of the list of company sources. Out of scope: Fortris (its BambooHR list is gone) and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| BH-R01 | The list of company sources holds seven company lists on BambooHR, each read on the company's own BambooHR address `<identifier>.bamboohr.com`, all enabled: Chainstack (`chainstack`), Mercuryo (`mercuryo`), ToYou (`toyou`), Prezi (`prezi`), Wildix (`wildix`), Appewa (`appewa`, empty on 2026-11-27) and, from the Scribble portfolio, Verto (`verto`). (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| BH-R02 | An ad from BambooHR carries: the title; the link to the ad on BambooHR; the description from the ad's own read; the location made of the city, the state or province and the country BambooHR gives; the work mode, remote or office as BambooHR marks it and unknown otherwise; the working time as BambooHR's text; the experience level as BambooHR's minimum experience, e.g. "Mid-level", unknown when not given; and the publication date. The salary and the expiry date are unknown. |
| BH-R03 | BambooHR gives an ad's description only in a separate read of that ad, so a sync reads the list once and then each ad once. A read of an ad that fails, also because the ad is gone by then, skips that ad and makes the sync incomplete (CL-R08). (owner, 2026-11-27) |
| BH-R04 | BambooHR answers a list that does not exist by redirecting the request to BambooHR's main site; that answer is a missing list (CL-R10). |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| BH-AC01 | BH-R01 | The source catalogue contains the seven company lists of BH-R01, each enabled and read on its company's address, as "Chainstack · BambooHR", "Mercuryo · BambooHR", "ToYou · BambooHR", "Prezi · BambooHR", "Wildix · BambooHR", "Appewa · BambooHR" and "Verto · BambooHR". | Automated test |
| BH-AC02 | BH-R02, BH-R03 | Each field of an ad stored from a recorded BambooHR list and the recorded read of that ad, read through the application's read of current ads, has the value BH-R02 names: title, link, description from the ad's read, location, work mode for each of remote, office and none given, working time, experience level when given and unknown otherwise, publication date, and unknown salary and expiry date. | Automated test |
| BH-AC03 | BH-R03 | A sync of a recorded list of three ads sends one list request and one read per ad, and stores the three ads with their descriptions. | Automated test on a real database |

Company list criteria for BambooHR: CL-AC01 to CL-AC13 (CL-AC10 with the redirect of BH-R04; CL-AC08 with a failed read of one ad). Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every BambooHR list follows the company list rules with no filter and is fetched whole; the companies of BH-R01; one read per ad under CL-R08, within 30 seconds per request, 20 MB per response and the run's one-hour limit.
- Observed on 2026-11-27: each list answered in one request with a total equal to its number of ads (Wildix, the largest, 13 ads, so 14 requests); Appewa answered an empty list; a list that does not exist answered with a redirect to BambooHR's main site and no content; a read of an unknown ad answered "not found". No ad gave a salary, and none was marked hybrid.
- Open: BambooHR's form of a salary and of a hybrid work mode was not seen; both stay unknown until an ad shows them. Blocks nothing.

<a id="tt"></a>

## TT. Teamtailor (`oferty-pracy-amk.5`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of nine companies on Teamtailor, each as its own source, under the [company list rules](#cl). Teamtailor recognises a company by the host of its careers site, often the company's own domain, so each entry names its host. Out of scope: TecAlliance's German vocational-training list, a filter of any list, and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| TT-R01 | The list of company sources holds nine company lists on Teamtailor, each read from its careers host: Sweatcoin (`sweatcoin`, host `sweatcoin.teamtailor.com`), Àlber Blanc (`alberblanc`, `alberblanc.teamtailor.com`), Noda (`noda`, `join.noda.live`), Playnetic (`playnetic`, `careers.playnetic.com`), Replika (`replika`, `careers.replika.com`), TecAlliance (`tecalliance`, `career.tecalliance.net`), FXC Intelligence (`fxcintel`, `fxcintel.teamtailor.com`), Utorg (`utorg`, `utorg.teamtailor.com`) and Korial (`korial`, `careers.korial.com`). All are enabled and none has a filter; FXC Intelligence and Korial are empty today. (owner, 2026-11-27, also the name "Korial"; identifiers owner, 2026-12-03) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| TT-R02 | An ad from Teamtailor carries: the title; the link to the ad on the company's careers site; the description as Teamtailor gives it; every location Teamtailor gives; the work mode (remote for fully remote, hybrid, office for on-site), unknown when Teamtailor gives none or says none; and the publication date. The working time, the salary, the experience level and the expiry date are unknown: Teamtailor's public list does not give them. (owner, 2026-11-27) |
| TT-R03 | Teamtailor gives at most a set number of ads per answer, no total and no fixed order. A sync reads the list in pages of up to 1000 ads, each page continuing after the ads already read, until a page holds fewer than 1000 ads. An ad that appears on two pages counts as repeated under CL-R08, so the sync is incomplete. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| TT-AC01 | TT-R01 | The source catalogue contains the nine company lists of TT-R01 as "Sweatcoin · Teamtailor", "Àlber Blanc · Teamtailor", "Noda · Teamtailor", "Playnetic · Teamtailor", "Replika · Teamtailor", "TecAlliance · Teamtailor", "FXC Intelligence · Teamtailor", "Utorg · Teamtailor" and "Korial · Teamtailor", each enabled, without a filter and read from the host TT-R01 names. | Automated test |
| TT-AC02 | TT-R02 | Each field of an ad stored from a recorded Teamtailor response, read through the application's read of current ads, has the value TT-R02 names: title, link, description, locations, work mode for each of fully remote, hybrid, on-site and none, publication date, and unknown working time, salary, experience level and expiry date. | Automated test |
| TT-AC03 | TT-R03 | A recorded list answered in two pages, the first holding 1000 ads and the second fewer, stores the ads of both pages and the sync is complete; when the second page repeats an ad of the first, every other ad is stored once and the sync is incomplete. | Automated test |

Company list criteria for Teamtailor: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: all nine companies; no filter on any list, although Teamtailor can filter by department (Replika's list is all engineering anyway); reading in pages of 1000 until a short page; the shared title rule, which also skips Noda's two "(Talent Pool)" entries.
- Observed on 2026-11-27: 52 ads in all (Sweatcoin 2, Àlber Blanc 14, Noda 4, Playnetic 7, Replika 3, TecAlliance 17, Utorg 5, FXC Intelligence 0, Korial 0); without a page size Teamtailor returns at most 100 ads; an unknown host answered "not found"; an empty list answered a feed without ads. `playnetic.teamtailor.com` and `fxcintelligence.teamtailor.com` answered "not found", so Playnetic is read from its own domain and FXC Intelligence from `fxcintel.teamtailor.com`. <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
- Confirmed by the owner on 2026-12-03: the company identifiers in TT-R01; for a list on the company's own host the identifier is the company's short name. They become part of each source's identifier and cannot change once ads are stored.
- Confirmed by the owner on 2026-11-27: the company names of TT-R01 as written; the list on `careers.korial.com`, which the 2026-11-22 research named "Energy Robotics", is named "Korial". <!-- altitude-ok: a company list is identified by its address or identifier on the service -->

<a id="wk"></a>

## WK. Workable (`oferty-pracy-amk.6`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of seven companies on Workable, each as its own source, under the [company list rules](#cl). This task adds the Workable connector and the Workable entries of the list of company sources. Out of scope: Onodrim (no board found under its name) and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| WK-R01 | The list of company sources holds seven company lists on Workable, all enabled: BrandBastion (`brandbastion`), Feeld (`feeldco`), TheSoul Publishing (`thesoul-publishing-1`), Infiterra (`infiterra`, empty on 2026-11-27), Hugging Face (`huggingface`), Doist (`doist`, empty on 2026-11-27) and, from the Scribble portfolio, Checkmate (`usemate`). (owner, 2026-11-27) |
| WK-R02 | An ad from Workable carries: the title; the link to the ad on Workable; the description as Workable gives it, which includes the requirements; every location Workable gives for the job; the work mode remote when Workable marks the job as remote work and unknown otherwise, because Workable has no mark for hybrid or office work; the working time as Workable's text, e.g. "Full-time", unknown when empty; the experience level as Workable's text, e.g. "Mid-Senior level"; and the publication date, a day without a time. The salary and the expiry date are unknown. |
| WK-R03 | Workable lists a job once per location. Entries with the same job identifier are one ad whose locations are those of all its entries; they are not repeated ads in the sense of CL-R08 and do not make the sync incomplete. |
| WK-R04 | Requests to Workable start apart by a pause chosen at random between 4 and 10 seconds, also when several Workable lists sync at the same time, because Workable refused requests sent without a pause on 2026-11-27. (owner, 2026-12-03) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| WK-AC01 | WK-R01 | The source catalogue contains the seven company lists of WK-R01, each enabled, as "BrandBastion · Workable", "Feeld · Workable", "TheSoul Publishing · Workable", "Infiterra · Workable", "Hugging Face · Workable", "Doist · Workable" and "Checkmate · Workable". | Automated test |
| WK-AC02 | WK-R02 | Each field of an ad stored from a recorded Workable response, read through the application's read of current ads, has the value WK-R02 names: title, link, description containing the requirements, locations, work mode remote for a remote job and unknown for any other, working time when given and unknown when empty, experience level, publication date, and unknown salary and expiry date. | Automated test |
| WK-AC03 | WK-R03 | A recorded response in which one job appears in three entries for three locations stores one ad with the three locations, and the sync is complete. | Automated test on a real database |
| WK-AC04 | WK-R04 | Two Workable syncs carried out at the same time send their requests at least 4 and at most 10 seconds apart. | Automated test |

Company list criteria for Workable: CL-AC01 to CL-AC13; CL-AC08 is proved with an ad lacking a title only, because a repeated job is one ad under WK-R03. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every Workable list follows the company list rules with no filter and is fetched whole, Feeld included; the companies of WK-R01, with Doist (empty) and Checkmate; Onodrim left out.
- Observed on 2026-11-27: every list of WK-R01 answered in one request (largest 101 KB); Infiterra and Doist answered an empty list; a board that does not exist answered "not found"; BrandBastion's six entries were one job in six locations; requests sent in quick succession were refused as too many, and none was refused with 4 to 8 seconds between them.
- The company name comes from the entry: Workable names TheSoul Publishing's account "TheSoul Group".
- Confirmed by the owner on 2026-12-03: WK-R04, a random pause of 4 to 10 seconds between Workable requests. The pause holds within one worker process; two processes may each send a Workable request at the same moment, which the owner accepts (a refused request is retried).

<a id="rc"></a>

## RC. Recruitee (`oferty-pracy-amk.7`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of four companies on Recruitee, each as its own source, under the [company list rules](#cl). This task adds the Recruitee connector and the Recruitee entries of the list of company sources. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| RC-R01 | The list of company sources holds four company lists on Recruitee, each read on its careers host, all enabled: Hostaway (`hostaway`, host `careers.hostaway.com`), Novakid (`novakidteachers`, host `novakidteachers.recruitee.com`), Red Sky (`redsky`, host `redsky.recruitee.com`) and Wallarm (`wallarm`, host `wallarm.recruitee.com`, empty on 2026-11-27). (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| RC-R02 | An ad from Recruitee carries: the title; the link to the ad on the company's careers page; a description made of Recruitee's description and its requirements; every location Recruitee gives; the work mode (remote, hybrid or office) as Recruitee marks it, unknown when none is marked; the working time as Recruitee's employment type, e.g. permanent full-time or contract; the salary range with its currency and period (year or month), given by the employer, when Recruitee gives one; the experience level as Recruitee gives it; the publication date; and the expiry date when Recruitee gives a closing date. The company name comes from the entry, not from the ad. |
| RC-R03 | An offer tagged "talentpool", in any case and with or without spaces or hyphens, is not a job ad and is skipped under CL-R13, whatever its title, e.g. Red Sky's talent-pool entries with job-like titles. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| RC-AC01 | RC-R01 | The source catalogue contains the four company lists of RC-R01, each enabled and read on the host RC-R01 names, as "Hostaway · Recruitee", "Novakid · Recruitee", "Red Sky · Recruitee" and "Wallarm · Recruitee". | Automated test |
| RC-AC02 | RC-R02 | Each field of an ad stored from a recorded Recruitee response, read through the application's read of current ads, has the value RC-R02 names: title, link, description containing the main text and the requirements, locations, work mode for each of remote, hybrid, office and none marked, working time, salary with currency, period and employer origin when given and none otherwise, experience level, publication date, expiry date when a closing date is given and unknown otherwise, and the entry's company name. | Automated test |
| RC-AC03 | RC-R03 | A recorded response holding a real ad and two offers with job-like titles tagged "talentpool" and "Talent-Pool" stores only the real ad, and the sync is complete. | Automated test on a real database |

Company list criteria for Recruitee: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every Recruitee list follows the company list rules with no filter and is fetched whole, Hostaway included; the companies of RC-R01; the "talentpool" tag marks entries that are not job ads.
- Observed on 2026-11-27: each list answered in one request (largest 265 KB); Wallarm answered an empty list; a list that does not exist answered "not found"; Red Sky held six entries tagged "talentpool" and the entry "Open Call For Founders"; no ad on the listed boards gave a salary. Red Sky is a startup studio that lists the ads of its companies; they appear under "Red Sky".
- Observed on 2026-11-27: `wallarm.recruitee.com` answers an empty list. <!-- altitude-ok: a company list is identified by its address on the service -->

<a id="wd"></a>

## WD. Workday (`oferty-pracy-amk.8`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of three companies on Workday, each as its own source, under the [company list rules](#cl). Workday is the one service of the epic whose company list has a filter (Zendesk), and it gives the content of an ad only in a separate read of that ad. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| WD-R01 | The list of company sources holds three company lists on Workday, each read from the company's Workday host and careers site: Zendesk (`zendesk`, host `zendesk.wd1`, site `zendesk`), Semrush (`semrush`, host `semrush.wd5`, site `semrushcareers`) and Postman (`postman`, host `postman.wd108`, site `careers`). All are enabled. (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| WD-R02 | An ad from Workday carries: the title; the link to the ad on Workday; the description as Workday gives it; the main location and every other location Workday gives; the work mode from Workday's remote-work label (remote, hybrid or office), where Zendesk's label "Fully Flexible" means remote work, unknown when Workday gives none or a label not named in the design; the working time as Workday's text, e.g. "Full time"; the publication date; and the expiry date when Workday gives one. The salary (Workday gives it only as text in the description) and the experience level are unknown. (owner, 2026-11-27) |
| WD-R03 | Zendesk's list has a filter that Workday applies itself: the job family groups Engineering and Information Technology Group. Semrush's and Postman's lists have no filter and are fetched whole. (owner, 2026-11-27) |
| WD-R04 | Workday answers a list in pages of at most 20 ads and gives the total number of ads only on the first page; past the end it starts again from the first ads. A sync reads pages until it has read as many ads as the first page's total. An ad that appears twice counts as repeated under CL-R08, so the sync is incomplete. (owner, 2026-11-27) |
| WD-R05 | Workday gives the content of an ad only in a separate read of that ad. A read that fails skips the ad and makes the sync incomplete (CL-R08). An entry skipped as not a job ad (CL-R13) is not read. (owner, 2026-11-27) |
| WD-R06 | Workday answers an unknown careers site and an unknown company in two different ways; both are a missing list under CL-R10. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| WD-AC01 | WD-R01, WD-R03 | The source catalogue contains the three company lists of WD-R01 as "Zendesk · Workday", "Semrush · Workday" and "Postman · Workday", each enabled and read from the host and site WD-R01 names; Zendesk's list carries the filter of WD-R03 and the other two carry none. | Automated test |
| WD-AC02 | WD-R02 | Each field of an ad stored from a recorded Workday response, read through the application's read of current ads, has the value WD-R02 names: title, link, description, main and other locations, work mode for each label named in the design (remote work for "Fully Flexible") and for no label, working time, publication date, expiry date when given and unknown otherwise, and unknown salary and experience level. | Automated test |
| WD-AC03 | WD-R03 | Every list request of a Zendesk sync carries the two job family groups of WD-R03, whatever scope the sync was requested with; no request of a Semrush or Postman sync carries a filter. | Automated test |
| WD-AC04 | WD-R04 | A recorded list whose first page gives a total of 45 and whose fourth page repeats the first stores 45 ads once, reads three pages and the sync is complete; when a later page repeats an ad of an earlier one, every other ad is stored once and the sync is incomplete. | Automated test |
| WD-AC05 | WD-R06 | An unknown careers site and an unknown company, each in the form Workday answers it, give a failed sync whose message says the list was not found, and the list's stored available ads stay available. | Automated test on a real database |

Company list criteria for Workday: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the three companies, Postman included; the Zendesk filter of WD-R03 and no filter elsewhere, although Workday could filter Semrush too; the paging of WD-R04; one read per ad.
- Observed on 2026-11-27: Zendesk 130 ads, of which the filter keeps 10 (it drops two "Forward Deployed Engineer" ads filed under Sales); Semrush 6, of which "Join Our Talent Pool" is skipped by the shared title rule; Postman 47 in one job category (the research's note on Postman's own page says 37; the recorded response settles it). A full Zendesk read without the filter took 137 requests; with it, one list page and 10 ad reads. A page larger than 20 is refused.
- Confirmed by the owner on 2026-11-27: Zendesk's label "Fully Flexible" means remote work (WD-R02).
- Open, does not block: Postman's labels were not recorded; until they are, a label the design does not name gives an unknown work mode.
- Open, blocks nothing: Workday names a legal entity as the hiring organisation; the company name comes from the entry, as for every company list.

<a id="rp"></a>

## RP. Rippling ATS (`oferty-pracy-amk.9`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of four companies on Rippling, each as its own source, under the [company list rules](#cl). Rippling gives the content of an ad only in a separate read of that ad. Out of scope: VDX.tv, whose Rippling board no longer exists, and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| RP-R01 | The list of company sources holds four company lists on Rippling, all enabled and without a filter. From the Async Jobs catalogue: Prisma (`prisma-careers`) and Chess.com (`chess`). From the Scribble portfolio: Dub (`dub`) and Highlight (`highlight-careers`). (owner, 2026-11-27) |
| RP-R02 | An ad from Rippling carries: the title without surrounding spaces; the link to the ad on Rippling; the description as Rippling gives it, made of its part about the company and its part about the role; every location of the job; the work mode (remote, hybrid or office) derived from its locations: remote when any location is remote, otherwise hybrid when any is hybrid, otherwise office; unknown when Rippling gives none; the working time from Rippling's employment type; every salary range Rippling gives with its currency and period, given by the employer; and the publication date. The experience level and the expiry date are unknown. (owner, 2026-11-27) |
| RP-R03 | Rippling lists a job once for each of its locations. Such entries are one ad with all their locations, not a repeated ad under CL-R08. (owner, 2026-11-27) |
| RP-R04 | Rippling gives the content of an ad only in a separate read of that ad. A read that fails skips the ad and makes the sync incomplete (CL-R08). An entry skipped as not a job ad (CL-R13) is not read. (owner, 2026-11-27) |
| RP-R05 | Rippling gives a list in pages. Every page that the first answer reports is read, so a list of any length reaches the application whole. A page that fails, or pages that together hold a number of entries other than the one Rippling reported, give an incomplete sync that stores the ads it read. (owner, 2026-12-03) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| RP-AC01 | RP-R01 | The source catalogue contains the four company lists of RP-R01 as "Prisma · Rippling", "Chess.com · Rippling", "Dub · Rippling" and "Highlight · Rippling", each enabled and without a filter. | Automated test |
| RP-AC02 | RP-R02 | Each field of an ad stored from a recorded Rippling response, read through the application's read of current ads, has the value RP-R02 names: trimmed title, link, description with its company and role parts, locations, work mode for all-remote, hybrid, all-office and mixed locations, working time, salary with currency, period and employer origin when given and none otherwise, publication date, and unknown experience level and expiry date. | Automated test |
| RP-AC03 | RP-R03 | A recorded list holding one job twice, in two locations, stores one ad with both locations, reads that ad once, and the sync is complete. | Automated test |
| RP-AC04 | RP-R05 | A recorded list of two pages stores the ads of both pages and the sync is complete; when its second page fails, the ads of the first page are stored and the sync is incomplete. | Automated test |

Company list criteria for Rippling: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Prisma, Chess.com and the Scribble portfolio boards found on Rippling; VDX.tv left out; no filter on any list, although Rippling can filter by department; one ad per job with its locations merged; one read per ad.
- Observed on 2026-11-27: Prisma 2, Chess.com 12, Dub 2, Highlight 2 ads; an unknown board answered "Job Board not found"; past the last page Rippling answers no entries. Prisma's "General Applications: Engineering" and "General Applications: Product" are skipped by the shared title rule.
- Confirmed by the owner on 2026-11-27: the company names Dub and Highlight, written from the board identifiers, as they stand; they give the display names of RP-AC01.
- Confirmed by the owner on 2026-12-03: RP-R05, every page of a list is read. No list of 2026-11-27 has a second page, so the way the next page is requested is taken from the design and checked against a recorded answer; a correction is recorded as an assumption of the task.
- Confirmed by the owner on 2026-12-03: a job whose locations differ in work mode is one ad with the most flexible mode of its locations (RP-R02). It does not occur in the lists of 2026-11-27. Storing and showing every work mode of an ad is a later idea in the collection task.

<a id="jz"></a>

## JZ. JazzHR (`oferty-pracy-amk.10`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of two companies on JazzHR, each as its own source, under the [company list rules](#cl). JazzHR has no public data feed for a company, so the connector reads the public job pages: the list page and one page per ad. Out of scope: JazzHR's data interface, which needs the company's key, and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| JZ-R01 | The list of company sources holds two company lists on JazzHR, both enabled and without a filter: Digital Alchemy (`digitalalchemylimited`) and Codekeeper (`codekeeper`). (owner, 2026-11-27) |
| JZ-R02 | An ad from JazzHR carries: the title; the link to the ad page on JazzHR; the description as the ad page gives it; the location the ad page gives; the working time as JazzHR's text, e.g. "Full Time"; and the experience level as JazzHR's text when the ad page gives one. The work mode, the salary, the publication date and the expiry date are unknown: JazzHR's pages do not give them as fields. (owner, 2026-11-27) |
| JZ-R03 | JazzHR gives the content of an ad only on the ad's own page. A read of that page that fails skips the ad and makes the sync incomplete (CL-R08). An entry skipped as not a job ad (CL-R13) is not read. (owner, 2026-11-27) |
| JZ-R04 | JazzHR answers an unknown company by redirecting the request to its general page for job seekers; that answer is a missing list under CL-R10. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| JZ-AC01 | JZ-R01 | The source catalogue contains the two company lists of JZ-R01 as "Digital Alchemy · JazzHR" and "Codekeeper · JazzHR", each enabled and without a filter. | Automated test |
| JZ-AC02 | JZ-R02, JZ-R03 | Each field of an ad stored from a recorded JazzHR list page and ad page, read through the application's read of current ads, has the value JZ-R02 names: title, link, description, location, working time, experience level when given and unknown otherwise, and unknown work mode, salary, publication date and expiry date. | Automated test |

Company list criteria for JazzHR: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: both companies; the whole list without a filter; one read per ad.
- Observed on 2026-11-27: Digital Alchemy 9 and Codekeeper 29 ads, each list on one page; JazzHR's rules for robots allow the job pages and its terms have no clause against automated reading; an unknown company was sent to JazzHR's page for job seekers and an unknown ad answered "gone".
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for JazzHR: no JazzHR company with no ads was seen, so the form of an empty list page is unknown. The design proposes treating a list page that has the list but no ads as empty; the recorded response confirms or corrects it.

<a id="bz"></a>

## BZ. Breezy HR (`oferty-pracy-amk.11`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of two companies on Breezy HR, each as its own source, under the [company list rules](#cl). This task adds the Breezy HR connector and the Breezy HR entries of the list of company sources. Out of scope: Patrianna (its Breezy HR list was empty on 2026-11-22; it is read on Ashby) and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| BZ-R01 | The list of company sources holds two company lists on Breezy HR, each read on the company's own Breezy HR address `<identifier>.breezy.hr`, both enabled: Social Discovery Group (`social-discovery-ventures`) and, from the Scribble portfolio, Alliance (`alliance`). (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| BZ-R02 | An ad from Breezy HR carries: the title; the link to the ad's page on Breezy HR; the description from that page; every location Breezy HR gives; the work mode remote or hybrid as Breezy HR marks it, unknown otherwise; the working time as Breezy HR's text, e.g. "Full-Time"; and the publication date. The salary (Breezy HR gives it only as text), the experience level and the expiry date are unknown. |
| BZ-R03 | Breezy HR gives an ad's description only on the ad's own page, so a sync reads the list once and then each ad's page once. A read of a page that fails, or a page without a description, skips that ad and makes the sync incomplete (CL-R08). (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| BZ-AC01 | BZ-R01 | The source catalogue contains the two company lists of BZ-R01, each enabled and read on its company's address, as "Social Discovery Group · Breezy HR" and "Alliance · Breezy HR". | Automated test |
| BZ-AC02 | BZ-R02, BZ-R03 | Each field of an ad stored from a recorded Breezy HR list and the recorded page of that ad, read through the application's read of current ads, has the value BZ-R02 names: title, link, description from the ad's page, locations, work mode for each of remote, hybrid and none marked, working time, publication date, and unknown salary, experience level and expiry date. | Automated test |
| BZ-AC03 | BZ-R03 | A sync of a recorded list of three ads sends one list request and one page read per ad, and stores the three ads with their descriptions; a page without a description gives an incomplete sync that stores the other two. | Automated test on a real database |

Company list criteria for Breezy HR: CL-AC01 to CL-AC13 (CL-AC08 with a failed page read of one ad). Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: every Breezy HR list follows the company list rules with no filter and is fetched whole; the companies of BZ-R01; one read per ad under CL-R08, within 30 seconds per request, 20 MB per response and the run's one-hour limit.
- Observed on 2026-11-27: Social Discovery Group held 25 ads (37 on 2026-11-22) and Alliance 5; each list answered in one request; a list that does not exist answered "not found" with a web page; the salary text was empty on every ad; Alliance's "General Partner" is a real job.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption: Breezy HR's answer for an existing but empty list was not seen; an empty list is assumed to answer an empty list; CL-AC09 uses a recorded response trimmed to no ads.
- Open: whether an ad with no remote or hybrid mark is office work; until confirmed its work mode stays unknown. Blocks nothing.

<a id="ps"></a>

## PS. Personio (`oferty-pracy-amk.12`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on Personio as its own source, under the [company list rules](#cl). This task adds the Personio connector and the Personio entry of the list of company sources. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| PS-R01 | The list of company sources holds one company list on Personio, read on the company's own Personio address `<identifier>.jobs.personio.de`, enabled: Vivid Money (`vivid`). (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| PS-R02 | An ad from Personio carries: the title; the link to the ad's page on Personio, made from the company identifier and the ad's number because Personio's list gives no link; a description made of Personio's description sections, each with its heading; the locations made of the main office and every additional office; the working time made of Personio's schedule and employment type, e.g. "full-time, permanent"; the experience level as Personio's seniority, e.g. "experienced"; the salary range with its currency and period, given by the employer, when Personio gives one; and the publication date. The work mode is unknown: Personio has no field for it, and an office named "Remote" stays a location. The expiry date is unknown. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| PS-AC01 | PS-R01 | The source catalogue contains the company list of PS-R01, enabled and read on its company's address, as "Vivid Money · Personio". | Automated test |
| PS-AC02 | PS-R02 | Each field of an ad stored from a recorded Personio response, read through the application's read of current ads, has the value PS-R02 names: title, link made from the company identifier and the ad's number, description containing every section with its heading, locations with the additional offices, working time, experience level, salary with currency, period and employer origin when given (also one with a minimum only) and none otherwise, publication date, and unknown work mode and expiry date. | Automated test |

Company list criteria for Personio: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the Personio list follows the company list rules and is fetched whole (Personio applies no filter); Vivid Money as the one company.
- Observed on 2026-11-27: the list answered in one request with full descriptions, 17 ads in 154 KB; choosing a language in the request drops the descriptions; a list that does not exist answered "not found" with a web page; 11 of 17 ads gave a yearly salary; the ad's page made from the identifier and number opened.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption: Personio's answer for an existing but empty list was not seen; a list with no ads is assumed; CL-AC09 uses a recorded response trimmed to no ads.

<a id="cm"></a>

## CM. Comeet (`oferty-pracy-amk.13`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of three companies on Comeet, each as its own source, under the [company list rules](#cl). Comeet's documented read of a company's ads needs the public key of the company's careers widget, which the company's own careers page carries. The source is the company's list on Comeet, not the company's page, which only shows ads it takes from Comeet. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| CM-R01 | The list of company sources holds three company lists on Comeet, all enabled and without a filter: Muse Group (`musegroup`, Comeet company `FA.001`), SuperPlay (`superplay`, Comeet company `28.003`) and, from the Scribble portfolio, Chaos Labs (`chaoslabs`, Comeet company `E8.007`). (owner, 2026-11-27) |
| CM-R02 | An ad from Comeet carries: the title; the link to the ad on the company's careers page, or on Comeet when the company gives none; the description made of Comeet's description sections in their order, each with its name as a heading; the location; the work mode (remote, hybrid or office), unknown when Comeet gives none; the working time as Comeet's employment type; and the experience level as Comeet's text. The salary, the publication date and the expiry date are unknown: Comeet gives only the date of the last change. (owner, 2026-11-27; the choice of link owner, 2026-12-03) |
| CM-R03 | Comeet is read with the company's widget key, which the owner allowed for these three companies. The key is not kept in the list of company sources: every sync first reads it from the company's own careers page, www.mu.se/vacancies for Muse Group, superplay.co/careers/ for SuperPlay and chaoslabs.xyz/careers for Chaos Labs. A careers page from which the key cannot be read gives a failed sync whose message says the key could not be read; Comeet is not asked, and the known ads of that list keep their availability. The key never appears in the sync history, its messages or any other stored record of the sync. (owner, 2026-11-27) |
| CM-R04 | Chaos Labs' careers page gives the key only inside the links of the ads it lists, so a Chaos Labs page that lists no ad holds no key. Such a page follows CM-R03, not the empty list of CL-R09: the sync fails with the message that the key could not be read, Comeet is not asked, and the known ads of the list keep their availability. They become unavailable at the next complete sync after Chaos Labs lists an ad again. This is an exception to CL-R09 for Chaos Labs only; for Muse Group and SuperPlay, whose pages give the key without any ad listed, an empty list follows CL-R09. (owner, 2026-12-05) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CM-AC01 | CM-R01 | The source catalogue contains the three company lists of CM-R01 as "Muse Group · Comeet", "SuperPlay · Comeet" and "Chaos Labs · Comeet", each enabled and without a filter, and no Comeet list for any other company. | Automated test |
| CM-AC02 | CM-R02 | Each field of an ad stored from a recorded Comeet response, read through the application's read of current ads, has the value CM-R02 names: title, link (the company's page, and Comeet's page when the company's is missing), description with its sections in order, location, work mode for each of remote, hybrid, on-site and none given, working time, experience level, and unknown salary, publication date and expiry date. | Automated test |
| CM-AC03 | CM-R03 | No entry of the list of company sources holds a key; each sync reads the company's recorded careers page first, and each of its requests to Comeet carries the company's identifier and the key read from that page in the same sync; a sync that fails stores a message that does not contain the key. | Automated test |
| CM-AC04 | CM-R03, CM-R04 | Given a Comeet list with stored available ads, a recorded careers page from which the key cannot be read, including Chaos Labs' recorded page with every listed ad removed, gives a failed sync whose message says the key could not be read, no request reaches Comeet, and each of those ads stays available. | Automated test on a real database |

Company list criteria for Comeet: CL-AC01 to CL-AC13, with CL-AC09 and CL-AC10 in the form the open question below settles, and CL-AC09's empty list not applying to Chaos Labs (CM-R04). Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Muse Group and SuperPlay; the documented read with each company's widget key; no filter (Comeet offers none).
- Confirmed by the owner on 2026-11-27: Chaos Labs is included, with the key taken from its page chaoslabs.xyz/careers (CM-R01, CM-R03).
- Confirmed by the owner on 2026-11-27: the key is not kept in the list of company sources but read from the company's careers page at every sync; a page without a readable key fails the sync, and the key never appears in stored messages (CM-R03).
- Confirmed by the owner on 2026-12-05: a Chaos Labs page that lists no ad holds no key, so the sync fails and the known ads keep their availability, as an exception to CL-R09 (CM-R04). Reason: no ad is marked unavailable without a complete read, and the failed sync tells the owner to check Chaos Labs by hand. Discarded: reading the page's empty list as an empty list (a second read of ads from the company's page, against CM-R03 and the scope); a fallback key in the list of company sources (against CM-R03); removing or disabling Chaos Labs (loses its ads).
- Observed on 2026-11-27: the read with the key answered Muse Group 25 and SuperPlay 19 ads; Chaos Labs, read on Comeet's hosted page because its key was not yet allowed, held about 6. Muse Group's "Talent Pool" is skipped by the shared title rule. Comeet's own hosted page, read without the key, held the same ads and answered an unknown company by redirecting the request to Comeet's home page.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — CL-AC09 and CL-AC10 for Comeet: how the keyed read answers an unknown company, a refused key and a company with no ads was not recorded. The design proposes: an empty list of ads is an empty list (complete sync); a "not found" or "not allowed" answer is a missing list whose message says the list was not found or the key was refused. A recorded answer confirms or corrects it.

<a id="pp"></a>

## PP. Pinpoint (`oferty-pracy-amk.14`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on Pinpoint, Tabby, as its own source, under the [company list rules](#cl). Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| PP-R01 | The list of company sources holds one company list on Pinpoint, enabled and without a filter: Tabby (`tabby`). (owner, 2026-11-27) |
| PP-R02 | An ad from Pinpoint carries: the title; the link to the ad on Pinpoint; the description made of Pinpoint's description and its sections on responsibilities, skills and benefits, each with its heading; the location; the work mode (remote, hybrid or office), unknown when Pinpoint gives none; the working time as Pinpoint's text; the salary range with its currency and period, given by the employer, when Pinpoint marks it as shown to candidates; and the closing date as the expiry date when Pinpoint gives one. The publication date and the experience level are unknown. (owner, 2026-11-27; the salary only when shown to candidates owner, 2026-12-03) |
| PP-R03 | Pinpoint publishes one job as several postings, e.g. one per location. Each posting is an ad of its own with its own identifier, also when one job is posted for several locations; such postings are not repeated ads in the sense of CL-R08, and joining them is left to the grouping of source ads into job offers, as for Greenhouse. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| PP-AC01 | PP-R01 | The source catalogue contains the company list of PP-R01 as "Tabby · Pinpoint", enabled and without a filter. | Automated test |
| PP-AC02 | PP-R02 | Each field of an ad stored from a recorded Pinpoint response, read through the application's read of current ads, has the value PP-R02 names: title, link, description with its sections, location, work mode for each of remote, hybrid, on-site and none given, working time, salary when shown and none when hidden or absent, expiry date when given and unknown otherwise, and unknown publication date and experience level. | Automated test |
| PP-AC03 | PP-R03 | A recorded response with two postings of one job for two locations stores two ads, each with its own link and location, and the sync is complete. | Automated test on a real database |

Company list criteria for Pinpoint: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Tabby; the whole list without a filter, although Pinpoint can filter by division; each posting is its own ad, also when one job is posted for several locations, as for Greenhouse (PP-R03).
- Observed on 2026-11-27: Tabby's list held 59 ads for 31 jobs, all with their descriptions in one answer; Pinpoint's per-job list misses ads, so the per-ad list is read; an unknown company answered "not found"; 12 of 30 jobs showed a salary; 5 of 59 ads had a closing date.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the salary period in PP-AC02: the values Pinpoint uses for the salary period were not recorded; the design maps the usual ones and the recorded response confirms them.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for Pinpoint: no company with no ads was seen; the design proposes an answer with an empty list of ads.

<a id="gm"></a>

## GM. Gem (`oferty-pracy-amk.15`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the lists of two companies on Gem, each as its own source, under the [company list rules](#cl). Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| GM-R01 | The list of company sources holds two company lists on Gem, both enabled and without a filter: Rootly (`rootly`), from the owner's list, and Burnt (`theburntapp-com`), from the Scribble portfolio. (owner, 2026-11-27) |
| GM-R02 | An ad from Gem carries: the title; the link to the ad on Gem; the description as Gem gives it; the location and every office Gem gives; the work mode (remote or hybrid), unknown when Gem gives none or another value; the working time as Gem's employment type; and the publication date. The salary, the experience level and the expiry date are unknown: Gem gives no field for them. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| GM-AC01 | GM-R01 | The source catalogue contains the two company lists of GM-R01 as "Rootly · Gem" and "Burnt · Gem", each enabled and without a filter. | Automated test |
| GM-AC02 | GM-R02 | Each field of an ad stored from a recorded Gem response, read through the application's read of current ads, has the value GM-R02 names: title, link, description, locations, work mode for each of remote, hybrid and none given, working time, publication date, and unknown salary, experience level and expiry date. | Automated test |

Company list criteria for Gem: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Rootly and the Scribble portfolio board found on Gem; the whole list without a filter.
- Observed on 2026-11-27: Rootly 16 and `theburntapp-com` 4 ads, each list in one answer with descriptions; an unknown board answered "not found"; Gem's work-mode values seen were only remote and hybrid.
- Confirmed by the owner on 2026-11-27: the company name "Burnt", written from the board identifier, as it stands; it gives the display name of GM-AC01.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for Gem: no board with no ads was seen; the design proposes an empty array.

<a id="zh"></a>

## ZH. Zoho Recruit (`oferty-pracy-amk.17`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on Zoho Recruit, Effvision, as its own source, under the [company list rules](#cl). Zoho Recruit has no data feed; its careers site carries the list and each ad's content as data inside its pages, so the connector reads the list page and one page per ad. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| ZH-R01 | The list of company sources holds one company list on Zoho Recruit, enabled and without a filter: Effvision (`effvision`, read from its careers host `careers.effvision.com`). (owner, 2026-11-27) | <!-- altitude-ok: a company list is identified by its address or identifier on the service -->
| ZH-R02 | An ad from Zoho Recruit carries: the title; the link to the ad page; the description as Zoho Recruit gives it; the location (city and country); the work mode remote when Zoho Recruit marks the job as remote, otherwise unknown, because Zoho Recruit does not tell office from hybrid; the working time as Zoho Recruit's job type; the experience level as Zoho Recruit's text; and the date the job was opened as the publication date. The expiry date is unknown; the salary stays unknown until its form is known (see below). (owner, 2026-11-27) |
| ZH-R03 | Zoho Recruit gives the content of an ad only on the ad's own page. A read of that page that fails, or that says the ad is no longer available, skips the ad and makes the sync incomplete (CL-R08). An entry skipped as not a job ad (CL-R13) is not read. (owner, 2026-11-27; the ad that is no longer available owner, 2026-12-03) |
| ZH-R04 | Zoho Recruit answers an unknown company with a success and a page saying the page does not exist; that page is a missing list under CL-R10. |
| ZH-R05 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| ZH-AC01 | ZH-R01 | The source catalogue contains the company list of ZH-R01 as "Effvision · Zoho Recruit", enabled, without a filter and read from its careers host. | Automated test |
| ZH-AC02 | ZH-R02 | Each field of an ad stored from a recorded list page and ad page, read through the application's read of current ads, has the value ZH-R02 names: title, link, description, location, work mode remote for a remote job and unknown otherwise, working time, experience level, publication date, and unknown expiry date and salary. | Automated test |
| ZH-AC03 | ZH-R03, ZH-R04 | A recorded "page does not exist" answer to the list read gives a failed sync whose message says the list was not found and the list's stored available ads stay available; a recorded "no longer available" answer to one ad read skips that ad, stores the others, and the sync is incomplete. | Automated test on a real database |
| ZH-AC04 | ZH-R05 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |

Company list criteria for Zoho Recruit: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Effvision; the whole list without a filter (Zoho Recruit offers none); one read per ad.
- Observed on 2026-11-27: Effvision 20 ads; both a missing company and a missing ad answer with success and a page of text, so they are recognised by their content; Effvision's company name appears only in the page title.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the salary in ZH-AC02: the form of Zoho Recruit's salary field was not recorded. Until the recorded ad pages show a structured range, the salary is not read (CL-R07).
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for Zoho Recruit: no company with no ads was seen; the design proposes a list page whose embedded list is empty.
- Open, blocks nothing if the recorded pages settle it: whether the ad page address needs the exact title part Zoho Recruit generates, or any.
- Confirmed by the owner on 2026-12-03: the source identifier `zohorecruit-effvision` (the service name written as one word).

<a id="nd"></a>

## ND. Nodi (`oferty-pracy-amk.18`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on Nodi, dLocal, as its own source, under the [company list rules](#cl). dLocal's careers page links to Nodi. Out of scope: everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| ND-R01 | The list of company sources holds one company list on Nodi, enabled and without a filter: dLocal (`dlocal`). (owner, 2026-11-27) |
| ND-R02 | An ad from Nodi carries: the title; the link to the ad page Nodi gives; the description as Nodi gives it; the location; the work mode (remote or hybrid), unknown when Nodi gives none or another value; the working time as Nodi's text, e.g. "Full-time"; the experience level as Nodi's text; the salary range with its currency and period, given by the employer, when Nodi gives one; and the publication date. The expiry date is unknown. (owner, 2026-11-27) |
| ND-R03 | Nodi answers an unknown company exactly as a company with no ads. An empty answer follows the default path of CL-R09: a complete sync with no ads, so every known ad of the list becomes unavailable at the source. A wrong company identifier therefore looks like a company that withdrew every ad. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| ND-AC01 | ND-R01 | The source catalogue contains the company list of ND-R01 as "dLocal · Nodi", enabled and without a filter. | Automated test |
| ND-AC02 | ND-R02 | Each field of an ad stored from a recorded Nodi response, read through the application's read of current ads, has the value ND-R02 names: title, link, description, location, work mode for each of remote, hybrid and none given, working time, experience level, salary with currency and yearly or monthly period when given and none otherwise, publication date, and unknown expiry date. | Automated test |

Company list criteria for Nodi: CL-AC01 to CL-AC09 and CL-AC11 to CL-AC13; CL-AC10 does not apply, because Nodi answers a missing company as an empty list (ND-R03), which CL-AC09 covers. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: dLocal; the whole list without a filter (Nodi offers none); an empty answer follows the default path (ND-R03).
- Observed on 2026-11-27: dLocal 63 ads in one answer with descriptions; an unknown company answered an empty list with success; 3 ads gave a salary; Nodi's answer also holds an internal evaluation framework of each ad, which the application does not keep.
- Open, does not block the task: whether an empty answer from Nodi should rather leave the known ads available; recorded as item 58 of the collection task.

<a id="hb"></a>

## HB. HiBob (`oferty-pracy-amk.19`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on HiBob, Tangem, as its own source, under the [company list rules](#cl). Out of scope: Tangem's own careers page, whose rules for robots forbid automated reading (it moved to epic `oferty-pracy-pob`, although it lists a few ads HiBob does not), and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| HB-R01 | The list of company sources holds one company list on HiBob, enabled and without a filter: Tangem (`join-tangem`). (owner, 2026-11-27) |
| HB-R02 | An ad from HiBob carries: the title; the link to the ad on HiBob; the description made of HiBob's description and its sections on responsibilities, requirements and benefits, each with its heading; the office and its country as locations; the work mode (remote or office), unknown when HiBob gives none or another value; the working time as HiBob's text, e.g. "Permanent" or "Contractor"; and the publication date. The experience level and the expiry date are unknown; the salary stays unknown until HiBob is seen giving one (see below). (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| HB-AC01 | HB-R01 | The source catalogue contains the company list of HB-R01 as "Tangem · HiBob", enabled and without a filter. | Automated test |
| HB-AC02 | HB-R02 | Each field of an ad stored from a recorded HiBob response, read through the application's read of current ads, has the value HB-R02 names: title, link, description with its sections, locations, work mode for each of remote, on-site and none given, working time, publication date, and unknown experience level, expiry date and salary. | Automated test |

Company list criteria for HiBob: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Tangem on HiBob; the whole list without a filter (HiBob offers none); Tangem's own page is not read in this epic.
- Observed on 2026-11-27: Tangem 19 ads in one answer with descriptions; an unknown company answered "not authorised"; HiBob's salary fields were empty on every ad; work modes seen were remote and on-site only. Tangem's own page listed 17 open ads, 5 of them not on HiBob.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — a salary in HB-AC02: the form of HiBob's salary fields is unknown because every one was empty; until it is seen the salary is not read.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for HiBob: no company with no ads was seen; the design proposes an empty list of ads.

<a id="lc"></a>

## LC. Lucca (`oferty-pracy-amk.20`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the list of one company on Lucca, Tremau, as its own source, under the [company list rules](#cl). Lucca has no public data feed for a company, so the connector reads Lucca's public job board pages: the list page and one page per ad. Out of scope: Lucca's application form, and everything L1 leaves out.

### Requirements

| ID | Requirement |
| --- | --- |
| LC-R01 | The list of company sources holds one company list on Lucca, enabled and without a filter: Tremau (`tremau`). (owner, 2026-11-27) |
| LC-R02 | An ad from Lucca carries: the title; the link to the ad page on Lucca; the description made of the ad page's description, expected profile and company description, each with its heading; the location; the work mode remote when the ad page says remote working, otherwise unknown; the working time as Lucca's contract text; and the publication date. The salary, the experience level and the expiry date are unknown: Lucca's pages do not give them as fields. (owner, 2026-11-27) |
| LC-R03 | Lucca gives the content of an ad only on the ad's own page. A read of that page that fails skips the ad and makes the sync incomplete (CL-R08). An entry skipped as not a job ad (CL-R13), such as Tremau's spontaneous application, is not read. (owner, 2026-11-27) |
| LC-R04 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| LC-AC01 | LC-R01 | The source catalogue contains the company list of LC-R01 as "Tremau · Lucca", enabled and without a filter. | Automated test |
| LC-AC02 | LC-R02, LC-R03 | Each field of an ad stored from a recorded Lucca list page and ad pages, read through the application's read of current ads, has the value LC-R02 names: title, link, description with its three parts, location, work mode remote for an ad saying remote working and unknown otherwise, working time, publication date read as month/day/year, and unknown salary, experience level and expiry date; the spontaneous application entry is neither read nor stored. | Automated test |
| LC-AC03 | LC-R04 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |

Company list criteria for Lucca: CL-AC01 to CL-AC13. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: Tremau; the whole list without a filter (Lucca filters only by place and contract); one read per ad.
- Observed on 2026-11-27: Tremau's list held 4 entries, one of them "Please send us your CV - Spontaneous Application", which the shared title rule skips; an unknown company or ad answered "not found"; bot protection guards only the application form, not the pages read.
- Open, blocks the work mode in LC-AC02 beyond "remote working": only that wording was seen; other wordings (e.g. partial remote work) give an unknown work mode until the recorded pages show them.
- Assumption of the task, does not block (owner, 2026-12-03): the implementing task settles it from the recorded responses and records a correction as an assumption — the empty case of CL-AC09 for Lucca: no company with no ads was seen; the design proposes a list page whose list holds no ads.

<a id="rm"></a>

## RM. remocate (`oferty-pracy-amk.23`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the job portal remocate as one source. remocate is a portal, not a company list: it carries ads of many companies and keeps a full copy of each ad on its own page. The [company list rules](#cl) apply to it except where this section says otherwise. The source is read through a fixed filter of three remocate categories, and an ad's description is read from its page only when the ad is new or changed since the last sync. Out of scope: other remocate categories and ads remocate files under no category; linking a remocate ad to the same job's ad in a company list (the Offers module groups them); spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| RM-R01 | The application knows one source for remocate, read from www.remocate.app, with the identifier `remocate` and the display name "remocate". It is enabled, the daily schedule requests it (CL-R05) and it marks unavailable ads (CL-R06). It is not an entry of the list of company sources: it has no company of its own, and it is withdrawn by disabling it, as CL-R12 describes. (owner, 2026-11-27) |
| RM-R02 | An ad from remocate carries: the title; the link to the ad's page on remocate; the company the ad names as its employer, unknown when the ad names none (not a company from the list of company sources, unlike CL-R07); the description; the countries or regions from which remocate says candidates may apply, as its locations; remote work when remocate marks the ad as remote, otherwise the work mode unknown; the working time as remocate gives it, e.g. full-time or contractor; the publication date; and the expiry date remocate gives. The salary and the experience level are unknown: remocate's ad data seen on 2026-11-27 holds neither as a field. The link to the original ad on the company's own recruitment service is kept with the ad's source record. (owner, 2026-11-27) |
| RM-R03 | The source's fixed filter is three remocate categories: development, QA and manager (CL-R04). Each category is read separately, as one part of the source's list, because remocate answers a request naming several categories with the whole portal or with nothing. An ad seen in more than one category is one ad, stored once, and that alone does not make the sync incomplete. An ad that remocate moves out of all three categories is absent in the sense of CL-R06. (owner, 2026-11-27) |
| RM-R04 | remocate lists a category in pages of 20 ads. A category is read page by page from the first until a page holds fewer than 20 ads. A category read is complete when it reached that end and no ad appeared twice within it; an ad repeated within one category means the list moved during the read, is stored once and makes the sync incomplete (CL-R08). An ad missed because another ad left the category during the read is an accepted risk (owner, 2026-11-27; see below). |
| RM-R05 | A sync reads an ad's page only for an ad that is new to the source or that remocate has modified since its content was last read, judged by the modification date remocate's list of all ad pages gives for the ad. An ad listed in a category whose modification date is unchanged is seen in this sync and keeps its stored content without reading its page; it stays available. An ad listed in a category but absent from that list of all ad pages has its page read. (owner, 2026-11-27, S4) |
| RM-R06 | A sync is complete only when each of the three categories was read completely (RM-R04), none of them came back empty, and every ad page the sync read succeeded. A failed read of an ad's page skips that ad and makes the sync incomplete; an ad that was not read because it is unchanged does not. A category that comes back empty gives an incomplete sync and the known ads keep their availability (CL-R09), because remocate answers an unknown category with an empty list. When remocate's list of all ad pages cannot be read, the sync fails and the known ads keep their availability. |
| RM-R07 | The portal itself is missing when its list answers "not found"; that gives a failed sync whose message says the list was not found (CL-R10). |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| RM-AC01 | RM-R01 | The source catalogue contains the source `remocate` with the display name "remocate", enabled, requested by the daily schedule and marking unavailable ads. | Automated test |
| RM-AC02 | RM-R02 | Each field of an ad stored from a recorded remocate ad page, read through the application's read of current ads, has the value RM-R02 names: title, link to the remocate page, the employer named by the ad as company (and unknown when none is named), description, locations, remote work for an ad marked remote and unknown work mode otherwise, working time, publication date, expiry date, and unknown salary and experience level; the original ad's link is in the source record. | Automated test |
| RM-AC03 | RM-R03, RM-R04 | With recorded responses in which development spans two pages, QA and manager one page each, and one ad appears in both development and manager, a sync sends one request per page of each category, each naming one category, stores the shared ad once and ends complete. | Automated test on a real database |
| RM-AC04 | RM-R05, CL-R06 | Given stored ads A, B and D, where the list of all ad pages gives A its earlier modification date and B a later one, and the categories list A, B and a new ad C: a sync reads the pages of B and C only, keeps A's content with no new version, stores a new version of B and the new ad C, keeps A available, marks D unavailable at the source and ends complete. | Automated test on a real database |
| RM-AC05 | RM-R04, RM-R06 | Each of these ends the sync incomplete, stores the other ads and marks no ad unavailable: a failed read of a new ad's page (the ad is not stored); an empty QA category; one ad repeated on two pages of development. A failed read of the list of all ad pages fails the sync and the stored ads stay available. | Automated test on a real database |

Company list criteria for remocate: CL-AC01, CL-AC03 to CL-AC13, where CL-AC07 checks the company the ad names (RM-R02) and CL-AC10 the missing form of RM-R07. CL-AC02 does not apply: remocate has no other company to add. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: remocate is one source with the identifier `remocate` and the display name "remocate"; the company of each ad comes from the ad; the filter of three categories read separately; reading ad pages only for ads new or changed by the modification date (S4).
- Observed on 2026-11-27: 2 674 ads on remocate; development 1 004, manager 417, QA 93 (1 514 in the three); the robots rules allow the whole site except its programming interface, which the reads do not use; remocate's terms say nothing about automated access. The titles "Talents Pool", "Talent pool: Benchling Expert" and "Frontend Developer (Top Talent Pipeline)" are not job ads and are skipped by CL-R13. Many remocate ads copy ads that also reach the application from a company list; the Offers module groups them.
- Consequence accepted with the owner's decision of 2026-11-27 to read an ad page only for a new or changed ad (RM-R05): the first sync reads about 1 500 ad pages. A run attempt keeps its one-hour limit; an attempt that runs out is taken over by the next one, which keeps the ads already stored and, since those are now known and unchanged, reads only the remaining pages.
- Risk accepted by the owner on 2026-11-27: an ad removed from a category while the sync reads it moves the later ads one place up, so another ad can slip onto a page already read and be missed without any repeat showing it. A complete sync then marks that ad unavailable at the source until the next sync sees it again. RM-R04 gets no further check for this.
- Open, does not block: the ad's identifier is its address on remocate, because the identifier inside the ad's page is read only for new or changed ads. Whether remocate keeps the address when an ad is edited is unknown; if it changes it, the edited ad appears as new and the old one becomes unavailable.
- Open, does not block: what a page past the end of a category returns, and whether the list shows a category's total, was not checked; a total would allow a stronger completeness check than the short last page.
- Settled by [RD](#rd) (owner, 2026-12-06): remocate may change an ad's modification date without changing its content; such a change costs one page read and stores no new version (RV-R02), and the date read is kept with the ad, so later syncs read the page only when the date changes again.
- Open, does not block: the research found no request limit on remocate and measured none; no pause between requests is set.

<a id="rd"></a>

## RD. remocate keeps the date of an ad's last read with the ad (`oferty-pracy-amk.40`)

Depends on: oferty-pracy-amk.23 (RM). Follow-up of its deviation DEV-1.

### Goal

A remocate ad whose page the application has read is read again only when remocate gives it a new modification date, as RM-R05 requires, also when the read finds its content unchanged. The daily remocate sync then stays within about 80 list reads plus one read per new or modified ad, instead of growing with every ad remocate re-dates.

### Non-goals

- Changing which ads have their page read: an ad listed in a category but absent from remocate's list of all ad pages still has its page read in every sync (RM-R05).
- Marking an ad unavailable because it is absent from remocate's list of all ad pages; only the three categories decide availability (RM-R03, CL-R06).
- Removing the modification date from the original record of versions stored before this task.
- Keeping any date or other information of a source other than remocate.

### Requirements

| Requirement ID | Requirement | Source |
| --- | --- | --- |
| RD-R01 | After a sync reads a remocate ad's page, the modification date that remocate's list of all ad pages gave the ad in that sync is the date later syncs compare with under RM-R05, whether or not the read gave the ad a new version. | owner, 2026-12-06 |
| RD-R02 | A remocate ad read while absent from remocate's list of all ad pages keeps the date of its last read in which the list gave it one, or none when it never had one. | owner, 2026-12-06 |
| RD-R03 | Every remocate ad stored before this task keeps, as the date later syncs compare with, the modification date held in the original record of its current version, so the first sync after this task reads no page of an ad whose date in the list of all ad pages equals that one. An ad whose current version holds no such date has its page read once. | owner, 2026-12-06 |
| RD-R04 | A version of a remocate ad stored after this task holds no modification date in its original record. Versions stored before this task keep theirs. | owner, 2026-12-06 |
| RD-R05 | The repeated page reads that oferty-pracy-amk.23 left as deviation DEV-1 are gone: no part of the application keeps that interim behaviour. | owner, 2026-12-06 |

### Acceptance criteria

| Criterion ID | Requirement ID | Condition | Check |
| --- | --- | --- | --- |
| RD-AC01 | RD-R01, RM-R05 | Given a stored remocate ad, when the list of all ad pages gives it a new modification date and its page content is the same, the next sync reads its page once and stores no new version, and the sync after that reads no page of it; the ad has one version and stays available. | Automated test on a real database |
| RD-AC02 | RD-R01, RD-R02, RM-R05 | Given a remocate ad stored by a sync in which it was absent from the list of all ad pages, when the list then gives it a modification date, the next sync reads its page once and the sync after that reads no page of it; the ad has one version and stays available. | Automated test on a real database |
| RD-AC03 | RD-R02 | Given a remocate ad read with modification date X, when it is then absent from the list of all ad pages for one sync and listed again with date X, the sync in which it is absent reads its page, and the sync in which it is listed again reads no page of it. | Automated test on a real database |
| RD-AC04 | RD-R03 | Given remocate ads stored as before this task, one with a modification date in the original record of its current version and one without, after the upgrade of the database a sync whose list of all ad pages gives both ads the first one's date reads the page of the second ad only, and neither ad gets a new version. | Automated test on a real database |
| RD-AC05 | RD-R04 | A remocate ad stored from a recorded ad page after this task has no modification date in its original record, and a version stored before this task keeps the date in its original record after a sync of its ad. | Automated test on a real database |
| RD-AC06 | RD-R05 | No code or test of the application carries the marker of deviation oferty-pracy-amk.23/DEV-1, and no test keeps the interim behaviour of repeated page reads. | Automated test |

### Excluded shared requirements

| Shared requirement ID | Reason |
| --- | --- |
| CL-R01 to CL-R13 | The task adds no source and changes no read of remocate's lists or pages; it changes only which date a remocate sync compares with, which RM-R05 governs. |

Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed (owner, 2026-12-06): the date of an ad's last read is kept with the ad, outside its versions, so RV-R02 holds for remocate unchanged; updating the date inside the current version and accepting the repeated reads were rejected.
- Confirmed (owner, 2026-12-06): the dates of ads stored before this task are carried over when the database is upgraded, rather than read again from remocate in the first sync.
- Confirmed (owner, 2026-12-06): remocate stops writing the modification date into the original record, so the date is kept in one place.
- Confirmed (owner, 2026-12-06): RM-R05 stays: an ad listed in a category but absent from the list of all ad pages has its page read, because that list may lag behind the categories, and absence from it does not make an ad unavailable.
- Observed (2026-12-06): none of the 1 511 ads listed in the three categories was absent from the list of all ad pages, and 31 of the 35 ads kept as test data shared one modification date, which suggests remocate dates ads in bulk.

<a id="cs"></a>

## CS. Skyro (`oferty-pracy-amk.27`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Skyro's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: any other page of the site and spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CS-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CS-R02 | The list of company sources holds one entry: Skyro, read from its careers page at www.skyro.io, with the identifier `careers-skyro` and the display name "Skyro · strona kariery", enabled. (owner, 2026-11-27) |
| CS-R03 | An ad from Skyro carries: the title; the link to the ad's page on the site; the description as plain text; every location the page gives; the work mode, remote or office as the page marks it and unknown otherwise; the company name Skyro. The working time, salary, experience level, publication date and expiry date are unknown. (owner, 2026-11-27) |
| CS-R04 | The whole list comes in one read of the careers page, with no filter (CL-R04), description included. The page's list of open roles with no role in it is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list of open roles in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. An ad whose description cannot be found in the same page is skipped and makes the sync incomplete (CL-R08). |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CS-AC01 | CS-R02 | The source catalogue contains "Skyro · strona kariery" with the identifier `careers-skyro`, enabled. | Automated test |
| CS-AC02 | CS-R03 | Each field of an ad stored from the recorded careers page, read through the application's read of current ads, has the value CS-R03 names: title, link, plain-text description, locations, work mode for each of remote, office and neither, company Skyro, and unknown working time, salary, experience level, publication and expiry dates. | Automated test |
| CS-AC03 | CS-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CS-AC04 | CS-R04 | A recorded page without the list of open roles gives a failed sync whose message says the page layout changed, and the stored ads stay available; a recorded page in which one ad's description is missing gives an incomplete sync without that ad. | Automated test on a real database |

Company list criteria for Skyro: CL-AC01, CL-AC03 to CL-AC13. CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter.
- Observed on 2026-11-27: 41 ads; the robots rules allow the careers page (they close only the site's build files and programming interface, which the read does not request); the page's data belongs to its web framework, so a site update can change it (fragility medium).
- Open, does not block: the work modes seen were remote and office only; another value gives an unknown mode.

<a id="cb"></a>

## CB. Bending Spoons (`oferty-pracy-amk.28`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Bending Spoons' own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CB-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CB-R02 | The list of company sources holds one entry: Bending Spoons, read from its careers page at jobs.bendingspoons.com, with the identifier `careers-bending-spoons` and the display name "Bending Spoons · strona kariery", enabled. (owner, 2026-11-27) |
| CB-R03 | An ad from Bending Spoons carries: the title; the link to the ad's page on the site; a description made of the ad's summary, responsibilities, requirements and what the company offers; the office locations and the extra countries the ad allows remote work from, as its locations; the work mode, remote when the ad allows remote work, office when it names only offices, unknown otherwise; the working time as the contract types and work schedule the ad gives; the company name Bending Spoons. The salary, experience level, publication date and expiry date are unknown. (owner, 2026-11-27) |
| CB-R04 | The whole list comes in one read of the careers page, with no filter (CL-R04), content included. An empty list in the page is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |
| CB-R05 | An ad whose status on the page is not "active" is a closed position: it is not stored as an available ad. It is skipped like an entry that is not a job ad (CL-R13), so skipping it does not make the sync incomplete, and an ad known from earlier syncs that is now closed becomes unavailable at the source after a complete sync (CL-R06). (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CB-AC01 | CB-R02 | The source catalogue contains "Bending Spoons · strona kariery" with the identifier `careers-bending-spoons`, enabled. | Automated test |
| CB-AC02 | CB-R03 | Each field of an ad stored from the recorded careers page, read through the application's read of current ads, has the value CB-R03 names: title, link, description with its four parts, locations, work mode for an ad allowing remote work, one with offices only and one with neither, working time, company Bending Spoons, and unknown salary, experience level, publication and expiry dates. | Automated test |
| CB-AC03 | CB-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CB-AC04 | CB-R04 | A recorded page without the list gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |
| CB-AC05 | CB-R05 | Given stored available ads A and B, a recorded page holding A with the status "active", B with another status and a new ad C with another status stores no content for B or C, keeps A available, marks B unavailable at the source, and the sync is complete. | Automated test on a real database |

Company list criteria for Bending Spoons: CL-AC01, CL-AC03 to CL-AC13. CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter.
- Observed on 2026-11-27: 40 ads with full content in the page; the robots file is empty; fragility low.
- Confirmed by the owner on 2026-11-27: an ad whose status is not "active" is a closed position and is skipped, not stored as available (CB-R05). The status values were not recorded on 2026-11-27; the recorded page shows them, and every value other than "active" is skipped.
- Open, does not block: an ad can allow remote work "in default countries" without naming them; those countries are not among its locations.
- The empty form of the list was not seen on 2026-11-27; an empty array is taken as the empty list.

<a id="cj"></a>

## CJ. JET BI (`oferty-pracy-amk.29`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on JET BI's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CJ-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CJ-R02 | The list of company sources holds one entry: JET BI, read from its careers page at jetbi.com, with the identifier `careers-jet-bi` and the display name "JET BI · strona kariery", enabled. (owner, 2026-11-27) |
| CJ-R03 | An ad from JET BI carries: the title; the link to the ad's page on the site; a description made of the ad page's overview, requirements and what the company offers; the work mode the list gives (remote, hybrid or office), unknown otherwise; the working time as the list's other terms, e.g. "Full-time, B2B"; the company name JET BI. The locations, salary, experience level, publication date and expiry date are unknown. (owner, 2026-11-27) |
| CJ-R04 | The list comes in one read of the careers page, with no filter (CL-R04); a list with no ad is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. A list that shows a link to a next page gives an incomplete sync, because the reader reads one page. |
| CJ-R05 | An ad's description comes from one read of the ad's own page (CL-R08): a failed read skips that ad and makes the sync incomplete. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CJ-AC01 | CJ-R02 | The source catalogue contains "JET BI · strona kariery" with the identifier `careers-jet-bi`, enabled. | Automated test |
| CJ-AC02 | CJ-R03 | Each field of an ad stored from the recorded list and ad page, read through the application's read of current ads, has the value CJ-R03 names: title, link, description with its three parts, work mode for remote and for a list entry without a mode, working time, company JET BI, and unknown locations, salary, experience level, publication and expiry dates. | Automated test |
| CJ-AC03 | CJ-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CJ-AC04 | CJ-R04, CJ-R05 | A recorded page without the list gives a failed sync whose message says the page layout changed, and the stored ads stay available; a recorded list with a link to a next page gives an incomplete sync. | Automated test on a real database |

Company list criteria for JET BI: CL-AC01, CL-AC03 to CL-AC13 (CL-AC08 with one failed read of an ad page). CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 6 ads, one page, every one marked "Full-time, Remote, B2B"; the robots rules allow the pages read.
- Open, does not block: only the mode word "Remote" was seen; the words for hybrid and office work are taken as "Hybrid" and "Office" or "On-site", any other gives an unknown mode.
- Open, does not block: whether the list pages past some number of ads was not seen; CJ-R04 keeps the sync honest until it is.

<a id="co"></a>

## CO. Outside Digital (`oferty-pracy-amk.30`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Outside Digital's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CO-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CO-R02 | The list of company sources holds one entry: Outside Digital, read from its careers page at outside.digital, with the identifier `careers-outside-digital` and the display name "Outside Digital · strona kariery", enabled. (owner, 2026-11-27) |
| CO-R03 | An ad from Outside Digital carries: the title; the link to the ad's page on the site; the description; the city the ad gives, as its location; the experience level the ad states in its own field; the publication date; the company name Outside Digital. The work mode, working time, salary and expiry date are unknown. The skills the ad lists are kept with its source record and not used as search criteria. (owner, 2026-11-27) |
| CO-R04 | The list comes in one read of the careers page, with no filter (CL-R04); a list with no ad is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |
| CO-R05 | An ad's content comes from one separate read per ad (CL-R08): a failed read skips that ad and makes the sync incomplete. Because the address of that read changes whenever the site is updated, a read refused as "not found" is tried once more with the address taken from a fresh read of the careers page before it counts as failed. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CO-AC01 | CO-R02 | The source catalogue contains "Outside Digital · strona kariery" with the identifier `careers-outside-digital`, enabled. | Automated test |
| CO-AC02 | CO-R03 | Each field of an ad stored from the recorded list and ad content, read through the application's read of current ads, has the value CO-R03 names: title, link, description, location, experience level, publication date, company Outside Digital, and unknown work mode, working time, salary and expiry date. | Automated test |
| CO-AC03 | CO-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CO-AC04 | CO-R04 | A recorded page without the list gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |
| CO-AC05 | CO-R05 | When an ad's read answers "not found" and a fresh read of the careers page gives a new address under which the read succeeds, the ad is stored and the sync is complete; when the second read also fails, the ad is skipped and the sync is incomplete. | Automated test on a real database |

Company list criteria for Outside Digital: CL-AC01, CL-AC03 to CL-AC13 (CL-AC08 with one failed read of an ad). CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 6 ads in categories; the robots rules allow the pages read; the address of the per-ad read carries a site build number that changes with each site update, and an old one answers "not found".
- The empty form of the list was not seen on 2026-11-27; a list with no ad in any category is taken as empty.

<a id="c9"></a>

## C9. B9 (`oferty-pracy-amk.31`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on B9's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| C9-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| C9-R02 | The list of company sources holds one entry: B9, read from its careers page at bnine.com, with the identifier `careers-b9` and the display name "B9 · strona kariery", enabled. (owner, 2026-11-27) |
| C9-R03 | An ad from B9 carries: the title; the link to the ad's page on the site; the description made of the ad page's sections; the company name B9; a listed position without its own page carries what C9-R06 gives instead. The locations, work mode, working time, salary, experience level, publication date and expiry date are unknown: the page gives the salary and work mode only as text in the description, which is not read (CL-R07). (owner, 2026-11-27) |
| C9-R04 | The list comes in one read of the careers page, with no filter (CL-R04). The section "Open positions" with no ad in it is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but has no section "Open positions" gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |
| C9-R05 | An ad's description comes from one read of the ad's own page (CL-R08): a failed read skips that ad and makes the sync incomplete. An ad page that redirects the request back to the list counts as a failed read. |
| C9-R06 | A position in the section "Open positions" with a title but no link to its own page is an ad, read from the list alone, and does not make the sync incomplete. Its key is made from its title and can never equal the key of an ad with its own page; its link is the careers page; its description opens with the sentence "Firma nie opublikowała osobnej strony tego ogłoszenia; opis pochodzi z listy stanowisk na stronie kariery." followed by the position's short text on the list. No ad page is read for it. A changed title, or a page added later, gives a new ad, and the earlier one becomes unavailable after a complete sync (CL-R06). Such a position without a title is an ad without a title under CL-R08. (owner, 2026-12-07) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| C9-AC01 | C9-R02 | The source catalogue contains "B9 · strona kariery" with the identifier `careers-b9`, enabled. | Automated test |
| C9-AC02 | C9-R03 | Each field of an ad stored from the recorded list and ad page, read through the application's read of current ads, has the value C9-R03 names: title, link, description with the page's sections, company B9, and every other field unknown. | Automated test |
| C9-AC03 | C9-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| C9-AC04 | C9-R04, C9-R05 | A recorded page without the section "Open positions" gives a failed sync whose message says the page layout changed, and the stored ads stay available; an ad page answered by a redirect to the list skips that ad and the sync is incomplete. | Automated test on a real database |
| C9-AC05 | C9-R06 | A sync of the careers page recorded on 2026-12-06 is complete and stores six ads; "Credit Risk Analyst – B9 Advance℠" has the careers page as its link, a description that opens with the sentence C9-R06 gives followed by its text on the list, and a key unlike any ad page's; no ad page is requested for it. | Automated test on a real database |

Company list criteria for B9: CL-AC01, CL-AC03 to CL-AC13 (CL-AC08 with one failed read of an ad page). CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 5 ads, each with its own page; the site's robots file and sitemap answered with a bot-protection refusal while the pages answered normally; fragility high. A missing ad page redirects to the list.
- Open, does not block: the robots rules could not be read. If the bot protection starts refusing the pages as well, every sync fails and the known ads keep their availability.
- The empty form of the section "Open positions" was not seen on 2026-11-27.
- Observed on 2026-12-06 and again on 2026-12-07: six positions, of which "Credit Risk Analyst – B9 Advance℠" has a title and a short text but no link and no page of its own; the five others have their pages.
- Confirmed by the owner on 2026-12-07 (C9-R06): a position without its own page is stored from the list, with a sentence in its description saying so, so the owner gets it and the sync stays complete. The rule holds for B9 only; the other connectors keep rejecting a listed entry without a link under CL-R08. The link is the careers page, so the person can find the position there and apply; with no link they could not. Discarded: skipping the position under CL-R08, which would leave every B9 sync incomplete and mark no B9 ad unavailable while the position stands; ignoring it without a word, which hides a position from the owner while the sync claims the list was fully checked.

<a id="cc"></a>

## CC. Scalable Solutions (`oferty-pracy-amk.32`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Scalable Solutions' own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CC-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CC-R02 | The list of company sources holds one entry: Scalable Solutions, read from its careers page at scalablesolutions.io, with the identifier `careers-scalable-solutions` and the display name "Scalable Solutions · strona kariery", enabled. (owner, 2026-11-27) |
| CC-R03 | An ad from Scalable Solutions carries: the title; the link to the ad's page on the site; the description as the page gives it; the location as the page's text; the working time as the page's text; the experience level the ad states in its own field; the publication date; the company name Scalable Solutions. The work mode, salary and expiry date are unknown. (owner, 2026-11-27) |
| CC-R04 | The whole list comes in one read of the careers page, with no filter (CL-R04), content included. A list with no ad is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CC-AC01 | CC-R02 | The source catalogue contains "Scalable Solutions · strona kariery" with the identifier `careers-scalable-solutions`, enabled. | Automated test |
| CC-AC02 | CC-R03 | Each field of an ad stored from the recorded careers page, read through the application's read of current ads, has the value CC-R03 names: title, link, description, location, working time, experience level, publication date, company Scalable Solutions, and unknown work mode, salary and expiry date. | Automated test |
| CC-AC03 | CC-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CC-AC04 | CC-R04 | A recorded page without the list gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |

Company list criteria for Scalable Solutions: CL-AC01, CL-AC03 to CL-AC13. CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter.
- Observed on 2026-11-27: 5 ads with full content in the page; the robots rules allow the page.
- Consequence accepted: the description is the page's own formatted text in a lightweight markup, not HTML; it is shown as plain text with its markup characters.
- Open, does not block: whether the location text ever names remote work was not checked; the work mode stays unknown.
- The empty form of the list was not seen on 2026-11-27; an empty list of vacancies is taken as empty.

<a id="cn"></a>

## CN. Onde (`oferty-pracy-amk.33`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Onde's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CN-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CN-R02 | The list of company sources holds one entry: Onde, read from its careers page at onde.app, with the identifier `careers-onde` and the display name "Onde · strona kariery", enabled. (owner, 2026-11-27) |
| CN-R03 | An ad from Onde carries: the title; the link to the ad's page on the site; the description; the company name Onde. The locations, work mode, working time, salary, experience level, publication date and expiry date are unknown. The ad page's tags (its department and employment type) are kept with the ad's source record. (owner, 2026-11-27) |
| CN-R04 | The list comes in one read of the careers page, with no filter (CL-R04). The list of vacancies with no ad in it is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but has no list of vacancies gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |
| CN-R05 | An ad's description comes from one read of the ad's own page (CL-R08): a failed read skips that ad and makes the sync incomplete. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CN-AC01 | CN-R02 | The source catalogue contains "Onde · strona kariery" with the identifier `careers-onde`, enabled. | Automated test |
| CN-AC02 | CN-R03 | Each field of an ad stored from the recorded list and ad page, read through the application's read of current ads, has the value CN-R03 names: title, link, description, company Onde, every other field unknown, and the tags in the source record. | Automated test |
| CN-AC03 | CN-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CN-AC04 | CN-R04 | A recorded page without the list of vacancies gives a failed sync whose message says the page layout changed, and the stored ads stay available; a recorded page with an empty list gives a complete sync with no ads. | Automated test on a real database |

Company list criteria for Onde: CL-AC01, CL-AC03 to CL-AC13 (CL-AC08 with one failed read of an ad page). CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 3 ads; the robots rules close only addresses with a query, which the reads do not use.
- Open, does not block: the tags carry the department and the employment type without saying which is which, so the working time stays unknown. If the recorded pages show a fixed order, the working time can be taken from it in a later change.

<a id="ci"></a>

## CI. Immigram (`oferty-pracy-amk.34`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Immigram's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CI-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CI-R02 | The list of company sources holds one entry: Immigram, read from its careers page at www.immigram.io, with the identifier `careers-immigram` and the display name "Immigram · strona kariery", enabled. (owner, 2026-11-27) |
| CI-R03 | An ad from Immigram carries: the title; the link to the ad's page on the site; the description; the work mode the ad page gives (remote, hybrid or office), unknown otherwise; the working time and the experience level as the ad page states them in their own fields; the company name Immigram. The locations, salary, publication date and expiry date are unknown. (owner, 2026-11-27) |
| CI-R04 | The list comes in one read of the careers page, with no filter (CL-R04). The page shows open positions in two lists, promoted and regular; together they are the source's list, and an ad shown in both is one ad, stored once, without making the sync incomplete. Both lists showing the site's "no items" marker is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but has no open-positions block gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |
| CI-R05 | An ad's content comes from one read of the ad's own page (CL-R08): a failed read skips that ad and makes the sync incomplete. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CI-AC01 | CI-R02 | The source catalogue contains "Immigram · strona kariery" with the identifier `careers-immigram`, enabled. | Automated test |
| CI-AC02 | CI-R03 | Each field of an ad stored from the recorded list and ad page, read through the application's read of current ads, has the value CI-R03 names: title, link, description, work mode for each mode word seen and for none, working time, experience level, company Immigram, and unknown locations, salary, publication and expiry dates. | Automated test |
| CI-AC03 | CI-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CI-AC04 | CI-R04 | A recorded page with one ad in both the promoted and the regular list stores it once and gives a complete sync; a page without the open-positions block gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |

Company list criteria for Immigram: CL-AC01, CL-AC03 to CL-AC13 (CL-AC08 with one failed read of an ad page). CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 3 ads; the robots rules allow everything.
- Confirmed by the owner on 2026-12-03: an ad in both lists is one ad (CI-R04). Whether the promoted list repeats ads of the regular one was not seen; the rule holds either way.
- Open, does not block: the words the page uses for the work mode were not recorded; "Remote", "Hybrid" and "Office" are mapped, any other word gives an unknown mode. The task confirms them from the recorded pages.

<a id="cf"></a>

## CF. Framer (`oferty-pracy-amk.35`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Framer's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CF-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CF-R02 | The list of company sources holds one entry: Framer, read from its careers page at www.framer.com, with the identifier `careers-framer` and the display name "Framer · strona kariery", enabled. (owner, 2026-11-27) |
| CF-R03 | An ad from Framer carries: the title; the link to the ad's page on the site; the description from the ad's page; the location the list gives; the company name Framer. The work mode, working time, salary, experience level, publication date and expiry date are unknown. The team the list gives is kept with the ad's source record. (owner, 2026-11-27) |
| CF-R04 | The list comes in one read of the careers page, with no filter (CL-R04); the page answering "not found" is a missing list (CL-R10). A page that answers but in which the list of roles cannot be found, whether because it is empty or because the layout changed, gives a failed sync whose message says the list was not found, and the known ads keep their availability. For this page the case of CL-R09 in which an empty list gives a complete sync does not apply. (owner, 2026-11-27) |
| CF-R05 | An ad's description comes from one read of the ad's own page (CL-R08): a failed read skips that ad and makes the sync incomplete. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CF-AC01 | CF-R02 | The source catalogue contains "Framer · strona kariery" with the identifier `careers-framer`, enabled. | Automated test |
| CF-AC02 | CF-R03 | Each field of an ad stored from the recorded list and ad page, read through the application's read of current ads, has the value CF-R03 names: title, link, description, location, company Framer, every other field unknown, and the team in the source record. | Automated test |
| CF-AC03 | CF-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CF-AC04 | CF-R04 | Given stored available ads, a recorded page from which every role entry was removed gives a failed sync whose message says the list was not found, and each of those ads stays available. | Automated test on a real database |

Company list criteria for Framer: CL-AC01, CL-AC03 to CL-AC08 and CL-AC10 to CL-AC13 (CL-AC08 with one failed read of an ad page). CL-AC02 does not apply: the connector serves this page only. CL-AC09 does not apply: a page with no role is a failed sync (CF-R04), which CF-AC04 checks. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; one read per ad follows CL-R08.
- Observed on 2026-11-27: 9 ads; the page is built with Framer's own site builder and marks roles only by names given in the editor (fragility high).
- Confirmed by the owner on 2026-11-27: the page shows no list element that stays when there is no role, so an empty list cannot be told from a changed layout. A page whose list of roles cannot be found fails the sync with a message saying the list was not found, and the known ads keep their availability, even when Framer really has no openings; the empty-list case of CL-R09 does not apply to this page (CF-R04). A wrong "all unavailable" is worse than a sync that keeps failing until the reader is fixed.
- Assumption of the task, does not block (owner, 2026-12-03) — CF-R03 (description): the ad page is free text without a marked description block; which part of the page is the description is settled from the recorded pages before the translation is written.

<a id="ct"></a>

## CT. Better Stack (`oferty-pracy-amk.36`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Better Stack's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CT-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CT-R02 | The list of company sources holds one entry: Better Stack, read from its careers page at betterstack.com, with the identifier `careers-better-stack` and the display name "Better Stack · strona kariery", enabled. (owner, 2026-11-27) |
| CT-R03 | An ad from Better Stack carries: the title as the page shows it to a visitor, not the page's hidden copy of the title; the link to the careers page, because roles have no pages of their own; the full description; the remote and the office locations the role gives, as its locations; the work mode, remote when the role gives a remote location, also when it gives an office location as well, office when it gives only an office location, unknown otherwise; the company name Better Stack. The working time, experience level, publication date and expiry date are unknown; the salary is unknown until the open question on it is settled. (owner, 2026-11-27) |
| CT-R04 | The whole list comes in one read of the careers page, with no filter (CL-R04), content included; the page answering "not found" is a missing list (CL-R10). A page that answers but in which the list of roles cannot be found, whether because it is empty or because the layout changed, gives a failed sync whose message says the list was not found, and the known ads keep their availability. For this page the case of CL-R09 in which an empty list gives a complete sync does not apply. (owner, 2026-11-27) |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CT-AC01 | CT-R02 | The source catalogue contains "Better Stack · strona kariery" with the identifier `careers-better-stack`, enabled. | Automated test |
| CT-AC02 | CT-R03 | Each field of an ad stored from the recorded careers page, read through the application's read of current ads, has the value CT-R03 names: the visible title where the hidden copy differs, link to the careers page, description, locations, work mode for a role with only a remote location, one with both a remote and an office location (remote), one with only an office location and one with neither, company Better Stack, and unknown working time, experience level, publication and expiry dates and salary. | Automated test |
| CT-AC03 | CT-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CT-AC04 | CT-R04 | Given stored available ads, a recorded page with no role gives a failed sync whose message says the list was not found, and each of those ads stays available. | Automated test on a real database |

Company list criteria for Better Stack: CL-AC01, CL-AC03 to CL-AC08, CL-AC10 to CL-AC13. CL-AC02 does not apply: the connector serves this page only. CL-AC09 does not apply: a page with no role is a failed sync (CT-R04), which CT-AC04 checks. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter; the visible title, not the page's hidden copy.
- Observed on 2026-11-27: 8 roles, all on one page with their full description; no role pages and no dates; the robots rules allow the page.
- Confirmed by the owner on 2026-11-27: no element of the page is known to stay when there is no role, so an empty list cannot be told from a changed layout. A page whose list of roles cannot be found fails the sync with a message saying the list was not found, and the known ads keep their availability; the empty-list case of CL-R09 does not apply to this page (CT-R04). The same choice as for Framer.
- Confirmed by the owner on 2026-11-27: a role with both a remote and an office location counts as remote, because it can be done remotely (CT-R03).
- Open, blocks the salary: each role carries a base and a higher salary value, but their form (amount, currency, period) was not recorded. Once recorded, the owner decides whether they are a salary range given by the employer; until then the salary is unknown.
- Open, does not block: every Better Stack ad has the same link; whether that affects grouping ads into job offers is for the Offers module.

<a id="ca"></a>

## CA. Automattic (`oferty-pracy-amk.37`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads on Automattic's own careers page as one source, read by a connector made for this page alone, under the [company list rules](#cl). Automattic keeps its ads in Greenhouse without a public board, so the page is the only public list. Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| CA-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| CA-R02 | The list of company sources holds one entry: Automattic, read from its careers page at automattic.com, with the identifier `careers-automattic` and the display name "Automattic · strona kariery", enabled. (owner, 2026-11-27) |
| CA-R03 | An ad from Automattic carries: the title; the link to the ad's page on the site; the description; the company name Automattic. The locations, work mode, working time, salary, experience level, publication date and expiry date are unknown. The ad's additional data from the page is kept with its source record. (owner, 2026-11-27) |
| CA-R04 | The whole list comes in one read of the careers page, with no filter (CL-R04), content included. A list with no ad is an empty list (CL-R09); the page answering "not found" is a missing list (CL-R10). A page that answers but no longer holds the list in the form the design describes gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| CA-AC01 | CA-R02 | The source catalogue contains "Automattic · strona kariery" with the identifier `careers-automattic`, enabled. | Automated test |
| CA-AC02 | CA-R03 | Each field of an ad stored from the recorded careers page, read through the application's read of current ads, has the value CA-R03 names: title, link, description as readable text, company Automattic, and every other field unknown. | Automated test |
| CA-AC03 | CA-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| CA-AC04 | CA-R04 | A recorded page without the list gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |

Company list criteria for Automattic: CL-AC01, CL-AC03 to CL-AC13. CL-AC02 does not apply: the connector serves this page only. Shared criteria: SH-AC01, SH-AC02, SH-AC03.

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter. "Experienced Software Engineer" is a job ad and is kept (CL-R13), although its description says the opening collects candidates.
- Observed on 2026-11-27: 6 ads with full content in the page; a missing ad page redirects to the list.
- Open, does not block: the research recorded only the identifier, title, address, description and additional data of each ad. If the recorded page also gives a location or a date, the task adds them to the mapping as Greenhouse gives them; otherwise they stay unknown.
- The empty form of the list was not seen on 2026-11-27; an empty array is taken as empty.

<a id="c3"></a>

## C3. 37signals (`oferty-pracy-amk.38`)

Depends on: oferty-pracy-amk.1 (L1).

### Scope

The application syncs the ads 37signals publishes on its own site as one source, read by a connector made for this site alone, under the [company list rules](#cl). The site gives its ads as a news feed. Out of scope: spreading syncs over the day (epic `oferty-pracy-7un`).

### Requirements

| ID | Requirement |
| --- | --- |
| C3-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. |
| C3-R02 | The list of company sources holds one entry: 37signals, read from its jobs feed at 37signals.com, with the identifier `careers-37signals` and the display name "37signals · strona kariery", enabled. (owner, 2026-11-27) |
| C3-R03 | An ad from 37signals carries: the title; the link to the ad; the description; the publication date; the company name 37signals. The locations, work mode, working time, salary, experience level and expiry date are unknown. (owner, 2026-11-27) |
| C3-R04 | The whole list comes in one read of the feed, with no filter (CL-R04). A feed with no entry is an empty list (CL-R09); the feed answering "not found" is a missing list (CL-R10). An answer that is not a news feed gives a failed sync whose message says the page layout changed, and the known ads keep their availability. |

### Acceptance criteria

| Criterion | Requirements | Acceptance condition | Check |
| --- | --- | --- | --- |
| C3-AC01 | C3-R02 | The source catalogue contains "37signals · strona kariery" with the identifier `careers-37signals`, enabled. | Automated test |
| C3-AC02 | C3-R03 | Each field of an ad stored from a feed entry written by hand to the Atom feed standard, read through the application's read of current ads, has the value C3-R03 names: title, link, description, publication date, company 37signals, and every other field unknown. | Automated test |
| C3-AC03 | C3-R01 | Superseded (owner, 2026-12-03): the task does not check the site's terms of use; that check is item 61 of the collection task `oferty-pracy-sz5`. | None |
| C3-AC04 | C3-R04 | The recorded empty feed gives a complete sync with no ads; an answer that is not a feed gives a failed sync whose message says the page layout changed, and the stored ads stay available. | Automated test on a real database |

Company list criteria for 37signals: CL-AC01, CL-AC03 to CL-AC13. CL-AC02 does not apply: the connector serves this site only. Shared criteria: SH-AC01, SH-AC02, SH-AC03, where for this task alone a test that needs a feed entry uses one written by hand to the Atom feed standard instead of a recorded response (owner, 2026-11-27; see below).

### Decisions and open questions

- Confirmed by the owner on 2026-11-27: the careers page is a source with its own connector; the identifier prefix `careers-` and the service display name "strona kariery"; no filter.
- Observed on 2026-11-27: the feed had no entry, so no ad of 37signals has ever been seen in it.
- Confirmed by the owner on 2026-11-27, an exception to SH-AC03 for this task only: the feed is empty on 2026-11-27, so the tests of C3-AC02 and of the company list criteria that need ads use an entry written by hand to the Atom feed standard, not a response recorded from the site. SH-AC03's other condition, that no test contacts the site, still holds. The mapping is checked against the first real entry when one appears.
