/* ============================================================================
 * UAP MAPA - BADATELSKÉ NÁSTROJE (research_tools.js)
 * ----------------------------------------------------------------------------
 * Panel "Badatelské nástroje" a jeho napojení na mapu:
 *   - filtr podle zdroje záznamu a podle vysvětlení uvedeného v katalogu,
 *   - filtr a analýza podle výšky Slunce a denní doby,
 *   - starty raket a Starlink (příznak, filtr, test významnosti),
 *   - značky kulturních a mediálních událostí v grafech,
 *   - obyvatelstvo: mřížka hlášení na 100 000 obyvatel, žebříček států,
 *     srovnání podílu hlášení v pohoří s podílem obyvatel,
 *   - noční svícení v místě pozorování (filtr a srovnání s obyvatelstvem),
 *   - vzdálenostní profily: hlášení podle vzdálenosti od letišť, jaderných zařízení,
 *     vojenských prostorů a zlomů proti obyvatelstvu,
 *   - zemětřesení: počet hlášení po dnech kolem otřesu v okruhu,
 *   - kvalita záznamů: duplicity mezi archivy, úplnost údajů a znaky v popisu,
 *   - vlny hlášení: shluky v prostoru a čase (ST-DBSCAN),
 *   - polární záře: kdy a kde mohla být podle Kp vidět,
 *   - sluneční erupce: počet hlášení po dnech kolem silných erupcí.
 *
 * Výpočty jsou v research_core.js (window.RC), těžký výpočet polohy Slunce
 * běží ve Web Workeru (research_worker.js). Na mapu se modul napojuje přes
 * registr vrstev window.UAPLayers (viz index.html).
 * Data: data/launches.json (launch_update.py), data/culture_events.json,
 *       data/population.json a data/light.json (population_update.py),
 *       data/layers/*.json (layers_update.py), data/quakes.json (quake_update.py).
 * ========================================================================== */
(function (root) {
    'use strict';
    const RC = root.RC;
    if (!RC) { console.warn('Badatelské nástroje: chybí research_core.js'); return; }

    const VERSION = '9';
    const DUP_DEFAULT = 'once';              // výchozí stav: každé hlášení se počítá jednou
    const COLORS = ['#257de0', '#f47230', '#00b894'];   // tři kategorické barvy (ověřené i pro barvoslepost)
    const NEUTRAL = '#9aa0a6';
    const TOP_SOURCES = 12;

    // =========================================================================
    // 1. TEXTY (CS / EN)
    // =========================================================================
    const TXT = {
        cs: {
            menuResearchTools: '🔬 Badatelské nástroje',
            rtTitle: '🔬 Badatelské nástroje',
            rtIntro: 'Filtry a rozbory, které pomáhají oddělit běžná vysvětlení od zbytku. Platí spolu s ostatními filtry mapy.',
            rtSecSource: 'Zdroj a vysvětlení',
            rtSrcLabel: 'Zdroj záznamu:', rtSrcAll: '-- Všechny zdroje --', rtSrcNone: 'Bez uvedeného zdroje (přímá hlášení NUFORC)', rtSrcOther: 'Ostatní menší zdroje',
            rtExplLabel: 'Vysvětlení uvedené v katalogu:', rtExplAll: '-- Nerozlišovat --', rtExplUn: 'Jen bez vysvětlení', rtExplAny: 'Jen s vysvětlením',
            rtExpl_meteor: 'Meteor, bolid', rtExpl_aircraft: 'Letadlo, vrtulník', rtExpl_balloon: 'Balón', rtExpl_astro: 'Hvězda, planeta, Měsíc',
            rtExpl_space: 'Družice, raketa, kosmické smetí', rtExpl_hoax: 'Podvrh, omyl smyslů', rtExpl_other: 'Jiné vysvětlení',
            rtColorLabel: 'Obarvit body podle:', rtColorNone: '-- Neobarvovat --', rtColorSource: 'Zdroje záznamu', rtColorExpl: 'Vysvětlení',
            rtSecSun: 'Slunce a denní doba',
            rtSunLabel: 'Zobrazit jen pozorování:', rtSunAll: '-- V kteroukoli dobu --', rtSunDay: 'Ve dne (Slunce nad obzorem)', rtSunTwilight: 'Za soumraku (Slunce 0° až 18° pod obzorem)',
            rtSunNight: 'V noci (Slunce níž než 18° pod obzorem)', rtSunAfter2: 'Do 2 hodin po západu Slunce', rtSunNoTime: 'Bez uvedeného času',
            rtSunRun: 'Rozbor denní doby a Slunce',
            rtSecLaunch: 'Starty raket a Starlink',
            rtLaunchLabel: 'Pravděpodobná pozorování startů a Starlinku:', rtLaunchAll: '-- Nerozlišovat --', rtLaunchHide: 'Skrýt', rtLaunchStarlink: 'Jen popisy „vláčku“ Starlink', rtLaunchOnly: 'Jen možná pozorování startu rakety',
            rtLaunchRun: 'Test: hlášení po startech Starlinku',
            rtSecEvents: 'Kulturní a mediální události',
            rtEventsShow: 'Zobrazit značky událostí v grafech',
            rtEventsList: 'Seznam událostí',
            rtTests: function (n) { return 'Testů významnosti v této relaci: ' + n; },
            rtStatusSun: 'Počítám polohu Slunce pro všechna pozorování…', rtStatusLaunch: 'Načítám seznam startů raket…', rtStatusFlags: 'Hledám pozorování startů…',
            rtStatusErr: 'Data se nepodařilo načíst. Zkuste to prosím znovu.', rtStatusNoData: 'Databáze pozorování se ještě načítá.',
            rtClose: 'Zavřít', rtCsv: 'Stáhnout CSV',
            rtPopSource: 'Zdroj:', rtPopType: 'typ', rtPopSound: 'zvuk', rtPopColor: 'barva', rtPopExpl: 'vysvětlení v katalogu:',
            rtPopSun: 'Slunce', rtPopAfter: function (h) { return h >= 0 ? fmt(h, 1) + ' h po západu' : fmt(-h, 1) + ' h před západem'; },
            rtPopTz: ['', 'čas převeden podle časového pásma', 'čas odhadnut podle zeměpisné délky'],
            rtPopLaunch: 'Možné pozorování startu:', rtPopLaunchDt: function (m) { return m >= 0 ? m + ' min po startu' : (-m) + ' min před startem'; },
            rtPopTrain: 'Popis odpovídá „vláčku“ družic Starlink', rtPopTrainDays: function (d) { return d === 0 ? 'start téhož dne' : d + ' d po posledním startu'; },
            rtSunClasses: ['Den', 'Občanský soumrak', 'Nautický soumrak', 'Astronomický soumrak', 'Noc'],
            rtLegSource: ['Přímá hlášení NUFORC', 'NUFORC přes katalog', 'Ostatní zdroje'], rtLegExpl: ['Bez vysvětlení', 'S vysvětlením v katalogu'],
            rtLegTitleSource: 'Zdroj:', rtLegTitleExpl: 'Vysvětlení:',
            // --- rozbor Slunce ---
            sunTitle: 'Denní doba a Slunce',
            sunCardN: 'pozorování s uvedeným časem', sunCardNo: 'bez času (nezapočítáno)', sunCardDark: 'za soumraku nebo v noci', sunCardAfter: 'do 2 hodin po západu Slunce', sunCardTz: 'čas převeden přesně podle pásma',
            sunHours: 'Počet pozorování podle místní hodiny', sunClassChart: 'Podíl pozorování podle výšky Slunce', sunAfterChart: 'Pozorování podle doby od západu Slunce',
            sunObs: 'Podíl pozorování (%)', sunExp: 'Podíl této doby na délce dne (%)',
            sunAfterX: 'hodiny od západu Slunce (záporné = před západem)', sunCount: 'Počet pozorování',
            sunThClass: 'Doba', sunThN: 'Pozorování', sunThObs: 'Podíl pozorování', sunThExp: 'Podíl na délce dne', sunThRatio: 'Poměr',
            sunNote: '<strong>Jak to číst:</strong> sloupec „Podíl na délce dne“ říká, kolik procent z 24 hodin daná doba v místech a datech pozorování zabírá. Poměr nad 1 znamená, že na tuto dobu připadá víc hlášení, než kolik by odpovídalo její délce.',
            sunCaveat: '<strong>Pozor na samozřejmé vysvětlení:</strong> večer jsou lidé vzhůru a venku, po půlnoci spí. Nadbytek hlášení krátce po západu Slunce proto sám nic neobvyklého neznamená. V tuto dobu jsou navíc nejlépe vidět družice, Venuše a stopy po startech raket. Čas v databázi je místní a často zaokrouhlený na celé hodiny.',
            sunNoData: 'Ve výběru není žádné pozorování s uvedeným časem.',
            // --- test Starlink ---
            slTitle: 'Hlášení po startech Starlinku',
            slIntro: function (a, b) { return 'Zkoumané období: ' + a + ' až ' + b + '. Sledované dny: den startu Starlinku a tři následující dny, kdy jsou čerstvě vypuštěné družice vidět jako řada světel.'; },
            slAll: 'Všechna hlášení ve výběru', slTrain: 'Jen hlášení s popisem řady světel',
            slYearChart: 'Podíl hlášení s popisem řady světel podle let', slYearY: 'Podíl hlášení (%)',
            slThYear: 'Rok', slThN: 'Hlášení', slThTrain: 'S popisem řady světel', slThShare: 'Podíl',
            slNote: '<strong>Jak to číst:</strong> graf ukazuje, kolik procent hlášení v každém roce popisuje řadu světel letících za sebou. Roky před 2019 ukazují, jak často takový popis vzniká i bez Starlinku.',
            slCaveat: '<strong>Omezení:</strong> od roku 2022 startuje Starlink tak často, že do sledovaných dnů spadá většina kalendáře. Test pak má málo srovnávacích dnů a ztrácí citlivost. Popis se hledá podle klíčových slov v anglických a českých textech, které jsou navíc v databázi zkrácené.',
            slNoData: 'Ve výběru není žádné hlášení od 24. 5. 2019.',
            // --- společné výsledky testu ---
            tObserved: 'hlášení ve sledovaných dnech', tExpected: 'očekáváno při nezávislosti', tRatio: 'pozorováno / očekáváno', tNull: '95 % náhodných výsledků', tP: 'p-hodnota', tN: 'hlášení v testu',
            vMore: 'Ve sledovaných dnech je hlášení významně více, než odpovídá náhodě', vLess: 'Ve sledovaných dnech je hlášení významně méně, než odpovídá náhodě',
            vNone: 'Rozdíl proti očekávání je v mezích náhody.', vWeak: 'Na spolehlivý závěr je ve výběru málo dat.',
            tMethod: '<strong>Metoda:</strong> počet hlášení ve sledovaných dnech se porovnává s očekáváním uvnitř každého kalendářního měsíce. V každém měsíci se sledované dny 5000× náhodně posunou o celé dny. Odstraní se tím dlouhodobý růst počtu hlášení i roční období a jedna hromadná noc sama významnost nevyrobí.',
            tMulti: function (n) { return '<strong>Opakované testování:</strong> toto je ' + n + '. test v této relaci. Při hladině 0,05 vyjde zhruba jeden test z dvaceti „významně“ jen náhodou. Hypotézu si stanovte předem.'; },
            // --- obyvatelstvo ---
            rtSecPop: 'Obyvatelstvo',
            rtGridLabel: 'Mřížka přes mapu:', rtGridOff: '-- Vypnuto --', rtGridCount: 'Počet hlášení v buňce', rtGridRate: 'Hlášení na 100 000 obyvatel',
            rtGridMinLabel: 'Přepočet jen pro buňky, kde žije aspoň:',
            rtGridInfo: function (inGrid, out, size) { return 'Buňka ' + fmt(size, 1) + '°. V mřížce ' + fmt(inGrid, 0) + ' hlášení, mimo obydlená místa ' + fmt(out, 0) + '.'; },
            rtRatesRun: 'Žebříček států na 100 000 obyvatel', rtMtnRun: 'Pohoří: srovnání s obyvatelstvem',
            rtStatusPop: 'Načítám mřížku obyvatelstva…', rtStatusMtn: 'Zjišťuji, která hlášení leží v pohoří…',
            legGridRate: 'Hlášení na 100 000 obyvatel (škála podle výřezu)', legGridCount: 'Počet hlášení v buňce (škála podle výřezu)', legGridLow: 'málo obyvatel',
            popMil: 'mil.',
            gpTitle: function (size) { return 'Buňka ' + fmt(size, 1) + '° × ' + fmt(size, 1) + '°'; },
            gpReports: 'Hlášení:', gpPop: 'Obyvatel v době hlášení:', gpRate: 'Na 100 000 obyvatel:', gpCi: '95% interval',
            gpLow: 'V buňce žije málo lidí, přepočet na obyvatele by byl nespolehlivý.',
            rateTitle: 'Hlášení na 100 000 obyvatel',
            rateCardN: 'hlášení ve výběru', rateCardKnown: 'z toho s určeným státem', rateCardYears: 'roky hlášení',
            rateNote: '<strong>Jak to číst:</strong> počet hlášení z aktuálního výběru se dělí počtem obyvatel. Číslo platí pro celé zobrazené období, ne pro jeden rok.',
            rateHCountries: function (n) { return 'Státy (nejméně 1 milion obyvatel a ' + n + ' hlášení)'; },
            rateHUs: 'Státy USA', rateHCa: 'Provincie a teritoria Kanady', rateHAu: 'Státy a teritoria Austrálie',
            rateTable: function (n) { return 'Tabulka (' + n + ' řádků)'; },
            rateNone: 'Ve výběru není žádný stát s dostatkem hlášení.',
            rateThName: 'Území', rateThN: 'Hlášení', rateThPop: 'Obyvatel', rateThRate: 'Na 100 000 obyvatel', rateThCi: '95% interval',
            rateCaveat: '<strong>Omezení:</strong> rozdíly mezi státy ukazují hlavně to, kde se hlášení sbírají. Databáze stojí na amerických zdrojích, proto vedou USA a Kanada. Srovnání uvnitř jedné země je spolehlivější než mezi zeměmi.',
            rateMethod: '<strong>Metoda:</strong> počet obyvatel je vážený podle let, ze kterých hlášení ve výběru pocházejí. Interval je 95% Poissonův interval pro počet hlášení. Hlášení se k území řadí podle údaje v záznamu. Washington, D.C. v žebříčku chybí, protože je menší než buňka populační mřížky.',
            mtnTitle: 'Pohoří: hlášení proti obyvatelstvu',
            mtnIntro: 'V horách žije málo lidí, takže prostý počet hlášení nic neříká. Nástroj proto porovnává podíl hlášení v pohoří s podílem obyvatel, kteří v pohoří žijí. Počítá se z aktuálního výběru.',
            mtnHCountry: 'Srovnání uvnitř států',
            mtnNoteCountry: 'Očekávání: hlášení jsou uvnitř každého státu rozložena stejně jako jeho obyvatelé.',
            mtnHLocal: function (d) { return 'Srovnání s blízkým okolím (čtverce ' + d + '° × ' + d + '°)'; },
            mtnNoteLocal: function (d) { return 'Očekávání: hlášení jsou rozložena jako obyvatelé uvnitř každého čtverce ' + d + '° × ' + d + '°. Porovnává horské obce s jejich nejbližším okolím a odstraňuje rozdíly mezi regiony.'; },
            mtnN: 'hlášení ve srovnání', mtnObs: 'hlášení v pohoří', mtnExp: 'očekáváno podle obyvatel', mtnCi: '95% interval poměru',
            mvMore: 'V pohoří je hlášení více, než odpovídá počtu obyvatel', mvLess: 'V pohoří je hlášení méně, než odpovídá počtu obyvatel',
            mvNone: 'Rozdíl proti očekávání podle obyvatel je v mezích nejistoty.',
            mtnHGroups: 'Podle zemí', mtnGroups: ['Celý výběr', 'USA', 'Kanada', 'Ostatní země'],
            mtnThGroup: 'Skupina', mtnThObs: 'Podíl hlášení v pohoří', mtnThExp: 'Podíl obyvatel v pohoří', mtnThRatio: 'Poměr (95% interval)',
            mtnThLocal: function (d) { return 'Poměr proti okolí ' + d + '°'; },
            mtnOutside: function (n) { return 'Mimo srovnání zůstalo ' + fmt(n, 0) + ' hlášení (místo bez obyvatel nebo bez roku).'; },
            mtnCaveat: '<strong>Omezení:</strong> poloha hlášení je většinou střed obce, ne místo pozorovatele. Hranice pohoří jsou hrubé a města na úpatí (Denver, Salt Lake City) mohou padnout dovnitř i ven. Hlášení podávají i návštěvníci hor, kteří tam nebydlí. V horách je také tmavší obloha a širší výhled. Vyšší poměr proto sám neznamená víc jevů.',
            mtnMethod: '<strong>Metoda:</strong> podíl obyvatel v pohoří se počítá z mřížky o kroku asi 9 km a z počtu obyvatel v roce každého hlášení. Nejistota poměru: 1000× náhodný výběr buněk mřížky 0,5° s vracením, takže shluk hlášení z jednoho města interval nezužuje.',
            srcPop: 'Obyvatelstvo: HYDE 3.2.1 (Klein Goldewijk a kol. 2017, <a href="https://doi.org/10.17026/dans-25g-gez3" target="_blank" rel="noopener">doi:10.17026/dans-25g-gez3</a>), licence CC BY. Roky 1940 až 2017, novější hlášení se počítají s rokem 2017. Hranice pohoří a územních celků: Natural Earth (volné dílo).',
            // --- noční svícení ---
            rtLightLabel: 'Noční svícení v místě pozorování:', rtLightAll: '-- Nerozlišovat --', rtLight0: 'Tma (bez umělého světla)', rtLight1: 'Slabé (venkov, malé obce)',
            rtLight2: 'Střední (města, předměstí)', rtLight3: 'Silné (velká města)',
            rtLightRun: 'Noční svícení: srovnání s obyvatelstvem', rtStatusLight: 'Načítám data o nočním svícení…',
            rtLightNames: ['tma', 'slabé', 'střední', 'silné'], rtLightLong: ['Tma (bez umělého světla)', 'Slabé (venkov, malé obce)', 'Střední (města, předměstí)', 'Silné (velká města)'],
            rtPopLight: 'Noční svícení v místě:', rtPopLightSrc: function (y) { return 'družicová data ' + y; },
            lightTitle: 'Noční svícení: hlášení proti obyvatelstvu',
            lightIntro: 'Kde je víc umělého světla, tam je hůř vidět obloha, ale žije tam víc lidí. Nástroj porovnává podíl hlášení z míst s různou úrovní nočního svícení s podílem obyvatel, kteří v takových místech žijí. Počítá se z aktuálního výběru a uvnitř každého státu zvlášť.',
            lightCardYear: 'rok družicových dat', lightHChart: 'Podíl hlášení a podíl obyvatel podle nočního svícení',
            lightThClass: 'Noční svícení', lightThObs: 'Podíl hlášení', lightThExp: 'Podíl obyvatel', lightThVerdict: 'Proti obyvatelstvu', lightThUs: 'Poměr jen pro USA',
            lvMore: 'více hlášení', lvLess: 'méně hlášení', lvNone: 'v mezích nejistoty', lvWeak: 'málo dat',
            lightCaveat: '<strong>Omezení:</strong> družice měří světlo vyzařované vzhůru, ne jas oblohy, a mapa z roku 2013 se používá pro všechny roky. Starší hlášení se tak hodnotí podle pozdějšího osvětlení. Poloha hlášení je většinou střed obce, kde je světla nejvíc, což posouvá hlášení do jasnějších tříd. Atlas jasu noční oblohy (Falchi a kol. 2016) by byl přesnější, ale je dostupný jen pro nekomerční užití.',
            lightMethod: '<strong>Metoda:</strong> úroveň je průměrná hodnota DN v buňce o straně asi 9 km (tma pod 8, slabé 8 až 30, střední 30 až 55, silné od 55; stupnice 0 až 63). Podíl obyvatel v jednotlivých úrovních vychází z populační mřížky pro rok 2017. Nejistota poměru: 1000× náhodný výběr buněk mřížky 0,5° s vracením.',
            srcLight: 'Noční svícení: Li, Zhou, Zhao, Zhao, Harmonization of DMSP and VIIRS nighttime light data (<a href="https://doi.org/10.6084/m9.figshare.9828827" target="_blank" rel="noopener">doi:10.6084/m9.figshare.9828827</a>), licence CC BY 4.0.',
            // --- vzdálenostní profily ---
            rtSecNear: 'Vzdálenost od objektů',
            nearLayerLabel: 'Vrstva:', nearShow: 'Zobrazit objekty vrstvy na mapě', nearFilterLabel: 'Zobrazit jen pozorování ve vzdálenosti:', nearRun: 'Vzdálenostní profil vrstvy',
            nearName_airports: 'Velká letiště', nearName_nuclear: 'Jaderná zařízení', nearName_military: 'Vojenské prostory (jen USA)', nearName_faults: 'Aktivní tektonické zlomy', nearName_coast: 'Mořské pobřeží', nearName_power: 'Velké elektrárny (od 1000 MW)',
            nearNames: { airports: 'Velká letiště', nuclear: 'Jaderná zařízení', military: 'Vojenské prostory USA', faults: 'Aktivní tektonické zlomy', coast: 'Mořské pobřeží', power: 'Velké elektrárny' },
            nearBand_1: 'Do 25 km', nearBand_2: '25 až 50 km', nearBand_3: '50 až 100 km', nearBand_4: '100 až 200 km', nearBand_0: 'Dál než 200 km',
            nearBands: ['dál než 200 km', 'do 25 km', '25–50 km', '50–100 km', '100–200 km'],
            rtStatusNear: 'Načítám vrstvu…',
            nearTitle: 'Vzdálenostní profil',
            nearIntro: 'Nástroj rozdělí hlášení podle vzdálenosti od nejbližšího objektu vrstvy a porovná je s tím, kolik lidí v každém pásmu žije. Počítá se z aktuálního výběru a uvnitř každého státu zvlášť.',
            nearUsOnly: 'Tato vrstva pokrývá jen USA, proto se počítají jen hlášení z USA.',
            nearCardObjects: 'objektů ve vrstvě', nearHChart: 'Podíl hlášení a podíl obyvatel podle vzdálenosti', nearThBand: 'Vzdálenost od nejbližšího objektu', nearThLocal: function (d) { return 'Poměr proti okolí ' + d + '°'; },
            nearMethodLocal: function (d) { return 'Sloupec „proti okolí“ srovnává jen uvnitř čtverců ' + d + '° × ' + d + '° (asi ' + (d * 111) + ' km). Tím odstraní rozdíly mezi regiony, například mezi západem a východem USA.'; },
            nearCaveat: '<strong>Omezení:</strong> poloha hlášení je většinou střed obce a pásma se určují v mřížce o kroku asi 9 km, takže hranice pásem platí s přesností na několik kilometrů. Vrstva ukazuje jeden stav, ne dobu každého hlášení. Blízkost sama nic nedokazuje.',
            nearNote_airports: 'U letišť je na obloze víc letadel a v okolí víc lidí, kteří se dívají nahoru.',
            nearNote_nuclear: 'Elektrárny jsou ty, které byly v provozu kolem roku 2020. Zbraňová a zkušební zařízení jsou výběr 42 známých míst, ne úplný seznam.',
            nearNote_military: 'Zahrnuty jsou areály od 1 km². U základen je víc vojenského leteckého provozu.',
            nearNote_faults: 'V USA leží většina známých aktivních zlomů na západě, kde je hlášení na obyvatele víc i z jiných důvodů.',
            nearNote_coast: 'Pobřeží je mořské, bez velkých jezer. Na mapě se nekreslí, je vidět v podkladu. U moře je volný výhled k obzoru a víc lodního i leteckého provozu.',
            nearNote_power: 'Zahrnuty jsou elektrárny všech druhů s výkonem od 1000 MW, stav kolem roku 2020. Velké elektrárny stojí u velkých měst a u vody.',
            nearSrc_coast: 'Pobřeží: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a> 1:50m (volné dílo).',
            nearSrc_power: 'Elektrárny: <a href="https://github.com/wri/global-power-plant-database" target="_blank" rel="noopener">WRI Global Power Plant Database</a> (CC BY 4.0).',
            nearMethod: '<strong>Metoda:</strong> hlášení i obyvatelé se do pásem řadí stejně, podle středu buňky o straně asi 9 km. Očekávaný podíl je podíl obyvatel státu, kteří v pásmu žijí, v roce každého hlášení. Nejistota poměru: 1000× náhodný výběr buněk mřížky 0,5° s vracením.',
            nearSrc_airports: 'Letiště: <a href="https://ourairports.com/data/" target="_blank" rel="noopener">OurAirports</a>, velká letiště (volné dílo).',
            nearSrc_nuclear: 'Jaderné elektrárny: <a href="https://github.com/wri/global-power-plant-database" target="_blank" rel="noopener">WRI Global Power Plant Database</a> (CC BY 4.0). Ostatní zařízení: vlastní seznam, souřadnice z Wikipedie.',
            nearSrc_military: 'Vojenské prostory: US Census Bureau, TIGER/Line 2024 (volné dílo).',
            nearSrc_faults: 'Zlomy: <a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener">GEM Global Active Faults</a> (Styron a Pagani 2020), licence CC BY-SA 4.0.',
            // --- zemětřesení ---
            rtSecQuake: 'Zemětřesení',
            quakeMagLabel: 'Síla zemětřesení:', quakeMag45: 'Magnitudo od 4,5 (jen Severní Amerika)', quakeMag55: 'Magnitudo od 5,5 (jen Severní Amerika)', quakeMag60: 'Magnitudo od 6,0 (celý svět)', quakeMag70: 'Magnitudo od 7,0 (celý svět)',
            quakeKmLabel: 'Okruh kolem epicentra:', quakeFilterLabel: 'Zobrazit jen pozorování:', quakeFAfter: 'V den zemětřesení nebo do 3 dnů po něm', quakeFBefore: '1 až 3 dny před zemětřesením',
            quakeRun: 'Hlášení kolem zemětřesení', rtStatusQuakes: 'Načítám zemětřesení…',
            quakePopup: 'Zemětřesení poblíž',
            quakePopupText: function (m, km, lag) { return 'magnitudo ' + m + ', ' + km + ' km, ' + (lag === 0 ? 've stejný den' : (lag > 0 ? lag + (lag === 1 ? ' den' : ' dny') + ' před pozorováním' : (-lag) + (lag === -1 ? ' den' : ' dny') + ' po pozorování')); },
            quakeTitle: 'Hlášení kolem zemětřesení',
            quakeIntro: function (m, km) { return 'Nástroj vezme zemětřesení o magnitudu aspoň ' + m + ' a pro každé spočítá hlášení do ' + km + ' km od epicentra po dnech, od 30 dnů před otřesem do 30 dnů po něm. Počítá se z aktuálního výběru.'; },
            quakeBoxOnly: 'Otřesy slabší než 6,0 jsou v datech jen pro Severní Ameriku.',
            quakeFilterOn: 'Filtr podle zemětřesení je zapnutý, takže výsledek je jím zkreslený. Pro čistý výsledek ho vypněte.',
            quakeCardN: 'hlavních otřesů', quakeCardAny: 'otřesů s hlášením v okruhu', quakeCardReports: 'hlášení v okruhu a 61 dnech',
            quakeHChart: 'Počet hlášení podle dne vůči zemětřesení', quakeXAxis: 'Dny od zemětřesení (0 = den otřesu)', quakeYAxis: 'Počet hlášení',
            quakeGroups: ['3 dny před otřesem až 3 dny po něm', 'Srovnávací dny', 'Nezapočítané dny'],
            quakeWindows: ['1 až 3 dny před otřesem', 'Den otřesu', '1 až 3 dny po otřesu'],
            quakeThWin: 'Období', quakeThObs: 'Hlášení', quakeThExp: 'Očekáváno', quakeThVerdict: 'Proti srovnávacím dnům',
            quakeCaveat: '<strong>Omezení:</strong> datum hlášení je v místním čase a datum otřesu ve světovém čase, takže se mohou lišit o jeden den. Po silném otřesu lidé víc sledují okolí a hlásí i běžné jevy, proto vyšší počet po otřesu ještě neznamená souvislost s jevem samotným. Několik hromadných pozorování z jedné noci dokáže výsledek vychýlit, proto je interval široký.',
            quakeMethod: function (b, l) { return '<strong>Metoda:</strong> průměrný denní počet hlášení v období se dělí průměrem ze srovnávacích dnů, které jsou od otřesu ' + b + ' až ' + l + ' dnů na obě strany. Srovnává se na stejném místě a ve stejných týdnech, takže růst počtu hlášení v čase ani hustota osídlení výsledek neovlivní. Dotřesy a předtřesy se vynechávají: zůstane jen nejsilnější otřes v okruhu 100 km a 30 dnů. Nejistota: 1000× náhodný výběr otřesů s vracením.'; },
            srcQuake: function (d) { return 'Zemětřesení: <a href="https://earthquake.usgs.gov/earthquakes/search/" target="_blank" rel="noopener">katalog USGS (ComCat)</a>, volné dílo, od roku 1960. Stav k ' + d + '.'; },
            // --- kvalita záznamů, duplicity, vlny ---
            rtSecQuality: 'Kvalita záznamů a duplicity',
            dupLabel: 'Duplicitní záznamy:', dupAll: 'Zobrazit všechny záznamy včetně duplicit', dupOnce: 'Počítat každé hlášení jednou (výchozí)', dupMulti: 'Jen případy ve více archivech', dupHidden: 'Jen záznamy, které se při počítání jednou skryjí',
            dupRun: 'Audit duplicit', rtStatusDups: 'Hledám duplicitní záznamy…',
            infoLabel: 'Úplnost údajů:', info2: 'Aspoň 2 z 5', info3: 'Aspoň 3 z 5', info4: 'Aspoň 4 z 5', info5: 'Všech 5',
            featLabel: 'Znaky v popisu:', featAny: 'Aspoň jeden znak', featTwo: 'Aspoň dva znaky', featRun: 'Přehled úplnosti a znaků',
            feat_close: 'Blízko nebo na zemi', feat_beings: 'Bytosti', feat_effects: 'Fyzické účinky nebo stopy', feat_record: 'Radar, foto nebo video', feat_witness: 'Pilot, policie, armáda, více svědků', feat_motion: 'Neobvyklý pohyb', feat_structure: 'Stavba objektu (okna, kopule, kov)', feat_silent: 'Bez zvuku', feat_nowings: 'Bez křídel a viditelného pohonu', feat_transmedium: 'Vstup do vody nebo výstup z ní', feat_vanish: 'Náhlé zmizení',
            featObs2: 'Aspoň 2 z 5 znaků „5 Observables“', featCardObs: 'má aspoň 2 z 5 znaků „5 Observables“',
            featObsNote: '„5 Observables“ jsou zde znaky neobvyklý pohyb, bez zvuku, bez křídel a pohonu, voda a náhlé zmizení.',
            featNames: ['blízko nebo na zemi', 'bytosti', 'fyzické účinky nebo stopy', 'radar, foto nebo video', 'pilot, policie, armáda nebo více svědků', 'neobvyklý pohyb', 'stavba objektu (okna, kopule, kov)', 'bez zvuku', 'bez křídel a viditelného pohonu', 'vstup do vody nebo výstup z ní', 'náhlé zmizení'],
            popInfo: 'Úplnost údajů', popInfoText: function (n, c) { return n + ' z 5, kategorie ' + c; }, popFeat: 'V popisu', popDup: 'Duplicity',
            popDupSame: 'dvojí záznam téhož hlášení (při počítání jednou se skryje)',
            popDupMulti: function (n, hidden) { return 'případ je ve ' + n + ' archivech' + (hidden ? ' (při počítání jednou se skryje)' : ''); },
            dupTitle: 'Audit duplicit',
            dupIntro: 'Databáze je složená z více archivů a část hlášení v ní je víckrát. Audit se počítá z celé databáze bez ohledu na filtry.',
            dupCardAll: 'záznamů celkem', dupCardOnce: 'při počítání jednou', dupCardShare: 'záznamů je navíc',
            dupThKind: 'Druh', dupThN: 'Záznamů', dupThShare: 'Podíl',
            dupKindSame: 'Dvojí záznam téhož hlášení v jednom archivu (skryje se)', dupKindCross: 'Týž případ z dalšího archivu (skryje se)', dupKindMulti: 'Zobrazené záznamy případů, které jsou ve více archivech',
            dupHChart: 'Záznamy podle desetiletí', dupXAxis: 'Desetiletí', dupSeries: ['Zůstane', 'Dvojí záznam téhož archivu', 'Týž případ z dalšího archivu'],
            dupHGroups: 'Případy podle počtu archivů', dupThArchN: 'Počet archivů', dupThCases: 'Případů', dupArchCounts: ['2 archivy', '3 archivy', '4 archivy', '5 a více archivů'],
            dupHTop: 'Archivy, které se nejčastěji překrývají s jinými', dupThArch: 'Archiv', dupThRecords: 'Záznamů ve společných případech',
            dupCaveat: '<strong>Omezení:</strong> shoda se pozná jen podle dne, místa a času. Dvě různá pozorování ze stejného města a stejného večera se mohou spojit do jednoho případu, a naopak týž případ s jiným datem nebo místem zůstane rozdělený. Více archivů u jednoho případu neznamená nezávislé potvrzení, katalogy od sebe často opisují.',
            dupMethod: '<strong>Metoda:</strong> dvojí záznam = stejný archiv, stejný den a minuta, do 10 km, jednou s plným textem a jednou jako katalogový záznam, oba texty začínají stejně nebo katalogový text chybí. Katalogový zdroj UFOReportCtr je archiv NUFORC. Týž případ ve více archivech = stejný den, do 10 km, časy se liší nejvýš o 90 minut nebo čas chybí. Při počítání jednou zůstanou záznamy toho archivu, který jich má u případu nejvíc.',
            featTitle: 'Úplnost údajů a znaky v popisu',
            featIntro: 'Přehled se počítá z aktuálního výběru. Znaky jsou nalezená klíčová slova v popisu, ne posouzení případu.',
            featCardAny: 'má aspoň jeden znak', featCardTwo: 'má aspoň dva znaky', featThName: 'Znak v popisu', featHInfo: 'Záznamy podle úplnosti údajů', featXInfo: 'Úplnost údajů (0 až 5)', featYRecords: 'Počet záznamů',
            featThCat: 'Kategorie', featCats: ['A: katalog uvádí vysvětlení', 'B: málo údajů (úplnost 0 nebo 1)', 'C: ostatní'],
            featHDecade: 'Podíl záznamů s aspoň jedním znakem podle desetiletí', featYDecade: 'Podíl záznamů se znakem',
            featCaveat: '<strong>Omezení:</strong> hledají se slova, takže záznam „žádný radar“ dostane znak radaru stejně jako záznam s radarovým sledováním. Popisy jsou krátké (polovina má do 110 znaků) a anglické, česká slova se hledají jen okrajově. Starší katalogové záznamy vybírali badatelé, proto mají znaků víc než hlášení z internetu.',
            featMethod: '<strong>Metoda:</strong> úplnost údajů je součet pěti bodů: čas pozorování, tvar, trvání, popis aspoň 60 znaků, barva nebo zvuk. Kategorie A = katalog uvádí vysvětlení, B = úplnost 0 nebo 1, C = ostatní. Znaky se hledají v popisu bez strojových polí (Type, Source a dalších).',
            rtSecWave: 'Vlny hlášení',
            waveMinLabel: 'Nejmenší počet hlášení pohromadě:', waveKmLabel: 'Vzdálenost mezi hlášeními nejvýš:', waveDaysLabel: 'Odstup mezi hlášeními nejvýš:', waveD1: '1 den', waveD2: '2 dny', waveD7: '7 dnů',
            waveRun: 'Najít vlny hlášení', rtStatusWaves: 'Hledám vlny hlášení…',
            waveTitle: 'Vlny hlášení',
            waveIntro: function (m, km, d) { return 'Vlna je skupina hlášení, ve které má každé jádrové hlášení aspoň ' + m + ' hlášení do ' + km + ' km a ' + d + (d === 1 ? ' dne' : ' dnů') + ' (včetně sebe). Hledá se v aktuálním výběru, duplicitní záznamy se nepočítají.'; },
            waveCardN: 'vln', waveCardReports: 'hlášení ve vlnách', waveCardShare: 'podíl hlášení ve vlnách', waveNone: 'S tímto nastavením se žádná vlna nenašla.',
            waveHChart: 'Počet vln podle roku začátku', waveXAxis: 'Rok', waveYAxis: 'Počet vln',
            waveHTable: function (a, b) { return a < b ? 'Největších ' + a + ' vln z ' + b + ' (všechny jsou v CSV)' : 'Nalezené vlny'; },
            waveThPlace: 'Nejčastější místo', waveThFrom: 'Začátek', waveThDays: 'Dnů', waveThN: 'Hlášení', waveThRadius: 'Poloměr', waveThRatio: 'Proti obvyklému počtu', waveShow: 'Ukázat na mapě', wavePlay: 'Přehrát', waveNoBase: 'jinak žádná hlášení',
            waveLegend: 'Zobrazena vlna', waveClear: 'Zrušit',
            waveCaveat: '<strong>Omezení:</strong> vlna hlášení nemusí být vlna jevů. Vyvolá ji i jasný meteor, start rakety, ohňostroj nebo zpráva v médiích, po které lidé hlásí víc. Vlna se může řetězit: sousední hlášení na sebe navazují a celek je pak větší než zvolená vzdálenost.',
            waveMethod: '<strong>Metoda:</strong> shlukování ST-DBSCAN podle vzdálenosti a dne hlášení. Sloupec „proti obvyklému počtu“ dělí počet hlášení v okruhu vlny počtem, který ve stejném okruhu připadá na stejně dlouhé období v roce před vlnou a v roce po ní.',
            // --- polární záře ---
            rtSecAurora: 'Polární záře',
            auroraLabel: 'Hlášení podle polární záře:', auroraOnly: 'Jen hlášení, kdy mohla být vidět polární záře', auroraHide: 'Skrýt hlášení, kdy mohla být vidět polární záře', auroraRun: 'Polární záře a Kp',
            popAurora: 'Polární záře', popAuroraText: function (kp, ml) { return 'v tu dobu mohla být z místa vidět (Kp ' + kp + ', geomagnetická šířka ' + ml + '°)'; },
            auroraTitle: 'Polární záře a geomagnetická aktivita',
            auroraIntro: 'Nástroj pro každé hlášení se známým časem zjistí, zda v tu chvíli byla tma a zda místo leželo v dosahu polární záře při tehdejším indexu Kp. Počítá se z aktuálního výběru.',
            auroraFilterOn: 'Filtr podle polární záře je zapnutý, takže výsledek je jím zkreslený.',
            auroraCardN: 'hlášení se známým časem a Kp', auroraCardAu: 'mohla být vidět polární záře', auroraCardStorm: 'z hlášení při bouři (Kp od 5)',
            auroraHChart: 'Podíl hlášení, při kterých mohla být vidět polární záře', auroraYAxis: 'Podíl hlášení', auroraThKp: 'Index Kp', auroraThN: 'Hlášení', auroraThDark: 'Z toho za tmy', auroraThAu: 'Mohla být vidět záře',
            auroraBands: ['Kp 0 až 2 (klid)', 'Kp 3 až 4 (neklid)', 'Kp 5 až 6 (bouře)', 'Kp 7 až 9 (silná bouře)'],
            auroraUnknown: function (n) { return 'Bez známého času nebo před rokem 1932 (bez Kp): ' + n + ' hlášení.'; },
            auroraCaveat: '<strong>Omezení:</strong> „mohla být vidět“ neznamená, že vidět byla (oblačnost, světla měst, Měsíc), ani že hlášení popisuje polární záři. Je to horní odhad. Geomagnetická šířka je dipólové přiblížení s přesností asi 1 až 2 stupně a Kp je průměr za tři hodiny pro celou Zemi.',
            auroraMethod: '<strong>Metoda:</strong> záře se počítá jako možná, když je Slunce aspoň 6° pod obzorem a geomagnetická šířka místa je nejvýš 4° pod hranicí, kam při daném Kp sahá záře v nadhlavníku (tabulka NOAA SWPC: Kp 0 = 66,5°, Kp 9 = 48,1°). Pro kontrolu souvislosti s Kp tato hlášení skryjte filtrem a spusťte rozbor v panelu Geomagnetická aktivita znovu.',
            srcKp: 'Index Kp: <a href="https://kp.gfz.de/en/" target="_blank" rel="noopener">GFZ Potsdam</a> (Matzka a kol. 2021, CC BY 4.0).',
            // --- sluneční erupce ---
            rtSecFlare: 'Sluneční erupce',
            flareLabel: 'Erupce od třídy:', flareM5: 'M5 a silnější', flareX1: 'X1 a silnější', flareX5: 'X5 a silnější', flareRun: 'Hlášení kolem slunečních erupcí', rtStatusFlares: 'Načítám seznam slunečních erupcí…',
            flareTitle: 'Hlášení kolem slunečních erupcí',
            flareIntro: function (cls) { return 'Nástroj sečte hlášení po dnech kolem silných slunečních erupcí (od třídy ' + cls + ') a porovná je s běžnými dny u téže erupce. Počítá se z aktuálního výběru, bez ohledu na místo.'; },
            flareCardN: 'erupcí ve srovnání', flareCardTop: 'nejsilnější erupce', flareCardReports: 'hlášení do 30 dnů od erupce',
            flareHChart: 'Hlášení podle dne vůči erupci', flareXAxis: 'Dny od erupce',
            flareWindows: ['3 dny před erupcí (kontrola)', 'Den erupce', '1 až 3 dny po erupci'],
            flareGroups: ['Do 3 dnů od erupce', 'Srovnávací dny', 'Nepoužité dny'],
            flareCaveat: '<strong>Omezení:</strong> rentgenové záření erupce zasáhne jen denní stranu Země a samo vidět není. Oblak částic dorazí za 1 až 3 dny a může vyvolat polární záři; tu přímo sleduje nástroj Polární záře. Silné erupce přicházejí ve skupinách a hlavně v letech slunečního maxima. Okno „3 dny před erupcí“ je kontrola: erupce v něm působit nemůže.',
            flareMethod: function (base, lag, gap) { return '<strong>Metoda:</strong> pro každou erupci se hlášení sečtou po dnech od −' + lag + ' do +' + lag + '. Srovnávací dny jsou od erupce aspoň ' + base + ' dnů. Z erupcí bližších než ' + gap + ' dnů se bere jen nejsilnější. Interval vychází z náhodného výběru erupcí s vracením. Třídy ze starších družic (před GOES-16) jsou přepočtené na dnešní stupnici dělením 0,7, takže vyjdou vyšší než v dobových přehledech.'; },
            srcFlare: function (d) { return 'Erupce: NOAA NCEI a NOAA SWPC (volné dílo), stav k ' + d + '.'; },
            srcLaunch: 'Starty raket: GCAT (J. McDowell, <a href="https://planet4589.org/space/gcat" target="_blank" rel="noopener">planet4589.org/space/gcat</a>), licence CC BY 4.0.'
        },
        en: {
            menuResearchTools: '🔬 Research tools',
            rtTitle: '🔬 Research tools',
            rtIntro: 'Filters and analyses that help separate ordinary explanations from the rest. They combine with the other map filters.',
            rtSecSource: 'Source and explanation',
            rtSrcLabel: 'Record source:', rtSrcAll: '-- All sources --', rtSrcNone: 'No source given (direct NUFORC reports)', rtSrcOther: 'Other minor sources',
            rtExplLabel: 'Explanation given in the catalogue:', rtExplAll: '-- Any --', rtExplUn: 'Unexplained only', rtExplAny: 'Explained only',
            rtExpl_meteor: 'Meteor, bolide', rtExpl_aircraft: 'Aircraft, helicopter', rtExpl_balloon: 'Balloon', rtExpl_astro: 'Star, planet, Moon',
            rtExpl_space: 'Satellite, rocket, space debris', rtExpl_hoax: 'Hoax, misperception', rtExpl_other: 'Other explanation',
            rtColorLabel: 'Colour points by:', rtColorNone: '-- No colouring --', rtColorSource: 'Record source', rtColorExpl: 'Explanation',
            rtSecSun: 'Sun and time of day',
            rtSunLabel: 'Show only sightings:', rtSunAll: '-- At any time --', rtSunDay: 'In daylight (Sun above the horizon)', rtSunTwilight: 'In twilight (Sun 0° to 18° below the horizon)',
            rtSunNight: 'At night (Sun more than 18° below the horizon)', rtSunAfter2: 'Within 2 hours after sunset', rtSunNoTime: 'With no time given',
            rtSunRun: 'Time of day and Sun analysis',
            rtSecLaunch: 'Rocket launches and Starlink',
            rtLaunchLabel: 'Probable launch and Starlink sightings:', rtLaunchAll: '-- Any --', rtLaunchHide: 'Hide', rtLaunchStarlink: 'Only Starlink “train” descriptions', rtLaunchOnly: 'Only possible rocket launch sightings',
            rtLaunchRun: 'Test: reports after Starlink launches',
            rtSecEvents: 'Cultural and media events',
            rtEventsShow: 'Show event markers in charts',
            rtEventsList: 'List of events',
            rtTests: function (n) { return 'Significance tests in this session: ' + n; },
            rtStatusSun: 'Computing the Sun position for all sightings…', rtStatusLaunch: 'Loading the rocket launch list…', rtStatusFlags: 'Looking for launch sightings…',
            rtStatusErr: 'The data could not be loaded. Please try again.', rtStatusNoData: 'The sightings database is still loading.',
            rtClose: 'Close', rtCsv: 'Download CSV',
            rtPopSource: 'Source:', rtPopType: 'type', rtPopSound: 'sound', rtPopColor: 'colour', rtPopExpl: 'catalogue explanation:',
            rtPopSun: 'Sun', rtPopAfter: function (h) { return h >= 0 ? fmt(h, 1) + ' h after sunset' : fmt(-h, 1) + ' h before sunset'; },
            rtPopTz: ['', 'time converted by time zone', 'time estimated from longitude'],
            rtPopLaunch: 'Possible launch sighting:', rtPopLaunchDt: function (m) { return m >= 0 ? m + ' min after launch' : (-m) + ' min before launch'; },
            rtPopTrain: 'The description matches a Starlink satellite “train”', rtPopTrainDays: function (d) { return d === 0 ? 'launch on the same day' : d + ' d after the last launch'; },
            rtSunClasses: ['Day', 'Civil twilight', 'Nautical twilight', 'Astronomical twilight', 'Night'],
            rtLegSource: ['Direct NUFORC reports', 'NUFORC via the catalogue', 'Other sources'], rtLegExpl: ['Unexplained', 'Explained in the catalogue'],
            rtLegTitleSource: 'Source:', rtLegTitleExpl: 'Explanation:',
            sunTitle: 'Time of day and the Sun',
            sunCardN: 'sightings with a time given', sunCardNo: 'without time (not counted)', sunCardDark: 'in twilight or at night', sunCardAfter: 'within 2 hours after sunset', sunCardTz: 'time converted exactly by zone',
            sunHours: 'Number of sightings by local hour', sunClassChart: 'Share of sightings by Sun altitude', sunAfterChart: 'Sightings by time since sunset',
            sunObs: 'Share of sightings (%)', sunExp: 'Share of this period in the length of the day (%)',
            sunAfterX: 'hours since sunset (negative = before sunset)', sunCount: 'Number of sightings',
            sunThClass: 'Period', sunThN: 'Sightings', sunThObs: 'Share of sightings', sunThExp: 'Share of the day', sunThRatio: 'Ratio',
            sunNote: '<strong>How to read it:</strong> the “Share of the day” column says what percentage of the 24 hours the period takes at the places and dates of the sightings. A ratio above 1 means the period gets more reports than its length alone would give.',
            sunCaveat: '<strong>Mind the obvious explanation:</strong> people are awake and outdoors in the evening and asleep after midnight. An excess of reports shortly after sunset therefore proves nothing unusual by itself. That is also when satellites, Venus and rocket launch plumes are best seen. Times in the database are local and often rounded to whole hours.',
            sunNoData: 'There is no sighting with a time given in the selection.',
            slTitle: 'Reports after Starlink launches',
            slIntro: function (a, b) { return 'Period examined: ' + a + ' to ' + b + '. Days of interest: the day of a Starlink launch and the three following days, when the freshly deployed satellites are seen as a row of lights.'; },
            slAll: 'All reports in the selection', slTrain: 'Only reports describing a row of lights',
            slYearChart: 'Share of reports describing a row of lights, by year', slYearY: 'Share of reports (%)',
            slThYear: 'Year', slThN: 'Reports', slThTrain: 'Describing a row of lights', slThShare: 'Share',
            slNote: '<strong>How to read it:</strong> the chart shows what percentage of reports in each year describe a row of lights flying one after another. The years before 2019 show how often such a description arises without Starlink.',
            slCaveat: '<strong>Limitations:</strong> since 2022 Starlink has launched so often that most of the calendar falls into the days of interest. The test then has few comparison days and loses sensitivity. The description is found by keywords in English and Czech texts, which are also truncated in the database.',
            slNoData: 'There is no report since 24 May 2019 in the selection.',
            tObserved: 'reports on the days of interest', tExpected: 'expected under independence', tRatio: 'observed / expected', tNull: '95% of random outcomes', tP: 'p-value', tN: 'reports in the test',
            vMore: 'There are significantly more reports on the days of interest than chance would give', vLess: 'There are significantly fewer reports on the days of interest than chance would give',
            vNone: 'The difference from expectation is within chance.', vWeak: 'There is too little data in the selection for a reliable conclusion.',
            tMethod: '<strong>Method:</strong> the number of reports on the days of interest is compared with the expectation inside every calendar month. In each month the days of interest are shifted by a random number of whole days, 5000 times. This removes the long-term growth in reporting and the seasons, and a single mass-sighting night cannot produce significance alone.',
            tMulti: function (n) { return '<strong>Multiple testing:</strong> this is test no. ' + n + ' in this session. At the 0.05 level about one test in twenty comes out “significant” by chance alone. State your hypothesis in advance.'; },
            // --- population ---
            rtSecPop: 'Population',
            rtGridLabel: 'Grid over the map:', rtGridOff: '-- Off --', rtGridCount: 'Number of reports per cell', rtGridRate: 'Reports per 100,000 inhabitants',
            rtGridMinLabel: 'Rate only for cells with at least this many inhabitants:',
            rtGridInfo: function (inGrid, out, size) { return 'Cell ' + fmt(size, 1) + '°. ' + fmt(inGrid, 0) + ' reports in the grid, ' + fmt(out, 0) + ' outside inhabited places.'; },
            rtRatesRun: 'Ranking per 100,000 inhabitants', rtMtnRun: 'Mountains: comparison with population',
            rtStatusPop: 'Loading the population grid…', rtStatusMtn: 'Finding which reports lie in mountain ranges…',
            legGridRate: 'Reports per 100,000 inhabitants (scale follows the view)', legGridCount: 'Number of reports per cell (scale follows the view)', legGridLow: 'few inhabitants',
            popMil: 'M',
            gpTitle: function (size) { return 'Cell ' + fmt(size, 1) + '° × ' + fmt(size, 1) + '°'; },
            gpReports: 'Reports:', gpPop: 'Inhabitants at the time of the reports:', gpRate: 'Per 100,000 inhabitants:', gpCi: '95% interval',
            gpLow: 'Few people live in this cell, so a per-capita rate would be unreliable.',
            rateTitle: 'Reports per 100,000 inhabitants',
            rateCardN: 'reports in the selection', rateCardKnown: 'of which with a known country', rateCardYears: 'years of the reports',
            rateNote: '<strong>How to read it:</strong> the number of reports in the current selection is divided by the number of inhabitants. The figure covers the whole displayed period, not one year.',
            rateHCountries: function (n) { return 'Countries (at least 1 million inhabitants and ' + n + ' reports)'; },
            rateHUs: 'US states', rateHCa: 'Provinces and territories of Canada', rateHAu: 'States and territories of Australia',
            rateTable: function (n) { return 'Table (' + n + ' rows)'; },
            rateNone: 'No country in the selection has enough reports.',
            rateThName: 'Area', rateThN: 'Reports', rateThPop: 'Inhabitants', rateThRate: 'Per 100,000 inhabitants', rateThCi: '95% interval',
            rateCaveat: '<strong>Limitations:</strong> differences between countries mostly show where reports are collected. The database is built on US sources, which is why the USA and Canada lead. Comparisons within one country are more reliable than between countries.',
            rateMethod: '<strong>Method:</strong> the population is weighted by the years the selected reports come from. The interval is a 95% Poisson interval for the number of reports. Reports are assigned to an area by the value in the record. Washington, D.C. is not ranked because it is smaller than a cell of the population grid.',
            mtnTitle: 'Mountains: reports against population',
            mtnIntro: 'Few people live in mountains, so a plain count of reports says nothing. This tool compares the share of reports in mountain ranges with the share of inhabitants who live there. It uses the current selection.',
            mtnHCountry: 'Comparison within countries',
            mtnNoteCountry: 'Expectation: within each country, reports are distributed like its inhabitants.',
            mtnHLocal: function (d) { return 'Comparison with the nearby surroundings (' + d + '° × ' + d + '° squares)'; },
            mtnNoteLocal: function (d) { return 'Expectation: reports are distributed like inhabitants within each ' + d + '° × ' + d + '° square. This compares mountain towns with their nearest surroundings and removes differences between regions.'; },
            mtnN: 'reports compared', mtnObs: 'reports in mountains', mtnExp: 'expected from population', mtnCi: '95% interval of the ratio',
            mvMore: 'There are more reports in mountains than the population would give', mvLess: 'There are fewer reports in mountains than the population would give',
            mvNone: 'The difference from the population-based expectation is within the uncertainty.',
            mtnHGroups: 'By country', mtnGroups: ['Whole selection', 'USA', 'Canada', 'Other countries'],
            mtnThGroup: 'Group', mtnThObs: 'Share of reports in mountains', mtnThExp: 'Share of inhabitants in mountains', mtnThRatio: 'Ratio (95% interval)',
            mtnThLocal: function (d) { return 'Ratio against ' + d + '° surroundings'; },
            mtnOutside: function (n) { return fmt(n, 0) + ' reports were left out (place with no inhabitants or no year).'; },
            mtnCaveat: '<strong>Limitations:</strong> a report is usually located at the centre of a town, not at the observer. Mountain range outlines are coarse, and cities at the foot of a range (Denver, Salt Lake City) may fall inside or outside. Reports are also filed by visitors who do not live in the mountains. Mountains also have darker skies and a wider view. A higher ratio therefore does not by itself mean more phenomena.',
            mtnMethod: '<strong>Method:</strong> the share of inhabitants in mountains is computed from a grid with a step of about 9 km and from the population in the year of each report. Uncertainty of the ratio: 0.5° grid cells are resampled with replacement 1000 times, so a cluster of reports from one city does not narrow the interval.',
            srcPop: 'Population: HYDE 3.2.1 (Klein Goldewijk et al. 2017, <a href="https://doi.org/10.17026/dans-25g-gez3" target="_blank" rel="noopener">doi:10.17026/dans-25g-gez3</a>), CC BY licence. Years 1940 to 2017; later reports use the year 2017. Mountain range and administrative boundaries: Natural Earth (public domain).',
            // --- night lights ---
            rtLightLabel: 'Night lights at the sighting location:', rtLightAll: '-- Any --', rtLight0: 'Dark (no artificial light)', rtLight1: 'Weak (countryside, small towns)',
            rtLight2: 'Medium (towns, suburbs)', rtLight3: 'Strong (large cities)',
            rtLightRun: 'Night lights: comparison with population', rtStatusLight: 'Loading the night-light data…',
            rtLightNames: ['dark', 'weak', 'medium', 'strong'], rtLightLong: ['Dark (no artificial light)', 'Weak (countryside, small towns)', 'Medium (towns, suburbs)', 'Strong (large cities)'],
            rtPopLight: 'Night lights at the location:', rtPopLightSrc: function (y) { return 'satellite data ' + y; },
            lightTitle: 'Night lights: reports against population',
            lightIntro: 'Where there is more artificial light the sky is harder to see, but more people live there. This tool compares the share of reports from places with different levels of night lighting with the share of inhabitants living in such places. It uses the current selection and works within each country separately.',
            lightCardYear: 'year of the satellite data', lightHChart: 'Share of reports and share of inhabitants by night lighting',
            lightThClass: 'Night lights', lightThObs: 'Share of reports', lightThExp: 'Share of inhabitants', lightThVerdict: 'Against population', lightThUs: 'Ratio for the USA only',
            lvMore: 'more reports', lvLess: 'fewer reports', lvNone: 'within the uncertainty', lvWeak: 'too little data',
            lightCaveat: '<strong>Limitations:</strong> the satellite measures light emitted upwards, not sky brightness, and the 2013 map is used for all years. Older reports are therefore judged by later lighting. A report is usually located at the centre of a town, where lighting is strongest, which shifts reports towards brighter classes. The atlas of night-sky brightness (Falchi et al. 2016) would be more accurate, but it is available for non-commercial use only.',
            lightMethod: '<strong>Method:</strong> the level is the mean DN value in a cell about 9 km across (dark below 8, weak 8 to 30, medium 30 to 55, strong from 55; scale 0 to 63). The share of inhabitants at each level comes from the population grid for 2017. Uncertainty of the ratio: 0.5° grid cells are resampled with replacement 1000 times.',
            srcLight: 'Night lights: Li, Zhou, Zhao, Zhao, Harmonization of DMSP and VIIRS nighttime light data (<a href="https://doi.org/10.6084/m9.figshare.9828827" target="_blank" rel="noopener">doi:10.6084/m9.figshare.9828827</a>), CC BY 4.0 licence.',
            // --- distance profiles ---
            rtSecNear: 'Distance from objects',
            nearLayerLabel: 'Layer:', nearShow: 'Show the layer objects on the map', nearFilterLabel: 'Show only sightings at a distance of:', nearRun: 'Distance profile of the layer',
            nearName_airports: 'Large airports', nearName_nuclear: 'Nuclear facilities', nearName_military: 'Military areas (USA only)', nearName_faults: 'Active tectonic faults', nearName_coast: 'Sea coast', nearName_power: 'Large power plants (1000 MW and more)',
            nearNames: { airports: 'Large airports', nuclear: 'Nuclear facilities', military: 'US military areas', faults: 'Active tectonic faults', coast: 'Sea coast', power: 'Large power plants' },
            nearBand_1: 'Up to 25 km', nearBand_2: '25 to 50 km', nearBand_3: '50 to 100 km', nearBand_4: '100 to 200 km', nearBand_0: 'More than 200 km',
            nearBands: ['more than 200 km', 'up to 25 km', '25–50 km', '50–100 km', '100–200 km'],
            rtStatusNear: 'Loading the layer…',
            nearTitle: 'Distance profile',
            nearIntro: 'This tool splits reports by distance from the nearest object of the layer and compares them with how many people live in each band. It uses the current selection and works within each country separately.',
            nearUsOnly: 'This layer covers the USA only, so only US reports are counted.',
            nearCardObjects: 'objects in the layer', nearHChart: 'Share of reports and share of inhabitants by distance', nearThBand: 'Distance from the nearest object', nearThLocal: function (d) { return 'Ratio within ' + d + '° surroundings'; },
            nearMethodLocal: function (d) { return 'The "surroundings" column compares only within squares of ' + d + '° × ' + d + '° (about ' + (d * 111) + ' km). This removes differences between regions, for example between the west and east of the USA.'; },
            nearCaveat: '<strong>Limitations:</strong> a report is usually located at the centre of a town and the bands are set on a grid with a step of about 9 km, so band limits are accurate to a few kilometres. The layer shows one state, not the time of each report. Proximity proves nothing by itself.',
            nearNote_airports: 'Near airports there are more aircraft in the sky and more people looking up.',
            nearNote_nuclear: 'Power plants are those operating around 2020. Weapons and test facilities are a selection of 42 well-known sites, not a complete list.',
            nearNote_military: 'Areas of 1 km² and larger are included. There is more military air traffic near bases.',
            nearNote_faults: 'In the USA most known active faults lie in the west, where reports per inhabitant are higher for other reasons too.',
            nearNote_coast: 'The coast is the sea coast, without large lakes. It is not drawn on the map; it is visible in the base map. By the sea there is an open view to the horizon and more ship and air traffic.',
            nearNote_power: 'Power plants of all kinds with a capacity of 1000 MW or more are included, as of about 2020. Large power plants stand near large cities and near water.',
            nearSrc_coast: 'Coast: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a> 1:50m (public domain).',
            nearSrc_power: 'Power plants: <a href="https://github.com/wri/global-power-plant-database" target="_blank" rel="noopener">WRI Global Power Plant Database</a> (CC BY 4.0).',
            nearMethod: '<strong>Method:</strong> reports and inhabitants are assigned to bands the same way, by the centre of a cell about 9 km across. The expected share is the share of the country\'s inhabitants living in the band in the year of each report. Uncertainty of the ratio: 0.5° grid cells are resampled with replacement 1000 times.',
            nearSrc_airports: 'Airports: <a href="https://ourairports.com/data/" target="_blank" rel="noopener">OurAirports</a>, large airports (public domain).',
            nearSrc_nuclear: 'Nuclear power plants: <a href="https://github.com/wri/global-power-plant-database" target="_blank" rel="noopener">WRI Global Power Plant Database</a> (CC BY 4.0). Other facilities: own list, coordinates from Wikipedia.',
            nearSrc_military: 'Military areas: US Census Bureau, TIGER/Line 2024 (public domain).',
            nearSrc_faults: 'Faults: <a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener">GEM Global Active Faults</a> (Styron and Pagani 2020), CC BY-SA 4.0 licence.',
            // --- earthquakes ---
            rtSecQuake: 'Earthquakes',
            quakeMagLabel: 'Earthquake strength:', quakeMag45: 'Magnitude 4.5 and above (North America only)', quakeMag55: 'Magnitude 5.5 and above (North America only)', quakeMag60: 'Magnitude 6.0 and above (worldwide)', quakeMag70: 'Magnitude 7.0 and above (worldwide)',
            quakeKmLabel: 'Radius around the epicentre:', quakeFilterLabel: 'Show only sightings:', quakeFAfter: 'On the day of an earthquake or up to 3 days after it', quakeFBefore: '1 to 3 days before an earthquake',
            quakeRun: 'Reports around earthquakes', rtStatusQuakes: 'Loading earthquakes…',
            quakePopup: 'Earthquake nearby',
            quakePopupText: function (m, km, lag) { return 'magnitude ' + m + ', ' + km + ' km, ' + (lag === 0 ? 'on the same day' : (lag > 0 ? lag + (lag === 1 ? ' day' : ' days') + ' before the sighting' : (-lag) + (lag === -1 ? ' day' : ' days') + ' after the sighting')); },
            quakeTitle: 'Reports around earthquakes',
            quakeIntro: function (m, km) { return 'This tool takes earthquakes of magnitude ' + m + ' or more and, for each one, counts reports within ' + km + ' km of the epicentre by day, from 30 days before the quake to 30 days after it. It uses the current selection.'; },
            quakeBoxOnly: 'Quakes weaker than 6.0 are in the data for North America only.',
            quakeFilterOn: 'The earthquake filter is on, so the result is biased by it. Turn it off for a clean result.',
            quakeCardN: 'main shocks', quakeCardAny: 'quakes with a report in the radius', quakeCardReports: 'reports in the radius and 61 days',
            quakeHChart: 'Number of reports by day relative to the earthquake', quakeXAxis: 'Days from the earthquake (0 = day of the quake)', quakeYAxis: 'Number of reports',
            quakeGroups: ['3 days before the quake to 3 days after it', 'Comparison days', 'Days not counted'],
            quakeWindows: ['1 to 3 days before the quake', 'Day of the quake', '1 to 3 days after the quake'],
            quakeThWin: 'Period', quakeThObs: 'Reports', quakeThExp: 'Expected', quakeThVerdict: 'Against comparison days',
            quakeCaveat: '<strong>Limitations:</strong> the report date is in local time and the quake date in universal time, so they can differ by one day. After a strong quake people watch their surroundings more and report ordinary things too, so a higher count after a quake does not yet mean a link with the phenomenon itself. A few mass sightings from one night can shift the result, which is why the interval is wide.',
            quakeMethod: function (b, l) { return '<strong>Method:</strong> the mean daily number of reports in the period is divided by the mean of the comparison days, which are ' + b + ' to ' + l + ' days from the quake on both sides. The comparison is made at the same place and in the same weeks, so neither the growth of reports over time nor population density affects the result. Aftershocks and foreshocks are left out: only the strongest quake within 100 km and 30 days stays. Uncertainty: quakes are resampled with replacement 1000 times.'; },
            srcQuake: function (d) { return 'Earthquakes: <a href="https://earthquake.usgs.gov/earthquakes/search/" target="_blank" rel="noopener">USGS catalogue (ComCat)</a>, public domain, since 1960. As of ' + d + '.'; },
            // --- record quality, duplicates, waves ---
            rtSecQuality: 'Record quality and duplicates',
            dupLabel: 'Duplicate records:', dupAll: 'Show all records including duplicates', dupOnce: 'Count each report once (default)', dupMulti: 'Only cases found in several archives', dupHidden: 'Only records hidden when counting once',
            dupRun: 'Duplicate audit', rtStatusDups: 'Looking for duplicate records…',
            infoLabel: 'Completeness of data:', info2: 'At least 2 of 5', info3: 'At least 3 of 5', info4: 'At least 4 of 5', info5: 'All 5',
            featLabel: 'Features in the description:', featAny: 'At least one feature', featTwo: 'At least two features', featRun: 'Overview of completeness and features',
            feat_close: 'Close or on the ground', feat_beings: 'Beings', feat_effects: 'Physical effects or traces', feat_record: 'Radar, photo or video', feat_witness: 'Pilot, police, military, several witnesses', feat_motion: 'Unusual motion', feat_structure: 'Structure (windows, dome, metal)', feat_silent: 'No sound', feat_nowings: 'No wings or visible propulsion', feat_transmedium: 'Entering or leaving water', feat_vanish: 'Sudden disappearance',
            featObs2: 'At least 2 of the "5 Observables"', featCardObs: 'have at least 2 of the "5 Observables"',
            featObsNote: 'The "5 Observables" here are the features unusual motion, no sound, no wings or propulsion, water and sudden disappearance.',
            featNames: ['close or on the ground', 'beings', 'physical effects or traces', 'radar, photo or video', 'pilot, police, military or several witnesses', 'unusual motion', 'structure (windows, dome, metal)', 'no sound', 'no wings or visible propulsion', 'entering or leaving water', 'sudden disappearance'],
            popInfo: 'Completeness of data', popInfoText: function (n, c) { return n + ' of 5, category ' + c; }, popFeat: 'In the description', popDup: 'Duplicates',
            popDupSame: 'second record of the same report (hidden when counting once)',
            popDupMulti: function (n, hidden) { return 'the case is in ' + n + ' archives' + (hidden ? ' (hidden when counting once)' : ''); },
            dupTitle: 'Duplicate audit',
            dupIntro: 'The database is put together from several archives and some reports are in it more than once. The audit uses the whole database regardless of filters.',
            dupCardAll: 'records in total', dupCardOnce: 'when counting once', dupCardShare: 'of records are extra',
            dupThKind: 'Kind', dupThN: 'Records', dupThShare: 'Share',
            dupKindSame: 'Second record of the same report in one archive (hidden)', dupKindCross: 'Same case from another archive (hidden)', dupKindMulti: 'Shown records of cases found in several archives',
            dupHChart: 'Records by decade', dupXAxis: 'Decade', dupSeries: ['Kept', 'Second record in the same archive', 'Same case from another archive'],
            dupHGroups: 'Cases by number of archives', dupThArchN: 'Number of archives', dupThCases: 'Cases', dupArchCounts: ['2 archives', '3 archives', '4 archives', '5 or more archives'],
            dupHTop: 'Archives that overlap with others most often', dupThArch: 'Archive', dupThRecords: 'Records in shared cases',
            dupCaveat: '<strong>Limitations:</strong> a match is recognised only by day, place and time. Two different sightings from the same town and evening can be joined into one case, and the same case with a different date or place stays split. Several archives for one case do not mean independent confirmation; catalogues often copy from each other.',
            dupMethod: '<strong>Method:</strong> a second record = same archive, same day and minute, within 10 km, once with full text and once as a catalogue record, both texts starting the same or the catalogue text missing. The catalogue source UFOReportCtr is the NUFORC archive. The same case in several archives = same day, within 10 km, times at most 90 minutes apart or time missing. When counting once, the records of the archive with the most records for the case are kept.',
            featTitle: 'Completeness of data and features in the description',
            featIntro: 'The overview uses the current selection. Features are keywords found in the description, not an assessment of the case.',
            featCardAny: 'have at least one feature', featCardTwo: 'have at least two features', featThName: 'Feature in the description', featHInfo: 'Records by completeness of data', featXInfo: 'Completeness of data (0 to 5)', featYRecords: 'Number of records',
            featThCat: 'Category', featCats: ['A: the catalogue gives an explanation', 'B: little data (completeness 0 or 1)', 'C: the rest'],
            featHDecade: 'Share of records with at least one feature by decade', featYDecade: 'Share of records with a feature',
            featCaveat: '<strong>Limitations:</strong> words are searched for, so a record saying "no radar" gets the radar feature just like a record with radar tracking. Descriptions are short (half have up to 110 characters) and in English; Czech words are searched only marginally. Older catalogue records were selected by researchers, so they carry more features than reports from the internet.',
            featMethod: '<strong>Method:</strong> completeness of data is the sum of five points: time of the sighting, shape, duration, a description of at least 60 characters, colour or sound. Category A = the catalogue gives an explanation, B = completeness 0 or 1, C = the rest. Features are searched in the description without the machine fields (Type, Source and others).',
            rtSecWave: 'Waves of reports',
            waveMinLabel: 'Smallest number of reports together:', waveKmLabel: 'Distance between reports at most:', waveDaysLabel: 'Gap between reports at most:', waveD1: '1 day', waveD2: '2 days', waveD7: '7 days',
            waveRun: 'Find waves of reports', rtStatusWaves: 'Looking for waves of reports…',
            waveTitle: 'Waves of reports',
            waveIntro: function (m, km, d) { return 'A wave is a group of reports in which every core report has at least ' + m + ' reports within ' + km + ' km and ' + d + (d === 1 ? ' day' : ' days') + ' (itself included). The search uses the current selection; duplicate records are not counted.'; },
            waveCardN: 'waves', waveCardReports: 'reports in waves', waveCardShare: 'share of reports in waves', waveNone: 'No wave was found with these settings.',
            waveHChart: 'Number of waves by starting year', waveXAxis: 'Year', waveYAxis: 'Number of waves',
            waveHTable: function (a, b) { return a < b ? 'The ' + a + ' largest waves of ' + b + ' (all are in the CSV)' : 'Waves found'; },
            waveThPlace: 'Most frequent place', waveThFrom: 'Start', waveThDays: 'Days', waveThN: 'Reports', waveThRadius: 'Radius', waveThRatio: 'Against the usual number', waveShow: 'Show on the map', wavePlay: 'Play', waveNoBase: 'no other reports',
            waveLegend: 'Wave shown', waveClear: 'Cancel',
            waveCaveat: '<strong>Limitations:</strong> a wave of reports need not be a wave of phenomena. A bright meteor, a rocket launch, fireworks or a media story that makes people report more will cause one too. A wave can chain: neighbouring reports follow on from each other and the whole is then larger than the chosen distance.',
            waveMethod: '<strong>Method:</strong> ST-DBSCAN clustering by distance and day of the report. The column "against the usual number" divides the number of reports within the radius of the wave by the number that falls on an equally long period in the same radius in the year before the wave and the year after it.',
            // --- aurora ---
            rtSecAurora: 'Aurora',
            auroraLabel: 'Reports by aurora:', auroraOnly: 'Only reports when an aurora could be seen', auroraHide: 'Hide reports when an aurora could be seen', auroraRun: 'Aurora and Kp',
            popAurora: 'Aurora', popAuroraText: function (kp, ml) { return 'it could be seen from the place at that time (Kp ' + kp + ', geomagnetic latitude ' + ml + '°)'; },
            auroraTitle: 'Aurora and geomagnetic activity',
            auroraIntro: 'For each report with a known time, this tool checks whether it was dark at that moment and whether the place lay within reach of the aurora at the Kp index of that time. It uses the current selection.',
            auroraFilterOn: 'The aurora filter is on, so the result is biased by it.',
            auroraCardN: 'reports with a known time and Kp', auroraCardAu: 'an aurora could be seen', auroraCardStorm: 'of reports during a storm (Kp 5 and above)',
            auroraHChart: 'Share of reports during which an aurora could be seen', auroraYAxis: 'Share of reports', auroraThKp: 'Kp index', auroraThN: 'Reports', auroraThDark: 'Of which in darkness', auroraThAu: 'Aurora could be seen',
            auroraBands: ['Kp 0 to 2 (quiet)', 'Kp 3 to 4 (unsettled)', 'Kp 5 to 6 (storm)', 'Kp 7 to 9 (strong storm)'],
            auroraUnknown: function (n) { return 'Without a known time or before 1932 (no Kp): ' + n + ' reports.'; },
            auroraCaveat: '<strong>Limitations:</strong> "could be seen" does not mean it was seen (clouds, city lights, the Moon), nor that the report describes an aurora. It is an upper estimate. Geomagnetic latitude is a dipole approximation accurate to about 1 to 2 degrees, and Kp is a three-hour average for the whole Earth.',
            auroraMethod: '<strong>Method:</strong> an aurora counts as possible when the Sun is at least 6° below the horizon and the geomagnetic latitude of the place is at most 4° below the limit reached by the overhead aurora at the given Kp (NOAA SWPC table: Kp 0 = 66.5°, Kp 9 = 48.1°). To check the link with Kp, hide these reports with the filter and run the analysis in the Geomagnetic activity panel again.',
            srcKp: 'Kp index: <a href="https://kp.gfz.de/en/" target="_blank" rel="noopener">GFZ Potsdam</a> (Matzka et al. 2021, CC BY 4.0).',
            // --- solar flares ---
            rtSecFlare: 'Solar flares',
            flareLabel: 'Flares of class:', flareM5: 'M5 and stronger', flareX1: 'X1 and stronger', flareX5: 'X5 and stronger', flareRun: 'Reports around solar flares', rtStatusFlares: 'Loading the list of solar flares…',
            flareTitle: 'Reports around solar flares',
            flareIntro: function (cls) { return 'The tool adds up reports by day around strong solar flares (class ' + cls + ' and above) and compares them with ordinary days around the same flare. It uses the current selection, regardless of place.'; },
            flareCardN: 'flares in the comparison', flareCardTop: 'strongest flare', flareCardReports: 'reports within 30 days of a flare',
            flareHChart: 'Reports by day relative to the flare', flareXAxis: 'Days from the flare',
            flareWindows: ['3 days before the flare (control)', 'Day of the flare', '1 to 3 days after the flare'],
            flareGroups: ['Within 3 days of the flare', 'Comparison days', 'Unused days'],
            flareCaveat: '<strong>Limitations:</strong> the X-rays of a flare reach only the daylight side of the Earth and cannot be seen. The cloud of particles arrives 1 to 3 days later and can cause an aurora; the Aurora tool follows that directly. Strong flares come in groups and mostly in the years of solar maximum. The window "3 days before the flare" is a control: the flare cannot act in it.',
            flareMethod: function (base, lag, gap) { return '<strong>Method:</strong> for each flare, reports are added up by day from −' + lag + ' to +' + lag + '. Comparison days are at least ' + base + ' days from the flare. Of flares closer than ' + gap + ' days, only the strongest is used. The interval comes from resampling flares with replacement. Classes from older satellites (before GOES-16) are converted to today\'s scale by dividing by 0.7, so they come out higher than in reports of the time.'; },
            srcFlare: function (d) { return 'Flares: NOAA NCEI and NOAA SWPC (public domain), as of ' + d + '.'; },
            srcLaunch: 'Rocket launches: GCAT (J. McDowell, <a href="https://planet4589.org/space/gcat" target="_blank" rel="noopener">planet4589.org/space/gcat</a>), licence CC BY 4.0.'
        }
    };

    function lang() { return (typeof currentLanguage !== 'undefined' && currentLanguage === 'en') ? 'en' : 'cs'; }
    function t(key) { return TXT[lang()][key]; }
    function esc(v) { return (typeof escapeHtml === 'function') ? escapeHtml(v) : String(v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
    function fmt(x, d) {
        if (x === null || x === undefined || x !== x) return '–';
        return Number(x).toLocaleString(lang() === 'cs' ? 'cs-CZ' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    }
    function $(id) { return document.getElementById(id); }

    try {
        if (typeof translations !== 'undefined') {
            ['cs', 'en'].forEach(function (lg) {
                Object.keys(TXT[lg]).forEach(function (k) { if (typeof TXT[lg][k] === 'string' && translations[lg]) translations[lg][k] = TXT[lg][k]; });
            });
        }
    } catch (e) { /* překlady nejsou kritické */ }

    // =========================================================================
    // 2. STAV A NAČÍTÁNÍ DAT
    // =========================================================================
    const state = {
        srcFilter: 'all', explFilter: 'all', sunFilter: 'all', launchFilter: 'all', colorBy: 'none', showEvents: true,
        topSources: null, topSet: null,
        sunReady: false, sunData: null, sunBusy: null,
        launches: null, launchBusy: null, flagsReady: false, flagsData: null,
        events: [], tests: 0, lastCsv: null, charts: [],
        pop: null, popBusy: null, gridMode: 'off', gridMinPop: 5000, gridGroup: null, gridRenderer: null, gridStats: null, gridTimer: null,
        mtnReady: false, mtnData: null, mtnBusy: null,
        light: null, lightBusy: null, lightFilter: 'all',
        near: {}, nearBusy: {}, nearId: 'airports', nearFilter: 'all', nearShow: false, nearGroup: null, nearRenderer: null,
        quakes: null, quakeBusy: null, quakeMag: 4.5, quakeKm: 100, quakeFilter: 'all', quakeSel: null,
        dups: null, dupBusy: null, dupData: null, dupFilter: DUP_DEFAULT, infoMin: 0, featFilter: 'all',
        kp: null, kpBusy: null, auroraFilter: 'all', flares: null, flareBusy: null, flareMag: 100,
        waveKm: 50, waveDays: 2, waveMin: 5, waveRun: 0, waveShow: null, waveInfo: null, waveList: null
    };

    function data() { return (typeof allData !== 'undefined' && allData && allData.length) ? allData : []; }
    function currentItems() {
        return (root.currentlyFilteredData && root.currentlyFilteredData.length) ? root.currentlyFilteredData : data();
    }
    function setStatus(text, isError) {
        const el = $('rt-status'); if (!el) return;
        el.textContent = text || ''; el.style.color = isError ? '#ff8a65' : '#ffeb3b';
    }
    function dayOf(item) {
        if (item._rd !== undefined) return item._rd;
        const p = RC.parseDt(item.dt);
        item._rd = p ? p.day : null;
        return item._rd;
    }

    // --- poloha Slunce pro všechna pozorování (jednou, ve Web Workeru) ---
    // Úloha ve Web Workeru; když Worker není k dispozici, spočítá se v hlavním vlákně (chvíli zadrhne stránku).
    function inWorker(task, input, compute) {
        return new Promise(function (resolve) {
            let done = false, worker = null, timer = null;
            const finish = function (res) { if (done) return; done = true; clearTimeout(timer); if (worker) worker.terminate(); resolve(res); };
            const fallback = function () { if (!done) finish(compute()); };
            try { worker = new Worker('research_worker.js?v=' + VERSION); } catch (e) { fallback(); return; }
            timer = setTimeout(fallback, 90000);
            worker.onmessage = function (e) { if (e.data && e.data.ok) finish(e.data.result); else fallback(); };
            worker.onerror = function () { fallback(); };
            worker.postMessage({ task: task, input: input });
        });
    }
    function sunInWorker(input) { return inWorker('sun', input, function () { return RC.sunBatch(input); }); }

    function ensureSun() {
        const all = data();
        if (!all.length) return Promise.reject(new Error('nodata'));
        if (state.sunReady && state.sunData === all) return Promise.resolve();
        if (state.sunBusy) return state.sunBusy;
        setStatus(t('rtStatusSun'));
        const n = all.length;
        const local = new Float64Array(n), lat = new Float32Array(n), lon = new Float32Array(n), zone = new Uint16Array(n);
        const zones = [''], zoneIdx = {};
        for (let i = 0; i < n; i++) {
            const it = all[i], p = RC.parseDt(it.dt);
            it._rd = p ? p.day : null;
            local[i] = (p && p.hasTime) ? Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) : NaN;
            lat[i] = it.lat; lon[i] = it.lon;
            const z = RC.zoneFor(it.country, it.state, it.lat, it.lon);
            if (z) { if (!zoneIdx[z]) zoneIdx[z] = zones.push(z) - 1; zone[i] = zoneIdx[z]; }
        }
        state.sunBusy = sunInWorker({ local: local, lat: lat, lon: lon, zone: zone, zones: zones }).then(function (res) {
            for (let i = 0; i < n; i++) {
                const it = all[i];
                it._ut = res.ut[i]; it._sa = res.alt[i]; it._ss = res.after[i]; it._tm = res.method[i];
            }
            state.sunReady = true; state.sunData = all; state.sunBusy = null; setStatus('');
        }, function (err) { state.sunBusy = null; setStatus(t('rtStatusErr'), true); throw err; });
        return state.sunBusy;
    }

    function ensureLaunches() {
        if (state.launches) return Promise.resolve(state.launches);
        if (state.launchBusy) return state.launchBusy;
        setStatus(t('rtStatusLaunch'));
        state.launchBusy = fetch('data/launches.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) { state.launches = RC.decodeLaunches(json); state.launchBusy = null; setStatus(''); return state.launches; })
            .catch(function (err) { state.launchBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: starty se nepodařilo načíst:', err); throw err; });
        return state.launchBusy;
    }

    // Příznaky u každého pozorování: bit 1 = popis "vláčku" Starlink, bit 2 = možné pozorování startu rakety
    function ensureFlags() {
        return Promise.all([ensureSun(), ensureLaunches()]).then(function () {
            const all = data();
            if (state.flagsReady && state.flagsData === all) return;
            setStatus(t('rtStatusFlags'));
            const L = state.launches;
            for (let i = 0; i < all.length; i++) {
                const it = all[i];
                let f = 0; it._li = -1;
                if (it._rd !== null && it._rd >= RC.STARLINK_FIRST_DAY && !(it._sa > -3) && RC.trainLike(it.comment)) f |= 1;
                if (it._ut === it._ut) { const li = RC.findLaunch(L, it._ut, it.lat, it.lon); if (li >= 0) { f |= 2; it._li = li; } }
                it._lf = f;
            }
            state.flagsReady = true; state.flagsData = all; setStatus('');
        });
    }

    function loadEvents() {
        return fetch('data/culture_events.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) {
                state.events = (json.events || []).map(function (e) {
                    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.date);
                    if (!p) return null;
                    const y = +p[1], day = RC.dayIndex(y, +p[2], +p[3]);
                    return { day: day, year: y, yearFrac: y + (day - RC.dayIndex(y, 1, 1)) / 365.25, cat: e.cat, approx: !!e.approx, short: e.short, title: e.title, date: e.date };
                }).filter(Boolean).sort(function (a, b) { return a.day - b.day; });
                renderEventList(); redrawCharts();
            })
            .catch(function (err) { console.warn('Badatelské nástroje: události se nepodařilo načíst:', err); });
    }

    // =========================================================================
    // 3. NAPOJENÍ NA MAPU (registr UAPLayers)
    // =========================================================================
    function sourceGroup(it) { return it.src ? (it.src === 'UFOReportCtr' ? 1 : 2) : 0; }

    function passesFilter(it) {
        const sf = state.srcFilter;
        if (sf !== 'all') {
            if (sf === 'none') { if (it.src) return false; }
            else if (sf === 'other') { if (!it.src || state.topSet.has(it.src)) return false; }
            else if (it.src !== sf.slice(4)) return false;
        }
        const ef = state.explFilter;
        if (ef !== 'all') {
            if (ef === 'unexplained') { if (it.expl) return false; }
            else if (ef === 'explained') { if (!it.expl) return false; }
            else if (RC.explGroup(it.expl) !== ef) return false;
        }
        if (state.sunFilter !== 'all' && state.sunReady) {
            const a = it._sa, known = a === a && a !== undefined;
            if (state.sunFilter === 'notime') { if (known) return false; }
            else {
                if (!known) return false;
                if (state.sunFilter === 'after2') { if (!(it._ss >= 0 && it._ss <= 2)) return false; }
                else {
                    const c = RC.sunClass(a);
                    if (state.sunFilter === 'day' ? c !== 0 : (state.sunFilter === 'night' ? c !== 4 : (c === 0 || c === 4))) return false;
                }
            }
        }
        if (state.launchFilter !== 'all' && state.flagsReady) {
            const f = it._lf | 0;
            if (state.launchFilter === 'hide') { if (f) return false; }
            else if (state.launchFilter === 'starlink') { if (!(f & 1)) return false; }
            else if (!(f & 2)) return false;
        }
        if (state.lightFilter !== 'all' && state.light && lightOf(it) !== +state.lightFilter) return false;
        if (state.nearFilter !== 'all' && state.near[state.nearId] && nearOf(it, state.nearId) !== +state.nearFilter) return false;
        if (state.quakeFilter !== 'all' && state.quakes && !quakeOf(it)[state.quakeFilter]) return false;
        if (state.auroraFilter !== 'all' && state.kp && (state.auroraFilter === 'only' ? auroraOf(it) !== 1 : auroraOf(it) === 1)) return false;
        if (state.infoMin > 0 && !(it.info >= state.infoMin)) return false;
        if (state.featFilter !== 'all') {
            const m = featOf(it);
            if (state.featFilter === 'any' ? !m : (state.featFilter === 'two' ? bitCount(m) < 2 : (state.featFilter === 'obs2' ? bitCount(m & RC.OBSERVABLE_MASK) < 2 : !(m & (1 << +state.featFilter))))) return false;
        }
        if (state.dupFilter !== 'all' && state.dups) {
            if (state.dupFilter === 'once' ? it._dh === 1 : (state.dupFilter === 'multi' ? !(it._dn >= 2) : it._dh !== 1)) return false;
        }
        if (state.waveShow !== null && !(it._wr === state.waveRun && it._wv === state.waveShow)) return false;
        return true;
    }
    /* Polární záře: 1 = v čase a místě hlášení mohla být vidět (tma a geomagnetická šířka
     * v dosahu oválu při daném Kp), 0 = nemohla, -1 = chybí čas nebo Kp */
    function auroraOf(it) {
        if (it._au !== undefined) return it._au;
        const a = it._sa;
        if (!(a === a) || a === undefined || !state.kp) return (it._au = -1);
        const kp = RC.kpAt(state.kp, it._ut);
        if (kp !== kp) return (it._au = -1);
        it._ak = kp;
        it._au = (a < AURORA_SUN && RC.auroraPossible(RC.geomagLat(it.lat, it.lon, it.year), kp)) ? 1 : 0;
        return it._au;
    }
    // Text popisu bez strojových polí na konci a znaky v něm (bitová maska podle RC.FEATURE_IDS)
    function textOf(it) {
        if (!(it.src || it.typ || it.expl || it.snd || it.col || it.auth)) return it.comment || '';
        const m = RC.parseMeta(it.comment);
        return m ? m.text : (it.comment || '');
    }
    function featOf(it) {
        if (it._fm === undefined) it._fm = RC.featureMask(textOf(it));
        return it._fm;
    }
    function bitCount(m) { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; }
    function featNames(m) {
        const names = t('featNames'), out = [];
        RC.FEATURE_IDS.forEach(function (id, i) { if (m & (1 << i)) out.push(names[i]); });
        return out;
    }
    // Zemětřesení kolem hlášení podle zvoleného magnituda a okruhu: { after, before } (nejbližší otřes nebo null)
    function quakeSet() {
        const sig = state.quakeMag + '|' + state.quakeKm;
        if (!state.quakeSel || state.quakeSel.sig !== sig) {
            const Q = state.quakes, sel = RC.selectQuakes(Q, { minMag: state.quakeMag, dcKm: 0 });
            state.quakeSel = { sig: sig, sel: sel, buckets: RC.bucketPoints(Array.from(sel, function (i) { return Q.lat[i]; }), Array.from(sel, function (i) { return Q.lon[i]; }), Array.from(sel, function (i) { return Q.day[i]; })) };
        }
        return state.quakeSel;
    }
    function quakeOf(it) {
        const S = quakeSet();
        if (it._qs !== S.sig) {
            const d = dayOf(it);
            it._qs = S.sig;
            if (d === null || d < state.quakes.minDay || !(it.lat >= -90 && it.lat <= 90)) it._qm = QUAKE_NONE;
            else {
                const a = RC.quakeNear(S.buckets, d, it.lat, it.lon, state.quakeKm, QUAKE_DAYS, 0), b = RC.quakeNear(S.buckets, d + 1, it.lat, it.lon, state.quakeKm, 0, QUAKE_DAYS - 1);
                it._qm = (a || b) ? { after: a, before: b ? { index: b.index, km: b.km, lag: b.lag - 1 } : null } : QUAKE_NONE;
            }
        }
        return it._qm;
    }
    // Pásmo vzdálenosti od nejbližšího objektu vrstvy: 1 = do 25 km … 4 = 100 až 200 km, 0 = dál
    function nearOf(it, id) {
        const key = '_nb_' + id;
        if (it[key] === undefined) it[key] = RC.lightClass(state.near[id], it.lat, it.lon);
        return it[key];
    }
    function lightOf(it) {
        if (it._lc === undefined) it._lc = RC.lightClass(state.light, it.lat, it.lon);
        return it._lc;
    }

    function colorModeActive() { return state.colorBy !== 'none'; }
    function colorIndex(it) { return state.colorBy === 'source' ? sourceGroup(it) : (it.expl ? 1 : 0); }
    function hexToGl(hex) { return { r: parseInt(hex.substr(1, 2), 16) / 255, g: parseInt(hex.substr(3, 2), 16) / 255, b: parseInt(hex.substr(5, 2), 16) / 255 }; }
    const GL = COLORS.map(hexToGl);
    function glColor(it) { return GL[colorIndex(it)]; }
    const iconCacheRt = {};
    function classicIcon(it, iconDetails) {
        const c = colorIndex(it), key = iconDetails.category + '|' + c;
        if (!iconCacheRt[key]) {
            iconCacheRt[key] = L.divIcon({ html: iconDetails.svgMap, className: 'uap-icon-container rt-col-' + c, iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12] });
        }
        return iconCacheRt[key];
    }

    function popupHtml(it) {
        let html = '';
        if (it.src || it.typ || it.expl || it.snd || it.col) {
            const parts = [];
            if (it.src) parts.push(esc(it.src));
            if (it.typ) parts.push(esc(t('rtPopType')) + ' ' + esc(it.typ));
            if (it.snd) parts.push(esc(t('rtPopSound')) + ' ' + esc(it.snd));
            if (it.col) parts.push(esc(t('rtPopColor')) + ' ' + esc(it.col));
            html += '<div class="rt-popup-line"><strong>🔎 ' + esc(t('rtPopSource')) + '</strong> ' + parts.join(' · ') + '</div>';
            if (it.expl) html += '<div class="rt-popup-line rt-popup-expl"><strong>💡 ' + esc(t('rtPopExpl')) + '</strong> ' + esc(it.expl) + '</div>';
        }
        if (state.sunReady && it._sa === it._sa && it._sa !== undefined) {
            const parts = [fmt(it._sa, 0) + '° (' + esc(t('rtSunClasses')[RC.sunClass(it._sa)].toLowerCase()) + ')'];
            if (it._ss === it._ss) parts.push(esc(t('rtPopAfter')(it._ss)));
            html += '<div class="rt-popup-line"><strong>☀ ' + esc(t('rtPopSun')) + '</strong> ' + parts.join(' · ') +
                ' <span class="rt-popup-ut">(' + new Date(it._ut).toISOString().slice(0, 16).replace('T', ' ') + ' UT, ' + esc(t('rtPopTz')[it._tm] || '') + ')</span></div>';
        }
        if (state.flagsReady && it._lf) {
            const Ls = state.launches;
            if ((it._lf & 2) && it._li >= 0) {
                const i = it._li, site = Ls.sites[Ls.site[i]];
                html += '<div class="rt-popup-line"><strong>🚀 ' + esc(t('rtPopLaunch')) + '</strong> ' + esc(Ls.vehicles[Ls.veh[i]]) + ', ' + esc(site[0]) + ', ' +
                    new Date(Ls.t[i]).toISOString().slice(11, 16) + ' UT (' + esc(t('rtPopLaunchDt')(Math.round((it._ut - Ls.t[i]) / 60000))) + ', ' +
                    fmt(RC.haversineKm(it.lat, it.lon, site[1], site[2]), 0) + ' km)</div>';
            }
            if (it._lf & 1) {
                const d = RC.daysSinceStarlink(Ls, it._rd);
                html += '<div class="rt-popup-line"><strong>🛰 ' + esc(t('rtPopTrain')) + '</strong>' + (d !== null ? ' (' + esc(t('rtPopTrainDays')(d)) + ')' : '') + '</div>';
            }
        }
        if (state.light && lightOf(it) >= 0) {
            html += '<div class="rt-popup-line"><strong>🌃 ' + esc(t('rtPopLight')) + '</strong> ' + esc(t('rtLightNames')[lightOf(it)]) +
                ' <span class="rt-popup-ut">(' + esc(t('rtPopLightSrc')(state.light.year)) + ')</span></div>';
        }
        if (it.info !== null && it.info !== undefined) {
            html += '<div class="rt-popup-line"><strong>📋 ' + esc(t('popInfo')) + ':</strong> ' + esc(t('popInfoText')(it.info, it.category)) + '</div>';
        }
        if (featOf(it)) html += '<div class="rt-popup-line"><strong>🔎 ' + esc(t('popFeat')) + ':</strong> ' + esc(featNames(featOf(it)).join(', ')) + '</div>';
        if (state.dups && (it._dh === 1 || it._dn >= 2)) {
            html += '<div class="rt-popup-line"><strong>🗂️ ' + esc(t('popDup')) + ':</strong> ' + esc(it._dk === 1 ? t('popDupSame') : t('popDupMulti')(it._dn, it._dh === 1)) + '</div>';
        }
        if (state.kp && state.sunReady && auroraOf(it) === 1) {
            html += '<div class="rt-popup-line"><strong>🌌 ' + esc(t('popAurora')) + ':</strong> ' + esc(t('popAuroraText')(fmt(it._ak, 1), Math.round(Math.abs(RC.geomagLat(it.lat, it.lon, it.year))))) + '</div>';
        }
        if (state.quakes) {
            const qm = quakeOf(it), hit = qm.after || qm.before;
            if (hit) {
                const S = quakeSet(), mag = state.quakes.mag[S.sel[hit.index]];
                html += '<div class="rt-popup-line"><strong>🌐 ' + esc(t('quakePopup')) + ':</strong> ' + esc(t('quakePopupText')(fmt(mag, 1), Math.round(hit.km), hit.lag)) + '</div>';
            }
        }
        if (state.near[state.nearId] && nearOf(it, state.nearId) >= 0) {
            html += '<div class="rt-popup-line"><strong>📍 ' + esc(t('nearNames')[state.nearId]) + ':</strong> ' + esc(t('nearBands')[nearOf(it, state.nearId)]) + '</div>';
        }
        return html;
    }

    function exportFields(it) {
        const out = { source: it.src || '', type_code: it.typ || '', explanation: it.expl || '', sound: it.snd || '', color: it.col || '' };
        if (state.sunReady) {
            const known = it._sa === it._sa && it._sa !== undefined;
            out.ut_time = known ? new Date(it._ut).toISOString().slice(0, 16).replace('T', ' ') : '';
            out.ut_method = known ? (it._tm === 1 ? 'time_zone' : 'longitude') : '';
            out.sun_altitude_deg = known ? it._sa.toFixed(1) : '';
            out.hours_after_sunset = (known && it._ss === it._ss) ? it._ss.toFixed(2) : '';
        }
        if (state.flagsReady) { out.starlink_like = (it._lf & 1) ? 1 : 0; out.launch_candidate = (it._lf & 2) ? 1 : 0; }
        if (state.light) out.night_light_class = lightOf(it) >= 0 ? lightOf(it) : '';
        out.category = it.category || ''; out.info_score = (it.info === null || it.info === undefined) ? '' : it.info;
        out.text_features = RC.FEATURE_IDS.filter(function (id, i) { return featOf(it) & (1 << i); }).join('+');
        if (state.kp && state.sunReady) { const au = auroraOf(it); out.aurora_possible = au < 0 ? '' : au; }
        if (state.dups) { out.duplicate_kind = it._dk || 0; out.hidden_when_counted_once = it._dh || 0; out.n_archives = it._dn || 1; }
        if (state.quakes) { const qm = quakeOf(it); out.quake_3d_before_report = qm.after ? 1 : 0; out.quake_3d_after_report = qm.before ? 1 : 0; }
        Object.keys(state.near).forEach(function (id) { const b = nearOf(it, id); out['km_band_' + id] = b < 0 ? '' : NEAR_CSV[b]; });
        return out;
    }

    function redrawMap() {
        if (typeof updateMapWithLoader === 'function' && data().length) updateMapWithLoader();
        updateLegend();
    }

    function resetFilter() {
        state.srcFilter = 'all'; state.explFilter = 'all'; state.sunFilter = 'all'; state.launchFilter = 'all'; state.colorBy = 'none'; state.lightFilter = 'all'; state.nearFilter = 'all'; state.quakeFilter = 'all'; state.dupFilter = DUP_DEFAULT; state.auroraFilter = 'all'; state.infoMin = 0; state.featFilter = 'all'; state.waveShow = null; state.waveInfo = null;
        [['rt-src', 'all'], ['rt-expl', 'all'], ['rt-sun', 'all'], ['rt-launch', 'all'], ['rt-color', 'none'], ['rt-light', 'all'], ['rt-near-filter', 'all'], ['rt-quake-filter', 'all'], ['rt-dup', DUP_DEFAULT], ['rt-aurora', 'all'], ['rt-info', '0'], ['rt-feat', 'all']].forEach(function (p) { const el = $(p[0]); if (el) el.value = p[1]; });
        updateLegend();
    }

    function updateLegend() {
        let el = $('rt-legend');
        const rows = [];
        if (colorModeActive() && root.UAPLayers && root.UAPLayers.colorLayer() === layer) {
            const names = state.colorBy === 'source' ? t('rtLegSource') : t('rtLegExpl');
            let html = '<strong>' + esc(t(state.colorBy === 'source' ? 'rtLegTitleSource' : 'rtLegTitleExpl')) + '</strong>';
            names.forEach(function (n, i) { html += '<span class="rt-legend-item"><i style="background:' + COLORS[i] + '"></i>' + esc(n) + '</span>'; });
            rows.push(html);
        }
        if (state.gridMode !== 'off' && state.gridStats) rows.push(gridLegendHtml());
        if (state.waveShow !== null && state.waveInfo) {
            rows.push('<span class="rt-legend-item"><span><strong>' + esc(t('waveLegend')) + ':</strong> ' + esc(state.waveInfo) + '</span><button type="button" id="rt-wave-clear" class="rt-legend-btn">' + esc(t('waveClear')) + '</button></span>');
        }
        if (state.nearShow && state.near[state.nearId] && state.near[state.nearId].features.items.length) {
            rows.push('<span class="rt-legend-item"><i style="background:' + NEAR_COLOR + '"></i>' + esc(t('nearNames')[state.nearId]) + ' (' + fmt(state.near[state.nearId].features.items.length, 0) + ')</span>');
        }
        if (!rows.length) { if (el) el.style.display = 'none'; return; }
        if (!el) { el = document.createElement('div'); el.id = 'rt-legend'; document.body.appendChild(el); }
        el.innerHTML = rows.map(function (r) { return '<div class="rt-legend-row">' + r + '</div>'; }).join('');
        el.style.display = 'block';
    }

    // =========================================================================
    // 4. SPOLEČNÉ: POČÍTADLO TESTŮ, ZÁVĚR TESTU, OKNO S VÝSLEDKY
    // =========================================================================
    function countTest() {
        state.tests++;
        const el = $('rt-tests'); if (el) el.textContent = t('rtTests')(state.tests);
        return state.tests;
    }

    function describeTest(res) {
        const v = RC.verdictOf(res);
        if (v === 'weak') return { text: t('vWeak'), cls: 'rt-v-weak' };
        if (v === 'none') return { text: t('vNone'), cls: 'rt-v-none' };
        const pct = ' (' + (res.ratio > 1 ? '+' : '\u2212') + fmt(Math.abs(res.ratio - 1) * 100, 1) + ' %).';
        return v === 'more' ? { text: t('vMore') + pct, cls: 'rt-v-more' } : { text: t('vLess') + pct, cls: 'rt-v-less' };
    }

    function testHtml(res, heading) {
        const v = describeTest(res);
        const card = function (val, label) { return '<div class="rt-card"><div class="rt-card-v">' + val + '</div><div class="rt-card-l">' + esc(label) + '</div></div>'; };
        return '<h4>' + esc(heading) + '</h4><div class="rt-cards">' +
            card(fmt(res.nReports, 0), t('tN')) +
            card(fmt(res.observed, 0), t('tObserved')) +
            card(fmt(res.expected, 0), t('tExpected')) +
            card(fmt(res.ratio, 3) + '×', t('tRatio')) +
            card(fmt(res.nullLo, 3) + '–' + fmt(res.nullHi, 3) + '×', t('tNull')) +
            card(res.p < 0.001 ? '< 0,001'.replace(',', lang() === 'cs' ? ',' : '.') : fmt(res.p, 3), t('tP')) +
            '</div><div class="rt-verdict ' + v.cls + '">' + esc(v.text) + '</div>';
    }

    function destroyCharts() { state.charts.forEach(function (c) { try { c.destroy(); } catch (e) { } }); state.charts = []; }
    function closeModal() { const m = $('rt-modal'); if (m) m.style.display = 'none'; destroyCharts(); }
    function openModal(title, bodyHtml, csv) {
        destroyCharts();
        $('rt-modal-title').textContent = title;
        $('rt-modal-body').innerHTML = bodyHtml;
        // široké tabulky se na úzké obrazovce posouvají samy, ne s celým oknem
        Array.prototype.forEach.call($('rt-modal-body').querySelectorAll('table.rt-table'), function (tb) {
            const wrap = document.createElement('div');
            wrap.className = 'rt-table-wrap';
            tb.parentNode.insertBefore(wrap, tb);
            wrap.appendChild(tb);
        });
        $('rt-modal-close').textContent = t('rtClose');
        const b = $('rt-modal-csv'); b.textContent = t('rtCsv'); b.style.display = csv ? '' : 'none';
        state.lastCsv = csv || null;
        $('rt-modal').style.display = 'block';
        $('rt-modal').scrollTop = 0;
    }
    function downloadCsv() {
        if (!state.lastCsv) return;
        const blob = new Blob(['\ufeff' + state.lastCsv.lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url; a.download = state.lastCsv.name;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
    function barOptions(xTitle, yTitle, legend) {
        return {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: !!legend, position: 'top' } },
            scales: { x: { title: { display: !!xTitle, text: xTitle || '' }, grid: { display: false } }, y: { beginAtZero: true, title: { display: !!yTitle, text: yTitle || '' } } }
        };
    }
    function busy(btnId, on) { const b = $(btnId); if (b) b.disabled = !!on; }

    // =========================================================================
    // 5. ROZBOR DENNÍ DOBY A SLUNCE
    // =========================================================================
    function runSun() {
        busy('rt-sun-run', true);
        return ensureSun().then(function () {
            const items = currentItems();
            const hours = new Array(24).fill(0), obs = new Array(5).fill(0), exp = new Array(5).fill(0);
            const A0 = -6, A1 = 12, after = new Array(A1 - A0).fill(0);
            let nTime = 0, nNo = 0, nTz = 0, nAfter2 = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], a = it._sa;
                if (!(a === a) || a === undefined) { nNo++; continue; }
                nTime++; if (it._tm === 1) nTz++;
                if (it.hour >= 0 && it.hour <= 23) hours[it.hour]++;
                obs[RC.sunClass(a)]++;
                const fr = RC.dayClassFractions(it.lat, RC.sunInfo(it._ut, it.lat, it.lon).decl);
                for (let c = 0; c < 5; c++) exp[c] += fr[c];
                const s = it._ss;
                if (s === s) { if (s >= 0 && s <= 2) nAfter2++; if (s >= A0 && s < A1) after[Math.floor(s - A0)]++; }
            }
            if (!nTime) { openModal(t('sunTitle'), '<p>' + esc(t('sunNoData')) + '</p>'); return; }
            const cls = t('rtSunClasses');
            const pct = function (x) { return fmt(100 * x / nTime, 1) + ' %'; };
            const card = function (val, label) { return '<div class="rt-card"><div class="rt-card-v">' + val + '</div><div class="rt-card-l">' + esc(label) + '</div></div>'; };
            let rows = '';
            for (let c = 0; c < 5; c++) {
                rows += '<tr><td style="text-align:left">' + esc(cls[c]) + '</td><td>' + fmt(obs[c], 0) + '</td><td>' + pct(obs[c]) + '</td><td>' + pct(exp[c]) + '</td><td>' + (exp[c] > 0 ? fmt(obs[c] / exp[c], 2) + '×' : '–') + '</td></tr>';
            }
            const html = '<div class="rt-cards">' +
                card(fmt(nTime, 0), t('sunCardN')) + card(fmt(nNo, 0), t('sunCardNo')) +
                card(pct(nTime - obs[0]), t('sunCardDark')) + card(pct(nAfter2), t('sunCardAfter')) + card(pct(nTz), t('sunCardTz')) + '</div>' +
                '<h4>' + esc(t('sunClassChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-class"></canvas></div>' +
                '<table class="rt-table"><thead><tr><th style="text-align:left">' + esc(t('sunThClass')) + '</th><th>' + esc(t('sunThN')) + '</th><th>' + esc(t('sunThObs')) + '</th><th>' + esc(t('sunThExp')) + '</th><th>' + esc(t('sunThRatio')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '<p class="rt-note">' + t('sunNote') + '</p>' +
                '<h4>' + esc(t('sunAfterChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-after"></canvas></div>' +
                '<h4>' + esc(t('sunHours')) + '</h4><div class="rt-chart-box rt-chart-polar"><canvas id="rt-chart-hours"></canvas></div>' +
                '<p class="rt-method">' + t('sunCaveat') + '</p>';
            const csv = ['# UAP map - time of day and Sun;' + new Date().toISOString(),
                '# records_filtered;' + items.length + ';with_time;' + nTime + ';without_time;' + nNo + ';time_zone_conversion;' + nTz,
                'sun_class;observed;observed_share;share_of_day;ratio'];
            ['day', 'civil_twilight', 'nautical_twilight', 'astronomical_twilight', 'night'].forEach(function (name, c) {
                csv.push(name + ';' + obs[c] + ';' + (obs[c] / nTime).toFixed(5) + ';' + (exp[c] / nTime).toFixed(5) + ';' + (exp[c] > 0 ? (obs[c] / exp[c]).toFixed(4) : ''));
            });
            csv.push(''); csv.push('hours_since_sunset_from;count');
            after.forEach(function (v, i) { csv.push((A0 + i) + ';' + v); });
            csv.push(''); csv.push('local_hour;count');
            hours.forEach(function (v, i) { csv.push(i + ';' + v); });
            openModal(t('sunTitle'), html, { name: 'uap_sun_analysis_' + nTime + '.csv', lines: csv });

            state.charts.push(new Chart($('rt-chart-class').getContext('2d'), {
                type: 'bar',
                data: { labels: cls, datasets: [
                    { label: t('sunObs'), data: obs.map(function (v) { return +(100 * v / nTime).toFixed(2); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 46 },
                    { label: t('sunExp'), data: exp.map(function (v) { return +(100 * v / nTime).toFixed(2); }), backgroundColor: NEUTRAL, borderRadius: 4, maxBarThickness: 46 }] },
                options: barOptions('', '%', true)
            }));
            const afterLabels = after.map(function (v, i) { const a = A0 + i; return (a > 0 ? '+' : (a < 0 ? '\u2212' : '')) + Math.abs(a); });
            state.charts.push(new Chart($('rt-chart-after').getContext('2d'), {
                type: 'bar',
                data: { labels: afterLabels, datasets: [{ label: t('sunCount'), data: after, backgroundColor: COLORS[0], borderRadius: 4 }] },
                options: barOptions(t('sunAfterX'), t('sunCount'), false)
            }));
            state.charts.push(new Chart($('rt-chart-hours').getContext('2d'), {
                type: 'polarArea',
                data: { labels: hours.map(function (v, i) { return i + ' h'; }), datasets: [{ label: t('sunCount'), data: hours, backgroundColor: 'rgba(37,125,224,0.78)', borderColor: '#fefefe', borderWidth: 1 }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
                    scales: { r: { ticks: { display: false }, pointLabels: { display: true, centerPointLabels: true, font: { size: 11 } } } } }
            }));
        }).catch(function (err) {
            setStatus(err && err.message === 'nodata' ? t('rtStatusNoData') : t('rtStatusErr'), true);
        }).then(function () { busy('rt-sun-run', false); });
    }

    // =========================================================================
    // 6. TEST: HLÁŠENÍ PO STARTECH STARLINKU
    // =========================================================================
    function runStarlink() {
        busy('rt-launch-run', true);
        return ensureLaunches().then(function (Ls) {
            const items = currentItems();
            const first = RC.STARLINK_FIRST_DAY, last = Ls.starlinkDays[Ls.starlinkDays.length - 1] + 3;
            const daysAll = [], daysTrain = [], perYear = {};
            for (let i = 0; i < items.length; i++) {
                const it = items[i], d = dayOf(it);
                if (d === null) continue;
                const train = RC.trainLike(it.comment);
                if (it.year >= 2010) { const y = perYear[it.year] || (perYear[it.year] = { n: 0, train: 0 }); y.n++; if (train) y.train++; }
                if (d < first || d > last) continue;
                daysAll.push(d); if (train) daysTrain.push(d);
            }
            if (!daysAll.length) { openModal(t('slTitle'), '<p>' + esc(t('slNoData')) + '</p>'); return; }
            const isFlag = function (d) { const s = RC.daysSinceStarlink(Ls, d); return s !== null && s <= 3; };
            const resAll = RC.shiftTest(daysAll, isFlag, { minDay: first, maxDay: last });
            const nAll = countTest();
            const resTrain = daysTrain.length ? RC.shiftTest(daysTrain, isFlag, { minDay: first, maxDay: last }) : null;
            const nTrain = resTrain ? countTest() : nAll;
            const years = Object.keys(perYear).map(Number).sort(function (a, b) { return a - b; });
            const iso = function (d) { return RC.dayToDate(d).toISOString().slice(0, 10); };
            let rows = '';
            years.forEach(function (y) { const p = perYear[y]; rows += '<tr><td>' + y + '</td><td>' + fmt(p.n, 0) + '</td><td>' + fmt(p.train, 0) + '</td><td>' + fmt(100 * p.train / p.n, 2) + ' %</td></tr>'; });
            const html = '<p class="rt-note">' + esc(t('slIntro')(iso(first), iso(last))) + '</p>' +
                testHtml(resAll, t('slAll')) + (resTrain ? testHtml(resTrain, t('slTrain')) : '') +
                '<h4>' + esc(t('slYearChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-years"></canvas></div>' +
                '<p class="rt-note">' + t('slNote') + '</p>' +
                '<table class="rt-table"><thead><tr><th>' + esc(t('slThYear')) + '</th><th>' + esc(t('slThN')) + '</th><th>' + esc(t('slThTrain')) + '</th><th>' + esc(t('slThShare')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '<div class="rt-method"><p>' + t('tMethod') + '</p><p>' + t('slCaveat') + '</p><p>' + t('tMulti')(nTrain) + '</p><p>' + t('srcLaunch') + '</p></div>';
            const line = function (name, r) { return name + ';' + r.nReports + ';' + r.observed + ';' + r.expected.toFixed(3) + ';' + r.ratio.toFixed(4) + ';' + r.nullLo.toFixed(4) + ';' + r.nullHi.toFixed(4) + ';' + r.p.toFixed(5) + ';' + r.nInformativeMonths; };
            const csv = ['# UAP map - reports after Starlink launches;' + new Date().toISOString(),
                '# period;' + iso(first) + ';' + iso(last) + ';days_of_interest;launch day + 3 days;permutations;' + resAll.nPerm,
                'subset;reports;observed;expected;ratio;null95_lo;null95_hi;p_two_sided;informative_months', line('all', resAll)];
            if (resTrain) csv.push(line('row_of_lights', resTrain));
            csv.push(''); csv.push('year;reports;row_of_lights;share');
            years.forEach(function (y) { const p = perYear[y]; csv.push(y + ';' + p.n + ';' + p.train + ';' + (p.train / p.n).toFixed(5)); });
            csv.push(''); csv.push('# Launch data: GCAT (J. McDowell, planet4589.org/space/gcat), CC BY 4.0');
            openModal(t('slTitle'), html, { name: 'uap_starlink_test_' + resAll.nReports + '.csv', lines: csv });
            state.charts.push(new Chart($('rt-chart-years').getContext('2d'), {
                type: 'line',
                data: { labels: years.map(String), datasets: [{ label: t('slYearY'), data: years.map(function (y) { return +(100 * perYear[y].train / perYear[y].n).toFixed(3); }), borderColor: COLORS[0], backgroundColor: COLORS[0], borderWidth: 2, pointRadius: 4, tension: 0 }] },
                options: Object.assign(barOptions(t('slThYear'), t('slYearY'), false), { plugins: { legend: { display: false }, uapEvents: { enabled: true } } })
            }));
        }).catch(function () { setStatus(t('rtStatusErr'), true); }).then(function () { busy('rt-launch-run', false); });
    }

    // =========================================================================
    // 7. ZNAČKY UDÁLOSTÍ V GRAFECH
    // =========================================================================
    // Grafy stránky s roky na vodorovné ose, do kterých se značky kreslí (podle id plátna)
    const EVENT_CANVASES = { 'report-chart-canvas': true, 'country-chart-canvas': true };

    const eventsPlugin = {
        id: 'uapEvents',
        afterDatasetsDraw: function (chart) {
            if (!state.showEvents || !state.events.length) return;
            const cfg = chart.options && chart.options.plugins && chart.options.plugins.uapEvents;
            if (!(cfg && cfg.enabled) && !(chart.canvas && EVENT_CANVASES[chart.canvas.id])) return;
            const labels = (chart.data.labels || []).map(Number), x = chart.scales.x, area = chart.chartArea;
            if (labels.length < 2 || !x || labels.some(function (v) { return v !== v; })) return;
            const px = labels.map(function (v, i) { return x.getPixelForValue(i); });
            const ctx = chart.ctx, lg = lang();
            let lastLabelX = -Infinity;
            ctx.save();
            ctx.font = '10px sans-serif'; ctx.textBaseline = 'middle';
            state.events.forEach(function (ev) {
                const v = ev.yearFrac - 0.5;            // bod grafu s popiskem "1977" leží uprostřed roku 1977
                if (v < labels[0] - 0.5 || v > labels[labels.length - 1] + 0.5) return;
                let i = 0;
                while (i < labels.length - 2 && labels[i + 1] < v) i++;
                const X = px[i] + (v - labels[i]) / (labels[i + 1] - labels[i]) * (px[i + 1] - px[i]);
                if (X < area.left - 1 || X > area.right + 1) return;
                ctx.strokeStyle = 'rgba(60,60,60,0.55)'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
                ctx.beginPath(); ctx.moveTo(X, area.top); ctx.lineTo(X, area.bottom); ctx.stroke();
                if (X - lastLabelX >= 12) {             // popisek jen tam, kde se nepřekrývá s předchozím
                    ctx.save(); ctx.translate(X - 5, area.top + 4); ctx.rotate(-Math.PI / 2);
                    ctx.textAlign = 'right'; ctx.fillStyle = '#444';
                    ctx.fillText(ev.short[lg] || ev.short.en, 0, 0);
                    ctx.restore(); lastLabelX = X;
                }
            });
            ctx.restore();
        }
    };

    function redrawCharts() {
        try {
            if (typeof Chart !== 'undefined' && Chart.instances) Object.keys(Chart.instances).forEach(function (k) { try { Chart.instances[k].update('none'); } catch (e) { } });
        } catch (e) { }
        if (root.TimelinePro && root.TimelinePro.redraw) root.TimelinePro.redraw();
    }

    function renderEventList() {
        const el = $('rt-events-list'); if (!el) return;
        const lg = lang();
        el.innerHTML = state.events.map(function (ev) {
            const p = ev.date.split('-');
            const date = ev.approx ? p[0] : (+p[2]) + '. ' + (+p[1]) + '. ' + p[0];
            return '<li><strong>' + esc(lg === 'cs' ? date : (ev.approx ? p[0] : ev.date)) + '</strong> ' + esc(ev.title[lg] || ev.title.en) + '</li>';
        }).join('');
    }

    // Události pro časovou osu přehrávače (timeline_pro.js)
    function eventsForTimeline() { return state.showEvents ? state.events : []; }

    // =========================================================================
    // 8. OBYVATELSTVO: MŘÍŽKA NA MAPĚ, ŽEBŘÍČEK STÁTŮ, POHOŘÍ
    // =========================================================================
    const RAMP = ['#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e'];   // jeden odstín, světlá = nízká hodnota
    const COUNTRY_ALIAS = { china: 'cn', uk: 'gb' };
    const CA_KEYS = { on: 'on', bc: 'bc', que: 'qc', qc: 'qc', pq: 'qc', ab: 'ab', mb: 'mb', sk: 'sk', ns: 'ns', nb: 'nb', nf: 'nl', nl: 'nl', lab: 'nl', yk: 'yt', yt: 'yt', pei: 'pe', pe: 'pe', nwt: 'nt', nt: 'nt', nuv: 'nu', nu: 'nu' };
    const AU_KEYS = { nsw: 'nsw', sau: 'sa', sa: 'sa', qld: 'qld', vic: 'vic', tas: 'tas', wau: 'wa', wa: 'wa', act: 'act', nt: 'nt' };
    const RATE_MIN_POP = 1e6, RATE_MIN_N = 20;      // žebříček států: nejméně obyvatel a hlášení
    const MTN_TILE = 2;                             // "blízké okolí" pro srovnání pohoří, ve stupních

    function theMap() { try { return (typeof map !== 'undefined' && map) ? map : null; } catch (e) { return null; } }

    function ensurePop() {
        if (state.pop) return Promise.resolve(state.pop);
        if (state.popBusy) return state.popBusy;
        setStatus(t('rtStatusPop'));
        state.popBusy = fetch('data/population.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) { state.pop = RC.decodePopulation(json); state.popBusy = null; setStatus(''); return state.pop; })
            .catch(function (err) { state.popBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: mřížku obyvatelstva se nepodařilo načíst:', err); throw err; });
        return state.popBusy;
    }
    function cellIdxOf(it) {
        if (it._pc === undefined) it._pc = RC.cellOf(state.pop, it.lat, it.lon);
        return it._pc;
    }
    function countryKey(code) { const c = String(code || '').toLowerCase(); return COUNTRY_ALIAS[c] || c; }
    function regionKey(it, c) {
        const st = String(it.state || '').toLowerCase();
        if (!st) return null;
        const key = c === 'us' ? 'us:' + st : (c === 'ca' && CA_KEYS[st] ? 'ca:' + CA_KEYS[st] : (c === 'au' && AU_KEYS[st] ? 'au:' + AU_KEYS[st] : null));
        return key && state.pop.regions[key] ? key : null;
    }
    function yearHist(items) {
        const h = new Map();
        for (let i = 0; i < items.length; i++) { const y = items[i].year; if (y > 0) h.set(y, (h.get(y) || 0) + 1); }
        return h;
    }
    function yearSpan(hist) { let a = Infinity, b = -Infinity; hist.forEach(function (n, y) { if (y < a) a = y; if (y > b) b = y; }); return a <= b ? [a, b] : null; }
    function noData(err) { setStatus(err && err.message === 'nodata' ? t('rtStatusNoData') : t('rtStatusErr'), true); }
    function fmtRate(v) { return fmt(v, v < 10 ? 2 : (v < 100 ? 1 : 0)); }
    function fmtPop(v) { return v >= 1e6 ? fmt(v / 1e6, v >= 1e7 ? 0 : 1) + ' ' + t('popMil') : fmt(Math.round(v / 100) * 100, 0); }
    function card(val, label) { return '<div class="rt-card"><div class="rt-card-v">' + val + '</div><div class="rt-card-l">' + esc(label) + '</div></div>'; }

    // --- mřížka přes mapu: počet hlášení, nebo hlášení na 100 000 obyvatel ---
    function gridStep() { const m = theMap(), z = m ? m.getZoom() : 3; return z <= 3 ? 4 : (z <= 5 ? 2 : 1); }   // násobek buňky 0,5°

    function computeGrid(items, step) {
        const P = state.pop, nxB = Math.ceil(P.nx / step);
        const hist = yearHist(items), w = RC.yearHistWeights(P, hist);
        const keyOf = function (flat) { return Math.floor(Math.floor(flat / P.nx) / step) * nxB + Math.floor((flat % P.nx) / step); };
        const popB = new Map();
        for (let i = 0; i < P.n; i++) { const key = keyOf(P.cells[i]); popB.set(key, (popB.get(key) || 0) + RC.popWeighted(P, i, w)); }
        const cnt = new Map();
        let outside = 0, inside = 0;
        for (let i = 0; i < items.length; i++) {
            const c = cellIdxOf(items[i]);
            if (c < 0) { outside++; continue; }
            const key = keyOf(P.cells[c]);
            cnt.set(key, (cnt.get(key) || 0) + 1); inside++;
        }
        const cells = [];
        cnt.forEach(function (n, key) { const pop = popB.get(key) || 0; cells.push({ key: key, n: n, pop: pop, rate: pop > 0 ? n / pop * 1e5 : NaN }); });
        return { cells: cells, step: step, nxB: nxB, inside: inside, outside: outside, span: yearSpan(hist) };
    }
    // Hranice tříd podle kvantilů (nejvýše 5 tříd, stejné hranice se slučují)
    function classBreaks(values) {
        const v = values.filter(function (x) { return x === x; }).sort(function (a, b) { return a - b; });
        const out = [];
        if (v.length < 2) return out;
        [0.2, 0.4, 0.6, 0.8].forEach(function (q) {
            const b = v[Math.min(v.length - 1, Math.floor(q * v.length))];
            if (b > v[0] && (!out.length || b > out[out.length - 1])) out.push(b);
        });
        return out;
    }
    function classOf(v, breaks) { let c = 0; while (c < breaks.length && v >= breaks[c]) c++; return c; }
    function classColor(c, breaks) { return RAMP[breaks.length ? Math.round(c * (RAMP.length - 1) / breaks.length) : 2]; }

    function removeGrid() {
        const m = theMap();
        if (m && state.gridGroup && m.hasLayer(state.gridGroup)) m.removeLayer(state.gridGroup);
        state.gridStats = null;
        const info = $('rt-grid-info'); if (info) info.textContent = '';
        updateLegend();
    }
    function drawGrid() {
        const m = theMap();
        if (!m || !state.pop || state.gridMode === 'off') { removeGrid(); return; }
        const G = computeGrid(currentItems(), gridStep());
        const rate = state.gridMode === 'rate', minPop = state.gridMinPop;
        G.cells.forEach(function (c) { c.low = rate && !(c.pop >= minPop); });
        if (!state.gridGroup) {
            m.createPane('rtGridPane'); m.getPane('rtGridPane').style.zIndex = 450;
            state.gridRenderer = L.canvas({ pane: 'rtGridPane', padding: 0.2 });
            state.gridGroup = L.featureGroup();
            state.gridGroup.on('click', onGridClick);
            m.on('moveend', function () {
                if (state.gridMode === 'off' || !state.gridStats) return;
                if (state.gridStats.step !== gridStep()) scheduleGrid(); else styleGrid();     // barevná škála se řídí výřezem mapy
            });
        }
        state.gridGroup.clearLayers();
        const size = state.pop.res * G.step;
        G.cells.forEach(function (c) {
            const r = Math.floor(c.key / G.nxB), col = c.key % G.nxB, north = 90 - r * size, west = -180 + col * size;
            const rect = L.rectangle([[north - size, west], [north, west + size]], {
                renderer: state.gridRenderer, pane: 'rtGridPane', stroke: true, color: '#ffffff', opacity: 0.5, weight: 0.6,
                fillColor: NEUTRAL, fillOpacity: c.low ? 0.3 : 0.8, bubblingMouseEvents: false
            });
            rect._rt = c; c.bounds = [north - size, west, north, west + size];
            state.gridGroup.addLayer(rect);
        });
        if (!m.hasLayer(state.gridGroup)) state.gridGroup.addTo(m);
        G.breaks = []; G.rate = rate; state.gridStats = G;
        const info = $('rt-grid-info'); if (info) info.textContent = t('rtGridInfo')(G.inside, G.outside, size);
        styleGrid();
    }
    // Třídy barev se počítají z buněk ve výřezu mapy, aby škála rozlišovala i uvnitř jedné země.
    function styleGrid() {
        const m = theMap(), G = state.gridStats;
        if (!m || !G || !state.gridGroup) return;
        const b = m.getBounds(), s = b.getSouth(), n = b.getNorth(), w = b.getWest(), e = b.getEast(), vals = [];
        G.cells.forEach(function (c) {
            if (!c.low && c.bounds[2] > s && c.bounds[0] < n && c.bounds[3] > w && c.bounds[1] < e) vals.push(G.rate ? c.rate : c.n);
        });
        const breaks = classBreaks(vals);
        G.breaks = breaks;
        state.gridGroup.eachLayer(function (rect) {
            const c = rect._rt;
            if (!c || c.low) return;
            const color = classColor(classOf(G.rate ? c.rate : c.n, breaks), breaks);
            if (rect.options.fillColor !== color) rect.setStyle({ fillColor: color });
        });
        updateLegend();
    }
    function scheduleGrid() { clearTimeout(state.gridTimer); state.gridTimer = setTimeout(function () { try { drawGrid(); } catch (e) { console.warn(e); } }, 200); }
    function onDataShown() { if (state.gridMode !== 'off' && state.pop) scheduleGrid(); }

    function onGridClick(e) {
        const lyr = e.layer || e.propagatedFrom || e.target, c = lyr && lyr._rt, m = theMap();
        if (!c || !m) return;
        const G = state.gridStats, size = state.pop.res * (G ? G.step : 1), ci = RC.poissonInterval(c.n);
        const dir = function (v, pos, neg) { return fmt(Math.abs(v), 1) + '° ' + (v >= 0 ? pos : neg); };
        let html = '<strong>' + esc(t('gpTitle')(size)) + '</strong><br><span class="rt-popup-ut">' +
            dir(c.bounds[0], 'N', 'S') + ' – ' + dir(c.bounds[2], 'N', 'S') + ', ' + dir(c.bounds[1], 'E', 'W') + ' – ' + dir(c.bounds[3], 'E', 'W') + '</span>' +
            '<div class="rt-popup-line"><strong>' + esc(t('gpReports')) + '</strong> ' + fmt(c.n, 0) + (G && G.span ? ' (' + G.span[0] + '–' + G.span[1] + ')' : '') + '</div>' +
            '<div class="rt-popup-line"><strong>' + esc(t('gpPop')) + '</strong> ' + esc(fmtPop(c.pop)) + '</div>';
        if (c.pop > 0) {
            html += '<div class="rt-popup-line"><strong>' + esc(t('gpRate')) + '</strong> ' + fmtRate(c.rate) +
                ' <span class="rt-popup-ut">(' + esc(t('gpCi')) + ' ' + fmtRate(ci[0] / c.pop * 1e5) + '–' + fmtRate(ci[1] / c.pop * 1e5) + ')</span></div>';
        }
        if (c.low) html += '<div class="rt-popup-line rt-popup-expl">' + esc(t('gpLow')) + '</div>';
        L.popup({ maxWidth: 300 }).setLatLng(e.latlng).setContent(html).openOn(m);
    }
    function gridLegendHtml() {
        const G = state.gridStats, b = G.breaks, f = G.rate ? fmtRate : function (v) { return fmt(v, 0); };
        let html = '<strong>' + esc(t(G.rate ? 'legGridRate' : 'legGridCount')) + '</strong>';
        for (let c = 0; c <= b.length; c++) {
            const label = !b.length ? '' : (c === 0 ? '< ' + f(b[0]) : (c === b.length ? '≥ ' + f(b[c - 1]) : f(b[c - 1]) + '–' + f(b[c])));
            html += '<span class="rt-legend-item"><i class="rt-sq" style="background:' + classColor(c, b) + '"></i>' + esc(label) + '</span>';
        }
        if (G.rate) html += '<span class="rt-legend-item"><i class="rt-sq" style="background:' + NEUTRAL + ';opacity:.6"></i>' + esc(t('legGridLow')) + '</span>';
        return html;
    }

    // --- žebříček: hlášení na 100 000 obyvatel podle států a regionů ---
    function regionName(code) {
        try { return new Intl.DisplayNames([lang()], { type: 'region' }).of(code.toUpperCase()) || code.toUpperCase(); } catch (e) { return code.toUpperCase(); }
    }
    function rateRow(key, name, n, pop) {
        const ci = RC.poissonInterval(n);
        return { key: key, name: name, n: n, pop: pop, rate: n / pop * 1e5, lo: ci[0] / pop * 1e5, hi: ci[1] / pop * 1e5 };
    }
    function rateTable(rows) {
        let html = '<table class="rt-table rt-table-left"><tr><th>#</th><th>' + esc(t('rateThName')) + '</th><th>' + esc(t('rateThN')) + '</th><th>' + esc(t('rateThPop')) + '</th><th>' +
            esc(t('rateThRate')) + '</th><th>' + esc(t('rateThCi')) + '</th></tr>';
        rows.forEach(function (r, i) {
            html += '<tr><td>' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td>' + fmt(r.n, 0) + '</td><td>' + esc(fmtPop(r.pop)) + '</td><td><strong>' + fmtRate(r.rate) +
                '</strong></td><td>' + fmtRate(r.lo) + '–' + fmtRate(r.hi) + '</td></tr>';
        });
        return html + '</table>';
    }
    function rateChart(canvasId, rows) {
        state.charts.push(new Chart($(canvasId).getContext('2d'), {
            type: 'bar',
            data: { labels: rows.map(function (r) { return r.name; }), datasets: [{ label: t('rateThRate'), data: rows.map(function (r) { return +r.rate.toFixed(3); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 16 }] },
            options: {
                indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
                scales: { x: { beginAtZero: true, title: { display: true, text: t('rateThRate') } }, y: { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 } } } }
            }
        }));
    }

    function runRates() {
        busy('rt-rates-run', true);
        return ensurePop().then(function () {
            const P = state.pop, items = currentItems();
            if (!items.length) throw new Error('nodata');
            const hist = yearHist(items), w = RC.yearHistWeights(P, hist), span = yearSpan(hist);
            const byC = new Map(), byR = new Map();
            let known = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], c = countryKey(it.country);
                if (!P.countries[c]) continue;
                byC.set(c, (byC.get(c) || 0) + 1); known++;
                const r = regionKey(it, c);
                if (r) byR.set(r, (byR.get(r) || 0) + 1);
            }
            const byRate = function (a, b) { return b.rate - a.rate; };
            const countries = [];
            byC.forEach(function (n, c) {
                const pop = RC.countryPopWeighted(P, c, w);
                if (pop >= RATE_MIN_POP && n >= RATE_MIN_N) countries.push(rateRow(c, regionName(c), n, pop));
            });
            countries.sort(byRate);
            const groups = [['us', t('rateHUs')], ['ca', t('rateHCa')], ['au', t('rateHAu')]].map(function (g) {
                const rows = Object.keys(P.regions).filter(function (k) { return k.indexOf(g[0] + ':') === 0; }).map(function (k) {
                    return rateRow(k, P.regions[k].name, byR.get(k) || 0, RC.regionPopWeighted(P, k, w));
                }).filter(function (r) { return r.pop > 0; }).sort(byRate);
                return { code: g[0], title: g[1], rows: rows, n: rows.reduce(function (s, r) { return s + r.n; }, 0) };
            }).filter(function (g) { return g.n > 0; });

            let html = '<div class="rt-cards">' + card(fmt(items.length, 0), t('rateCardN')) + card(fmt(known, 0), t('rateCardKnown')) +
                card(span ? span[0] + '–' + span[1] : '–', t('rateCardYears')) + '</div>' +
                '<p class="rt-note">' + t('rateNote') + '</p>';
            if (countries.length) {
                const top = countries.slice(0, 20);
                html += '<h4>' + esc(t('rateHCountries')(RATE_MIN_N)) + '</h4><div class="rt-chart-box" style="height:' + (top.length * 20 + 70) + 'px"><canvas id="rt-chart-rate-c"></canvas></div>' +
                    '<details><summary>' + esc(t('rateTable')(countries.length)) + '</summary>' + rateTable(countries) + '</details>';
            } else html += '<p class="rt-note">' + esc(t('rateNone')) + '</p>';
            groups.forEach(function (g) {
                html += '<h4>' + esc(g.title) + '</h4><div class="rt-chart-box" style="height:' + (g.rows.length * 20 + 70) + 'px"><canvas id="rt-chart-rate-' + g.code + '"></canvas></div>' +
                    '<details><summary>' + esc(t('rateTable')(g.rows.length)) + '</summary>' + rateTable(g.rows) + '</details>';
            });
            html += '<div class="rt-method"><p>' + t('rateCaveat') + '</p><p>' + t('rateMethod') + '</p><p>' + t('srcPop') + '</p></div>';

            const csv = ['group;code;name;reports;population_weighted;per_100k;ci95_low;ci95_high'];
            const addCsv = function (grp, rows) { rows.forEach(function (r) { csv.push([grp, r.key, r.name, r.n, Math.round(r.pop), r.rate.toFixed(3), r.lo.toFixed(3), r.hi.toFixed(3)].join(';')); }); };
            addCsv('country', countries); groups.forEach(function (g) { addCsv(g.code, g.rows); });
            openModal(t('rateTitle'), html, { name: 'uap_per_100k_' + items.length + '.csv', lines: csv });
            if (countries.length) rateChart('rt-chart-rate-c', countries.slice(0, 20));
            groups.forEach(function (g) { rateChart('rt-chart-rate-' + g.code, g.rows); });
        }).catch(noData).then(function () { busy('rt-rates-run', false); });
    }

    // --- pohoří: podíl hlášení v horách proti podílu obyvatel v horách ---
    function ensureMountains() {
        const all = data();
        if (!all.length) return Promise.reject(new Error('nodata'));
        if (state.mtnReady && state.mtnData === all) return Promise.resolve();
        if (state.mtnBusy) return state.mtnBusy;
        setStatus(t('rtStatusMtn'));
        state.mtnBusy = fetch('pohori.geojson')
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (gj) {
                const index = RC.buildPolygonIndex(gj, function (f) { return !f.properties || !f.properties.featurecla || f.properties.featurecla === 'Range/mtn'; });
                const n = all.length, lat = new Float32Array(n), lon = new Float32Array(n);
                for (let i = 0; i < n; i++) { lat[i] = all[i].lat; lon[i] = all[i].lon; }
                const input = { index: index, lat: lat, lon: lon };
                return inWorker('pip', input, function () { return RC.pointsInIndex(input); });
            })
            .then(function (res) {
                for (let i = 0; i < all.length; i++) all[i]._mt = res[i];
                state.mtnReady = true; state.mtnData = all; state.mtnBusy = null; setStatus('');
            }, function (err) { state.mtnBusy = null; setStatus(t('rtStatusErr'), true); throw err; });
        return state.mtnBusy;
    }
    function spatialText(r) {
        const v = RC.spatialVerdict(r);
        if (v === 'weak') return { text: t('vWeak'), cls: 'rt-v-weak' };
        if (v === 'none') return { text: t('mvNone'), cls: 'rt-v-none' };
        const pct = ' (' + (r.ratio > 1 ? '+' : '\u2212') + fmt(Math.abs(r.ratio - 1) * 100, 0) + ' %).';
        return v === 'more' ? { text: t('mvMore') + pct, cls: 'rt-v-more' } : { text: t('mvLess') + pct, cls: 'rt-v-less' };
    }
    function spatialHtml(r, heading, note) {
        const v = spatialText(r);
        return '<h4>' + esc(heading) + '</h4><p class="rt-note">' + note + '</p><div class="rt-cards">' +
            card(fmt(r.nUsed, 0), t('mtnN')) +
            card(fmt(r.observed, 0) + ' <small>(' + fmt(100 * r.obsShare, 1) + ' %)</small>', t('mtnObs')) +
            card(fmt(r.expected, 0) + ' <small>(' + fmt(100 * r.expShare, 1) + ' %)</small>', t('mtnExp')) +
            card(fmt(r.ratio, 2) + '×', t('tRatio')) +
            card(fmt(r.lo, 2) + '–' + fmt(r.hi, 2) + '×', t('mtnCi')) +
            '</div><div class="rt-verdict ' + v.cls + '">' + esc(v.text) + '</div>';
    }

    function runMountains() {
        busy('rt-mtn-run', true);
        return Promise.all([ensurePop(), ensureMountains()]).then(function () {
            const P = state.pop, frac = P.layers.mountains, items = currentItems();
            if (!frac) throw new Error('nolayer');
            if (!items.length) throw new Error('nodata');
            const cells = [], years = [], inside = [], grp = [];
            let outside = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], c = cellIdxOf(it);
                if (c < 0 || !(it.year > 0)) { outside++; continue; }
                const code = P.isoCodes[P.iso[c]];
                cells.push(c); years.push(it.year); inside.push(it._mt ? 1 : 0); grp.push(code === 'us' ? 1 : (code === 'ca' ? 2 : 3));
            }
            const run = function (g, tile) {
                const sel = [];
                for (let j = 0; j < cells.length; j++) if (!g || grp[j] === g) sel.push(j);
                return RC.spatialCompare(P, frac, Int32Array.from(sel, function (j) { return cells[j]; }), sel.map(function (j) { return years[j]; }),
                    { inside: Uint8Array.from(sel, function (j) { return inside[j]; }), tile: tile });
            };
            const names = t('mtnGroups'), rows = [0, 1, 2, 3].map(function (g) { return { name: names[g], a: run(g, 0), b: run(g, MTN_TILE) }; })
                .filter(function (r, g) { return g === 0 || r.a.nUsed > 0; });
            const all = rows[0];
            const ratioCell = function (r) { return r.expected > 0 ? fmt(r.ratio, 2) + '× <small>(' + fmt(r.lo, 2) + '–' + fmt(r.hi, 2) + ')</small>' : '–'; };

            let html = '<p class="rt-note">' + t('mtnIntro') + '</p>' +
                spatialHtml(all.a, t('mtnHCountry'), t('mtnNoteCountry')) +
                spatialHtml(all.b, t('mtnHLocal')(MTN_TILE), t('mtnNoteLocal')(MTN_TILE)) +
                '<p class="rt-note">' + countTestNote(2) + '</p>' +
                '<h4>' + esc(t('mtnHGroups')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-mtn"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('mtnThGroup')) + '</th><th>' + esc(t('mtnN')) + '</th><th>' + esc(t('mtnThObs')) + '</th><th>' + esc(t('mtnThExp')) + '</th><th>' +
                esc(t('mtnThRatio')) + '</th><th>' + esc(t('mtnThLocal')(MTN_TILE)) + '</th></tr>';
            rows.forEach(function (r) {
                html += '<tr><td>' + esc(r.name) + '</td><td>' + fmt(r.a.nUsed, 0) + '</td><td>' + fmt(100 * r.a.obsShare, 1) + ' %</td><td>' + fmt(100 * r.a.expShare, 1) + ' %</td><td>' +
                    ratioCell(r.a) + '</td><td>' + ratioCell(r.b) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + esc(t('mtnOutside')(outside)) + '</p>' +
                '<div class="rt-method"><p>' + t('mtnCaveat') + '</p><p>' + t('mtnMethod') + '</p><p>' + t('srcPop') + '</p></div>';

            const csv = ['group;reports;in_mountains;observed_share;expected_share_country;ratio_country;ci95_low;ci95_high;ratio_local;local_ci95_low;local_ci95_high'];
            rows.forEach(function (r) {
                csv.push([r.name, r.a.nUsed, r.a.observed, r.a.obsShare.toFixed(5), r.a.expShare.toFixed(5), r.a.ratio.toFixed(4), r.a.lo.toFixed(4), r.a.hi.toFixed(4),
                    r.b.ratio.toFixed(4), r.b.lo.toFixed(4), r.b.hi.toFixed(4)].join(';'));
            });
            openModal(t('mtnTitle'), html, { name: 'uap_mountains_' + all.a.nUsed + '.csv', lines: csv });
            state.charts.push(new Chart($('rt-chart-mtn').getContext('2d'), {
                type: 'bar',
                data: { labels: rows.map(function (r) { return r.name; }), datasets: [
                    { label: t('mtnThObs'), data: rows.map(function (r) { return +(100 * r.a.obsShare).toFixed(2); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 46 },
                    { label: t('mtnThExp'), data: rows.map(function (r) { return +(100 * r.a.expShare).toFixed(2); }), backgroundColor: NEUTRAL, borderRadius: 4, maxBarThickness: 46 }] },
                options: barOptions('', '%', true)
            }));
        }).catch(noData).then(function () { busy('rt-mtn-run', false); });
    }
    // --- noční svícení: podíl hlášení podle úrovně svícení proti podílu obyvatel ---
    function ensureLight() {
        if (state.light) return Promise.resolve(state.light);
        if (state.lightBusy) return state.lightBusy;
        state.lightBusy = ensurePop().then(function () {
            setStatus(t('rtStatusLight'));
            return fetch('data/light.json', { cache: 'no-cache' });
        }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) {
                const Lg = RC.decodeLight(json, state.pop);
                if (!Lg.aligned) throw new Error('light.json neodpovídá population.json');
                state.light = Lg; state.lightBusy = null; setStatus(''); return Lg;
            })
            .catch(function (err) { state.lightBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: noční svícení se nepodařilo načíst:', err); throw err; });
        return state.lightBusy;
    }

    function runLight() {
        busy('rt-light-run', true);
        return ensureLight().then(function () {
            const P = state.pop, Lg = state.light, items = currentItems();
            if (!items.length) throw new Error('nodata');
            const cells = [], years = [], cls = [], us = [];
            let outside = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], c = cellIdxOf(it), k = lightOf(it);
                if (c < 0 || k < 0 || !(it.year > 0)) { outside++; continue; }
                cells.push(c); years.push(it.year); cls.push(k); us.push(P.isoCodes[P.iso[c]] === 'us' ? 1 : 0);
            }
            const run = function (k, onlyUs) {
                const sel = [];
                for (let j = 0; j < cells.length; j++) if (!onlyUs || us[j]) sel.push(j);
                return RC.spatialCompare(P, Lg.shares[k], Int32Array.from(sel, function (j) { return cells[j]; }), sel.map(function (j) { return years[j]; }),
                    { inside: Uint8Array.from(sel, function (j) { return cls[j] === k ? 1 : 0; }) });
            };
            const names = t('rtLightLong'), rows = [0, 1, 2, 3].map(function (k) { return { name: names[k], a: run(k, false), u: run(k, true) }; });
            const ratioCell = function (r) { return r.expected > 0 ? fmt(r.ratio, 2) + '× <small>(' + fmt(r.lo, 2) + '–' + fmt(r.hi, 2) + ')</small>' : '–'; };
            const word = function (r) { const v = RC.spatialVerdict(r); return t(v === 'more' ? 'lvMore' : (v === 'less' ? 'lvLess' : (v === 'none' ? 'lvNone' : 'lvWeak'))); };

            let html = '<p class="rt-note">' + t('lightIntro') + '</p><div class="rt-cards">' + card(fmt(cells.length, 0), t('mtnN')) + card(String(Lg.year), t('lightCardYear')) + '</div>' +
                '<h4>' + esc(t('lightHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-light"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('lightThClass')) + '</th><th>' + esc(t('lightThObs')) + '</th><th>' + esc(t('lightThExp')) + '</th><th>' +
                esc(t('mtnThRatio')) + '</th><th>' + esc(t('lightThVerdict')) + '</th><th>' + esc(t('lightThUs')) + '</th></tr>';
            rows.forEach(function (r) {
                html += '<tr><td>' + esc(r.name) + '</td><td>' + fmt(100 * r.a.obsShare, 1) + ' %</td><td>' + fmt(100 * r.a.expShare, 1) + ' %</td><td>' + ratioCell(r.a) +
                    '</td><td>' + esc(word(r.a)) + '</td><td>' + ratioCell(r.u) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + countTestNote(4) + '</p><p class="rt-note">' + esc(t('mtnOutside')(outside)) + '</p>' +
                '<div class="rt-method"><p>' + t('lightCaveat') + '</p><p>' + t('lightMethod') + '</p><p>' + t('srcLight') + ' ' + t('srcPop') + '</p></div>';

            const csv = ['night_light_class;reports_share;population_share;ratio;ci95_low;ci95_high;ratio_usa;usa_ci95_low;usa_ci95_high'];
            rows.forEach(function (r, k) {
                csv.push([k, r.a.obsShare.toFixed(5), r.a.expShare.toFixed(5), r.a.ratio.toFixed(4), r.a.lo.toFixed(4), r.a.hi.toFixed(4), r.u.ratio.toFixed(4), r.u.lo.toFixed(4), r.u.hi.toFixed(4)].join(';'));
            });
            openModal(t('lightTitle'), html, { name: 'uap_night_light_' + cells.length + '.csv', lines: csv });
            state.charts.push(new Chart($('rt-chart-light').getContext('2d'), {
                type: 'bar',
                data: { labels: t('rtLightNames'), datasets: [
                    { label: t('lightThObs'), data: rows.map(function (r) { return +(100 * r.a.obsShare).toFixed(2); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 46 },
                    { label: t('lightThExp'), data: rows.map(function (r) { return +(100 * r.a.expShare).toFixed(2); }), backgroundColor: NEUTRAL, borderRadius: 4, maxBarThickness: 46 }] },
                options: barOptions(t('lightThClass'), '%', true)
            }));
        }).catch(noData).then(function () { busy('rt-light-run', false); });
    }

    // --- vzdálenostní profil: hlášení podle vzdálenosti od objektů vrstvy proti obyvatelstvu ---
    const NEAR_LAYERS = ['airports', 'nuclear', 'military', 'faults', 'coast', 'power'];
    const NEAR_ORDER = [1, 2, 3, 4, 0];                                   // pořadí pásem ve výpisu
    const NEAR_CSV = ['200+', '0-25', '25-50', '50-100', '100-200'];      // podle čísla třídy
    const NEAR_COLOR = '#8e24aa';                                         // objekty vrstvy na mapě: odlišná od shluků (oranžová, žlutá, zelená) i od mřížky (modrá)
    const NEAR_TILE = 5;                                                  // "okolí" pro srovnání uvnitř regionu, ve stupních

    function ensureNear(id) {
        if (state.near[id]) return Promise.resolve(state.near[id]);
        if (state.nearBusy[id]) return state.nearBusy[id];
        state.nearBusy[id] = ensurePop().then(function () {
            setStatus(t('rtStatusNear'));
            return fetch('data/layers/' + id + '.json', { cache: 'no-cache' });
        }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) {
                const Lg = RC.decodeLight(json, state.pop);
                if (!Lg.aligned) throw new Error('vrstva ' + id + ' neodpovídá population.json');
                state.near[id] = Lg; state.nearBusy[id] = null; setStatus(''); return Lg;
            })
            .catch(function (err) { state.nearBusy[id] = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: vrstvu se nepodařilo načíst:', err); throw err; });
        return state.nearBusy[id];
    }

    // Objekty vybrané vrstvy na mapě
    function drawNear() {
        const m = theMap();
        if (!m) return;
        if (state.nearGroup) { m.removeLayer(state.nearGroup); state.nearGroup = null; }
        const Lg = state.near[state.nearId];
        if (!state.nearShow || !Lg || !Lg.features || !Lg.features.items.length) { updateLegend(); return; }
        if (!state.nearRenderer) {
            m.createPane('rtNearPane'); m.getPane('rtNearPane').style.zIndex = 460;
            state.nearRenderer = L.canvas({ pane: 'rtNearPane', padding: 0.2 });
        }
        const group = L.layerGroup(), lines = Lg.features.type === 'lines';
        Lg.features.items.forEach(function (f) {
            if (lines) {
                group.addLayer(L.polyline(f, { renderer: state.nearRenderer, pane: 'rtNearPane', color: NEAR_COLOR, weight: 1.8, opacity: 0.9, interactive: false }));
            } else {
                const mk = L.circleMarker([f[0], f[1]], { renderer: state.nearRenderer, pane: 'rtNearPane', radius: 6, color: '#ffffff', weight: 2, fillColor: NEAR_COLOR, fillOpacity: 1, bubblingMouseEvents: false });
                mk.bindTooltip(String(f[2]) + (typeof f[3] === 'number' ? ' (' + fmt(f[3], 0) + ' km²)' : (f[3] && f[3].length > 1 ? ' (' + f[3] + ')' : '')));
                group.addLayer(mk);
            }
        });
        state.nearGroup = group.addTo(m);
        updateLegend();
    }

    function runNear() {
        const id = state.nearId;
        busy('rt-near-run', true);
        return ensureNear(id).then(function () {
            const P = state.pop, Lg = state.near[id], items = currentItems();
            if (!items.length) throw new Error('nodata');
            const usOnly = Lg.scope === 'us';
            const cells = [], years = [], band = [];
            let outside = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], c = cellIdxOf(it), b = nearOf(it, id);
                if (c < 0 || b < 0 || !(it.year > 0)) { outside++; continue; }
                if (usOnly && P.isoCodes[P.iso[c]] !== 'us') continue;
                cells.push(c); years.push(it.year); band.push(b);
            }
            if (!cells.length) throw new Error('nodata');
            const cellArr = Int32Array.from(cells);
            const run = function (k, tile) {
                return RC.spatialCompare(P, Lg.shares[k], cellArr, years, { tile: tile, inside: Uint8Array.from(band, function (b) { return b === k ? 1 : 0; }) });
            };
            const names = t('nearBands'), rows = NEAR_ORDER.map(function (k) { return { k: k, name: names[k], a: run(k, 0), u: run(k, NEAR_TILE) }; });
            const ratioCell = function (r) { return r && r.expected > 0 ? fmt(r.ratio, 2) + '× <small>(' + fmt(r.lo, 2) + '–' + fmt(r.hi, 2) + ')</small>' : '–'; };
            const word = function (r) { const v = RC.spatialVerdict(r); return t(v === 'more' ? 'lvMore' : (v === 'less' ? 'lvLess' : (v === 'none' ? 'lvNone' : 'lvWeak'))); };

            let html = '<p class="rt-note">' + t('nearIntro') + (usOnly ? ' ' + t('nearUsOnly') : '') + '</p><div class="rt-cards">' + card(fmt(cells.length, 0), t('mtnN')) +
                (Lg.features.items.length ? card(fmt(Lg.features.items.length, 0), t('nearCardObjects')) : '') + '</div>' +
                '<h4>' + esc(t('nearHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-near"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('nearThBand')) + '</th><th>' + esc(t('lightThObs')) + '</th><th>' + esc(t('lightThExp')) + '</th><th>' +
                esc(t('mtnThRatio')) + '</th><th>' + esc(t('lightThVerdict')) + '</th><th>' + esc(t('nearThLocal')(NEAR_TILE)) + '</th></tr>';
            rows.forEach(function (r) {
                html += '<tr><td>' + esc(r.name) + '</td><td>' + fmt(100 * r.a.obsShare, 1) + ' %</td><td>' + fmt(100 * r.a.expShare, 1) + ' %</td><td>' + ratioCell(r.a) +
                    '</td><td>' + esc(word(r.a)) + '</td><td>' + ratioCell(r.u) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + countTestNote(rows.length) + '</p>' +
                '<div class="rt-method"><p>' + t('nearCaveat') + ' ' + t('nearNote_' + id) + '</p><p>' + t('nearMethod') + ' ' + t('nearMethodLocal')(NEAR_TILE) + '</p><p>' + t('nearSrc_' + id) + ' ' + t('srcPop') + '</p></div>';

            const csv = ['layer;distance_band_km;reports_share;population_share;ratio;ci95_low;ci95_high;ratio_within_region;region_ci95_low;region_ci95_high'];
            rows.forEach(function (r) {
                csv.push([id, NEAR_CSV[r.k], r.a.obsShare.toFixed(5), r.a.expShare.toFixed(5), r.a.ratio.toFixed(4), r.a.lo.toFixed(4), r.a.hi.toFixed(4)]
                    .concat([r.u.ratio.toFixed(4), r.u.lo.toFixed(4), r.u.hi.toFixed(4)]).join(';'));
            });
            openModal(t('nearTitle') + ': ' + t('nearNames')[id], html, { name: 'uap_distance_' + id + '_' + cells.length + '.csv', lines: csv });
            state.charts.push(new Chart($('rt-chart-near').getContext('2d'), {
                type: 'bar',
                data: { labels: rows.map(function (r) { return r.name; }), datasets: [
                    { label: t('lightThObs'), data: rows.map(function (r) { return +(100 * r.a.obsShare).toFixed(2); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 46 },
                    { label: t('lightThExp'), data: rows.map(function (r) { return +(100 * r.a.expShare).toFixed(2); }), backgroundColor: NEUTRAL, borderRadius: 4, maxBarThickness: 46 }] },
                options: barOptions(t('nearThBand'), '%', true)
            }));
        }).catch(noData).then(function () { busy('rt-near-run', false); });
    }

    // --- zemětřesení: hlášení po dnech kolem otřesu ---
    const QUAKE_DAYS = 3;                       // okno filtru a popisku: den otřesu a 3 dny po něm, resp. 3 dny před ním
    const QUAKE_LAG = 30, QUAKE_BASE = 8;       // profil -30 až +30 dnů; srovnávací dny jsou aspoň 8 dnů od otřesu
    const QUAKE_NONE = { after: null, before: null };
    const QUAKE_WINDOWS = [[-3, -1], [0, 0], [1, 3]];

    function ensureQuakes() {
        if (state.quakes) return Promise.resolve(state.quakes);
        if (state.quakeBusy) return state.quakeBusy;
        setStatus(t('rtStatusQuakes'));
        state.quakeBusy = fetch('data/quakes.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) { state.quakes = RC.decodeQuakes(json); state.quakeBusy = null; setStatus(''); return state.quakes; })
            .catch(function (err) { state.quakeBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: zemětřesení se nepodařilo načíst:', err); throw err; });
        return state.quakeBusy;
    }

    function runQuakes() {
        busy('rt-quake-run', true);
        return ensureQuakes().then(function (Q) {
            const items = currentItems(), lat = [], lon = [], day = [];
            let minDay = Infinity, maxDay = -Infinity;
            for (let i = 0; i < items.length; i++) {
                const d = dayOf(items[i]);
                if (d === null || d < Q.minDay - QUAKE_LAG) continue;
                lat.push(items[i].lat); lon.push(items[i].lon); day.push(d);
                if (d < minDay) minDay = d;
                if (d > maxDay) maxDay = d;
            }
            if (!lat.length) throw new Error('nodata');
            // otřesy jen tam, kde hlášení pokrývají celé rozmezí dnů kolem nich
            const sel = RC.selectQuakes(Q, { minMag: state.quakeMag, minDay: Math.max(minDay, Q.minDay) + QUAKE_LAG, maxDay: maxDay - QUAKE_LAG });
            if (!sel.length) throw new Error('nodata');
            const E = RC.epochCounts(Q, sel, RC.bucketPoints(lat, lon, day), state.quakeKm, QUAKE_LAG), prof = RC.epochProfile(E);
            let total = 0, withAny = 0;
            for (let k = 0; k < prof.length; k++) total += prof[k];
            for (let q = 0; q < E.n; q++) { for (let k = 0; k < E.width; k++) if (E.counts[q * E.width + k]) { withAny++; break; } }
            if (!total) throw new Error('nodata');
            const names = t('quakeWindows'), rows = QUAKE_WINDOWS.map(function (w, i) { return { name: names[i], w: w, r: RC.epochSummary(E, w[0], w[1], QUAKE_BASE) }; });
            const word = function (r) {
                if (!(r.inBase >= 20) || r.nActive < 30 || r.lo !== r.lo) return t('lvWeak');
                return t(r.lo > 1 ? 'lvMore' : (r.hi < 1 ? 'lvLess' : 'lvNone'));
            };
            const world = state.quakeMag >= Q.minMag.world;

            let html = '<p class="rt-note">' + t('quakeIntro')(fmt(state.quakeMag, 1), state.quakeKm) + (world ? '' : ' ' + t('quakeBoxOnly')) + '</p>' +
                (state.quakeFilter !== 'all' ? '<p class="rt-note"><strong>' + esc(t('quakeFilterOn')) + '</strong></p>' : '') +
                '<div class="rt-cards">' + card(fmt(sel.length, 0), t('quakeCardN')) + card(fmt(withAny, 0), t('quakeCardAny')) + card(fmt(total, 0), t('quakeCardReports')) + '</div>' +
                '<h4>' + esc(t('quakeHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-quake"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('quakeThWin')) + '</th><th>' + esc(t('quakeThObs')) + '</th><th>' + esc(t('quakeThExp')) + '</th><th>' +
                esc(t('mtnThRatio')) + '</th><th>' + esc(t('quakeThVerdict')) + '</th></tr>';
            rows.forEach(function (x) {
                html += '<tr><td>' + esc(x.name) + '</td><td>' + fmt(x.r.inWin, 0) + '</td><td>' + fmt(x.r.expected, 1) + '</td><td>' +
                    (x.r.ratio === x.r.ratio ? fmt(x.r.ratio, 2) + '× <small>(' + fmt(x.r.lo, 2) + '–' + fmt(x.r.hi, 2) + ')</small>' : '–') + '</td><td>' + esc(word(x.r)) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + countTestNote(rows.length) + '</p>' +
                '<div class="rt-method"><p>' + t('quakeCaveat') + '</p><p>' + t('quakeMethod')(QUAKE_BASE, QUAKE_LAG) + '</p><p>' + t('srcQuake')(Q.meta.generated) + '</p></div>';

            const csv = ['day_offset_from_quake;reports;group'];
            for (let o = -QUAKE_LAG; o <= QUAKE_LAG; o++) csv.push(o + ';' + prof[o + QUAKE_LAG] + ';' + (Math.abs(o) <= 3 ? 'window' : (Math.abs(o) >= QUAKE_BASE ? 'baseline' : 'unused')));
            csv.push('');
            csv.push('window;reports;expected;ratio;ci95_low;ci95_high;quakes;min_magnitude;radius_km');
            rows.forEach(function (x) { csv.push([x.w[0] + '..' + x.w[1], x.r.inWin, x.r.expected.toFixed(2), x.r.ratio.toFixed(4), x.r.lo.toFixed(4), x.r.hi.toFixed(4), sel.length, state.quakeMag, state.quakeKm].join(';')); });
            openModal(t('quakeTitle'), html, { name: 'uap_quakes_M' + state.quakeMag + '_' + state.quakeKm + 'km.csv', lines: csv });

            const labels = [], groups = [[], [], []];
            for (let o = -QUAKE_LAG; o <= QUAKE_LAG; o++) {
                const g = Math.abs(o) <= 3 ? 0 : (Math.abs(o) >= QUAKE_BASE ? 1 : 2);
                labels.push(o > 0 ? '+' + o : String(o));
                for (let k = 0; k < 3; k++) groups[k].push(k === g ? prof[o + QUAKE_LAG] : null);
            }
            const gNames = t('quakeGroups'), gColors = [COLORS[1], COLORS[0], NEUTRAL];
            const options = barOptions(t('quakeXAxis'), t('quakeYAxis'), true);
            state.charts.push(new Chart($('rt-chart-quake').getContext('2d'), {
                type: 'bar',
                data: { labels: labels, datasets: groups.map(function (g, k) { return { label: gNames[k], data: g, backgroundColor: gColors[k], borderRadius: 2, grouped: false, barPercentage: 0.9, categoryPercentage: 1 }; }) },
                options: options
            }));
        }).catch(noData).then(function () { busy('rt-quake-run', false); });
    }

    // --- polární záře: kdy a kde mohla být podle Kp vidět ---
    const AURORA_SUN = -6;                      // Slunce aspoň 6° pod obzorem
    const KP_BANDS = [[0, 3], [3, 5], [5, 7], [7, 10]];

    function ensureAurora() {
        if (state.kp && state.sunReady) return Promise.resolve(state.kp);
        if (state.kpBusy) return state.kpBusy;
        const getKp = state.kp ? Promise.resolve(state.kp) : fetch('kp_data.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) { state.kp = RC.decodeKp(json); return state.kp; });
        state.kpBusy = Promise.all([ensureSun(), getKp]).then(function () {
            const all = data();
            for (let i = 0; i < all.length; i++) all[i]._au = undefined;
            state.kpBusy = null; setStatus(''); return state.kp;
        }).catch(function (err) { state.kpBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: data Kp se nepodařilo načíst:', err); throw err; });
        return state.kpBusy;
    }

    function runAurora() {
        busy('rt-aurora-run', true);
        return ensureAurora().then(function () {
            const items = currentItems(), rows = KP_BANDS.map(function () { return { n: 0, dark: 0, au: 0 }; });
            let n = 0, au = 0, unknown = 0;
            for (let i = 0; i < items.length; i++) {
                const it = items[i], a = auroraOf(it);
                if (a < 0) { unknown++; continue; }
                n++; if (a === 1) au++;
                for (let k = 0; k < KP_BANDS.length; k++) {
                    if (it._ak >= KP_BANDS[k][0] && it._ak < KP_BANDS[k][1]) { rows[k].n++; if (it._sa < AURORA_SUN) rows[k].dark++; if (a === 1) rows[k].au++; break; }
                }
            }
            if (!n) throw new Error('nodata');
            const storm = { n: rows[2].n + rows[3].n, au: rows[2].au + rows[3].au }, names = t('auroraBands');
            const pct = function (a, b) { return b ? fmt(100 * a / b, 1) + ' %' : '–'; };
            let html = '<p class="rt-note">' + t('auroraIntro') + '</p>' + (state.auroraFilter !== 'all' ? '<p class="rt-note"><strong>' + esc(t('auroraFilterOn')) + '</strong></p>' : '') +
                '<div class="rt-cards">' + card(fmt(n, 0), t('auroraCardN')) + card(fmt(au, 0) + ' <small>(' + pct(au, n) + ')</small>', t('auroraCardAu')) +
                card(pct(storm.au, storm.n), t('auroraCardStorm')) + '</div>' +
                '<h4>' + esc(t('auroraHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-aurora"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('auroraThKp')) + '</th><th>' + esc(t('auroraThN')) + '</th><th>' + esc(t('auroraThDark')) + '</th><th>' + esc(t('auroraThAu')) + '</th><th>' + esc(t('dupThShare')) + '</th></tr>';
            rows.forEach(function (r, k) { html += '<tr><td>' + esc(names[k]) + '</td><td>' + fmt(r.n, 0) + '</td><td>' + fmt(r.dark, 0) + '</td><td>' + fmt(r.au, 0) + '</td><td>' + pct(r.au, r.n) + '</td></tr>'; });
            html += '</table><p class="rt-note">' + t('auroraUnknown')(fmt(unknown, 0)) + '</p><div class="rt-method"><p>' + t('auroraCaveat') + '</p><p>' + t('auroraMethod') + '</p><p>' + t('srcKp') + '</p></div>';
            const csv = ['kp_band;reports;reports_in_darkness;aurora_possible;share'];
            rows.forEach(function (r, k) { csv.push(KP_BANDS[k][0] + '-' + (KP_BANDS[k][1] - 1) + ';' + r.n + ';' + r.dark + ';' + r.au + ';' + (r.n ? (r.au / r.n).toFixed(5) : '')); });
            openModal(t('auroraTitle'), html, { name: 'uap_aurora_' + n + '.csv', lines: csv });
            state.charts.push(new Chart($('rt-chart-aurora').getContext('2d'), {
                type: 'bar',
                data: { labels: names, datasets: [{ label: t('auroraYAxis'), data: rows.map(function (r) { return r.n ? +(100 * r.au / r.n).toFixed(2) : 0; }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 60 }] },
                options: barOptions(t('auroraThKp'), '%', false)
            }));
        }).catch(noData).then(function () { busy('rt-aurora-run', false); });
    }

    // --- sluneční erupce: hlášení po dnech kolem silných erupcí ---
    const FLARE_LAG = 30, FLARE_BASE = 8, FLARE_GAP = 14;
    const FLARE_WINDOWS = [[-3, -1], [0, 0], [1, 3]];

    function ensureFlares() {
        if (state.flares) return Promise.resolve(state.flares);
        if (state.flareBusy) return state.flareBusy;
        setStatus(t('rtStatusFlares'));
        state.flareBusy = fetch('data/flares.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) { state.flares = RC.decodeFlares(json); state.flareBusy = null; setStatus(''); return state.flares; })
            .catch(function (err) { state.flareBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: seznam erupcí se nepodařilo načíst:', err); throw err; });
        return state.flareBusy;
    }

    function runFlares() {
        busy('rt-flare-run', true);
        return ensureFlares().then(function (F) {
            const items = currentItems(), days = [];
            let minDay = Infinity, maxDay = -Infinity;
            for (let i = 0; i < items.length; i++) {
                const d = dayOf(items[i]);
                if (d === null || d < F.minDay - FLARE_LAG || d > F.maxDay + FLARE_LAG) continue;
                days.push(d);
                if (d < minDay) minDay = d;
                if (d > maxDay) maxDay = d;
            }
            if (!days.length) throw new Error('nodata');
            const hist = new Int32Array(maxDay - minDay + 1);
            for (let i = 0; i < days.length; i++) hist[days[i] - minDay]++;
            // erupce jen tam, kde hlášení pokrývají celé rozmezí dnů kolem nich
            const sel = RC.selectFlares(F, { minMag: state.flareMag, gapDays: FLARE_GAP, minDay: Math.max(minDay, F.minDay) + FLARE_LAG, maxDay: Math.min(maxDay, F.maxDay) - FLARE_LAG });
            if (!sel.length) throw new Error('nodata');
            const E = RC.dayEpochCounts(hist, minDay, Array.from(sel, function (i) { return F.day[i]; }), FLARE_LAG), prof = RC.epochProfile(E);
            let total = 0, top = sel[0];
            for (let k = 0; k < prof.length; k++) total += prof[k];
            for (let k = 0; k < sel.length; k++) if (F.mag[sel[k]] > F.mag[top]) top = sel[k];
            if (!total) throw new Error('nodata');
            const names = t('flareWindows'), rows = FLARE_WINDOWS.map(function (w, i) { return { name: names[i], w: w, r: RC.epochSummary(E, w[0], w[1], FLARE_BASE) }; });
            const word = function (r) {
                if (!(r.inBase >= 20) || r.nActive < 30 || r.lo !== r.lo) return t('lvWeak');
                return t(r.lo > 1 ? 'lvMore' : (r.hi < 1 ? 'lvLess' : 'lvNone'));
            };
            const cls = RC.flareClass(state.flareMag).replace(/\.0$/, '');

            let html = '<p class="rt-note">' + t('flareIntro')(cls) + '</p>' +
                '<div class="rt-cards">' + card(fmt(sel.length, 0), t('flareCardN')) + card(esc(RC.flareClass(F.mag[top])) + ' <small>(' + isoDay(F.day[top]) + ')</small>', t('flareCardTop')) +
                card(fmt(total, 0), t('flareCardReports')) + '</div>' +
                '<h4>' + esc(t('flareHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-flare"></canvas></div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('quakeThWin')) + '</th><th>' + esc(t('quakeThObs')) + '</th><th>' + esc(t('quakeThExp')) + '</th><th>' +
                esc(t('mtnThRatio')) + '</th><th>' + esc(t('quakeThVerdict')) + '</th></tr>';
            rows.forEach(function (x) {
                html += '<tr><td>' + esc(x.name) + '</td><td>' + fmt(x.r.inWin, 0) + '</td><td>' + fmt(x.r.expected, 1) + '</td><td>' +
                    (x.r.ratio === x.r.ratio ? fmt(x.r.ratio, 2) + '× <small>(' + fmt(x.r.lo, 2) + '–' + fmt(x.r.hi, 2) + ')</small>' : '–') + '</td><td>' + esc(word(x.r)) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + countTestNote(rows.length) + '</p>' +
                '<div class="rt-method"><p>' + t('flareCaveat') + '</p><p>' + t('flareMethod')(FLARE_BASE, FLARE_LAG, FLARE_GAP) + '</p><p>' + t('srcFlare')(F.meta.generated) + '</p></div>';

            const csv = ['day_offset_from_flare;reports;group'];
            for (let o = -FLARE_LAG; o <= FLARE_LAG; o++) csv.push(o + ';' + prof[o + FLARE_LAG] + ';' + (Math.abs(o) <= 3 ? 'window' : (Math.abs(o) >= FLARE_BASE ? 'baseline' : 'unused')));
            csv.push('');
            csv.push('window;reports;expected;ratio;ci95_low;ci95_high;flares;min_class');
            rows.forEach(function (x) { csv.push([x.w[0] + '..' + x.w[1], x.r.inWin, x.r.expected.toFixed(2), x.r.ratio.toFixed(4), x.r.lo.toFixed(4), x.r.hi.toFixed(4), sel.length, cls].join(';')); });
            csv.push('');
            csv.push('flare_day;peak_ut;class');
            for (let k = 0; k < sel.length; k++) { const i = sel[k]; csv.push(isoDay(F.day[i]) + ';' + ('0' + Math.floor(F.minute[i] / 60)).slice(-2) + ':' + ('0' + F.minute[i] % 60).slice(-2) + ';' + RC.flareClass(F.mag[i])); }
            openModal(t('flareTitle'), html, { name: 'uap_flares_' + cls + '.csv', lines: csv });

            const labels = [], groups = [[], [], []];
            for (let o = -FLARE_LAG; o <= FLARE_LAG; o++) {
                const g = Math.abs(o) <= 3 ? 0 : (Math.abs(o) >= FLARE_BASE ? 1 : 2);
                labels.push(o > 0 ? '+' + o : String(o));
                for (let k = 0; k < 3; k++) groups[k].push(k === g ? prof[o + FLARE_LAG] : null);
            }
            const gNames = t('flareGroups'), gColors = [COLORS[1], COLORS[0], NEUTRAL];
            state.charts.push(new Chart($('rt-chart-flare').getContext('2d'), {
                type: 'bar',
                data: { labels: labels, datasets: groups.map(function (g, k) { return { label: gNames[k], data: g, backgroundColor: gColors[k], borderRadius: 2, grouped: false, barPercentage: 0.9, categoryPercentage: 1 }; }) },
                options: barOptions(t('flareXAxis'), t('quakeYAxis'), true)
            }));
        }).catch(noData).then(function () { busy('rt-flare-run', false); });
    }

    // --- duplicity mezi archivy ---
    function archName(it) { return it.src ? (it.src === 'UFOReportCtr' ? 'NUFORC' : it.src.replace(/\d+$/, '')) : null; }

    function ensureDups() {
        const all = data();
        if (!all.length) return Promise.reject(new Error('nodata'));
        if (state.dups && state.dupData === all && state.dupN === all.length) return Promise.resolve(state.dups);
        if (state.dupBusy) return state.dupBusy;
        setStatus(t('rtStatusDups'));
        const n = all.length, ids = new Map(), names = [];
        const inp = { day: new Int32Array(n), lat: new Float32Array(n), lon: new Float32Array(n), minute: new Int16Array(n), arch: new Int32Array(n),
            full: new Uint8Array(n), key: new Int32Array(n), head: new Int32Array(n) };
        const idOf = function (name) { let id = ids.get(name); if (id === undefined) { id = names.length; ids.set(name, id); names.push(name); } return id; };
        for (let i = 0; i < n; i++) {
            const it = all[i], p = RC.parseDt(it.dt), text = textOf(it);
            const hasMeta = !!(it.src || it.typ || it.expl || it.snd || it.col || it.auth), name = archName(it);
            if (it._rd === undefined) it._rd = p ? p.day : null;
            inp.day[i] = p ? p.day : 0; inp.lat[i] = p ? it.lat : NaN; inp.lon[i] = it.lon;
            inp.minute[i] = p && p.hasTime ? p.h * 60 + p.mi : -1;
            inp.full[i] = hasMeta ? 0 : 1;
            inp.arch[i] = name ? idOf(name) : (hasMeta ? -1 : idOf('NUFORC'));
            inp.key[i] = RC.textKey(text); inp.head[i] = RC.textKey(text, 12, 6);
        }
        const arch = inp.arch.slice();
        state.dupBusy = inWorker('dups', inp, function () { return RC.findDuplicates(inp); }).then(function (D) {
            for (let i = 0; i < n; i++) { const it = all[i]; it._dh = D.hidden[i]; it._dk = D.kind[i]; it._dn = D.nArch[i]; it._da = arch[i]; }
            state.dups = { stats: D.stats, names: names }; state.dupData = all; state.dupN = n; state.dupBusy = null; setStatus('');
            return state.dups;
        }).catch(function (err) { state.dupBusy = null; setStatus(t('rtStatusErr'), true); console.warn('Badatelské nástroje: hledání duplicit selhalo:', err); throw err; });
        return state.dupBusy;
    }

    // Výchozí filtr duplicit: spočítá se hned po načtení databáze a mapa se překreslí
    function applyDupDefault() {
        if (state.dupFilter === 'all') return;
        ensureDups().then(function () {
            if (state.dupFilter === 'all') return;
            if (root.TimelinePro && root.TimelinePro.markDirty) root.TimelinePro.markDirty();
            // běží-li mise Hloubkové analýzy, mapa ukazuje její výběr; překreslí se až po zavření zprávy
            if (root.missionRunning || root.isMissionActive) { root.dupRedrawPending = true; return; }
            redrawMap();
        }).catch(function () { state.dupFilter = 'all'; const el = $('rt-dup'); if (el) el.value = 'all'; });
    }

    function runDups() {
        busy('rt-dup-run', true);
        return ensureDups().then(function (D) {
            const all = data(), names = D.names;
            let same = 0, cross = 0, multiVisible = 0;
            const dec = new Map(), per = new Map();
            for (let i = 0; i < all.length; i++) {
                const it = all[i];
                if (!(it.year > 0)) continue;
                const d = Math.floor(it.year / 10) * 10;
                let row = dec.get(d);
                if (!row) { row = [0, 0, 0]; dec.set(d, row); }
                if (it._dk === 1) { same++; row[1]++; } else if (it._dk === 2) { cross++; row[2]++; } else row[0]++;
                if (it._dn >= 2) {
                    if (it._dh !== 1) multiVisible++;
                    if (it._da >= 0) per.set(it._da, (per.get(it._da) || 0) + 1);
                }
            }
            const total = all.length, hiddenAll = same + cross, st = D.stats;
            const decs = Array.from(dec.keys()).sort(function (a, b) { return a - b; });
            const top = Array.from(per.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12);
            const archLabels = t('dupArchCounts');

            let html = '<p class="rt-note">' + t('dupIntro') + '</p><div class="rt-cards">' + card(fmt(total, 0), t('dupCardAll')) + card(fmt(total - hiddenAll, 0), t('dupCardOnce')) +
                card(fmt(100 * hiddenAll / total, 1) + ' %', t('dupCardShare')) + '</div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('dupThKind')) + '</th><th>' + esc(t('dupThN')) + '</th><th>' + esc(t('dupThShare')) + '</th></tr>' +
                '<tr><td>' + esc(t('dupKindSame')) + '</td><td>' + fmt(same, 0) + '</td><td>' + fmt(100 * same / total, 1) + ' %</td></tr>' +
                '<tr><td>' + esc(t('dupKindCross')) + '</td><td>' + fmt(cross, 0) + '</td><td>' + fmt(100 * cross / total, 1) + ' %</td></tr>' +
                '<tr><td>' + esc(t('dupKindMulti')) + '</td><td>' + fmt(multiVisible, 0) + '</td><td>' + fmt(100 * multiVisible / total, 1) + ' %</td></tr></table>' +
                '<h4>' + esc(t('dupHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-dup"></canvas></div>' +
                '<h4>' + esc(t('dupHGroups')) + '</h4><table class="rt-table rt-table-first"><tr><th>' + esc(t('dupThArchN')) + '</th><th>' + esc(t('dupThCases')) + '</th></tr>';
            st.byArch.forEach(function (c, i) { html += '<tr><td>' + esc(archLabels[i]) + '</td><td>' + fmt(c, 0) + '</td></tr>'; });
            html += '</table><h4>' + esc(t('dupHTop')) + '</h4><table class="rt-table rt-table-first"><tr><th>' + esc(t('dupThArch')) + '</th><th>' + esc(t('dupThRecords')) + '</th></tr>';
            top.forEach(function (e) { html += '<tr><td>' + esc(names[e[0]]) + '</td><td>' + fmt(e[1], 0) + '</td></tr>'; });
            html += '</table><div class="rt-method"><p>' + t('dupCaveat') + '</p><p>' + t('dupMethod') + '</p></div>';

            const csv = ['decade;records_kept;duplicates_same_archive;duplicates_other_archive'];
            decs.forEach(function (d) { const r = dec.get(d); csv.push(d + ';' + r[0] + ';' + r[1] + ';' + r[2]); });
            csv.push(''); csv.push('archive;records_in_multi_archive_cases');
            Array.from(per.entries()).sort(function (a, b) { return b[1] - a[1]; }).forEach(function (e) { csv.push(String(names[e[0]]).replace(/;/g, ',') + ';' + e[1]); });
            openModal(t('dupTitle'), html, { name: 'uap_duplicates_' + total + '.csv', lines: csv });
            const kinds = t('dupSeries'), options = barOptions(t('dupXAxis'), t('featYRecords'), true);
            options.scales.x.stacked = true; options.scales.y.stacked = true;
            state.charts.push(new Chart($('rt-chart-dup').getContext('2d'), {
                type: 'bar',
                data: { labels: decs.map(String), datasets: [0, 1, 2].map(function (k) { return { label: kinds[k], data: decs.map(function (d) { return dec.get(d)[k]; }), backgroundColor: COLORS[k], borderColor: '#ffffff', borderWidth: 1, borderRadius: 2 }; }) },
                options: options
            }));
        }).catch(noData).then(function () { busy('rt-dup-run', false); });
    }

    // --- přehled úplnosti údajů a znaků v popisu ---
    function runFeatures() {
        const items = currentItems();
        if (!items.length) { noData(new Error('nodata')); return; }
        const n = items.length, fc = RC.FEATURE_IDS.map(function () { return 0; }), info = [0, 0, 0, 0, 0, 0], cat = { A: 0, B: 0, C: 0 }, byN = [0, 0, 0, 0];
        const dec = new Map();
        for (let i = 0; i < n; i++) {
            const it = items[i], m = featOf(it), c = bitCount(m);
            for (let k = 0; k < fc.length; k++) if (m & (1 << k)) fc[k]++;
            byN[Math.min(2, c)]++;
            if (bitCount(m & RC.OBSERVABLE_MASK) >= 2) byN[3]++;
            if (it.info >= 0 && it.info <= 5) info[it.info]++;
            if (cat[it.category] !== undefined) cat[it.category]++;
            if (it.year > 0) {
                const d = Math.floor(it.year / 10) * 10;
                let row = dec.get(d);
                if (!row) { row = [0, 0, 0]; dec.set(d, row); }
                row[0]++; if (c) row[1]++; row[2] += it.info || 0;
            }
        }
        const names = t('featNames'), decs = Array.from(dec.keys()).sort(function (a, b) { return a - b; }).filter(function (d) { return dec.get(d)[0] >= 100; });
        let html = '<p class="rt-note">' + t('featIntro') + '</p><div class="rt-cards">' + card(fmt(n, 0), t('rateCardN')) + card(fmt(100 * (byN[1] + byN[2]) / n, 1) + ' %', t('featCardAny')) +
            card(fmt(100 * byN[2] / n, 1) + ' %', t('featCardTwo')) + card(fmt(byN[3], 0) + ' <small>(' + fmt(100 * byN[3] / n, 1) + ' %)</small>', t('featCardObs')) + '</div>' +
            '<table class="rt-table rt-table-first"><tr><th>' + esc(t('featThName')) + '</th><th>' + esc(t('dupThN')) + '</th><th>' + esc(t('dupThShare')) + '</th></tr>';
        fc.forEach(function (c, k) { html += '<tr><td>' + esc(names[k]) + '</td><td>' + fmt(c, 0) + '</td><td>' + fmt(100 * c / n, 1) + ' %</td></tr>'; });
        html += '</table><h4>' + esc(t('featHInfo')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-info"></canvas></div>' +
            '<table class="rt-table rt-table-first"><tr><th>' + esc(t('featThCat')) + '</th><th>' + esc(t('dupThN')) + '</th><th>' + esc(t('dupThShare')) + '</th></tr>';
        ['A', 'B', 'C'].forEach(function (c, k) { html += '<tr><td>' + esc(t('featCats')[k]) + '</td><td>' + fmt(cat[c], 0) + '</td><td>' + fmt(100 * cat[c] / n, 1) + ' %</td></tr>'; });
        html += '</table><h4>' + esc(t('featHDecade')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-featdec"></canvas></div>' +
            '<div class="rt-method"><p>' + t('featCaveat') + '</p><p>' + t('featMethod') + ' ' + t('featObsNote') + '</p></div>';
        const csv = ['feature;records;share'];
        fc.forEach(function (c, k) { csv.push(RC.FEATURE_IDS[k] + ';' + c + ';' + (c / n).toFixed(5)); });
        csv.push(''); csv.push('info_score;records'); info.forEach(function (c, k) { csv.push(k + ';' + c); });
        csv.push(''); csv.push('category;records'); ['A', 'B', 'C'].forEach(function (c) { csv.push(c + ';' + cat[c]); });
        csv.push(''); csv.push('decade;records;share_with_feature;mean_info_score');
        decs.forEach(function (d) { const r = dec.get(d); csv.push(d + ';' + r[0] + ';' + (r[1] / r[0]).toFixed(5) + ';' + (r[2] / r[0]).toFixed(3)); });
        openModal(t('featTitle'), html, { name: 'uap_record_quality_' + n + '.csv', lines: csv });
        state.charts.push(new Chart($('rt-chart-info').getContext('2d'), {
            type: 'bar',
            data: { labels: ['0', '1', '2', '3', '4', '5'], datasets: [{ label: t('featYRecords'), data: info, backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 60 }] },
            options: barOptions(t('featXInfo'), t('featYRecords'), false)
        }));
        state.charts.push(new Chart($('rt-chart-featdec').getContext('2d'), {
            type: 'bar',
            data: { labels: decs.map(String), datasets: [{ label: t('featYDecade'), data: decs.map(function (d) { const r = dec.get(d); return +(100 * r[1] / r[0]).toFixed(2); }), backgroundColor: COLORS[0], borderRadius: 4, maxBarThickness: 46 }] },
            options: barOptions(t('dupXAxis'), '%', false)
        }));
    }

    // --- vlny hlášení (ST-DBSCAN) ---
    function isoDay(d) { return RC.dayToDate(d).toISOString().slice(0, 10); }
    function runWaves() {
        busy('rt-wave-run', true);
        return ensureDups().then(function () {
            const src = currentItems(), items = [];
            let minDay = Infinity, maxDay = -Infinity;
            for (let i = 0; i < src.length; i++) {
                const it = src[i], d = dayOf(it);
                if (d === null || it._dh === 1 || !(it.lat >= -90 && it.lat <= 90)) continue;
                items.push(it);
                if (d < minDay) minDay = d;
                if (d > maxDay) maxDay = d;
            }
            if (!items.length) throw new Error('nodata');
            setStatus(t('rtStatusWaves'));
            const inp = { lat: Float32Array.from(items, function (it) { return it.lat; }), lon: Float32Array.from(items, function (it) { return it.lon; }),
                day: Int32Array.from(items, function (it) { return it._rd; }), km: state.waveKm, days: state.waveDays, minPts: state.waveMin, minDay: minDay, maxDay: maxDay };
            const compute = function () {
                const W = RC.stDbscan(inp.lat, inp.lon, inp.day, inp);
                return { labels: W.labels, waves: RC.waveSummaries(W, inp.lat, inp.lon, inp.day, inp) };
            };
            return inWorker('waves', inp, compute).then(function (R) {
                setStatus('');
                const run = ++state.waveRun, waves = R.waves;
                const hadWave = state.waveShow !== null;
                state.waveShow = null; state.waveInfo = null;
                let inWaves = 0;
                const places = new Map();
                for (let i = 0; i < items.length; i++) {
                    const it = items[i], c = R.labels[i];
                    it._wr = run; it._wv = c;
                    if (c < 0) continue;
                    inWaves++;
                    let m = places.get(c);
                    if (!m) { m = new Map(); places.set(c, m); }
                    const place = String(it.city || '').split(',')[0].replace(/\s*\(.*$/, '').trim().toLowerCase() + (it.state ? ', ' + String(it.state).toUpperCase() : (it.country ? ', ' + String(it.country).toUpperCase() : ''));
                    m.set(place, (m.get(place) || 0) + 1);
                }
                waves.forEach(function (w) {
                    let best = '', bn = 0;
                    (places.get(w.id) || new Map()).forEach(function (c, p) { if (c > bn) { bn = c; best = p; } });
                    w.place = best.replace(/(^|[\s-])([a-z])/g, function (x, a, b) { return a + b.toUpperCase(); });
                });
                const shown = waves.slice(0, 60), perYear = new Map();
                waves.forEach(function (w) { const y = RC.dayToDate(w.dayMin).getUTCFullYear(); perYear.set(y, (perYear.get(y) || 0) + 1); });
                const ratioText = function (w) { return w.ratio === Infinity ? t('waveNoBase') : (w.ratio === w.ratio ? fmt(w.ratio, w.ratio >= 10 ? 0 : 1) + '×' : '–'); };
                let html = '<p class="rt-note">' + t('waveIntro')(state.waveMin, state.waveKm, state.waveDays) + '</p><div class="rt-cards">' + card(fmt(waves.length, 0), t('waveCardN')) +
                    card(fmt(inWaves, 0), t('waveCardReports')) + card(fmt(100 * inWaves / items.length, 1) + ' %', t('waveCardShare')) + '</div>';
                if (!waves.length) html += '<p class="rt-note"><strong>' + esc(t('waveNone')) + '</strong></p>';
                else {
                    html += '<h4>' + esc(t('waveHChart')) + '</h4><div class="rt-chart-box"><canvas id="rt-chart-wave"></canvas></div>' +
                        '<h4>' + esc(t('waveHTable')(shown.length, waves.length)) + '</h4><table class="rt-table rt-table-left"><tr><th>#</th><th>' + esc(t('waveThPlace')) + '</th><th>' + esc(t('waveThFrom')) + '</th><th>' +
                        esc(t('waveThDays')) + '</th><th>' + esc(t('waveThN')) + '</th><th>' + esc(t('waveThRadius')) + '</th><th>' + esc(t('waveThRatio')) + '</th><th></th></tr>';
                    shown.forEach(function (w, k) {
                        html += '<tr><td>' + (k + 1) + '</td><td>' + esc(w.place || '–') + '</td><td>' + isoDay(w.dayMin) + '</td><td>' + (w.dayMax - w.dayMin + 1) + '</td><td>' + fmt(w.n, 0) + '</td><td>' +
                            fmt(w.radiusKm, 0) + ' km</td><td>' + esc(ratioText(w)) + '</td><td><button type="button" class="rt-wave-show" data-wave="' + w.id + '">' + esc(t('waveShow')) + '</button> <button type="button" class="rt-wave-play" data-wave="' + w.id + '">' + esc(t('wavePlay')) + '</button></td></tr>';
                    });
                    html += '</table>';
                }
                html += '<div class="rt-method"><p>' + t('waveCaveat') + '</p><p>' + t('waveMethod') + '</p></div>';
                const csv = ['rank;place;first_day;last_day;days;reports;centre_lat;centre_lon;radius_km;usual_reports_in_same_period;ratio'];
                waves.forEach(function (w, k) {
                    csv.push([k + 1, String(w.place || '').replace(/;/g, ','), isoDay(w.dayMin), isoDay(w.dayMax), w.dayMax - w.dayMin + 1, w.n, w.lat.toFixed(3), w.lon.toFixed(3), w.radiusKm.toFixed(0),
                        w.expected === w.expected ? w.expected.toFixed(3) : '', (w.ratio === w.ratio && w.ratio !== Infinity) ? w.ratio.toFixed(2) : ''].join(';'));
                });
                state.waveList = waves;
                openModal(t('waveTitle'), html, { name: 'uap_waves_' + state.waveKm + 'km_' + state.waveDays + 'd_min' + state.waveMin + '.csv', lines: csv });
                if (waves.length) {
                    const years = Array.from(perYear.keys()).sort(function (a, b) { return a - b; }), labels = [];
                    for (let y = years[0]; y <= years[years.length - 1]; y++) labels.push(y);
                    state.charts.push(new Chart($('rt-chart-wave').getContext('2d'), {
                        type: 'bar',
                        data: { labels: labels.map(String), datasets: [{ label: t('waveYAxis'), data: labels.map(function (y) { return perYear.get(y) || 0; }), backgroundColor: COLORS[0], borderRadius: 2 }] },
                        options: barOptions(t('waveXAxis'), t('waveYAxis'), false)
                    }));
                }
                if (hadWave) { redrawMap(); updateLegend(); }
            });
        }).catch(noData).then(function () { busy('rt-wave-run', false); });
    }
    function showWave(id, noRedraw) {
        const w = (state.waveList || []).filter(function (x) { return x.id === id; })[0], m = theMap();
        if (!w) return;
        state.waveShow = id;
        state.waveInfo = (w.place ? w.place + ', ' : '') + isoDay(w.dayMin) + (w.dayMax > w.dayMin ? ' – ' + isoDay(w.dayMax) : '') + ' (' + fmt(w.n, 0) + ')';
        closeModal();
        if (!noRedraw) redrawMap();
        if (m) {
            const dLat = Math.max(0.15, w.radiusKm / 111.19 * 1.2), dLon = dLat / Math.max(0.2, Math.cos(w.lat * Math.PI / 180));
            m.fitBounds([[w.lat - dLat, w.lon - dLon], [w.lat + dLat, w.lon + dLon]], { maxZoom: 11 });
        }
        updateLegend();
    }
    // Vlna v přehrávači: krok po dnech, body se sčítají; filtr vlny zůstane zapnutý
    function playWave(id) {
        const w = (state.waveList || []).filter(function (x) { return x.id === id; })[0], TL = root.TimelinePro;
        if (!w) return;
        if (!TL || !$('tl-step') || !$('timeline-start-year')) { showWave(id); return; }
        showWave(id, true);
        const panel = $('panel-timeline');
        if (panel && panel.style.display !== 'block' && panel.style.display !== 'flex' && typeof root.togglePanel === 'function') root.togglePanel('panel-timeline');
        $('timeline-start-year').value = RC.dayToDate(w.dayMin).getUTCFullYear();
        $('timeline-end-year').value = RC.dayToDate(w.dayMax).getUTCFullYear();
        $('tl-step').value = 'day'; TL.state.step = 'day';
        $('tl-mode').value = 'cumulative'; TL.state.mode = 'cumulative'; TL.state.cum = []; TL.state.cumPos = -1;
        const box = $('tl-win-box'); if (box) box.style.display = 'none';
        TL.pause(); TL.state.pos = -1; TL.state._resumeDay = null; TL.markDirty();
        TL.seek(0);
    }
    function clearWave() { if (state.waveShow === null) return; state.waveShow = null; state.waveInfo = null; redrawMap(); updateLegend(); }

    // Započítá n testů a vrátí upozornění na opakované testování
    function countTestNote(n) { let k = 0; for (let i = 0; i < n; i++) k = countTest(); return t('tMulti')(k); }

    // =========================================================================
    // 9. UŽIVATELSKÉ ROZHRANÍ
    // =========================================================================
    function buildSourceOptions() {
        const sel = $('rt-src'); if (!sel) return false;
        const all = data(); if (!all.length) return false;
        const counts = new Map();
        let none = 0;
        for (let i = 0; i < all.length; i++) { const s = all[i].src; if (s) counts.set(s, (counts.get(s) || 0) + 1); else none++; }
        const top = Array.from(counts.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, TOP_SOURCES);
        state.topSources = top; state.topSet = new Set(top.map(function (e) { return e[0]; }));
        let other = 0; counts.forEach(function (c, s) { if (!state.topSet.has(s)) other += c; });
        state.srcCounts = { none: none, other: other };
        fillSourceOptions();
        return true;
    }
    function fillSourceOptions() {
        const sel = $('rt-src'); if (!sel || !state.topSources) return;
        const keep = state.srcFilter;
        let html = '<option value="all">' + esc(t('rtSrcAll')) + '</option>' +
            '<option value="none">' + esc(t('rtSrcNone')) + ' (' + fmt(state.srcCounts.none, 0) + ')</option>';
        state.topSources.forEach(function (e) { html += '<option value="src:' + esc(e[0]) + '">' + esc(e[0]) + ' (' + fmt(e[1], 0) + ')</option>'; });
        html += '<option value="other">' + esc(t('rtSrcOther')) + ' (' + fmt(state.srcCounts.other, 0) + ')</option>';
        sel.innerHTML = html; sel.value = keep;
    }

    function buildUi() {
        if ($('panel-research')) return;
        const css = document.createElement('style');
        css.textContent =
            '#panel-research{top:120px;left:340px;width:340px;}' +
            '#panel-research h3{color:#4fc3f7;cursor:move;margin:0;padding-right:30px;box-sizing:border-box;}' +
            '#panel-research h4{margin:10px 0 2px;font-size:.9em;color:#4fc3f7;border-top:1px solid #444;padding-top:8px;}' +
            '#panel-research label{font-size:.9em;}' +
            '#panel-research .rt-check{cursor:pointer;display:flex;align-items:center;font-size:.9em;margin-top:6px;}' +
            '#panel-research .rt-check input{width:auto;margin:0 10px 0 0;}' +
            '#panel-research details{font-size:.82em;color:#ccc;margin-top:6px;}#panel-research summary{cursor:pointer;color:#4fc3f7;}' +
            '#rt-events-list{margin:6px 0 0;padding-left:18px;max-height:220px;overflow:auto;}#rt-events-list li{margin:4px 0;}' +
            '#rt-status{font-size:.8em;color:#ffeb3b;min-height:1.2em;}#rt-tests{font-size:.78em;color:#aaa;margin-top:8px;}' +
            '#panel-research button:disabled{opacity:.5;cursor:wait;}' +
            '.rt-popup-line{margin-top:4px;}.rt-popup-ut{color:#aaa;font-size:.85em;}.rt-popup-expl{color:#ffcc80;}' +
            '#rt-legend{position:fixed;left:50%;transform:translateX(-50%);bottom:42px;z-index:3500;display:none;' +
            'background:rgba(33,33,33,.92);color:#f0f0f0;border:1px solid #555;border-radius:6px;padding:4px 10px;font-size:.8em;max-width:94vw;}' +
            '.rt-legend-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;}.rt-legend-row+.rt-legend-row{margin-top:4px;padding-top:4px;border-top:1px solid #555;}' +
            '.rt-legend-item i.rt-sq{border-radius:2px;width:13px;height:13px;}' +
            '#rt-grid-info{font-size:.8em;color:#aaa;min-height:1.1em;margin:2px 0 4px;}' +
            '.rt-table-left td:nth-child(2),.rt-table-left th:nth-child(2),.rt-table-left td:first-child,.rt-table-first td:first-child,.rt-table-first th:first-child{text-align:left;}.rt-card-v small{font-size:.6em;font-weight:normal;color:#555;}' +
            '#rt-modal details{margin:8px 0;}#rt-modal summary{cursor:pointer;color:#1a56b0;}' +
            '.rt-legend-item{display:inline-flex;align-items:center;gap:4px;}.rt-legend-item i{width:11px;height:11px;border-radius:50%;display:inline-block;border:1px solid #fff;}' +
            COLORS.map(function (c, i) { return '.rt-col-' + i + ' svg{fill:' + c + ' !important;stroke:#fff !important;filter:none !important;}'; }).join('') +
            '#rt-modal{display:none;position:fixed;z-index:9000;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,.85);overflow:auto;padding:70px 0 40px;box-sizing:border-box;backdrop-filter:blur(3px);}' +
            '#rt-modal-inner{background:#fefefe;color:#222;margin:auto;padding:20px;border-radius:8px;width:92%;max-width:1000px;box-shadow:0 5px 15px rgba(0,0,0,.5);box-sizing:border-box;}' +
            '#rt-modal-head{display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid #ccc;padding-bottom:10px;margin-bottom:15px;}' +
            '#rt-modal-head h2{margin:0;font-size:1.25em;}#rt-modal-head button{width:auto;margin:0;padding:8px 14px;}' +
            '#rt-modal-close{background-color:#f44336;}#rt-modal-csv{background-color:#3f51b5;}' +
            '#rt-modal h4{margin:20px 0 8px;color:#222;}#rt-modal a{color:#1a56b0;}' +
            '.rt-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;}' +
            '.rt-card{background:#f3f5f7;border:1px solid #d5dbe1;border-radius:6px;padding:10px;text-align:center;}' +
            '.rt-card-v{font-size:1.45em;font-weight:bold;color:#1a237e;}.rt-card-l{font-size:.8em;color:#555;}' +
            '.rt-verdict{margin:12px 0 6px;padding:10px 12px;border-radius:6px;font-weight:bold;border-left:5px solid #607d8b;background:#eceff1;}' +
            '.rt-v-more{border-color:#e53935;background:#ffebee;}.rt-v-less{border-color:#1e88e5;background:#e3f2fd;}.rt-v-weak{border-color:#fb8c00;background:#fff3e0;}' +
            '.rt-note{font-size:.88em;color:#444;}.rt-chart-box{position:relative;height:300px;}.rt-chart-polar{height:420px;}' +
            '.rt-table{border-collapse:collapse;margin:14px 0;font-size:.9em;}.rt-table th,.rt-table td{border:1px solid #ccc;padding:3px 12px;text-align:right;}.rt-table th{background:#eee;}' +
            '.rt-wave-show,.rt-wave-play,.rt-legend-btn{width:auto;flex:none;margin:0;font-size:.85em;padding:2px 8px;border:1px solid #257de0;border-radius:4px;background:#fff;color:#1b64be;cursor:pointer;white-space:nowrap;}.rt-wave-show:hover,.rt-wave-play:hover,.rt-legend-btn:hover{background:#cce3fd;}' +
            '.rt-table-wrap{overflow-x:auto;max-width:100%;}@media (max-width:600px){.rt-table{font-size:.8em;}.rt-table th,.rt-table td{padding:3px 6px;}}' +
            '.rt-method{font-size:.88em;background:#fffde7;border:1px solid #f0e68c;border-radius:6px;padding:8px 12px;margin-top:16px;}.rt-method p{margin:6px 0;}' +
            '@media (max-width:768px){#panel-research{left:50%;width:92%;max-width:400px;top:calc(var(--header-height,60px) + 10px);}#rt-modal{padding-top:20px;}.rt-chart-box{height:240px;}.rt-chart-polar{height:320px;}#rt-modal-head{flex-wrap:wrap;}}';
        document.head.appendChild(css);

        const opt = function (v, key) { return '<option value="' + v + '" data-translate-key="' + key + '"></option>'; };
        const panel = document.createElement('div');
        panel.id = 'panel-research'; panel.className = 'sidebar-panel';
        panel.innerHTML =
            '<button class="panel-close-btn" data-translate-key-aria="ariaClosePanel" aria-label="Zavřít panel" onclick="togglePanel(\'panel-research\')">✕</button>' +
            '<h3 data-translate-key="rtTitle"></h3>' +
            '<div style="font-size:.85em;color:#ccc;" data-translate-key="rtIntro"></div>' +
            '<div id="rt-status" role="status"></div>' +
            '<h4 data-translate-key="rtSecSource"></h4>' +
            '<label for="rt-src" data-translate-key="rtSrcLabel"></label><select id="rt-src"><option value="all"></option></select>' +
            '<label for="rt-expl" data-translate-key="rtExplLabel"></label><select id="rt-expl">' + opt('all', 'rtExplAll') + opt('unexplained', 'rtExplUn') + opt('explained', 'rtExplAny') +
            ['meteor', 'aircraft', 'balloon', 'astro', 'space', 'hoax', 'other'].map(function (g) { return opt(g, 'rtExpl_' + g); }).join('') + '</select>' +
            '<label for="rt-color" data-translate-key="rtColorLabel"></label><select id="rt-color">' + opt('none', 'rtColorNone') + opt('source', 'rtColorSource') + opt('expl', 'rtColorExpl') + '</select>' +
            '<h4 data-translate-key="rtSecSun"></h4>' +
            '<label for="rt-sun" data-translate-key="rtSunLabel"></label><select id="rt-sun">' + opt('all', 'rtSunAll') + opt('day', 'rtSunDay') + opt('twilight', 'rtSunTwilight') + opt('night', 'rtSunNight') + opt('after2', 'rtSunAfter2') + opt('notime', 'rtSunNoTime') + '</select>' +
            '<button id="rt-sun-run" class="primary-button" data-translate-key="rtSunRun"></button>' +
            '<h4 data-translate-key="rtSecLaunch"></h4>' +
            '<label for="rt-launch" data-translate-key="rtLaunchLabel"></label><select id="rt-launch">' + opt('all', 'rtLaunchAll') + opt('hide', 'rtLaunchHide') + opt('starlink', 'rtLaunchStarlink') + opt('launch', 'rtLaunchOnly') + '</select>' +
            '<button id="rt-launch-run" class="primary-button" data-translate-key="rtLaunchRun"></button>' +
            '<h4 data-translate-key="rtSecPop"></h4>' +
            '<label for="rt-grid" data-translate-key="rtGridLabel"></label><select id="rt-grid">' + opt('off', 'rtGridOff') + opt('count', 'rtGridCount') + opt('rate', 'rtGridRate') + '</select>' +
            '<label for="rt-grid-min" data-translate-key="rtGridMinLabel"></label><select id="rt-grid-min"><option value="1000">1 000</option><option value="5000" selected>5 000</option><option value="20000">20 000</option><option value="100000">100 000</option></select>' +
            '<div id="rt-grid-info"></div>' +
            '<button id="rt-rates-run" class="primary-button" data-translate-key="rtRatesRun"></button>' +
            '<button id="rt-mtn-run" class="primary-button" data-translate-key="rtMtnRun"></button>' +
            '<label for="rt-light" data-translate-key="rtLightLabel"></label><select id="rt-light">' + opt('all', 'rtLightAll') + opt('0', 'rtLight0') + opt('1', 'rtLight1') + opt('2', 'rtLight2') + opt('3', 'rtLight3') + '</select>' +
            '<button id="rt-light-run" class="primary-button" data-translate-key="rtLightRun"></button>' +
            '<h4 data-translate-key="rtSecNear"></h4>' +
            '<label for="rt-near-layer" data-translate-key="nearLayerLabel"></label><select id="rt-near-layer">' + NEAR_LAYERS.map(function (id) { return opt(id, 'nearName_' + id); }).join('') + '</select>' +
            '<label class="rt-check"><input type="checkbox" id="rt-near-show"><span data-translate-key="nearShow"></span></label>' +
            '<label for="rt-near-filter" data-translate-key="nearFilterLabel"></label><select id="rt-near-filter">' + opt('all', 'rtLightAll') + NEAR_ORDER.map(function (k) { return opt(String(k), 'nearBand_' + k); }).join('') + '</select>' +
            '<button id="rt-near-run" class="primary-button" data-translate-key="nearRun"></button>' +
            '<h4 data-translate-key="rtSecAurora"></h4>' +
            '<label for="rt-aurora" data-translate-key="auroraLabel"></label><select id="rt-aurora">' + opt('all', 'rtLightAll') + opt('only', 'auroraOnly') + opt('hide', 'auroraHide') + '</select>' +
            '<button id="rt-aurora-run" class="primary-button" data-translate-key="auroraRun"></button>' +
            '<h4 data-translate-key="rtSecFlare"></h4>' +
            '<label for="rt-flare-mag" data-translate-key="flareLabel"></label><select id="rt-flare-mag">' + opt('50', 'flareM5') + opt('100', 'flareX1') + opt('500', 'flareX5') + '</select>' +
            '<button id="rt-flare-run" class="primary-button" data-translate-key="flareRun"></button>' +
            '<h4 data-translate-key="rtSecQuality"></h4>' +
            '<label for="rt-dup" data-translate-key="dupLabel"></label><select id="rt-dup">' + opt('all', 'dupAll') + opt('once', 'dupOnce') + opt('multi', 'dupMulti') + opt('hidden', 'dupHidden') + '</select>' +
            '<button id="rt-dup-run" class="primary-button" data-translate-key="dupRun"></button>' +
            '<label for="rt-info" data-translate-key="infoLabel"></label><select id="rt-info">' + opt('0', 'rtLightAll') + opt('2', 'info2') + opt('3', 'info3') + opt('4', 'info4') + opt('5', 'info5') + '</select>' +
            '<label for="rt-feat" data-translate-key="featLabel"></label><select id="rt-feat">' + opt('all', 'rtLightAll') + opt('any', 'featAny') + opt('two', 'featTwo') + opt('obs2', 'featObs2') +
            RC.FEATURE_IDS.map(function (id, i) { return opt(String(i), 'feat_' + id); }).join('') + '</select>' +
            '<button id="rt-feat-run" class="primary-button" data-translate-key="featRun"></button>' +
            '<h4 data-translate-key="rtSecWave"></h4>' +
            '<label for="rt-wave-min" data-translate-key="waveMinLabel"></label><select id="rt-wave-min"><option value="5" selected>5</option><option value="10">10</option><option value="20">20</option></select>' +
            '<label for="rt-wave-km" data-translate-key="waveKmLabel"></label><select id="rt-wave-km"><option value="25">25 km</option><option value="50" selected>50 km</option><option value="100">100 km</option></select>' +
            '<label for="rt-wave-days" data-translate-key="waveDaysLabel"></label><select id="rt-wave-days">' + opt('1', 'waveD1') + opt('2', 'waveD2') + opt('7', 'waveD7') + '</select>' +
            '<button id="rt-wave-run" class="primary-button" data-translate-key="waveRun"></button>' +
            '<h4 data-translate-key="rtSecQuake"></h4>' +
            '<label for="rt-quake-mag" data-translate-key="quakeMagLabel"></label><select id="rt-quake-mag">' + opt('4.5', 'quakeMag45') + opt('5.5', 'quakeMag55') + opt('6', 'quakeMag60') + opt('7', 'quakeMag70') + '</select>' +
            '<label for="rt-quake-km" data-translate-key="quakeKmLabel"></label><select id="rt-quake-km"><option value="50">50 km</option><option value="100" selected>100 km</option><option value="200">200 km</option><option value="300">300 km</option></select>' +
            '<label for="rt-quake-filter" data-translate-key="quakeFilterLabel"></label><select id="rt-quake-filter">' + opt('all', 'rtLightAll') + opt('after', 'quakeFAfter') + opt('before', 'quakeFBefore') + '</select>' +
            '<button id="rt-quake-run" class="primary-button" data-translate-key="quakeRun"></button>' +
            '<h4 data-translate-key="rtSecEvents"></h4>' +
            '<label class="rt-check"><input type="checkbox" id="rt-events-show" checked><span data-translate-key="rtEventsShow"></span></label>' +
            '<details><summary data-translate-key="rtEventsList"></summary><ul id="rt-events-list"></ul></details>' +
            '<div id="rt-tests"></div>';
        document.body.appendChild(panel);

        const modal = document.createElement('div');
        modal.id = 'rt-modal';
        modal.innerHTML = '<div id="rt-modal-inner"><div id="rt-modal-head"><h2 id="rt-modal-title"></h2><div style="display:flex;gap:6px;">' +
            '<button id="rt-modal-csv" class="custom-button"></button><button id="rt-modal-close" class="custom-button"></button></div></div><div id="rt-modal-body"></div></div>';
        document.body.appendChild(modal);

        // --- obsluha ---
        $('rt-src').addEventListener('change', function () { state.srcFilter = this.value; redrawMap(); });
        $('rt-expl').addEventListener('change', function () { state.explFilter = this.value; redrawMap(); });
        $('rt-color').addEventListener('change', function () { state.colorBy = this.value; redrawMap(); });
        $('rt-sun').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.sunFilter = 'all'; redrawMap(); return; }
            ensureSun().then(function () { state.sunFilter = want; redrawMap(); })
                .catch(function (err) { self.value = 'all'; state.sunFilter = 'all'; setStatus(err && err.message === 'nodata' ? t('rtStatusNoData') : t('rtStatusErr'), true); });
        });
        $('rt-launch').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.launchFilter = 'all'; redrawMap(); return; }
            ensureFlags().then(function () { state.launchFilter = want; redrawMap(); })
                .catch(function (err) { self.value = 'all'; state.launchFilter = 'all'; setStatus(err && err.message === 'nodata' ? t('rtStatusNoData') : t('rtStatusErr'), true); });
        });
        $('rt-grid').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'off') { state.gridMode = 'off'; removeGrid(); return; }
            if (!data().length) { self.value = 'off'; setStatus(t('rtStatusNoData'), true); return; }
            ensurePop().then(function () { state.gridMode = want; drawGrid(); })
                .catch(function () { self.value = 'off'; state.gridMode = 'off'; });
        });
        $('rt-grid-min').addEventListener('change', function () { state.gridMinPop = +this.value; if (state.gridMode !== 'off') scheduleGrid(); });
        $('rt-light').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.lightFilter = 'all'; redrawMap(); return; }
            ensureLight().then(function () { state.lightFilter = want; redrawMap(); })
                .catch(function () { self.value = 'all'; state.lightFilter = 'all'; });
        });
        $('rt-light-run').addEventListener('click', runLight);
        $('rt-near-layer').addEventListener('change', function () {
            state.nearId = this.value;
            const reset = state.nearFilter !== 'all';
            state.nearFilter = 'all'; $('rt-near-filter').value = 'all';
            if (state.nearShow) ensureNear(state.nearId).then(drawNear).catch(function () { }); else drawNear();
            if (reset) redrawMap();
        });
        $('rt-near-show').addEventListener('change', function () {
            const self = this;
            state.nearShow = this.checked;
            if (!state.nearShow) { drawNear(); return; }
            ensureNear(state.nearId).then(drawNear).catch(function () { self.checked = false; state.nearShow = false; });
        });
        $('rt-near-filter').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.nearFilter = 'all'; redrawMap(); return; }
            ensureNear(state.nearId).then(function () { state.nearFilter = want; redrawMap(); })
                .catch(function () { self.value = 'all'; state.nearFilter = 'all'; });
        });
        $('rt-near-run').addEventListener('click', runNear);
        $('rt-quake-mag').addEventListener('change', function () { state.quakeMag = +this.value; if (state.quakeFilter !== 'all') redrawMap(); });
        $('rt-quake-km').addEventListener('change', function () { state.quakeKm = +this.value; if (state.quakeFilter !== 'all') redrawMap(); });
        $('rt-quake-filter').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.quakeFilter = 'all'; redrawMap(); return; }
            ensureQuakes().then(function () { state.quakeFilter = want; redrawMap(); })
                .catch(function () { self.value = 'all'; state.quakeFilter = 'all'; });
        });
        $('rt-quake-run').addEventListener('click', runQuakes);
        $('rt-dup').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.dupFilter = 'all'; redrawMap(); return; }
            ensureDups().then(function () { state.dupFilter = want; redrawMap(); })
                .catch(function () { self.value = 'all'; state.dupFilter = 'all'; });
        });
        $('rt-dup-run').addEventListener('click', runDups);
        $('rt-aurora').addEventListener('change', function () {
            const want = this.value, self = this;
            if (want === 'all') { state.auroraFilter = 'all'; redrawMap(); return; }
            ensureAurora().then(function () { state.auroraFilter = want; redrawMap(); })
                .catch(function () { self.value = 'all'; state.auroraFilter = 'all'; });
        });
        $('rt-aurora-run').addEventListener('click', runAurora);
        $('rt-flare-mag').value = String(state.flareMag);
        $('rt-flare-mag').addEventListener('change', function () { state.flareMag = +this.value; });
        $('rt-flare-run').addEventListener('click', runFlares);
        $('rt-info').addEventListener('change', function () { state.infoMin = +this.value; redrawMap(); });
        $('rt-feat').addEventListener('change', function () { state.featFilter = this.value; redrawMap(); });
        $('rt-feat-run').addEventListener('click', runFeatures);
        $('rt-wave-days').value = '2';
        $('rt-dup').value = state.dupFilter;
        $('rt-wave-min').addEventListener('change', function () { state.waveMin = +this.value; });
        $('rt-wave-km').addEventListener('change', function () { state.waveKm = +this.value; });
        $('rt-wave-days').addEventListener('change', function () { state.waveDays = +this.value; });
        $('rt-wave-run').addEventListener('click', runWaves);
        $('rt-modal-body').addEventListener('click', function (e) {
            const b = e.target && e.target.closest ? e.target.closest('.rt-wave-show,.rt-wave-play') : null;
            if (b) (b.classList.contains('rt-wave-play') ? playWave : showWave)(+b.getAttribute('data-wave'));
        });
        document.addEventListener('click', function (e) { if (e.target && e.target.id === 'rt-wave-clear') clearWave(); });
        $('rt-rates-run').addEventListener('click', runRates);
        $('rt-mtn-run').addEventListener('click', runMountains);
        $('rt-sun-run').addEventListener('click', runSun);
        $('rt-launch-run').addEventListener('click', runStarlink);
        $('rt-events-show').addEventListener('change', function () { state.showEvents = this.checked; redrawCharts(); });
        $('rt-modal-close').addEventListener('click', closeModal);
        $('rt-modal-csv').addEventListener('click', downloadCsv);
        modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.style.display === 'block') closeModal(); });
    }

    function refreshTexts() {
        document.querySelectorAll('#panel-research [data-translate-key]').forEach(function (el) {
            const v = TXT[lang()][el.getAttribute('data-translate-key')];
            if (typeof v === 'string') el.textContent = v;
        });
        fillSourceOptions();
        if (!state.topSources) { const o = document.querySelector('#rt-src option[value="all"]'); if (o) o.textContent = t('rtSrcAll'); }
        const el = $('rt-tests'); if (el) el.textContent = state.tests ? t('rtTests')(state.tests) : '';
        renderEventList(); updateLegend(); redrawCharts();
        if (state.gridStats) { const info = $('rt-grid-info'); if (info) info.textContent = t('rtGridInfo')(state.gridStats.inside, state.gridStats.outside, state.pop.res * state.gridStats.step); }
    }

    const layer = { passesFilter: passesFilter, popupHtml: popupHtml, exportFields: exportFields, colorModeActive: colorModeActive, glColor: glColor, classicIcon: classicIcon, resetFilter: resetFilter, onDataShown: onDataShown };

    function init() {
        buildUi();
        if (typeof makeElementDraggable === 'function') { try { makeElementDraggable('panel-research'); } catch (e) { } }
        const panel = $('panel-research');
        panel.addEventListener('mousedown', function (e) {
            if (!e.target.closest('.panel-close-btn') && typeof bringToFront === 'function') bringToFront(panel);
        });
        if (typeof root.setLanguage === 'function' && !root.setLanguage._rtWrapped) {
            const orig = root.setLanguage;
            const wrapped = function () { const r = orig.apply(this, arguments); try { refreshTexts(); } catch (e) { } return r; };
            Object.keys(orig).forEach(function (k) { wrapped[k] = orig[k]; });
            wrapped._rtWrapped = true; root.setLanguage = wrapped;
        }
        if (typeof Chart !== 'undefined') { try { Chart.register(eventsPlugin); } catch (e) { } }
        refreshTexts();
        loadEvents();
        // Seznam zdrojů sestavit, jakmile je načtená databáze pozorování
        const timer = setInterval(function () { if (buildSourceOptions()) clearInterval(timer); }, 1500);
        const dupTimer = setInterval(function () { if (data().length) { clearInterval(dupTimer); applyDupDefault(); } }, 300);
    }

    if (root.UAPLayers) root.UAPLayers.register(layer);
    root.RT = {
        state: state, layer: layer, ensureSun: ensureSun, ensureLaunches: ensureLaunches, ensureFlags: ensureFlags,
        runSun: runSun, runStarlink: runStarlink, ensurePop: ensurePop, ensureMountains: ensureMountains, ensureLight: ensureLight, runRates: runRates, runMountains: runMountains, runLight: runLight, ensureNear: ensureNear, runNear: runNear, ensureQuakes: ensureQuakes, runQuakes: runQuakes, ensureDups: ensureDups, runDups: runDups, ensureAurora: ensureAurora, runAurora: runAurora, ensureFlares: ensureFlares, runFlares: runFlares, playWave: playWave, featOf: featOf, textOf: textOf, bitCount: bitCount, auroraOf: auroraOf, runFeatures: runFeatures, runWaves: runWaves, showWave: showWave, clearWave: clearWave, drawGrid: drawGrid, countTest: countTest, describeTest: describeTest, testHtml: testHtml,
        eventsForTimeline: eventsForTimeline, fmt: fmt,
        // pro další moduly (usgov_layer.js): stejné okno se zprávou, karty, grafy a počítadlo testů
        openModal: openModal, card: card, barOptions: barOptions, countTestNote: countTestNote, dayOf: dayOf, COLORS: COLORS, NEUTRAL: NEUTRAL
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

})(typeof window !== 'undefined' ? window : globalThis);
