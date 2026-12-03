○ oferty-pracy-amk [EPIC] · Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: epic
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/PRD.md

DESCRIPTION

  Właściciel podał 89 linków do stron kariery firm i portali. Eksploracja     
  (badanie: docs/research/zrodla-firmowe-ats-2026-11-22.md) pokazała, że      
  prawie każda strona firmy to nakładka na zewnętrzny serwis (Lever, Ashby,   
  Greenhouse, BambooHR, Teamtailor i 15 rzadszych), w którym firma prowadzi   
  swoją listę ogłoszeń i z którego da się ją czytać publicznie, bez konta.    
                                                                              
  Cel epiku: moduł źródeł pobiera ogłoszenia z tych firm. Lista ogłoszeń      
  każdej firmy w zewnętrznym serwisie jest osobnym źródłem. Źródła z tego     
  samego serwisu pobiera jeden konektor (kod pobierający), a różni je tylko   
  identyfikator firmy w serwisie. Osobnymi źródłami są też portale z          
  ogłoszeniami wielu firm (Built In, startup.jobs, remocate, Scribble) i      
  własne strony kariery firm.                                                 
                                                                              
  Zadanie epiku to jeden konektor razem ze źródłami, które obsługuje. Zadania 
  nie są jeszcze przygotowane do realizacji: przed przekazaniem runnerowi     
  trzeba napisać PRD, wymagania i projekt rozwiązania (skill task-prep).      
                                                                              
  Poza zakresem: 10 linków bez listy ogłoszeń (Fortris, inktech, Sardina, TOP,
  YouHodler, Blum, Adapty, QIC, Nozomi, link do rozmowy z Claude) - opis w    
  badaniu.                                                                    



LABELS: needs-info

METADATA
  load_bearing: CL-R01,CL-R02,CL-R04,CL-R08,CL-R09,CL-R10,CL-R13
  shared: CL-AC01,CL-AC03,CL-AC04,CL-AC05,CL-AC06,CL-AC07,CL-AC08,CL-AC11,CL-AC12,CL-AC13,SH-AC01,SH-AC02,SH-AC03

CHILDREN
  ↳ ○ oferty-pracy-amk.34: Własna strona kariery: Immigram P2
  ↳ ○ oferty-pracy-amk.19: Konektor HiBob P2
  ↳ ○ oferty-pracy-amk.37: Własna strona kariery: Automattic P2
  ↳ ○ oferty-pracy-amk.10: Konektor JazzHR P2
  ↳ ○ oferty-pracy-amk.15: Konektor Gem P2
  ↳ ○ oferty-pracy-amk.27: Własna strona kariery: Skyro P2
  ↳ ○ oferty-pracy-amk.30: Własna strona kariery: Outside Digital P2
  ↳ ○ oferty-pracy-amk.31: Własna strona kariery: B9 P2
  ↳ ○ oferty-pracy-amk.14: Konektor Pinpoint P2
  ↳ ○ oferty-pracy-amk.11: Konektor Breezy HR P2
  ↳ ○ oferty-pracy-amk.28: Własna strona kariery: Bending Spoons P2
  ↳ ○ oferty-pracy-amk.17: Konektor Zoho Recruit P2
  ↳ ✓ oferty-pracy-amk.26: Ponad 100 źródeł: widok w aplikacji i codzienna synchronizacja P2
  ↳ ○ oferty-pracy-amk.20: Konektor Lucca P2
  ↳ ○ oferty-pracy-amk.23: Źródło remocate P2
  ↳ ○ oferty-pracy-amk.2: Konektor Ashby P2
  ↳ ○ oferty-pracy-amk.38: Własna strona kariery: 37signals P2
  ↳ ○ oferty-pracy-amk.12: Konektor Personio P2
  ↳ ○ oferty-pracy-amk.13: Konektor Comeet P2
  ↳ ○ oferty-pracy-amk.35: Własna strona kariery: Framer P2
  ↳ ○ oferty-pracy-amk.3: Konektor Greenhouse P2
  ↳ ○ oferty-pracy-amk.7: Konektor Recruitee P2
  ↳ ○ oferty-pracy-amk.6: Konektor Workable P2
  ↳ ○ oferty-pracy-amk.29: Własna strona kariery: JET BI P2
  ↳ ○ oferty-pracy-amk.36: Własna strona kariery: Better Stack P2
  ↳ ○ oferty-pracy-amk.8: Konektor Workday P2
  ↳ ✓ oferty-pracy-amk.25: Źródła: własne strony kariery firm P2
  ↳ ○ oferty-pracy-amk.4: Konektor BambooHR P2
  ↳ ○ oferty-pracy-amk.32: Własna strona kariery: Scalable Solutions P2
  ↳ ○ oferty-pracy-amk.9: Konektor Rippling ATS P2
  ↳ ○ oferty-pracy-amk.18: Konektor Nodi P2
  ↳ ✓ oferty-pracy-amk.24: Źródło Scribble (Consider) P2
  ↳ ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2
  ↳ ○ oferty-pracy-amk.33: Własna strona kariery: Onde P2
  ↳ ○ oferty-pracy-amk.5: Konektor Teamtailor P2
  ◐ 3/35 complete (8%)


---

○ oferty-pracy-amk.38 · Własna strona kariery: 37signals   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy 37signals 
  jako osobne źródło („37signals · strona kariery”), codziennie z             
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie     
  zaczyna od sprawdzenia regulaminu strony; jeśli zabrania automatycznego     
  pobierania, zadanie przechodzi do epiku oferty-pracy-pob.                   
                                                                              
  Dokumenty: PRD, wymagania (sekcja C3) i projekt rozwiązania (sekcja C3) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  C3-AC01: The source catalogue contains "37signals · strona kariery" with the
  identifier careers-37signals, enabled.                                      
  C3-AC02: Each field of an ad stored from a feed entry written by hand to the
  Atom feed standard, read through the application's read of current ads, has 
  the value C3-R03 names: title, link, description, publication date, company 
  37signals, and every other field unknown.                                   
  C3-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  C3-AC04: The recorded empty feed gives a complete sync with no ads; an      
  answer that is not a feed gives a failed sync whose message says the page   
  layout changed, and the stored ads stay available.                          
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#c3
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#c3

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.37 · Własna strona kariery: Automattic   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Automattic
  jako osobne źródło („Automattic · strona kariery”), codziennie z            
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie     
  zaczyna od sprawdzenia regulaminu strony; jeśli zabrania automatycznego     
  pobierania, zadanie przechodzi do epiku oferty-pracy-pob.                   
                                                                              
  Dokumenty: PRD, wymagania (sekcja CA) i projekt rozwiązania (sekcja CA) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CA-AC01: The source catalogue contains "Automattic · strona kariery" with   
  the identifier careers-automattic, enabled.                                 
  CA-AC02: Each field of an ad stored from the recorded careers page, read    
  through the application's read of current ads, has the value CA-R03 names:  
  title, link, description as readable text, company Automattic, and every    
  other field unknown.                                                        
  CA-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CA-AC04: A recorded page without the list gives a failed sync whose message 
  says the page layout changed, and the stored ads stay available.            
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#ca
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#ca

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.36 · Własna strona kariery: Better Stack   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Better    
  Stack jako osobne źródło („Better Stack · strona kariery”), codziennie z    
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie     
  zaczyna od sprawdzenia regulaminu strony; jeśli zabrania automatycznego     
  pobierania, zadanie przechodzi do epiku oferty-pracy-pob.                   
                                                                              
  Dokumenty: PRD, wymagania (sekcja CT) i projekt rozwiązania (sekcja CT) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CT-AC01: The source catalogue contains "Better Stack · strona kariery" with 
  the identifier careers-better-stack, enabled.                               
  CT-AC02: Each field of an ad stored from the recorded careers page, read    
  through the application's read of current ads, has the value CT-R03 names:  
  the visible title where the hidden copy differs, link to the careers page,  
  description, locations, work mode for a role with only a remote location,   
  one with both a remote and an office location (remote), one with only an    
  office location and one with neither, company Better Stack, and unknown     
  working time, experience level, publication and expiry dates and salary.    
  CT-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CT-AC04: Given stored available ads, a recorded page with no role gives a   
  failed sync whose message says the list was not found, and each of those ads
  stays available.                                                            
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#ct
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#ct

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.34 · Własna strona kariery: Immigram   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Immigram  
  jako osobne źródło („Immigram · strona kariery”), codziennie z harmonogramu,
  z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od        
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja CI) i projekt rozwiązania (sekcja CI) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CI-AC01: The source catalogue contains "Immigram · strona kariery" with the 
  identifier careers-immigram, enabled.                                       
  CI-AC02: Each field of an ad stored from the recorded list and ad page, read
  through the application's read of current ads, has the value CI-R03 names:  
  title, link, description, work mode for each mode word seen and for none,   
  working time, experience level, company Immigram, and unknown locations,    
  salary, publication and expiry dates.                                       
  CI-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CI-AC04: A recorded page with one ad in both the promoted and the regular   
  list stores it once and gives a complete sync; a page without the open-     
  positions block gives a failed sync whose message says the page layout      
  changed, and the stored ads stay available.                                 
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#ci
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#ci

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.35 · Własna strona kariery: Framer   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Framer    
  jako osobne źródło („Framer · strona kariery”), codziennie z harmonogramu, z
  oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od          
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja CF) i projekt rozwiązania (sekcja CF) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CF-AC01: The source catalogue contains "Framer · strona kariery" with the   
  identifier careers-framer, enabled.                                         
  CF-AC02: Each field of an ad stored from the recorded list and ad page, read
  through the application's read of current ads, has the value CF-R03 names:  
  title, link, description, location, company Framer, every other field       
  unknown, and the team in the source record.                                 
  CF-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CF-AC04: Given stored available ads, a recorded page from which every role  
  entry was removed gives a failed sync whose message says the list was not   
  found, and each of those ads stays available.                               
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cf
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cf

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.33 · Własna strona kariery: Onde   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Onde jako 
  osobne źródło („Onde · strona kariery”), codziennie z harmonogramu, z       
  oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od          
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja CN) i projekt rozwiązania (sekcja CN) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CN-AC01: The source catalogue contains "Onde · strona kariery" with the     
  identifier careers-onde, enabled.                                           
  CN-AC02: Each field of an ad stored from the recorded list and ad page, read
  through the application's read of current ads, has the value CN-R03 names:  
  title, link, description, company Onde, every other field unknown, and the  
  tags in the source record.                                                  
  CN-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CN-AC04: A recorded page without the list of vacancies gives a failed sync  
  whose message says the page layout changed, and the stored ads stay         
  available; a recorded page with an empty list gives a complete sync with no 
  ads.                                                                        
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cn
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cn

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.32 · Własna strona kariery: Scalable Solutions   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Scalable  
  Solutions jako osobne źródło („Scalable Solutions · strona kariery”),       
  codziennie z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony.
  Zadanie zaczyna od sprawdzenia regulaminu strony; jeśli zabrania            
  automatycznego pobierania, zadanie przechodzi do epiku oferty-pracy-pob.    
                                                                              
  Dokumenty: PRD, wymagania (sekcja CC) i projekt rozwiązania (sekcja CC) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CC-AC01: The source catalogue contains "Scalable Solutions · strona kariery"
  with the identifier careers-scalable-solutions, enabled.                    
  CC-AC02: Each field of an ad stored from the recorded careers page, read    
  through the application's read of current ads, has the value CC-R03 names:  
  title, link, description, location, working time, experience level,         
  publication date, company Scalable Solutions, and unknown work mode, salary 
  and expiry date.                                                            
  CC-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CC-AC04: A recorded page without the list gives a failed sync whose message 
  says the page layout changed, and the stored ads stay available.            
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cc
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cc

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.31 · Własna strona kariery: B9   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy B9 jako   
  osobne źródło („B9 · strona kariery”), codziennie z harmonogramu, z         
  oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od          
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja C9) i projekt rozwiązania (sekcja C9) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  C9-AC01: The source catalogue contains "B9 · strona kariery" with the       
  identifier careers-b9, enabled.                                             
  C9-AC02: Each field of an ad stored from the recorded list and ad page, read
  through the application's read of current ads, has the value C9-R03 names:  
  title, link, description with the page's sections, company B9, and every    
  other field unknown.                                                        
  C9-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  C9-AC04: A recorded page without the section "Open positions" gives a failed
  sync whose message says the page layout changed, and the stored ads stay    
  available; an ad page answered by a redirect to the list skips that ad and  
  the sync is incomplete.                                                     
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#c9
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#c9

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.30 · Własna strona kariery: Outside Digital   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Outside   
  Digital jako osobne źródło („Outside Digital · strona kariery”), codziennie 
  z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie   
  zaczyna od sprawdzenia regulaminu strony; jeśli zabrania automatycznego     
  pobierania, zadanie przechodzi do epiku oferty-pracy-pob.                   
                                                                              
  Dokumenty: PRD, wymagania (sekcja CO) i projekt rozwiązania (sekcja CO) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CO-AC01: The source catalogue contains "Outside Digital · strona kariery"   
  with the identifier careers-outside-digital, enabled.                       
  CO-AC02: Each field of an ad stored from the recorded list and ad content,  
  read through the application's read of current ads, has the value CO-R03    
  names: title, link, description, location, experience level, publication    
  date, company Outside Digital, and unknown work mode, working time, salary  
  and expiry date.                                                            
  CO-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CO-AC04: A recorded page without the list gives a failed sync whose message 
  says the page layout changed, and the stored ads stay available.            
  CO-AC05: When an ad's read answers "not found" and a fresh read of the      
  careers page gives a new address under which the read succeeds, the ad is   
  stored and the sync is complete; when the second read also fails, the ad is 
  skipped and the sync is incomplete.                                         
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#co
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#co

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.29 · Własna strona kariery: JET BI   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy JET BI    
  jako osobne źródło („JET BI · strona kariery”), codziennie z harmonogramu, z
  oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od          
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja CJ) i projekt rozwiązania (sekcja CJ) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CJ-AC01: The source catalogue contains "JET BI · strona kariery" with the   
  identifier careers-jet-bi, enabled.                                         
  CJ-AC02: Each field of an ad stored from the recorded list and ad page, read
  through the application's read of current ads, has the value CJ-R03 names:  
  title, link, description with its three parts, work mode for remote and for 
  a list entry without a mode, working time, company JET BI, and unknown      
  locations, salary, experience level, publication and expiry dates.          
  CJ-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CJ-AC04: A recorded page without the list gives a failed sync whose message 
  says the page layout changed, and the stored ads stay available; a recorded 
  list with a link to a next page gives an incomplete sync.                   
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cj
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cj

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.27 · Własna strona kariery: Skyro   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Skyro jako
  osobne źródło („Skyro · strona kariery”), codziennie z harmonogramu, z      
  oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie zaczyna od          
  sprawdzenia regulaminu strony; jeśli zabrania automatycznego pobierania,    
  zadanie przechodzi do epiku oferty-pracy-pob.                               
                                                                              
  Dokumenty: PRD, wymagania (sekcja CS) i projekt rozwiązania (sekcja CS) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CS-AC01: The source catalogue contains "Skyro · strona kariery" with the    
  identifier careers-skyro, enabled.                                          
  CS-AC02: Each field of an ad stored from the recorded careers page, read    
  through the application's read of current ads, has the value CS-R03 names:  
  title, link, plain-text description, locations, work mode for each of       
  remote, office and neither, company Skyro, and unknown working time, salary,
  experience level, publication and expiry dates.                             
  CS-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CS-AC04: A recorded page without the list of open roles gives a failed sync 
  whose message says the page layout changed, and the stored ads stay         
  available; a recorded page in which one ad's description is missing gives an
  incomplete sync without that ad.                                            
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cs
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cs

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.28 · Własna strona kariery: Bending Spoons   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia z własnej strony kariery firmy Bending   
  Spoons jako osobne źródło („Bending Spoons · strona kariery”), codziennie z 
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły ze strony. Zadanie     
  zaczyna od sprawdzenia regulaminu strony; jeśli zabrania automatycznego     
  pobierania, zadanie przechodzi do epiku oferty-pracy-pob.                   
                                                                              
  Dokumenty: PRD, wymagania (sekcja CB) i projekt rozwiązania (sekcja CB) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CB-AC01: The source catalogue contains "Bending Spoons · strona kariery"    
  with the identifier careers-bending-spoons, enabled.                        
  CB-AC02: Each field of an ad stored from the recorded careers page, read    
  through the application's read of current ads, has the value CB-R03 names:  
  title, link, description with its four parts, locations, work mode for an ad
  allowing remote work, one with offices only and one with neither, working   
  time, company Bending Spoons, and unknown salary, experience level,         
  publication and expiry dates.                                               
  CB-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CB-AC04: A recorded page without the list gives a failed sync whose message 
  says the page layout changed, and the stored ads stay available.            
  CB-AC05: Given stored available ads A and B, a recorded page holding A with 
  the status "active", B with another status and a new ad C with another      
  status stores no content for B or C, keeps A available, marks B unavailable 
  at the source, and the sync is complete.                                    
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cb
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cb

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

✓ oferty-pracy-amk.26 · Ponad 100 źródeł: widok w aplikacji i codzienna synchronizacja   [P2 · CLOSED]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-27 · Updated: 2026-11-27

CLOSE REASON

  Przeniesione do osobnego epiku oferty-pracy-7un (tylko codzienna            
  synchronizacja; widok w aplikacji zostaje bez zmian - decyzja właściciela z 
  2026-11-27)                                                                 

DESCRIPTION

  Po decyzji, że źródłem jest lista ogłoszeń jednej firmy w zewnętrznym       
  serwisie (docs/adr/0003-zrodlo-to-strona-z-ogloszeniami.md), liczba źródeł  
  rośnie z ok. 25 do ponad 100. ADR zostawia otwarte dwie sprawy, które to    
  zadanie ma rozstrzygnąć:                                                    
                                                                              
  1. Jak właściciel widzi tyle źródeł w aplikacji: lista źródeł, historia     
  synchronizacji (dziś wiersz na synchronizację źródła) i pochodzenie         
  ogłoszenia - czy i jak grupować źródła obsługiwane przez ten sam konektor,  
  jak pokazać źródło puste (np. Remote.com w Greenhouse) i takie, które       
  przestało istnieć (np. Fortris w BambooHR).                                 
  2. Jak wszystkie źródła są synchronizowane codziennie: harmonogram,         
  kolejność i rozłożenie w czasie, żeby nie przeciążyć jednego serwisu wieloma
  listami naraz, oraz co się dzieje, gdy jedna lista zawiedzie (pozostałe     
  listy tego samego serwisu mają się zsynchronizować normalnie).              
                                                                              
  Zależność: wspólna lista źródeł firmowych powstaje w oferty-pracy-amk.1; to 
  zadanie korzysta z niej, a pozostałe konektory mogą powstawać równolegle.   
                                                                              
  Przed realizacją: przygotować PRD, wymagania i projekt rozwiązania (task-   
  prep); decyzje produktowe należą do właściciela.                            



LABELS: needs-info

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

EXTENDED DETAILS
  Closed at: 2026-11-27 11:51


---

✓ oferty-pracy-amk.25 · Źródła: własne strony kariery firm   [P2 · CLOSED]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-11-27

CLOSE REASON

  Podzielone na osobne zadania, jedno na każdą czytelną własną stronę kariery 
  (decyzja właściciela E1 i W1, 2026-11-27); strony nieczytelne przeniesione  
  do epiku oferty-pracy-pob (W2).                                             

DESCRIPTION

  Strony kariery firm, na których są ogłoszenia nieobecne w żadnym zewnętrznym
  serwisie (w HTML strony): Skyro, Onde, B9 (bnine.com), Immigram, Scalable   
  Solutions, JET BI, Outside Digital, Bending Spoons, Doumo (ogłoszenia jako  
  strony Notion), Tangem (careers.tangem.com: dwa ogłoszenia, których nie ma  
  na liście Tangem w HiBob; ta lista należy do oferty-pracy-amk.19). Źródłem  
  jest strona tylko dla ogłoszeń trzymanych na niej samej (docs/adr/0003-     
  zrodlo-to-strona-z-ogloszeniami.md). Z katalogu Async Jobs firmy, za których
  stroną kariery badanie nie znalazło zewnętrznego serwisu: Automattic,       
  37signals, Better Stack, Doist, Remote.com (jej lista w Greenhouse jest     
  pusta), Shopify, Postman, Raycast, Framer, dbt Labs, Deel, Builder.io. Dla  
  nich najpierw sprawdzić, czy strona trzyma ogłoszenia u siebie, czy tylko   
  wyświetla je z serwisu, którego badanie nie rozpoznało. Gumroad nie ma już  
  strony kariery; Toptal i Coinbase mają listy w Lever i Greenhouse. Do       
  decyzji: osobny czytnik na firmę czy jeden ogólny (np. z pomocą AI).        
                                                                              
  Zadanie z eksploracji linków właściciela; szczegóły, liczby ogłoszeń z dnia 
  sprawdzenia i metoda: docs/research/zrodla-firmowe-ats-2026-11-22.md. Przed 
  realizacją: przygotować wymagania i projekt rozwiązania (task-prep),        
  potwierdzić kształt odpowiedzi i to, czego źródło nie podaje (np. daty      
  ważności, wynagrodzenia).                                                   



LABELS: needs-info

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

EXTENDED DETAILS
  Closed at: 2026-11-27 13:54


---

✓ oferty-pracy-amk.24 · Źródło Scribble (Consider)   [P2 · CLOSED]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-11-27

CLOSE REASON

  Scribble nie trzyma ogłoszeń (tylko linkuje do list spółek), więc według ADR
  0003 nie jest źródłem. Spółki na serwisach epiku trafiają do zadań ich      
  konektorów; pozostałe do zadania w epiku oferty-pracy-pob (decyzje          
  właściciela F i S7, 2026-11-27).                                            

DESCRIPTION

  Strona z ogłoszeniami spółek z portfela funduszu Scribble                   
  (jobs.scribble.vc), zbudowana na serwisie Consider; strona czyta /api-      
  boards/search-jobs. Link właściciela: praca zdalna, rola QA Engineer.       
  Badanie widziało ogłoszenia linkujące do list spółek w zewnętrznych         
  serwisach (np. Ashby). Według docs/adr/0003-zrodlo-to-strona-z-             
  ogloszeniami.md strona jest źródłem tylko ogłoszeń trzymanych u siebie, a   
  nie tych, do których linkuje. Najpierw sprawdzić, czy Scribble trzyma       
  jakiekolwiek ogłoszenia u siebie. Jeśli nie: Scribble nie jest źródłem,     
  tylko sposobem znajdowania źródeł (jak katalog Async Jobs) - spółki, do     
  których linkuje, dopisać do zadań ich konektorów, a to zadanie zamknąć.     
  Jeśli tak: źródłem są tylko te ogłoszenia.                                  
                                                                              
  Zadanie z eksploracji linków właściciela; szczegóły, liczby ogłoszeń z dnia 
  sprawdzenia i metoda: docs/research/zrodla-firmowe-ats-2026-11-22.md. Przed 
  realizacją: przygotować wymagania i projekt rozwiązania (task-prep),        
  potwierdzić kształt odpowiedzi i to, czego źródło nie podaje (np. daty      
  ważności, wynagrodzenia).                                                   



LABELS: needs-info

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

EXTENDED DETAILS
  Closed at: 2026-11-27 13:53


---

○ oferty-pracy-amk.23 · Źródło remocate   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje ogłoszenia portalu remocate jako jedno źródło       
  „remocate”, codziennie z harmonogramu, tylko z kategorii programowanie,     
  testy i zarządzanie. Firma każdego ogłoszenia pochodzi z samego ogłoszenia; 
  ogłoszenia, które zniknęły z portalu, stają się niedostępne.                
                                                                              
  Dokumenty: PRD, wymagania (sekcja RM) i projekt rozwiązania (sekcja RM) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  RM-AC01: The source catalogue contains the source remocate with the display 
  name "remocate", enabled, requested by the daily schedule and marking       
  unavailable ads.                                                            
  RM-AC02: Each field of an ad stored from a recorded remocate ad page, read  
  through the application's read of current ads, has the value RM-R02 names:  
  title, link to the remocate page, the employer named by the ad as company   
  (and unknown when none is named), description, locations, remote work for an
  ad marked remote and unknown work mode otherwise, working time, publication 
  date, expiry date, and unknown salary and experience level; the original    
  ad's link is in the source record.                                          
  RM-AC03: With recorded responses in which development spans two pages, QA   
  and manager one page each, and one ad appears in both development and       
  manager, a sync sends one request per page of each category, each naming one
  category, stores the shared ad once and ends complete.                      
  RM-AC04: Given stored ads A, B and D, where the list of all ad pages gives A
  its earlier modification date and B a later one, and the categories list A, 
  B and a new ad C: a sync reads the pages of B and C only, keeps A's content 
  with no new version, stores a new version of B and the new ad C, keeps A    
  available, marks D unavailable at the source and ends complete.             
  RM-AC05: Each of these ends the sync incomplete, stores the other ads and   
  marks no ad unavailable: a failed read of a new ad's page (the ad is not    
  stored); an empty QA category; one ad repeated on two pages of development. 
  A failed read of the list of all ad pages fails the sync and the stored ads 
  stay available.                                                             
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#rm
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#rm

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.20 · Konektor Lucca   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Lucca,    
  każdą jako osobne źródło (np. „Tremau · Lucca”), codziennie z harmonogramu, 
  z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w tym serwisie to
  jeden nowy wpis na liście źródeł firmowych.                                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja LC) i projekt rozwiązania (sekcja LC) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  LC-AC01: The source catalogue contains the company list of LC-R01 as "Tremau
  · Lucca", enabled and without a filter.                                     
  LC-AC02: Each field of an ad stored from a recorded Lucca list page and ad  
  pages, read through the application's read of current ads, has the value LC-
  R02 names: title, link, description with its three parts, location, work    
  mode remote for an ad saying remote working and unknown otherwise, working  
  time, publication date read as month/day/year, and unknown salary,          
  experience level and expiry date; the spontaneous application entry is      
  neither read nor stored.                                                    
  LC-AC03: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#lc
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#lc

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.19 · Konektor HiBob   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie HiBob,    
  każdą jako osobne źródło (np. „Tangem · HiBob”), codziennie z harmonogramu, 
  z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w tym serwisie to
  jeden nowy wpis na liście źródeł firmowych.                                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja HB) i projekt rozwiązania (sekcja HB) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  HB-AC01: The source catalogue contains the company list of HB-R01 as "Tangem
  · HiBob", enabled and without a filter.                                     
  HB-AC02: Each field of an ad stored from a recorded HiBob response, read    
  through the application's read of current ads, has the value HB-R02 names:  
  title, link, description with its sections, locations, work mode for each of
  remote, on-site and none given, working time, publication date, and unknown 
  experience level, expiry date and salary.                                   
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#hb
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#hb

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.18 · Konektor Nodi   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Nodi,     
  każdą jako osobne źródło (np. „dLocal · Nodi”), codziennie z harmonogramu, z
  oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w tym serwisie to  
  jeden nowy wpis na liście źródeł firmowych.                                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja ND) i projekt rozwiązania (sekcja ND) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  ND-AC01: The source catalogue contains the company list of ND-R01 as "dLocal
  · Nodi", enabled and without a filter.                                      
  ND-AC02: Each field of an ad stored from a recorded Nodi response, read     
  through the application's read of current ads, has the value ND-R02 names:  
  title, link, description, location, work mode for each of remote, hybrid and
  none given, working time, experience level, salary with currency and yearly 
  or monthly period when given and none otherwise, publication date, and      
  unknown expiry date.                                                        
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#nd
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#nd

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.17 · Konektor Zoho Recruit   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Zoho      
  Recruit, każdą jako osobne źródło (np. „Effvision · Zoho Recruit”),         
  codziennie z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy.  
  Nowa firma w tym serwisie to jeden nowy wpis na liście źródeł firmowych.    
                                                                              
  Dokumenty: PRD, wymagania (sekcja ZH) i projekt rozwiązania (sekcja ZH) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  ZH-AC01: The source catalogue contains the company list of ZH-R01 as        
  "Effvision · Zoho Recruit", enabled, without a filter and read from its     
  careers host.                                                               
  ZH-AC02: Each field of an ad stored from a recorded list page and ad page,  
  read through the application's read of current ads, has the value ZH-R02    
  names: title, link, description, location, work mode remote for a remote job
  and unknown otherwise, working time, experience level, publication date, and
  unknown expiry date and salary.                                             
  ZH-AC03: A recorded "page does not exist" answer to the list read gives a   
  failed sync whose message says the list was not found and the list's stored 
  available ads stay available; a recorded "no longer available" answer to one
  ad read skips that ad, stores the others, and the sync is incomplete.       
  ZH-AC04: The task's record holds, before the reader is built, the terms     
  read, the date and what they say about automated access.                    
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#zh
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#zh

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.14 · Konektor Pinpoint   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Pinpoint, 
  każdą jako osobne źródło (np. „Tabby · Pinpoint”), codziennie z             
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja PP) i projekt rozwiązania (sekcja PP) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  PP-AC01: The source catalogue contains the company list of PP-R01 as "Tabby 
  · Pinpoint", enabled and without a filter.                                  
  PP-AC02: Each field of an ad stored from a recorded Pinpoint response, read 
  through the application's read of current ads, has the value PP-R02 names:  
  title, link, description with its sections, location, work mode for each of 
  remote, hybrid, on-site and none given, working time, salary when shown and 
  none when hidden or absent, expiry date when given and unknown otherwise,   
  and unknown publication date and experience level.                          
  PP-AC03: A recorded response with two postings of one job for two locations 
  stores two ads, each with its own link and location, and the sync is        
  complete.                                                                   
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#pp
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#pp

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.15 · Konektor Gem   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Gem, każdą
  jako osobne źródło (np. „Rootly · Gem”), codziennie z harmonogramu, z       
  oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w tym serwisie to  
  jeden nowy wpis na liście źródeł firmowych.                                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja GM) i projekt rozwiązania (sekcja GM) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  GM-AC01: The source catalogue contains the two company lists of GM-R01 as   
  "Rootly · Gem" and "Burnt · Gem", each enabled and without a filter.        
  GM-AC02: Each field of an ad stored from a recorded Gem response, read      
  through the application's read of current ads, has the value GM-R02 names:  
  title, link, description, locations, work mode for each of remote, hybrid   
  and none given, working time, publication date, and unknown salary,         
  experience level and expiry date.                                           
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#gm
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#gm

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.13 · Konektor Comeet   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Comeet,   
  każdą jako osobne źródło (np. „Muse Group · Comeet”), codziennie z          
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja CM) i projekt rozwiązania (sekcja CM) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  CM-AC01: The source catalogue contains the three company lists of CM-R01 as 
  "Muse Group · Comeet", "SuperPlay · Comeet" and "Chaos Labs · Comeet", each 
  enabled and without a filter, and no Comeet list for any other company.     
  CM-AC02: Each field of an ad stored from a recorded Comeet response, read   
  through the application's read of current ads, has the value CM-R02 names:  
  title, link (the company's page, and Comeet's page when the company's is    
  missing), description with its sections in order, location, work mode for   
  each of remote, hybrid, on-site and none given, working time, experience    
  level, and unknown salary, publication date and expiry date.                
  CM-AC03: No entry of the list of company sources holds a key; each sync     
  reads the company's recorded careers page first, and each of its requests to
  Comeet carries the company's identifier and the key read from that page in  
  the same sync; a sync that fails stores a message that does not contain the 
  key.                                                                        
  CM-AC04: Given a Comeet list with stored available ads, a recorded careers  
  page from which the key cannot be read gives a failed sync whose message    
  says the key could not be read, no request reaches Comeet, and each of those
  ads stays available.                                                        
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#cm
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#cm

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.12 · Konektor Personio   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Personio, 
  każdą jako osobne źródło (np. „Vivid Money · Personio”), codziennie z       
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja PS) i projekt rozwiązania (sekcja PS) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  PS-AC01: The source catalogue contains the company list of PS-R01, enabled  
  and read on its company's address, as "Vivid Money · Personio".             
  PS-AC02: Each field of an ad stored from a recorded Personio response, read 
  through the application's read of current ads, has the value PS-R02 names:  
  title, link made from the company identifier and the ad's number,           
  description containing every section with its heading, locations with the   
  additional offices, working time, experience level, salary with currency,   
  period and employer origin when given (also one with a minimum only) and    
  none otherwise, publication date, and unknown work mode and expiry date.    
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#ps
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#ps

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.11 · Konektor Breezy HR   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Breezy HR,
  każdą jako osobne źródło (np. „Social Discovery Group · Breezy HR”),        
  codziennie z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy.  
  Nowa firma w tym serwisie to jeden nowy wpis na liście źródeł firmowych.    
                                                                              
  Dokumenty: PRD, wymagania (sekcja BZ) i projekt rozwiązania (sekcja BZ) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  BZ-AC01: The source catalogue contains the two company lists of BZ-R01, each
  enabled and read on its company's address, as "Social Discovery Group ·     
  Breezy HR" and "Alliance · Breezy HR".                                      
  BZ-AC02: Each field of an ad stored from a recorded Breezy HR list and the  
  recorded page of that ad, read through the application's read of current    
  ads, has the value BZ-R02 names: title, link, description from the ad's     
  page, locations, work mode for each of remote, hybrid and none marked,      
  working time, publication date, and unknown salary, experience level and    
  expiry date.                                                                
  BZ-AC03: A sync of a recorded list of three ads sends one list request and  
  one page read per ad, and stores the three ads with their descriptions; a   
  page without a description gives an incomplete sync that stores the other   
  two.                                                                        
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#bz
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#bz

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.10 · Konektor JazzHR   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie JazzHR,   
  każdą jako osobne źródło (np. „Digital Alchemy · JazzHR”), codziennie z     
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja JZ) i projekt rozwiązania (sekcja JZ) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  JZ-AC01: The source catalogue contains the two company lists of JZ-R01 as   
  "Digital Alchemy · JazzHR" and "Codekeeper · JazzHR", each enabled and      
  without a filter.                                                           
  JZ-AC02: Each field of an ad stored from a recorded JazzHR list page and ad 
  page, read through the application's read of current ads, has the value JZ- 
  R02 names: title, link, description, location, working time, experience     
  level when given and unknown otherwise, and unknown work mode, salary,      
  publication date and expiry date.                                           
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#jz
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#jz

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.8 · Konektor Workday   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Workday,  
  każdą jako osobne źródło (np. „Zendesk · Workday”), codziennie z            
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja WD) i projekt rozwiązania (sekcja WD) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  WD-AC01: The source catalogue contains the three company lists of WD-R01 as 
  "Zendesk · Workday", "Semrush · Workday" and "Postman · Workday", each      
  enabled and read from the host and site WD-R01 names; Zendesk's list carries
  the filter of WD-R03 and the other two carry none.                          
  WD-AC02: Each field of an ad stored from a recorded Workday response, read  
  through the application's read of current ads, has the value WD-R02 names:  
  title, link, description, main and other locations, work mode for each label
  named in the design (remote work for "Fully Flexible") and for no label,    
  working time, publication date, expiry date when given and unknown          
  otherwise, and unknown salary and experience level.                         
  WD-AC03: Every list request of a Zendesk sync carries the two job family    
  groups of WD-R03, whatever scope the sync was requested with; no request of 
  a Semrush or Postman sync carries a filter.                                 
  WD-AC04: A recorded list whose first page gives a total of 45 and whose     
  fourth page repeats the first stores 45 ads once, reads three pages and the 
  sync is complete; when a later page repeats an ad of an earlier one, every  
  other ad is stored once and the sync is incomplete.                         
  WD-AC05: An unknown careers site and an unknown company, each in the form   
  Workday answers it, give a failed sync whose message says the list was not  
  found, and the list's stored available ads stay available.                  
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#wd
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#wd

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.9 · Konektor Rippling ATS   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Rippling  
  ATS, każdą jako osobne źródło (np. „Prisma · Rippling”), codziennie z       
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja RP) i projekt rozwiązania (sekcja RP) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  RP-AC01: The source catalogue contains the four company lists of RP-R01 as  
  "Prisma · Rippling", "Chess.com · Rippling", "Dub · Rippling" and "Highlight
  · Rippling", each enabled and without a filter.                             
  RP-AC02: Each field of an ad stored from a recorded Rippling response, read 
  through the application's read of current ads, has the value RP-R02 names:  
  trimmed title, link, description with its company and role parts, locations,
  work mode for all-remote, hybrid, all-office and mixed locations, working   
  time, salary with currency, period and employer origin when given and none  
  otherwise, publication date, and unknown experience level and expiry date.  
  RP-AC03: A recorded list holding one job twice, in two locations, stores one
  ad with both locations, reads that ad once, and the sync is complete.       
  RP-AC04: A recorded list of two pages stores the ads of both pages and the  
  sync is complete; when its second page fails, the ads of the first page are 
  stored and the sync is incomplete.                                          
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#rp
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#rp

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.7 · Konektor Recruitee   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Recruitee,
  każdą jako osobne źródło (np. „Hostaway · Recruitee”), codziennie z         
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja RC) i projekt rozwiązania (sekcja RC) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  RC-AC01: The source catalogue contains the four company lists of RC-R01,    
  each enabled and read on the host RC-R01 names, as "Hostaway · Recruitee",  
  "Novakid · Recruitee", "Red Sky · Recruitee" and "Wallarm · Recruitee".     
  RC-AC02: Each field of an ad stored from a recorded Recruitee response, read
  through the application's read of current ads, has the value RC-R02 names:  
  title, link, description containing the main text and the requirements,     
  locations, work mode for each of remote, hybrid, office and none marked,    
  working time, salary with currency, period and employer origin when given   
  and none otherwise, experience level, publication date, expiry date when a  
  closing date is given and unknown otherwise, and the entry's company name.  
  RC-AC03: A recorded response holding a real ad and two offers with job-like 
  titles tagged "talentpool" and "Talent-Pool" stores only the real ad, and   
  the sync is complete.                                                       
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#rc
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#rc

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.6 · Konektor Workable   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Workable, 
  każdą jako osobne źródło (np. „BrandBastion · Workable”), codziennie z      
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja WK) i projekt rozwiązania (sekcja WK) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  WK-AC01: The source catalogue contains the seven company lists of WK-R01,   
  each enabled, as "BrandBastion · Workable", "Feeld · Workable", "TheSoul    
  Publishing · Workable", "Infiterra · Workable", "Hugging Face · Workable",  
  "Doist · Workable" and "Checkmate · Workable".                              
  WK-AC02: Each field of an ad stored from a recorded Workable response, read 
  through the application's read of current ads, has the value WK-R02 names:  
  title, link, description containing the requirements, locations, work mode  
  remote for a remote job and unknown for any other, working time when given  
  and unknown when empty, experience level, publication date, and unknown     
  salary and expiry date.                                                     
  WK-AC03: A recorded response in which one job appears in three entries for  
  three locations stores one ad with the three locations, and the sync is     
  complete.                                                                   
  WK-AC04: Two Workable syncs carried out at the same time send their requests
  at least 4 seconds apart.                                                   
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#wk
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#wk

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.4 · Konektor BambooHR   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie BambooHR, 
  każdą jako osobne źródło (np. „Chainstack · BambooHR”), codziennie z        
  harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w  
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja BH) i projekt rozwiązania (sekcja BH) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  BH-AC01: The source catalogue contains the seven company lists of BH-R01,   
  each enabled and read on its company's address, as "Chainstack · BambooHR", 
  "Mercuryo · BambooHR", "ToYou · BambooHR", "Prezi · BambooHR", "Wildix ·    
  BambooHR", "Appewa · BambooHR" and "Verto · BambooHR".                      
  BH-AC02: Each field of an ad stored from a recorded BambooHR list and the   
  recorded read of that ad, read through the application's read of current    
  ads, has the value BH-R02 names: title, link, description from the ad's     
  read, location, work mode for each of remote, office and none given, working
  time, experience level when given and unknown otherwise, publication date,  
  and unknown salary and expiry date.                                         
  BH-AC03: A sync of a recorded list of three ads sends one list request and  
  one read per ad, and stores the three ads with their descriptions.          
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#bh
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#bh

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.5 · Konektor Teamtailor   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie           
  Teamtailor, każdą jako osobne źródło (np. „Sweatcoin · Teamtailor”),        
  codziennie z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy.  
  Nowa firma w tym serwisie to jeden nowy wpis na liście źródeł firmowych.    
                                                                              
  Dokumenty: PRD, wymagania (sekcja TT) i projekt rozwiązania (sekcja TT) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  TT-AC01: The source catalogue contains the nine company lists of TT-R01 as  
  "Sweatcoin · Teamtailor", "Àlber Blanc · Teamtailor", "Noda · Teamtailor",  
  "Playnetic · Teamtailor", "Replika · Teamtailor", "TecAlliance ·            
  Teamtailor", "FXC Intelligence · Teamtailor", "Utorg · Teamtailor" and      
  "Korial · Teamtailor", each enabled, without a filter and read from the host
  TT-R01 names.                                                               
  TT-AC02: Each field of an ad stored from a recorded Teamtailor response,    
  read through the application's read of current ads, has the value TT-R02    
  names: title, link, description, locations, work mode for each of fully     
  remote, hybrid, on-site and none, publication date, and unknown working     
  time, salary, experience level and expiry date.                             
  TT-AC03: A recorded list answered in two pages, the first holding 1000 ads  
  and the second fewer, stores the ads of both pages and the sync is complete;
  when the second page repeats an ad of the first, every other ad is stored   
  once and the sync is incomplete.                                            
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#tt
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#tt

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.3 · Konektor Greenhouse   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie           
  Greenhouse, każdą jako osobne źródło (np. „Stripe · Greenhouse”), codziennie
  z harmonogramu, z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w
  tym serwisie to jeden nowy wpis na liście źródeł firmowych.                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja GH) i projekt rozwiązania (sekcja GH) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  GH-AC01: The source catalogue contains the 42 company lists of GH-R01, each 
  enabled, as <company name> · Greenhouse with the company name GH-R01 gives, 
  e.g. "Stripe · Greenhouse", "Fivetran · Greenhouse" (greenhouse-fivetran)   
  and "BVNK · Greenhouse".                                                    
  GH-AC02: Each field of an ad stored from a recorded Greenhouse response,    
  read through the application's read of current ads, has the value GH-R02    
  names: title, link (also one leading to the company's own page), description
  as readable text, location, one salary per pay range with currency, employer
  origin and unknown period and none when no range is given, publication date,
  the company name of the entry when the post names the company differently   
  (e.g. with the suffix "- USA"), and unknown work mode, working time,        
  experience level and expiry date.                                           
  GH-AC03: A recorded response with two posts of one job for two countries    
  stores two ads, each with its own link and location, and the sync is        
  complete.                                                                   
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#gh
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#gh

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.2 · Konektor Ashby   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń firm prowadzone w serwisie Ashby,    
  każdą jako osobne źródło (np. „Zapier · Ashby”), codziennie z harmonogramu, 
  z oznaczaniem ogłoszeń, które zniknęły z listy. Nowa firma w tym serwisie to
  jeden nowy wpis na liście źródeł firmowych.                                 
                                                                              
  Dokumenty: PRD, wymagania (sekcja AS) i projekt rozwiązania (sekcja AS) w   
  docs/specs/amk-zrodla-firmowe/. Zależy od oferty-pracy-amk.1.               



ACCEPTANCE CRITERIA

  AS-AC01: The source catalogue contains the 87 company lists of AS-R01, each 
  enabled, with the identifier of AS-R03 and the display name <company name> ·
  Ashby using the company name AS-R01 gives, e.g. "Zapier · Ashby", "Mistral  
  AI · Ashby", "Applied Compute · Ashby" (ashby-applied-compute) and "Raycast 
  · Ashby".                                                                   
  AS-AC02: Each field of an ad stored from a recorded Ashby response, read    
  through the application's read of current ads, has the value AS-R02 names:  
  title, link, description, main and other locations, work mode for each of   
  remote, hybrid, office and none given (including a hybrid ad that Ashby also
  flags as remote, which is hybrid), working time, one salary per salary range
  with currency and period, no salary from an equity-only or bonus-only       
  compensation, publication date, and unknown experience level and expiry     
  date.                                                                       
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#as
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#as

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

DEPENDS ON
  → ○ oferty-pracy-amk.1: Konektor Lever i lista źródeł firmowych P2


---

○ oferty-pracy-amk.1 · Konektor Lever i lista źródeł firmowych   [P2 · OPEN]
Created by: Piotr Ziółkowski · Type: task
Created: 2026-11-22 · Updated: 2026-12-03
Spec: docs/specs/amk-zrodla-firmowe/requirements.md

DESCRIPTION

  Aplikacja synchronizuje listy ogłoszeń dziewięciu firm na Lever, każdą jako 
  osobne źródło (np. "1inch · Lever"), codziennie z harmonogramu, z           
  oznaczaniem ogłoszeń, które zniknęły z listy. Zadanie wprowadza też wspólną 
  listę źródeł firmowych, którą rozszerzają kolejne konektory epiku.          
                                                                              
  Dokumenty: PRD, wymagania (sekcja L1) i projekt rozwiązania (sekcja L1) w   
  docs/specs/amk-zrodla-firmowe/.                                             



ACCEPTANCE CRITERIA

  L1-AC01: The source catalogue contains the nine company lists of L1-R01 as  
  "1inch · Lever", "Contentsquare · Lever", "Truv · Lever", "Metabase ·       
  Lever", "Superside · Lever", "Toptal · Lever", "Fly.io · Lever", "Coinspaid 
  · Lever" and "Finom · Lever", each enabled and each read in the region L1-  
  R01 names.                                                                  
  L1-AC02: Each field of an ad stored from a recorded Lever response, read    
  through the application's read of current ads, has the value L1-R02 names:  
  title, link, description containing the main text, the lists and the        
  additional information, locations, work mode for each of remote, hybrid,    
  office and none given, working time, salary with currency, period and       
  employer origin when a range is given and none otherwise, publication date, 
  and unknown experience level and expiry date.                               
  CL-AC01: Every company list of the service is in the source catalogue with  
  identifier and display name; no shared identifier.                          
  CL-AC02: One added entry is enough for a new company list of the service to 
  become a source and sync.                                                   
  CL-AC03: History, source health and panel requests include every enabled    
  company list with its display name.                                         
  CL-AC04: A sync requested with scope PHP · senior or with none reads and    
  stores the whole list.                                                      
  CL-AC05: The schedule requests one sync per enabled company list per day and
  none of a disabled one.                                                     
  CL-AC06: A complete sync marks an ad absent from the list unavailable and   
  records the count.                                                          
  CL-AC07: An ad carries the company name from its entry, the source display  
  name and a remote-work assessment.                                          
  CL-AC08: A rejected, repeated or unread ad gives an incomplete sync storing 
  the rest once, nothing marked unavailable.                                  
  CL-AC09: An empty list gives a complete sync and marks every known ad of the
  list unavailable.                                                           
  CL-AC10: A missing list gives a failed sync with a not-found message; ads   
  keep availability.                                                          
  CL-AC11: Persistent server error, a body over 20 MB or a 30 s timeout fail  
  the sync; ads keep availability.                                            
  CL-AC12: A disabled company list cannot be requested and keeps its display  
  name in history and ads.                                                    
  CL-AC13: Entries that are not job ads (open applications, talent pools) are 
  not stored, by title, and real ads with similar words are kept; the sync    
  stays complete.                                                             
  SH-AC01: All automated quality checks pass, including tests on a real       
  database.                                                                   
  SH-AC02: Code lives in the owning module and uses other modules only through
  public operations.                                                          
  SH-AC03: No automated test contacts an external service.                    



LABELS: ready-for-agent

METADATA
  prd: docs/specs/amk-zrodla-firmowe/PRD.md
  requirements: docs/specs/amk-zrodla-firmowe/requirements.md#l1
  sd: docs/specs/amk-zrodla-firmowe/solution-design.md#l1

PARENT
  ↑ ○ oferty-pracy-amk: (EPIC) Źródła ogłoszeń: listy firm w zewnętrznych serwisach, portale i własne strony kariery P2

BLOCKS
  ← ○ oferty-pracy-amk.31: Własna strona kariery: B9 P2
  ← ○ oferty-pracy-amk.18: Konektor Nodi P2
  ← ○ oferty-pracy-amk.34: Własna strona kariery: Immigram P2
  ← ○ oferty-pracy-amk.4: Konektor BambooHR P2
  ← ○ oferty-pracy-amk.32: Własna strona kariery: Scalable Solutions P2
  ← ○ oferty-pracy-amk.38: Własna strona kariery: 37signals P2
  ← ○ oferty-pracy-amk.7: Konektor Recruitee P2
  ← ○ oferty-pracy-amk.11: Konektor Breezy HR P2
  ← ○ oferty-pracy-amk.35: Własna strona kariery: Framer P2
  ← ○ oferty-pracy-amk.30: Własna strona kariery: Outside Digital P2
  ← ○ oferty-pracy-amk.9: Konektor Rippling ATS P2
  ← ○ oferty-pracy-amk.14: Konektor Pinpoint P2
  ← ○ oferty-pracy-amk.5: Konektor Teamtailor P2
  ← ○ oferty-pracy-amk.16: Konektor Jobvite P2
  ← ○ oferty-pracy-amk.36: Własna strona kariery: Better Stack P2
  ← ○ oferty-pracy-amk.15: Konektor Gem P2
  ← ○ oferty-pracy-7un: (EPIC) Codzienna synchronizacja ponad 100 źródeł P2
  ← ○ oferty-pracy-amk.23: Źródło remocate P2
  ← ○ oferty-pracy-amk.37: Własna strona kariery: Automattic P2
  ← ○ oferty-pracy-amk.27: Własna strona kariery: Skyro P2
  ← ○ oferty-pracy-amk.3: Konektor Greenhouse P2
  ← ○ oferty-pracy-amk.6: Konektor Workable P2
  ← ○ oferty-pracy-amk.10: Konektor JazzHR P2
  ← ○ oferty-pracy-amk.17: Konektor Zoho Recruit P2
  ← ○ oferty-pracy-amk.8: Konektor Workday P2
  ← ○ oferty-pracy-amk.33: Własna strona kariery: Onde P2
  ← ○ oferty-pracy-amk.13: Konektor Comeet P2
  ← ○ oferty-pracy-amk.19: Konektor HiBob P2
  ← ○ oferty-pracy-amk.28: Własna strona kariery: Bending Spoons P2
  ← ○ oferty-pracy-amk.20: Konektor Lucca P2
  ← ○ oferty-pracy-amk.12: Konektor Personio P2
  ← ○ oferty-pracy-amk.2: Konektor Ashby P2
  ← ○ oferty-pracy-amk.29: Własna strona kariery: JET BI P2


---

