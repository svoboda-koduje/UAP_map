#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
UAP mapa - mřížka obyvatelstva pro badatelské nástroje (population_update.py)
-----------------------------------------------------------------------------
Připraví dva soubory:

  data/population.json  počet obyvatel v pravidelné mřížce 0,5° pro několik let
                        (epoch), počty obyvatel států a územních celků USA,
                        Kanady a Austrálie a podíl obyvatel každé buňky, který
                        žije v pohoří,
  data/light.json       třídy nočního svícení v mřížce 5' a podíl obyvatel každé
                        buňky 0,5° v jednotlivých třídách.

Oba soubory používají stejný seznam buněk, proto vznikají společně.
Skript se spouští ručně (historická data se nemění):

    pip install numpy inflate64 pillow
    python population_update.py [složka_pro_stažené_soubory]

Zdroje:
  - HYDE 3.2.1, počet obyvatel v mřížce 5' (Klein Goldewijk et al. 2017,
    doi:10.5194/essd-9-927-2017; DANS, doi:10.17026/dans-25g-gez3).
    Podle souboru readme v archivu platí pro data licence CC BY.
    Z archivu (5,3 GB) se stahují jen potřebné soubory pomocí požadavků Range.
  - Natural Earth, územní celky 1:50 mil. (volné dílo).
  - Noční svícení: Li, Zhou, Zhao, Zhao: Harmonization of DMSP and VIIRS
    nighttime light data from 1992-2024 at the global scale, figshare,
    doi:10.6084/m9.figshare.9828827, licence CC BY 4.0. Použit rok 2013.
  - pohori.geojson z tohoto repozitáře (Natural Earth, volné dílo).

Formát výstupů popisují funkce decodePopulation a decodeLight v research_core.js.
"""
import base64
import datetime
import io
import json
import os
import struct
import sys
import urllib.error
import urllib.request
import zipfile
import zlib

import numpy as np

EPOCHS = [1940, 1960, 1980, 2000, 2017]
REF_EPOCH = 2000                      # epocha pro rozdělení obyvatel uvnitř buňky
NX5, NY5, CELL5 = 4320, 2160, 1.0 / 12.0
FACTOR = 6                            # 5' -> 0,5°
NX, NY = NX5 // FACTOR, NY5 // FACTOR
OUT = os.path.join('data', 'population.json')
OUT_LIGHT = os.path.join('data', 'light.json')
LIGHT_YEAR = 2013
LIGHT_URL = 'https://ndownloader.figshare.com/files/17626034'      # Harmonized_DN_NTL_2013_calDMSP.tif
LIGHT_BREAKS = [8.0, 30.0, 55.0]      # průměrná hodnota DN (0-63) v buňce 5': hranice tříd 0|1|2|3
                                      # (pod DN 8 je podle autorů dat šum; v USA dávají třídy 6, 19, 25 a 51 % obyvatel)
LIGHT_ROW0, LIGHT_ROWS = 180, 1680    # rastr pokrývá 75° s. š. až 65° j. š.

HYDE_BASELINE = 'https://archaeology.datastations.nl/api/access/datafile/5490328'   # HYDE3_2_1-baseline.zip
HYDE_GENERAL = 'https://archaeology.datastations.nl/api/access/datafile/5490327'    # HYDE3_2_1-general_supplementary.zip
ADMIN1_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson'
MOUNTAINS = 'pohori.geojson'
REGION_COUNTRIES = {'US': 840, 'CA': 124, 'AU': 36}      # ISO alpha-2 -> číselný kód v mřížce HYDE
SKIP_REGIONS = {'us:dc'}              # menší než buňka mřížky 5', počet obyvatel by vyšel zhruba poloviční
UA = {'User-Agent': 'population-grid-builder/1.0 (python-urllib)'}

# Číselné kódy zemí ISO 3166-1 -> dvoupísmenné kódy
ISO_TABLE = '4:af 8:al 10:aq 12:dz 16:as 20:ad 24:ao 28:ag 31:az 32:ar 36:au 40:at 44:bs 48:bh 50:bd 51:am 52:bb 56:be 60:bm 64:bt 68:bo 70:ba 72:bw 74:bv 76:br 84:bz 86:io 90:sb 92:vg 96:bn 100:bg 104:mm 108:bi 112:by 116:kh 120:cm 124:ca 132:cv 136:ky 140:cf 144:lk 148:td 152:cl 156:cn 158:tw 162:cx 166:cc 170:co 174:km 175:yt 178:cg 180:cd 184:ck 188:cr 191:hr 192:cu 196:cy 203:cz 204:bj 208:dk 212:dm 214:do 218:ec 222:sv 226:gq 231:et 232:er 233:ee 234:fo 238:fk 239:gs 242:fj 246:fi 248:ax 250:fr 254:gf 258:pf 260:tf 262:dj 266:ga 268:ge 270:gm 275:ps 276:de 288:gh 292:gi 296:ki 300:gr 304:gl 308:gd 312:gp 316:gu 320:gt 324:gn 328:gy 332:ht 334:hm 336:va 340:hn 344:hk 348:hu 352:is 356:in 360:id 364:ir 368:iq 372:ie 376:il 380:it 384:ci 388:jm 392:jp 398:kz 400:jo 404:ke 408:kp 410:kr 414:kw 417:kg 418:la 422:lb 426:ls 428:lv 430:lr 434:ly 438:li 440:lt 442:lu 446:mo 450:mg 454:mw 458:my 462:mv 466:ml 470:mt 474:mq 478:mr 480:mu 484:mx 492:mc 496:mn 498:md 499:me 500:ms 504:ma 508:mz 512:om 516:na 520:nr 524:np 528:nl 531:cw 533:aw 534:sx 535:bq 540:nc 548:vu 554:nz 558:ni 562:ne 566:ng 570:nu 574:nf 578:no 580:mp 581:um 583:fm 584:mh 585:pw 586:pk 591:pa 598:pg 600:py 604:pe 608:ph 612:pn 616:pl 620:pt 624:gw 626:tl 630:pr 634:qa 638:re 642:ro 643:ru 646:rw 652:bl 654:sh 659:kn 660:ai 662:lc 663:mf 666:pm 670:vc 674:sm 678:st 682:sa 686:sn 688:rs 690:sc 694:sl 702:sg 703:sk 704:vn 705:si 706:so 710:za 716:zw 724:es 728:ss 729:sd 732:eh 740:sr 744:sj 748:sz 752:se 756:ch 760:sy 762:tj 764:th 768:tg 772:tk 776:to 780:tt 784:ae 788:tn 792:tr 795:tm 796:tc 798:tv 800:ug 804:ua 807:mk 818:eg 826:gb 831:gg 832:je 833:im 834:tz 840:us 850:vi 854:bf 858:uy 860:uz 862:ve 876:wf 882:ws 887:ye 894:zm'
ISO2 = {int(a): b for a, b in (p.split(':') for p in ISO_TABLE.split())}


# --- stahování ---------------------------------------------------------------
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


def resolve(url):
    """Vrátí cílovou adresu po přesměrování (archiv DANS dává dočasnou podepsanou adresu)."""
    opener = urllib.request.build_opener(NoRedirect)
    try:
        opener.open(urllib.request.Request(url, headers=UA), timeout=60).close()
    except urllib.error.HTTPError as e:
        if e.code in (301, 302, 303, 307):
            return e.headers['Location']
        raise
    return url


def http_range(url, a, b):
    req = urllib.request.Request(url, headers=dict(UA, Range='bytes=%d-%d' % (a, b)))
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read(), r.headers.get('Content-Range')


class HttpFile(io.RawIOBase):
    """Vzdálený soubor čtený po blocích přes HTTP Range (stačí pro adresář archivu ZIP)."""
    BLOCK = 1 << 20

    def __init__(self, url):
        self.url, self.pos, self.cache = url, 0, {}
        self.size = int(http_range(url, 0, 0)[1].split('/')[-1])

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos + off if whence == 1 else self.size + off)
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        n = min(n, self.size - self.pos)
        out = b''
        while len(out) < n:
            p = self.pos + len(out)
            blk = p // self.BLOCK
            if blk not in self.cache:
                a = blk * self.BLOCK
                self.cache[blk] = http_range(self.url, a, min(a + self.BLOCK, self.size) - 1)[0]
            o = p - blk * self.BLOCK
            out += self.cache[blk][o:o + n - len(out)]
        self.pos += len(out)
        return out

    def readinto(self, b):
        d = self.read(len(b))
        b[:len(d)] = d
        return len(d)


def fetch_members(url, wanted, cache_dir):
    """Stáhne z archivu ZIP na adrese url jen soubory wanted = {jméno v archivu: místní jméno}."""
    todo = {k: v for k, v in wanted.items() if not os.path.exists(os.path.join(cache_dir, v))}
    if not todo:
        return
    real = resolve(url)
    zf = zipfile.ZipFile(HttpFile(real))
    for name, local in todo.items():
        info = zf.getinfo(name)
        head, _ = http_range(real, info.header_offset, info.header_offset + 29)
        if head[:4] != b'PK\x03\x04':
            raise SystemExit('CHYBA: nečekaná hlavička souboru ' + name)
        n_name, n_extra = struct.unpack('<HH', head[26:30])
        start = info.header_offset + 30 + n_name + n_extra
        print('stahuji', name, '(%.1f MB)' % (info.compress_size / 1e6), flush=True)
        raw, _ = http_range(real, start, start + info.compress_size - 1)
        if info.compress_type == 9:          # Deflate64
            import inflate64
            data = inflate64.Inflater().inflate(raw)
        elif info.compress_type == 8:
            data = zlib.decompressobj(-15).decompress(raw)
        elif info.compress_type == 0:
            data = raw
        else:
            raise SystemExit('CHYBA: neznámá komprese %d u %s' % (info.compress_type, name))
        if len(data) != info.file_size or (zlib.crc32(data) & 0xffffffff) != info.CRC:
            raise SystemExit('CHYBA: soubor %s se nerozbalil správně' % name)
        with open(os.path.join(cache_dir, local), 'wb') as f:
            f.write(data)


def fetch_file(url, path):
    if os.path.exists(path):
        return
    print('stahuji', url, flush=True)
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
        data = r.read()
    with open(path, 'wb') as f:
        f.write(data)


# --- čtení mřížek a rasterizace ---------------------------------------------
def read_asc(path, dtype):
    """Načte mřížku ESRI ASCII (5', celý svět, řádky od severu). Chybějící hodnoty = 0."""
    with open(path, 'rb') as f:
        header = {}
        for _ in range(6):
            k, v = f.readline().split()
            header[k.decode().lower()] = float(v)
        body = f.read()
    if int(header['ncols']) != NX5 or int(header['nrows']) != NY5:
        raise SystemExit('CHYBA: %s má nečekanou velikost mřížky' % path)
    a = np.array(body.split(), dtype=np.float64)
    if a.size != NX5 * NY5:
        raise SystemExit('CHYBA: %s má nečekaný počet hodnot' % path)
    a[a == header.get('nodata_value', -9999)] = 0
    a[a < 0] = 0
    return a.reshape(NY5, NX5).astype(dtype)


def polygons_of(geometry):
    if geometry['type'] == 'Polygon':
        return [geometry['coordinates']]
    if geometry['type'] == 'MultiPolygon':
        return geometry['coordinates']
    return []


def rasterize(polygons, value, out):
    """Zapíše value do buněk 5', jejichž střed leží v některém polygonu (pravidlo sudá-lichá, díry se respektují)."""
    for poly in polygons:
        x0, y0, x1, y1 = [], [], [], []
        for ring in poly:
            r = np.asarray(ring, dtype=np.float64)[:, :2]
            if len(r) < 3:
                continue
            if not np.array_equal(r[0], r[-1]):
                r = np.vstack([r, r[:1]])
            x0.append(r[:-1, 0]); y0.append(r[:-1, 1]); x1.append(r[1:, 0]); y1.append(r[1:, 1])
        if not x0:
            continue
        x0, y0, x1, y1 = (np.concatenate(v) for v in (x0, y0, x1, y1))
        keep = y0 != y1
        x0, y0, x1, y1 = x0[keep], y0[keep], x1[keep], y1[keep]
        if not len(x0):
            continue
        r_first = max(0, int(np.floor((90 - max(y0.max(), y1.max())) / CELL5)))
        r_last = min(NY5 - 1, int(np.ceil((90 - min(y0.min(), y1.min())) / CELL5)))
        for r in range(r_first, r_last + 1):
            y = 90 - (r + 0.5) * CELL5
            m = (y0 <= y) != (y1 <= y)
            if not m.any():
                continue
            xs = np.sort(x0[m] + (y - y0[m]) * (x1[m] - x0[m]) / (y1[m] - y0[m]))
            for a, b in zip(xs[0::2], xs[1::2]):
                c0 = max(0, int(np.ceil((a + 180) / CELL5 - 0.5)))
                c1 = min(NX5 - 1, int(np.floor((b + 180) / CELL5 - 0.5)))
                if c1 >= c0:
                    out[r, c0:c1 + 1] = value


def block_sum(a):
    return a.reshape(NY, FACTOR, NX, FACTOR).sum(axis=(1, 3))


def b64(arr):
    return base64.b64encode(arr.tobytes()).decode('ascii')


def rle_encode(values, bits=2):
    """Délkové kódování tříd (bits bitů na třídu). Bajt = třída << (8 - bits) | L; L pod maximem
    znamená běh délky L + 1, maximum znamená, že délku - 1 udávají další dva bajty (nižší první)."""
    shift = 8 - bits
    max_l = (1 << shift) - 1
    v = np.asarray(values, dtype=np.uint8).ravel()
    starts = np.concatenate(([0], np.flatnonzero(np.diff(v)) + 1))
    lengths = np.diff(np.concatenate((starts, [v.size])))
    out = bytearray()
    for cls, length in zip(v[starts].tolist(), lengths.tolist()):
        while length > 0:
            n = min(length, 65536)
            if n <= max_l:
                out.append((cls << shift) | (n - 1))
            else:
                out.append((cls << shift) | max_l)
                out += struct.pack('<H', n - 1)
            length -= n
    return bytes(out)


def build_light(cache, pop_latest, flat, iso):
    """Třídy nočního svícení v mřížce 5' a podíl obyvatel buněk 0,5° v každé třídě."""
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    path = os.path.join(cache, 'ntl_%d.tif' % LIGHT_YEAR)
    fetch_file(LIGHT_URL, path)
    im = Image.open(path)
    tie, scale = im.tag_v2[33922], im.tag_v2[33550]
    if (abs(scale[0] - 1 / 120) > 1e-6 or abs(tie[3] + 180 + 1 / 240) > 1e-4 or abs(tie[4] - 75 - 1 / 240) > 1e-4
            or im.size[0] < NX5 * 10 or im.size[1] < LIGHT_ROWS * 10):
        raise SystemExit('CHYBA: rastr nočního svícení má nečekanou polohu nebo velikost.')
    dn = np.asarray(im)[:LIGHT_ROWS * 10, :NX5 * 10]
    mean = dn.reshape(LIGHT_ROWS, 10, NX5, 10).mean(axis=(1, 3))
    cls5 = np.digitize(mean, LIGHT_BREAKS).astype(np.uint8)
    full = np.zeros((NY5, NX5), dtype=np.uint8)
    full[LIGHT_ROW0:LIGHT_ROW0 + LIGHT_ROWS] = cls5
    pop_b = block_sum(pop_latest)
    shares = []
    for k in (1, 2, 3):
        sh = np.where(pop_b > 0, block_sum(pop_latest * (full == k)) / np.maximum(pop_b, 1e-12), 0)
        shares.append(b64(np.round(255 * np.clip(sh.ravel()[flat], 0, 1)).astype(np.uint8)))
    for name, sel in (('svět', np.ones_like(iso, dtype=bool)), ('USA', iso == 840)):
        tot = pop_latest[sel].sum()
        print('  %s, podíl obyvatel podle tříd svícení:' % name, ', '.join('%d: %.1f %%' % (k, 100 * pop_latest[sel & (full == k)].sum() / tot) for k in range(4)))
    rle = rle_encode(cls5)
    out = {
        'source': 'Li, Zhou, Zhao, Zhao: Harmonization of DMSP and VIIRS nighttime light data from 1992-2024 at the global scale, figshare, doi:10.6084/m9.figshare.9828827',
        'licence': 'CC BY 4.0',
        'generated': datetime.date.today().isoformat(),
        'year': LIGHT_YEAR, 'breaks': LIGHT_BREAKS, 'nx': NX5, 'row0': LIGHT_ROW0, 'rows': LIGHT_ROWS, 'res': CELL5,
        'cells': int(flat.sum()),
        'rle': base64.b64encode(rle).decode('ascii'),
        'shares': shares,
    }
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    with open(OUT_LIGHT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('hotovo: %s, %.0f kB (gzip %.0f kB)' % (OUT_LIGHT, len(text) / 1e3, len(zlib.compress(text.encode('utf-8'), 9)) / 1e3))


# --- hlavní výpočet ----------------------------------------------------------
def main():
    cache = sys.argv[1] if len(sys.argv) > 1 else 'population_cache'
    os.makedirs(cache, exist_ok=True)
    fetch_members(HYDE_BASELINE, {'baseline/asc/%dAD_pop/popc_%dAD.asc' % (y, y): 'popc_%dAD.asc' % y for y in EPOCHS}, cache)
    fetch_members(HYDE_GENERAL, {'general_files/iso_cr.asc': 'iso_cr.asc'}, cache)
    fetch_file(ADMIN1_URL, os.path.join(cache, 'admin1_50m.geojson'))

    print('čtu mřížky…', flush=True)
    iso = read_asc(os.path.join(cache, 'iso_cr.asc'), np.int32)
    pops = [read_asc(os.path.join(cache, 'popc_%dAD.asc' % y), np.float64) for y in EPOCHS]
    ref = pops[EPOCHS.index(REF_EPOCH)]
    world = [float(p.sum()) for p in pops]
    print('svět celkem:', ', '.join('%d: %.2f mld.' % (y, w / 1e9) for y, w in zip(EPOCHS, world)))
    if not 5.6e9 < world[EPOCHS.index(2000)] < 6.6e9:
        raise SystemExit('CHYBA: počet obyvatel světa v roce 2000 neodpovídá, soubor se nepřepíše.')

    # státy: přesné součty z mřížky 5'
    countries = {}
    sums = [np.bincount(iso.ravel(), weights=p.ravel()) for p in pops]
    for code in np.unique(iso):
        if code > 0 and int(code) in ISO2:
            vals = [int(round(s[code])) if code < len(s) else 0 for s in sums]
            if max(vals) >= 1000:
                countries[ISO2[int(code)]] = vals
    us = countries.get('us', [0] * len(EPOCHS))
    print('USA:', us)
    if not 2.6e8 < us[EPOCHS.index(2000)] < 3.0e8:
        raise SystemExit('CHYBA: počet obyvatel USA v roce 2000 neodpovídá, soubor se nepřepíše.')

    # územní celky USA, Kanady a Austrálie
    print('územní celky…', flush=True)
    with open(os.path.join(cache, 'admin1_50m.geojson'), encoding='utf-8') as f:
        admin = json.load(f)
    labels = np.zeros((NY5, NX5), dtype=np.int16)
    keys, names, owner = [None], [None], [0]
    for feat in admin['features']:
        p = feat['properties']
        code = p.get('iso_3166_2') or ''
        if p.get('iso_a2') not in REGION_COUNTRIES or '~' in code or '-' not in code:
            continue
        keys.append(code.lower().replace('-', ':')); names.append(p.get('name_en') or p.get('name')); owner.append(REGION_COUNTRIES[p['iso_a2']])
        rasterize(polygons_of(feat['geometry']), len(keys) - 1, labels)
    owner = np.array(owner, dtype=np.int32)
    labels[(owner[labels] != iso) & (labels > 0)] = 0           # buňka patří podle HYDE jinému státu
    for _ in range(4):                                            # pobřeží: obydlené buňky těsně za hranicí polygonu
        for shift in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            nb = np.roll(labels, shift, axis=(0, 1))
            fill = (labels == 0) & (nb > 0) & (owner[nb] == iso)
            labels[fill] = nb[fill]
    regions = {}
    rsums = [np.bincount(labels.ravel(), weights=p.ravel(), minlength=len(keys)) for p in pops]
    for i in range(1, len(keys)):
        if keys[i] in SKIP_REGIONS:
            continue
        regions[keys[i]] = {'name': names[i], 'pop': [int(round(s[i])) for s in rsums]}
    for a2, num in REGION_COUNTRIES.items():
        tot = sum(int(round(rsums[-1][i])) for i in range(1, len(keys)) if keys[i].startswith(a2.lower() + ':'))
        share = tot / max(1, countries[a2.lower()][-1])
        print('  %s: územní celky pokrývají %.2f %% obyvatel státu' % (a2, 100 * share))
        if not 0.98 < share < 1.02:
            raise SystemExit('CHYBA: územní celky státu %s nepokrývají jeho obyvatele.' % a2)

    # pohoří: podíl obyvatel buňky 0,5°, kteří žijí uvnitř polygonů
    print('pohoří…', flush=True)
    with open(MOUNTAINS, encoding='utf-8') as f:
        mountains = json.load(f)
    mtn = np.zeros((NY5, NX5), dtype=np.float64)
    for feat in mountains['features']:
        props = feat.get('properties') or {}
        if feat.get('geometry') and (not props.get('featurecla') or props['featurecla'] == 'Range/mtn'):
            rasterize(polygons_of(feat['geometry']), 1.0, mtn)
    print('  v pohoří žije %.1f %% obyvatel světa (%d)' % (100 * (ref * mtn).sum() / ref.sum(), REF_EPOCH))

    # mřížka 0,5°
    print('mřížka 0,5°…', flush=True)
    blocks = [block_sum(p) for p in pops]
    stored = np.maximum.reduce(blocks) >= 1.0
    best = np.zeros((NY, NX)); iso_b = np.zeros((NY, NX), dtype=np.int32)
    for code in np.unique(iso):
        if code <= 0:
            continue
        rows, cols = np.nonzero(iso == code)
        r0, r1 = rows.min() // FACTOR, rows.max() // FACTOR + 1
        c0, c1 = cols.min() // FACTOR, cols.max() // FACTOR + 1
        sub_iso = iso[r0 * FACTOR:r1 * FACTOR, c0 * FACTOR:c1 * FACTOR] == code
        sub_ref = ref[r0 * FACTOR:r1 * FACTOR, c0 * FACTOR:c1 * FACTOR]
        v = np.where(sub_iso, sub_ref + 1e-6, 0).reshape(r1 - r0, FACTOR, c1 - c0, FACTOR).sum(axis=(1, 3))
        upd = v > best[r0:r1, c0:c1]
        iso_b[r0:r1, c0:c1][upd] = code
        best[r0:r1, c0:c1][upd] = v[upd]
    ref_b = block_sum(ref)
    share = np.where(ref_b > 0, block_sum(ref * mtn) / np.maximum(ref_b, 1e-12), block_sum(mtn) / FACTOR ** 2)

    flat = stored.ravel()
    n = int(flat.sum())
    iso_codes = {}
    for code in np.unique(iso_b.ravel()[flat]):
        if int(code) in ISO2:
            iso_codes[str(int(code))] = ISO2[int(code)]
    out = {
        'source': 'HYDE 3.2.1 (Klein Goldewijk et al. 2017, doi:10.5194/essd-9-927-2017; DANS doi:10.17026/dans-25g-gez3); Natural Earth',
        'licence': 'CC BY (HYDE), public domain (Natural Earth)',
        'generated': datetime.date.today().isoformat(),
        'res': 1.0 / (12 / FACTOR), 'nx': NX, 'ny': NY, 'epochs': EPOCHS,
        'mask': b64(np.packbits(flat, bitorder='little')),
        'pop': [b64(np.round(1000 * np.log10(b.ravel()[flat] + 1)).astype('<u2')) for b in blocks],
        'iso': b64(iso_b.ravel()[flat].astype('<u2')),
        'isoCodes': iso_codes,
        'countries': countries,
        'regions': regions,
        'layers': {'mountains': b64(np.round(255 * np.clip(share.ravel()[flat], 0, 1)).astype(np.uint8))},
    }
    text = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print('hotovo: %s, %d buněk, %d států, %d územních celků, %.0f kB (gzip %.0f kB)' % (
        OUT, n, len(countries), len(regions), len(text) / 1e3, len(zlib.compress(text.encode('utf-8'), 9)) / 1e3))

    print('noční svícení…', flush=True)
    build_light(cache, pops[-1], flat, iso)


if __name__ == '__main__':
    main()
