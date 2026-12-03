# Company lists and other new sources — PRD

Beads epic: `oferty-pracy-amk`. Terms follow the [glossary](../../../GLOSSARY.md): a **source** is a page with ads from which the system fetches ads, and a **connector** is the part of the system that fetches ads from sources built the same way. The decision behind these meanings is [ADR 0003](../../adr/0003-zrodlo-to-strona-z-ogloszeniami.md).

## Context

On 22 November 2026 the owner gave 89 links to careers pages and job portals. The [research on company career pages](../../research/zrodla-firmowe-ats-2026-11-22.md) opened each one. Almost every company keeps its ads as a list in an external recruitment service (Lever, Ashby, Greenhouse and others; this epic reads nineteen such services), and that list can be read publicly without an account. A few links lead to job portals with ads of many companies, and some companies publish ads only on their own careers page; this epic reads twelve of those pages.

## Problem

The owner looks for work at specific companies, many of them remote-first, whose ads never reach the job portals the application reads today (SOLID.Jobs, Himalayas, the JobSpy portals and the Polish portals). To see those ads the owner has to open each company's page by hand, and nothing tells them when an ad appears, changes or disappears.

## Goal

- The ads of the companies the owner chose arrive in the application like the ads of any other source: with their content, change history and availability.
- The owner looks for senior software engineering and developer roles, preferably PHP. Where a source can filter its ads itself and the list is large, only engineering and developer roles are fetched; every other list is fetched whole, and the application never filters ads after fetching.
- Entries that are not job ads, such as open applications and talent pools, are not stored.
- Each company's list is its own source, so a failure of one list does not hide what the others found, and an ad that disappears from a list fully checked is marked unavailable.
- A company that keeps its list in a service the application already reads becomes a source without new fetching code.

## What changes for the owner

- New sources appear wherever sources appear today: on the page "Synchronizacje" and as the origin of an ad.
- Ads from company lists show the company, the work mode and, where the service gives one, the salary.

## Out of scope

- How more than a hundred sources are shown and synced every day; that is the epic `oferty-pracy-7un`. Until then the page "Synchronizacje" stays as it is.
- The ten links that give no list of ads today (listed in the research).
- Sources the application cannot fetch today for a reason without a solution (bot protection, terms that forbid automated reading, a service without a public read, a page that forbids robots): the epic `oferty-pracy-pob`.
- Job portals that only link to other pages' ads (Scribble) and catalogues of companies (Async Jobs): they are ways of finding sources, not sources.
- Adding or removing a company from inside the application.

## Stages

The first task, `oferty-pracy-amk.39`, stops the application from storing a new version of an ad when only the service's original record of it changed, which today happens for most later versions of No Fluff Jobs ads and makes the owner's match assessments stale; every other task depends on it. Each other task delivers one connector together with the company lists it serves, the job portal remocate, or the connector of one company's own careers page. Of those, `oferty-pracy-amk.1` (Lever) comes first and also introduces the shared list of company sources that the later connector tasks extend; every other connector task depends on it. The order of the remaining tasks is open.

## Risks

- **A filter that stops matching.** A company that renames a department empties a filtered list without an error; such a sync counts as incomplete, so ads keep their availability until the owner notices the source warning.
- **A service changes its public read.** The reads are unofficial for some services; a change shows up as failed syncs of every source on that service.
- **The same ad from two sources.** A company with lists in two services, or a portal that keeps a copy of a company's ad, delivers the same ad twice; the application already groups such ads into one job offer.

## Success

- A sync of a company's list stores its ads, and a later complete sync marks an ad the list no longer holds as unavailable.
- Adding a company on a service with a connector needs only a new entry in the list of sources.
