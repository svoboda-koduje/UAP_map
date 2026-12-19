/* ============================================================================
 * UAP MAPA - VÝPOČETNÍ JÁDRO BADATELSKÝCH NÁSTROJŮ (research_core.js)
 * ----------------------------------------------------------------------------
 * Čisté výpočty bez přístupu ke stránce (DOM). Díky tomu jádro běží:
 *   - v prohlížeči (window.RC),
 *   - ve Web Workeru (research_worker.js),
 *   - v Node.js (testy: node tests/research_core.test.mjs).
 *
 * Obsah:
 *   1. rozbor strukturovaných polí v popisu záznamu (Source, Type, Sound…)
 *   2. oprava kódů zemí u záznamů z katalogu
 *   3. převod místního času na světový (UT) přes časová pásma
 *   4. poloha Slunce (výška nad obzorem, doba od západu)
 *   5. statistický test "pozorováno vs. očekáváno" (kruhový posun v měsíci)
 *   6. starty raket a Starlink
 *   7. obyvatelstvo a prostorové srovnání (mřížka, bod v polygonu)
 * ========================================================================== */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.RC = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
    'use strict';

    const MS_DAY = 86400000;
    const EPOCH_1900 = Date.UTC(1900, 0, 1);
    const RAD = Math.PI / 180;

    // =========================================================================
    // 1. STRUKTUROVANÁ POLE V POPISU
    // =========================================================================
    // Záznamy převzaté z katalogu mají na konci popisu pole oddělená svislítkem:
    //   "… text. Type: 5D | Color: White | Sound: NoSound | Source: UFOReportCtr | Author: Davenport Peter"
    const META_KEYS = 'Type|Color|Sound|Explanation|Continent|Source|Author';
    const META_TAIL = new RegExp('(?:^|\\s)((?:' + META_KEYS + '): [^|]*(?: ?\\| ?(?:' + META_KEYS + '): [^|]*)*)$');
    const META_FIELD = { Type: 'type', Color: 'color', Sound: 'sound', Explanation: 'expl', Continent: 'continent', Source: 'source', Author: 'author' };

    const internTable = new Map();
    // Stejné hodnoty (např. název zdroje) držet v paměti jen jednou a bez vazby na původní dlouhý řetězec
    function intern(s) {
        let v = internTable.get(s);
        if (v === undefined) { v = (' ' + s).slice(1); internTable.set(v, v); }
        return v;
    }

    // Vrátí null (popis žádná pole nemá), nebo { text, type, color, sound, expl, continent, source, author }.
    function parseMeta(comment) {
        if (!comment || comment.indexOf(': ') < 0) return null;
        const m = META_TAIL.exec(comment);
        if (!m) return null;
        const out = { text: comment.slice(0, comment.length - m[1].length).trim(), type: null, color: null, sound: null, expl: null, continent: null, source: null, author: null };
        const parts = m[1].split('|');
        for (let i = 0; i < parts.length; i++) {
            const p = parts[i].trim(), c = p.indexOf(': ');
            if (c < 0) continue;
            const key = META_FIELD[p.slice(0, c)], val = p.slice(c + 2).trim();
            if (key && val) out[key] = intern(val);
        }
        return out;
    }

    // Skupiny vysvětlení z pole Explanation (klíč = skupina, hodnoty = přesné texty z katalogu)
    const EXPL_GROUPS = {
        meteor: ['Meteor', 'Bolide', 'Fireball', 'Meteorite'],
        aircraft: ['Aircraft', 'Helicopter', 'Blimp', 'Airship', 'Contrail', 'Drone'],
        balloon: ['Balloon', 'WeatherBalloon', 'Skyhook'],
        astro: ['Star', 'Venus', 'Planet', 'Jupiter', 'Mars', 'Moon', 'Saturn', 'Sirius', 'Comet', 'Aurora'],
        space: ['Satellite', 'Rocket', 'Re-entry', 'Debris', 'Missile', 'Starlink', 'NuclearDet'],
        hoax: ['Hoax', 'Prank', 'Psych', 'Hallucination']
    };
    const EXPL_LOOKUP = {};
    Object.keys(EXPL_GROUPS).forEach(function (g) { EXPL_GROUPS[g].forEach(function (v) { EXPL_LOOKUP[v.toLowerCase()] = g; }); });
    function explGroup(expl) {
        if (!expl) return null;
        return EXPL_LOOKUP[expl.toLowerCase()] || 'other';
    }

    // =========================================================================
    // 2. OPRAVA KÓDŮ ZEMÍ U ZÁZNAMŮ Z KATALOGU
    // =========================================================================
    // Katalog píše do sloupce "země" kód oblasti VELKÝMI písmeny a zemi nebo provincii
    // do sloupce "stát": CN = Kanada (ne Čína), AU = Austrálie a Oceánie, CA = Střední
    // Amerika a Karibik (ne Kanada). Asi 3 000 záznamů má navíc sloupce posunuté: ve sloupci
    // "stát" je upřesnění místa a ve sloupci "země" kód státu USA. Funkce vrací { country }
    // nebo { country, state } s opraveným kódem, případně null, když se nic nemění.
    // Záznamy psané malými písmeny (formát NUFORC) nechává být.
    const CA_PROVINCES = { on: 1, bc: 1, que: 1, qc: 1, pq: 1, ab: 1, mb: 1, sk: 1, ns: 1, nb: 1, nf: 1, nl: 1, lab: 1, yk: 1, yt: 1, pei: 1, pe: 1, nwt: 1, nt: 1, nuv: 1, nu: 1 };
    const AU_STATES = { nsw: 1, sau: 1, qld: 1, vic: 1, tas: 1, wau: 1, act: 1, nt: 1 };
    const OCEANIA = { nzl: 'nz', png: 'pg', sol: 'sb' };
    const CENTRAL_AMERICA = { mex: 'mx', pr: 'pr', dom: 'do', cub: 'cu', crc: 'cr', pan: 'pa', hon: 'hn', jam: 'jm' };
    const THREE_LETTER = { ARG: 'ar', RUS: 'ru', UKR: 'ua', KAZ: 'kz', NZL: 'nz', MEX: 'mx', USA: 'us' };

    function inUsBox(lat, lon) { return lat > 17 && lat < 72 && lon > -170 && lon < -64; }

    function fixCatalogGeo(rawCountry, rawState, lat, lon) {
        const c = (rawCountry || '').trim();
        if (!c || c !== c.toUpperCase()) return null;
        const st = (rawState || '').trim().toLowerCase();
        if (c === 'CN') return CA_PROVINCES[st] ? { country: 'ca' } : null;
        if (c === 'AU') return OCEANIA[st] ? { country: OCEANIA[st] } : null;
        if (c === 'CA') {
            if (!st || CA_PROVINCES[st]) return null;
            if (CENTRAL_AMERICA[st]) return { country: CENTRAL_AMERICA[st] };
            if (inUsBox(lat, lon) && lon < -113) return { country: 'us', state: 'ca' };   // posunuté sloupce: Kalifornie
            return { country: '' };             // jiná země Střední Ameriky: raději "neznámá" než Kanada
        }
        if (THREE_LETTER[c]) return { country: THREE_LETTER[c] };
        if (c === 'NI' && lat > 53.5 && lat < 56) return { country: 'gb' };            // Severní Irsko, ne Nikaragua
        // posunuté sloupce: ve sloupci "země" je kód státu USA a souřadnice leží v USA
        const low = c.toLowerCase();
        if (c.length === 2 && c !== 'US' && US_ZONES[low] && inUsBox(lat, lon)) return { country: 'us', state: low };
        // totéž pro státy Austrálie a provincie Kanady
        if (AU_STATES[low] && lat > -45 && lat < -9 && lon > 110 && lon < 155) return { country: 'au', state: low };
        if (CA_PROVINCES[low] && lat > 41 && lat < 84 && lon > -142 && lon < -52) return { country: 'ca', state: low };
        return null;
    }

    // Část záznamů z USA a Kanady má zeměpisnou délku bez znaménka minus (kreslí se pak do Asie).
    // Vrátí opravenou délku, nebo null, když oprava není na místě. country = výsledný kód země.
    function fixLongitude(country, lat, lon) {
        if (!(lon > 0) || (country !== 'us' && country !== 'ca')) return null;
        const ok = country === 'us' ? inUsBox(lat, -lon) : (lat > 41 && lat < 84 && -lon > -142 && -lon < -52);
        return ok ? -lon : null;
    }

    // =========================================================================
    // 3. ČAS: MÍSTNÍ -> SVĚTOVÝ (UT)
    // =========================================================================
    const DT_RE = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/;

    // "M/D/RRRR HH:MM" -> { y, mo, d, h, mi, hasTime, day } nebo null. day = počet dnů od 1. 1. 1900.
    function parseDt(dtStr) {
        const m = DT_RE.exec(dtStr || '');
        if (!m) return null;
        const mo = +m[1], d = +m[2], y = +m[3];
        if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
        let h = 0, mi = 0, hasTime = false;
        if (m[4] !== undefined) { h = +m[4]; mi = +m[5]; hasTime = h <= 23 && mi <= 59; if (!hasTime) { h = 0; mi = 0; } }
        return { y: y, mo: mo, d: d, h: h, mi: mi, hasTime: hasTime, day: Math.round((Date.UTC(y, mo - 1, d) - EPOCH_1900) / MS_DAY) };
    }
    function dayIndex(y, mo, d) { return Math.round((Date.UTC(y, mo - 1, d) - EPOCH_1900) / MS_DAY); }
    function dayToDate(day) { return new Date(EPOCH_1900 + day * MS_DAY); }

    // Časová pásma: [pásmo] nebo [pásmo, 'lon', mez, pásmo západně od meze]
    const NY = 'America/New_York', CHI = 'America/Chicago', DEN = 'America/Denver', LA = 'America/Los_Angeles';
    const US_ZONES = {
        ct: [NY], de: [NY], dc: [NY], ga: [NY], me: [NY], md: [NY], ma: [NY], nh: [NY], nj: [NY], ny: [NY], nc: [NY], oh: [NY],
        pa: [NY], ri: [NY], sc: [NY], vt: [NY], va: [NY], wv: [NY], mi: ['America/Detroit'], 'in': ['America/Indiana/Indianapolis'],
        fl: [NY, 'lon', -85.1, CHI], ky: ['America/Kentucky/Louisville', 'lon', -86.0, CHI], tn: [NY, 'lon', -85.3, CHI],
        al: [CHI], ar: [CHI], il: [CHI], ia: [CHI], la: [CHI], mn: [CHI], ms: [CHI], mo: [CHI], ok: [CHI], wi: [CHI],
        tx: [CHI, 'lon', -104.9, DEN], ks: [CHI, 'lon', -101.5, DEN], ne: [CHI, 'lon', -101.0, DEN],
        sd: [CHI, 'lon', -100.5, DEN], nd: [CHI, 'lon', -101.5, DEN],
        co: [DEN], mt: [DEN], nm: [DEN], ut: [DEN], wy: [DEN], id: ['America/Boise'], az: ['America/Phoenix'],
        ca: [LA], nv: [LA], wa: [LA], or: [LA], ak: ['America/Anchorage'], hi: ['Pacific/Honolulu'], pr: ['America/Puerto_Rico']
    };
    const CA_ZONES = {
        on: ['America/Toronto', 'lon', -90.0, 'America/Winnipeg'], que: ['America/Toronto'], qc: ['America/Toronto'], pq: ['America/Toronto'],
        bc: ['America/Vancouver'], ab: ['America/Edmonton'], mb: ['America/Winnipeg'], sk: ['America/Regina'],
        ns: ['America/Halifax'], nb: ['America/Halifax'], pei: ['America/Halifax'], pe: ['America/Halifax'],
        nf: ['America/St_Johns'], nl: ['America/St_Johns'], lab: ['America/Halifax'],
        yk: ['America/Whitehorse'], yt: ['America/Whitehorse'], nwt: ['America/Edmonton'], nt: ['America/Edmonton']
    };
    const AU_ZONES = {
        nsw: ['Australia/Sydney'], act: ['Australia/Sydney'], vic: ['Australia/Melbourne'], qld: ['Australia/Brisbane'],
        sau: ['Australia/Adelaide'], sa: ['Australia/Adelaide'], wau: ['Australia/Perth'], wa: ['Australia/Perth'],
        tas: ['Australia/Hobart'], nt: ['Australia/Darwin']
    };
    const COUNTRY_ZONES = {
        gb: 'Europe/London', uk: 'Europe/London', ie: 'Europe/Dublin', fr: 'Europe/Paris', de: 'Europe/Berlin', es: 'Europe/Madrid',
        it: 'Europe/Rome', nl: 'Europe/Amsterdam', be: 'Europe/Brussels', ch: 'Europe/Zurich', at: 'Europe/Vienna', cz: 'Europe/Prague',
        sk: 'Europe/Prague', pl: 'Europe/Warsaw', se: 'Europe/Stockholm', no: 'Europe/Oslo', dk: 'Europe/Copenhagen', fi: 'Europe/Helsinki',
        pt: 'Europe/Lisbon', gr: 'Europe/Athens', hu: 'Europe/Budapest', ro: 'Europe/Bucharest', ua: 'Europe/Kiev', tr: 'Europe/Istanbul',
        nz: 'Pacific/Auckland', 'in': 'Asia/Kolkata', jp: 'Asia/Tokyo', china: 'Asia/Shanghai', kr: 'Asia/Seoul', il: 'Asia/Jerusalem',
        za: 'Africa/Johannesburg', ar: 'America/Argentina/Buenos_Aires', pr: 'America/Puerto_Rico'
    };

    function pick(entry, lon) {
        if (!entry) return null;
        if (entry.length === 4 && isFinite(lon) && lon < entry[2]) return entry[3];
        return entry[0];
    }

    // Časové pásmo záznamu podle země, státu a souřadnic. null = neumíme určit (použije se odhad podle délky).
    function zoneFor(country, state, lat, lon) {
        const c = (country || '').toLowerCase(), s = (state || '').toLowerCase();
        if (c === 'us' || c === '') {
            if (US_ZONES[s]) return pick(US_ZONES[s], lon);
            if (c === 'us' && lat > 24 && lat < 50 && lon > -125 && lon < -66) {
                return lon > -85.5 ? NY : (lon > -101 ? CHI : (lon > -114.5 ? DEN : LA));
            }
            return null;
        }
        if (c === 'ca') return CA_ZONES[s] ? pick(CA_ZONES[s], lon) : null;
        if (c === 'au') return AU_ZONES[s] ? pick(AU_ZONES[s], lon) : null;
        return COUNTRY_ZONES[c] || null;
    }

    const fmtCache = {};
    function zoneFormatter(zone) {
        let f = fmtCache[zone];
        if (f === undefined) {
            try {
                f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
            } catch (e) { f = null; }
            fmtCache[zone] = f;
        }
        return f;
    }
    // Posun pásma proti UT v milisekundách pro daný okamžik (včetně historického letního času). null = pásmo neznáme.
    function zoneOffsetMs(zone, utcMs) {
        const f = zoneFormatter(zone);
        if (!f) return null;
        const p = f.formatToParts(utcMs);
        let y = 0, mo = 0, d = 0, h = 0, mi = 0, s = 0;
        for (let i = 0; i < p.length; i++) {
            const v = +p[i].value;
            switch (p[i].type) { case 'year': y = v; break; case 'month': mo = v; break; case 'day': d = v; break; case 'hour': h = v % 24; break; case 'minute': mi = v; break; case 'second': s = v; break; }
        }
        return Date.UTC(y, mo - 1, d, h, mi, s) - Math.floor(utcMs / 1000) * 1000;
    }

    const offsetCache = new Map();
    // Posun pásma pro místní kalendářní den (počítá se pro místní poledne a pamatuje si výsledek).
    function offsetForLocalDay(zone, localMs) {
        const day = Math.floor(localMs / MS_DAY), key = zone + '|' + day;
        let off = offsetCache.get(key);
        if (off !== undefined) return off;
        const noon = day * MS_DAY + 43200000;
        off = zoneOffsetMs(zone, noon);
        if (off !== null) off = zoneOffsetMs(zone, noon - off);
        offsetCache.set(key, off);
        return off;
    }

    // localMs = místní čas zapsaný, jako by byl v UT. Vrací { ut, method }: 1 = časové pásmo, 2 = odhad podle délky.
    function localToUt(localMs, zone, lon) {
        if (zone) {
            const off = offsetForLocalDay(zone, localMs);
            if (off !== null) return { ut: localMs - off, method: 1 };
        }
        if (isFinite(lon)) return { ut: localMs - Math.round(lon / 15) * 3600000, method: 2 };
        return { ut: NaN, method: 0 };
    }

    // =========================================================================
    // 4. POLOHA SLUNCE
    // =========================================================================
    // Přibližné vzorce (Astronomical Almanac), přesnost kolem 0,01° pro roky 1900-2100.
    function sunEquatorial(utMs) {
        const n = utMs / MS_DAY - 10957.5;                    // dny od J2000.0
        const g = (357.529 + 0.98560028 * n) * RAD;
        const L = (280.459 + 0.98564736 * n + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
        const e = (23.439 - 0.00000036 * n) * RAD;
        const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
        const decl = Math.asin(Math.sin(e) * Math.sin(L));
        const gmst = (18.697374558 + 24.06570982441908 * n) * 15;   // stupně
        return { ra: ra, decl: decl, gmst: gmst };
    }
    function norm180(deg) { deg = deg % 360; if (deg > 180) deg -= 360; if (deg <= -180) deg += 360; return deg; }

    // Výška Slunce nad obzorem (stupně) a doba od západu Slunce (hodiny; záporná = do západu zbývá).
    function sunInfo(utMs, lat, lon) {
        const q = sunEquatorial(utMs);
        const H = norm180(q.gmst + lon - q.ra / RAD);       // hodinový úhel, 0 = místní poledne
        const phi = lat * RAD;
        const alt = Math.asin(Math.sin(phi) * Math.sin(q.decl) + Math.cos(phi) * Math.cos(q.decl) * Math.cos(H * RAD)) / RAD;
        const c = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(q.decl)) / (Math.cos(phi) * Math.cos(q.decl));
        let afterSunset = null;
        if (c > -1 && c < 1) {
            const H0 = Math.acos(c) / RAD;
            afterSunset = Math.abs(H) < H0 ? (H - H0) / 15 : ((H - H0 + 360) % 360) / 15;
        }
        return { alt: alt, afterSunset: afterSunset, decl: q.decl / RAD };
    }
    function sunAltitude(utMs, lat, lon) { return sunInfo(utMs, lat, lon).alt; }

    // 0 = den, 1 = občanský soumrak, 2 = nautický, 3 = astronomický, 4 = noc
    function sunClass(alt) { return alt > -0.833 ? 0 : (alt >= -6 ? 1 : (alt >= -12 ? 2 : (alt >= -18 ? 3 : 4))); }

    const fracCache = new Map();
    // Jaký díl dne (24 h) připadá na jednotlivé třídy výšky Slunce v dané šířce a při dané deklinaci.
    function dayClassFractions(lat, declDeg) {
        const la = Math.round(lat), de = Math.round(declDeg * 2) / 2, key = la * 1000 + de;
        let f = fracCache.get(key);
        if (f) return f;
        f = new Float64Array(5);
        const phi = la * RAD, dl = de * RAD, N = 144;
        for (let i = 0; i < N; i++) {
            const H = (-180 + (i + 0.5) * 360 / N) * RAD;
            f[sunClass(Math.asin(Math.sin(phi) * Math.sin(dl) + Math.cos(phi) * Math.cos(dl) * Math.cos(H)) / RAD)] += 1 / N;
        }
        fracCache.set(key, f);
        return f;
    }

    /* Hromadný výpočet pro mnoho záznamů (běží ve Web Workeru).
     * input: { local: Float64Array (místní čas jako UT, NaN = čas neznáme), lat, lon: Float32Array,
     *          zone: Uint16Array (index do zones, 0 = pásmo neznáme), zones: ['', 'America/New_York', …] }
     * Vrací { ut: Float64Array, alt: Float32Array, after: Float32Array, method: Uint8Array }. */
    function sunBatch(input) {
        const n = input.local.length;
        const ut = new Float64Array(n), alt = new Float32Array(n), after = new Float32Array(n), method = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
            const loc = input.local[i];
            if (loc !== loc) { ut[i] = NaN; alt[i] = NaN; after[i] = NaN; continue; }
            const r = localToUt(loc, input.zones[input.zone[i]] || null, input.lon[i]);
            ut[i] = r.ut; method[i] = r.method;
            if (r.ut !== r.ut) { alt[i] = NaN; after[i] = NaN; continue; }
            const s = sunInfo(r.ut, input.lat[i], input.lon[i]);
            alt[i] = s.alt; after[i] = s.afterSunset === null ? NaN : s.afterSunset;
        }
        return { ut: ut, alt: alt, after: after, method: method };
    }

    // =========================================================================
    // 5. STATISTIKA: POZOROVÁNO vs. OČEKÁVÁNO
    // =========================================================================
    // Deterministický generátor náhodných čísel (stejný výsledek při každém spuštění)
    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            let t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    /* Test, zda hlášení přibývá ve dnech s určitou vlastností (úplněk, víkend, dny po startu…).
     *
     * days:   pole indexů dnů (od 1. 1. 1900), jeden prvek za každé hlášení
     * isFlag: funkce (den) -> true/false, má-li den sledovanou vlastnost
     * opts:   { nPerm = 5000, seed, minDay, maxDay } (minDay/maxDay omezí období)
     *
     * Nulová hypotéza: uvnitř kalendářního měsíce nezávisí počet hlášení na tom, zda den
     * vlastnost má. V každém měsíci se řada příznaků náhodně pootočí o celé dny vůči řadě
     * hlášení. Srovnání uvnitř měsíce odstraní dlouhodobý růst počtu hlášení i roční období;
     * posun o celé dny zachová vícedenní vlny hlášení, takže hromadná pozorování z jedné
     * noci významnost nenafukují. Jednotkou je den, ne jednotlivé hlášení. */
    function shiftTest(days, isFlag, opts) {
        opts = opts || {};
        const nPerm = opts.nPerm || 5000;
        const minDay = opts.minDay === undefined ? -Infinity : opts.minDay;
        const maxDay = opts.maxDay === undefined ? Infinity : opts.maxDay;
        const months = new Map();      // rok*12+měsíc -> Map(den v měsíci -> počet)
        let nReports = 0;
        for (let i = 0; i < days.length; i++) {
            const d = days[i];
            if (d === null || d === undefined || d !== d || d < minDay || d > maxDay) continue;
            const dt = dayToDate(d), key = dt.getUTCFullYear() * 12 + dt.getUTCMonth();
            let m = months.get(key);
            if (!m) { m = new Map(); months.set(key, m); }
            const dom = dt.getUTCDate() - 1;
            m.set(dom, (m.get(dom) || 0) + 1);
            nReports++;
        }
        const tables = [];
        let fixed = 0, observed = 0, expected = 0, nFlagDays = 0, nDays = 0;
        months.forEach(function (m, key) {
            const y = Math.floor(key / 12), mo = key % 12;
            const d0 = dayIndex(y, mo + 1, 1), len = dayIndex(mo === 11 ? y + 1 : y, mo === 11 ? 1 : mo + 2, 1) - d0;
            const flag = new Uint8Array(len);
            let nf = 0, total = 0;
            for (let i = 0; i < len; i++) { if (isFlag(d0 + i)) { flag[i] = 1; nf++; } }
            m.forEach(function (c) { total += c; });
            nDays += len; nFlagDays += nf;
            if (nf === 0) return;
            if (nf === len) { fixed += total; observed += total; expected += total; return; }
            const tab = new Float64Array(len);
            let sum = 0;
            for (let shift = 0; shift < len; shift++) {
                let S = 0;
                m.forEach(function (c, i) { if (flag[(i + shift) % len]) S += c; });
                tab[shift] = S; sum += S;
            }
            observed += tab[0]; expected += sum / len;
            tables.push(tab);
        });
        const rnd = mulberry32(opts.seed || 20261219);
        const results = new Float64Array(nPerm);
        for (let p = 0; p < nPerm; p++) {
            let S = fixed;
            for (let i = 0; i < tables.length; i++) { const tab = tables[i]; S += tab[Math.floor(rnd() * tab.length)]; }
            results[p] = S;
        }
        let extreme = 0;
        const dev = Math.abs(observed - expected) - 1e-9;
        for (let p = 0; p < nPerm; p++) if (Math.abs(results[p] - expected) >= dev) extreme++;
        const sorted = Array.from(results).sort(function (a, b) { return a - b; });
        const q = function (x) { return sorted[Math.min(nPerm - 1, Math.max(0, Math.round(x * (nPerm - 1))))]; };
        return {
            nPerm: nPerm, nReports: nReports, observed: observed, expected: expected,
            ratio: expected > 0 ? observed / expected : NaN,
            nullLo: expected > 0 ? q(0.025) / expected : NaN, nullHi: expected > 0 ? q(0.975) / expected : NaN,
            p: (extreme + 1) / (nPerm + 1),
            nInformativeMonths: tables.length, nMonths: months.size,
            flagDayShare: nDays ? nFlagDays / nDays : NaN
        };
    }

    // Slovní závěr testu: 'weak' (málo dat), 'more', 'less', 'none'
    function verdictOf(res) {
        if (!(res.expected >= 5) || res.nInformativeMonths < 5) return 'weak';
        if (res.p < 0.05) return res.ratio > 1 ? 'more' : 'less';
        return 'none';
    }

    // =========================================================================
    // 6. STARTY RAKET A STARLINK
    // =========================================================================
    const STARLINK_FIRST_DAY = dayIndex(2019, 5, 24);

    function decodeLaunches(json) {
        const n = json.t.length, epoch = Date.parse(json.epoch.replace('Z', ':00Z'));
        const t = new Float64Array(n), site = Int16Array.from(json.s), veh = Uint16Array.from(json.v), kind = new Uint8Array(n);
        let acc = 0;
        const starlinkDays = [];
        for (let i = 0; i < n; i++) {
            acc += json.t[i]; t[i] = epoch + acc * 60000; kind[i] = json.k.charCodeAt(i) - 48;
            if (kind[i] === 1) { const d = Math.floor((t[i] - EPOCH_1900) / MS_DAY); if (starlinkDays[starlinkDays.length - 1] !== d) starlinkDays.push(d); }
        }
        return { n: n, t: t, site: site, veh: veh, kind: kind, sites: json.sites, vehicles: json.vehicles, starlinkDays: starlinkDays, meta: { source: json.source, lastLaunch: json.lastLaunch, counts: json.counts } };
    }

    function lowerBound(arr, x) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < x) lo = m + 1; else hi = m; } return lo; }

    function haversineKm(lat1, lon1, lat2, lon2) {
        const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    // Pevně dané meze (záměrně nejdou měnit v rozhraní, aby se výsledek nedal "doladit"):
    // start nejvýše 30 minut po hlášeném čase až 120 minut před ním, místo startu do 1000 km.
    const LAUNCH_WINDOW = { beforeMs: 30 * 60000, afterMs: 120 * 60000, maxKm: 1000 };

    // Index startu, který mohl být pozorován (nejbližší v čase), nebo -1.
    function findLaunch(L, utMs, lat, lon) {
        if (utMs !== utMs) return -1;
        let best = -1, bestDt = Infinity;
        for (let i = lowerBound(L.t, utMs - LAUNCH_WINDOW.afterMs); i < L.n && L.t[i] <= utMs + LAUNCH_WINDOW.beforeMs; i++) {
            const s = L.site[i];
            if (s < 0) continue;
            if (haversineKm(lat, lon, L.sites[s][1], L.sites[s][2]) > LAUNCH_WINDOW.maxKm) continue;
            const dt = Math.abs(utMs - L.t[i]);
            if (dt < bestDt) { bestDt = dt; best = i; }
        }
        return best;
    }

    // Počet dnů od posledního startu Starlinku (0 = v den startu), nebo null před prvním startem.
    function daysSinceStarlink(L, day) {
        const i = lowerBound(L.starlinkDays, day + 1) - 1;
        return i < 0 ? null : day - L.starlinkDays[i];
    }

    // Popis odpovídající "vláčku" družic: řada světel letících za sebou
    const TRAIN_RE = /starlink|string of (?:lights|pearls|stars|dots|objects)|(?:line|row|train|chain|trail|procession|convoy) of (?:\w+ ){0,2}(?:lights|stars|dots|objects|orbs|satellites|craft)|(?:lights|stars|dots|objects|orbs|satellites) (?:\w+ ){0,3}in a (?:\w+ )?(?:straight )?(?:line|row)|single file|one after (?:another|the other)|following each other|řad[auyě] světel|světla v řadě|vláček/i;
    function trainLike(text) { return !!text && TRAIN_RE.test(text); }

    // =========================================================================
    // 7. OBYVATELSTVO A PROSTOROVÉ SROVNÁNÍ
    // =========================================================================
    function b64ToBytes(b64) {
        const bin = atob(b64), out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    function bytesToU16(bytes) {
        const out = new Uint16Array(bytes.length >> 1);
        for (let i = 0; i < out.length; i++) out[i] = bytes[2 * i] | (bytes[2 * i + 1] << 8);
        return out;
    }

    /* Populační mřížka (data/population.json, viz population_update.py).
     * Buňky jdou po řádcích od severozápadu. Uložené jsou jen buňky s obyvateli;
     * "mask" je bitová maska všech buněk, "pop" hodnoty round(1000 * log10(obyvatel + 1)). */
    function decodePopulation(json) {
        const nx = json.nx, ny = json.ny, mask = b64ToBytes(json.mask);
        const cellIdx = new Int32Array(nx * ny).fill(-1);
        const cells = [];
        for (let i = 0; i < nx * ny; i++) if (mask[i >> 3] & (1 << (i & 7))) { cellIdx[i] = cells.length; cells.push(i); }
        const n = cells.length;
        const pop = json.pop.map(function (b64) {
            const u = bytesToU16(b64ToBytes(b64)), f = new Float64Array(n);
            for (let i = 0; i < n; i++) f[i] = Math.pow(10, u[i] / 1000) - 1;
            return f;
        });
        const countries = {};
        Object.keys(json.countries || {}).forEach(function (k) { countries[k] = Float64Array.from(json.countries[k]); });
        const layers = {};      // díl obyvatel buňky žijící v dané oblasti (0..1), např. layers.mountains
        Object.keys(json.layers || {}).forEach(function (k) {
            const u = b64ToBytes(json.layers[k]), f = new Float32Array(n);
            for (let i = 0; i < n; i++) f[i] = u[i] / 255;
            layers[k] = f;
        });
        const regions = {};     // státy USA, provincie Kanady, státy Austrálie: { name, pop: [...] }
        Object.keys(json.regions || {}).forEach(function (k) { regions[k] = { name: json.regions[k].name, pop: Float64Array.from(json.regions[k].pop) }; });
        return {
            res: json.res, nx: nx, ny: ny, n: n, epochs: json.epochs.slice(), cellIdx: cellIdx, cells: Int32Array.from(cells),
            pop: pop, iso: bytesToU16(b64ToBytes(json.iso)), isoCodes: json.isoCodes || {}, countries: countries, regions: regions, layers: layers,
            meta: { source: json.source, licence: json.licence }
        };
    }

    /* Mřížka tříd 5' (noční svícení v data/light.json, pásma vzdálenosti v data/layers/*.json;
     * viz population_update.py a layers_update.py): třídy jsou délkově kódované a ke každé
     * třídě kromě nulté patří podíl obyvatel buněk populační mřížky, kteří v ní žijí.
     * Bajt = třída << (8 - bits) | L; L pod maximem znamená běh délky L + 1, maximum znamená,
     * že délku - 1 udávají další dva bajty. */
    function rleDecode(bytes, total, bits) {
        const out = new Uint8Array(total), shift = 8 - (bits || 2), maxL = (1 << shift) - 1;
        let pos = 0, i = 0;
        while (i < bytes.length && pos < total) {
            const b = bytes[i++], cls = b >> shift;
            let len = (b & maxL) + 1;
            if ((b & maxL) === maxL) { len = (bytes[i] | (bytes[i + 1] << 8)) + 1; i += 2; }
            if (cls) out.fill(cls, pos, Math.min(total, pos + len));
            pos += len;
        }
        return out;
    }
    function decodeLight(json, P) {
        const n = json.cells, shares = [new Float32Array(n)];
        for (let k = 0; k < json.shares.length; k++) {
            const u = b64ToBytes(json.shares[k]), f = new Float32Array(n);
            for (let i = 0; i < n; i++) f[i] = u[i] / 255;
            shares.push(f);
        }
        for (let i = 0; i < n; i++) {
            let rest = 1;
            for (let k = 1; k < shares.length; k++) rest -= shares[k][i];
            shares[0][i] = Math.max(0, rest);
        }
        return {
            nx: json.nx, row0: json.row0, rows: json.rows, res: json.res, year: json.year, breaks: json.breaks,
            id: json.id, bands: json.bands, scope: json.scope || null, features: json.features || null,
            cls: rleDecode(b64ToBytes(json.rle), json.nx * json.rows, json.clsBits || 2), shares: shares,
            aligned: !P || P.n === n, meta: { source: json.source, licence: json.licence }
        };
    }
    // Třída nočního svícení v místě (0 tma, 1 slabé, 2 střední, 3 silné), -1 pro neplatné souřadnice.
    function lightClass(Lg, lat, lon) {
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return -1;
        const r = Math.floor((90 - lat) / Lg.res + 1e-9) - Lg.row0;
        let c = Math.floor((lon + 180) / Lg.res + 1e-9);
        if (c >= Lg.nx) c = Lg.nx - 1;
        if (r < 0 || r >= Lg.rows) return 0;        // mimo rastr: třída 0 (tma, resp. dál než nejvzdálenější pásmo)
        return Lg.cls[r * Lg.nx + c];
    }

    // Index buňky (v poli uložených buněk) pro souřadnice, nebo -1 (moře, neobydleno).
    function cellOf(P, lat, lon) {
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return -1;
        let r = Math.floor((90 - lat) / P.res), c = Math.floor((lon + 180) / P.res);
        if (r >= P.ny) r = P.ny - 1; if (c >= P.nx) c = P.nx - 1;
        return P.cellIdx[r * P.nx + c];
    }
    // Hranice buňky: [jih, západ, sever, východ]
    function cellBounds(P, i) {
        const flat = P.cells[i], r = Math.floor(flat / P.nx), c = flat % P.nx;
        return [90 - (r + 1) * P.res, -180 + c * P.res, 90 - r * P.res, -180 + (c + 1) * P.res];
    }

    // Váhy epoch pro daný rok (lineární interpolace mezi sousedními epochami, mimo rozsah krajní epocha).
    function epochWeights(P, year) {
        const E = P.epochs, w = new Float64Array(E.length);
        if (year <= E[0]) { w[0] = 1; return w; }
        if (year >= E[E.length - 1]) { w[E.length - 1] = 1; return w; }
        let i = 0; while (E[i + 1] < year) i++;
        const f = (year - E[i]) / (E[i + 1] - E[i]);
        w[i] = 1 - f; w[i + 1] = f;
        return w;
    }
    // Průměrné váhy epoch přes roky yMin..yMax (pro průměrný počet obyvatel za období).
    function rangeWeights(P, yMin, yMax) {
        const w = new Float64Array(P.epochs.length);
        let n = 0;
        for (let y = yMin; y <= yMax; y++) { const e = epochWeights(P, y); for (let k = 0; k < w.length; k++) w[k] += e[k]; n++; }
        if (n) for (let k = 0; k < w.length; k++) w[k] /= n;
        return w;
    }
    function popWeighted(P, i, w) { let s = 0; for (let k = 0; k < w.length; k++) if (w[k]) s += w[k] * P.pop[k][i]; return s; }
    function countryPopWeighted(P, code, w) {
        const c = P.countries[code]; if (!c) return NaN;
        let s = 0; for (let k = 0; k < w.length; k++) if (w[k]) s += w[k] * c[k]; return s;
    }
    function regionPopWeighted(P, key, w) {
        const c = P.regions[key]; if (!c) return NaN;
        let s = 0; for (let k = 0; k < w.length; k++) if (w[k]) s += w[k] * c.pop[k]; return s;
    }
    // Váhy epoch podle let hlášení: years = Map nebo objekt { rok: počet hlášení }.
    // Dává "počet obyvatel v době, kdy hlášení vznikala".
    function yearHistWeights(P, hist) {
        const w = new Float64Array(P.epochs.length);
        let n = 0;
        const add = function (cnt, y) { const e = epochWeights(P, +y); for (let k = 0; k < w.length; k++) w[k] += cnt * e[k]; n += cnt; };
        if (hist instanceof Map) hist.forEach(add); else Object.keys(hist).forEach(function (y) { add(hist[y], y); });
        if (n) for (let k = 0; k < w.length; k++) w[k] /= n; else w[w.length - 1] = 1;
        return w;
    }
    // 95% interval pro počet událostí (Poisson, Byarova aproximace). Vrací [dolní, horní].
    function poissonInterval(n) {
        if (!(n > 0)) return [0, 3.689];
        const lo = n * Math.pow(1 - 1 / (9 * n) - 1.96 / (3 * Math.sqrt(n)), 3);
        const m = n + 1, hi = m * Math.pow(1 - 1 / (9 * m) + 1.96 / (3 * Math.sqrt(m)), 3);
        return [Math.max(0, lo), hi];
    }

    /* Srovnání "pozorováno vs. očekáváno podle obyvatelstva" pro libovolnou oblast.
     *
     * P:      populační mřížka
     * frac:   Float32Array(P.n), jaký díl buňky leží v oblasti (0..1)
     * cells:  Int32Array, index buňky každého hlášení (-1 = mimo mřížku, vynechá se)
     * years:  rok každého hlášení
     * opts.tile:   velikost srovnávací oblasti ve stupních; 0 = srovnává se uvnitř celé země
     * opts.inside: Uint8Array, 1 = hlášení leží v oblasti (přesný test bodu). Bez něj se
     *              hlášení započte dílem své buňky (frac).
     *
     * Nulová hypotéza: uvnitř srovnávací oblasti (země, nebo čtverce tile × tile stupňů v zemi)
     * jsou hlášení rozložena stejně jako obyvatelé. Očekávaný díl v oblasti je tedy díl
     * obyvatel srovnávací oblasti, kteří v ní žijí. Jednotkou pro odhad nejistoty je buňka
     * mřížky (bootstrap přes buňky), takže shluky hlášení z jednoho města nezužují interval. */
    function spatialCompare(P, frac, cells, years, opts) {
        opts = opts || {};
        const tile = opts.tile || 0, nE = P.epochs.length, insideArr = opts.inside || null;
        const tilesPerRow = tile ? Math.ceil(360 / tile) : 1;
        // srovnávací oblast každé buňky
        const stratum = new Int32Array(P.n);
        for (let i = 0; i < P.n; i++) {
            let s = P.iso[i];
            if (tile) {
                const b = cellBounds(P, i);
                s = s * 100000 + Math.floor((90 - (b[0] + b[2]) / 2) / tile) * tilesPerRow + Math.floor(((b[1] + b[3]) / 2 + 180) / tile);
            }
            stratum[i] = s;
        }
        // podíl obyvatel srovnávací oblasti žijících ve sledované oblasti, pro každou epochu
        const tot = new Map(), inside = new Map();
        for (let i = 0; i < P.n; i++) {
            const s = stratum[i];
            let a = tot.get(s), b = inside.get(s);
            if (!a) { a = new Float64Array(nE); b = new Float64Array(nE); tot.set(s, a); inside.set(s, b); }
            for (let k = 0; k < nE; k++) { const p = P.pop[k][i]; a[k] += p; b[k] += p * frac[i]; }
        }
        const wCache = new Map();
        const obsCell = new Float64Array(P.n), expCell = new Float64Array(P.n), cntCell = new Float64Array(P.n);
        let nUsed = 0, nOutside = 0;
        for (let j = 0; j < cells.length; j++) {
            const i = cells[j];
            if (i < 0) { nOutside++; continue; }
            const y = years[j];
            let w = wCache.get(y); if (!w) { w = epochWeights(P, y); wCache.set(y, w); }
            const a = tot.get(stratum[i]), b = inside.get(stratum[i]);
            let num = 0, den = 0;
            for (let k = 0; k < nE; k++) if (w[k]) { num += w[k] * b[k]; den += w[k] * a[k]; }
            if (!(den > 0)) { nOutside++; continue; }
            obsCell[i] += insideArr ? insideArr[j] : frac[i]; expCell[i] += num / den; cntCell[i]++; nUsed++;
        }
        const used = [];
        let O = 0, E = 0;
        for (let i = 0; i < P.n; i++) if (cntCell[i]) { used.push(i); O += obsCell[i]; E += expCell[i]; }
        // bootstrap přes buňky
        const nBoot = opts.nBoot || 1000, rnd = mulberry32(opts.seed || 20261220), ratios = new Float64Array(nBoot);
        for (let b = 0; b < nBoot; b++) {
            let o = 0, e = 0;
            for (let q = 0; q < used.length; q++) { const i = used[Math.floor(rnd() * used.length)]; o += obsCell[i]; e += expCell[i]; }
            ratios[b] = e > 0 ? o / e : NaN;
        }
        const sorted = Array.from(ratios).filter(function (x) { return x === x; }).sort(function (a, b) { return a - b; });
        const q = function (p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))] : NaN; };
        return {
            nUsed: nUsed, nOutside: nOutside, nCells: used.length, observed: O, expected: E,
            obsShare: nUsed ? O / nUsed : NaN, expShare: nUsed ? E / nUsed : NaN,
            ratio: E > 0 ? O / E : NaN, lo: q(0.025), hi: q(0.975)
        };
    }
    // 'weak' (málo dat), 'more', 'less', 'none' podle toho, zda 95% interval poměru obsahuje 1
    function spatialVerdict(r) {
        if (!(r.expected >= 5) || !(r.nUsed - r.expected >= 5) || r.nCells < 30) return 'weak';
        if (r.lo > 1) return 'more';
        if (r.hi < 1) return 'less';
        return 'none';
    }

    // --- bod v polygonu (GeoJSON Polygon / MultiPolygon) ---
    function ringContains(ring, x, y) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
    }
    function polygonContains(poly, x, y) {
        if (!ringContains(poly[0], x, y)) return false;
        for (let h = 1; h < poly.length; h++) if (ringContains(poly[h], x, y)) return false;   // díra
        return true;
    }
    // Připraví polygony s jejich obálkami. filter(feature) -> true/false vybere prvky.
    function buildPolygonIndex(geojson, filter) {
        const out = [];
        (geojson && geojson.features ? geojson.features : []).forEach(function (f) {
            if (!f || !f.geometry || (filter && !filter(f))) return;
            const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : (g.type === 'MultiPolygon' ? g.coordinates : []);
            polys.forEach(function (poly) {
                if (!poly || !poly[0] || poly[0].length < 3) return;
                let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
                poly[0].forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; });
                out.push({ poly: poly, x0: x0, y0: y0, x1: x1, y1: y1 });
            });
        });
        return out;
    }
    function pointInIndex(idx, lat, lon) {
        for (let i = 0; i < idx.length; i++) {
            const e = idx[i];
            if (lon < e.x0 || lon > e.x1 || lat < e.y0 || lat > e.y1) continue;
            if (polygonContains(e.poly, lon, lat)) return true;
        }
        return false;
    }
    // Test mnoha bodů najednou (pro Web Worker). Stejné souřadnice se počítají jen jednou.
    function pointsInIndex(input) {
        const lat = input.lat, lon = input.lon, idx = input.index, out = new Uint8Array(lat.length), cache = new Map();
        for (let i = 0; i < lat.length; i++) {
            const a = lat[i], b = lon[i];
            if (!(a >= -90 && a <= 90 && b >= -180 && b <= 180)) continue;
            const key = Math.round((a + 90) * 1e4) * 1e7 + Math.round((b + 180) * 1e4);
            let v = cache.get(key);
            if (v === undefined) { v = pointInIndex(idx, a, b) ? 1 : 0; cache.set(key, v); }
            out[i] = v;
        }
        return out;
    }
    // Jaký díl každé buňky mřížky leží v polygonech (odhad ze sub × sub bodů v buňce).
    function cellFractions(P, idx, sub) {
        sub = sub || 3;
        const frac = new Float32Array(P.n);
        for (let i = 0; i < P.n; i++) {
            const b = cellBounds(P, i);
            let any = false;
            for (let k = 0; k < idx.length; k++) { const e = idx[k]; if (!(b[3] < e.x0 || b[1] > e.x1 || b[2] < e.y0 || b[0] > e.y1)) { any = true; break; } }
            if (!any) continue;
            let hit = 0;
            for (let a = 0; a < sub; a++) for (let c = 0; c < sub; c++) {
                if (pointInIndex(idx, b[0] + (a + 0.5) * P.res / sub, b[1] + (c + 0.5) * P.res / sub)) hit++;
            }
            frac[i] = hit / (sub * sub);
        }
        return frac;
    }

    /* ---------- 8. zemětřesení: hlášení kolem dne otřesu ---------- */

    // data/quakes.json (viz quake_update.py) -> pole dnů (od 1. 1. 1900), poloh a magnitud
    function decodeQuakes(json) {
        const n = json.n, d = b64ToBytes(json.day), la = b64ToBytes(json.lat), lo = b64ToBytes(json.lon), mg = b64ToBytes(json.mag);
        const p = String(json.day0).split('-'), day0 = dayIndex(+p[0], +p[1], +p[2]);
        const i16 = function (u, i) { const v = u[2 * i] | (u[2 * i + 1] << 8); return v > 32767 ? v - 65536 : v; };
        const Q = { n: n, day: new Int32Array(n), lat: new Float32Array(n), lon: new Float32Array(n), mag: new Float32Array(n),
            minDay: day0, box: json.box || null, minMag: json.minMag || null, meta: { source: json.source, licence: json.licence, generated: json.generated } };
        for (let i = 0; i < n; i++) {
            Q.day[i] = day0 + (d[2 * i] | (d[2 * i + 1] << 8));
            Q.lat[i] = i16(la, i) / 100; Q.lon[i] = i16(lo, i) / 100; Q.mag[i] = mg[i] / 10;
        }
        return Q;
    }

    /* Body roztříděné do čtverců 1° a v každém seřazené podle dne. Díky tomu se dá rychle
     * projít jen to, co leží v okruhu a v rozmezí dnů. */
    function bucketPoints(lat, lon, day) {
        const map = new Map();
        for (let i = 0; i < lat.length; i++) {
            const d = day[i];
            if (!(lat[i] >= -90 && lat[i] <= 90 && lon[i] >= -180 && lon[i] <= 180) || d === null || d === undefined || d !== d) continue;
            const k = Math.min(179, Math.floor(lat[i] + 90)) * 360 + Math.min(359, Math.floor(lon[i] + 180));
            let a = map.get(k);
            if (!a) { a = []; map.set(k, a); }
            a.push(i);
        }
        map.forEach(function (a) { a.sort(function (x, y) { return day[x] - day[y]; }); });
        return { map: map, lat: lat, lon: lon, day: day };
    }
    // Zavolá fn(index, vzdálenost km) pro každý bod do radiusKm od místa a se dnem v rozmezí d0 až d1
    function forNear(B, lat, lon, radiusKm, d0, d1, fn) {
        const dLat = radiusKm / 111.19, dLon = dLat / Math.max(0.05, Math.cos(Math.min(89, Math.abs(lat) + dLat) * RAD));
        const r0 = Math.max(0, Math.floor(lat - dLat + 90)), r1 = Math.min(179, Math.floor(lat + dLat + 90));
        let c0 = Math.floor(lon - dLon + 180), c1 = Math.floor(lon + dLon + 180);
        if (c1 - c0 >= 359) { c0 = 0; c1 = 359; }
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const a = B.map.get(r * 360 + ((c % 360) + 360) % 360);
                if (!a) continue;
                let lo = 0, hi = a.length;
                while (lo < hi) { const m = (lo + hi) >> 1; if (B.day[a[m]] < d0) lo = m + 1; else hi = m; }
                for (let j = lo; j < a.length && B.day[a[j]] <= d1; j++) {
                    const km = haversineKm(lat, lon, B.lat[a[j]], B.lon[a[j]]);
                    if (km <= radiusKm) fn(a[j], km);
                }
            }
        }
    }

    /* Výběr hlavních otřesů od magnituda minMag. Otřes se vynechá, pokud do dcKm kilometrů
     * a dcDays dnů (před ním i po něm) leží silnější nebo stejně silný otřes, který už vybrán
     * je. Dotřesy a předtřesy by jinak počítaly stejná hlášení několikrát.
     * opts: { minMag, dcKm = 100, dcDays = 30, minDay, maxDay }. Vrací indexy do Q, podle času. */
    function selectQuakes(Q, opts) {
        opts = opts || {};
        const minMag = opts.minMag || 0, dcKm = opts.dcKm === undefined ? 100 : opts.dcKm, dcDays = opts.dcDays === undefined ? 30 : opts.dcDays;
        const minDay = opts.minDay === undefined ? -Infinity : opts.minDay, maxDay = opts.maxDay === undefined ? Infinity : opts.maxDay;
        const cand = [];
        for (let i = 0; i < Q.n; i++) if (Q.mag[i] >= minMag - 1e-6) cand.push(i);
        cand.sort(function (a, b) { return (Q.mag[b] - Q.mag[a]) || (Q.day[a] - Q.day[b]) || (a - b); });
        const kept = [], grid = new Map(), size = 2;
        const key = function (r, c) { return r * 1000 + ((c % 180) + 180) % 180; };
        for (let n = 0; n < cand.length; n++) {
            const i = cand[n], r = Math.floor((Q.lat[i] + 90) / size), c = Math.floor((Q.lon[i] + 180) / size);
            const span = Math.ceil(dcKm / 111.19 / size / Math.max(0.05, Math.cos(Math.min(89, Math.abs(Q.lat[i]) + 1) * RAD)));
            let drop = false;
            for (let rr = r - 1; rr <= r + 1 && !drop; rr++) {
                for (let cc = c - span; cc <= c + span && !drop; cc++) {
                    const list = grid.get(key(rr, cc));
                    if (!list) continue;
                    for (let m = 0; m < list.length; m++) {
                        const j = list[m];
                        if (Math.abs(Q.day[j] - Q.day[i]) <= dcDays && haversineKm(Q.lat[i], Q.lon[i], Q.lat[j], Q.lon[j]) <= dcKm) { drop = true; break; }
                    }
                }
            }
            if (drop) continue;
            const k = key(r, c);
            let list = grid.get(k);
            if (!list) { list = []; grid.set(k, list); }
            list.push(i);
            if (Q.day[i] >= minDay && Q.day[i] <= maxDay) kept.push(i);
        }
        kept.sort(function (a, b) { return (Q.day[a] - Q.day[b]) || (a - b); });
        return Int32Array.from(kept);
    }

    /* Pro každý vybraný otřes spočítá hlášení do radiusKm po dnech -L až +L kolem dne otřesu.
     * B = bucketPoints(hlášení). Vrací { counts (otřes × den), width, L, n }. */
    function epochCounts(Q, sel, B, radiusKm, L) {
        const width = 2 * L + 1, counts = new Int32Array(sel.length * width);
        for (let s = 0; s < sel.length; s++) {
            const q = sel[s], qd = Q.day[q], base = s * width + L - qd;
            forNear(B, Q.lat[q], Q.lon[q], radiusKm, qd - L, qd + L, function (i) { counts[base + B.day[i]]++; });
        }
        return { counts: counts, width: width, L: L, n: sel.length };
    }
    // Součet přes otřesy pro každý den -L až +L
    function epochProfile(E) {
        const out = new Float64Array(E.width);
        for (let s = 0; s < E.n; s++) for (let k = 0; k < E.width; k++) out[k] += E.counts[s * E.width + k];
        return out;
    }
    /* Srovná průměrný denní počet hlášení v okně dnů a až b (vůči dni otřesu) se srovnávacími
     * dny, které jsou od otřesu aspoň baseMin dnů. Obojí je u téhož otřesu a na témže místě,
     * takže dlouhodobý růst počtu hlášení ani hustota osídlení výsledek neovlivní.
     * Nejistota: otřesy se vybírají náhodně s vracením (opts.nBoot, opts.seed). */
    function epochSummary(E, a, b, baseMin, opts) {
        opts = opts || {};
        const L = E.L, nBoot = opts.nBoot || 1000, nWin = b - a + 1, nBase = 2 * (L - baseMin + 1);
        const w = [], bs = [];
        let W = 0, Bsum = 0;
        for (let s = 0; s < E.n; s++) {
            let wq = 0, bq = 0;
            for (let o = -L; o <= L; o++) {
                const c = E.counts[s * E.width + o + L];
                if (!c) continue;
                if (o >= a && o <= b) wq += c; else if (Math.abs(o) >= baseMin) bq += c;
            }
            if (wq || bq) { w.push(wq); bs.push(bq); W += wq; Bsum += bq; }
        }
        const scale = nBase / nWin, ratio = Bsum > 0 ? W * scale / Bsum : NaN;
        const rnd = mulberry32(opts.seed || 20261219), res = [];
        for (let k = 0; k < nBoot && Bsum > 0; k++) {
            let x = 0, y = 0;
            for (let m = 0; m < E.n; m++) {
                const j = Math.floor(rnd() * E.n);
                if (j < w.length) { x += w[j]; y += bs[j]; }
            }
            if (y > 0) res.push(x * scale / y);
        }
        res.sort(function (p, q) { return p - q; });
        const qf = function (f) { return res.length ? res[Math.min(res.length - 1, Math.max(0, Math.round(f * (res.length - 1))))] : NaN; };
        return { inWin: W, inBase: Bsum, nWinDays: nWin, nBaseDays: nBase, expected: Bsum / scale, ratio: ratio, lo: qf(0.025), hi: qf(0.975), nQuakes: E.n, nActive: w.length };
    }
    /* Nejbližší otřes k hlášení: do radiusKm a se dnem otřesu od (den - daysBefore) do
     * (den + daysAfter). QB = bucketPoints(otřesy). Vrací { index, km, lag } nebo null;
     * lag = den hlášení minus den otřesu. Přednost má otřes bližší v čase, pak v prostoru. */
    function quakeNear(QB, day, lat, lon, radiusKm, daysBefore, daysAfter) {
        let best = null;
        forNear(QB, lat, lon, radiusKm, day - daysBefore, day + daysAfter, function (i, km) {
            const lag = day - QB.day[i];
            if (!best || Math.abs(lag) < Math.abs(best.lag) || (Math.abs(lag) === Math.abs(best.lag) && km < best.km)) best = { index: i, km: km, lag: lag };
        });
        return best;
    }

    /* ---------- 9. hodnocení záznamů, duplicity mezi archivy, vlny hlášení ---------- */

    /* Znaky v popisu podle klíčových slov. Je to hledání slov, ne posouzení případu:
     * říká jen, že se o dané věci v popisu píše. Pořadí určuje bit v masce. */
    const FEATURES = [
        { id: 'close', re: /\b(land(ed|ing|s)?|on the ground|touched down|tree ?top (level|height)|at close range|close encounter|ce-?(1|2|3|i|ii|iii)\b|hover(ed|ing|s)? (just |right |directly |low )?(above|over) (the |my |our |a )?(ground|road|highway|car|truck|house|home|trees?|field|roof|yard)|\d+ ?(ft|feet|foot|yards|yds|m|meters|metres)\.? (away|above|overhead|off the ground|from (me|us|the car|witness)))|přist[aá]l/i },
        { id: 'beings', re: /\b(occupants?|humanoids?|beings|(a|the|strange|tall|small|little) being|entit(y|ies)|aliens?|creatures?|figures? (inside|in the|near the)|little (men|man|people)|abduct(ed|ion|ions|ee)|missing time|bytost|posádk)/i },
        { id: 'effects', re: /\b(burn(s|t)? (marks?|on)|burn(ed|t) (grass|ground|area|circle|ring|skin|spot|patch)|scorch(ed)?|(ground|physical|landing) (traces?|marks?|evidence)|trace case|imprints?|indentations?|radiat(ion|ed)|radioactiv\w*|geiger|(car|engine|motor|vehicle|truck) (died|stalled|stopped|quit|failed|cut out)|(headlights|car lights|house lights|street ?lights) (died|went out|failed|dimmed|flickered)|power (outage|failure|went out|loss)|black ?out|(radio|tv|television|electrical|electronic|electromagnetic|em) (interference|effects?|static|failure|went dead|disturbance)|compass (spun|needle|deviat\w*|affected)|animal reactions?|dogs? (bark\w*|howl\w*|react\w*|whin\w*)|paraly[sz]ed|sunburn\w*|nausea|felt (heat|warmth)|výpadek proudu|motor zhasl)/i },
        { id: 'record', re: /\b(radar|photo(s|graph|graphs|graphed)?|pictures? (were |was )?taken|(took|take|taken|has|have|got|shot|snapped) (a |some |several |many |the |two |three )?(pictures?|pics|video|footage)|video(s|taped|tape)?|film(ed)?|footage|on camera|camcorder|fotograf\w*|nato[čc]il\w*)/i },
        { id: 'witness', re: /\b(pilots?|air ?crews?|co-?pilot|flight crew|police(man|men)?|police officers?|officers?|sheriffs?|deput(y|ies)|troopers?|military|air force|usaf|raf|navy|army|coast guard|astronom(er|ers)|air traffic|(tower|radar|traffic) controllers?|(multiple|many|several|numerous|independent) (witnesses|observers)|\d+\+? (witnesses|observers)|(hundreds|thousands|dozens) of (people|witnesses|residents|persons|observers|motorists|spectators)|crowd|polici\w*|voj[aá]\w*)/i },
        { id: 'motion', re: /\b(right[- ]angle\w*|90[- ]degree|zig[- ]?zag\w*|instant(ly|aneous|aneously)? (acceler\w*|stop\w*|turn\w*|chang\w*|revers\w*|disappear\w*|vanish\w*)|(acceler\w*|stopped|vanished|disappeared|turned) instant(ly|aneously)|shot (off|away|up|straight up|out of sight)|accelerat\w* (rapidly|instantly|away|at)|(fantastic|incredible|impossible|tremendous|unbelievable|terrific|extreme) (speed|rate|velocity|acceleration)|high rate of speed|abrupt(ly)?|erratic(ally)?|darted|darting|stopped (suddenly|abruptly|dead|instantly)|sudden stops?|reversed (direction|course)|maneuver\w*|manoeuv\w*|cik ?cak\w*|prav[ýé]m? [úu]hl\w*)/i },
        { id: 'structure', re: /\b(windows|(with|had|has|row of|lit|lighted|square|round) (a |\d+ )?windows?|portholes?|domes?|domed|cupola|metallic|metal|antennas?|antennae|(three|four|3|4|landing|tripod) legs|landing (gear|struts|pads)|hatch(es)?|fins|rivets?|seams?|structured|okn[ay]|kopul\w*|kovov\w*)/i },
        { id: 'silent', re: /\b(no (sound|noise)s?|(made|making|makes|emitted|heard|hear) no (sound|noise)|without (a |any )?(sound|noise)|silent(ly)?|soundless(ly)?|noiseless(ly)?|bezhlu[čc]n\w*|nehlu[čc]n\w*|bez zvuku)/i },
        { id: 'nowings', re: /\b(no (visible )?(wings?|tail|exhaust|contrails?|vapor trails?|vapour trails?|means of propulsion|propulsion|engines?(?! (noise|sound))|rotors?|propellers?)|without (any )?(wings|a tail|exhaust|contrails?|engines?))\b/i },
        { id: 'transmedium', re: /\b((into|out of|entered|emerged from|rose (up )?(out of|from)|came (up )?out of|dove into|dived into|plunged into|splashed into|beneath|under) the (water|ocean|sea|lake|river|bay)|under ?water|submerged|vyno[řr]il\w* se z|pod vodou)/i },
        { id: 'vanish', re: /\b(vanish(ed|es|ing)?|blinked out|winked out|(just|simply|suddenly|instantly|abruptly) disappeared|disappeared (instantly|suddenly|abruptly|in an instant|into thin air|without a trace)|cloak(ed|ing)?|became invisible|turned invisible|n[áa]hle zmizel\w*)/i }
    ];
    // Pět znaků podle seznamu „5 Observables“ (pohyb, ticho, bez křídel a pohonu, voda, zmizení)
    const OBSERVABLE_IDS = ['motion', 'silent', 'nowings', 'transmedium', 'vanish'];
    const FEATURE_IDS = FEATURES.map(function (f) { return f.id; });
    const OBSERVABLE_MASK = OBSERVABLE_IDS.reduce(function (m, id) { return m | (1 << FEATURE_IDS.indexOf(id)); }, 0);
    function featureMask(text) {
        if (!text) return 0;
        let m = 0;
        for (let i = 0; i < FEATURES.length; i++) if (FEATURES[i].re.test(text)) m |= 1 << i;
        return m;
    }
    const DETAIL_RE = /\b(red|orange|white|blue|green|yellow|silver|black|gr[ae]y|amber|gold(en)?|pink|purple|silent(ly)?|soundless|noiseless|no (sound|noise)|hum(ming)?|buzz(ing)?|roar(ing)?|whistl\w*|whirr?\w*)\b/i;
    const NO_SHAPE = { '': 1, unknown: 1, other: 1 };
    /* Úplnost údajů 0 až 5, po bodu za: čas pozorování, tvar, trvání, popis aspoň 60 znaků,
     * barvu nebo zvuk. o = { hasTime, shape, hasDuration, text, color, sound } */
    function infoScore(o) {
        const text = o.text || '';
        return (o.hasTime ? 1 : 0) + (o.shape && !NO_SHAPE[String(o.shape).toLowerCase()] ? 1 : 0) + (o.hasDuration ? 1 : 0) +
            (text.length >= 60 ? 1 : 0) + ((o.color || o.sound || DETAIL_RE.test(text)) ? 1 : 0);
    }
    // Kategorie: A = katalog uvádí vysvětlení, B = málo údajů (úplnost 0 nebo 1), C = ostatní
    function categoryOf(info, expl) { return expl ? 'A' : (info <= 1 ? 'B' : 'C'); }
    // Otisk začátku textu (prvních len písmen a číslic) pro hledání duplicit; 0 = text je kratší než minLen
    function textKey(text, len, minLen) {
        const norm = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, len || 80);
        if (norm.length < (minLen || 20)) return 0;
        let h = 2166136261;
        for (let i = 0; i < norm.length; i++) { h ^= norm.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h | 0) || 1;
    }

    /* Hledání duplicit. inp: day, lat, lon, minute (minuta dne, -1 = čas neznámý), arch (číslo
     * archivu, -1 = neznámý), full (1 = záznam s plným textem, 0 = katalogový), key (textKey),
     * head (textKey(text, 12, 6), otisk prvních 12 znaků).
     * Dva druhy:
     *   1 = týž archiv má jedno hlášení dvakrát: stejný den a minuta, do km kilometrů, jednou
     *       s plným textem a jednou jako katalogový záznam, a oba texty začínají stejně nebo
     *       katalogový text chybí (skryje se katalogový); nebo dva záznamy se stejným textem
     *       na stejném místě (skryje se druhý);
     *   2 = týž případ ve více archivech: stejný den, do km kilometrů, časy se liší nejvýš
     *       o opts.minutes (nebo čas chybí). Zůstanou záznamy archivu, který jich má ve skupině
     *       nejvíc; ostatní se skryjí. Počet různých hlášení se tak neztrácí.
     * Vrací { hidden, kind, group, nArch, stats }. */
    function findDuplicates(inp, opts) {
        opts = opts || {};
        const km = opts.km || 10, tol = opts.minutes === undefined ? 90 : opts.minutes;
        const day = inp.day, lat = inp.lat, lon = inp.lon, minute = inp.minute, arch = inp.arch, full = inp.full, key = inp.key, head = inp.head, n = day.length;
        const hidden = new Uint8Array(n), kind = new Uint8Array(n), nArch = new Uint8Array(n), linked = new Uint8Array(n);
        const group = new Int32Array(n).fill(-1), mate = new Int32Array(n).fill(-1), parent = new Int32Array(n);
        const stats = { same: 0, exact: 0, groups: 0, groupRecords: 0, cross: 0, byArch: [0, 0, 0, 0] };
        const find = function (x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
        const byDay = new Map();
        for (let i = 0; i < n; i++) {
            parent[i] = i;
            if (day[i] !== day[i] || !(lat[i] >= -90 && lat[i] <= 90) || !(lon[i] >= -180 && lon[i] <= 180)) continue;
            nArch[i] = 1;
            let list = byDay.get(day[i]);
            if (!list) { list = []; byDay.set(day[i], list); }
            list.push(i);
        }
        const dLat = km / 111.19;
        byDay.forEach(function (list) {
            if (list.length < 2) return;
            list.sort(function (a, b) { return (lat[a] - lat[b]) || (a - b); });
            // 1. duplicity uvnitř jednoho archivu; nejdřív dvojice se stejným začátkem textu, pak katalogové bez textu
            for (let pass = 0; pass < 2; pass++) {
                for (let a = 0; a < list.length; a++) {
                    const i = list[a];
                    if (arch[i] < 0 || minute[i] < 0) continue;
                    for (let b = a + 1; b < list.length && lat[list[b]] - lat[i] <= dLat; b++) {
                        const j = list[b];
                        if (arch[j] !== arch[i] || minute[j] !== minute[i] || hidden[i] || hidden[j]) continue;
                        if (full[i] !== full[j]) {
                            const cat = full[i] ? j : i;
                            if (mate[i] >= 0 || mate[j] >= 0) continue;
                            if (pass === 0 ? !(head[i] !== 0 && head[i] === head[j]) : head[cat] !== 0) continue;
                            if (haversineKm(lat[i], lon[i], lat[j], lon[j]) > km) continue;
                            mate[i] = j; mate[j] = i;
                            hidden[cat] = 1; kind[cat] = 1; stats.same++;
                        } else if (pass === 0 && key[i] !== 0 && key[i] === key[j] && haversineKm(lat[i], lon[i], lat[j], lon[j]) <= 1) {
                            const h = Math.max(i, j);
                            hidden[h] = 1; kind[h] = 1; stats.exact++;
                        }
                    }
                }
            }
            for (let a = 0; a < list.length; a++) {            // 2. týž případ v různých archivech
                const i = list[a];
                if (hidden[i] || arch[i] < 0) continue;
                for (let b = a + 1; b < list.length && lat[list[b]] - lat[i] <= dLat; b++) {
                    const j = list[b];
                    if (hidden[j] || arch[j] < 0 || arch[j] === arch[i]) continue;
                    if (minute[i] >= 0 && minute[j] >= 0 && Math.abs(minute[i] - minute[j]) > tol) continue;
                    if (haversineKm(lat[i], lon[i], lat[j], lon[j]) > km) continue;
                    const ra = find(i), rb = find(j);
                    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
                    linked[i] = 1; linked[j] = 1;
                }
            }
        });
        const members = new Map();
        for (let i = 0; i < n; i++) {
            if (!linked[i]) continue;
            const r = find(i);
            let list = members.get(r);
            if (!list) { list = []; members.set(r, list); }
            list.push(i);
        }
        let gid = 0;
        members.forEach(function (list) {
            const cnt = new Map();
            list.forEach(function (i) {
                let c = cnt.get(arch[i]);
                if (!c) { c = { n: 0, full: 0 }; cnt.set(arch[i], c); }
                c.n++; if (full[i]) c.full = 1;
            });
            let best = -1, bc = null;
            cnt.forEach(function (c, a) {
                if (!bc || c.n > bc.n || (c.n === bc.n && (c.full > bc.full || (c.full === bc.full && a < best)))) { best = a; bc = c; }
            });
            const na = Math.min(255, cnt.size);
            list.forEach(function (i) {
                group[i] = gid; nArch[i] = na;
                if (arch[i] !== best) { hidden[i] = 1; kind[i] = 2; stats.cross++; }
            });
            gid++; stats.groups++; stats.groupRecords += list.length; stats.byArch[Math.min(5, cnt.size) - 2]++;
        });
        for (let i = 0; i < n; i++) {                           // skrytý dvojník patří do skupiny svého protějšku
            if (kind[i] === 1 && mate[i] >= 0 && group[mate[i]] >= 0) { group[i] = group[mate[i]]; nArch[i] = nArch[mate[i]]; }
        }
        return { hidden: hidden, kind: kind, group: group, nArch: nArch, mate: mate, stats: stats };
    }

    /* Vlny hlášení metodou ST-DBSCAN: hlášení patří k sobě, když jsou od sebe nejvýš km
     * kilometrů a days dnů. Jádrem vlny je hlášení, které má v tomto okolí (včetně sebe)
     * aspoň minPts hlášení; vlna se od jader šíří dál. Vrací { labels, n }: číslo vlny
     * pro každé hlášení (-1 = mimo vlnu). */
    function stDbscan(lat, lon, day, opts) {
        opts = opts || {};
        const km = opts.km || 50, days = opts.days === undefined ? 2 : opts.days, minPts = opts.minPts || 5, n = lat.length;
        const B = bucketPoints(lat, lon, day), labels = new Int32Array(n).fill(-2);
        const query = function (i) {
            const out = [];
            forNear(B, lat[i], lon[i], km, day[i] - days, day[i] + days, function (j) { out.push(j); });
            return out;
        };
        let c = 0;
        for (let i = 0; i < n; i++) {
            if (labels[i] !== -2) continue;
            const nb = query(i);
            if (nb.length < minPts) { labels[i] = -1; continue; }
            labels[i] = c;
            while (nb.length) {
                const j = nb.pop();
                if (labels[j] === -1) { labels[j] = c; continue; }      // okrajové hlášení
                if (labels[j] !== -2) continue;
                labels[j] = c;
                const nb2 = query(j);
                if (nb2.length >= minPts) for (let k = 0; k < nb2.length; k++) if (labels[nb2[k]] < 0) nb.push(nb2[k]);
            }
            c++;
        }
        return { labels: labels, n: c };
    }
    /* Popis vln: počet hlášení, první a poslední den, střed, poloměr a srovnání s obvyklým
     * počtem. Obvyklý počet = hlášení ve stejném okruhu za rok před vlnou a rok po ní,
     * přepočtená na délku vlny (opts.minDay a opts.maxDay omezí rok na pokrytí daty).
     * Vrací pole seřazené podle počtu hlášení. */
    function waveSummaries(W, lat, lon, day, opts) {
        opts = opts || {};
        const km = opts.km || 50, list = [];
        for (let c = 0; c < W.n; c++) list.push({ id: c, n: 0, dayMin: Infinity, dayMax: -Infinity, lat: 0, lon: 0, radiusKm: 0, first: -1 });
        for (let i = 0; i < lat.length; i++) {
            const c = W.labels[i];
            if (c < 0) continue;
            const w = list[c];
            w.n++; w.lat += lat[i]; w.lon += lon[i];
            if (day[i] < w.dayMin) { w.dayMin = day[i]; w.first = i; }
            if (day[i] > w.dayMax) w.dayMax = day[i];
        }
        list.forEach(function (w) { w.lat /= w.n; w.lon /= w.n; });
        for (let i = 0; i < lat.length; i++) {
            const c = W.labels[i];
            if (c < 0) continue;
            const d = haversineKm(list[c].lat, list[c].lon, lat[i], lon[i]);
            if (d > list[c].radiusKm) list[c].radiusKm = d;
        }
        const B = bucketPoints(lat, lon, day);
        const minDay = opts.minDay === undefined ? -Infinity : opts.minDay, maxDay = opts.maxDay === undefined ? Infinity : opts.maxDay;
        list.forEach(function (w) {
            const R = Math.max(w.radiusKm, km), span = w.dayMax - w.dayMin + 1;
            const d0 = Math.max(minDay, w.dayMin - 365), d1 = Math.min(maxDay, w.dayMax + 365), baseDays = (w.dayMin - d0) + (d1 - w.dayMax);
            let inSpan = 0, out = 0;
            forNear(B, w.lat, w.lon, R, d0, d1, function (i) { if (B.day[i] >= w.dayMin && B.day[i] <= w.dayMax) inSpan++; else out++; });
            w.inArea = inSpan;
            w.expected = baseDays > 0 ? out * span / baseDays : NaN;
            w.ratio = w.expected > 0 ? inSpan / w.expected : (baseDays > 0 ? Infinity : NaN);
        });
        list.sort(function (a, b) { return (b.n - a.n) || (a.dayMin - b.dayMin); });
        return list;
    }

    /* ---------- 10. polární záře: Kp a geomagnetická šířka ---------- */

    // kp_data.json (viz kp_update.py): osm znaků na den, znak = Kp ve třetinách podle abecedy
    function decodeKp(json) {
        const str = json.kp, lut = new Uint8Array(128).fill(255), k3 = new Uint8Array(str.length);
        for (let i = 0; i < json.alphabet.length; i++) lut[json.alphabet.charCodeAt(i)] = i;
        for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); k3[i] = c < 128 ? lut[c] : 255; }
        return { start: Date.parse(json.start + 'T00:00:00Z'), n: k3.length, k3: k3 };
    }
    // Kp v tříhodinovém okně, do kterého patří čas utMs (NaN = údaj není)
    function kpAt(K, utMs) {
        const i = Math.floor((utMs - K.start) / 10800000);
        return (i >= 0 && i < K.n && K.k3[i] !== 255) ? K.k3[i] / 3 : NaN;
    }
    // Severní geomagnetický pól (osa dipólu) podle modelu IGRF: rok, šířka, délka
    const DIPOLE_POLE = [[1900, 78.68, -68.79], [1950, 78.47, -68.85], [1980, 78.81, -70.76], [2000, 79.61, -71.57], [2010, 80.09, -72.21], [2020, 80.65, -72.68]];
    function dipolePole(year) {
        const T = DIPOLE_POLE;
        if (!(year > T[0][0])) return [T[0][1], T[0][2]];
        for (let i = 1; i < T.length; i++) {
            if (year <= T[i][0]) {
                const f = (year - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
                return [T[i - 1][1] + f * (T[i][1] - T[i - 1][1]), T[i - 1][2] + f * (T[i][2] - T[i - 1][2])];
            }
        }
        return [T[T.length - 1][1], T[T.length - 1][2]];
    }
    // Geomagnetická šířka místa (dipólové přiblížení, přesnost asi 1 až 2 stupně)
    function geomagLat(lat, lon, year) {
        const pole = dipolePole(year);
        const x = Math.sin(lat * RAD) * Math.sin(pole[0] * RAD) + Math.cos(lat * RAD) * Math.cos(pole[0] * RAD) * Math.cos((lon - pole[1]) * RAD);
        return Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
    }
    /* Geomagnetická šířka, do které při daném Kp sahá polární záře v nadhlavníku
     * (tabulka NOAA SWPC: Kp 0 = 66,5°, Kp 9 = 48,1°). Nízko nad obzorem je záře vidět
     * ještě o několik stupňů blíž k rovníku (margin, výchozí 4°). */
    function auroraLimit(kp) { return 66.5 - 2.044 * kp; }
    function auroraPossible(magLat, kp, margin) {
        return Math.abs(magLat) >= auroraLimit(kp) - (margin === undefined ? 4 : margin);
    }

    /* ---------- 11. sluneční erupce: hlášení kolem dne erupce ---------- */

    // data/flares.json (viz flare_update.py): den od 1. 1. 1900, minuta maxima (UT), síla v desetinách třídy M
    function decodeFlares(json) {
        const p = String(json.last_day).split('-');
        return { n: json.n, day: Int32Array.from(json.day), minute: Int16Array.from(json.minute), mag: Int32Array.from(json.mag),
            minDay: json.day[0], maxDay: dayIndex(+p[0], +p[1], +p[2]), meta: { generated: json.generated, first: json.first_day, last: json.last_day } };
    }
    // M5,0 = 50 -> „M5.0“, X2,8 = 280 -> „X2.8“
    function flareClass(mag) { return mag >= 100 ? 'X' + (mag / 100).toFixed(1) : 'M' + (mag / 10).toFixed(1); }
    /* Výběr hlavních erupcí od síly minMag. Erupce se vynechá, pokud do gapDays dnů (před ní
     * i po ní) je silnější nebo stejně silná erupce, která už vybraná je. Aktivní oblast dává
     * erupce po sobě celé dny a stejná hlášení by se jinak počítala několikrát.
     * opts: { minMag, gapDays = 14, minDay, maxDay }. Vrací indexy do F, podle času. */
    function selectFlares(F, opts) {
        opts = opts || {};
        const minMag = opts.minMag || 0, gap = opts.gapDays === undefined ? 14 : opts.gapDays;
        const minDay = opts.minDay === undefined ? -Infinity : opts.minDay, maxDay = opts.maxDay === undefined ? Infinity : opts.maxDay;
        const cand = [];
        for (let i = 0; i < F.n; i++) if (F.mag[i] >= minMag) cand.push(i);
        cand.sort(function (a, b) { return (F.mag[b] - F.mag[a]) || (a - b); });
        const kept = [];
        for (let c = 0; c < cand.length; c++) {
            const d = F.day[cand[c]];
            let free = true;
            for (let k = 0; k < kept.length; k++) if (Math.abs(F.day[kept[k]] - d) <= gap) { free = false; break; }
            if (free) kept.push(cand[c]);
        }
        return Int32Array.from(kept.filter(function (i) { return F.day[i] >= minDay && F.day[i] <= maxDay; }).sort(function (a, b) { return (F.day[a] - F.day[b]) || (a - b); }));
    }
    /* Počty hlášení po dnech -L až +L kolem zadaných dnů. hist = počty hlášení po dnech,
     * hist[0] je den day0. Výsledek má stejný tvar jako epochCounts (viz epochSummary). */
    function dayEpochCounts(hist, day0, days, L) {
        const width = 2 * L + 1, counts = new Int32Array(days.length * width);
        for (let s = 0; s < days.length; s++) {
            for (let k = 0; k < width; k++) {
                const i = days[s] - L + k - day0;
                if (i >= 0 && i < hist.length) counts[s * width + k] = hist[i];
            }
        }
        return { counts: counts, width: width, L: L, n: days.length };
    }

    return {
        MS_DAY: MS_DAY, EPOCH_1900: EPOCH_1900, STARLINK_FIRST_DAY: STARLINK_FIRST_DAY, LAUNCH_WINDOW: LAUNCH_WINDOW,
        EXPL_GROUPS: EXPL_GROUPS,
        parseMeta: parseMeta, explGroup: explGroup, fixCatalogGeo: fixCatalogGeo, fixLongitude: fixLongitude,
        parseDt: parseDt, dayIndex: dayIndex, dayToDate: dayToDate,
        zoneFor: zoneFor, zoneOffsetMs: zoneOffsetMs, localToUt: localToUt,
        sunInfo: sunInfo, sunAltitude: sunAltitude, sunClass: sunClass, dayClassFractions: dayClassFractions, sunBatch: sunBatch,
        mulberry32: mulberry32, shiftTest: shiftTest, verdictOf: verdictOf,
        decodeLaunches: decodeLaunches, findLaunch: findLaunch, daysSinceStarlink: daysSinceStarlink, haversineKm: haversineKm, trainLike: trainLike,
        decodePopulation: decodePopulation, decodeLight: decodeLight, lightClass: lightClass, rleDecode: rleDecode, cellOf: cellOf, cellBounds: cellBounds, epochWeights: epochWeights, rangeWeights: rangeWeights,
        popWeighted: popWeighted, countryPopWeighted: countryPopWeighted, regionPopWeighted: regionPopWeighted,
        yearHistWeights: yearHistWeights, poissonInterval: poissonInterval, spatialCompare: spatialCompare, spatialVerdict: spatialVerdict,
        buildPolygonIndex: buildPolygonIndex, pointInIndex: pointInIndex, pointsInIndex: pointsInIndex, cellFractions: cellFractions,
        decodeQuakes: decodeQuakes, bucketPoints: bucketPoints, forNear: forNear, selectQuakes: selectQuakes,
        epochCounts: epochCounts, epochProfile: epochProfile, epochSummary: epochSummary, quakeNear: quakeNear,
        FEATURE_IDS: FEATURE_IDS, featureMask: featureMask, infoScore: infoScore, categoryOf: categoryOf, textKey: textKey,
        findDuplicates: findDuplicates, stDbscan: stDbscan, waveSummaries: waveSummaries,
        OBSERVABLE_IDS: OBSERVABLE_IDS, OBSERVABLE_MASK: OBSERVABLE_MASK,
        decodeFlares: decodeFlares, flareClass: flareClass, selectFlares: selectFlares, dayEpochCounts: dayEpochCounts,
        decodeKp: decodeKp, kpAt: kpAt, dipolePole: dipolePole, geomagLat: geomagLat, auroraLimit: auroraLimit, auroraPossible: auroraPossible
    };
});
