# Public reads of recruitment services and careers pages

Verification date: **2026-11-27**. This investigation checked, for every recruitment service, job portal and company careers page of the epic `oferty-pracy-amk`, how a program reads one company's whole list of ads without an account: the request, paging, the fields of an ad, the answer for a missing list, and what limits completeness. It extends the [research on company career pages](zrodla-firmowe-ats-2026-11-22.md) of 2026-11-22 and records what was true on the day; it decides nothing. The decisions taken from it are in the epic's [requirements](../specs/amk-zrodla-firmowe/requirements.md) and [solution design](../specs/amk-zrodla-firmowe/solution-design.md).

## Method

Every read was a plain public GET or POST, without login, key or bot-protection bypass; the Comeet widget token was not used. Ad counts are those of the day. Board identifiers marked "guess" were found by trying a name and confirmed by the ad text. Terms of service were read only for the job portals and HTML-only services; for companies' own pages only robots.txt was checked.

## Lever

Read: `GET https://api.lever.co/v0/postings/{company}?mode=json`, EU companies on `api.eu.lever.co`; one request returns the whole list as a JSON array; a missing company answers 404 `{"ok":false,"error":"Document not found"}`. The public read also filters by exact values of `commitment`, `team`, `department`, `location`; the values are each company's own (Contentsquare: `commitment=Full-time` keeps 19 of 26, `department=Engineering` keeps 0). Counts: 1inch 3, contentsquare 26, truv 9, metabase 21, superside 13, toptal 23, fly 2, coinspaid (EU) 31, pnlfin (EU) 4. Fields: `id`, `text`, `hostedUrl`, `createdAt` (ms), `categories.{commitment,location,team,department,allLocations}`, `workplaceType` (remote 76, hybrid 52, onsite 4 of 132), `descriptionPlain`, `lists[]`, `additionalPlain`, `salaryRange{min,max,currency,interval}` (13 of 132). No company name, no expiry, no seniority.

## Services read through a data endpoint

### Ashby
- GET api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true; one request, whole list, no paging; {jobs:[], apiVersion}. Board name case-insensitive.
- Largest mistral.ai 267 jobs 3.4 MB. 404 -> plain text "Not Found". Empty board unverified (presumably {"jobs":[]}).
- Counts: block-labs 4, Cyberhaven 37, lemlist 22, ruby-labs 35, chilipiper 4, roompricegenie 13, theydo 1, zapier 9, keyrock 11, tigerdata 2, patrianna 27; async: 1password 77, lightdash 3, deepnote 3, goteleport 28, kit 9, linear 30, localstack 10, mazedesign 8, mistral.ai 267, n8n 76, supabase 82, toggl 404 (gone), triggerdev 5, expensify 3, helpscout 7, kraken.com 96, nango 3, oyster 16, revenuecat 10, testgorilla 3, clickhouse 211, docker 47, elevenlabs 108, resend 11, temporal 90, posthog 9, buffer 2, weaviate 2, stickermule 3, duck-duck-go 9, pandadoc 11.
- Fields jobs[]: id (UUID), title, jobUrl, descriptionHtml/descriptionPlain (one block), location (text), secondaryLocations[].location, address.postalAddress; workplaceType Remote/Hybrid/OnSite/null; isRemote true also for Hybrid (don't use); employmentType FullTime/Contract/Intern/PartTime; compensation.compensationTiers[].components[] {compensationType Salary|Equity..|Commission|Bonus, interval "1 YEAR"/"1 MONTH"/"1 HOUR"/"NONE", currencyCode, minValue, maxValue}; Salary on 396/1404 jobs; publishedAt ISO; no expiry, no seniority; department, team; isListed always true. No company name.

### Greenhouse
- GET boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true&pay_transparency=true; one request, no paging; meta.total = len. Largest body cloudflare 9.5 MB (stripe 766 jobs 6.1 MB).
- 404 -> {"status":404,"error":"Job not found"}; empty -> 200 {"jobs":[],"meta":{"total":0}} (remotecom).
- Counts: goodnotes 4, starburst 36, nebius 340, smartcatplatforminc 28, fundraiseup-usa 9, binance 227, toloka 14, remotecom 0; async canonical 319, grafanalabs 137, sourcegraph91 7, assemblyai 18, ledgy 3, lokalise 4, airbnb 200, chainguard 105, cloudflare 533, coinbase 256, customerio 22, datadog 391, elastic 369, gitlab 243, mozilla 153, stripe 766, tailscale 87, wikimedia 13, ghost 5, pulumicorporation 4, pandadoc 11.
- id = post id; internal_job_id repeats (791/4304 posts are extra per-country/translated posts of the same job).
- absolute_url: on 14/28 boards the company's own site (stripe.com/jobs/search?gh_jid=...).
- content = HTML-entity-escaped HTML, one block; pay often embedded.
- location.name free text; offices[]. No standard work mode / employment type; custom metadata[] per company.
- pay_input_ranges[] {min_cents, max_cents, currency_type, title, blurb}; no period field (only in title text); 1377/4304 jobs, 12/28 boards.
- seniority only custom metadata. first_published, updated_at. application_deadline always null. departments[]. language. company_name on every post (may have trailing space / suffix "- USA").

### Workable
- Widget GET apply.workable.com/api/v1/widget/accounts/{board}?details=true: all jobs one request; {name, description, jobs[]}; description only with details=true.
- v3 POST paged 10; v2 per-job detail has description/requirements/benefits separately.
- 404 plain "Not Found"; empty (infiterra) 200 jobs:[].
- Counts brandbastion 6, feeldco 5, thesoul-publishing-1 3 (name "TheSoul Group"), infiterra 0, huggingface 9.
- jobs[]: shortcode id, title, url (apply.workable.com/j/{shortcode}), description HTML (includes requirements), country/city/state, locations[]; telecommuting bool (no hybrid); employment_type "Full-time"/""/"Contract"/"Other"; no salary; experience ("Mid-Senior level", ...); published_on date only; no expiry; department. Company name at account level (name).
- Largest 101 KB.

### Recruitee
- GET {host}/api/offers/ one request {"offers":[]}; host may be own domain.
- 404 {"error":"Not Found"}; empty (wallarm) 200 offers:[].
- Counts careers.hostaway.com 11, novakidteachers 1, redsky 16, wallarm 0.
- offers[]: id int, title, careers_url, description HTML + separate requirements HTML; location string, city, country, locations[]; remote/hybrid/on_site booleans; employment_type_code fulltime_permanent/contract; min/max_hours_per_week; salary {min,max,period year|month,currency} strings (0/28 on listed boards); experience_code; published_at "YYYY-MM-DD HH:MM:SS UTC"; close_at null; status published; department; company_name on each offer. Largest 265 KB.

### Breezy
- GET {board}.breezy.hr/json bare array, no paging; social-discovery-ventures 25 (was 37; portal also 25).
- 404 -> HTML page. No empty board.
- id, name (title), url ({board}.breezy.hr/p/{friendly_id}); NO description in JSON (only in ad page HTML div.description; no JSON-LD).
- location, locations[] {country{name}, state, city, primary, is_remote, remote_details.value remote|remote-location|hybrid}; type{id fullTime,name}; salary string ("" on all); published_date ISO; department; company{name}.

### BambooHR
- List GET https://{board}.bamboohr.com/careers/list (Accept: application/json) -> {meta:{totalCount}, result:[]}; no paging; NO description in list.
- Detail GET /careers/{id}/detail -> result.jobOpening; full read 1+N (wildix 14).
- Counts: chainstack 6, mercuryo 6, toyou 2, prezi 3, wildix 13, appewa 0; fortris gone.
- Missing board: 302 -> www.bamboohr.com, empty body. Empty: 200 totalCount 0. Unknown ad detail: 404 json not_found.
- List: id string, jobOpeningName, employmentStatusLabel free text, employmentType null, location{city,state}, atsLocation{country,state,province,city}, isRemote null, locationType "1" remote / "0" onsite (no "2" seen = hybrid?), departmentLabel.
- Detail: description HTML, jobOpeningShareUrl, datePosted YYYY-MM-DD, minimumExperience (Entry-level/Mid-level/Experienced/Manager/Supervisor/null), compensation null on all, jobOpeningStatus "Open", location.postalCode/addressCountry. No expiry. Company name: GET /careers/company-info result.name.
- totalCount equals items. Largest list 4.5 KB, detail 35.6 KB.

### Personio
- GET https://{board}.jobs.personio.de/xml (text/xml, <workzag-jobs><position>); descriptions included; one request; no paging/total. Do NOT pass language param (?language=de drops descriptions).
- vivid 17. Missing board: 404 HTML. No empty board seen.
- position: id, name, jobDescriptions/jobDescription[]/{name,value CDATA HTML}, office, additionalOffices/office[], no work mode field ("Remote" only as office name), employmentType "permanent", schedule "full-time", seniority experienced/entry-level, yearsOfExperience, createdAt ISO, keywords, department, salaryInformation{min,max?,currencyCode,type yearly} on 11/17. No ad URL: build https://{board}.jobs.personio.de/job/{id} (200 checked). No expiry. Company name not in XML (subcompany legal entity on 4/17). 154 KB.

### Teamtailor
- GET https://{host}/jobs.rss; DEFAULT MAX 100 ITEMS; use ?per_page=1000 and offset paging until short page. No total; unordered.
- Hosts: sweatcoin.teamtailor.com 2, alberblanc.teamtailor.com 14, join.noda.live 4, careers.playnetic.com 7, careers.replika.com (or replika.teamtailor.com) 3, career.tecalliance.net 17, fxcintel.teamtailor.com 0, utorg.teamtailor.com 5, careers.korial.com 0. playnetic.teamtailor.com & fxcintelligence.teamtailor.com 404.
- Missing host: 404 HTML. Empty: 200 RSS, channel without items.
- item: guid UUID, title, link (ad page; numeric job id in path), description HTML entity-escaped, pubDate RFC822, remoteStatus none|onsite|hybrid|fully, tt:locations/tt:location[]/{tt:name,tt:address,tt:zip,tt:city,tt:country}, tt:department, tt:role. No employment type, salary, seniority, expiry. Company name = channel title (or item company_name on multi-company account).
- *.teamtailor.com host serves jobs.rss even with custom domain. TecAlliance 128 KB.

### Workday
- POST https://{tenant}.{wdN}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs body {"limit":20,"offset":N,"searchText":"","appliedFacets":{}}; MAX limit 20 (21 -> 400). total only on offset 0 (later 0). Past end it wraps around (returns first page again) -> stop by total from page 0. Dedupe by externalPath.
- NO description in list: detail GET .../wday/cxs/{tenant}/{site}{externalPath} -> jobPostingInfo.
- zendesk.wd1/zendesk 130; semrush.wd5/semrushcareers 6.
- Wrong site 404 {"errorCode":"S21",...}; wrong tenant 422; missing ad 404 S21.
- List: title, externalPath, locationsText, postedOn relative text, remoteType, timeType, bulletFields[0] req id.
- Detail: id hex, jobReqId, title, jobDescription HTML, externalUrl, location, additionalLocations[], country.descriptor, remoteType tenant labels (Zendesk "Fully Flexible"/"Hybrid"/"In Office", Semrush "Hybrid"/"Remote"; absent 21/130), timeType "Full time", startDate YYYY-MM-DD, endDate rare (1/130). No structured salary (text in description). hiringOrganization.name legal entity.
- Zendesk full read 7 list + 130 detail = 137 requests.

### Rippling
- List GET https://api.rippling.com/platform/api/ats/v2/board/{board}/jobs?pageSize=1000 -> {items, page, pageSize, totalItems, totalPages}; items one per (job,location): dedupe by id, merge locations. Past end -> empty items.
- NO description in list: detail GET .../board/{board}/jobs/{id}.
- vdxtvakaexponentialinteractive 404 "Job Board not found" (VDX gone). prisma-careers 2, chess 12.
- Missing board 404 {"error_code":"RESOURCE_NOT_FOUND","message":"Job Board not found"}.
- List: id UUID, name (trailing spaces), url https://ats.rippling.com/{board}/jobs/{id}, department.name, language, locations[]{name,country,countryCode,state,city,workplaceType ON_SITE|HYBRID|REMOTE}.
- Detail: description.company + description.role HTML, workLocations[], employmentType.label SALARIED_FT|HOURLY_FT|CONTRACTOR|TEMP, createdOn ISO, payRangeDetails[]{currency,frequency YEAR,...,rangeStart,rangeEnd}, companyName. No seniority, expiry.

### Pinpoint (Tabby)
- GET https://tabby.pinpointhq.com/postings.json (NOT jobs.json: jobs.json is per job and incomplete). Descriptions in list, no paging. 59 ads / 31 jobs.
- Missing: 404 HTML.
- data[]: id numeric string, title, url (/en/postings/{uuid}), description + key_responsibilities(+_header) + skills_knowledge_expertise(+_header) + benefits(+_header) HTML (Trix), location{name,city,...}, workplace_type onsite|remote|hybrid, employment_type full_time (+_text), compensation_minimum/maximum/currency/frequency, compensation_visible (12/30 jobs), deadline_at (5/59), job{id,department,...}. No publication date in JSON (only ad page JSON-LD datePosted). Company name not a real field.

### Gem (Rootly)
- GET https://api.gem.com/job_board/v0/rootly/job_posts/ array, descriptions in list, no paging. 16 ads.
- Missing: 404 JSON "Job board with vanity URL path X not found".
- id, title, absolute_url, content HTML, content_plain, location.name, offices[], location_type hybrid|remote, employment_type full_time, no salary field, first_published_at, departments[]. No company name.

### Nodi (dLocal)
- GET https://api.nodi.global/job-offers/active/company/dlocal array, descriptions in list, no paging. 63 ads.
- Missing company: 200 [] (indistinguishable from empty!).
- id UUID, title, magic_link (ad page), description HTML, location text, modality Hybrid|Remote, type Full-time, min_salary/max_salary/currency/frequency Annual|Monthly (3 ads), seniority free text, created_at/updated_at, department, company "dLocal". Response also has evaluation_framework (internal) - ignore.

### HiBob (Tangem)
- GET https://join-tangem.careers.hibob.com/api/job-ad with header companyIdentifier: join-tangem (public id = host label). 19 ads, descriptions in list, no paging.
- Missing: 401 HTML.
- jobAdDetails[]: id UUID, title, description/requirements/responsibilities/benefits HTML, site, country (office), workspaceType remote|on_site, employmentType Permanent|Contractor, payTransparency* (null), publishedAt ISO, department. URL build https://join-tangem.careers.hibob.com/jobs/{id}. Company name /api/career-site companyName.
- Tangem own page careers.tangem.com (Super.so/Notion static HTML): "Open Positions" sections .notion-callout, ads a.notion-link.notion-page href=/{slug}, title span.notion-page__title; ~165 closed ads in .notion-toggle "Closed positions" (exclude). 17 open; 5 own-only: backend-engineer-logistics-stack, senior-backend-developer, head-of-creator-partnerships, regional-growth-manager-india, head-of-brand-communications-pr-1. Ad pages free-form Notion, no structured fields.

### Lucca (Tremau)
- HTML only, server-rendered: https://jobs.world.luccasoftware.com/tremau list ul.jobBoard-offers-list > li.jobBoard-offers-item (a.jobBoard-offers-item-link href+title, .jobBoard-offers-item-time date text, span.tag location/contract/"Remote working"). 4 ads incl. "Spontaneous Application" (not real ad).
- Detail page data-testid: job-offer-title, -location, -remote-work, -description, -expected-profile, -company-description, -publication-date ("On 11/2/2026" M/D/Y). id = UUID at end of slug. Missing: 404 HTML. Turnstile only on apply form.

### Comeet (Muse Group FA.001 slug musegroup; SuperPlay 28.003 slug superplay)
- Documented API GET https://www.comeet.co/careers-api/2.0/company/{uid}/positions?token=... needs widget token (embedded on mu.se/vacancies and superplay.co/careers). Owner allowed using the key (C, 2026-11-27). Not called by probe.
- No-key alternative: hosted page GET https://www.comeet.com/jobs/{slug}/{uid}, inline COMPANY_POSITIONS_DATA JSON (full descriptions). Muse 25, SuperPlay 19.
- Missing: 302 to comeet.com home.
- uid, name, url_active_page (company page), url_comeet_hosted_page, custom_fields.details[]{name,value HTML,order}, location{name,country,city,is_remote}, workplace_type Remote|Hybrid|On-site, employment_type, experience_level, time_updated only, department, company_name.

### Zoho Recruit (Effvision)
- List GET https://careers.effvision.com/jobs/Careers: hidden input value = entity-escaped JSON array (items with Posting_Title). 20 ads.
- Detail per ad /jobs/Careers/{id}/{slug}?source=CareerSite: var jobs = JSON.parse('...') with \xHH escapes; Job_Description HTML, Date_Opened, Salary, Work_Experience.
- List fields: id, Posting_Title, Remote_Job bool, Job_Type, Country, City, Publish.
- Missing company: 200 "Page does not exist"; missing ad: 200 "no longer available". Company name only in title "Effvision Careers".

## Services and portals read as web pages

### JazzHR
- HTML only; no public per-company feed (API needs company key, not used).
- List GET https://{board}.applytojob.com/apply — one page, all ads: digitalalchemylimited 9, codekeeper 29. li.list-group-item: title, /apply/{10-char id}/{slug}, location, department.
- Detail /apply/{id}/{slug}: .job-header h2 title, div[title=Location], #resumator-job-employment (e.g. Full Time), div[title=Department], #resumator-job-experience (seniority), #job-description HTML. No date, no salary, no JobPosting JSON-LD (Organization block has company name).
- Unknown board -> 302 to info.jazzhr.com/job-seekers.html; unknown ad -> 410.
- robots: Disallow /cb only; /apply allowed. Terms: no scraping clause.

### Jobvite
- HTML only, no feed. List GET jobs.jobvite.com/{board}/jobs — absolute 14 ads in table.jv-job-list; no paging (nutanix 132 on one page).
- Detail /{board}/job/{8-char id}: JobPosting JSON-LD (identifier, title, datePosted, employmentType, industry, jobLocation, hiringOrganization.name, description HTML, baseSalary empty).
- Unknown board -> 302 search.jobvite.com/?invalid=1; unknown ad -> 303 ...error=404.
- robots: none (404). TERMS FORBID: "may not copy, distribute, scrape … these materials."

### Built In
- Keeps ads itself (full description on own page, JSON-LD JobPosting incl. validThrough, baseSalary, jobLocationType).
- List HTML /jobs/remote/... ?page=N, 25 per page, up to page 1000 (cap or end unknown).
- robots allows /jobs and /job/ except many filter paths. TERMS FORBID bots/scrapers/crawlers.

### startup.jobs
- Cloudflare challenge 403 on plain GET. Stopped. robots allows Claude-User etc.

### remocate.app (www.remocate.app)
- Keeps full copy (JSON-LD description, url = original ATS posting, validThrough, datePosted, identifier UUID, hiringOrganization, employmentType, jobLocationType, applicantLocationRequirements).
- Whole board 2674 ads: sitemap /sitemaps/jobs.xml (all URLs + lastmod); HTML /?page=N 20/page, 134 pages; RSS /feed.xml latest 50. Filters workType, category, country, salary, fresh, q.
- robots Allow / (incl ClaudeBot); disallow /api/. Terms silent on automation.
- Many ads are copies of ATS postings (e.g. greenhouse mozilla) -> same ad from two sources.

### Scribble (Consider)
- Ads only link out: card title and Apply link to job.applyUrl (external ATS); no detail page; no description (only llmFeatures summary).
- API POST /api-boards/search-jobs needs per-visit CSRF token + cookie; classifier refused that call; ATS host count not done.
- Consider TERMS FORBID robots/scrapers without written permission.
- => By ADR 0003 not a source (keeps no ads).

## Companies' own careers pages

- Skyro: GET https://www.skyro.io/career-and-culture; Next.js flight chunks (self.__next_f.push) object anchorId "open-roles" vacancies[] 41 ads; id documentId (24 chars); page /career-and-culture/vacancy/{documentId}; fields title, department, locations[], workSiteType Onsite/Remote; description pointer to text chunk (plain text). Empty vacancies:[]; broken = no open-roles anchor. robots ok (disallow /_next/, /api/). Fragility medium.
- Onde: GET https://onde.app/careers static HTML ul.vacancies li.vacancies__item a.vacancies__link-item; 3 ads; id slug; page /careers/{slug}: h1.vacancy-hero__title, .vacancy-hero__tags .tags__title (department, employment type), .vacancy-description__content HTML. No location/mode/salary/dates. Empty: ul without li; broken: no ul. robots Disallow *? only.
- B9: GET https://bnine.com/careers Astro HTML h2 "Open positions" ul>li>a[href^="/careers/"] h3 title p teaser; 5 ads; slug; page h1 + h2 sections with ul li; salary/mode only prose. Missing ad -> 302 to /careers. robots.txt & sitemap 403 Cloudflare (pages 200). Fragility high.
- Immigram: GET https://www.immigram.io/career Webflow; two lists under #career_open-position (promoted + regular), a.section_career-vacancies_card, h6 title, .section_career-vacancies_card_param (type, mode); 3 ads; slug; page /career/{slug} h1, .section_career-params_item (experience, type, mode), .w-richtext. Empty .w-dyn-empty. robots allow all.
- Scalable Solutions: GET https://scalablesolutions.io/careers/vacancies Astro island JobListing props JSON (Astro [type,value] encoding) vacancies 5 with full markdown; id slug/documentId (NOT numeric id); page /careers/vacancy/{slug}; name, location text, time, experience, createdAt/updatedAt/publishedAt, markdown, category.name. Missing ad 404 "Not found". robots ok.
- JET BI: GET https://jetbi.com/vacancy Drupal .vacancy-list-rows .views-row article.vacancy-card[data-history-node-id]; 6 ads; .vacancy-card__title, .vacancy-card__meta "Full-time, Remote, B2B"; page /vacancy/{slug} field--name-field-vacancy-overview/-requirements/-we-offer. Empty zero rows. robots ok.
- Outside Digital: GET https://outside.digital/career __NEXT_DATA__ props.pageProps.vacancies[] categories with jobs[]{id,job,city}; 6 ads; page /career/{id}; detail /_next/data/{buildId}/career/{id}.json pageProps.vacancyDetails: name, category.name, city, expirience, description HTML, skills[], published_at. buildId changes per deploy (stale -> 404). robots ok.
- Bending Spoons: GET https://jobs.bendingspoons.com/ __NEXT_DATA__ props.pageProps.list[] 40 ads full content; id 24-hex; page /positions/{id}; jobTitle, highLevelDescription, responsibilities[], requirements[], sellingPoints[], officeLocations[], availableAsRemoteInDefaultCountries, additionalRemoteWorkCountries[], typesOfContract[], workSchedule, status. robots empty. Fragility low.
- Doumo: list readable (7 ads, links to notion.site), ad text NOT readable by GET (Notion app shell). -> blocked.
- Tangem own: robots.txt Disallow: / for all -> blocked under rule D. 17 open, 166 closed in toggle.
- Better Stack: GET https://betterstack.com/careers single HTML div[data-careers-roles-target='roleContent'][data-role][data-role-title], full description, salaryBase/salaryHardcore, remoteLocation/onsiteLocation; 8 roles; no ad pages, no dates. robots ok.
- Framer: GET https://www.framer.com/careers/ a[data-framer-name="Role"][href="./{slug}"] with [data-framer-name=Role|Team|Location] p; 9 ads; page /careers/{slug} free text. Fragility high.
- Automattic: GET https://automattic.com/work-with-us/jobs/ inline ghJobsData=[...] (Greenhouse objects, no public board) 6 ads; id, title, slug, href, content HTML-escaped, metadata. Missing ad redirects to list.
- 37signals: https://37signals.com/feed/jobs.xml Atom; 0 today; empty = no entry.
- Shopify: Ashby, no public board; own page 115. -> blocked.
- Deel: Ashby public 0; own page 230 records w/o description. -> blocked.
- Postman: Workday postman.wd108 tenant postman site careers -> Workday task (37 jobs?).
- Remote.com: Remote ATS no public read; remote.com/openings 46 -> blocked.
- dbt Labs: Greenhouse fivetran 200 -> Greenhouse task.
- Raycast: Ashby raycast 0 -> Ashby task. Doist: Workable doist 0 -> Workable task. Builder.io: no ads, none.

## Companies of the Scribble portfolio

Board itself: numJobs 735, numCompanies 90 (company list not readable without CSRF API). Portfolio from scribble.vc/portfolio, 178 links. ~1,582 ads on boards found. Remote QA matches: 0 (BVNK QA Automation, PL among locations, not remote).
Ashby: hadrian-automation 187, baseten 112, whoop 107 (guess), cowboyspace 66, brainco 47, AeroVect 44, parallel 44, swarmaero 42, Abridge 34, omni 32, sunday 30, XDOF 30, periodic-labs 28, cuspai 27, droyd 25, chaidiscovery 23, aiuc 21, "Applied Compute" 20, Capable 17, generalintuition-medal 17, town 16, luminai 15, superdial 13, adaptivesecurity 12, veeda-ai 11, welltheory 10, Lance 8, lapel 8, laurel 9, lightspark 8 (guess), mystenlabs 9, Raindrop 9, sabi 9 (guess), "American Terawatt" 7, titan 7, critical-energy 6, dittoai 5, MotherDuck 5, gridwise 4, poolside 4, theacademysf 4, publicinterestco 3, tachyon 2 (guess), guild 2, synctera 1, Proximal 0 (unlisted?).
Greenhouse: vardaspace 135, stokespacetechnologies 63 (guess), panthalassa 54 (guess), peregrinetechnologies 54, bvnk 43 (EU board), withorb 13, karat 12, generallegalllp 12, aptoslabs 7, sesolabor 7, omenai 5, vivodyne 3.
Lever: luxurypresence 22 (guess), retro 9 (guess), brilliant 3.
BambooHR: verto 9. Breezy: alliance 5. Gem: theburntapp-com 4. Rippling: dub 2, highlight-careers 2. Comeet: Chaos Labs E8.007 slug chaoslabs ~6.
Workable (429 rate limit, unverified): Onodrim ~24, Checkmate usemate ?.
YC jobs: Lance(also Ashby), Laurence 6, BuildBuddy 4, cmux 3, Torus 2, Agentcard 1, GETASAP 1.
Dover: Warmly ?, Smack ?.
Own page: Aidaly 15, Dream Labs ~9 (email), Deliberately 4, Zingly 4, Aerdos 2, Swantide 1, FinalDose 1, Gamow Labs 1 (email), Tenkara 2.
Whatnot: 403 on curl; greenhouse board gone; own site ~148.

## Filters the services apply themselves, and entries that are not job ads

Checked on 2026-11-27 for the owner's target: senior software engineering and developer roles. A filter is kept only when the service applies it in its own request.

Cross-service: a filter value that no longer exists returns 200 with an empty list (Lever, Teamtailor, Recruitee, Workable, Rippling), so a renamed department looks like every ad withdrawn. Unknown parameters are silently ignored (whole list returned).

### Lever
- department= (case-insensitive), team= (exact), commitment=, location= (exact). Same param repeated = OR; different params = AND. level= never filled (don't use). group= reshapes. URL-encode commas/&.
- Filters: 1inch department=Product (1 of 3; guess); contentsquare department="Engineering, Product, and Design" (2 of 26); truv team=Engineering (3 of 9); metabase team=Engineering (7 of 21; Success Engineering excluded); superside department="Technology, Product & Design" (1 of 13); toptal department=Engineering (2 of 23); fly whole (2); coinspaid whole (32; department=Engineering 12 drops "QA Principal" in team Management); pnlfin department=Engineering (3 of 4); luxurypresence department=Engineering (1 of 22); retro whole (9, biotech); brilliant team=Engineering (1, itself a talent pool).
- Non-ads: retro "Open Application"; luxurypresence "General Inquiries"; brilliant "Future Engineer" (description: "future consideration" form). No marking field.

### Workday
- appliedFacets works (facet ids per company, returned under facets; several values OR). searchText is full-text incl. description - unusable.
- zendesk appliedFacets {"jobFamilyGroup":["5c7e2781e58b013cfae0600047618a63","1815d3ad6904104bcf0cc0ab3f006a3b"]} (Engineering + Information Technology Group) 10 of 130; drops 2 "Forward Deployed Engineer" (Sales).
- semrush {"jobFamilyGroup":["d0af68b7c12d1000b139406d051c0000"]} (Software Development) 1 of 6.
- postman whole (47; one category only).
- Non-ads: semrush "Join Our Talent Pool" (JR100199, no locationsText).

### Teamtailor
- department= exact, case-sensitive, ONE value only (repeat keeps last). role= exact. query= full-text (unusable). Others ignored.
- Filters: replika department="Engineering Team" (3 of 3). All others whole list (sweatcoin 2, alberblanc 14, noda 4 - backend ad has no department, playnetic 7, tecalliance 17 - engineering over several departments, utorg 5 - two tech departments, fxcintel 0, korial 0).
- Side: TecAlliance /de-inf/jobs.rss has 25 (8 extra German vocational-training ads).
- Non-ads: noda "Senior Technical Support Specialist (Talent Pool)", "Technical Support Specialist (Talent Pool)".

### Recruitee
- department= exact, case-sensitive, one value; tag= exact. Others ignored.
- Filters: hostaway department=Engineering (2 of 11); novakid whole (1); redsky whole (15); wallarm 0.
- Non-ads: redsky "Open Call For Founders"; redsky 6 entries tags ["RRS","talentpool"] with job-like titles. Rule: skip when a tag normalised (lowercase, no spaces/hyphens) equals "talentpool".

### Workable
- Widget /api/v1/widget/accounts/{a}?details=true&department=<exact> (case-sensitive, repeat = OR). Widget repeats one job per location (dedupe by shortcode). Space requests 4-8 s (429 otherwise).
- Filters: feeldco department=Engineering (2 of 5). Whole: brandbastion (1 job / 6 rows), thesoul-publishing-1 3, infiterra 0, huggingface 9, doist 0, usemate 4 (Scribble, verified). onodrim 404 (wrong name).
- Non-ads: huggingface "Wild Card"; thesoul "Spontaneous Application".

### Personio: no filtering (all params ignored). Whole list. None found.
### BambooHR: no filtering. Whole list (chainstack 6, mercuryo 6, toyou 2, prezi 3, wildix 13, appewa 0, verto 9). Non-ads: chainstack "Expression of Interest - Account Executive", toyou "Open application", wildix "Join Wildix: Your Opportunity Awaits!" (description check).
### Breezy: no filtering. Whole (social-discovery-ventures 25, alliance 5). None ("General Partner" is a real job).
### Rippling: departments= exact, repeat = OR; searchQuery= titles only. chess departments=Engineering (5 of 12); prisma-careers departments=Engineering (guess); dub whole 2; highlight-careers whole 2. Non-ads: prisma "General Applications: Engineering", "General Applications: Product".

### Shared patterns (tested on 620 titles / 321 descriptions)
Title: (?i)\b(general|open|spontaneous|unsolicited)\s+(applications?|inquir(y|ies)|call)\b|\btalent\s+(pool|community|network)\b|\bexpression\s+of\s+interest\b|\bwild\s*card\b|initiativbewerbung|candidature\s+spontan|don.?t\s+see
Description (second check): don.?t\s+see\s+(a|an|the|any)?\s*(\w+\s+){0,2}(role|job|position|opening|vacanc)|future\s+consideration|general\s+interest\s+form|not\s+a\s+live\s+vacancy|no\s+job\s+openings?\s+fit|expression\s+of\s+interest|apply\s+as\s+a\s+general
Not "talent pool" in descriptions (false positives in recruiter ads). Not bare "general"/"future". Risk: a real job description ending with a "Don't see a role that fits?" footer.

Filters exist only on Pinpoint, remocate, Lucca (Lucca: place/contract only -> unusable). Greenhouse has per-department endpoint (leaf only, no description, many depts) -> whole list. All others whole list (Ashby, Gem, Nodi, HiBob, Comeet, Zoho, JazzHR, own pages). Silent empty on unknown filter value: Pinpoint, remocate.

Pinpoint tabby: postings.json division_id=2373,18962,2433,8051,2426 (Engineering, Technology, Integrations, Information Security, Analytics): 20 of 58. Unknown divisions of empty departments -> risk; whole list reasonable.
remocate: category= one per request (development 1004, manager 417, marketing 306, sales 181, design 164, analytics 114, qa 93, hr 89, other 89, finances 80, support 60, legals 38, none 39; total 2674). Multiple categories in one request -> whole board / 0. Unknown -> 0. q searches descriptions (unusable). F1 development+qa = 1097; F2 +manager = 1514. Uncategorized engineering ads unreachable by category.
Comeet: careers-api with token worked (Muse 25, SuperPlay 19); no filters. Chaos Labs read via hosted page (token not used: not covered by owner's permission). Muse "Talent Pool" (uid AE.C6C).

Non-job entries (title pattern only; no marker fields):
Ashby: chilipiper "General Interest"; roompricegenie "Talent Pool: ..." x6 (incl Fullstack Engineer, Data Engineer); n8n "Leadership roles (Talent Pool)", " Design Talent Pool", "GTM (German-speaking) Talent Pool", "Account Executive Talent Pool EMEA/US"; oyster "Oyster Talent Community Sign Up"; 1password "... — Future Opportunities (...)"; testgorilla "... - Future opportunities" x2; periodic-labs "Don't See Your Role? Apply Here!"; droyd, Applied Compute, generalintuition-medal, guild "General Application"; aiuc "Wildcard".
Greenhouse: chainguard "Submitting for a General Application", "Submitting for a General Internship Application"; fivetran "Can't find a role for you? Submit a general application."; sourcegraph91 "Join our Talent Community to learn about future job opportunities!"; binance "Join Binance's Global Talent Network"; nebius "Nebius London Talent Pool"; grafanalabs "Future Sales Openings: Account Executive, US |Remote|"; panthalassa, sesolabor "General Application"; generallegalllp "General Interest Application: Attorneys".
Lucca: "Please send us your CV - Spontaneous Application". remocate: "Talents Pool", "Talent pool: Benchling Expert", "Frontend Developer (Top Talent Pipeline)".
Kept on purpose: Automattic "Experienced Software Engineer", GitLab future-opportunity sales ads, Elastic "0000: Pipeline" dept ads, Cloudflare BDR "open application" note, Canonical PM, General Intuition "Technical Interns and New Grads", lemlist "Top talent wanted", aiuc "Former Founder", Analog Devices "FY27 Intern Opportunities".
No description rule (phrases occur in real ads).

Pattern B:
(?ix) \b(general|open|spontaneous|speculative|unsolicited)\s+(interest\s+|internship\s+)?application\b | ^\s*general\s+interest\s*$ | \btalents?\s+(pool|community|network|pipeline)\b | \bfuture\s+(\w+\s+)?(opportunit\w*|openings)\b | \bdon.?t\s+see\s+(your|a|the)\s+(role|position|job) | \bcan.?t\s+find\s+(a|the|your)\s+(role|position|job) | ^\s*wildcard\s*$ | initiativbewerbung | blindbewerbung | candidature\s+spontan
Risk: "Talent Community Manager" (real job) would match.

## Conclusion

Most company lists can be read whole in one request; BambooHR, Workday, Rippling, Breezy, Zoho, Lucca and JazzHR give the description only in one read per ad, Teamtailor needs `per_page`, Workday pages by 20. Three services cannot tell a missing list from an empty one by status (Nodi, Comeet, Zoho). Jobvite, Built In and Consider forbid automated access in their terms, startup.jobs blocks plain requests, and Tangem's own page forbids robots; those sources moved to the epic `oferty-pracy-pob`.
