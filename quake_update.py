#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
quake_update.py - stáhne seznam zemětřesení z katalogu USGS a uloží ho do
kompaktního souboru data/quakes.json, který čte modul badatelských nástrojů
mapy (research_tools.js).

ZDROJ DAT A LICENCE
  U.S. Geological Survey, ANSS Comprehensive Earthquake Catalog (ComCat),
  https://earthquake.usgs.gov/fdsnws/event/1/  (volné dílo, public domain)

CO SE PŘEBÍRÁ (od 1. 1. 1960)
  - Severní Amerika (17 až 72° s. š., 170 až 52° z. d.): magnitudo od 4,5,
  - zbytek světa: magnitudo od 6,0.
  Nižší práh v Severní Americe odpovídá tomu, že odtud pochází přes 90 %
  hlášení. Katalog je před rokem 1973 u slabších otřesů neúplný.

FORMÁT VÝSTUPU (data/quakes.json)
  "day0":  první den (ISO datum); "n": počet otřesů, seřazeno podle času
  "day":   base64, u16 (nižší bajt první): počet dnů od day0 (datum v UT)
  "lat", "lon": base64, i16: stupně × 100
  "mag":   base64, u8: magnitudo × 10

Skript používá jen standardní knihovnu Pythonu (nic se neinstaluje).
Použití:   python quake_update.py
"""

import base64
import csv
import datetime
import io
import json
import os
import struct
import sys
import time
import urllib.parse
import urllib.request

API = 'https://earthquake.usgs.gov/fdsnws/event/1/query'
OUT = os.path.join('data', 'quakes.json')
DAY0 = datetime.date(1960, 1, 1)
NA_BOX = {'minlatitude': 17, 'maxlatitude': 72, 'minlongitude': -170, 'maxlongitude': -52}
NA_MIN_MAG = 4.5
WORLD_MIN_MAG = 6.0
UA = {'User-Agent': 'quake-update-script (static research map)'}


def fetch(params):
    """Vrátí řádky jednoho dotazu (USGS vrací nejvýše 20 000 událostí)."""
    query = dict(params, format='csv', eventtype='earthquake', orderby='time-asc')
    url = API + '?' + urllib.parse.urlencode(query)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                text = r.read().decode('utf-8')
            return list(csv.DictReader(io.StringIO(text)))
        except Exception as err:                         # noqa: BLE001 (síťové chyby zkusíme znovu)
            if attempt == 3:
                raise
            print('  opakuji po chybě: %s' % err, flush=True)
            time.sleep(10 * (attempt + 1))
    return []


def main():
    today = datetime.date.today()
    rows = {}
    spans = [(y, min(y + 15, today.year + 1)) for y in range(DAY0.year, today.year + 1, 15)]
    for y0, y1 in spans:
        for label, params in (('Severní Amerika M≥%.1f' % NA_MIN_MAG, dict(NA_BOX, minmagnitude=NA_MIN_MAG)),
                              ('svět M≥%.1f' % WORLD_MIN_MAG, {'minmagnitude': WORLD_MIN_MAG})):
            got = fetch(dict(params, starttime='%d-01-01' % y0, endtime='%d-01-01' % y1))
            if len(got) >= 20000:
                raise SystemExit('CHYBA: dotaz %s %d-%d narazil na limit 20 000 událostí.' % (label, y0, y1))
            print('%s, %d až %d: %d' % (label, y0, y1 - 1, len(got)), flush=True)
            for r in got:
                rows[r['id']] = r
            time.sleep(1)

    events = []
    for r in rows.values():
        try:
            day = (datetime.date.fromisoformat(r['time'][:10]) - DAY0).days
            lat, lon, mag = float(r['latitude']), float(r['longitude']), float(r['mag'])
        except (ValueError, KeyError):
            continue
        if 0 <= day < 65536 and -90 <= lat <= 90 and -180 <= lon <= 180 and 0 < mag < 10:
            events.append((r['time'], day, int(round(lat * 100)), int(round(lon * 100)), int(round(mag * 10))))
    events.sort()

    # Pojistky: raději skončit chybou než přepsat dobrý soubor poškozeným
    if len(events) < 15000:
        raise SystemExit('CHYBA: podezřele málo zemětřesení (%d).' % len(events))
    if max(e[4] for e in events) < 90 or events[-1][1] < (today - DAY0).days - 120:
        raise SystemExit('CHYBA: katalog nevypadá úplně (chybí největší nebo nejnovější otřesy).')

    def pack(fmt, idx):
        return base64.b64encode(struct.pack('<%d%s' % (len(events), fmt), *[e[idx] for e in events])).decode('ascii')

    out = {
        'source': 'U.S. Geological Survey, ANSS Comprehensive Earthquake Catalog (ComCat)',
        'licence': 'public domain',
        'generated': today.isoformat(),
        'day0': DAY0.isoformat(),
        'box': [NA_BOX['minlatitude'], NA_BOX['minlongitude'], NA_BOX['maxlatitude'], NA_BOX['maxlongitude']],
        'minMag': {'box': NA_MIN_MAG, 'world': WORLD_MIN_MAG},
        'n': len(events),
        'day': pack('H', 1), 'lat': pack('h', 2), 'lon': pack('h', 3), 'mag': pack('B', 4),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('hotovo: %s, %d zemětřesení, poslední %s, %.0f kB' % (OUT, len(events), events[-1][0][:10], os.path.getsize(OUT) / 1e3))


if __name__ == '__main__':
    sys.exit(main())
