// Testy výpočetního jádra badatelských nástrojů.
// Spuštění z kořene repozitáře:   node tests/research_core.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RC = require(path.join(root, 'research_core.js'));

let passed = 0, failed = 0;
function ok(cond, name) { if (cond) passed++; else { failed++; console.error('SELHALO: ' + name); } }
function near(a, b, tol, name) { ok(Math.abs(a - b) <= tol, name + ' (vyšlo ' + a + ', čekáno ' + b + ' ± ' + tol + ')'); }
const HOUR = 3600000;

// --- 1. pole v popisu ---------------------------------------------------------
{
    const m = RC.parseMeta('Craft approached from E, no sound. Type: 6 | Color: Chrome | Sound: NoSound | Source: UFOReportCtr | Author: Davenport Peter');
    ok(m && m.text === 'Craft approached from E, no sound.', 'parseMeta: text bez polí');
    ok(m && m.type === '6' && m.color === 'Chrome' && m.sound === 'NoSound' && m.source === 'UFOReportCtr' && m.author === 'Davenport Peter', 'parseMeta: všechna pole');
    const e = RC.parseMeta('Bright streak. Type: 2 | Explanation: Meteor | Source: BlueBook1 | Author: Blue Book');
    ok(e && e.expl === 'Meteor' && RC.explGroup(e.expl) === 'meteor', 'parseMeta: vysvětlení a jeho skupina');
    ok(RC.parseMeta('Fleets holding position') === null, 'parseMeta: popis bez polí');
    ok(RC.parseMeta('He said: "Source: unknown" and left') === null, 'parseMeta: dvojtečka uprostřed věty není pole');
    const s = RC.parseMeta('Source: GEberhart1 | Author: Eberhart George');
    ok(s && s.text === '' && s.source === 'GEberhart1', 'parseMeta: jen pole, žádný text');
    ok(RC.explGroup('Venus') === 'astro' && RC.explGroup('Swamp') === 'other' && RC.explGroup(null) === null, 'explGroup');
}

// --- 2. kódy zemí ---------------------------------------------------------------
{
    const g = (c, s, lat, lon) => RC.fixCatalogGeo(c, s, lat, lon);
    ok(g('CN', 'ON', 43.4, -79.7).country === 'ca', 'CN + ON = Kanada');
    ok(g('CN', '', 39.9, 116.4) === null, 'CN bez provincie se nemění');
    ok(g('cn', 'on', 43.4, -79.7) === null, 'malá písmena (NUFORC) se nemění');
    ok(g('AU', 'NZL', -41, 174).country === 'nz' && g('AU', 'NSW', -33.9, 151.2) === null, 'AU: Nový Zéland vs. Austrálie');
    ok(g('CA', 'MEX', 19.4, -99.1).country === 'mx' && g('CA', 'ON', 43.4, -79.7) === null && g('CA', 'GUA', 14.6, -90.5).country === '', 'CA: Střední Amerika vs. Kanada');
    ok(g('ARG', 'CORDOBA', -31.4, -64.2).country === 'ar' && g('US', 'TX', 29.4, -98.6) === null, 'třípísmenné kódy');
    const ny = g('NY', 'BROOKLYN', 40.64, -73.9);
    ok(ny && ny.country === 'us' && ny.state === 'ny', 'posunuté sloupce: NY ve sloupci země');
    const ca = g('CA', 'HOLLYWOOD', 34.1, -118.3);
    ok(ca && ca.country === 'us' && ca.state === 'ca', 'posunuté sloupce: Kalifornie');
    ok(g('DE', '', 52.5, 13.4) === null && g('IN', '', 28.6, 77.2) === null, 'DE a IN mimo USA zůstávají Německo a Indie');
    ok(g('FR', '', 48.9, 2.3) === null && g('GB', '', 51.5, -0.1) === null, 'FR a GB se nemění');
}

// --- 3. čas ---------------------------------------------------------------------
{
    const p = RC.parseDt('10/15/1973 18:00');
    ok(p && p.y === 1973 && p.mo === 10 && p.d === 15 && p.h === 18 && p.hasTime, 'parseDt s časem');
    ok(RC.parseDt('6/1/1950').hasTime === false, 'parseDt bez času');
    ok(RC.parseDt('6/1/1950 77:00').hasTime === false, 'parseDt: nesmyslná hodina = čas neznáme');
    ok(RC.parseDt('13/40/1950') === null, 'parseDt: nesmyslné datum');
    ok(RC.dayIndex(1900, 1, 1) === 0 && RC.dayIndex(1900, 3, 1) === 59, 'dayIndex (rok 1900 není přestupný)');

    ok(RC.zoneFor('us', 'ny', 40.7, -74) === 'America/New_York', 'pásmo: New York');
    ok(RC.zoneFor('us', 'fl', 30.4, -87.2) === 'America/Chicago' && RC.zoneFor('us', 'fl', 25.8, -80.2) === 'America/New_York', 'pásmo: Florida má dvě');
    ok(RC.zoneFor('', 'tx', 29.4, -98.6) === 'America/Chicago', 'pásmo: stát USA bez uvedené země');
    ok(RC.zoneFor('ca', 'que', 45.5, -73.6) === 'America/Toronto' && RC.zoneFor('au', 'wau', -31.9, 115.9) === 'Australia/Perth', 'pásmo: Kanada, Austrálie');
    ok(RC.zoneFor('br', '', -23, -46) === null, 'pásmo: neznámá země');

    const L = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi || 0);
    near(RC.localToUt(L(2020, 7, 1, 12), 'America/New_York', -74).ut, L(2020, 7, 1, 16), 0, 'New York v létě: UT-4');
    near(RC.localToUt(L(2020, 1, 15, 12), 'America/New_York', -74).ut, L(2020, 1, 15, 17), 0, 'New York v zimě: UT-5');
    near(RC.localToUt(L(2020, 7, 1, 12), 'America/Phoenix', -112).ut, L(2020, 7, 1, 19), 0, 'Phoenix bez letního času: UT-7');
    near(RC.localToUt(L(1990, 7, 1, 12), 'America/Indiana/Indianapolis', -86).ut, L(1990, 7, 1, 17), 0, 'Indianapolis 1990 bez letního času');
    near(RC.localToUt(L(1975, 2, 1, 12), 'America/Chicago', -88).ut, L(1975, 2, 1, 18), 0, 'Chicago, zima 1975: UT-6');
    near(RC.localToUt(L(1974, 2, 1, 12), 'America/Chicago', -88).ut, L(1974, 2, 1, 17), 0, 'Chicago, celoroční letní čas 1974: UT-5');
    near(RC.localToUt(L(2020, 7, 1, 22), 'Europe/Prague', 14).ut, L(2020, 7, 1, 20), 0, 'Praha v létě: UT+2');
    const f = RC.localToUt(L(2020, 7, 1, 12), null, -46.6);
    ok(f.method === 2 && f.ut === L(2020, 7, 1, 15), 'odhad podle délky: -46,6° = UT-3');
    ok(RC.localToUt(L(2020, 7, 1, 12), 'Neexistuje/Pasmo', 15).method === 2, 'neznámé pásmo: odhad podle délky');
}

// --- 4. Slunce ------------------------------------------------------------------
{
    near(RC.sunAltitude(Date.UTC(2024, 5, 21, 12), 0, 0), 66.56, 0.3, 'slunovrat, rovník, poledne');
    near(RC.sunAltitude(Date.UTC(2024, 2, 20, 12), 50, 0), 40.0, 0.5, 'rovnodennost, 50° s. š., poledne');
    ok(RC.sunAltitude(Date.UTC(2024, 11, 21, 0), 50, 0) < -60, 'zimní půlnoc: Slunce hluboko pod obzorem');
    // Londýn 21. 6. 2024: západ Slunce ve 20:21 UT
    near(RC.sunInfo(Date.UTC(2024, 5, 21, 21, 21), 51.5, -0.13).afterSunset, 1.0, 0.05, 'Londýn: hodinu po západu');
    near(RC.sunInfo(Date.UTC(2024, 5, 21, 19, 21), 51.5, -0.13).afterSunset, -1.0, 0.05, 'Londýn: hodinu před západem');
    // Praha 21. 12. 2024: západ Slunce v 15:02 UT (16:02 SEČ)
    near(RC.sunInfo(Date.UTC(2024, 11, 21, 17, 2), 50.08, 14.42).afterSunset, 2.0, 0.05, 'Praha: dvě hodiny po západu');
    ok(RC.sunInfo(Date.UTC(2024, 5, 21, 12), 80, 0).afterSunset === null, 'polární den: západ Slunce není');
    ok(RC.sunClass(10) === 0 && RC.sunClass(-3) === 1 && RC.sunClass(-9) === 2 && RC.sunClass(-15) === 3 && RC.sunClass(-30) === 4, 'třídy výšky Slunce');
    const fr = RC.dayClassFractions(0, 0);
    near(fr[0] + fr[1] + fr[2] + fr[3] + fr[4], 1, 1e-9, 'díly dne dávají dohromady 1');
    near(fr[0], 0.5, 0.01, 'rovník při rovnodennosti: půl dne světlo');
    near(RC.dayClassFractions(70, 23)[0], 1, 1e-9, 'polární den: celý den světlo');

    const b = RC.sunBatch({
        local: Float64Array.from([Date.UTC(2024, 5, 21, 22, 21), NaN]), lat: Float32Array.from([51.5, 40]), lon: Float32Array.from([-0.13, -74]),
        zone: Uint16Array.from([1, 0]), zones: ['', 'Europe/London']
    });
    near(b.after[0], 1.0, 0.05, 'sunBatch: Londýn 22:21 místního času = hodinu po západu');
    ok(b.method[0] === 1 && b.ut[0] === Date.UTC(2024, 5, 21, 21, 21), 'sunBatch: převod na UT');
    ok(b.alt[1] !== b.alt[1] && b.method[1] === 0, 'sunBatch: záznam bez času');
}

// --- 5. statistický test ------------------------------------------------------------
{
    const isWeekend = d => { const w = RC.dayToDate(d).getUTCDay(); return w === 0 || w === 6; };
    const d0 = RC.dayIndex(2000, 1, 1), d1 = RC.dayIndex(2009, 12, 31);
    const rnd = RC.mulberry32(7);
    const uniform = [], heavy = [];
    for (let d = d0; d <= d1; d++) {
        const n = 2 + Math.floor(rnd() * 4);
        for (let i = 0; i < n; i++) uniform.push(d);
        const k = isWeekend(d) ? n * 2 : n;
        for (let i = 0; i < k; i++) heavy.push(d);
    }
    const a = RC.shiftTest(uniform, isWeekend);
    ok(a.nReports === uniform.length, 'shiftTest: počet hlášení');
    near(a.ratio, 1, 0.03, 'shiftTest: rovnoměrná data mají poměr kolem 1');
    ok(a.p > 0.05 && RC.verdictOf(a) === 'none', 'shiftTest: rovnoměrná data nejsou významná (p = ' + a.p + ')');
    ok(a.nullLo < 1 && a.nullHi > 1, 'shiftTest: rozmezí náhody obsahuje 1');
    near(a.flagDayShare, 2 / 7, 0.01, 'shiftTest: podíl víkendových dnů');
    const h = RC.shiftTest(heavy, isWeekend);
    ok(h.ratio > 1.3 && h.p < 0.001 && RC.verdictOf(h) === 'more', 'shiftTest: víkendový nadbytek je významný (poměr ' + h.ratio.toFixed(3) + ')');
    const again = RC.shiftTest(heavy, isWeekend);
    ok(again.p === h.p && again.nullLo === h.nullLo, 'shiftTest: stejný výsledek při opakování');
    const inv = RC.shiftTest(heavy, d => !isWeekend(d));
    ok(inv.ratio < 1 && RC.verdictOf(inv) === 'less', 'shiftTest: opačná podmínka dává nedostatek');
    const all = RC.shiftTest(uniform, () => true);
    ok(all.ratio === 1 && all.nInformativeMonths === 0 && RC.verdictOf(all) === 'weak', 'shiftTest: podmínka platící vždy nic neříká');
    const lim = RC.shiftTest(uniform, isWeekend, { minDay: RC.dayIndex(2005, 1, 1) });
    ok(lim.nReports < a.nReports && lim.nMonths === 60, 'shiftTest: omezení období');
    // Jedna hromadná noc nesmí sama vyrobit významnost
    const burst = uniform.slice();
    for (let i = 0; i < 400; i++) burst.push(RC.dayIndex(2004, 7, 3));     // sobota
    const bres = RC.shiftTest(burst, isWeekend);
    ok(bres.p > 0.05, 'shiftTest: jedna hromadná noc významnost nevyrobí (p = ' + bres.p + ')');
}

// --- 6. starty a Starlink ------------------------------------------------------------
{
    const json = JSON.parse(readFileSync(path.join(root, 'data', 'launches.json'), 'utf8'));
    const L = RC.decodeLaunches(json);
    ok(L.n === json.s.length && L.n > 9000, 'starty: počet');
    let sorted = true; for (let i = 1; i < L.n; i++) if (L.t[i] < L.t[i - 1]) sorted = false;
    ok(sorted, 'starty: seřazeno podle času');
    ok(L.starlinkDays[0] === RC.STARLINK_FIRST_DAY, 'první start Starlinku 24. 5. 2019');
    const sputnik = Date.UTC(1957, 9, 4, 19, 28);
    let iS = -1; for (let i = 0; i < L.n; i++) if (L.t[i] === sputnik) iS = i;
    ok(iS >= 0 && L.kind[iS] === 0 && L.sites[L.site[iS]][0] === 'Baykonur', 'Sputnik 1: čas a místo startu');
    // první Starlink: Cape Canaveral, 24. 5. 2019 02:30 UT
    const t0 = Date.UTC(2019, 4, 24, 2, 30);
    const hit = RC.findLaunch(L, t0 + 10 * 60000, 28.54, -81.38);            // Orlando, 10 minut po startu
    ok(hit >= 0 && L.kind[hit] === 1 && L.vehicles[L.veh[hit]] === 'Falcon 9', 'start viditelný z Orlanda');
    ok(RC.findLaunch(L, t0 + 10 * 60000, 47.6, -122.3) === -1, 'Seattle je od Floridy příliš daleko');
    ok(RC.findLaunch(L, t0 + 5 * HOUR, 28.54, -81.38) === -1, 'pět hodin po startu už ne');
    ok(RC.findLaunch(L, NaN, 28.54, -81.38) === -1, 'bez času nelze přiřadit');
    ok(RC.daysSinceStarlink(L, RC.STARLINK_FIRST_DAY) === 0 && RC.daysSinceStarlink(L, RC.STARLINK_FIRST_DAY + 3) === 3, 'dny od startu Starlinku');
    ok(RC.daysSinceStarlink(L, RC.STARLINK_FIRST_DAY - 1) === null, 'před prvním Starlinkem');
    near(RC.haversineKm(50.08, 14.42, 48.15, 17.11), 290, 5, 'vzdálenost Praha - Bratislava');

    ok(RC.trainLike('A string of lights moving across the sky'), 'vláček: string of lights');
    ok(RC.trainLike('about 30 lights in a straight line, evenly spaced'), 'vláček: lights in a straight line');
    ok(RC.trainLike('Long line of bright lights heading north'), 'vláček: line of bright lights');
    ok(RC.trainLike('Probably Starlink'), 'vláček: starlink');
    ok(!RC.trainLike('Single bright light hovering, then shot off at incredible speed'), 'vláček: jedno světlo ne');
    ok(!RC.trainLike('Triangle with three lights'), 'vláček: trojúhelník ne');
}

console.log(passed + ' testů prošlo, ' + failed + ' selhalo');
process.exit(failed ? 1 : 0);
