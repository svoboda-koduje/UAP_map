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
        // posunuté sloupce: ve sloupci "země" je kód státu USA a souřadnice leží v USA
        const low = c.toLowerCase();
        if (c.length === 2 && c !== 'US' && US_ZONES[low] && inUsBox(lat, lon)) return { country: 'us', state: low };
        return null;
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

    return {
        MS_DAY: MS_DAY, EPOCH_1900: EPOCH_1900, STARLINK_FIRST_DAY: STARLINK_FIRST_DAY, LAUNCH_WINDOW: LAUNCH_WINDOW,
        EXPL_GROUPS: EXPL_GROUPS,
        parseMeta: parseMeta, explGroup: explGroup, fixCatalogGeo: fixCatalogGeo,
        parseDt: parseDt, dayIndex: dayIndex, dayToDate: dayToDate,
        zoneFor: zoneFor, zoneOffsetMs: zoneOffsetMs, localToUt: localToUt,
        sunInfo: sunInfo, sunAltitude: sunAltitude, sunClass: sunClass, dayClassFractions: dayClassFractions, sunBatch: sunBatch,
        mulberry32: mulberry32, shiftTest: shiftTest, verdictOf: verdictOf,
        decodeLaunches: decodeLaunches, findLaunch: findLaunch, daysSinceStarlink: daysSinceStarlink, haversineKm: haversineKm, trainLike: trainLike
    };
});
