#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
launch_update.py - stáhne seznam startů raket z katalogu GCAT a uloží ho
do kompaktního souboru data/launches.json, který čte modul badatelských
nástrojů mapy (research_tools.js).

PROČ TENTO SKRIPT EXISTUJE
  Zdrojový soubor má přes 13 MB a server neposílá hlavičku
  Access-Control-Allow-Origin, takže si ho prohlížeč návštěvníka stáhnout
  nemůže. Jednou týdně ho proto stáhne GitHub Actions (viz
  .github/workflows/aktualizace_startu.yml), vybere potřebné řádky a
  výsledek (asi 150 kB) uloží přímo do repozitáře.

ZDROJ DAT A LICENCE
  McDowell, Jonathan C., 2020. General Catalog of Artificial Space Objects,
  https://planet4589.org/space/gcat  (licence CC BY 4.0)

CO SE PŘEBÍRÁ
  - všechny orbitální starty (LaunchCode začíná "O") se známým časem,
  - vojenské balistické starty (LaunchCode začíná "M") s apogeem
    aspoň 100 km a známým časem; ty bývají za soumraku vidět na stovky km.
  Starty Starlinku (od 24. 5. 2019) mají vlastní druh, aby šly odlišit.

FORMÁT VÝSTUPU (data/launches.json)
  "sites":    [[název, zeměpisná šířka, délka], ...]
  "vehicles": [název nosiče, ...]
  "t":  minuty od "epoch" (UT), uloženo rozdílově: první hodnota je
        absolutní, každá další je přírůstek proti předchozí
  "s":  index do "sites" (-1 = místo bez souřadnic, např. start z moře)
  "v":  index do "vehicles"
  "k":  řetězec, jeden znak na start: 0 = orbitální, 1 = Starlink,
        2 = vojenský balistický

Skript používá jen standardní knihovnu Pythonu (nic se neinstaluje).
Použití:   python launch_update.py                       (stáhne z GCAT)
           python launch_update.py launch.tsv sites.tsv  (lokální kopie)
"""

import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone

BASE = "https://planet4589.org/space/gcat/tsv/"
LAUNCH_URL = BASE + "launch/launch.tsv"
SITES_URL = BASE + "tables/sites.tsv"
OUTPUT_FILE = os.path.join("data", "launches.json")
EPOCH = datetime(1940, 1, 1, tzinfo=timezone.utc)
MIN_APOGEE_KM = 100.0
MONTHS = {m: i + 1 for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])}
DATE_RE = re.compile(r"^(\d{4}) (\w{3}) ([ \d]\d) (\d{2})(\d{2})(?::(\d{2}))?")
# Pojistka proti poškozenému nebo neúplnému stažení
MIN_LAUNCHES = 9000


def download_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "UAP_map-launch-updater (GitHub Actions)"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return resp.read().decode("utf-8", errors="replace")


def read_table(text):
    """Vrátí (názvy sloupců, řádky). První řádek začíná # a nese názvy."""
    lines = text.splitlines()
    header = [h.strip() for h in lines[0].lstrip("#").split("\t")]
    rows = []
    for line in lines[1:]:
        if not line or line.startswith("#"):
            continue
        cells = [c.strip() for c in line.split("\t")]
        if len(cells) < len(header):
            cells += [""] * (len(header) - len(cells))
        rows.append(cells)
    return header, rows


def parse_time(text):
    """'1957 Oct  4 1928:34' -> minuty od EPOCH, nebo None bez známého času."""
    m = DATE_RE.match(text)
    if not m or m.group(2) not in MONTHS:
        return None
    try:
        dt = datetime(int(m.group(1)), MONTHS[m.group(2)], int(m.group(3)),
                      int(m.group(4)), int(m.group(5)), tzinfo=timezone.utc)
    except ValueError:
        return None
    return int((dt - EPOCH).total_seconds() // 60)


def to_float(text):
    try:
        return float(text.replace("?", ""))
    except ValueError:
        return None


def build(launch_text, sites_text):
    s_head, s_rows = read_table(sites_text)
    si = {name: s_head.index(name) for name in ("Site", "ShortName", "Longitude", "Latitude")}
    site_info = {}
    for r in s_rows:
        lon, lat = to_float(r[si["Longitude"]]), to_float(r[si["Latitude"]])
        if lon is None or lat is None:
            continue
        site_info[r[si["Site"]]] = (r[si["ShortName"]] or r[si["Site"]], round(lat, 3), round(lon, 3))

    l_head, l_rows = read_table(launch_text)
    li = {name: l_head.index(name) for name in
          ("Launch_Date", "LV_Type", "Flight", "Mission", "Launch_Site", "Apogee", "LaunchCode")}

    sites, site_idx, vehicles, veh_idx, out = [], {}, [], {}, []
    for r in l_rows:
        code = r[li["LaunchCode"]]
        if not code or code[0] not in "OM":
            continue
        t = parse_time(r[li["Launch_Date"]])
        if t is None or t < 0:
            continue
        if code[0] == "M":
            apogee = to_float(r[li["Apogee"]])
            if apogee is None or apogee < MIN_APOGEE_KM:
                continue
            kind = 2
        else:
            kind = 1 if "starlink" in (r[li["Mission"]] + " " + r[li["Flight"]]).lower() else 0
        info = site_info.get(r[li["Launch_Site"]])
        if info is None:
            s = -1
        else:
            if info not in site_idx:
                site_idx[info] = len(sites)
                sites.append(list(info))
            s = site_idx[info]
        veh = r[li["LV_Type"]] or "?"
        if veh not in veh_idx:
            veh_idx[veh] = len(vehicles)
            vehicles.append(veh)
        out.append((t, s, veh_idx[veh], kind))

    out.sort()
    if len(out) < MIN_LAUNCHES:
        raise SystemExit("Příliš málo startů (%d), zdroj je nejspíš neúplný. Nic neukládám." % len(out))

    deltas, prev = [], 0
    for t, _, _, _ in out:
        deltas.append(t - prev)
        prev = t
    last = EPOCH.timestamp() + out[-1][0] * 60
    return {
        "version": 1,
        "source": "GCAT (J. McDowell, planet4589.org/space/gcat), CC BY 4.0",
        "epoch": EPOCH.strftime("%Y-%m-%dT%H:%MZ"),
        "lastLaunch": datetime.fromtimestamp(last, tz=timezone.utc).strftime("%Y-%m-%d"),
        "counts": {"orbital": sum(1 for o in out if o[3] == 0),
                   "starlink": sum(1 for o in out if o[3] == 1),
                   "ballistic": sum(1 for o in out if o[3] == 2)},
        "sites": sites,
        "vehicles": vehicles,
        "t": deltas,
        "s": [o[1] for o in out],
        "v": [o[2] for o in out],
        "k": "".join(str(o[3]) for o in out),
    }


def main():
    if len(sys.argv) >= 3:
        with open(sys.argv[1], encoding="utf-8", errors="replace") as f:
            launch_text = f.read()
        with open(sys.argv[2], encoding="utf-8", errors="replace") as f:
            sites_text = f.read()
    else:
        launch_text = download_text(LAUNCH_URL)
        sites_text = download_text(SITES_URL)

    result = build(launch_text, sites_text)
    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8", newline="\n") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print("Uloženo %s: %d startů (%s), poslední %s, %d míst" % (
        OUTPUT_FILE, len(result["s"]), result["counts"], result["lastLaunch"], len(result["sites"])))


if __name__ == "__main__":
    main()
