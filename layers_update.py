#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
UAP mapa - prostorové vrstvy pro vzdálenostní profily (layers_update.py)
------------------------------------------------------------------------
Pro každou vrstvu (letiště, jaderná zařízení, vojenské prostory USA, aktivní
zlomy, mořské pobřeží, velké elektrárny) připraví soubor data/layers/<vrstva>.json:

  - pásma vzdálenosti od nejbližšího objektu v mřížce 5' (do 25, 50, 100 a
    200 km), délkově kódovaná,
  - podíl obyvatel každé buňky populační mřížky 0,5°, kteří v pásmu žijí,
  - zjednodušený seznam objektů pro zobrazení na mapě.

Hlášení i obyvatelé se do pásem řadí stejně (podle středu buňky 5'), takže
srovnání "pozorováno / očekáváno" není zkreslené zaokrouhlením.

Skript se spouští ručně po population_update.py a používá jeho stažené soubory:

    pip install numpy inflate64 pillow
    python population_update.py složka
    python layers_update.py složka [vrstva ...]

Zdroje:
  - letiště: OurAirports (volné dílo), velká letiště,
  - jaderné elektrárny: WRI Global Power Plant Database (CC BY 4.0),
    zbraňová a zkušební zařízení: vlastní seznam, souřadnice z Wikipedie,
  - vojenské prostory USA: US Census Bureau TIGER/Line 2024 (volné dílo),
  - aktivní zlomy: GEM Global Active Faults (Styron a Pagani 2020), CC BY-SA 4.0.
    Soubor data/layers/faults.json je odvozená databáze pod stejnou licencí,
  - mořské pobřeží: Natural Earth 1:50m (volné dílo), bez jezer,
  - velké elektrárny: WRI Global Power Plant Database (CC BY 4.0), výkon od 1000 MW.

Formát výstupu čte funkce decodeLight v research_core.js.
"""
import base64
import csv
import datetime
import io
import json
import math
import os
import struct
import sys
import urllib.parse
import urllib.request
import zipfile
import zlib

import numpy as np

from population_update import (CELL5, NX5, NY5, REF_EPOCH, UA, b64, block_sum, fetch_file, polygons_of,
                               rasterize, read_asc, rle_encode)

OUT_DIR = os.path.join('data', 'layers')
POPULATION = os.path.join('data', 'population.json')
BANDS = [25, 50, 100, 200]            # km; třída 1 = do 25 km … třída 4 = 100 až 200 km, třída 0 = dál
MAX_KM = float(BANDS[-1])
R_EARTH = 6371.0

AIRPORTS_URL = 'https://davidmegginson.github.io/ourairports-data/airports.csv'
POWER_URL = 'https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv'
MILITARY_URL = 'https://www2.census.gov/geo/tiger/TIGER2024/MIL/tl_2024_us_mil.zip'
FAULTS_URL = 'https://raw.githubusercontent.com/GEMScienceTools/gem-global-active-faults/master/geojson/gem_active_faults_harmonized.geojson'
WIKI_API = 'https://en.wikipedia.org/w/api.php'
COAST_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_coastline.geojson'
POWER_MIN_MW = 1000.0                 # velké elektrárny všech druhů
MILITARY_MIN_KM2 = 1.0                # menší areály (úřady, nemocnice) se vynechají

# Zbraňová, zkušební a raketová zařízení (názvy článků anglické Wikipedie, odkud se berou souřadnice)
NUCLEAR_SITES = [
    'Nevada Test Site', 'Trinity (nuclear test)', 'Los Alamos National Laboratory', 'Hanford Site',
    'Oak Ridge National Laboratory', 'Savannah River Site', 'Pantex', 'Rocky Flats Plant',
    'Sandia National Laboratories', 'Lawrence Livermore National Laboratory', 'Idaho National Laboratory',
    'Malmstrom Air Force Base', 'Minot Air Force Base', 'Francis E. Warren Air Force Base',
    'Whiteman Air Force Base', 'Ellsworth Air Force Base', 'Grand Forks Air Force Base',
    'Loring Air Force Base', 'Wurtsmith Air Force Base', 'Kirtland Air Force Base', 'Barksdale Air Force Base',
    'Naval Submarine Base Kings Bay', 'Naval Base Kitsap', 'Vandenberg Space Force Base', 'Amchitka',
    'Semipalatinsk Test Site', 'Lop Nur', 'Maralinga', 'Emu Field', 'Montebello Islands', 'Moruroa',
    'Reggane', 'Pokhran', 'Punggye-ri Nuclear Test Site', 'Bikini Atoll', 'Enewetak Atoll',
    'RAF Bentwaters', 'RAF Lakenheath', 'Sellafield', 'Atomic Weapons Establishment', 'Mayak',
    'Shimon Peres Negev Nuclear Research Center',
]


# --- vzdálenosti -------------------------------------------------------------
ROW_LAT = np.radians(90 - (np.arange(NY5) + 0.5) * CELL5)
COL_LON = np.radians(-180 + (np.arange(NX5) + 0.5) * CELL5)


def burn_points(lat, lon, dist):
    """Do mřížky dist (km) zapíše vzdálenost k nejbližšímu z bodů, pokud je do MAX_KM."""
    lat = np.asarray(lat, dtype=np.float64)
    lon = np.asarray(lon, dtype=np.float64)
    key = np.round(lat / 0.02).astype(np.int64) * 100000 + np.round(lon / 0.02).astype(np.int64)
    _, first = np.unique(key, return_index=True)
    dlat = MAX_KM / 111.19
    for la, lo in zip(lat[first], lon[first]):
        if not (-86 < la < 86 and -180 <= lo <= 180):
            continue
        r0 = max(0, int((90 - (la + dlat)) / CELL5))
        r1 = min(NY5, int((90 - (la - dlat)) / CELL5) + 1)
        half = int(dlat / max(0.05, math.cos(math.radians(min(89.0, abs(la) + dlat)))) / CELL5) + 1
        c = int((lo + 180) / CELL5)
        cols = np.arange(NX5) if 2 * half + 1 >= NX5 else np.arange(c - half, c + half + 1) % NX5
        la_r, lo_r = math.radians(la), math.radians(lo)
        rows = ROW_LAT[r0:r1][:, None]
        a = np.sin((rows - la_r) / 2) ** 2 + np.cos(rows) * math.cos(la_r) * np.sin((COL_LON[cols][None, :] - lo_r) / 2) ** 2
        d = 2 * R_EARTH * np.arcsin(np.sqrt(a))
        dist[r0:r1, cols] = np.minimum(dist[r0:r1, cols], d)


def densify(points, step_deg=0.03):
    """Doplní body na lomené čáře tak, aby mezi sousedy nebylo víc než step_deg."""
    pts = np.asarray(points, dtype=np.float64)[:, :2]
    out = [pts[:1]]
    for a, b in zip(pts[:-1], pts[1:]):
        n = max(1, int(np.ceil(np.abs(b - a).max() / step_deg)))
        out.append(a + (b - a) * (np.arange(1, n + 1) / n)[:, None])
    return np.vstack(out)


def simplify(points, tol):
    """Douglasovo-Peuckerovo zjednodušení lomené čáry (tolerance ve stupních)."""
    pts = np.asarray(points, dtype=np.float64)[:, :2]
    keep = np.zeros(len(pts), dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        a, b = pts[i], pts[j]
        seg = b - a
        length = math.hypot(seg[0], seg[1])
        mid = pts[i + 1:j]
        d = np.hypot(mid[:, 0] - a[0], mid[:, 1] - a[1]) if length == 0 else np.abs(seg[0] * (mid[:, 1] - a[1]) - seg[1] * (mid[:, 0] - a[0])) / length
        k = int(np.argmax(d))
        if d[k] > tol:
            keep[i + 1 + k] = True
            stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return pts[keep]


# --- zdroje ------------------------------------------------------------------
def load_airports(cache):
    path = os.path.join(cache, 'airports.csv')
    fetch_file(AIRPORTS_URL, path)
    items = []
    with open(path, encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            # Jen velká letiště: se středními by v USA žilo 72 % lidí do 25 km a pásma by nic nerozlišila.
            if row['type'] == 'large_airport':
                try:
                    items.append([round(float(row['latitude_deg']), 3), round(float(row['longitude_deg']), 3), row['name'][:60], row['iata_code'] or row['ident']])
                except ValueError:
                    pass
    if len(items) < 300:
        raise SystemExit('CHYBA: podezřele málo letišť (%d).' % len(items))
    return items


def wiki_coordinates(titles):
    out = {}
    for i in range(0, len(titles), 20):
        query = urllib.parse.urlencode({'action': 'query', 'prop': 'coordinates', 'redirects': 1, 'format': 'json', 'colimit': 'max', 'titles': '|'.join(titles[i:i + 20])})
        with urllib.request.urlopen(urllib.request.Request(WIKI_API + '?' + query, headers=UA), timeout=60) as r:
            data = json.load(r)['query']
        back = {}
        for step in ('normalized', 'redirects'):
            for m in data.get(step, []):
                back[m['to']] = back.get(m['from'], m['from'])
        for page in data['pages'].values():
            if page.get('coordinates'):
                out[back.get(page['title'], page['title'])] = (page['coordinates'][0]['lat'], page['coordinates'][0]['lon'], page['title'])
    return out


def load_nuclear(cache):
    path = os.path.join(cache, 'power_plants.csv')
    fetch_file(POWER_URL, path)
    items = []
    with open(path, encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            if row['primary_fuel'] == 'Nuclear':
                items.append([round(float(row['latitude']), 3), round(float(row['longitude']), 3), row['name'][:60], 'P'])
    if len(items) < 150:
        raise SystemExit('CHYBA: podezřele málo jaderných elektráren (%d).' % len(items))
    wpath = os.path.join(cache, 'nuclear_sites.json')
    if not os.path.exists(wpath):
        with open(wpath, 'w', encoding='utf-8') as f:
            json.dump(wiki_coordinates(NUCLEAR_SITES), f)
    with open(wpath, encoding='utf-8') as f:
        coords = json.load(f)
    missing = [t for t in NUCLEAR_SITES if t not in coords]
    if missing:
        print('  bez souřadnic na Wikipedii (vynecháno):', ', '.join(missing))
    for title in NUCLEAR_SITES:
        if title in coords:
            items.append([round(coords[title][0], 3), round(coords[title][1], 3), coords[title][2][:60], 'W'])
    return items


def load_military(cache):
    """Vrací (objekty pro mapu, seznam polygonů). Polygon = seznam prstenců [[lon, lat], ...]."""
    path = os.path.join(cache, 'tl_us_mil.zip')
    fetch_file(MILITARY_URL, path)
    z = zipfile.ZipFile(path)
    dbf = z.read([n for n in z.namelist() if n.endswith('.dbf')][0])
    shp = z.read([n for n in z.namelist() if n.endswith('.shp')][0])
    nrec, hlen, rlen = struct.unpack('<IHH', dbf[4:12])
    fields, pos = [], 32
    while dbf[pos] != 0x0D:
        fields.append((dbf[pos:pos + 11].split(b'\0')[0].decode(), dbf[pos + 16]))
        pos += 32
    records = []
    for r in range(nrec):
        rec, o, row = dbf[hlen + r * rlen:hlen + (r + 1) * rlen], 1, {}
        for name, length in fields:
            row[name] = rec[o:o + length].decode('latin-1').strip()
            o += length
        records.append(row)
    shapes, pos = [], 100
    while pos < len(shp):
        clen = struct.unpack('>i', shp[pos + 4:pos + 8])[0]
        rec = shp[pos + 8:pos + 8 + clen * 2]
        pos += 8 + clen * 2
        if struct.unpack('<i', rec[:4])[0] != 5:
            shapes.append([])
            continue
        nparts, npts = struct.unpack('<ii', rec[36:44])
        parts = list(struct.unpack('<%di' % nparts, rec[44:44 + 4 * nparts])) + [npts]
        pts = np.frombuffer(rec, dtype='<f8', count=npts * 2, offset=44 + 4 * nparts).reshape(npts, 2)
        shapes.append([pts[parts[i]:parts[i + 1]] for i in range(nparts)])
    if len(shapes) != len(records) or len(records) < 500:
        raise SystemExit('CHYBA: soubor vojenských prostorů má nečekaný obsah.')
    items, polygons = [], []
    for row, rings in zip(records, shapes):
        km2 = (float(row['ALAND'] or 0) + float(row['AWATER'] or 0)) / 1e6
        if km2 < MILITARY_MIN_KM2 or not rings:
            continue
        items.append([round(float(row['INTPTLAT']), 3), round(float(row['INTPTLON']), 3), row['FULLNAME'][:60], int(round(km2))])
        polygons.append(rings)
    return items, polygons


def load_faults(cache):
    """Vrací (zjednodušené čáry pro mapu, body pro výpočet vzdálenosti)."""
    path = os.path.join(cache, 'gem_active_faults.geojson')
    fetch_file(FAULTS_URL, path)
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    lines, dense = [], []
    for feat in data['features']:
        g = feat.get('geometry') or {}
        parts = [g['coordinates']] if g.get('type') == 'LineString' else (g.get('coordinates') if g.get('type') == 'MultiLineString' else [])
        for part in parts:
            if len(part) < 2:
                continue
            pts = np.asarray(part, dtype=np.float64)[:, :2]
            dense.append(densify(pts))
            if np.abs(pts.max(axis=0) - pts.min(axis=0)).max() >= 0.15:      # na mapu jen zlomy delší než asi 15 km
                s = simplify(pts, 0.03)
                lines.append([[round(float(y), 2), round(float(x), 2)] for x, y in s])
    if len(dense) < 5000:
        raise SystemExit('CHYBA: podezřele málo zlomů (%d).' % len(dense))
    return lines, np.vstack(dense)


def load_coast(cache):
    """Vrací body mořského pobřeží pro výpočet vzdálenosti."""
    path = os.path.join(cache, 'ne_50m_coastline.geojson')
    fetch_file(COAST_URL, path)
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    dense = []
    for feat in data['features']:
        g = feat.get('geometry') or {}
        parts = [g['coordinates']] if g.get('type') == 'LineString' else (g.get('coordinates') if g.get('type') == 'MultiLineString' else [])
        for part in parts:
            if len(part) >= 2:
                dense.append(densify(part, 0.04))
    if len(dense) < 1000:
        raise SystemExit('CHYBA: podezřele málo úseků pobřeží (%d).' % len(dense))
    return np.vstack(dense)


def load_power(cache):
    path = os.path.join(cache, 'power_plants.csv')
    fetch_file(POWER_URL, path)
    items = []
    with open(path, encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            try:
                mw = float(row['capacity_mw'])
            except ValueError:
                continue
            if mw >= POWER_MIN_MW:
                items.append([round(float(row['latitude']), 3), round(float(row['longitude']), 3), row['name'][:60], '%s, %d MW' % (row['primary_fuel'], round(mw))])
    if len(items) < 1000:
        raise SystemExit('CHYBA: podezřele málo velkých elektráren (%d).' % len(items))
    return items


# --- sestavení vrstvy ---------------------------------------------------------
def build(layer_id, dist, features, meta, pop, flat, iso):
    cls = np.zeros((NY5, NX5), dtype=np.uint8)
    lo = 0.0
    for k, hi in enumerate(BANDS, start=1):
        cls[(dist > lo) & (dist <= hi)] = k
        lo = hi
    cls[dist <= 0] = 1
    used = np.flatnonzero(cls.any(axis=1))
    row0, rows = int(used[0]), int(used[-1] - used[0] + 1)
    pop_b = block_sum(pop)
    shares = []
    for k in range(1, len(BANDS) + 1):
        sh = np.where(pop_b > 0, block_sum(pop * (cls == k)) / np.maximum(pop_b, 1e-12), 0)
        shares.append(b64(np.round(255 * np.clip(sh.ravel()[flat], 0, 1)).astype(np.uint8)))
    for name, sel in (('svět', iso > 0), ('USA', iso == 840)):
        tot = pop[sel].sum()
        print('  %s, podíl obyvatel v pásmech:' % name, ', '.join('%s: %.1f %%' % (('do %d km' % BANDS[k - 1]) if k else 'dál', 100 * pop[sel & (cls == k)].sum() / tot) for k in (1, 2, 3, 4, 0)))
    out = dict(meta, id=layer_id, generated=datetime.date.today().isoformat(), bands=BANDS, clsBits=3,
               nx=NX5, row0=row0, rows=rows, res=CELL5, cells=int(flat.sum()),
               rle=base64.b64encode(rle_encode(cls[row0:row0 + rows], bits=3)).decode('ascii'), shares=shares, features=features)
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, layer_id + '.json')
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('hotovo: %s, %d objektů, %.0f kB (gzip %.0f kB)' % (path, len(features['items']), len(text) / 1e3, len(zlib.compress(text.encode('utf-8'), 9)) / 1e3))


def new_dist():
    return np.full((NY5, NX5), np.inf, dtype=np.float32)


def main():
    cache = sys.argv[1] if len(sys.argv) > 1 else 'population_cache'
    wanted = sys.argv[2:] or ['airports', 'nuclear', 'military', 'faults', 'coast', 'power']
    with open(POPULATION, encoding='utf-8') as f:
        popjson = json.load(f)
    flat = np.unpackbits(np.frombuffer(base64.b64decode(popjson['mask']), dtype=np.uint8), bitorder='little')[:popjson['nx'] * popjson['ny']].astype(bool)
    if int(flat.sum()) != len(base64.b64decode(popjson['iso'])) // 2:
        raise SystemExit('CHYBA: data/population.json má nečekaný obsah.')
    pop = read_asc(os.path.join(cache, 'popc_%dAD.asc' % REF_EPOCH), np.float64)
    iso = read_asc(os.path.join(cache, 'iso_cr.asc'), np.int32)

    if 'airports' in wanted:
        print('letiště…', flush=True)
        items = load_airports(cache)
        dist = new_dist()
        burn_points([i[0] for i in items], [i[1] for i in items], dist)
        build('airports', dist, {'type': 'points', 'items': items},
              {'source': 'OurAirports (ourairports.com), velká letiště', 'licence': 'public domain'}, pop, flat, iso)
    if 'nuclear' in wanted:
        print('jaderná zařízení…', flush=True)
        items = load_nuclear(cache)
        dist = new_dist()
        burn_points([i[0] for i in items], [i[1] for i in items], dist)
        build('nuclear', dist, {'type': 'points', 'items': items},
              {'source': 'WRI Global Power Plant Database 1.3 (jaderné elektrárny); zbraňová a zkušební zařízení: vlastní seznam, souřadnice z Wikipedie', 'licence': 'CC BY 4.0 (WRI)'}, pop, flat, iso)
    if 'military' in wanted:
        print('vojenské prostory USA…', flush=True)
        items, polygons = load_military(cache)
        dist = new_dist()
        for rings in polygons:
            rasterize([[r.tolist() for r in rings]], 0.0, dist)
            edge = np.vstack([densify(r) for r in rings])
            burn_points(edge[:, 1], edge[:, 0], dist)
        burn_points([i[0] for i in items], [i[1] for i in items], dist)
        build('military', dist, {'type': 'points', 'items': items},
              {'source': 'US Census Bureau, TIGER/Line 2024, Military Installations (areály od %g km²)' % MILITARY_MIN_KM2, 'licence': 'public domain', 'scope': 'us'}, pop, flat, iso)
    if 'faults' in wanted:
        print('aktivní zlomy…', flush=True)
        lines, dense = load_faults(cache)
        dist = new_dist()
        burn_points(dense[:, 1], dense[:, 0], dist)
        build('faults', dist, {'type': 'lines', 'items': lines},
              {'source': 'GEM Global Active Faults Database (Styron a Pagani 2020, doi:10.1177/8755293020944182)', 'licence': 'CC BY-SA 4.0'}, pop, flat, iso)
    if 'coast' in wanted:
        print('mořské pobřeží…', flush=True)
        dense = load_coast(cache)
        dist = new_dist()
        burn_points(dense[:, 1], dense[:, 0], dist)
        build('coast', dist, {'type': 'none', 'items': []},
              {'source': 'Natural Earth 1:50m, coastline (naturalearthdata.com)', 'licence': 'public domain'}, pop, flat, iso)
    if 'power' in wanted:
        print('velké elektrárny…', flush=True)
        items = load_power(cache)
        dist = new_dist()
        burn_points([i[0] for i in items], [i[1] for i in items], dist)
        build('power', dist, {'type': 'points', 'items': items},
              {'source': 'WRI Global Power Plant Database 1.3, elektrárny od %d MW' % POWER_MIN_MW, 'licence': 'CC BY 4.0'}, pop, flat, iso)


if __name__ == '__main__':
    main()
