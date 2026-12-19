#!/usr/bin/env python3
"""
Vládní archiv USA (war.gov/UFO) pro UAP mapu: vytvoří data/usgov.json.

Zdroj: katalog analytické aplikace UAP/UFO Analytics
(https://ufo-analytics-frontend.onrender.com/), který je ve veřejném repozitáři
SVOBODA-KODUJE/ufo-analytics (frontend/app/source_catalog.json, asi 6 MB).
Do mapy jde jen lehký výtah: název, datum a jeho význam, místo, agentura, typ,
krátké české shrnutí a odkazy. Celé překlady a rozbory zůstávají v analytické
aplikaci, mapa na ně odkazuje.

Souřadnice v katalogu nejsou. Místo (incident_location) se převádí podle
ručně ověřeného místopisu data/usgov_places.json. Místo, které v místopisu
chybí, skript vypíše; spis se pak na mapu nekreslí, dokud se místo nedoplní.

Spuštění:
    python usgov_update.py                  # stáhne katalog z GitHubu
    python usgov_update.py --source cesta   # použije místní soubor

Výstup se nezmění, dokud se nezmění katalog (žádné časové razítko běhu),
takže GitHub Action nevytváří prázdné commity.
Jen standardní knihovna Pythonu.
"""
import argparse
import hashlib
import json
import re
import sys
import urllib.request
from collections import Counter
from pathlib import Path

SOURCE_URL = "https://raw.githubusercontent.com/SVOBODA-KODUJE/ufo-analytics/main/frontend/app/source_catalog.json"
APP_URL = "https://ufo-analytics-frontend.onrender.com/"
ROOT = Path(__file__).resolve().parent
PLACES = ROOT / "data" / "usgov_places.json"
OUT = ROOT / "data" / "usgov.json"

SUMMARY_LEN = 420       # znaků českého shrnutí do bubliny
EVENT_LEN = 300         # znaků popisu datovaného pozorování

MONTHS = {m: i + 1 for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"])}


def norm(s):
    return re.sub(r"\s+", " ", (s or "").replace("\xa0", " ")).strip().lower()


def yy(y):
    """Dvoumístný rok jako v aplikaci (catalogue.ts): do 26 = 20xx, jinak 19xx."""
    y = int(y)
    return y + (2000 if y <= 26 else 1900) if y < 100 else y


def iso(y, m, d):
    try:
        y, m, d = int(y), int(m), int(d)
    except (TypeError, ValueError):
        return None
    if not (1 <= m <= 12 and 1 <= d <= 31 and 1000 <= y <= 2100):
        return None
    return f"{y:04d}-{m:02d}-{d:02d}"


def parse_date(raw):
    """Vrací (začátek ISO, konec ISO, přesnost). Přesnost: day, range, month, year, None."""
    s = (raw or "").replace("\xa0", " ").strip()
    if not s:
        return None, None, None
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", s)
    if m:
        d = iso(yy(m[3]), m[1], m[2])
        return d, d, "day" if d else None
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})\s*-\s*(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", s)
    if m:
        a, b = iso(yy(m[3]), m[1], m[2]), iso(yy(m[6]), m[4], m[5])
        if a and b:
            return a, b, "range"
    # "June 3-7, 1965", "August 2 - September 2, 1965"
    m = re.fullmatch(r"([A-Za-z]+)\s+(\d{1,2})\s*-\s*(?:([A-Za-z]+)\s+)?(\d{1,2}),\s*(\d{4})", s)
    if m and m[1].lower() in MONTHS:
        m2 = (m[3] or m[1]).lower()
        if m2 in MONTHS:
            a, b = iso(m[5], MONTHS[m[1].lower()], m[2]), iso(m[5], MONTHS[m2], m[4])
            if a and b:
                return a, b, "range"
    # "October, 2023", "December 1953"
    m = re.fullmatch(r"([A-Za-z]+),?\s+(\d{4})", s)
    if m and m[1].lower() in MONTHS:
        return iso(m[2], MONTHS[m[1].lower()], 1), None, "month"
    m = re.search(r"\b(1[89]\d{2}|20\d{2})\b", s)
    if m:
        return f"{m[1]}-01-01", None, "year"
    return None, None, None


def days_between(a, b):
    from datetime import date
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def cut(text, n):
    t = re.sub(r"\s+", " ", (text or "")).strip()
    if len(t) <= n:
        return t
    t = t[:n]
    sp = t.rfind(" ")
    return (t[:sp] if sp > n * 0.6 else t).rstrip(" ,;:.") + "…"


def code_of(rec):
    """Krátký kód spisu stejně jako v aplikaci: část názvu před první čárkou."""
    return (rec.get("asset_file_name") or rec["source_id"]).split(",")[0].strip()


def load_source(path):
    if path:
        raw = Path(path).read_bytes()
    else:
        req = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "UAP_map-usgov-update"})
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read()
    return raw, json.loads(raw.decode("utf-8"))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--source", help="místní source_catalog.json místo stažení z GitHubu")
    args = ap.parse_args()

    raw, catalog = load_source(args.source)
    places_cfg = json.loads(PLACES.read_text(encoding="utf-8"))
    places = {norm(k): v for k, v in places_cfg["places"].items()}
    by_id = places_cfg.get("by_id", {})

    docs, events, unknown = [], [], Counter()
    releases = {}
    for rec in catalog:
        tr = rec.get("translation") or {}
        sid = rec["source_id"]
        loc_raw = rec.get("incident_location") or ""
        key = norm(loc_raw)
        geo = by_id.get(sid)
        if geo is None:
            if key in places:
                geo = places[key]
            else:
                unknown[loc_raw.strip()] += 1
        start, end, prec = parse_date(rec.get("incident_date"))
        years = sorted(set(rec.get("catalog_years") or []))
        if not years and start:
            years = [int(start[:4])]
        rel_start, _, _ = parse_date(rec.get("release_date"))
        rel = rec.get("release") or ""
        if rel and rel_start:
            releases.setdefault(rel, {"n": rel, "date": rel_start, "docs": 0})
            releases[rel]["docs"] += 1

        cs = tr.get("description_cs") or ""
        summary = cut(cs, SUMMARY_LEN) if cs else cut(rec.get("description_en"), SUMMARY_LEN)
        doc_events = rec.get("events") or []
        idx = len(docs)
        n_dated = 0
        for ev in doc_events:
            d = ev.get("date_iso")
            if not (d and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d)):
                continue
            n_dated += 1
            e = {"d": d, "doc": idx, "txt": cut(ev.get("description_cs"), EVENT_LEN)}
            if ev.get("country_cs"):
                e["cc"] = ev["country_cs"]
            if ev.get("time_local"):
                e["tm"] = ev["time_local"]
            if ev.get("source_unit"):
                e["u"] = ev["source_unit"]
            events.append(e)

        units = sum((a.get("units") or 0) for a in (rec.get("analyses") or []))
        doc = {
            "id": sid,
            "code": code_of(rec),
            "t": tr.get("title_cs") or rec.get("row_title") or sid,
            "te": rec.get("row_title") or sid,
            "type": rec.get("document_type") or "",
            "ag": rec.get("agency") or "",
            "rel": rel,
            "cat": tr.get("category") or "",
            "dk": tr.get("date_kind") or "",
            "draw": (rec.get("incident_date") or "").strip(),
            "date": start, "end": end, "dp": prec,
            "y": years,
            "loc": tr.get("location_cs") or loc_raw.strip(),
            "locEn": loc_raw.strip(),
            "cc": tr.get("country_cs") or "",
            "lat": geo[0] if geo else None,
            "lon": geo[1] if geo else None,
            "gp": geo[2] if geo else "none",
            "sum": summary,
            "sumEn": not cs,
            "url": rec.get("source_url") or "",
            "dl": rec.get("download_url") or rec.get("video_page_url") or "",
            "ev": len(doc_events), "evd": n_dated,
            "units": units,
            "st": rec.get("translation_status") or "",
        }
        # Pro srovnání s civilními hlášeními se hodí jen datum pozorování s přesností na dny
        doc["dayOk"] = bool(doc["dk"] == "pozorovani" and prec in ("day", "range") and start
                            and (prec == "day" or days_between(start, end) <= 7))
        docs.append(doc)

    events.sort(key=lambda e: (e["d"], e["doc"]))
    out = {
        "version": 1,
        "source": {
            "catalog": SOURCE_URL,
            "app": APP_URL,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "records": len(docs),
            "latestRelease": max((r["date"] for r in releases.values()), default=None),
        },
        "releases": sorted(releases.values(), key=lambda r: r["n"]),
        "docs": docs,
        "events": events,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as f:
        f.write("{\n")
        keys = list(out.keys())
        for i, k in enumerate(keys):
            v = out[k]
            sep = "," if i < len(keys) - 1 else ""
            if isinstance(v, list) and k in ("docs", "events"):
                f.write(f'"{k}": [\n')
                f.write(",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in v))
                f.write(f"\n]{sep}\n")
            else:
                f.write(f'"{k}": {json.dumps(v, ensure_ascii=False, separators=(",", ":"))}{sep}\n')
        f.write("}\n")

    geo = Counter(d["gp"] for d in docs)
    print(f"Spisů: {len(docs)}, s místem: {geo['place']} přesně, {geo['region']} orientačně, bez polohy: {geo['none']}")
    print(f"Spisů s datem pozorování na dny: {sum(d['dayOk'] for d in docs)}; datovaných pozorování ze stran: {len(events)}")
    print(f"Várky: {', '.join(r['n'] + ' (' + r['date'] + ')' for r in out['releases'])}")
    print(f"Zapsáno: {OUT} ({OUT.stat().st_size / 1024:.0f} kB)")
    if unknown:
        print("\nMísta, která chybí v data/usgov_places.json (spisy se nekreslí na mapu):", file=sys.stderr)
        for k, n in unknown.most_common():
            print(f"  {n:4d}  {k!r}", file=sys.stderr)


if __name__ == "__main__":
    main()
