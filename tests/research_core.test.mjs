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
    const nsw = g('NSW', 'SYDNEY', -33.9, 151.2), on = g('ON', 'HWY 401', 42.98, -81.25);
    ok(nsw && nsw.country === 'au' && nsw.state === 'nsw', 'posunuté sloupce: Nový Jižní Wales');
    ok(on && on.country === 'ca' && on.state === 'on', 'posunuté sloupce: Ontario');
    ok(g('NI', 'LONDONDERRY', 55, -7.31).country === 'gb' && g('NI', '', 12.1, -86.3) === null, 'NI: Severní Irsko vs. Nikaragua');
    ok(g('NSW', '', 51.5, -0.1) === null && g('ON', '', -33.9, 151.2) === null, 'kód státu mimo svou zemi se nemění');
    ok(RC.fixLongitude('ca', 49.27, 123.09) === -123.09 && RC.fixLongitude('us', 42.3, 71.1) === -71.1, 'délka bez znaménka: Vancouver, Boston');
    ok(RC.fixLongitude('us', 52.0, 175.0) === null && RC.fixLongitude('us', -27.7, 121.6) === null, 'délka: Aleuty a jižní polokoule se nemění');
    ok(RC.fixLongitude('gb', 51.5, 0.1) === null && RC.fixLongitude('ca', 49.27, -123.09) === null && RC.fixLongitude('china', 40, 116) === null, 'délka: jiné země a správné hodnoty se nemění');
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

// --- 7. obyvatelstvo a prostorové srovnání ------------------------------------------
{
    // Zkušební mřížka 10° × 10° (36 × 18 buněk), jedna země, dvě epochy
    const nx = 36, ny = 18, res = 10;
    const stored = [];                       // řádek 4 (50°-40° s. š.), sloupce 18..27 (0°-100° v. d.)
    for (let c = 18; c < 28; c++) stored.push(4 * nx + c);
    const mask = new Uint8Array(Math.ceil(nx * ny / 8));
    stored.forEach(i => { mask[i >> 3] |= 1 << (i & 7); });
    const enc = arr => Buffer.from(new Uint8Array(Uint16Array.from(arr).buffer)).toString('base64');
    const logp = v => Math.round(1000 * Math.log10(v + 1));
    const pop1 = stored.map((_, k) => (k < 2 ? 100000 : 10000));     // první dvě buňky jsou "města"
    const pop2 = pop1.map(v => v * 2);
    const json = { res, nx, ny, epochs: [1950, 2000], mask: Buffer.from(mask).toString('base64'),
        pop: [enc(pop1.map(logp)), enc(pop2.map(logp))], iso: enc(stored.map(() => 840)), isoCodes: { 840: 'us' }, countries: { us: [280000, 560000] },
        regions: { 'us:ny': { name: 'New York', pop: [1000, 3000] } },
        layers: { mountains: Buffer.from(Uint8Array.from(stored.map((_, k) => (k === 9 ? 255 : (k === 8 ? 51 : 0))))).toString('base64') } };
    const P = RC.decodePopulation(json);
    ok(P.n === 10 && P.epochs.length === 2, 'mřížka: počet buněk');
    near(P.pop[0][0], 100000, 300, 'mřížka: počet obyvatel po dekódování');
    ok(RC.cellOf(P, 45, 5) === 0 && RC.cellOf(P, 45, 95) === 9 && RC.cellOf(P, 45, -5) === -1 && RC.cellOf(P, 0, 0) === -1, 'mřížka: buňka podle souřadnic');
    ok(RC.cellOf(P, 91, 0) === -1 && RC.cellOf(P, NaN, 0) === -1, 'mřížka: neplatné souřadnice');
    const b = RC.cellBounds(P, 0);
    ok(b[0] === 40 && b[1] === 0 && b[2] === 50 && b[3] === 10, 'mřížka: hranice buňky');
    const w = RC.epochWeights(P, 1975);
    near(w[0], 0.5, 1e-9, 'váhy epoch: uprostřed'); 
    ok(RC.epochWeights(P, 1900)[0] === 1 && RC.epochWeights(P, 2020)[1] === 1, 'váhy epoch: mimo rozsah krajní epocha');
    const rw = RC.rangeWeights(P, 1950, 2000);
    near(rw[0] + rw[1], 1, 1e-9, 'váhy období dávají 1'); near(rw[0], 0.5, 1e-9, 'váhy období: symetrické období');
    near(RC.popWeighted(P, 0, w), 150000, 500, 'obyvatelé buňky v roce 1975');
    near(RC.countryPopWeighted(P, 'us', w), 420000, 1e-6, 'obyvatelé země v roce 1975');
    near(RC.regionPopWeighted(P, 'us:ny', w), 2000, 1e-9, 'obyvatelé regionu v roce 1975');
    ok(P.isoCodes[P.iso[0]] === 'us' && P.regions['us:ny'].name === 'New York', 'mřížka: kódy zemí a regiony');
    near(P.layers.mountains[9], 1, 1e-9, 'vrstva: celá buňka'); near(P.layers.mountains[8], 0.2, 1e-6, 'vrstva: pětina obyvatel buňky');
    const yh = RC.yearHistWeights(P, new Map([[1950, 1], [2000, 3]]));
    near(yh[0], 0.25, 1e-9, 'váhy podle let hlášení (Map)'); near(RC.yearHistWeights(P, { 1975: 10 })[1], 0.5, 1e-9, 'váhy podle let hlášení (objekt)');
    ok(RC.yearHistWeights(P, new Map())[1] === 1, 'váhy bez hlášení: poslední epocha');
    const pi = RC.poissonInterval(100);
    near(pi[0], 81.36, 0.1, 'Poissonův interval: dolní mez pro 100'); near(pi[1], 121.63, 0.1, 'Poissonův interval: horní mez pro 100');
    near(RC.poissonInterval(0)[1], 3.689, 1e-9, 'Poissonův interval: nula událostí');

    // Sledovaná oblast = první dvě buňky (města). Žije v nich 200 000 z 280 000 obyvatel = 71,4 %.
    const frac = new Float32Array(P.n); frac[0] = 1; frac[1] = 1;
    const rnd = RC.mulberry32(11);
    const cum = []; let acc = 0; pop1.forEach(v => { acc += v; cum.push(acc); });
    const drawCell = () => { const x = rnd() * acc; return cum.findIndex(c => x < c); };
    const cellsPop = [], cellsFlat = [], years = [];
    for (let i = 0; i < 4000; i++) { cellsPop.push(drawCell()); cellsFlat.push(Math.floor(rnd() * 10)); years.push(1950 + Math.floor(rnd() * 50)); }
    const a = RC.spatialCompare(P, frac, Int32Array.from(cellsPop), years);
    near(a.expShare, 200000 / 280000, 0.002, 'srovnání: očekávaný díl podle obyvatel');
    near(a.ratio, 1, 0.05, 'srovnání: hlášení rozložená podle obyvatel dávají poměr 1');
    const u = RC.spatialCompare(P, frac, Int32Array.from(cellsFlat), years);
    near(u.obsShare, 0.2, 0.03, 'srovnání: rovnoměrně po buňkách = pětina ve městech');
    ok(u.ratio < 0.4, 'srovnání: rovnoměrné rozložení je proti obyvatelům ve městech nedostatek');
    const all = RC.spatialCompare(P, frac, Int32Array.from(cellsPop.map(() => 0)), years);
    ok(all.ratio > 1.3 && all.nCells === 1 && RC.spatialVerdict(all) === 'weak', 'srovnání: jediná buňka nestačí na závěr');
    const out = RC.spatialCompare(P, frac, Int32Array.from([-1, -1, 0]), [1960, 1960, 1960]);
    ok(out.nOutside === 2 && out.nUsed === 1, 'srovnání: hlášení mimo mřížku se vynechají');
    // srovnání uvnitř čtverců 10°: každá buňka je vlastní oblast, takže nic nelze porovnat (poměr 1)
    const t = RC.spatialCompare(P, frac, Int32Array.from(cellsFlat), years, { tile: 10 });
    near(t.ratio, 1, 1e-9, 'srovnání po čtvercích: buňka sama se sebou dává poměr 1');
    // přesný test bodu: v "městských" buňkách leží v oblasti jen polovina hlášení
    const half = Uint8Array.from(cellsPop.map((c, j) => (c < 2 && j % 2 === 0 ? 1 : 0)));
    const h = RC.spatialCompare(P, frac, Int32Array.from(cellsPop), years, { inside: half });
    near(h.ratio, 0.5, 0.05, 'srovnání: s přesným testem bodu rozhoduje poloha hlášení');
    const again = RC.spatialCompare(P, frac, Int32Array.from(cellsPop), years);
    ok(again.lo === a.lo && again.hi === a.hi && a.lo <= a.ratio && a.ratio <= a.hi, 'srovnání: interval je opakovatelný a obsahuje odhad');

    // noční svícení: délkové kódování a třída v místě (zkušební mřížka 10°: 36 sloupců, řádky 3 až 5)
    const run = RC.rleDecode(Uint8Array.from([4, 65, 255, 69, 0, 128]), 78);
    ok(run.slice(0, 5).join('') === '00000' && run[5] === 1 && run[6] === 1 && run[7] === 3 && run[76] === 3 && run[77] === 2, 'RLE: krátké i dlouhé běhy');
    const run3 = RC.rleDecode(Uint8Array.from([(4 << 5) | 2, (1 << 5) | 31, 39, 0, 5 << 5]), 44, 3);
    ok(run3[0] === 4 && run3[2] === 4 && run3[3] === 1 && run3[42] === 1 && run3[43] === 5, 'RLE: tříbitové třídy (pásma vzdálenosti)');
    const lightCells = new Uint8Array(36 * 3); lightCells[36 + 18] = 3; lightCells[36 + 19] = 1;      // řádek 4 (50°-40° s. š.), 0°-20° v. d.
    const rleBytes = []; for (const v of lightCells) rleBytes.push(v << 6);
    const u8 = arr => Buffer.from(Uint8Array.from(arr)).toString('base64');
    const Lg = RC.decodeLight({ nx: 36, row0: 3, rows: 3, res: 10, year: 2013, breaks: [8, 30, 55], cells: 10, rle: u8(rleBytes),
        shares: [u8(stored.map((_, k) => (k === 1 ? 255 : 0))), u8(stored.map(() => 0)), u8(stored.map((_, k) => (k === 0 ? 204 : 0)))] }, P);
    ok(Lg.aligned && Lg.cls.length === 108, 'svícení: dekódování a shoda s populační mřížkou');
    ok(RC.lightClass(Lg, 45, 5) === 3 && RC.lightClass(Lg, 45, 15) === 1 && RC.lightClass(Lg, 45, 25) === 0, 'svícení: třída v místě');
    ok(RC.lightClass(Lg, 85, 5) === 0 && RC.lightClass(Lg, NaN, 5) === -1, 'svícení: mimo rastr tma, neplatné souřadnice -1');
    near(Lg.shares[3][0], 0.8, 1e-6, 'svícení: podíl obyvatel ve třídě 3'); near(Lg.shares[0][0], 0.2, 1e-6, 'svícení: zbytek připadá na tmu');
    ok(Lg.shares[0][1] === 0 && Lg.shares[0][5] === 1, 'svícení: součet podílů je 1');
    const bandLayer = RC.decodeLight({ id: 'x', bands: [25, 50, 100, 200], scope: 'us', clsBits: 3, nx: 36, row0: 3, rows: 3, res: 10, cells: 10, rle: u8([(2 << 5) | 31, 107, 0]),
        shares: [u8(stored.map(() => 51)), u8(stored.map(() => 51)), u8(stored.map(() => 51)), u8(stored.map(() => 51))], features: { type: 'points', items: [[45, 5, 'A']] } }, P);
    ok(bandLayer.shares.length === 5 && RC.lightClass(bandLayer, 45, 5) === 2 && bandLayer.scope === 'us' && bandLayer.features.items.length === 1, 'vrstva pásem: pět tříd, oblast a objekty');
    near(bandLayer.shares[0][0], 0.2, 1e-6, 'vrstva pásem: zbytek za posledním pásmem');
    ok(!RC.decodeLight({ nx: 36, row0: 3, rows: 3, res: 10, cells: 9, rle: u8(rleBytes), shares: [u8([0]), u8([0]), u8([0])] }, P).aligned, 'svícení: jiný počet buněk se pozná');

    // bod v polygonu: čtverec 0..20 × 40..50 s dírou 5..10 × 42..48
    const gj = { features: [
        { properties: { kind: 'a' }, geometry: { type: 'Polygon', coordinates: [[[0, 40], [20, 40], [20, 50], [0, 50], [0, 40]], [[5, 42], [10, 42], [10, 48], [5, 48], [5, 42]]] } },
        { properties: { kind: 'b' }, geometry: { type: 'MultiPolygon', coordinates: [[[[60, 40], [70, 40], [70, 45], [60, 45], [60, 40]]]] } },
        { properties: { kind: 'x' }, geometry: { type: 'Point', coordinates: [0, 0] } } ] };
    const idx = RC.buildPolygonIndex(gj);
    ok(idx.length === 2, 'polygony: bod se přeskočí');
    ok(RC.pointInIndex(idx, 45, 2) && !RC.pointInIndex(idx, 45, 7) && RC.pointInIndex(idx, 42, 65) && !RC.pointInIndex(idx, 47, 65) && !RC.pointInIndex(idx, 30, 2), 'polygony: uvnitř, v díře, mimo');
    ok(RC.buildPolygonIndex(gj, f => f.properties.kind === 'b').length === 1, 'polygony: výběr prvků');
    const many = RC.pointsInIndex({ index: idx, lat: Float32Array.from([45, 45, 45, NaN, 30]), lon: Float32Array.from([2, 7, 2, 0, 2]) });
    ok(many.join('') === '10100', 'polygony: dávkový test bodů');
    const fr = RC.cellFractions(P, idx, 10);
    near(fr[0], 1 - 0.3, 0.02, 'díl buňky v polygonu: čtverec s dírou'); near(fr[1], 1, 1e-9, 'díl buňky: celá uvnitř');
    near(fr[6], 0.5, 0.02, 'díl buňky: polovina'); ok(fr[3] === 0, 'díl buňky: mimo');
}

// --- zemětřesení ---
{
    const b64 = arr => Buffer.from(Uint8Array.from(arr)).toString('base64');
    const w16 = arr => b64(arr.flatMap(v => [v & 255, (v >> 8) & 255]));
    // den 0 = 1. 1. 1960; otřesy: A (10; 10) M6 den 1000, dotřes (10,2; 10,1) M5 den 1005, B (50; -120) M5 den 2000,
    // C (10; 10) M5,5 den 1100 (daleko v čase, zůstane), D (-20; 179,9) M7 den 3000
    const Q = RC.decodeQuakes({ day0: '1960-01-01', n: 5, day: w16([1000, 1005, 1100, 2000, 3000]), lat: w16([1000, 1020, 1000, 5000, -2000]),
        lon: w16([1000, 1010, 1000, -12000, 17990]), mag: b64([60, 50, 55, 50, 70]), source: 'test' });
    const d0 = RC.dayIndex(1960, 1, 1);
    ok(Q.n === 5 && Q.day[0] === d0 + 1000 && Q.lon[3] === -120 && Q.lat[4] === -20 && Math.abs(Q.mag[2] - 5.5) < 1e-6, 'zemětřesení: dekódování');
    const sel = RC.selectQuakes(Q, { minMag: 5 });
    ok(Array.from(sel).join() === '0,2,3,4', 'zemětřesení: dotřes se vynechá, vzdálený v čase zůstane');
    ok(Array.from(RC.selectQuakes(Q, { minMag: 5.8 })).join() === '0,4' && RC.selectQuakes(Q, { minMag: 5, dcKm: 0 }).length === 5, 'zemětřesení: práh magnituda a vypnuté třídění');
    ok(Array.from(RC.selectQuakes(Q, { minMag: 5, minDay: d0 + 1050, maxDay: d0 + 2500 })).join() === '2,3', 'zemětřesení: omezení období nemění výběr hlavních otřesů');
    // hlášení: u A v den otřesu 3×, den po něm 1×, 10 dní před 2×, 20 dní po 1×; jedno 300 km daleko; jedno přes datovou hranici u D
    const rLat = [10.1, 10.1, 10.1, 10.1, 10.1, 10.1, 10.1, 12.7, -20, NaN], rLon = [10, 10, 10, 10, 10, 10, 10, 10, -179.9, 0];
    const rDay = [1000, 1000, 1000, 1001, 990, 990, 1020, 1000, 3002, 1000].map(x => d0 + x);
    const B = RC.bucketPoints(rLat, rLon, rDay);
    let seen = 0; RC.forNear(B, 10, 10, 50, d0 + 1000, d0 + 1001, () => { seen++; });
    ok(seen === 4, 'okruh a rozmezí dnů: čtyři hlášení');
    const E = RC.epochCounts(Q, RC.selectQuakes(Q, { minMag: 5.8 }), B, 100, 30);
    const prof = RC.epochProfile(E);
    ok(E.n === 2 && prof[30] === 3 && prof[31] === 1 && prof[20] === 2 && prof[50] === 1 && prof[32] === 1, 'profil kolem otřesu: počty po dnech, i přes datovou hranici');
    const S = RC.epochSummary(E, 0, 0, 8, { nBoot: 200 });
    ok(S.inWin === 3 && S.inBase === 3 && S.nBaseDays === 46 && S.nActive === 1, 'souhrn okna: počty a srovnávací dny');
    near(S.ratio, 46, 1e-9, 'souhrn okna: poměr denních průměrů'); near(S.expected, 3 / 46, 1e-9, 'souhrn okna: očekávaný počet');
    ok(S.lo <= S.hi && S.hi >= 46 - 1e-9, 'souhrn okna: interval z náhodných výběrů otřesů');
    ok(isNaN(RC.epochSummary(RC.epochCounts(Q, Int32Array.from([3]), B, 100, 30), 0, 3, 8).ratio), 'souhrn okna: bez hlášení není poměr');
    const QB = RC.bucketPoints(Array.from(sel, i => Q.lat[i]), Array.from(sel, i => Q.lon[i]), Array.from(sel, i => Q.day[i]));
    const hit = RC.quakeNear(QB, d0 + 1002, 10.1, 10, 100, 3, 0);
    ok(hit && hit.index === 0 && hit.lag === 2 && hit.km > 10 && hit.km < 12, 'nejbližší otřes: dva dny po otřesu');
    ok(RC.quakeNear(QB, d0 + 998, 10.1, 10, 100, 3, 0) === null && RC.quakeNear(QB, d0 + 998, 10.1, 10, 100, 0, 3).lag === -2, 'nejbližší otřes: před otřesem jen s oknem dopředu');
    ok(RC.quakeNear(QB, d0 + 1002, 12.7, 10, 100, 3, 3) === null, 'nejbližší otřes: mimo okruh');
}

// --- hodnocení záznamů ---
{
    const bit = id => 1 << RC.FEATURE_IDS.indexOf(id);
    const has = (text, id) => (RC.featureMask(text) & bit(id)) !== 0;
    ok(RC.FEATURE_IDS.length === 11 && RC.featureMask('') === 0 && RC.featureMask('Bright light moving slowly east.') === 0, 'znaky: prázdný a běžný popis');
    ok(has('Object landed in a field 50 ft away', 'close') && has('Disc hovered over the road', 'close') && !has('A plane was flying at high altitude', 'close'), 'znaky: blízké setkání');
    ok(has('Two small humanoids near the craft', 'beings') && has('Saw a tall being', 'beings') && !has('It was being chased by jets', 'beings'), 'znaky: bytosti');
    ok(has('Car engine stopped and radio interference', 'effects') && has('Burned grass found next day', 'effects') && !has('It vanished without a trace, burning like a meteor', 'effects'), 'znaky: fyzické účinky');
    ok(has('Tracked on radar by tower', 'record') && has('I took several pictures', 'record') && !has('It looked like a picture of calm', 'record'), 'znaky: záznam přístrojem');
    ok(has('Airline pilot and crew', 'witness') && has('3 witnesses', 'witness') && !has('I was alone', 'witness'), 'znaky: svědci');
    ok(has('Made a right-angle turn and shot off', 'motion') && !has('Moved slowly north', 'motion'), 'znaky: pohyb');
    ok(has('Metallic disc with a dome and windows', 'structure') && !has('Ball of light', 'structure'), 'znaky: stavba objektu');
    ok(RC.infoScore({}) === 0 && RC.infoScore({ hasTime: true, shape: 'disk', hasDuration: true, text: 'x'.repeat(60), color: 'Red' }) === 5, 'úplnost: krajní hodnoty');
    ok(RC.infoScore({ shape: 'Unknown', text: 'A silent orange ball' }) === 1 && RC.infoScore({ shape: 'other', sound: 'NoSound' }) === 1, 'úplnost: neznámý tvar se nepočítá, barva v textu ano');
    ok(RC.categoryOf(5, 'Meteor') === 'A' && RC.categoryOf(1, null) === 'B' && RC.categoryOf(0, '') === 'B' && RC.categoryOf(2, null) === 'C', 'kategorie A, B, C');
    ok(RC.textKey('short') === 0 && RC.textKey('Bright orange and white fireballs over town') === RC.textKey('bright ORANGE and white fireballs, over town') && RC.textKey('Bright orange and white fireballs over town') !== RC.textKey('Bright green and white fireballs over town'), 'otisk textu');
}

// --- duplicity ---
{
    // den 100: N (plný text, 21:00) + katalog téhož archivu (21:00, 3 km) + jiný archiv (21:30, 5 km) + jiný archiv ve 2:00
    // den 101: dva plné záznamy se stejným textem; den 102: dva záznamy jiného archivu než jeden plný; daleko: nic
    const inp = {
        day: Int32Array.from([100, 100, 100, 100, 101, 101, 102, 102, 102, 100, 100]),
        lat: Float32Array.from([50, 50.02, 50.04, 50, 40, 40, 30, 30.01, 30.02, 10, NaN]),
        lon: Float32Array.from([14, 14.02, 14, 14, -100, -100, 20, 20, 20, 10, 0]),
        minute: Int16Array.from([1260, 1260, 1290, 120, 600, 600, -1, 700, 720, 1260, 1260]),
        arch: Int32Array.from([0, 0, 1, 2, 0, 0, 0, 3, 3, 1, 0]),
        full: Uint8Array.from([1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1]),
        key: Int32Array.from([5, 0, 0, 0, 77, 77, 9, 0, 0, 0, 5]),
        head: Int32Array.from([3, 3, 0, 0, 8, 8, 4, 0, 0, 0, 3])
    };
    const D = RC.findDuplicates(inp);
    ok(Array.from(D.hidden).join('') === '01100110000', 'duplicity: co se skryje při počítání jednou');
    ok(D.kind[1] === 1 && D.kind[2] === 2 && D.kind[5] === 1 && D.kind[6] === 2 && D.kind[3] === 0, 'duplicity: druh (týž archiv, jiný archiv)');
    ok(D.nArch[0] === 2 && D.nArch[1] === 2 && D.nArch[2] === 2 && D.nArch[3] === 1 && D.nArch[7] === 2 && D.nArch[9] === 1 && D.nArch[10] === 0, 'duplicity: počet archivů u případu');
    ok(D.group[0] === D.group[2] && D.group[1] === D.group[0] && D.group[3] === -1 && D.group[6] === D.group[8] && D.group[6] !== D.group[0], 'duplicity: skupiny');
    ok(D.stats.same === 1 && D.stats.exact === 1 && D.stats.groups === 2 && D.stats.cross === 2 && D.stats.byArch[0] === 2, 'duplicity: souhrn');
    ok(RC.findDuplicates(inp, { minutes: 20 }).hidden[2] === 0, 'duplicity: přísnější shoda času');
    const other = Object.assign({}, inp, { head: Int32Array.from([3, 6, 0, 0, 8, 8, 4, 0, 0, 0, 3]) });
    ok(RC.findDuplicates(other).kind[1] !== 1, 'duplicity: stejná minuta, ale jiný text se za dvojí záznam nepočítá');
    ok(RC.findDuplicates(Object.assign({}, inp, { head: Int32Array.from([3, 0, 0, 0, 8, 8, 4, 0, 0, 0, 3]) })).kind[1] === 1, 'duplicity: katalogový záznam bez textu se spáruje');
    ok(RC.textKey('Bright orange light', 12, 6) === RC.textKey('bright orange lights over town', 12, 6) && RC.textKey('abc', 12, 6) === 0, 'otisk začátku textu');
}

// --- vlny hlášení ---
{
    const lat = [], lon = [], day = [];
    for (let k = 0; k < 6; k++) { lat.push(50 + k * 0.05); lon.push(14); day.push(1000 + (k % 3)); }      // vlna A: 6 hlášení, 3 dny
    for (let k = 0; k < 5; k++) { lat.push(50); lon.push(14); day.push(1200 + k * 40); }                    // totéž místo, řídce v čase
    for (let k = 0; k < 5; k++) { lat.push(-30 + k * 0.1); lon.push(150); day.push(1001); }                 // vlna B: 5 hlášení, 1 den
    for (let k = 0; k < 4; k++) { lat.push(10); lon.push(10 + k * 0.01); day.push(1001); }                  // jen 4: není vlna
    lat.push(NaN); lon.push(0); day.push(1000);
    const W = RC.stDbscan(lat, lon, day, { km: 50, days: 2, minPts: 5 });
    ok(W.n === 2 && W.labels[0] === W.labels[5] && W.labels[6] === -1 && W.labels[11] === W.labels[15] && W.labels[11] !== W.labels[0] && W.labels[16] === -1 && W.labels[20] === -1, 'vlny: dvě vlny, řídká a malá skupina ne');
    ok(RC.stDbscan(lat, lon, day, { km: 50, days: 2, minPts: 4 }).n === 3 && RC.stDbscan(lat, lon, day, { km: 1, days: 2, minPts: 5 }).n === 0, 'vlny: jiný práh a jiný okruh');
    const S = RC.waveSummaries(W, lat, lon, day, { km: 50 });
    ok(S.length === 2 && S[0].n === 6 && S[0].dayMin === 1000 && S[0].dayMax === 1002 && S[1].n === 5 && S[1].dayMin === 1001, 'popis vln: pořadí, počty a dny');
    near(S[0].lat, 50.125, 1e-6, 'popis vln: střed'); near(S[0].radiusKm, 13.9, 0.2, 'popis vln: poloměr');
    near(S[0].expected, 5 * 3 / 730, 1e-9, 'popis vln: obvyklý počet z roku před a po'); ok(S[0].inArea === 6 && S[1].ratio === Infinity, 'popis vln: počet v okruhu a vlna bez srovnání');
}

// --- polární záře ---
{
    const K = RC.decodeKp({ start: '2000-01-01', alphabet: '0123456789ABCDEFGHIJKLMNOPQR', kp: '0369CFIR' + '-0000000' });
    const t0 = Date.UTC(2000, 0, 1);
    ok(K.n === 16 && RC.kpAt(K, t0) === 0 && RC.kpAt(K, t0 + 3 * 3600000) === 1 && RC.kpAt(K, t0 + 21 * 3600000 + 5) === 9, 'Kp: dekódování a hodnota v čase');
    ok(isNaN(RC.kpAt(K, t0 - 1)) && isNaN(RC.kpAt(K, t0 + 24 * 3600000)) && isNaN(RC.kpAt(K, t0 + 48 * 3600000)) && RC.kpAt(K, t0 + 27 * 3600000) === 0, 'Kp: mimo data a chybějící údaj');
    near(RC.geomagLat(80.65, -72.68, 2020), 90, 0.01, 'geomagnetická šířka: pól'); near(RC.geomagLat(40.7, -74, 2020), 50.05, 0.1, 'geomagnetická šířka: New York');
    near(RC.geomagLat(50.08, 14.42, 2020), 49.6, 0.2, 'geomagnetická šířka: Praha'); near(RC.geomagLat(-33.9, 151.2, 2020), -40.4, 0.2, 'geomagnetická šířka: Sydney');
    near(RC.dipolePole(1925)[0], 78.575, 1e-6, 'geomagnetický pól: mezi roky'); ok(RC.dipolePole(1850)[0] === 78.68 && RC.dipolePole(2030)[1] === -72.68, 'geomagnetický pól: mimo tabulku');
    near(RC.auroraLimit(0), 66.5, 1e-9, 'záře: hranice při Kp 0'); near(RC.auroraLimit(9), 48.1, 0.01, 'záře: hranice při Kp 9');
    ok(RC.auroraPossible(50, 9) && !RC.auroraPossible(50, 5) && RC.auroraPossible(-53, 5) && !RC.auroraPossible(53, 5, 0) && RC.auroraPossible(65, 0), 'záře: kde může být vidět');
}

// --- sluneční erupce a další znaky v popisu ---
{
    const bit = id => 1 << RC.FEATURE_IDS.indexOf(id), has = (text, id) => (RC.featureMask(text) & bit(id)) !== 0;
    ok(has('The object made no sound at all', 'silent') && has('It was completely silent', 'silent') && !has('a loud humming sound', 'silent'), 'znaky: ticho');
    ok(has('It had no wings and no visible means of propulsion', 'nowings') && !has('the wings were swept back', 'nowings'), 'znaky: bez křídel a pohonu');
    ok(has('The disc rose out of the lake', 'transmedium') && has('it went into the ocean', 'transmedium') && !has('it came in from the ocean side', 'transmedium'), 'znaky: voda');
    ok(has('Then it just vanished', 'vanish') && has('the light suddenly disappeared', 'vanish') && !has('it disappeared behind the trees', 'vanish'), 'znaky: zmizení');
    ok(RC.OBSERVABLE_IDS.length === 5 && RC.OBSERVABLE_MASK === (bit('motion') | bit('silent') | bit('nowings') | bit('transmedium') | bit('vanish')), 'znaky: maska pěti znaků');

    const F = RC.decodeFlares({ n: 6, last_day: '1900-12-31', generated: '2026-01-01', first_day: '1900-04-11',
        day: [100, 103, 104, 150, 151, 300], minute: [10, 20, 30, 40, 50, 60], mag: [60, 250, 120, 100, 100, 55] });
    ok(F.n === 6 && F.minDay === 100 && F.maxDay === 364 && F.mag[1] === 250, 'erupce: dekódování');
    ok(RC.flareClass(50) === 'M5.0' && RC.flareClass(280) === 'X2.8' && RC.flareClass(1000) === 'X10.0', 'erupce: zápis třídy');
    ok(Array.from(RC.selectFlares(F, { minMag: 50 })).join() === '1,3,5', 'erupce: výběr hlavních (silnější vyhrává, při shodě dřívější)');
    ok(Array.from(RC.selectFlares(F, { minMag: 100 })).join() === '1,3' && Array.from(RC.selectFlares(F, { minMag: 50, gapDays: 0 })).length === 6, 'erupce: práh a vypnuté slučování');
    ok(Array.from(RC.selectFlares(F, { minMag: 50, minDay: 120, maxDay: 200 })).join() === '3', 'erupce: omezení na období');
    const hist = new Int32Array(20); hist[5] = 3; hist[6] = 1; hist[9] = 7;
    const E = RC.dayEpochCounts(hist, 1000, [1005, 1009, 1019], 2);
    ok(E.n === 3 && E.width === 5 && Array.from(E.counts).join() === '0,0,3,1,0,0,0,7,0,0,0,0,0,0,0', 'erupce: počty po dnech kolem události');
    ok(Array.from(RC.epochProfile(E)).join() === '0,0,10,1,0', 'erupce: součet přes události');
}

console.log(passed + ' testů prošlo, ' + failed + ' selhalo');
process.exit(failed ? 1 : 0);
