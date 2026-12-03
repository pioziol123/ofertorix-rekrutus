# Stage 7 design review (Design Critic Goldfish, REVIEW mode)

Scope: PRD.md, requirements.md (1245 lines), solution-design.md (read for intent: shared section, L1, WK, CM, RM), tickets-export.md. Standard: feature-spec-standard.md. Context read: ADR 0003, research odczyty-serwisow-2026-11-27.md, glossary (source terms).
Paths below: PRD = docs/specs/amk-zrodla-firmowe/PRD.md, REQ = .../requirements.md, SD = .../solution-design.md, TKT = docs/research/amk-egm-review/tickets-export.md.

Counts: 0 Blocker, 9 Major, 7 Nit.

## 🟡 Major

### M1. The "Observed" basis of the Comeet task contradicts its own source research; the recorded keyed response does not exist
- REQ L536 ("the read with the key answered Muse Group 25 and SuperPlay 19 ads"), REQ L534/L518 (Chaos Labs key allowed by the owner), SD L636/L638, TKT .13.
- research/odczyty-serwisow-2026-11-27.md L7 and L116 say the widget token was not used and the API "not called by probe". L246 says it "worked". L246 also says Chaos Labs was read via the hosted page because the key was "not covered by owner's permission". REQ L536 says Chaos Labs was read on the hosted page "because its key was not yet allowed", and REQ L534 says the owner confirmed it.
- Consequence: CM-AC02 and CM-AC04 need "recorded keyed responses", but none exist for any of the three. SD L636 admits the missing, refused-key and empty answers are "Not recorded". SD L638 says field names come from the hosted page and "the recorded keyed response confirms them". A task marked ready-for-agent can only get this recording by a live call with a key scraped from a third-party page. SH-AC03 allows only recorded responses, and the runner has no stated permission for the live call.
- Alternatives rule: REQ L536 notes the key-less hosted page already gave the same 25 and 19 ads. Neither REQ nor SD says why scraping a key from a company page is preferred over that page. SD L632 records only the rejected option of holding the key in the entry.
- Recommendation: settle the research record first (was the keyed call made or not). Record why the keyed read beats the hosted page, or switch to the hosted page, which needs no key (and no CM-R03 or CM-AC03/04 key-secrecy machinery). State who records the keyed responses, and how.

### M2. An empty answer from an unfiltered list wipes every known ad, and the guard against a wrong "empty" is missing
- REQ CL-R09 (L50), ND-R03 (L663), the many "Assumption of the task" lines that guess the empty form: JZ L433, BZ L467, PS L500, CM L537, PP L572, GM L605, ZH L643, HB L711, LC L747, CB L868, CO L944, C9 L982, CC L1020, CA L1209. PRD Risks (PRD L40-42) do not mention it.
- A list the service returns empty is a complete sync, so every known ad becomes "unavailable at the source". For about 14 services, the form of an empty answer and of a missing company was never seen. A guess that is wrong (a 200 with an error page, `{}`, a login stub, a temporary outage that returns `[]`) deletes the availability of a whole company's ads from one day's response. Nodi accepts exactly this: a mistyped identifier looks like withdrawal (ND-R03; item 58 of the collection task is open).
- The owner treated this as intolerable for Framer and Better Stack ("a wrong 'all unavailable' is worse than a sync that keeps failing", REQ L1132), yet accepts it for Nodi, Zoho and the rest. The policy is inconsistent, with no stated criterion for which services get which behaviour.
- Recommendation: add one product rule. For example, an empty answer after a non-empty history gives an incomplete sync with a warning, or needs two consecutive empty answers. Or state why a wipe is acceptable, and list the services for which the empty form is verified. Add the risk to the PRD.

### M3. Ads of a disabled or permanently missing list stay "available" forever; no requirement says what the owner sees
- REQ CL-R10 (L51), CL-R12 (L53), CL-AC12 (L73); PRD out of scope L32.
- A missing list (the company deleted its board, as Fortris did on BambooHR) is a failed sync, and its ads "keep their availability". A withdrawn company is disabled, which "keeps its history and ads" and is never synced again. In both cases the owner keeps seeing ads that may be dead for months, as available offers. Nothing says the application ever marks them, hides them, or labels them stale. The PRD promises that "an ad that disappears from a list fully checked is marked unavailable".
- Recommendation: decide the intended outcome (ads of a disabled list shown as unavailable or as stale, or an explicit accepted limitation plus a rule for when the owner should disable) and add a requirement and a criterion.

### M4. The PRD's filter goal does not match what the requirements build (remocate "manager", "large", noise volume)
- PRD L16 versus REQ CL-R04 (L45), RM-R03 (L765), WD-R03, TT-R01 decisions L245, and the Greenhouse figures at REQ L176.
- PRD and CL-R04 say a filter exists only to keep "senior software engineering and developer roles (development, QA and test engineering, DevOps and platform, data engineering)". The remocate filter adds the category "manager" (417 ads of its 1 514 in scope), and there is no statement that those are engineering management. That breaks CL-R04's own definition.
- "Where ... the list is large" has no threshold. Zendesk (130 ads) is filtered, but Cloudflare (533), Stripe (766), Nebius and Datadog (more than 340 each) are fetched whole, as are Mistral, ClickHouse and ElevenLabs on Ashby. Teamtailor, Workday-Semrush and Rippling "could filter" and do not. CL-R04's check, "checked against the list's ads of 2026-11-27", is a one-day observation, not a rule.
- The PRD says "the application never filters ads after fetching", and the owner wants senior PHP or engineering roles. Several thousand non-engineering ads (about 4 300 on Greenhouse alone) enter storage and the remote-work assessment daily. No volume estimate and no cost per ad (assessment, matching) is given anywhere in PRD or REQ.
- Recommendation: define "large" and the engineering scope in the PRD. Either justify "manager" or drop it. Add a volume and cost estimate (ads per day, rows, any per-ad cost) as a PRD fact or risk.

### M5. Terms-of-use checks as ready-for-agent work: a legal judgment handed to an unattended runner, with an untestable criterion
- REQ ZH-R05 (L625), LC-R04 (L730), and the careers readers CS-R01 to C3-R01 (L808, 844, 884, 922, 960, 998, 1036, 1073, 1111, 1149, 1188, 1225); ACs ZH-AC04, LC-AC03, CS-AC03 and the like ("Review of the task record"); TKT .17, .20, .27-.38.
- 14 tasks start with "if the terms forbid automated access, the task moves to epic pob and nothing else is built". The test for "forbid automated access" is not defined. For the 12 own pages, the research read only robots.txt (research L7). B9 returns a bot-protection refusal on robots, and Framer, Better Stack and 37signals (zero ads ever seen) are low-value. Whether a page is allowed is decided by an agent with no owner sign-off, and a negative result silently closes a task whose planned delivery (and effort) was real.
- The requirement numbering also contradicts the order ("done first, although numbered last").
- This is process, not product behaviour, inside the requirements. It belongs in a pre-task step the owner or a task-prep pass runs before the task is labelled ready.
- Recommendation: run the terms checks now, as one research task before hand-off, and record the verdicts. Or keep them as explicit owner decisions rather than the runner's.

### M6. Scope far exceeds an MVP, and everything funnels through one task (L1)
- PRD L7, L36; REQ throughout (31 task sections, 87+42+... lists); TKT (about 35 open tasks, all blocked by .1).
- The MVP gap is large. The owner's own problem needs ads from the chosen companies. But the epic builds 19 connectors plus remocate and 12 bespoke HTML readers. Some are empty or unproven: 37signals (never any ad; its mapping is checked against "an entry written by hand", REQ L1245), Framer and B9 (fragility "high"), Remote.com, Raycast, Doist, Wallarm, Appewa, FXC and Korial (empty today), Zoho and Lucca (a single company each, with a terms gate). The long tail costs the same review, test and maintenance as the big boards, and each reader is a permanent break risk.
- L1 is also the single dependency for all tasks. It carries the registry refactor, the "one place that describes every catalogue source" (SD L25), the shared title rule, the completeness engine, and nine Lever lists. Everything else waits on it, and any gap in its shared surface (SD "Parts", "Completeness") spreads to 30 tasks.
- Recommendation: state the MVP cut in the PRD. For example, ship L1 plus the connectors that cover the most companies (Ashby, Greenhouse, Lever, Workable, and so on), and park the one-company bespoke readers and empty lists until a signal justifies them. Make L1's shared surface a separate, reviewed foundation.

### M7. The tickets paraphrase the company-list criteria and lose the filter and portal cases; two tickets state the opposite of their requirement
- TKT .1 L2798-2818 (the same CL-AC block repeated in every ticket, for example .8 and .23 and .18); REQ CL-AC04 (L65), CL-AC09 (L70).
- Ticket CL-AC04: "A sync ... reads and stores the whole list". Ticket CL-AC09: "An empty list gives a complete sync and marks every known ad ... unavailable". REQ says a list with a filter is incomplete on empty (CL-R09, CL-AC09). Requests carry the fixed filter, not the whole list (CL-AC04).
- The Workday ticket (.8) carries both paraphrases while Zendesk is filtered (WD-R03). The remocate ticket (.23) carries both while its own RM-R06 says an empty category is incomplete. Framer, Better Stack and Nodi carry or omit CL-AC09 and CL-AC10 correctly only by ticket-specific omission. A runner that implements the ticket text gets the Zendesk and remocate cases wrong. The ticket's metadata line "load_bearing: CL-R09" on the epic shows the owner treats it as load-bearing.
- Recommendation: either make the ticket criteria verbatim copies, or have them cite the REQ ID and not paraphrase. Fix .8 and .23 first.

### M8. The remocate "change rule" is a new mechanism that the requirements fix as Agreed and the design still calls Proposed
- REQ RM-R05 (L767), RM-AC04 (L778); SD L942 ("Change rule (Proposed, implementing S4)"); SD L946 (an addition to the batch store: "seen without content").
- The requirements state sitemap `lastmod`-based skipping as a rule with an AC, though the design labels it Proposed. It changes the shared batch store (a Sources-module operation used by every connector), and two facts it relies on are explicitly open: whether `lastmod` moves without a content change (REQ L791), and whether ad addresses are stable when ads are edited (REQ L789). The category paging combination is "confirmed when the responses are recorded" and the task "stops with that finding" if it does not work (SD L937).
- Simpler alternative not weighed: read all pages (about 1 500 reads) with a pause, and avoid the batch-store change. The "no pause between requests" decision (REQ L792) means a burst of about 1 500 requests against one small portal on every first sync. The Workable precedent (refused at quick succession, WK-R04) was not applied here. A requirement fixed on unconfirmed behaviour belongs in the design as a proposal.
- Recommendation: put the rule, the sitemap, the dates and the paging in the design only. In the requirements keep the product behaviour: "an unchanged ad is not re-read". Record the alternative, add a pause, and settle the open facts before ready-for-agent.

### M9. The PRD's risk and success sections are too thin for 190 sources, and the safeguard it relies on is not specified
- PRD L38-47; REQ CL-R03 (L44), CL-AC03 (L64).
- Risks omit: terms-of-use or legal exposure of automated reading (many sources), reading a key out of a company page (Comeet), fragility of the 12 hand-built page readers (B9 and Framer "high"), fixed-time load on external services (87 Ashby boards, all at the schedule time, D5 SD L90) and the wipe on an empty list (M2).
- The one mitigation named ("the owner notices the source warning") is not backed by a requirement. CL-AC03 checks only that the health read "includes" each list. Nothing requires that an incomplete, filter-matched-nothing or repeatedly failed sync raises the warning, how fast, or in what form on a page that "stays as it is" with about 190 rows (PRD L28). Success (PRD L45-47) has no measurable target such as the number of lists synced complete in a day or freshness.
- Recommendation: add the missing risks and a success measure (for example, the share of lists with a complete sync per day). Add an AC that the warning lists a source after an incomplete or failed sync.

## 🟢 Nit

### N1. PRD counts do not match the specification
- PRD L7 ("nine companies publish ads only on their own careers page") versus 12 own-page tasks (.27-.38: Skyro, Bending Spoons, JET BI, Outside Digital, B9, Scalable Solutions, Onde, Immigram, Framer, Better Stack, Automattic, 37signals). Doumo, listed in ticket .25 as one of the own pages, appears nowhere.
- PRD L7 says "twenty" services in total. The REQ has 19 connector sections and TKT .1 still blocks a Jobvite task (.16) that has no section. Research L261 says Jobvite forbids automated access and moved to pob. The epic CHILDREN list (TKT L36-77) omits .16 and .21/.22.
- Fix the numbers and drop the stale dependency (.16) on .1.

### N2. The epic and ticket description is stale
- TKT L15-30 (epic): states "Zadania nie są jeszcze przygotowane", has label `needs-info`, and names Built In and startup.jobs as sources of the epic (they moved to pob). The children carry ready-for-agent, so the epic label and text contradict them.

### N3. Mechanics in the requirements that belong in the design
- REQ TT-R03 ("pages of up to 1000"), WD-R04 (20 per page, `total`), RP-R05, RM-R03/R04/R05 (categories, sitemap, 20 per page), CM-R03 (page URLs), WK-R04 (4 s), CL-R11 (retries, 30 s, 20 MB), CM-R01 (Comeet UIDs), the 87-entry list with `<!-- altitude-ok -->` markers, and "read through the application's read of current ads" in about 40 ACs. They duplicate SD and doubly maintain facts (the same TT page size appears in SD L284). They are mostly owner-confirmed, but the file grew to 1245 lines. A reader cannot tell the product rule from the protocol detail. Keep behaviour in REQ, and move addresses and page sizes to SD.
- The PRD, too, carries mechanics in "such a sync counts as incomplete" (PRD L40).

### N4. Title rule risk of false positives (CL-R13)
- SD L53-67: `\b(general|open|...)\s+(interest\s+|internship\s+)?applications?\b` also matches a real role such as "Open Application Security Engineer" or "General Applications Engineer". The rule was tested on 9 000 titles of one day, and the REQ promises "a title naming a role without such words is kept". Nothing tests the near-miss. The unattended daily run then silently drops a real job. Anchor, or add a negative test.

### N5. WK-R04's pacing is a per-process gate
- REQ WK-R04 (L267) says "also when several Workable lists sync at the same time"; SD L325 implements "the worker process keeps one gate". It holds only for one worker process. The deployment's process count is not stated (SD D5, L90: "run in parallel up to its pool size"). The gate is held while a waiting request "holds its run" (up to 6 lists in a row, fine). State the single-process assumption or the shared gate.

### N6. "Fails" versus "stored nothing" in CL-R11
- REQ CL-R11 (L52), CL-AC11 (L72): "the sync fails". SD L78: "so the run fails when it stored nothing". Glossary defines a failed sync as one that fetched no ad. For per-ad services (remocate, BambooHR) an outage after some ads were stored ends incomplete, not failed. The AC wording should say "fails or is incomplete, and no ad becomes unavailable".

### N7. Several "Assumption of the task" items stay open and the same pattern repeats 14 times
- REQ L433, L467, L500, L537, L572, L605, L643, L711, L747: the empty form, the salary form or the work-mode words were not recorded, so the task "settles it from the recorded responses and records a correction". This pushes research debt onto the runner. Record the missing shapes once (a short probe), then close the assumptions. This is the same debt as M2 and M1.
