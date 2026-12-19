#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Vytvoří data/flares.json: seznam silných slunečních erupcí (od třídy M5) od roku 1975.

Použití:
    python flare_update.py            doplní nové dny do existujícího souboru
    python flare_update.py --full     stáhne vše znovu (trvá několik minut)
    python flare_update.py --cache DIR   stažené soubory ukládá do složky DIR

Zdroje (NOAA, volné dílo):
  - 1975 až polovina 2017: roční přehledy rentgenových erupcí družic GOES
    (NOAA NCEI, goes-xrs-report_RRRR.txt),
  - od poloviny 2017: denní přehledy událostí NOAA SWPC (RRRRMMDDevents.txt),
    řádky typu XRA.

Třídy erupcí z družic před GOES-16 jsou v provozních datech NOAA násobené 0,7.
Skript je proto dělí 0,7, aby byly na stejné stupnici jako novější měření
(erupce X1,0 ze starších dat tak vyjde jako X1,4).

Výstup: den (počet dnů od 1. 1. 1900), minuta maxima (UT) a síla v desetinách
třídy M (M5,0 = 50, X1,0 = 100, X10 = 1000).

Vyžaduje jen standardní knihovnu Pythonu.
"""
import concurrent.futures
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

OUT = os.path.join('data', 'flares.json')
XRS_URL = 'https://www.ngdc.noaa.gov/stp/space-weather/solar-data/solar-features/solar-flares/x-rays/goes/xrs/'
EVT_URL = 'https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/solar_event_reports/'
UA = {'User-Agent': 'flare-update-script (static research map)'}
EPOCH = datetime.date(1900, 1, 1)
FIRST_YEAR = 1975
YEARLY_LAST = datetime.date(2017, 6, 28)     # poslední den ročních přehledů
MIN_MAG = 50                                  # M5,0 po přepočtu
OLD_SCALE = 0.7                               # provozní násobek u družic před GOES-16
FACTOR = {'A': 0.001, 'B': 0.01, 'C': 0.1, 'M': 1.0, 'X': 10.0}
EVT_RE = re.compile(r'^\s*\d+\s+\+?\s*(\S+)\s+(\S+)\s+(\S+)\s+G(\d+)\s+\S+\s+XRA\s+\S+\s+([ABCMX])(\d+(?:\.\d+)?)')


def fetch(url, cache=None, name=None, tries=4, missing_ok=False):
    path = os.path.join(cache, name) if cache and name else None
    if path and os.path.exists(path):
        with open(path, 'rb') as f:
            return f.read().decode('latin-1')
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
            if path:
                with open(path, 'wb') as f:
                    f.write(data)
            return data.decode('latin-1')
        except urllib.error.HTTPError as e:
            if e.code == 404 and missing_ok:
                return None
            if attempt == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == tries - 1:
                raise
        time.sleep(3 * (attempt + 1))
    return None


def to_minute(text):
    digits = re.sub(r'\D', '', text or '')
    if len(digits) != 4:
        return None
    h, m = int(digits[:2]), int(digits[2:])
    return h * 60 + m if h < 24 and m < 60 else None


def magnitude(letter, number, old):
    """Síla v desetinách třídy M; u starších družic přepočtená na novou stupnici."""
    value = FACTOR[letter] * number
    if old:
        value /= OLD_SCALE
    return int(round(value * 10))


def parse_yearly(text):
    out = []
    for line in text.splitlines():
        if len(line) < 63 or not line[5:11].isdigit():
            continue
        letter = line[59]
        if letter not in FACTOR:
            continue
        # síla má pevné sloupce: desítky, jednotky, desetiny; ve starších ročnících desetiny chybí
        whole, tenth = line[60:62].strip(), line[62:63].strip()
        if not (whole or tenth) or not (whole + tenth).isdigit():
            continue
        number = int(whole or 0) + int(tenth or 0) / 10.0
        yy, mm, dd = int(line[5:7]), int(line[7:9]), int(line[9:11])
        try:
            day = datetime.date(1900 + yy if yy >= 70 else 2000 + yy, mm, dd)
        except ValueError:
            continue
        minute = to_minute(line[23:27])
        if minute is None:
            minute = to_minute(line[13:17])
        if minute is None:
            continue
        out.append(((day - EPOCH).days, minute, magnitude(letter, number, True)))
    return out


def parse_daily(text, day):
    out = []
    for line in text.splitlines():
        m = EVT_RE.match(line)
        if not m:
            continue
        minute = to_minute(m.group(2))
        if minute is None:
            minute = to_minute(m.group(1))
        if minute is None:
            continue
        out.append(((day - EPOCH).days, minute, magnitude(m.group(5), float(m.group(6)), int(m.group(4)) < 16)))
    return out


def daily_range(first, last, cache):
    days = [first + datetime.timedelta(n) for n in range((last - first).days + 1)]

    def one(day):
        name = '%sevents.txt' % day.strftime('%Y%m%d')
        text = fetch('%s%s/%s' % (EVT_URL, day.strftime('%Y/%m'), name), cache, name, missing_ok=True)
        return day, text

    events, missing = [], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for day, text in pool.map(one, days):
            if text is None:
                missing.append(day)
            else:
                events.extend(parse_daily(text, day))
    return events, missing


def main():
    args = sys.argv[1:]
    full = '--full' in args
    cache = args[args.index('--cache') + 1] if '--cache' in args else None
    if cache:
        os.makedirs(cache, exist_ok=True)
    today = datetime.datetime.now(datetime.timezone.utc).date()
    last_wanted = today - datetime.timedelta(days=2)

    old = None
    if not full and os.path.exists(OUT):
        with open(OUT, encoding='utf-8') as f:
            old = json.load(f)

    events = []
    if old:
        keep_to = (datetime.date.fromisoformat(old['last_day']) - EPOCH).days - 14
        events = [e for e in zip(old['day'], old['minute'], old['mag']) if e[0] <= keep_to]
        first_daily = EPOCH + datetime.timedelta(keep_to + 1)
        print('doplňuji od %s' % first_daily, flush=True)
    else:
        for year in range(FIRST_YEAR, 2018):
            name = 'goes-xrs-report_%d%s.txt' % (year, '-ytd' if year == 2017 else '')
            events.extend(parse_yearly(fetch(XRS_URL + name, cache, name)))
            print('roční přehled %d: celkem %d erupcí' % (year, len(events)), flush=True)
        limit = (YEARLY_LAST - EPOCH).days
        events = [e for e in events if e[0] <= limit]
        first_daily = YEARLY_LAST + datetime.timedelta(1)

    new, missing = daily_range(first_daily, last_wanted, cache)
    print('denní přehledy %s až %s: %d erupcí, %d dnů bez souboru' % (first_daily, last_wanted, len(new), len(missing)), flush=True)
    if len(missing) > max(10, 0.02 * ((last_wanted - first_daily).days + 1)):
        raise SystemExit('CHYBA: chybí příliš mnoho denních přehledů (%d).' % len(missing))
    events.extend(new)

    # jen silné erupce; táž erupce se v přehledech může opakovat
    events = sorted(set(e for e in events if e[2] >= MIN_MAG))
    out = []
    for e in events:
        if out and e[0] == out[-1][0] and abs(e[1] - out[-1][1]) <= 10:
            if e[2] > out[-1][2]:
                out[-1] = e
            continue
        out.append(e)

    if len(out) < 1200:
        raise SystemExit('CHYBA: podezřele málo erupcí (%d).' % len(out))
    halloween = (datetime.date(2003, 11, 4) - EPOCH).days
    if not any(e[0] == halloween and e[2] >= 2000 for e in out):
        raise SystemExit('CHYBA: v seznamu chybí největší erupce ze 4. 11. 2003.')
    last_day = EPOCH + datetime.timedelta(max(e[0] for e in out))
    if not old and (last_wanted - last_day).days > 1500:
        raise SystemExit('CHYBA: seznam končí podezřele brzy (%s).' % last_day)

    data = {
        'format': 'uap-map-flares-v1',
        'source': 'NOAA NCEI (GOES XRS reports) a NOAA SWPC (solar event reports)',
        'licence': 'public domain (U.S. Government work)',
        'generated': today.isoformat(),
        'first_day': (EPOCH + datetime.timedelta(out[0][0])).isoformat(),
        'last_day': last_wanted.isoformat(),
        'min_mag': MIN_MAG,
        'old_scale': OLD_SCALE,
        'n': len(out),
        'day': [e[0] for e in out],
        'minute': [e[1] for e in out],
        'mag': [e[2] for e in out],
    }
    os.makedirs('data', exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    x = sum(1 for e in out if e[2] >= 100)
    print('hotovo: %s, %d erupcí od M5 (z toho %d třídy X), %.0f kB' % (OUT, len(out), x, os.path.getsize(OUT) / 1e3))


if __name__ == '__main__':
    main()
