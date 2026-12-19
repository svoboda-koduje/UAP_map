/* ============================================================================
 * UAP MAPA - VLÁDNÍ ARCHIV USA (usgov_layer.js)
 * ----------------------------------------------------------------------------
 * Propojení s analytickou aplikací UAP/UFO Analytics
 * (https://ufo-analytics-frontend.onrender.com/), která rozebírá spisy zveřejněné
 * vládou USA na war.gov/UFO.
 *
 *   - samostatná přepínatelná vrstva spisů na mapě (nemění body civilních
 *     hlášení ani jejich statistiky),
 *   - bublina spisu s českým shrnutím a odkazy do analytické aplikace a na war.gov,
 *   - civilní hlášení kolem vládního případu (okruh km a ±dny) jedním kliknutím,
 *   - v bublině civilního hlášení upozornění na vládní spis ze stejného místa a dnů,
 *   - test: je kolem vládních pozorování víc civilních hlášení než v okolních dnech?
 *   - seznam spisů pro období nastavené na mapě, přehled archivu, export CSV,
 *   - mise v panelu Hloubková analýza a oddíl ve velké zprávě (index.html),
 *   - odkazy z jiné aplikace: ?usgov=<kód spisu> nebo ?lat=..&lon=..&date=RRRR-MM-DD
 *     &windowDays=7&radius=100&highlight=<kód spisu>.
 *
 * Data: data/usgov.json (usgov_update.py, GitHub Action aktualizace_usgov.yml).
 * Výpočty používají research_core.js (RC), okno se zprávou z research_tools.js (RT).
 * ========================================================================== */
(function (root) {
    'use strict';
    const RC = root.RC;
    if (!RC) { console.warn('Vládní archiv USA: chybí research_core.js'); return; }

    const APP = 'https://ufo-analytics-frontend.onrender.com/';
    const REPORT_PDF = '04_hloubkova_analyza_UAP_dat_z_vladniho_webu_USA.pdf';
    const REGION_KM = 300;                  // spis s orientační polohou (stát, moře): okruh nejméně 300 km
    const LAG = 60, BASE_MIN = 15;          // srovnávací dny: 15 až 60 dnů před případem a po něm
    const BLUE_BOOK = /^BlueBook/i;         // civilní záznamy převzaté z Modré knihy (src: BlueBook, BlueBook1, BlueBook3…)

    // =========================================================================
    // 1. TEXTY (CS / EN)
    // =========================================================================
    const TXT = {
        cs: {
            menuUsgov: '🏛️ Vládní archiv USA (war.gov)',
            usgTitle: '🏛️ Vládní archiv USA',
            usgIntro: 'Spisy, které vláda USA zveřejnila na war.gov/UFO, s českými překlady a rozbory z aplikace UAP/UFO Analytics. Vrstva je samostatná: body civilních hlášení ani jejich statistiky nemění.',
            usgShow: 'Zobrazit vládní spisy na mapě',
            usgCatLabel: 'Které spisy:', usgCatObs: 'Jen spisy o pozorování', usgCatAll: 'Všechny spisy s místem',
            usgAgLabel: 'Agentura:', usgAll: '-- Všechny --', usgTypeLabel: 'Typ záznamu:',
            usgRegion: 'Zobrazit i spisy s orientační polohou (stát, moře)',
            usgLegend: '<span class="usg-leg usg-pin">★</span> přesné místo &nbsp; <span class="usg-leg usg-pin usg-region">★</span> orientačně (stát, moře)',
            usgSecCompare: 'Srovnání s civilními hlášeními',
            usgKmLabel: 'Okruh kolem místa spisu:', usgDaysLabel: 'Dny kolem data pozorování:',
            usgD1: '± 1 den', usgD3: '± 3 dny', usgD7: '± 7 dní',
            usgCrossRun: 'Test: víc hlášení kolem vládních případů?',
            usgListRun: 'Seznam spisů', usgPeriodOnly: 'Jen období nastavené na mapě (filtr roků)',
            usgOverviewRun: 'Přehled vládního archivu',
            usgSecApp: 'Analytická aplikace',
            usgOpenApp: 'Otevřít UAP/UFO Analytics ↗', usgOpenPdf: 'Badatelská zpráva o archivu (PDF)',
            usgBack: '↩ Zpět na celou mapu',
            usgStatusLoad: 'Načítám vládní archiv…', usgStatusErr: 'Vládní archiv se nepodařilo načíst.', usgStatusNoData: 'Databáze pozorování se ještě načítá.',
            usgInfo: function (shown, places, none) { return 'Na mapě ' + shown + ' spisů na ' + places + ' místech. Bez polohy ' + none + ' (jsou v seznamu spisů).'; },
            usgSrc: function (n, rel, date) { return 'Stav dat: ' + n + ' spisů, várka ' + rel + ' ze dne ' + date + '. Katalog souřadnice neuvádí: poloha je přiřazená podle místa ve spisu (obec, nebo jen stát či moře).'; },
            // bublina
            usgKicker: 'Vládní archiv USA', usgPlaceExact: 'místo ze spisu', usgPlaceRegion: 'poloha jen orientační (stát, moře)',
            usgDateKind: { pozorovani: 'datum pozorování', dokument: 'datum dokumentu', neurceno: 'význam data neurčen', '': 'význam data neurčen' },
            usgCats: { pozorovani: 'Pozorování / hlášení', vyzkum: 'Technický výzkum', administrativa: 'Administrativa', historie: 'Historický přehled', jine: 'Jiný materiál', '': 'Zatím nezařazeno (čeká na překlad)' },
            usgSumEn: 'Shrnutí zatím jen anglicky (překlad čeká na zpracování).',
            usgObsCount: function (n, d) { return 'Pozorování zmíněná ve spisu: ' + n + (d ? ' (s datem ' + d + ')' : ''); },
            usgBtnApp: 'Český rozbor a zdroje ↗', usgBtnWar: 'war.gov ↗', usgBtnFocus: 'Civilní hlášení kolem',
            usgGroup: function (n) { return n + ' spisů z tohoto místa'; },
            usgNearCivil: 'Vládní spis ze stejného místa a dnů:',
            usgNearCivilDt: function (lag, km) { return (lag === 0 ? 'týž den' : (lag > 0 ? lag + ' d po spisu' : (-lag) + ' d před spisem')) + ', ' + km + ' km'; },
            // ohnisko
            usgFocusNoDate: 'Spis nemá datum pozorování na dny, civilní hlášení k němu nelze přiřadit.',
            usgFocusDone: function (n, title, km, days) { return n + ' civilních hlášení do ' + km + ' km a ± ' + days + ' dnů od spisu „' + title + '“.'; },
            usgFocusDoneNoGeo: function (n, title, days) { return n + ' civilních hlášení kdekoli na světě ± ' + days + ' dnů od spisu „' + title + '“ (spis nemá polohu).'; },
            usgFocusNone: 'V okolí místa a dnů spisu není žádné civilní hlášení.',
            usgFocusPoint: function (n, km, days, date) { return n + ' civilních hlášení do ' + km + ' km a ± ' + days + ' dnů od ' + date + '.'; },
            // přehled
            ovTitle: 'Vládní archiv USA (war.gov/UFO): přehled',
            ovCardDocs: 'spisů v katalogu', ovCardPlace: 'spisů s polohou na mapě', ovCardObs: 'spisů o pozorování', ovCardEvents: 'datovaných pozorování ze stran', ovCardPages: 'rozebraných stran a záběrů',
            ovDecades: 'Spisy a civilní hlášení podle desetiletí (podíl z celku)', ovDecY: 'Podíl z celku (%)',
            ovDsDocs: 'Vládní spisy o pozorování (rok incidentu)', ovDsEvents: 'Datovaná pozorování ve spisech', ovDsCivil: 'Civilní hlášení na mapě',
            ovAgencies: 'Agentury', ovCats: 'Druh spisu', ovTypes: 'Typ záznamu', ovReleases: 'Várky zveřejnění',
            ovThName: 'Položka', ovThN: 'Spisů', ovThDate: 'Zveřejněno',
            ovNote: '<strong>Jak to číst:</strong> graf porovnává tvar rozložení v čase, ne počty. Vládní spisy pokrývají hlavně 40. až 60. léta (Modrá kniha, FBI) a roky po 2020 (AARO). Civilní databáze má těžiště po roce 1995.',
            // seznam
            listTitle: 'Vládní spisy', listTitlePeriod: function (a, b) { return 'Vládní spisy z let ' + a + '–' + b; },
            listIntro: function (n, m) { return 'Spisů: ' + n + '. Datovaných pozorování ze stran spisů: ' + m + '. Filtry agentury, typu a druhu spisu platí podle panelu Vládní archiv USA.'; },
            listThDate: 'Datum', listThTitle: 'Spis', listThPlace: 'Místo', listThAg: 'Agentura', listThType: 'Typ', listThKind: 'Význam data',
            listEvents: 'Datovaná pozorování ze stran spisů', listThText: 'Popis (strojový překlad)', listThDoc: 'Spis',
            listMore: function (n) { return 'Zobrazeno prvních ' + n + ' řádků, celý seznam je v CSV.'; },
            listApp: function (a, b) { return 'Otevřít období ' + a + '–' + b + ' v časové ose UAP/UFO Analytics ↗'; },
            listNone: 'V tomto výběru není žádný spis.',
            // test
            crTitle: 'Civilní hlášení kolem vládních případů',
            crIntro: function (km, d) { return 'Pro každý vládní případ s datem pozorování na dny se spočítají civilní hlášení v okolních dnech (± ' + d + ') a porovnají se s hlášeními z téhož místa 15 až 60 dnů před případem a po něm. Okruh: ' + km + ' km, u orientační polohy (stát, moře) aspoň ' + REGION_KM + ' km.'; },
            crCardDocs: 'spisů s datem a polohou', crCardDays: 'dnů s vládním pozorováním', crCardNear: 'civilních hlášení u případů', crCardWith: 'spisů s aspoň jedním hlášením',
            crThTest: 'Srovnání', crThObs: 'Hlášení v okně', crThExp: 'Očekáváno', crThRatio: 'Poměr (95% interval)', crThVerdict: 'Závěr',
            crRows: ['Místo a čas spisů: všechna hlášení', 'Místo a čas spisů: bez záznamů z Modré knihy', 'Jen čas (celý svět): všechna hlášení', 'Jen čas (celý svět): bez záznamů z Modré knihy'],
            vMore: 'víc, než odpovídá okolním dnům', vLess: 'méně, než odpovídá okolním dnům', vNone: 'v mezích náhody', vWeak: 'málo dat',
            crChart: 'Civilní hlášení po dnech kolem vládních pozorování (součet přes všechny dny, celý svět)', crX: 'dny od data vládního pozorování', crY: 'civilní hlášení',
            crGroups: ['okno ± dny', 'srovnávací dny', 'nepoužito'],
            crDocs: 'Případy s místem a datem', crThCase: 'Spis', crThN: 'Hlášení v okně', crThE: 'Očekáváno', crThShow: '',
            crShow: 'Na mapě',
            crCaveat: '<strong>Pozor na dvojí započtení:</strong> civilní databáze obsahuje i katalogové záznamy z Modré knihy, NICAPu a dalších archivů. Část „civilních“ hlášení je proto týž případ, který je ve vládním spisu. Řádky „bez záznamů z Modré knihy“ tuto hlavní překážku odstraňují. Vládní spisy navíc často vznikly právě proto, že lidé jev hlásili (vlna Washington 1952), takže souběh není nezávislé potvrzení jevu.',
            crMethod: function (lag, base) { return '<strong>Metoda:</strong> u každého případu se hlášení sčítají po dnech od −' + lag + ' do +' + lag + '. Okno jsou dny ± zvolený počet kolem data (u rozpětí dat celé rozpětí), srovnávací dny jsou ' + base + ' až ' + lag + ' dnů od případu. Očekávání = průměr srovnávacích dnů × délka okna, na témže místě, takže hustota osídlení ani roční období výsledek neovlivní. Interval: 1000× náhodný výběr případů s vracením. Časové srovnání používá všechna datovaná pozorování ze stran spisů a hlášení z celého aktuálního výběru bez ohledu na místo.'; },
            crNoData: 'Ve výběru nejsou civilní hlášení z období vládních případů.',
            // mise
            missGroupUsgov: 'Vládní archiv USA (war.gov/UFO)',
            missUsgMap: 'Vládní spisy na mapě', missUsgMapDesc: 'Vrstva spisů a přehled archivu.',
            missUsgCross: 'Civilní hlášení u vládních případů', missUsgCrossDesc: 'Do 100 km a ± 3 dny od spisu.',
            missUsgTest: 'Test souběhu', missUsgTestDesc: 'Víc hlášení než v okolních dnech?',
            missUsgPeriod: 'Vládní spisy pro toto období', missUsgPeriodDesc: 'Podle filtru roků na mapě.',
            repTitleUsgCross: 'Civilní hlášení u vládních případů (war.gov/UFO)',
            repNoteUsgCross: 'Výběr obsahuje civilní hlášení, která leží v okruhu a ve dnech kolem vládního spisu o pozorování s datem na dny (okruh a dny podle panelu Vládní archiv USA, výchozí 100 km a ± 3 dny; u orientační polohy aspoň 300 km). Část z nich může být týž případ jako ve spisu (katalogové záznamy Modré knihy). Vládní spisy zobrazíte v panelu Vládní archiv USA.',
            grandUsgTitle: 'Vládní archiv USA (war.gov/UFO)',
            grandUsgText: function (n, obs, place, ev) { return 'Katalog obsahuje ' + n + ' spisů, z toho ' + obs + ' o pozorování a ' + place + ' s polohou na mapě. Ve spisech je ' + ev + ' datovaných pozorování ze stran. Spisy otevřete v panelu Vládní archiv USA nebo v aplikaci UAP/UFO Analytics.'; },
            grandUsgCross: 'Souběh s civilními hlášeními (okno ± 3 dny):'
        },
        en: {
            menuUsgov: '🏛️ US Government Archive (war.gov)',
            usgTitle: '🏛️ US Government Archive',
            usgIntro: 'Files released by the US government at war.gov/UFO, with Czech translations and analyses from the UAP/UFO Analytics application. The layer is separate: it does not change the civilian report points or their statistics.',
            usgShow: 'Show government files on the map',
            usgCatLabel: 'Which files:', usgCatObs: 'Sighting files only', usgCatAll: 'All files with a location',
            usgAgLabel: 'Agency:', usgAll: '-- All --', usgTypeLabel: 'Record type:',
            usgRegion: 'Also show files with an approximate location (state, sea)',
            usgLegend: '<span class="usg-leg usg-pin">★</span> exact place &nbsp; <span class="usg-leg usg-pin usg-region">★</span> approximate (state, sea)',
            usgSecCompare: 'Comparison with civilian reports',
            usgKmLabel: 'Radius around the file location:', usgDaysLabel: 'Days around the sighting date:',
            usgD1: '± 1 day', usgD3: '± 3 days', usgD7: '± 7 days',
            usgCrossRun: 'Test: more reports around government cases?',
            usgListRun: 'List of files', usgPeriodOnly: 'Only the period set on the map (year filter)',
            usgOverviewRun: 'Government archive overview',
            usgSecApp: 'Analytics application',
            usgOpenApp: 'Open UAP/UFO Analytics ↗', usgOpenPdf: 'Research report on the archive (PDF, Czech)',
            usgBack: '↩ Back to the full map',
            usgStatusLoad: 'Loading the government archive…', usgStatusErr: 'The government archive could not be loaded.', usgStatusNoData: 'The sightings database is still loading.',
            usgInfo: function (shown, places, none) { return shown + ' files at ' + places + ' places on the map. ' + none + ' without a location (see the list of files).'; },
            usgSrc: function (n, rel, date) { return 'Data: ' + n + ' files, release ' + rel + ' of ' + date + '. The catalogue gives no coordinates: the position comes from the place named in the file (a town, or only a state or sea).'; },
            usgKicker: 'US Government Archive', usgPlaceExact: 'place from the file', usgPlaceRegion: 'approximate position only (state, sea)',
            usgDateKind: { pozorovani: 'sighting date', dokument: 'document date', neurceno: 'meaning of date unknown', '': 'meaning of date unknown' },
            usgCats: { pozorovani: 'Sighting / report', vyzkum: 'Technical research', administrativa: 'Administration', historie: 'Historical overview', jine: 'Other material', '': 'Not classified yet (awaiting translation)' },
            usgSumEn: 'Summary in English only (translation pending).',
            usgObsCount: function (n, d) { return 'Sightings mentioned in the file: ' + n + (d ? ' (' + d + ' dated)' : ''); },
            usgBtnApp: 'Czech analysis and sources ↗', usgBtnWar: 'war.gov ↗', usgBtnFocus: 'Civilian reports nearby',
            usgGroup: function (n) { return n + ' files from this place'; },
            usgNearCivil: 'Government file from the same place and days:',
            usgNearCivilDt: function (lag, km) { return (lag === 0 ? 'same day' : (lag > 0 ? lag + ' d after the file' : (-lag) + ' d before the file')) + ', ' + km + ' km'; },
            usgFocusNoDate: 'The file has no day-precise sighting date, so civilian reports cannot be matched to it.',
            usgFocusDone: function (n, title, km, days) { return n + ' civilian reports within ' + km + ' km and ± ' + days + ' days of the file “' + title + '”.'; },
            usgFocusDoneNoGeo: function (n, title, days) { return n + ' civilian reports anywhere in the world within ± ' + days + ' days of the file “' + title + '” (the file has no location).'; },
            usgFocusNone: 'There are no civilian reports near the place and days of the file.',
            usgFocusPoint: function (n, km, days, date) { return n + ' civilian reports within ' + km + ' km and ± ' + days + ' days of ' + date + '.'; },
            ovTitle: 'US Government Archive (war.gov/UFO): overview',
            ovCardDocs: 'files in the catalogue', ovCardPlace: 'files with a map position', ovCardObs: 'sighting files', ovCardEvents: 'dated sightings from pages', ovCardPages: 'analysed pages and clips',
            ovDecades: 'Files and civilian reports by decade (share of total)', ovDecY: 'Share of total (%)',
            ovDsDocs: 'Government sighting files (incident year)', ovDsEvents: 'Dated sightings in the files', ovDsCivil: 'Civilian reports on the map',
            ovAgencies: 'Agencies', ovCats: 'Kind of file', ovTypes: 'Record type', ovReleases: 'Releases',
            ovThName: 'Item', ovThN: 'Files', ovThDate: 'Released',
            ovNote: '<strong>How to read:</strong> the chart compares the shape of the distribution in time, not the counts. The government files cover mainly the 1940s to 1960s (Blue Book, FBI) and the years after 2020 (AARO). The civilian database is concentrated after 1995.',
            listTitle: 'Government files', listTitlePeriod: function (a, b) { return 'Government files from ' + a + '–' + b; },
            listIntro: function (n, m) { return 'Files: ' + n + '. Dated sightings from file pages: ' + m + '. Agency, type and kind filters follow the US Government Archive panel.'; },
            listThDate: 'Date', listThTitle: 'File', listThPlace: 'Place', listThAg: 'Agency', listThType: 'Type', listThKind: 'Date meaning',
            listEvents: 'Dated sightings from file pages', listThText: 'Description (machine translation, Czech)', listThDoc: 'File',
            listMore: function (n) { return 'Showing the first ' + n + ' rows; the full list is in the CSV.'; },
            listApp: function (a, b) { return 'Open ' + a + '–' + b + ' in the UAP/UFO Analytics timeline ↗'; },
            listNone: 'There are no files in this selection.',
            crTitle: 'Civilian reports around government cases',
            crIntro: function (km, d) { return 'For every government case with a day-precise sighting date, civilian reports on the surrounding days (± ' + d + ') are counted and compared with reports from the same place 15 to 60 days before and after. Radius: ' + km + ' km, at least ' + REGION_KM + ' km for an approximate position (state, sea).'; },
            crCardDocs: 'files with a date and position', crCardDays: 'days with a government sighting', crCardNear: 'civilian reports near cases', crCardWith: 'files with at least one report',
            crThTest: 'Comparison', crThObs: 'Reports in window', crThExp: 'Expected', crThRatio: 'Ratio (95% interval)', crThVerdict: 'Verdict',
            crRows: ['Place and time of files: all reports', 'Place and time of files: without Blue Book records', 'Time only (whole world): all reports', 'Time only (whole world): without Blue Book records'],
            vMore: 'more than on the surrounding days', vLess: 'fewer than on the surrounding days', vNone: 'within chance', vWeak: 'too little data',
            crChart: 'Civilian reports by day around government sightings (sum over all days, whole world)', crX: 'days from the government sighting date', crY: 'civilian reports',
            crGroups: ['window ± days', 'comparison days', 'not used'],
            crDocs: 'Cases with a place and date', crThCase: 'File', crThN: 'Reports in window', crThE: 'Expected', crThShow: '',
            crShow: 'On map',
            crCaveat: '<strong>Beware of double counting:</strong> the civilian database also contains catalogue records from Blue Book, NICAP and other archives. Some “civilian” reports are therefore the same case as in the government file. The rows “without Blue Book records” remove the main overlap. Government files also often exist because people reported the phenomenon (the 1952 Washington wave), so coincidence is not independent confirmation.',
            crMethod: function (lag, base) { return '<strong>Method:</strong> for each case, reports are added up by day from −' + lag + ' to +' + lag + '. The window is the chosen ± days around the date (the whole span for a date range); comparison days are ' + base + ' to ' + lag + ' days from the case. Expected = mean of comparison days × window length, at the same place, so population density and season do not affect the result. Interval: 1000× resampling of cases with replacement. The time-only comparison uses all dated sightings from file pages and reports from the whole current selection regardless of place.'; },
            crNoData: 'The selection has no civilian reports from the period of the government cases.',
            missGroupUsgov: 'US Government Archive (war.gov/UFO)',
            missUsgMap: 'Government files on the map', missUsgMapDesc: 'Layer of files and archive overview.',
            missUsgCross: 'Civilian reports at government cases', missUsgCrossDesc: 'Within 100 km and ± 3 days of a file.',
            missUsgTest: 'Coincidence test', missUsgTestDesc: 'More reports than on nearby days?',
            missUsgPeriod: 'Government files for this period', missUsgPeriodDesc: 'Following the map year filter.',
            repTitleUsgCross: 'Civilian reports at government cases (war.gov/UFO)',
            repNoteUsgCross: 'The selection contains civilian reports within the radius and days of a government sighting file with a day-precise date (radius and days from the US Government Archive panel, default 100 km and ± 3 days; at least 300 km for an approximate position). Some of them may be the same case as in the file (Blue Book catalogue records). Show the files in the US Government Archive panel.',
            grandUsgTitle: 'US Government Archive (war.gov/UFO)',
            grandUsgText: function (n, obs, place, ev) { return 'The catalogue holds ' + n + ' files, ' + obs + ' of them on sightings and ' + place + ' with a map position. The files contain ' + ev + ' dated sightings from their pages. Open the files in the US Government Archive panel or in the UAP/UFO Analytics application.'; },
            grandUsgCross: 'Coincidence with civilian reports (window ± 3 days):'
        }
    };

    function lang() { return (typeof currentLanguage !== 'undefined' && currentLanguage === 'en') ? 'en' : 'cs'; }
    function t(key) { return TXT[lang()][key]; }
    function esc(v) { return (typeof escapeHtml === 'function') ? escapeHtml(v == null ? '' : v) : String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
    function fmt(x, d) {
        if (x === null || x === undefined || x !== x) return '–';
        return Number(x).toLocaleString(lang() === 'cs' ? 'cs-CZ' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    }
    function $(id) { return document.getElementById(id); }
    function theMap() { try { return (typeof map !== 'undefined' && map) ? map : null; } catch (e) { return null; } }
    function civil() { try { return (typeof allData !== 'undefined' && allData && allData.length) ? allData : []; } catch (e) { return []; } }
    function rt() { return root.RT && root.RT.openModal ? root.RT : null; }

    try {
        if (typeof translations !== 'undefined') {
            ['cs', 'en'].forEach(function (lg) {
                Object.keys(TXT[lg]).forEach(function (k) { if (typeof TXT[lg][k] === 'string' && translations[lg]) translations[lg][k] = TXT[lg][k]; });
            });
        }
    } catch (e) { /* překlady nejsou kritické */ }

    // =========================================================================
    // 2. STAV A NAČTENÍ DAT
    // =========================================================================
    const state = {
        data: null, busy: null, show: false, cat: 'obs', ag: 'all', type: 'all', region: true, km: 100, days: 3, periodOnly: true,
        group: null, govBucket: null, civBucket: null, civKey: null, focus: false, lastCross: null
    };

    function dayFromIso(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
        return m ? RC.dayIndex(+m[1], +m[2], +m[3]) : null;
    }

    function ensure() {
        if (state.data) return Promise.resolve(state.data);
        if (state.busy) return state.busy;
        setStatus(t('usgStatusLoad'));
        state.busy = fetch('data/usgov.json', { cache: 'no-cache' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(function (json) {
                json.docs.forEach(function (d, i) {
                    d.i = i;
                    d.day = dayFromIso(d.date);
                    d.endDay = d.end ? dayFromIso(d.end) : d.day;
                    if (d.endDay === null) d.endDay = d.day;
                });
                json.events.forEach(function (e) { e.day = dayFromIso(e.d); });
                // vládní případy s datem na dny a polohou (pro bublinu civilního hlášení)
                const g = json.docs.filter(function (d) { return d.dayOk && d.lat !== null; });
                json.geoCases = g;
                state.govBucket = RC.bucketPoints(g.map(function (d) { return d.lat; }), g.map(function (d) { return d.lon; }), g.map(function (d) { return d.day; }));
                state.data = json; state.busy = null; setStatus('');
                fillSelects();
                return json;
            })
            .catch(function (err) { state.busy = null; setStatus(t('usgStatusErr'), true); console.warn('Vládní archiv USA: data se nepodařilo načíst:', err); throw err; });
        return state.busy;
    }

    function setStatus(text, isError) {
        const el = $('usg-status'); if (!el) return;
        el.textContent = text || ''; el.style.color = isError ? '#ff8a65' : '#ffeb3b';
    }

    // =========================================================================
    // 3. POMOCNÉ FUNKCE: ODKAZY, DATA, FILTRY
    // =========================================================================
    function appUrl(params) {
        const p = new URLSearchParams(params || {});
        if (lang() === 'en') p.set('lang', 'en');
        const q = p.toString();
        return APP + (q ? '?' + q : '');
    }
    function docAppUrl(d) { return appUrl({ view: 'split', doc: d.id }); }
    function rel(d) { return 'R' + d.rel; }
    function titleOf(d) { return lang() === 'en' ? d.te : d.t; }
    function shortTitle(d, n) { const s = titleOf(d); return s.length > (n || 70) ? s.slice(0, (n || 70) - 1) + '…' : s; }

    function fmtIso(s, prec) {
        if (!s) return '';
        const y = +s.slice(0, 4), mo = +s.slice(5, 7), d = +s.slice(8, 10);
        const dt = new Date(Date.UTC(y, mo - 1, d));
        const loc = lang() === 'cs' ? 'cs-CZ' : 'en-US';
        if (prec === 'year') return String(y);
        if (prec === 'month') return dt.toLocaleDateString(loc, { month: 'long', year: 'numeric', timeZone: 'UTC' });
        return dt.toLocaleDateString(loc, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
    }
    function dateOf(d) {
        if (!d.date) return d.draw || '–';
        if (d.dp === 'range' && d.end && d.end !== d.date) return fmtIso(d.date, 'day') + ' – ' + fmtIso(d.end, 'day');
        return fmtIso(d.date, d.dp);
    }
    function fmtDay(day) { const dt = RC.dayToDate(day); return fmtIso(dt.toISOString().slice(0, 10), 'day'); }

    function passesPanel(d) {
        if (state.cat === 'obs' && d.cat !== 'pozorovani') return false;
        if (state.ag !== 'all' && d.ag !== state.ag) return false;
        if (state.type !== 'all' && d.type !== state.type) return false;
        return true;
    }
    function onMap(d) {
        if (d.lat === null || d.gp === 'none') return false;
        if (d.gp === 'region' && !state.region) return false;
        return passesPanel(d);
    }

    // =========================================================================
    // 4. VRSTVA NA MAPĚ
    // =========================================================================
    function docHtml(d, open) {
        const cats = t('usgCats'), kinds = t('usgDateKind');
        const geo = d.gp === 'place' ? t('usgPlaceExact') : (d.gp === 'region' ? t('usgPlaceRegion') : '');
        const focus = d.dayOk ? '<button class="usg-btn" onclick="USG.focus(' + d.i + ')">' + esc(t('usgBtnFocus')) + '</button>' : '';
        const body =
            '<div class="usg-meta">📅 ' + esc(dateOf(d)) + ' <small>(' + esc(kinds[d.dk] || kinds['']) + ')</small></div>' +
            (d.loc ? '<div class="usg-meta">📍 ' + esc(d.loc) + (geo ? ' <small>(' + esc(geo) + ')</small>' : '') + '</div>' : '') +
            '<div class="usg-meta">🏛️ ' + esc(d.ag) + ' · ' + esc(d.type) + ' · ' + esc(cats[d.cat] || cats['']) + '</div>' +
            (d.sum ? '<p class="usg-sum">' + esc(d.sum) + (d.sumEn && lang() === 'cs' ? ' <em>(' + esc(t('usgSumEn')) + ')</em>' : '') + '</p>' : '') +
            (d.ev ? '<div class="usg-meta"><small>' + esc(t('usgObsCount')(d.ev, d.evd)) + '</small></div>' : '') +
            '<div class="usg-btns"><a class="usg-btn usg-btn-main" href="' + esc(docAppUrl(d)) + '" target="_blank" rel="noopener">' + esc(t('usgBtnApp')) + '</a>' +
            (d.url ? '<a class="usg-btn" href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(t('usgBtnWar')) + '</a>' : '') + focus + '</div>';
        if (open) return '<div class="usg-kicker">🏛️ ' + esc(t('usgKicker')) + ' · ' + esc(rel(d)) + ' · ' + esc(d.code) + '</div><strong class="usg-h">' + esc(titleOf(d)) + '</strong>' + body;
        return '<details class="usg-det"><summary><strong>' + esc(shortTitle(d, 80)) + '</strong> <small>' + esc(dateOf(d)) + '</small></summary>' + body + '</details>';
    }

    function groupHtml(list) {
        if (list.length === 1) return '<div class="usg-pop">' + docHtml(list[0], true) + '</div>';
        list.sort(function (a, b) { return (a.day === null) - (b.day === null) || (a.day || 0) - (b.day || 0); });
        return '<div class="usg-pop"><div class="usg-kicker">🏛️ ' + esc(t('usgKicker')) + '</div><strong class="usg-h">' + esc(t('usgGroup')(list.length)) +
            (list[0].loc ? ' · ' + esc(list[0].loc) : '') + '</strong>' + list.map(function (d) { return docHtml(d, false); }).join('') + '</div>';
    }

    function drawLayer() {
        const m = theMap(); if (!m || typeof L === 'undefined') return;
        if (state.group) { m.removeLayer(state.group); state.group = null; }
        const info = $('usg-info');
        if (!state.show || !state.data) { if (info) info.textContent = ''; return; }
        if (!m.getPane('usgovPane')) { m.createPane('usgovPane').style.zIndex = 640; }
        const groups = new Map();
        let shown = 0, none = 0;
        state.data.docs.forEach(function (d) {
            if (!passesPanel(d)) return;
            if (!onMap(d)) { none++; return; }
            shown++;
            const k = d.lat.toFixed(3) + ',' + d.lon.toFixed(3);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(d);
        });
        const g = L.layerGroup();
        groups.forEach(function (list) {
            const d0 = list[0], exact = list.some(function (d) { return d.gp === 'place'; });
            const icon = L.divIcon({
                className: '', iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -12],
                html: '<div class="usg-pin' + (exact ? '' : ' usg-region') + '">★' + (list.length > 1 ? '<span class="usg-n">' + list.length + '</span>' : '') + '</div>'
            });
            const mk = L.marker([d0.lat, d0.lon], { icon: icon, pane: 'usgovPane', title: list.length > 1 ? t('usgGroup')(list.length) : titleOf(d0), keyboard: true });
            mk.bindPopup(function () { return groupHtml(list.slice()); }, { maxWidth: 360, maxHeight: 380, className: 'usg-popup' });
            mk._usgDocs = list.map(function (d) { return d.i; });
            g.addLayer(mk);
        });
        g.addTo(m);
        state.group = g;
        if (info) info.textContent = t('usgInfo')(fmt(shown, 0), fmt(groups.size, 0), fmt(none, 0));
    }

    function showLayer(on) {
        state.show = on !== false;
        const cb = $('usg-show'); if (cb) cb.checked = state.show;
        if (!state.show) { drawLayer(); return Promise.resolve(); }
        return ensure().then(drawLayer);
    }

    function openPopupFor(i) {
        if (!state.group) return;
        state.group.eachLayer(function (mk) { if (mk._usgDocs && mk._usgDocs.indexOf(i) >= 0) mk.openPopup(); });
    }

    // =========================================================================
    // 5. CIVILNÍ HLÁŠENÍ KOLEM VLÁDNÍHO PŘÍPADU
    // =========================================================================
    function dayOf(it) {
        if (it._rd !== undefined) return it._rd;
        const p = RC.parseDt(it.dt);
        it._rd = p ? p.day : null;
        return it._rd;
    }
    // Zdroj civilních hlášení: stejný jako u misí (ve výchozím stavu každé hlášení jednou)
    function civilSource() {
        try { if (typeof missionSource === 'function') return missionSource(); } catch (e) { }
        return civil();
    }
    function civBucket(src) {
        const key = src.length + ':' + (src[0] && src[0].dt) + ':' + (src[src.length - 1] && src[src.length - 1].dt);
        if (state.civBucket && state.civKey === key && state.civSrc === src) return state.civBucket;
        const lat = new Float64Array(src.length), lon = new Float64Array(src.length), day = new Array(src.length);
        for (let i = 0; i < src.length; i++) { lat[i] = src[i].lat; lon[i] = src[i].lon; day[i] = dayOf(src[i]); }
        state.civBucket = RC.bucketPoints(lat, lon, day); state.civKey = key; state.civSrc = src;
        return state.civBucket;
    }
    function radiusOf(d, km) { return d.gp === 'region' ? Math.max(km, REGION_KM) : km; }

    // Civilní hlášení do km a ±days od případu; bez polohy jen podle dnů
    function nearCivil(src, d, km, days) {
        const out = [];
        if (d.day === null) return out;
        if (d.lat !== null && d.gp !== 'none') {
            const B = civBucket(src);
            RC.forNear(B, d.lat, d.lon, radiusOf(d, km), d.day - days, d.endDay + days, function (i) { out.push(src[i]); });
        } else {
            for (let i = 0; i < src.length; i++) { const x = dayOf(src[i]); if (x !== null && x >= d.day - days && x <= d.endDay + days) out.push(src[i]); }
        }
        return out;
    }

    function showOnMap(items, center, zoom) {
        if (typeof updateMarkers !== 'function') return;
        root.currentlyFilteredData = items;
        updateMarkers(items, true);
        root.isMissionActive = true;
        state.focus = true;
        const back = $('usg-back'); if (back) back.style.display = '';
        const m = theMap(); if (m && center) m.setView(center, zoom || 7);
    }

    function back() {
        state.focus = false;
        const b = $('usg-back'); if (b) b.style.display = 'none';
        setStatus('');
        root.isMissionActive = false;
        if (typeof updateMapWithLoader === 'function') updateMapWithLoader();
    }

    function focus(i, opts) {
        opts = opts || {};
        return ensure().then(function (data) {
            const d = data.docs[i]; if (!d) return;
            if (!civil().length) { setStatus(t('usgStatusNoData'), true); return; }
            if (!d.dayOk && !opts.force) { setStatus(t('usgFocusNoDate'), true); openPanel(); return; }
            const km = opts.km || state.km, days = opts.days || state.days;
            const items = nearCivil(civilSource(), d, km, days);
            openPanel();
            if (!items.length) { setStatus(t('usgFocusNone'), true); }
            else {
                const geo = d.lat !== null && d.gp !== 'none';
                showOnMap(items, geo ? [d.lat, d.lon] : null, d.gp === 'region' ? 5 : 7);
                setStatus(geo ? t('usgFocusDone')(fmt(items.length, 0), shortTitle(d, 60), radiusOf(d, km), days) : t('usgFocusDoneNoGeo')(fmt(items.length, 0), shortTitle(d, 60), days));
            }
            if (!state.show) showLayer(true).then(function () { openPopupFor(i); }); else openPopupFor(i);
        });
    }

    // Ohnisko podle souřadnic a data (odkaz z jiné aplikace)
    function focusPoint(lat, lon, iso, days, km, highlight) {
        return ensure().catch(function () { return null; }).then(function () {
            const day = dayFromIso(iso);
            if (day === null || !(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return;
            const d = { day: day, endDay: day, lat: lat, lon: lon, gp: 'place' };
            const items = nearCivil(civilSource(), d, km, days);
            openPanel();
            if (items.length) showOnMap(items, [lat, lon], 7);
            else { const m = theMap(); if (m) m.setView([lat, lon], 7); }
            setStatus(items.length ? t('usgFocusPoint')(fmt(items.length, 0), km, days, fmtIso(iso, 'day')) : t('usgFocusNone'), !items.length);
            const hd = highlight && state.data ? findDoc(highlight) : null;
            showLayer(true).then(function () { if (hd) openPopupFor(hd.i); });
        });
    }

    function findDoc(code) {
        if (!state.data || !code) return null;
        const c = String(code).toLowerCase();
        return state.data.docs.find(function (d) { return d.id.toLowerCase() === c; }) ||
            state.data.docs.find(function (d) { return d.code.toLowerCase() === c; }) || null;
    }

    // Mise "Civilní hlášení u vládních případů": sjednocení okolí všech případů s datem a polohou
    function selectCross(src) {
        return ensure().then(function (data) {
            src = src || civilSource();
            const seen = new Set(), out = [];
            data.geoCases.forEach(function (d) {
                nearCivil(src, d, state.km, state.days).forEach(function (it) { if (!seen.has(it)) { seen.add(it); out.push(it); } });
            });
            return out;
        });
    }

    // =========================================================================
    // 6. TEST: VÍC HLÁŠENÍ KOLEM VLÁDNÍCH PŘÍPADŮ?
    // =========================================================================
    // units: [{ w: hlášení v okně, b: hlášení ve srovnávacích dnech, nw: dnů okna }]
    function summarize(units, seed) {
        const nBase = 2 * (LAG - BASE_MIN + 1);
        let W = 0, B = 0, E = 0;
        units.forEach(function (u) { W += u.w; B += u.b; E += u.b * u.nw / nBase; });
        const ratio = E > 0 ? W / E : NaN, res = [];
        const rnd = RC.mulberry32(seed || 20261219);
        for (let k = 0; k < 1000 && E > 0; k++) {
            let w = 0, e = 0;
            for (let m = 0; m < units.length; m++) { const u = units[Math.floor(rnd() * units.length)]; w += u.w; e += u.b * u.nw / nBase; }
            if (e > 0) res.push(w / e);
        }
        res.sort(function (a, b) { return a - b; });
        const q = function (f) { return res.length ? res[Math.min(res.length - 1, Math.max(0, Math.round(f * (res.length - 1))))] : NaN; };
        return { w: W, b: B, expected: E, ratio: ratio, lo: q(0.025), hi: q(0.975), n: units.length, active: units.filter(function (u) { return u.w || u.b; }).length };
    }
    function verdict(r) {
        if (!(r.b >= 20) || r.active < 8 || r.lo !== r.lo) return t('vWeak');
        return t(r.lo > 1 ? 'vMore' : (r.hi < 1 ? 'vLess' : 'vNone'));
    }
    function ratioCell(r) { return r.ratio === r.ratio ? fmt(r.ratio, 2) + '× <small>(' + fmt(r.lo, 2) + '–' + fmt(r.hi, 2) + ')</small>' : '–'; }

    // Prostorové srovnání pro jeden případ: počty v okně a ve srovnávacích dnech
    function spatialUnit(B, src, d, km, days, keep) {
        let w = 0, b = 0;
        const items = [];
        RC.forNear(B, d.lat, d.lon, radiusOf(d, km), d.day - LAG, d.endDay + LAG, function (i) {
            const it = src[i]; if (keep && !keep(it)) return;
            const x = B.day[i], o = x < d.day ? x - d.day : (x > d.endDay ? x - d.endDay : 0);
            if (Math.abs(o) <= days) { w++; items.push(it); } else if (Math.abs(o) >= BASE_MIN) b++;
        });
        return { w: w, b: b, nw: 2 * days + 1 + (d.endDay - d.day), items: items };
    }

    // Časové srovnání: civilní hlášení po dnech (celý výběr) kolem každého dne s vládním pozorováním
    function govDays(data) {
        const set = new Set();
        data.events.forEach(function (e) { if (e.day !== null) set.add(e.day); });
        data.docs.forEach(function (d) { if (d.dayOk) for (let x = d.day; x <= d.endDay; x++) set.add(x); });
        return Array.from(set).sort(function (a, b) { return a - b; });
    }
    function perDay(src, keep) {
        const m = new Map();
        for (let i = 0; i < src.length; i++) {
            if (keep && !keep(src[i])) continue;
            const x = dayOf(src[i]); if (x !== null) m.set(x, (m.get(x) || 0) + 1);
        }
        return m;
    }

    function computeCross(km, days) {
        const data = state.data, src = civilSource();
        let minDay = Infinity, maxDay = -Infinity;
        for (let i = 0; i < src.length; i++) { const x = dayOf(src[i]); if (x !== null) { if (x < minDay) minDay = x; if (x > maxDay) maxDay = x; } }
        const inRange = function (x0, x1) { return x0 - LAG >= minDay && x1 + LAG <= maxDay; };
        const noBB = function (it) { return !(it.src && BLUE_BOOK.test(it.src)); };
        const B = civBucket(src);
        const cases = data.geoCases.filter(function (d) { return inRange(d.day, d.endDay); });
        const perCase = cases.map(function (d) { const u = spatialUnit(B, src, d, km, days); return { d: d, u: u, u2: spatialUnit(B, src, d, km, days, noBB) }; });
        const daysList = govDays(data).filter(function (x) { return inRange(x, x); });
        const temporal = function (keep) {
            const m = perDay(src, keep), prof = new Float64Array(2 * LAG + 1);
            const units = daysList.map(function (g) {
                let w = 0, b = 0;
                for (let o = -LAG; o <= LAG; o++) {
                    const c = m.get(g + o) || 0; if (!c) continue;
                    prof[o + LAG] += c;
                    if (Math.abs(o) <= days) w += c; else if (Math.abs(o) >= BASE_MIN) b += c;
                }
                return { w: w, b: b, nw: 2 * days + 1 };
            });
            return { units: units, prof: prof };
        };
        const tAll = temporal(null), tNo = temporal(noBB);
        return {
            km: km, days: days, cases: perCase, daysList: daysList,
            rows: [summarize(perCase.map(function (c) { return c.u; }), 1), summarize(perCase.map(function (c) { return c.u2; }), 2),
                summarize(tAll.units, 3), summarize(tNo.units, 4)],
            prof: tAll.prof
        };
    }

    function runCross() {
        const R = rt(); if (!R) return Promise.resolve();
        busy('usg-cross-run', true);
        return ensure().then(function () {
            if (!civil().length) throw new Error('nodata');
            if (R.state && R.state.dupFilter === 'once' && !R.state.dups && R.ensureDups) return R.ensureDups().catch(function () { });
        }).then(function () {
            const res = computeCross(state.km, state.days);
            if (!res.cases.length && !res.daysList.length) throw new Error('nodata');
            state.lastCross = res;
            const near = res.cases.reduce(function (s, c) { return s + c.u.w; }, 0), withAny = res.cases.filter(function (c) { return c.u.w > 0; }).length;
            const names = t('crRows');
            let html = '<p class="rt-note">' + esc(t('crIntro')(state.km, state.days)) + '</p>' +
                '<div class="rt-cards">' + R.card(fmt(res.cases.length, 0), t('crCardDocs')) + R.card(fmt(withAny, 0), t('crCardWith')) + R.card(fmt(near, 0), t('crCardNear')) + R.card(fmt(res.daysList.length, 0), t('crCardDays')) + '</div>' +
                '<table class="rt-table rt-table-first"><tr><th>' + esc(t('crThTest')) + '</th><th>' + esc(t('crThObs')) + '</th><th>' + esc(t('crThExp')) + '</th><th>' + esc(t('crThRatio')) + '</th><th>' + esc(t('crThVerdict')) + '</th></tr>';
            res.rows.forEach(function (r, k) {
                html += '<tr><td style="text-align:left">' + esc(names[k]) + ' <small>(n = ' + fmt(r.n, 0) + ')</small></td><td>' + fmt(r.w, 0) + '</td><td>' + fmt(r.expected, 1) + '</td><td>' + ratioCell(r) + '</td><td>' + esc(verdict(r)) + '</td></tr>';
            });
            html += '</table><p class="rt-note">' + R.countTestNote(4) + '</p>' +
                '<h4>' + esc(t('crChart')) + '</h4><div class="rt-chart-box"><canvas id="usg-chart-cross"></canvas></div>' +
                '<h4>' + esc(t('crDocs')) + '</h4><table class="rt-table"><tr><th>' + esc(t('listThDate')) + '</th><th>' + esc(t('crThCase')) + '</th><th>' + esc(t('listThPlace')) + '</th><th>' + esc(t('crThN')) + '</th><th>' + esc(t('crThE')) + '</th><th></th></tr>';
            res.cases.slice().sort(function (a, b) { return b.u.w - a.u.w || a.d.day - b.d.day; }).forEach(function (c) {
                const d = c.d, nBase = 2 * (LAG - BASE_MIN + 1);
                html += '<tr><td>' + esc(dateOf(d)) + '</td><td style="text-align:left"><a href="' + esc(docAppUrl(d)) + '" target="_blank" rel="noopener">' + esc(shortTitle(d, 60)) + '</a></td><td style="text-align:left">' + esc(d.loc) + '</td><td>' + fmt(c.u.w, 0) + '</td><td>' + fmt(c.u.b * c.u.nw / nBase, 1) + '</td><td><button class="rt-wave-show" onclick="USG.focusFromModal(' + d.i + ')">' + esc(t('crShow')) + '</button></td></tr>';
            });
            html += '</table><div class="rt-method"><p>' + t('crCaveat') + '</p><p>' + t('crMethod')(LAG, BASE_MIN) + '</p></div>';

            const csv = ['comparison;reports_in_window;baseline_reports;expected;ratio;ci95_low;ci95_high;units;radius_km;window_days'];
            res.rows.forEach(function (r, k) { csv.push(['spatial_all', 'spatial_without_bluebook', 'temporal_all', 'temporal_without_bluebook'][k] + ';' + [r.w, r.b, r.expected.toFixed(2), r.ratio.toFixed(4), r.lo.toFixed(4), r.hi.toFixed(4), r.n, state.km, state.days].join(';')); });
            csv.push('');
            csv.push('code;source_id;date;place;lat;lon;position;reports_in_window;baseline_reports;window_days;analytics_url');
            res.cases.forEach(function (c) { const d = c.d; csv.push([d.code, d.id, d.date, '"' + (d.loc || '').replace(/"/g, '""') + '"', d.lat, d.lon, d.gp, c.u.w, c.u.b, c.u.nw, docAppUrl(d)].join(';')); });
            R.openModal(t('crTitle'), html, { name: 'uap_usgov_coincidence_' + state.km + 'km_' + state.days + 'd.csv', lines: csv });

            const labels = [], groups = [[], [], []];
            for (let o = -LAG; o <= LAG; o++) {
                const g = Math.abs(o) <= state.days ? 0 : (Math.abs(o) >= BASE_MIN ? 1 : 2);
                labels.push(o > 0 ? '+' + o : String(o));
                for (let k = 0; k < 3; k++) groups[k].push(k === g ? res.prof[o + LAG] : null);
            }
            const gn = t('crGroups'), gc = [R.COLORS[1], R.COLORS[0], R.NEUTRAL];
            if (typeof Chart !== 'undefined' && $('usg-chart-cross')) {
                R.state.charts.push(new Chart($('usg-chart-cross').getContext('2d'), {
                    type: 'bar',
                    data: { labels: labels, datasets: groups.map(function (g, k) { return { label: gn[k], data: g, backgroundColor: gc[k], borderRadius: 2, grouped: false, barPercentage: 0.9, categoryPercentage: 1 }; }) },
                    options: R.barOptions(t('crX'), t('crY'), true)
                }));
            }
        }).catch(function (err) { setStatus(err && err.message === 'nodata' ? t('crNoData') : t('usgStatusErr'), true); console.warn(err); })
            .then(function () { busy('usg-cross-run', false); });
    }

    function focusFromModal(i) {
        const m = $('rt-modal'); if (m) m.style.display = 'none';
        return focus(i);
    }

    // =========================================================================
    // 7. SEZNAM SPISŮ A PŘEHLED ARCHIVU
    // =========================================================================
    function mapYears() {
        const v = function (id) { const el = $(id); return el ? el.value : ''; };
        const sy = parseInt(v('specific-year'), 10);
        if (sy > 0) return [sy, sy];
        const a = parseInt(v('year-min'), 10), b = parseInt(v('year-max'), 10);
        return [a > 0 ? a : 1900, b > 0 ? b : new Date().getFullYear()];
    }

    function runList(periodOnly) {
        const R = rt(); if (!R) return Promise.resolve();
        if (periodOnly === undefined) periodOnly = state.periodOnly;
        return ensure().then(function (data) {
            const yr = mapYears(), a = yr[0], b = yr[1];
            const inPeriod = function (d) { return !periodOnly || d.y.some(function (y) { return y >= a && y <= b; }); };
            const docs = data.docs.filter(function (d) { return passesPanel(d) && inPeriod(d); })
                .sort(function (x, y) { return (x.day === null) - (y.day === null) || (x.day || 0) - (y.day || 0); });
            const evs = data.events.filter(function (e) {
                if (!passesPanelNoCat(data.docs[e.doc])) return false;
                const y = +e.d.slice(0, 4); return !periodOnly || (y >= a && y <= b);
            });
            const kinds = t('usgDateKind'), MAX = 400;
            let html = '<p class="rt-note">' + esc(t('listIntro')(fmt(docs.length, 0), fmt(evs.length, 0))) + '</p>';
            if (periodOnly) html += '<p><a class="usg-btn usg-btn-main" href="' + esc(appUrl({ view: 'timeline', start: a, end: b })) + '" target="_blank" rel="noopener">' + esc(t('listApp')(a, b)) + '</a></p>';
            if (!docs.length) html += '<p>' + esc(t('listNone')) + '</p>';
            else {
                html += '<table class="rt-table"><tr><th>' + esc(t('listThDate')) + '</th><th>' + esc(t('listThTitle')) + '</th><th>' + esc(t('listThPlace')) + '</th><th>' + esc(t('listThAg')) + '</th><th>' + esc(t('listThType')) + '</th><th>' + esc(t('listThKind')) + '</th></tr>';
                docs.slice(0, MAX).forEach(function (d) {
                    html += '<tr><td>' + esc(dateOf(d)) + '</td><td style="text-align:left"><a href="' + esc(docAppUrl(d)) + '" target="_blank" rel="noopener">' + esc(shortTitle(d, 80)) + '</a></td><td style="text-align:left">' + esc(d.loc) + '</td><td style="text-align:left">' + esc(d.ag) + '</td><td>' + esc(d.type) + '</td><td>' + esc(kinds[d.dk] || kinds['']) + '</td></tr>';
                });
                html += '</table>' + (docs.length > MAX ? '<p class="rt-note">' + esc(t('listMore')(MAX)) + '</p>' : '');
            }
            if (evs.length) {
                html += '<h4>' + esc(t('listEvents')) + '</h4><table class="rt-table"><tr><th>' + esc(t('listThDate')) + '</th><th>' + esc(t('listThText')) + '</th><th>' + esc(t('listThDoc')) + '</th></tr>';
                evs.slice(0, MAX).forEach(function (e) {
                    const d = data.docs[e.doc], page = /^page:(\d+)$/.exec(e.u || '');
                    const url = appUrl(page ? { view: 'split', doc: d.id, tab: 'analysis', page: page[1] } : { view: 'split', doc: d.id });
                    html += '<tr><td>' + esc(fmtIso(e.d, 'day')) + (e.tm ? ' <small>' + esc(e.tm) + '</small>' : '') + '</td><td style="text-align:left">' + esc(e.txt) + (e.cc ? ' <small>(' + esc(e.cc) + ')</small>' : '') + '</td><td style="text-align:left"><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(d.code) + (page ? ', s. ' + page[1] : '') + '</a></td></tr>';
                });
                html += '</table>' + (evs.length > MAX ? '<p class="rt-note">' + esc(t('listMore')(MAX)) + '</p>' : '');
            }
            const csv = ['record;code;source_id;date;date_precision;date_meaning;title_cs;place;country;lat;lon;position;agency;type;category;release;analytics_url;war_gov_url'];
            const q = function (s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; };
            docs.forEach(function (d) { csv.push(['file', d.code, d.id, d.date || '', d.dp || '', d.dk, q(d.t), q(d.loc), q(d.cc), d.lat === null ? '' : d.lat, d.lon === null ? '' : d.lon, d.gp, q(d.ag), d.type, d.cat, d.rel, docAppUrl(d), d.url].join(';')); });
            evs.forEach(function (e) { const d = data.docs[e.doc]; csv.push(['sighting', d.code, d.id, e.d, 'day', 'pozorovani', q(e.txt), '', q(e.cc), '', '', '', q(d.ag), d.type, d.cat, d.rel, docAppUrl(d), d.url].join(';')); });
            R.openModal(periodOnly ? t('listTitlePeriod')(a, b) : t('listTitle'), html, { name: 'uap_usgov_files' + (periodOnly ? '_' + a + '-' + b : '') + '.csv', lines: csv });
        }).catch(function (err) { console.warn(err); });
    }
    // datovaná pozorování ze stran: spis nemusí být celý o pozorování, platí jen agentura a typ
    function passesPanelNoCat(d) {
        if (state.ag !== 'all' && d.ag !== state.ag) return false;
        if (state.type !== 'all' && d.type !== state.type) return false;
        return true;
    }

    function runOverview() {
        const R = rt(); if (!R) return Promise.resolve();
        return ensure().then(function (data) {
            const docs = data.docs, cats = t('usgCats');
            const count = function (f) { const m = new Map(); docs.forEach(function (d) { const k = f(d); m.set(k, (m.get(k) || 0) + 1); }); return Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; }); };
            const obs = docs.filter(function (d) { return d.cat === 'pozorovani'; });
            const placed = docs.filter(function (d) { return d.gp !== 'none'; }).length;
            const units = docs.reduce(function (s, d) { return s + (d.units || 0); }, 0);
            const D0 = 1940, D1 = 2020, decs = [];
            for (let y = D0; y <= D1; y += 10) decs.push(y);
            const share = function (arr) { const c = decs.map(function () { return 0; }); let n = 0; arr.forEach(function (y) { if (y >= D0 && y < D1 + 10) { c[Math.floor((y - D0) / 10)]++; n++; } }); return c.map(function (v) { return n ? +(100 * v / n).toFixed(1) : 0; }); };
            const civYears = []; civil().forEach(function (it) { if (it.year > 0) civYears.push(it.year); });
            const tbl = function (title, rows, label) {
                return '<div><h4>' + esc(title) + '</h4><table class="rt-table"><tr><th>' + esc(t('ovThName')) + '</th><th>' + esc(t('ovThN')) + '</th></tr>' +
                    rows.map(function (r) { return '<tr><td style="text-align:left">' + esc(label ? label(r[0]) : r[0]) + '</td><td>' + fmt(r[1], 0) + '</td></tr>'; }).join('') + '</table></div>';
            };
            let html = '<div class="rt-cards">' + R.card(fmt(docs.length, 0), t('ovCardDocs')) + R.card(fmt(obs.length, 0), t('ovCardObs')) + R.card(fmt(placed, 0), t('ovCardPlace')) +
                R.card(fmt(data.events.length, 0), t('ovCardEvents')) + R.card(fmt(units, 0), t('ovCardPages')) + '</div>' +
                '<h4>' + esc(t('ovDecades')) + '</h4><div class="rt-chart-box"><canvas id="usg-chart-dec"></canvas></div><p class="rt-note">' + t('ovNote') + '</p>' +
                '<div class="usg-cols">' + tbl(t('ovAgencies'), count(function (d) { return d.ag; })) + tbl(t('ovCats'), count(function (d) { return d.cat; }), function (k) { return cats[k] || cats['']; }) + tbl(t('ovTypes'), count(function (d) { return d.type; })) + '</div>' +
                '<h4>' + esc(t('ovReleases')) + '</h4><table class="rt-table"><tr><th>' + esc(t('ovThName')) + '</th><th>' + esc(t('ovThDate')) + '</th><th>' + esc(t('ovThN')) + '</th></tr>' +
                data.releases.map(function (r) { return '<tr><td><a href="' + esc(appUrl({ release: r.n })) + '" target="_blank" rel="noopener">' + esc('R' + r.n) + '</a></td><td>' + esc(fmtIso(r.date, 'day')) + '</td><td>' + fmt(r.docs, 0) + '</td></tr>'; }).join('') + '</table>' +
                '<div class="rt-method"><p>' + esc(t('usgSrc')(fmt(docs.length, 0), (data.releases[data.releases.length - 1] || {}).n || '–', fmtIso(data.source.latestRelease, 'day'))) +
                ' <a href="' + esc(APP) + '" target="_blank" rel="noopener">UAP/UFO Analytics</a> · <a href="' + REPORT_PDF + '" download>' + esc(t('usgOpenPdf')) + '</a></p></div>';
            R.openModal(t('ovTitle'), html, null);
            if (typeof Chart !== 'undefined' && $('usg-chart-dec')) {
                const docYears = obs.map(function (d) { return d.y[0]; }).filter(Boolean), evYears = data.events.map(function (e) { return +e.d.slice(0, 4); });
                R.state.charts.push(new Chart($('usg-chart-dec').getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels: decs.map(function (y) { return y + '–' + (y + 9); }),
                        datasets: [
                            { label: t('ovDsDocs'), data: share(docYears), backgroundColor: '#f2b705', borderRadius: 3 },
                            { label: t('ovDsEvents'), data: share(evYears), backgroundColor: R.COLORS[1], borderRadius: 3 },
                            { label: t('ovDsCivil'), data: share(civYears), backgroundColor: R.COLORS[0], borderRadius: 3 }]
                    },
                    options: R.barOptions('', t('ovDecY'), true)
                }));
            }
        }).catch(function (err) { console.warn(err); });
    }

    // Oddíl velké zprávy (generateGrandReport v index.html)
    function grandSection() {
        return ensure().then(function (data) {
            const docs = data.docs, obs = docs.filter(function (d) { return d.cat === 'pozorovani'; }).length;
            const placed = docs.filter(function (d) { return d.gp !== 'none'; }).length;
            let cross = '';
            try {
                if (civil().length) {
                    const res = computeCross(100, 3), names = t('crRows');
                    cross = '<p style="margin:8px 0 4px;"><strong>' + esc(t('grandUsgCross')) + '</strong></p><ul style="margin:0 0 0 18px;">' +
                        res.rows.map(function (r, k) { return '<li>' + esc(names[k]) + ': ' + fmt(r.w, 0) + ' / ' + fmt(r.expected, 1) + ' → ' + ratioCell(r) + ', ' + esc(verdict(r)) + '</li>'; }).join('') + '</ul>';
                }
            } catch (e) { console.warn(e); }
            return '<div style="margin: 20px 0; border: 1px solid #f2b705; padding: 12px; border-radius: 5px; page-break-inside: avoid;">' +
                '<h4 style="margin:0 0 6px; color:#333;">🏛️ ' + esc(t('grandUsgTitle')) + '</h4><p style="margin:0; font-size:0.95em;">' +
                esc(t('grandUsgText')(fmt(docs.length, 0), fmt(obs, 0), fmt(placed, 0), fmt(data.events.length, 0))) + '</p>' + cross + '</div>';
        }).catch(function () { return ''; });
    }

    // =========================================================================
    // 8. BUBLINA CIVILNÍHO HLÁŠENÍ (registr UAPLayers)
    // =========================================================================
    const layer = {
        popupHtml: function (it) {
            if (!state.data || !state.govBucket || !it || !(it.lat === it.lat)) return '';
            const day = dayOf(it); if (day === null) return '';
            const near = RC.quakeNear(state.govBucket, day, it.lat, it.lon, 100, 3, 3);
            if (!near) return '';
            const d = state.data.geoCases[near.index];
            return '<div style="margin-top:6px;padding:4px 6px;border-left:3px solid #f2b705;background:rgba(242,183,5,.12);font-size:.9em;">🏛️ ' + esc(t('usgNearCivil')) +
                ' <a href="' + esc(docAppUrl(d)) + '" target="_blank" rel="noopener">' + esc(shortTitle(d, 60)) + '</a> <small>(' + esc(t('usgNearCivilDt')(near.lag, Math.round(near.km))) + ')</small></div>';
        }
    };

    // =========================================================================
    // 9. PANEL
    // =========================================================================
    function busy(id, on) { const b = $(id); if (b) b.disabled = !!on; }
    function openPanel() {
        const p = $('panel-usgov');
        if (p && p.style.display !== 'block' && p.style.display !== 'flex' && typeof root.togglePanel === 'function') root.togglePanel('panel-usgov');
    }

    function fillSelects() {
        const data = state.data; if (!data) return;
        const ag = $('usg-ag'), ty = $('usg-type');
        if (ag) {
            const counts = new Map(); data.docs.forEach(function (d) { counts.set(d.ag, (counts.get(d.ag) || 0) + 1); });
            ag.innerHTML = '<option value="all">' + esc(t('usgAll')) + '</option>' + Array.from(counts.entries()).sort(function (a, b) { return b[1] - a[1]; })
                .map(function (e) { return '<option value="' + esc(e[0]) + '">' + esc(e[0]) + ' (' + e[1] + ')</option>'; }).join('');
            ag.value = state.ag;
        }
        if (ty) {
            ty.innerHTML = '<option value="all">' + esc(t('usgAll')) + '</option>' + ['PDF', 'VID', 'IMG', 'AUD'].map(function (k) { return '<option value="' + k + '">' + k + '</option>'; }).join('');
            ty.value = state.type;
        }
        const src = $('usg-src');
        if (src) src.textContent = t('usgSrc')(fmt(data.docs.length, 0), (data.releases[data.releases.length - 1] || {}).n || '–', fmtIso(data.source.latestRelease, 'day'));
    }

    function buildUi() {
        if ($('panel-usgov')) return;
        const css = document.createElement('style');
        css.textContent =
            '#panel-usgov{top:140px;left:380px;width:340px;}' +
            '#panel-usgov h3{color:#f2b705;cursor:move;margin:0;padding-right:30px;box-sizing:border-box;}' +
            '#panel-usgov h4{margin:10px 0 2px;font-size:.9em;color:#f2b705;border-top:1px solid #444;padding-top:8px;}' +
            '#panel-usgov label{font-size:.9em;}#panel-usgov .rt-check{cursor:pointer;display:flex;align-items:center;font-size:.9em;margin-top:6px;}#panel-usgov .rt-check input{width:auto;margin:0 10px 0 0;}' +
            '#usg-status{font-size:.85em;min-height:1em;margin:4px 0;}#usg-info,#usg-src{font-size:.8em;color:#bbb;margin-top:4px;}#usg-legend{font-size:.8em;color:#ccc;margin-top:4px;}' +
            '.usg-pin{position:relative;width:26px;height:26px;border-radius:50%;background:#0d2b6b;border:2px solid #f2b705;color:#f2b705;display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1;box-shadow:0 0 6px rgba(0,0,0,.7);box-sizing:border-box;}' +
            '.usg-region{background:rgba(13,43,107,.55);border:2px dashed #f2b705;color:#f2b705;}' +
            '.usg-leg{display:inline-flex;width:18px;height:18px;font-size:11px;vertical-align:middle;}' +
            '.usg-n{position:absolute;top:-8px;right:-10px;background:#b71c1c;color:#fff;border-radius:8px;font-size:10px;padding:0 4px;line-height:15px;font-weight:bold;}' +
            '.usg-pop{font-size:13px;line-height:1.35;}.usg-kicker{font-size:11px;color:#f2b705;text-transform:uppercase;letter-spacing:.03em;margin-bottom:2px;}.usg-h{display:block;margin-bottom:4px;}' +
            '.usg-meta{margin:2px 0;}.usg-pop small{color:#aaa;}.usg-sum{margin:6px 0;color:#ddd;}.usg-det{border-top:1px solid #555;padding:4px 0;}.usg-det summary{cursor:pointer;}' +
            '.usg-btns{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}' +
            'a.usg-btn,button.usg-btn{display:inline-block;width:auto;margin:0;font-size:12px;padding:3px 8px;border:1px solid #f2b705;border-radius:4px;background:transparent;color:#f2b705 !important;text-decoration:none;cursor:pointer;line-height:1.3;}' +
            'a.usg-btn-main{background:#f2b705;color:#1a1a1a !important;font-weight:bold;}a.usg-btn:hover,button.usg-btn:hover{filter:brightness(1.15);}#rt-modal a.usg-btn{color:#6b5000 !important;border-color:#b38600;}#rt-modal a.usg-btn-main{color:#1a1a1a !important;}' +
            '#panel-usgov a.usg-btn{margin-top:6px;}#usg-back{margin-top:6px;}' +
            '.usg-cols{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;}';
        document.head.appendChild(css);

        const opt = function (v, key) { return '<option value="' + v + '" data-translate-key="' + key + '">' + esc(t(key)) + '</option>'; };
        const panel = document.createElement('div');
        panel.id = 'panel-usgov'; panel.className = 'sidebar-panel';
        panel.innerHTML =
            '<button class="panel-close-btn" data-translate-key-aria="ariaClosePanel" aria-label="Zavřít panel" onclick="togglePanel(\'panel-usgov\')">✕</button>' +
            '<h3 data-translate-key="usgTitle">' + esc(t('usgTitle')) + '</h3>' +
            '<div style="font-size:.85em;color:#ccc;" data-translate-key="usgIntro">' + esc(t('usgIntro')) + '</div>' +
            '<div id="usg-status" role="status"></div>' +
            '<button id="usg-back" class="primary-button" style="display:none" data-translate-key="usgBack">' + esc(t('usgBack')) + '</button>' +
            '<label class="rt-check"><input type="checkbox" id="usg-show"><span data-translate-key="usgShow">' + esc(t('usgShow')) + '</span></label>' +
            '<label for="usg-cat" data-translate-key="usgCatLabel">' + esc(t('usgCatLabel')) + '</label><select id="usg-cat">' + opt('obs', 'usgCatObs') + opt('all', 'usgCatAll') + '</select>' +
            '<label for="usg-ag" data-translate-key="usgAgLabel">' + esc(t('usgAgLabel')) + '</label><select id="usg-ag"><option value="all">' + esc(t('usgAll')) + '</option></select>' +
            '<label for="usg-type" data-translate-key="usgTypeLabel">' + esc(t('usgTypeLabel')) + '</label><select id="usg-type"><option value="all">' + esc(t('usgAll')) + '</option></select>' +
            '<label class="rt-check"><input type="checkbox" id="usg-region" checked><span data-translate-key="usgRegion">' + esc(t('usgRegion')) + '</span></label>' +
            '<div id="usg-legend" data-translate-key="usgLegend">' + t('usgLegend') + '</div>' +
            '<div id="usg-info"></div>' +
            '<label class="rt-check"><input type="checkbox" id="usg-period" checked><span data-translate-key="usgPeriodOnly">' + esc(t('usgPeriodOnly')) + '</span></label>' +
            '<button id="usg-list-run" class="primary-button" data-translate-key="usgListRun">' + esc(t('usgListRun')) + '</button>' +
            '<button id="usg-ov-run" class="primary-button" data-translate-key="usgOverviewRun">' + esc(t('usgOverviewRun')) + '</button>' +
            '<h4 data-translate-key="usgSecCompare">' + esc(t('usgSecCompare')) + '</h4>' +
            '<label for="usg-km" data-translate-key="usgKmLabel">' + esc(t('usgKmLabel')) + '</label><select id="usg-km"><option value="50">50 km</option><option value="100" selected>100 km</option><option value="200">200 km</option><option value="300">300 km</option></select>' +
            '<label for="usg-days" data-translate-key="usgDaysLabel">' + esc(t('usgDaysLabel')) + '</label><select id="usg-days">' + opt('1', 'usgD1') + opt('3', 'usgD3') + opt('7', 'usgD7') + '</select>' +
            '<button id="usg-cross-run" class="primary-button" data-translate-key="usgCrossRun">' + esc(t('usgCrossRun')) + '</button>' +
            '<h4 data-translate-key="usgSecApp">' + esc(t('usgSecApp')) + '</h4>' +
            '<a class="usg-btn usg-btn-main" id="usg-app-link" href="' + APP + '" target="_blank" rel="noopener" data-translate-key="usgOpenApp">' + esc(t('usgOpenApp')) + '</a> ' +
            '<a class="usg-btn" href="' + REPORT_PDF + '" download="Hloubková analýza UAP dat z vládního webu USA.pdf" data-translate-key="usgOpenPdf">' + esc(t('usgOpenPdf')) + '</a>' +
            '<div id="usg-src"></div>';
        document.body.appendChild(panel);
        $('usg-days').value = String(state.days);

        $('usg-show').addEventListener('change', function () {
            const self = this;
            showLayer(this.checked).catch(function () { self.checked = false; state.show = false; });
        });
        $('usg-cat').addEventListener('change', function () { state.cat = this.value; drawLayer(); });
        $('usg-ag').addEventListener('change', function () { state.ag = this.value; drawLayer(); });
        $('usg-type').addEventListener('change', function () { state.type = this.value; drawLayer(); });
        $('usg-region').addEventListener('change', function () { state.region = this.checked; drawLayer(); });
        $('usg-period').addEventListener('change', function () { state.periodOnly = this.checked; });
        $('usg-km').addEventListener('change', function () { state.km = +this.value; });
        $('usg-days').addEventListener('change', function () { state.days = +this.value; });
        $('usg-cross-run').addEventListener('click', runCross);
        $('usg-list-run').addEventListener('click', function () { runList(state.periodOnly); });
        $('usg-ov-run').addEventListener('click', runOverview);
        $('usg-back').addEventListener('click', back);
        // Studený start Renderu: při najetí na odkaz se aplikace začne probouzet
        // (obyčejný odkaz na obrázek, CSP ani CORS se neřeší; chyba nevadí).
        let warmed = false;
        $('usg-app-link').addEventListener('mouseenter', function () {
            if (warmed) return; warmed = true;
            try { const im = new Image(); im.src = APP + 'logo.svg?warm=' + Date.now(); } catch (e) { }
        });
    }

    function refreshTexts() {
        fillSelects();
        if (state.show) drawLayer();
        const leg = $('usg-legend'); if (leg) leg.innerHTML = t('usgLegend');
    }

    // Odkazy z jiné aplikace: ?usgov=<kód> nebo ?lat=..&lon=..&date=..&windowDays=..&radius=..&highlight=..
    function handleDeepLink() {
        let p;
        try { p = new URLSearchParams(location.search); } catch (e) { return; }
        const code = p.get('usgov') || p.get('highlight');
        const lat = parseFloat(p.get('lat')), lon = parseFloat(p.get('lon')), date = p.get('date');
        const hasPoint = lat === lat && lon === lon && /^\d{4}-\d{2}-\d{2}$/.test(date || '');
        if (!code && !hasPoint && p.get('layer') !== 'usgov') return;
        const days = Math.max(0, Math.min(60, parseInt(p.get('windowDays'), 10) || 7));
        const km = Math.max(10, Math.min(1000, parseInt(p.get('radius'), 10) || 100));
        // počkat na databázi pozorování a mapu (načítá se několik sekund)
        let tries = 0;
        const timer = setInterval(function () {
            tries++;
            const ready = civil().length && theMap() && !root.missionRunning;
            if (!ready && tries < 400) return;
            clearInterval(timer);
            if (!ready) return;
            setTimeout(function () {
                if (hasPoint) { focusPoint(lat, lon, date, days, km, code); return; }
                ensure().then(function () {
                    const d = findDoc(code);
                    if (!d) { openPanel(); showLayer(true); return; }
                    if (d.dayOk) focus(d.i, { days: p.get('windowDays') ? days : state.days, km: p.get('radius') ? km : state.km });
                    else {
                        openPanel();
                        showLayer(true).then(function () {
                            const m = theMap();
                            if (m && d.lat !== null) m.setView([d.lat, d.lon], d.gp === 'region' ? 5 : 7);
                            openPopupFor(d.i);
                        });
                    }
                });
            }, 1500);
        }, 500);
    }

    function init() {
        buildUi();
        if (typeof makeElementDraggable === 'function') { try { makeElementDraggable('panel-usgov'); } catch (e) { } }
        const panel = $('panel-usgov');
        panel.addEventListener('mousedown', function (e) {
            if (!e.target.closest('.panel-close-btn') && typeof bringToFront === 'function') bringToFront(panel);
        });
        if (typeof root.setLanguage === 'function' && !root.setLanguage._usgWrapped) {
            const orig = root.setLanguage;
            const wrapped = function () { const r = orig.apply(this, arguments); try { refreshTexts(); } catch (e) { } return r; };
            Object.keys(orig).forEach(function (k) { wrapped[k] = orig[k]; });
            wrapped._usgWrapped = true; root.setLanguage = wrapped;
        }
        // data jsou malá (asi 0,9 MB): načtou se na pozadí, aby bublina civilního hlášení věděla o vládních spisech
        setTimeout(function () { ensure().catch(function () { }); }, 4000);
        handleDeepLink();
    }

    if (root.UAPLayers) root.UAPLayers.register(layer);
    root.USG = {
        state: state, ensure: ensure, showLayer: showLayer, focus: focus, focusPoint: focusPoint, focusFromModal: focusFromModal, back: back,
        selectCross: selectCross, runCross: runCross, runList: runList, runOverview: runOverview, grandSection: grandSection,
        openPanel: openPanel, findDoc: findDoc, appUrl: appUrl,
        openFromMissions: function (what) {
            openPanel();
            if (what === 'overview') { showLayer(true); return runOverview(); }
            if (what === 'test') return runCross();
            if (what === 'period') return runList(true);
            return showLayer(true);
        }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

})(typeof window !== 'undefined' ? window : globalThis);
