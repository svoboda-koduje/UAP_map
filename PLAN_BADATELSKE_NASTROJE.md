# Plán zavedení rozšiřujících badatelských nástrojů do UAP mapy

Podklad: dokument „Návrh na rozšíření badatelských nástrojů UAP mapy“. Stav webu a dat k 19. 12. 2026 (commit `b9630e1`).

Údaje o externích zdrojích (licence, rozsah, velikost) uvádím podle svých znalostí, online jsem je teď neověřoval. U každé vrstvy je proto prvním krokem ověření licence a dostupnosti.

## Stav zavedení

**Propojení s vládním archivem USA je hotové** (19. 12. 2026, podklad „Návrh na propojení obou webových UAP badatelských aplikací“). Mapa čte lehký výtah z katalogu aplikace UAP/UFO Analytics (`data/usgov.json`, 0,9 MB), Render tedy nepotřebuje a jeho studený start ji nebrzdí. Proti návrhu se změnilo:

- Datový most je varianta A (statický soubor), ale zdrojem je veřejný katalog v repozitáři `SVOBODA-KODUJE/ufo-analytics`, ne Supabase. `usgov_update.py` běží jednou týdně (`.github/workflows/aktualizace_usgov.yml`) a výstup se mění, jen když se změní katalog.
- Katalog souřadnice neuvádí. Poloha je z ručního místopisu `data/usgov_places.json` se třemi stupni (obec, orientačně stát nebo moře, bez polohy). Nové místo skript vypíše do logu Action.
- Ke srovnání s civilními hlášeními se používá jen datum, které aplikace označila jako datum pozorování (ne datum dokumentu), s přesností na dny: 38 spisů, z toho 22 s polohou. Časové srovnání navíc používá 685 datovaných pozorování ze stran spisů.
- Režim `?embed=true` a iframe zavedené nejsou: bublina spisu ukazuje české shrnutí přímo na mapě a úplný rozbor se otevírá v aplikaci (`?view=split&doc=<source_id>`).
- Opačný směr funguje přes `?usgov=<kód spisu>` nebo `?lat=..&lon=..&date=..&windowDays=..&radius=..&highlight=..`. Tlačítko v aplikaci UAP/UFO Analytics, které by tyto odkazy tvořilo, zatím chybí.
- Navíc: test souběhu s řádky bez katalogových záznamů z Modré knihy (dvojí započtení), upozornění v bublině civilního hlášení, mise a oddíl ve velké zprávě, značka první várky v časové ose.

Soubory: `usgov_layer.js`, `usgov_update.py`, `data/usgov.json`, `data/usgov_places.json`, `.github/workflows/aktualizace_usgov.yml`. Badatelská zpráva o archivu: `04_hloubkova_analyza_UAP_dat_z_vladniho_webu_USA.pdf` (tlačítko na `analyza.html`).

**Panel Hloubková analýza a Nápověda jsou sjednocené s nástroji** (19. 12. 2026). Mise v panelu Hloubková analýza počítají každé hlášení jednou, hledají celá slova místo částí slov a kde to jde, používají stejné znaky jako Badatelské nástroje (`RC.featureMask`). Přibyly mise 5 Observables, Fyzické stopy, Radar/foto/video, Ve více archivech, Nejlépe popsané, Polární záře, Starty raket a Starlink, Vysvětlené případy a odkaz na Vlny hlášení. Velká zpráva používá stejné výběry jako mise (`selectMission` v `index.html`). Nápověda popisuje všechny současné nástroje v češtině i angličtině.

**Fáze 5 (dokončení zbylých bodů návrhu) je hotová** (19. 12. 2026). Původní plán končil fází 4; fáze 5 doplňuje to, co z návrhu zbývalo:

- Sluneční erupce (zbytek kroku 4.5): `flare_update.py` skládá seznam erupcí od třídy M5 z ročních přehledů NOAA NCEI (1975 až polovina 2017) a z denních přehledů NOAA SWPC (dál). Třídy ze starších družic jsou přepočtené na dnešní stupnici dělením 0,7. Nástroj sčítá hlášení po dnech kolem erupcí stejně jako u zemětřesení. Soubor `data/flares.json` se doplňuje měsíčně (`.github/workflows/aktualizace_erupci.yml`).
- „5 Observables“: ke znakům v popisu přibyly čtyři (bez zvuku, bez křídel a pohonu, voda, náhlé zmizení) a filtr „aspoň 2 z 5“.
- Vlnu hlášení lze přehrát po dnech v přehrávači.

Z návrhu zůstává nezavedeno: Dst a Hpo, intenzita pole IGRF a Jihoatlantická anomálie, šelf a batymetrie, rozvodny a přenosová soustava, přibližovací sektory letišť, oblačnost a jasné planety. U přibližovacích sektorů a rozvoden na to nestačí přesnost polohy hlášení (středy obcí).

**Fáze 0 a 1 jsou hotové** (větev `badatelske-nastroje`, 19. 12. 2026). Proti plánu se změnilo:

- Krok 0.3: sdílený statistický test je nový (`RC.shiftTest`). Vrstva Kp si zatím nechává svůj vlastní, ověřený výpočet.
- Krok 0.4: přesný převod času na UT používají nové nástroje. Vrstva Kp dál odhaduje podle zeměpisné délky.
- Krok 1.4: zdrojem startů je katalog GCAT (J. McDowell, CC BY 4.0). Vedle orbitálních startů obsahuje i vojenské balistické starty s apogeem nad 100 km.
- Navíc: oprava kódů zemí u katalogových záznamů (Kanada se počítala k Číně) a oprava filtru regionů (státy USA se pletly se zeměmi).

**Fáze 2 je hotová** (19. 12. 2026). Proti plánu se změnilo:

- Krok 2.1: zdrojem obyvatelstva je HYDE 3.2.1 (mřížka 5', roky 1940 až 2017), ne GHSL ani GPW. HYDE pokrývá celé období databáze a stačí z něj stáhnout 50 MB.
- Krok 2.2: přepočet na obyvatele je samostatná mřížka přes mapu a žebříček států, ne přepínač u stávající heatmapy. Heatmapa pracuje s body a na obyvatele ji přepočítat nejde.
- Krok 2.4: místo atlasu jasu oblohy (Falchi 2016, licence jen pro nekomerční užití) jsou použita družicová data nočního svícení Li a kol. (CC BY 4.0, rok 2013).
- Navíc: oprava zeměpisné délky bez znaménka u 3 300 záznamů z USA a Kanady, posunutých sloupců u Austrálie a Kanady a kódu NI (Severní Irsko).

**Fáze 3 je hotová** (19. 12. 2026). Proti plánu se změnilo:

- Krok 3.1: vzdálenost se neměří bod od bodu v prohlížeči. Skript předem spočítá pásma (do 25, 50, 100 a 200 km) v mřížce 5' a k nim podíl obyvatel každé buňky. Hlášení i obyvatelé se tak řadí do pásem stejně. Profil má dva sloupce: srovnání uvnitř státu a uvnitř čtverců 5°.
- Krok 3.2: jaderné elektrárny jsou z WRI (stav kolem roku 2020), zbraňová a zkušební zařízení jsou vlastní seznam 42 míst se souřadnicemi z Wikipedie. Jsou to body, ne polygony.
- Krok 3.3: jen velká letiště (1 169). Se středními by v USA žilo 72 % lidí do 25 km a pásma by nic nerozlišila. Přibližovací sektory podle os drah nejsou zavedené.
- Krok 3.4: vojenské prostory jen pro USA (US Census TIGER/Line 2024, volné dílo, areály od 1 km²). OSM se nepoužilo, takže odpadá licence ODbL.
- Krok 3.5: zlomy GEM mají licenci CC BY-SA 4.0. `data/layers/faults.json` je odvozená databáze pod stejnou licencí.
- Krok 3.6: zemětřesení nepoužívají test z vrstvy Kp. Počítají se hlášení po dnech kolem otřesu (30 dnů před až 30 dnů po) a dny kolem otřesu se srovnávají se vzdálenějšími dny na témže místě. Práh je 4,5 pro Severní Ameriku a 6,0 pro zbytek světa.

**Fáze 4, kroky 4.1 až 4.3 jsou hotové** (19. 12. 2026). Proti plánu se změnilo:

- Krok 4.3 (duplicity): rozsah je mnohem větší než původní odhad 7 769 případů. Katalogový zdroj `UFOReportCtr` je archiv NUFORC, takže 48 699 hlášení NUFORC je v databázi dvakrát. Dalších 43 015 záznamů je týž případ z jiného archivu. Při počítání jednou zbývá 232 157 záznamů z 323 871. Režim „počítat jednou“ je od 19. 12. 2026 výchozí (rozhodnutí autora webu); volba „Zobrazit všechny záznamy včetně duplicit“ vrací původní stav.
- Krok 4.2 (hodnocení): kód `Type` se nepoužívá, protože k němu chybí kódovník. Úplnost údajů (0 až 5) se počítá z času, tvaru, trvání, délky popisu a barvy nebo zvuku. Znaky v popisu jsou klíčová slova v sedmi skupinách. Trvání se počítá jen jako uvedené nebo neuvedené, protože katalogové záznamy ho mají v jiných jednotkách než NUFORC.
- Filtr kategorií A/B/C je oživený: A = katalog uvádí vysvětlení, B = úplnost 0 nebo 1, C = ostatní. Kategorie A je nově ve výchozím stavu zaškrtnutá, aby se nezměnil počet zobrazených záznamů.
- Krok 4.1 (vlny): vlny se hledají v aktuálním výběru bez duplicit. Vlnu lze zobrazit na mapě, odkaz do přehrávače zavedený není.

**Kroky 4.4 a 4.6 jsou hotové zčásti** (19. 12. 2026):

- Krok 4.4: zavedená je polární záře. Nástroj pro každé hlášení určí, zda byla tma a zda místo leželo v dosahu záře při tehdejším Kp (geomagnetická šířka v dipólovém přiblížení, hranice podle tabulky NOAA SWPC). Hlášení lze filtrovat a rozbor Kp spustit bez nich. Intenzita pole podle IGRF a Jihoatlantická anomálie zavedené nejsou: anomálie leží nad Jižní Amerikou a jižním Atlantikem, odkud je v databázi málo hlášení, takže by srovnání nemělo o co se opřít.
- Krok 4.6: přibyly vrstvy mořské pobřeží (Natural Earth) a velké elektrárny od 1000 MW (WRI). Šelf a přenosová soustava zavedené nejsou.

**Krok 4.5 zavedený není.** Dst (WDC Kyoto) se nesmí bez svolení dál šířit. Hpo má smysl jen u hlášení s přesným časem, kterých je málo. Seznam slunečních erupcí je potřeba složit ze dvou zdrojů (NOAA NCEI do roku 2017, NASA DONKI od roku 2010) a druhý z nich nebyl při přípravě dostupný.

Soubory fáze 3: `layers_update.py` (ruční spuštění po `population_update.py`), `data/layers/*.json`, `quake_update.py`, `data/quakes.json`, `.github/workflows/aktualizace_zemetreseni.yml` (měsíčně).

Soubory fáze 2: `population_update.py`, `data/population.json`, `data/light.json`. Skript se spouští ručně, vyžaduje `numpy`, `inflate64` a `pillow`.

Nové soubory fází 0 a 1: `research_core.js`, `research_tools.js`, `research_worker.js`, `launch_update.py`, `data/launches.json`, `data/culture_events.json`, `tests/research_core.test.mjs`, `.github/workflows/aktualizace_startu.yml`.

Testy jádra: `node tests/research_core.test.mjs`

## 1. Co jsem zjistil v datech a v kódu

### Co už web umí (a návrh to uvádí jako chybějící)

| Položka návrhu | Stav |
|---|---|
| Baseline kalkulačka ke Kp | **Hotovo** v `kp_layer.js`, a to přísněji, než návrh žádá: očekávání po kalendářních měsících, permutační test (5000×), 95% rozmezí náhody, analýza dnů kolem nástupu bouří. |
| Fáze Měsíce, meteorické roje | **Částečně**: jsou jako časové podmínky v přehrávači (`timeline_pro.js`), ale bez vyhodnocení významnosti. |
| Detektor vln | **Částečně**: přehrávač má podmínku „vlny hlášení“ (dny s mimořádným počtem), jen časově a globálně, bez prostoru. |
| Denní doba | **Částečně**: jen hrubý filtr den / noc podle hodiny. |

### Vlastnosti dat, které plán ovlivňují

- **327 151 řádků**, sloupce: datum a čas, město, stát, země, tvar, trvání, popis, datum zveřejnění, souřadnice, `archive_id`.
- **Dvě rodiny záznamů:**
  - 239 689 záznamů ve formátu katalogu (velká písmena, tvary zkrácené na 8 znaků). V popisu mají strojově čitelná pole: `Source:` (236 541 záznamů, 577 zdrojů, např. UFOReportCtr 113 865, BlueBook, CUFOS, NICAP), `Type:` (188 153), `Sound:` (27 754, z toho NoSound 18 478), `Color:` (74 108) a `Explanation:` (16 290: Meteor 4 857, Aircraft 2 694, Balloon 1 783, Satellite 696, Venus 664…).
  - 87 462 záznamů ve formátu NUFORC (malá písmena), s časem a trváním téměř u všech.
- **Web tato pole zatím nečte.** Zobrazují se jen jako součást textu popisu.
- **Čas pozorování:** známý u 83 % záznamů. Před rokem 1980 jen u 50–63 %, od roku 1990 u 90–99 %.
- **Popisy jsou krátké:** medián 109 znaků, 90 % do 198 znaků. Delší texty jsou jen v archivu Badatelny (184 souborů, 4,9 MB).
- **Souřadnice jsou většinou středy měst**, ne místa pozorování.
- **Možné duplicity mezi rodinami:** 7 769 případů, kdy obě rodiny mají záznam ze stejného dne do 0,1° (asi 10 km).
- **Filtr kategorií A/B/C je mrtvý:** web čte 13. sloupec, který v databázi není, takže všechny záznamy jsou „Neanalyzováno“.
- **Web zahazuje záznamy do roku 1900** (podmínka `year <= 1900`).

### Architektura, na kterou se dá navázat

- `kp_layer.js` je dobrý vzor: výpočetní jádro bez DOM (testovatelné v Node.js), vlastní panel, napojení na `applyAllFilters()`, bublinu bodu a export CSV.
- Data vrstev se generují Pythonem a přes GitHub Actions ukládají do repozitáře (jako `kp_data.json`). CSP povoluje `connect-src` jen na vlastní web a Worker, takže nové vrstvy musí být statické soubory v repozitáři.
- CSP už povoluje Web Workery (`worker-src 'self' blob:`).

## 2. Doporučené změny oproti návrhu

1. **Hustotu obyvatelstva posunout z poslední fáze dopředu.** Bez ní nemá žádný prostorový test (vzdálenostní profily, hory, letiště, jaderná zařízení) správný nulový model. Profil normalizovaný jen plochou by ukazoval „efekt“ všude, kde žijí lidé.
2. **Pásma vzdáleností zvětšit.** Návrh uvádí 0–10, 10–25, 25–50, 50–100 km. Souřadnice jsou středy měst, takže pásmo 0–10 km měří hlavně polohu měst. Doporučuji 0–25, 25–50, 50–100, 100–200 km a u výsledku upozornění na přesnost polohy.
3. **Klasifikaci anomálnosti opřít hlavně o strukturovaná pole** (`Type`, `Sound`, `Explanation`, trvání), která má 58 % databáze, a klíčová slova použít jako doplněk. Samotné krátké popisy na spolehlivé štítkování nestačí.
4. **Přidat filtr „vysvětlené případy“.** Návrh ho nezmiňuje, ale data ho umožňují hned (16 290 záznamů s vysvětlením). Je to zároveň kontrolní vzorek: vrstva Starlink nebo meteorických rojů se dá ověřit na případech označených Satellite a Meteor.
5. **Místo Dst zvážit index Hpo (Hp30/Hp60) z GFZ Potsdam.** Má stejného poskytovatele a licenci jako Kp (CC BY 4.0) a hodinové rozlišení. U Dst (WDC Kjóto) si nejsem jistý podmínkami dalšího šíření.
6. **Intenzitu geomagnetického pole počítat v prohlížeči z modelu IGRF**, ne z rastru. Model je malá tabulka koeficientů, pokrývá roky 1900–2030 a dá hodnotu pro místo i datum každého pozorování.
7. **Upozorňovat na mnohonásobné testování.** S desítkami vrstev vyjde něco „významně“ jen náhodou. Každý výsledek by měl uvádět, kolikátý test nad stejným výběrem to je.

## 3. Kroky zavedení

### Fáze 0: Základ (podmínka všeho dalšího)

| Krok | Obsah |
|---|---|
| 0.1 | Při načtení dat rozebrat pole `Source`, `Type`, `Color`, `Sound`, `Explanation`, `Author` do vlastností záznamu a z popisu je odstranit. |
| 0.2 | Zobecnit napojení vrstev: místo pevného `window.KP.passesFilter` registr filtrů, obarvení, řádků bubliny a sloupců exportu. |
| 0.3 | Sdílený statistický modul „pozorováno vs. očekáváno“ vyčleněný z `KP.core` (permutační test pro časové vrstvy, populačně vážené očekávání pro prostorové). |
| 0.4 | Přesný převod místního času na UT: časové pásmo ze souřadnic a historické posuny přes `Intl`. Kp vrstva teď používá odhad podle zeměpisné délky. |
| 0.5 | Web Worker pro těžké výpočty (shlukování, vzdálenosti). |
| 0.6 | Nový panel „🔬 Badatelské vrstvy“ a složka `data/` pro soubory vrstev, načítané až při otevření panelu. |
| 0.7 | Testy jádra v Node.js (jako u Workeru). |

### Fáze 1: Rychlé výhry (malá nebo žádná externí data)

| Krok | Nástroj | Data |
|---|---|---|
| 1.1 | Filtr a obarvení podle zdroje, filtr „vysvětlené / nevysvětlené“ | už v databázi |
| 1.2 | Kulturně-mediální značky v časové ose přehrávače a v grafu států | vlastní `data/kultura.json` (10–30 událostí, CS/EN) |
| 1.3 | Cirkadiánní a sluneční analýza: kruhový graf podle hodiny a podle výšky Slunce (den, občanský, nautický, astronomický soumrak, noc), filtr „1–2 h po západu“ | výpočet v prohlížeči |
| 1.4 | Starlink a starty raket: příznak „pravděpodobný Starlink“ (start v okně + klíčová slova + čas po soumraku), filtr „skrýt“ | seznam startů, aktualizace přes GitHub Actions |
| 1.5 | Vyhodnocení významnosti pro stávající časové podmínky přehrávače (úplněk, nov, roje, víkendy) | výpočet |

### Fáze 2: Populace a korekce zkreslení

| Krok | Nástroj | Data |
|---|---|---|
| 2.1 | Populační mřížka (pravidelná 0,5° nebo 0,25°, několik epoch) | GHSL GHS-POP nebo GPW v4, předpočet v Pythonu |
| 2.2 | Přepínač Absolutně / Na 100 000 obyvatel pro heatmapu a statistiky států | mřížka z 2.1 |
| 2.3 | Baseline pro filtr pohoří: podíl hlášení v horách proti podílu obyvatel v horách | mřížka + `pohori.geojson` |
| 2.4 | Světelné znečištění: třída jasu oblohy u každého bodu, filtr a rozdělení | atlas jasu oblohy / VIIRS, předpočet do stejné mřížky |

Místo H3 doporučuji pravidelnou mřížku: nepotřebuje další knihovnu a buňka se najde jednoduchým výpočtem.

### Fáze 3: Prostorové vrstvy a vzdálenostní profily

| Krok | Vrstva | Zdroj (ověřit licenci) |
|---|---|---|
| 3.1 | Nástroj „vzdálenostní profil“: histogram po pásmech, normalizace populací, 95% rozmezí | výpočet |
| 3.2 | Jaderné elektrárny, testovací polygony, sklady | WRI Global Power Plant Database, IAEA PRIS, vlastní seznam polygonů |
| 3.3 | Letiště a přibližovací sektory (osa drah) | OurAirports (místo zastaralého OpenFlights) |
| 3.4 | Vojenské prostory | OSM `landuse=military` (ODbL), pro USA veřejná data ministerstva obrany; OpenAIP je jen pro nekomerční užití |
| 3.5 | Aktivní tektonické zlomy | GEM Global Active Faults, zjednodušená geometrie |
| 3.6 | Zemětřesení M ≥ 4,5: okno ± dní a okruh km, stejná logika jako Kp | USGS, předpočet přes GitHub Actions |

### Fáze 4: Pokročilé nástroje

| Krok | Nástroj | Poznámka |
|---|---|---|
| 4.1 | Detektor vln ST-DBSCAN (např. ≥ 5 hlášení do 50 km během 48 h) | ve Workeru, nad vyfiltrovanými daty; seznam vln s odkazem do přehrávače |
| 4.2 | Skóre anomálnosti a kvality důkazu | strukturovaná pole + klíčová slova CS/EN; oživí mrtvý filtr A/B/C |
| 4.3 | Audit duplicit mezi zdroji | stejný den + vzdálenost + zdroj; režim „počítat jednou“ a „potvrzeno více archivy“ |
| 4.4 | Geomagnetické pole (IGRF), Jihoatlantická anomálie, aurorální ovál podle Kp | aurorální ovál vysvětlí část kladné souvislosti s Kp |
| 4.5 | Hpo/Dst, sluneční erupce X/M | rozšíření `kp_update.py` |
| 4.6 | Vzdálenost od pobřeží a šelfu, energetická infrastruktura | nejnižší priorita, velká data |

## 4. Rizika a omezení

- **Přesnost polohy:** středy měst omezují všechny prostorové testy na rozlišení desítek km.
- **Přepočet na obyvatele:** smysl má hlavně uvnitř jedné země. Asi 80 % záznamů je z USA a kanály hlášení jsou anglojazyčné.
- **Čas:** před rokem 1980 chybí u poloviny záznamů, sluneční analýza se jich netýká.
- **Velikost:** web už stahuje 60 MB databáze a 10 MB pohoří. Každá nová vrstva by měla mít do 1–2 MB a načítat se až na vyžádání.
- **Licence:** OSM (ODbL, nutné uvedení zdroje a sdílení odvozené databáze), OpenAIP (CC BY-NC), Dst (ověřit).
- **Kódy `Type`:** význam číslic a písmen je potřeba doložit kódovníkem zdrojového katalogu.

## 5. Otevřené otázky

1. Máte kódovník k poli `Type` (číslice 0–9 a písmena)?
2. Mají se zpřístupnit i záznamy do roku 1900, které web teď zahazuje?
3. Souhlasíte s posunutím populace před prostorové vrstvy?
