/* ============================================================================
 * UAP MAPA - BADATELSKÉ NÁSTROJE (research_tools.js)
 * ----------------------------------------------------------------------------
 * Panel "Badatelské nástroje" a jeho napojení na mapu:
 *   - filtr podle zdroje záznamu a podle vysvětlení uvedeného v katalogu,
 *   - filtr a analýza podle výšky Slunce a denní doby,
 *   - starty raket a Starlink (příznak, filtr, test významnosti),
 *   - značky kulturních a mediálních událostí v grafech.
 *
 * Výpočty jsou v research_core.js (window.RC), těžký výpočet polohy Slunce
 * běží ve Web Workeru (research_worker.js). Na mapu se modul napojuje přes
 * registr vrstev window.UAPLayers (viz index.html).
 * Data: data/launches.json (launch_update.py), data/culture_events.json.
 * ========================================================================== */
(function (root) {
    'use strict';
    const RC = root.RC;
    if (!RC) { console.warn('Badatelské nástroje: chybí research_core.js'); return; }

    const VERSION = '1';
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
        events: [], tests: 0, lastCsv: null, charts: []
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
    function sunInWorker(input) {
        return new Promise(function (resolve) {
            let done = false, worker = null, timer = null;
            const finish = function (res) { if (done) return; done = true; clearTimeout(timer); if (worker) worker.terminate(); resolve(res); };
            const fallback = function () { finish(RC.sunBatch(input)); };   // výpočet v hlavním vlákně (chvíli zadrhne stránku)
            try { worker = new Worker('research_worker.js?v=' + VERSION); } catch (e) { fallback(); return; }
            timer = setTimeout(fallback, 90000);
            worker.onmessage = function (e) { if (e.data && e.data.ok) finish(e.data.result); else fallback(); };
            worker.onerror = function () { fallback(); };
            worker.postMessage({ task: 'sun', input: input });
        });
    }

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
        return true;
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
        return out;
    }

    function redrawMap() {
        if (typeof updateMapWithLoader === 'function' && data().length) updateMapWithLoader();
        updateLegend();
    }

    function resetFilter() {
        state.srcFilter = 'all'; state.explFilter = 'all'; state.sunFilter = 'all'; state.launchFilter = 'all'; state.colorBy = 'none';
        [['rt-src', 'all'], ['rt-expl', 'all'], ['rt-sun', 'all'], ['rt-launch', 'all'], ['rt-color', 'none']].forEach(function (p) { const el = $(p[0]); if (el) el.value = p[1]; });
        updateLegend();
    }

    function updateLegend() {
        let el = $('rt-legend');
        const active = colorModeActive() && root.UAPLayers && root.UAPLayers.colorLayer() === layer;
        if (!active) { if (el) el.style.display = 'none'; return; }
        if (!el) { el = document.createElement('div'); el.id = 'rt-legend'; document.body.appendChild(el); }
        const names = state.colorBy === 'source' ? t('rtLegSource') : t('rtLegExpl');
        let html = '<strong>' + esc(t(state.colorBy === 'source' ? 'rtLegTitleSource' : 'rtLegTitleExpl')) + '</strong>';
        names.forEach(function (n, i) { html += '<span class="rt-legend-item"><i style="background:' + COLORS[i] + '"></i>' + esc(n) + '</span>'; });
        el.innerHTML = html; el.style.display = 'flex';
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
    // 8. UŽIVATELSKÉ ROZHRANÍ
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
            '#panel-research h3{color:#4fc3f7;cursor:move;margin:0;padding-right:30px;}' +
            '#panel-research h4{margin:10px 0 2px;font-size:.9em;color:#4fc3f7;border-top:1px solid #444;padding-top:8px;}' +
            '#panel-research label{font-size:.9em;}' +
            '#panel-research .rt-check{cursor:pointer;display:flex;align-items:center;font-size:.9em;margin-top:6px;}' +
            '#panel-research .rt-check input{width:auto;margin:0 10px 0 0;}' +
            '#panel-research details{font-size:.82em;color:#ccc;margin-top:6px;}#panel-research summary{cursor:pointer;color:#4fc3f7;}' +
            '#rt-events-list{margin:6px 0 0;padding-left:18px;max-height:220px;overflow:auto;}#rt-events-list li{margin:4px 0;}' +
            '#rt-status{font-size:.8em;color:#ffeb3b;min-height:1.2em;}#rt-tests{font-size:.78em;color:#aaa;margin-top:8px;}' +
            '#panel-research button:disabled{opacity:.5;cursor:wait;}' +
            '.rt-popup-line{margin-top:4px;}.rt-popup-ut{color:#aaa;font-size:.85em;}.rt-popup-expl{color:#ffcc80;}' +
            '#rt-legend{position:fixed;left:50%;transform:translateX(-50%);bottom:42px;z-index:3500;display:none;gap:10px;align-items:center;' +
            'background:rgba(33,33,33,.92);color:#f0f0f0;border:1px solid #555;border-radius:6px;padding:4px 10px;font-size:.8em;flex-wrap:wrap;max-width:94vw;}' +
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
    }

    const layer = { passesFilter: passesFilter, popupHtml: popupHtml, exportFields: exportFields, colorModeActive: colorModeActive, glColor: glColor, classicIcon: classicIcon, resetFilter: resetFilter };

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
    }

    if (root.UAPLayers) root.UAPLayers.register(layer);
    root.RT = {
        state: state, layer: layer, ensureSun: ensureSun, ensureLaunches: ensureLaunches, ensureFlags: ensureFlags,
        runSun: runSun, runStarlink: runStarlink, countTest: countTest, describeTest: describeTest, testHtml: testHtml,
        eventsForTimeline: eventsForTimeline, fmt: fmt
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

})(typeof window !== 'undefined' ? window : globalThis);
