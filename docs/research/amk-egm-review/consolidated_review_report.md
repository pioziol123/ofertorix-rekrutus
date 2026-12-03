# Skonsolidowany przegląd EGM: epik oferty-pracy-amk (źródła firmowe)

Data: 2026-12-03. Metoda: EGM 0.2.0, tryb skonsolidowany, etapy 5-9, dziesięć niezależnych recenzentów (Sonnet). Przeczytano: PRD, wymagania (1245 linii), projekt rozwiązania (1432 linie), eksport 32 zadań i epiku, GLOSSARY, reguły architektury, workflow, badanie `zrodla-firmowe-ats-2026-11-22.md`, wybrane fragmenty kodu `modules/sources`. Dokumenty nie były zmieniane (git: jedyna zmiana to katalog przeglądu). Stage 9 style przeczytał eksport zadań tylko do linii 1068 z 2875 (reszta grepem).

Liczby w raportach surowych (blokery / poważne / drobne): 5 zoom-out 2/6/8; 5 katalizator 0/4/3; 6 zrozumienie 0/14/20; 7 projekt 0/9/7; 7 struktura 0/3/5; 7 styl 0/9/12; 8 pośredni 1/5/5; 9 gotowość 1/10/8; 9 kod 2/4/5; 9 styl 0/6/6.

## Ocena ogólna

Zadań nie należy jeszcze przekazywać runnerowi w obecnym stanie. Dokumenty są bardzo szczegółowe, a twierdzenia o istniejącym kodzie w większości się zgadzają. Ale dwa zadania (Workday .8, remocate .23) mają kryteria sprzeczne z własnymi wymaganiami, wspólne klocki (reguła tytułów, rozliczanie kompletności) nie mają właściciela, a kilkadziesiąt kryteriów zakłada nagrane odpowiedzi serwisów, których nie ma w repozytorium. Około 90 uwag recenzentów sprowadza się do około 10 przyczyn; po ich rozstrzygnięciu zadania nadają się do przekazania.

## 🔴 Blokery

**B1. Zadania Workday (.8) i remocate (.23) mają kryteria sprzeczne z własnymi wymaganiami** (CL-AC04, CL-AC07, CL-AC09 vs WD-AC03, RM-AC05, RM-R*). Właściciel: runner dostałby zadanie, w którym jedno kryterium mówi „czytaj całą listę, pusta lista = pełna synchronizacja", a drugie „czytaj tylko stały filtr, pusta lista filtrowana = synchronizacja niepełna". Dla remocate firma ma pochodzić z ogłoszenia, a zadanie mówi: z wpisu. Efekt: albo wszystkie ogłoszenia Zendesk wpadają bez filtra, albo prawidłowa implementacja nie przejdzie kryterium. Dowód: eksport zadań (linie ok. 1235-1245 dla .23, 2129-2139 dla .8), wymagania WD-AC03/RM-AC05. Zgłoszone niezależnie przez stage 5, 6 (M1) i 7 (M7). Zweryfikowane w eksporcie: CL-AC04/CL-AC09 w tickecie .8 to wersja ogólna.

**B2. Wspólne klocki nie mają właściciela** (CL-AC13 reguła tytułów, rozliczanie kompletności, walidacja duplikatów i pustych id, pętla odczytów per ogłoszenie z paczkami). Projekt przypisuje L1 (.1) tylko części 1-2, a zakres wymagań L1 mówi o liście i Lever. Właściciel: około 30 zadań zrobi własne kopie tej logiki albo każde założy, że zrobiło je inne; rozbieżne reguły tytułów zgubią lub wpuszczą inne oferty zależnie od serwisu. CL-AC13 nie ma też wiersza weryfikacji w projekcie. Stage 5 B1, stage 7 str./8, stage 9 M8. Powiązane: .1 ma 18 kryteriów, a zadania konektorów 18-21.

**B3. Zawartość `sourceRecord` jest niezdecydowana** (SD l.45; RM-AC02, RM-R05; `modules/sources/domain/ad-projection.ts:134-153`; `remote-eligibility.ts:7-12`). Właściciel: ocena „praca zdalna" ogłoszeń z nowych źródeł. Uwaga z weryfikacji: ocena w projekcji działa dziś tylko dla źródeł JobSpy, polskich i Himalayas (ad-projection.ts:134-139), więc dla nowych źródeł nie jest w ogóle uruchamiana, dopóki L1 nie rozszerzy tego warunku; a po rozszerzeniu czyta tylko klucze `title`, `description`, `is_remote`, których surowe rekordy Lever/Ashby/Greenhouse nie mają (mają `text`, `descriptionHtml`, `content`). Skutek: „US only" zostaje `unknown`, CL-AC07 nie przejdzie. Do tego rekord idzie do skrótu treści, więc zmienne pola serwisu tworzą nową rewizję przy każdej synchronizacji. Stage 9 kod B1, stage 9 gotowość M2/M3, stage 8 B1. Jedna decyzja: mały, zdefiniowany rekord (czy niesie `is_remote`) i rozszerzenie warunku projekcji, wpisane do SD i przypisane do L1. Wyjątek od oceny stage 8 uznaję za zasadny: to jedna decyzja pod trzema uwagami.

## Decyzje dla właściciela

1. **Kształt L1.** Opcje: (a) obecny L1 = Lever + rejestr + refaktor + wspólne klocki (przeciążony, krytyczna ścieżka 31 zadań); (b) zadanie fundamentowe (lista źródeł firmowych, reguła tytułów, rozliczanie kompletności, pomocniki, uprząż testowa, decyzja o `sourceRecord`), a Lever jako zwykły konektor. (b) rozwiązuje B2/B3 i spór recenzentów, kosztuje jedno zadanie więcej. Decyzja należy do Ciebie.
2. **remocate.** Opcje: (a) reguła zmiany po `lastmod` (S4) jak w projekcie, ale z jawnie zapisaną zmianą kontraktu konektora (wejście „znane ogłoszenia", forma „widziane bez treści", nowa ścieżka SQL; dziś `upsertObservedAd` zawsze nadpisuje `url` i `valid_to`); (b) codzienny pełny odczyt ok. 1500 żądań sekwencyjnych (dłuższy bieg, bez zmiany kontraktu; wariant katalizatora „tylko nowe" też wymaga znanych ogłoszeń, więc nie jest prostszy); (c) odroczenie, bo duplikuje ogłoszenia z list ATS. W wymaganiach reguła jest „Agreed", w projekcie „Proposed". Decyzja należy do Ciebie.
3. **Pusta odpowiedź nieobserwowana.** Dziś pusta lista nieprzefiltrowana oznacza wszystkie znane ogłoszenia jako niedostępne; ok. 14 serwisów nie ma zweryfikowanej formy pustej odpowiedzi (Framer i Better Stack mają odmienną regułę). Opcje: zapisać w PRD, które serwisy mają zweryfikowaną pustą formę; dodać regułę wspólną „pusta po niepustej historii = synchronizacja niepełna". Ryzyko: błędna odpowiedź usuwa z widoku całą firmę. Decyzja należy do Ciebie.
4. **Nagrane odpowiedzi serwisów.** `tests/fixtures/` nie ma nagrań list firm, a sandbox runnera widzi tylko swój worktree i nie ma jasności co do sieci. Opcje: jedno przejście nagrywania podczas przygotowania (zamyka ok. 25 uwag), albo przyznać zadaniom dostęp do sieci. Decyzja należy do Ciebie.
5. **Zakres MVP.** 19 konektorów + remocate + 12 czytników stron kariery, większość serwisów to 1-5 ogłoszeń. Opcje: fala 1 (Lever, Ashby, Greenhouse, BambooHR, Teamtailor, Workable, Recruitee), reszta po niej; lub całość. Powiązane: czy 37signals (kanał nigdy nie miał wpisu, mapowanie niezweryfikowane, wymaga wyjątku od SH-AC03) ma być zadaniem. Decyzja należy do Ciebie.
6. **Bramka warunków użytkowania w 14 zadaniach.** Autonomiczny runner nie ma `bd` na „zapis zadania" ani reguły, co znaczy „zakazuje"; weryfikacja to „przegląd zapisu zadania". Opcje: wykonać to raz na etapie przygotowania i wpisać wynik do wymagań; lub zostawić i zdefiniować wynik „zakazane". Decyzja należy do Ciebie.
7. **Workable.** Bramka 4 s jest w pamięci jednego procesu, a pula ma domyślnie 2 procesy (`lib/workers/pool.ts:56`). Faktycznie to 4 żądania dziennie, więc waga niska; opcje: ograniczyć opis do pierwszych prób albo uruchamiać cztery listy po kolei. Decyzja należy do Ciebie.
8. **Zakres rozszerzenia 7un i ryzyko startu.** ~200 źródeł planowanych w jednym przebiegu, PRD nie ma reguły fal ani wpisu ryzyka; ogłoszenia wyłączonej/zniknętej listy zostają „dostępne" (zapisana reguła modułu Sources, nowy zakres dla 7un, nie wada tego epiku).

## 🟡 Poważne, wg tematów

**Sprzeczności i luki zatrzymujące wykonawcę**
- Ticket vs wymagania szerzej: kryteria CL-AC04/CL-AC09 w zadaniach gubią wariant filtra (stage 6 M1, stage 7 M7).
- Framer (.35, CF-R03): wymagania mówią „Open, blocks CF-R03", ale też, że granice opisu ustala się w zadaniu z nagranych stron. Stage 9 uznał to za bloker; stage 8 za przesadę (to samo sformułowanie Better Stack jest drobne). Zostawiam jako poważne: brakuje nagranej strony, a zadanie jest ready-for-agent. Dotyczy też Better Stack (CT, zarobki) i LC-AC02.
- Prefiks identyfikatora źródła ustalony tylko dla Lever, Ashby, Greenhouse, Zoho Recruit; ~15 serwisów zostawia to wykonawcy, a id są trwałe (stage 6 M5, stage 9 M4). CL-R02 vs AS-R03 sprzeczne.
- 12 zadań stron kariery nie ma zdefiniowanego kształtu wpisu w liście ani dyspozycji do czytników (stage 9 M5).
- Granica „nieudana" vs „niepełna" synchronizacja niejasna (CL-R11 vs SD l.78) (stage 6 M9).
- Comeet (.13): klucz czytany ze strony, pola z innego punktu końcowego niż z kluczem, którego nie wywołano; badanie samo sobie przeczy (linie 7 i 246); nie rozważono wariantu bez klucza; sprzeczne z „nowa firma = nowy wpis" (stage 7 M1, stage 9 M10, stage 6 M12).
- Rippling: RP-R02 „remote" vs SD isRemote+isHybrid; stronicowanie niesprawdzone na nagraniu. Teamtailor: `per_page=1000` nieprzetestowane (największa lista 17). remocate: kategoria „manager" (417 ogłoszeń) nie pasuje do definicji CL-R04; zakończenie stronicowania nieznane.
- Otwarte „blokujące" pytania w gotowych zadaniach (CF-R03, CT) — dwa znaczenia słowa „blocks".

**Kod vs projekt (stage 9, zweryfikowane)**
- Brak granicy plików: SD nie wymienia ścieżek ani Create/Modify; zmieniać trzeba m.in. `source-names.ts`, `ad-projection.ts`, `source-connectors.ts`, `save-batch.ts`, README modułu (zdanie „dziś SOLID.Jobs" stanie się fałszywe). Stage 5 sprawdził: kontrakt, rejestr, helper HTTP (domyślny limit 5 s, 30 s trzeba skonfigurować) i kolejka (3 próby, 3600 s) zgadzają się z SD.
- Zmiana reguły remocate niedoszacowana (zob. decyzja 2).
- Rozpoznawanie brakujących list po treści odpowiedzi (Workday `S21`, Greenhouse, Rippling, Ashby, BambooHR) przy helperze, który zwraca pusty body dla non-2xx (`http-request.ts:128,141`). Stage 8 stwierdza, że każda reguła da się rozpoznać statusem/przekierowaniem; sprawdzić i zapisać „tylko status".
- Lista nazw pól `sourceRecord`: `url`, `validTo` pomijane/niedokładne (stage 8: drobne, bo `toConnectorAd` je czyta).

**Zakres i prostota**
- Każdy serwis to pełne zadanie o równej wadze; kryteria wspólne CL-AC01..13 udowadniane w każdym zadaniu (stage 5 katalizator M1, M3). Opcja: uprząż testowa kontraktu w L1, w zadaniach tylko katalog, tłumaczenie i smoke test.
- Powtarzany opis mapowania ~10 pól per serwis (wspólne pomocniki).
- Cel PRD „tylko role inżynierskie": filtr dotyczy tylko Zendesk i remocate; duże listy Greenhouse/Ashby pobierane w całości; brak oszacowania wolumenu i kosztu (stage 5 M6, stage 7 M4).
- PRD: ryzyka cienkie (prawo, klucze, kruche czytniki, obciążenie serwisów, kasowanie przy pustej liście); „ostrzeżenie źródła" bez kryterium akceptacji; brak tabeli zadań i reguły wdrożenia falami.

**Terminy i styl (stage 6 M10, stage 7 styl, stage 9 styl; wagę obniżam do poważnych-drobnych, bo to głównie słownictwo)**
- Konektor/czytnik/„instancja konektora"; lista źródeł firmowych vs katalog źródeł vs lista firm; sync/run/fetch; „job" jako kolejka vs ogłoszenie; „Application" w GLOSSARY (proces aplikowania) vs „aplikacja" jako program. GLOSSARY nie ma sekcji Sources (korzeń). Nierozwinięte etykiety: S4, E1/W1/W2/F/S7, „panel", „schedule day", „collection task", „źródło ostrzeżenie".
- Liczby: PRD „dziewięć stron kariery" vs 12 sekcji; „siedemnaście innych" vs 19 usług; GH „12 z 28" vs 42 list; PP 31 vs 30; Tangem 2 vs 5 ogłoszeń.
- „strona kariery" (nazwa wyświetlana) jest w CS-R02 i AC01 każdego zadania stron kariery, ale nie w SD (stage 8: słownictwo, nie wada).
- Kryteria zależne od etykiet „podanych w projekcie" (WD-R02, CS-R04 itd.).

## 🟢 Drobne (jedna lista)

Zepsuta tabela C3 w SD (akapit między C3-AC02 a C3-AC03, linie ok. 1430-1432); brak wiersza weryfikacji dla CL-AC13; dziewięć wymagań nieobjętych kryteriami (BH-R04, WD-R05, RP-R04, JZ-R04, ND-R03, RM-R07, CN-R05, CI-R05, CF-R05); mechanika kolejki w wymaganiach (RM l.787, ZH l.643); powtarzane „Depends on" i „Assumption of the task" ×12/14; nieregularne prefiksy sekcji (C9, C3); `isHybrid` null (remocate) vs false; limit ciała POST panelu 8192 B (~340 źródeł) vs „nowy wpis bez innych zmian"; limit 6 encji w konwersji tekstu; stała rejestru w czasie importu; linia poleceń nie pozwala zażądać list firm; 13 wyrażeń regularnych reguły tytułów (ryzyko fałszywych trafień, np. „Open Application Security Engineer"); pole „working time"=`contractTime` wartości typu Intern; CL-AC08 sformułowanie; „30 s per attempt vs request"; „Agreed" zawiera „Proposed"; CB-R05 nieudokumentowane wartości `status`; Automattic: Open dopuszcza lokalizację/datę, CA-AC02 mówi „unknown"; metadane epiku `shared` pomija CL-AC02/09/10 (odchylenie przekroczy limit 4 zadań); epik: etykieta `needs-info`, opis nieaktualny (Built In, startup.jobs, Scribble, „zadania nieprzygotowane"), 3 zamknięte zadania zastępcze; brak wzmianki w PRD, gdzie zapisano odrzucone alternatywy; brak szacunku czasu biegu dla puli 2.

## Zastrzeżenia

- Stage 9 style: eksport zadań przeczytany do linii 1068/2875, reszta grepem. Stage 9 kod/gotowość: eksport do ok. 1070 + grep. Nikt nie mierzył: czasu biegu ~200 źródeł w puli 2, rzeczywistej dostępności sieci w sandboksie, zawartości odpowiedzi serwisów (nagrania nie istnieją).
- Uznane przez stage 8 za przesadzone; sprawdziłem co mogłem i trzymam się:
  - Workable jako bloker (stage 9 kod B2): przyjmuję, że to poważne/drobne, nie bloker (4 żądania dziennie, helper ponawia 429).
  - Framer jako bloker: obniżone do poważnego (powyżej).
  - Jobvite .16 „bez odpowiednika": zweryfikowane `bd show`: rodzic to `oferty-pracy-pob`, więc nie jest brakiem dzieci epiku; zostaje tylko nieaktualny licznik w PRD i zależność w BLOCKS .1. Tak samo luki w numeracji (.21, .22 pod pob; .24-.26 zamknięte).
  - „Zalewa pulę"/„burst 1500 żądań" dla remocate: odczyty są sekwencyjne, pula 2; realne ryzyko to długość biegu, nie burst. Propozycja pauzy wydłuża bieg.
  - Wyłączona/zniknięta lista zostaje „dostępna": reguła modułu Sources, nowy zakres 7un, nie wada epiku.
  - Błędne twierdzenie „helper gubi treść błędów" jako problem: rozpoznanie statusem wystarcza (niezweryfikowane dla każdej usługi pojedynczo).
  - Podtwierdzenie stage 9 M2, że `isRemote:false` daje „inny wynik": to zamierzone zachowanie `remote-eligibility.ts`.
- Zweryfikowane i podtrzymane: stage 5 B1, stage 7 M7, stage 9 kod B1 (z poprawką, że ocena działa dziś tylko dla trzech rodzin źródeł), sprzeczność Comeet, luka kontraktu remocate, luka prefiksów id.

## Mapa pochodzenia

| Punkt | Raport surowy (raw/) i uwagi |
| --- | --- |
| B1 sprzeczne kryteria .8/.23 | stage5-zoom-out B1; stage6 M1; stage7-design M7 |
| B2 wspólne klocki bez właściciela | stage5-zoom-out B2, M1; stage9-readiness M8; stage8 M2 |
| B3 sourceRecord | stage9-codebase B1; stage9-readiness M2, M3; stage8 B1 |
| D1 kształt L1 | stage5 M1; stage9-readiness M8; stage8 M2 |
| D2 remocate | stage5-zoom-out M2; stage5-catalyst M2; stage7-design M8; stage9-codebase M2; stage9-readiness M6; stage8 M3 |
| D3 pusta odpowiedź | stage7-design M2, M3; stage5 N7; stage8 M4 |
| D4 nagrania | stage9-readiness M1; stage8 M1; stage6 M7, M8 |
| D5 zakres MVP / 37signals | stage5-catalyst M1; stage7-design M6; stage5-zoom-out M5 |
| D6 warunki użytkowania | stage5-zoom-out M3; stage7-design M5; stage9-readiness M7; stage8 N5 |
| D7 Workable | stage9-codebase B2; stage5 N6; stage5-catalyst N1; stage8 M5 |
| D8 rollout 7un | stage5-zoom-out M4; stage7-design M9 |
| Framer/Better Stack open | stage9-readiness B1; stage6 M14; stage8 (przesadzone) |
| Prefiksy id, wpisy stron kariery | stage6 M5; stage9-readiness M4, M5 |
| Comeet | stage7-design M1; stage9-readiness M10; stage6 M12 |
| Brak granicy plików, helper HTTP | stage9-codebase M1, M3, M4 |
| Terminologia, liczby | stage6 M10, M2, M3; stage7-style M1-M9; stage9-style M1-M6; stage7-structural M3 |
| Struktura PRD/zadań | stage7-structural M1, M2 (M1 obniżone przez stage 8) |
| Drobne | wszystkie raporty, sekcje Nit |
