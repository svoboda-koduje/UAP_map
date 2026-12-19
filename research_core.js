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

    /* Noční svícení (data/light.json, viz population_update.py): třídy 0-3 v mřížce 5'
     * (délkově kódované) a podíl obyvatel buněk populační mřížky ve třídách 1-3. */
    function rleDecode(bytes, total) {
        const out = new Uint8Array(total);
        let pos = 0, i = 0;
        while (i < bytes.length && pos < total) {
            const b = bytes[i++], cls = b >> 6;
            let len = (b & 63) + 1;
            if ((b & 63) === 63) { len = (bytes[i] | (bytes[i + 1] << 8)) + 1; i += 2; }
            if (cls) out.fill(cls, pos, Math.min(total, pos + len));
            pos += len;
        }
        return out;
    }
    function decodeLight(json, P) {
        const n = json.cells, shares = [new Float32Array(n)];
        for (let k = 0; k < 3; k++) {
            const u = b64ToBytes(json.shares[k]), f = new Float32Array(n);
            for (let i = 0; i < n; i++) f[i] = u[i] / 255;
            shares.push(f);
        }
        for (let i = 0; i < n; i++) shares[0][i] = Math.max(0, 1 - shares[1][i] - shares[2][i] - shares[3][i]);
        return {
            nx: json.nx, row0: json.row0, rows: json.rows, res: json.res, year: json.year, breaks: json.breaks,
            cls: rleDecode(b64ToBytes(json.rle), json.nx * json.rows), shares: shares,
            aligned: !P || P.n === n, meta: { source: json.source, licence: json.licence }
        };
    }
    // Třída nočního svícení v místě (0 tma, 1 slabé, 2 střední, 3 silné), -1 pro neplatné souřadnice.
    function lightClass(Lg, lat, lon) {
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return -1;
        const r = Math.floor((90 - lat) / Lg.res + 1e-9) - Lg.row0;
        let c = Math.floor((lon + 180) / Lg.res + 1e-9);
        if (c >= Lg.nx) c = Lg.nx - 1;
        if (r < 0 || r >= Lg.rows) return 0;        // mimo rastr (polární oblasti) je tma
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
        buildPolygonIndex: buildPolygonIndex, pointInIndex: pointInIndex, pointsInIndex: pointsInIndex, cellFractions: cellFractions
    };
});
