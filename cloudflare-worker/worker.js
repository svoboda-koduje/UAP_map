/**
 * ============================================================================
 * UAP MAPA - VLASTNÍ PROXY / BACKEND (Cloudflare Worker)
 * ============================================================================
 * Nahrazuje tři veřejné bezplatné služby, na kterých aplikace dřív závisela
 * (corsproxy.io, api.rss2json.com, api.counterapi.dev) jedním vlastním,
 * spolehlivým endpointem, který běžíš ty sám.
 *
 * Poskytuje tři cesty:
 *   GET /geocode?q=<dotaz>&lang=cs|en&detail=0|1
 *       -> proxy na Nominatim (OpenStreetMap) geokódování, s cachováním
 *          na edge síti a korektní identifikací dle pravidel Nominatim.
 *   GET /news
 *       -> stáhne a rozparsuje Google News RSS feed přímo (bez rss2json.com),
 *          výsledek má STEJNÝ tvar, jaký appka očekávala od rss2json.com:
 *          { status: "ok", items: [{ title, link, pubDate }, ...] }
 *   GET /counter
 *       -> počítadlo návštěv přes Cloudflare Workers KV (trvalé úložiště),
 *          vrací { count: <číslo> }.
 *
 * ----------------------------------------------------------------------------
 * NASAZENÍ (shrnutí - podrobný návod máš v samostatném souboru NAVOD.md):
 *   1. Zdarma účet na https://dash.cloudflare.com
 *   2. Workers & Pages -> Create -> Create Worker
 *   3. Vlož obsah TOHOTO souboru místo výchozího kódu, ulož a nasaď (Deploy)
 *   4. Settings -> Variables -> KV Namespace Bindings -> přidej binding
 *      s názvem proměnné "COUNTER_KV" (namespace si vytvoříš tamtéž)
 *   5. Zkopíruj přidělenou URL (např. https://uap-map-proxy.TVŮJ-ÚČET.workers.dev)
 *      a pošli mi ji - já podle ní upravím index.html.
 *
 * DŮLEŽITÉ - než nasadíš, uprav tyto dvě věci níže:
 *   - ALLOWED_ORIGINS: doména, ze které appka běží (GitHub Pages apod.)
 *   - NOMINATIM_CONTACT: tvůj kontakt (e-mail nebo URL projektu) - vyžaduje
 *     to zásadní pravidla používání Nominatim/OSM (viz komentář níže).
 * ============================================================================
 */

// Odkud smí appka Worker volat (CORS). Přidej i vlastní doménu, pokud ji máš.
// POZOR: "null" sem nepatří - tento origin posílají i sandboxované iframy a
// lokální soubory na libovolném počítači, takže by Worker mohl volat kdokoli.
// Pro lokální testování použij místní server (http://127.0.0.1:PORT) a tu adresu
// sem dočasně přidej.
const ALLOWED_ORIGINS = [
    'https://svoboda-koduje.github.io',
];

// --- Ochrana proti zneužití --------------------------------------------------
// Maximální délka hledaného výrazu pro /geocode (appka posílá max. 200 znaků).
const MAX_QUERY_LENGTH = 200;
// Povolené jazyky odpovědí geokódování.
const ALLOWED_LANGS = ['cs', 'en'];
// Limity počtu požadavků z jedné IP adresy za časové okno (v sekundách).
// Appka sama posílá nejvýš cca 1 geokódovací dotaz za sekundu (AI mise),
// živé zprávy 1 dotaz za 3 s - limity mají proto dostatečnou rezervu.
const RATE_LIMITS = {
    geocode: { limit: 60, windowSec: 60 },
    news:    { limit: 30, windowSec: 60 },
    counter: { limit: 10, windowSec: 60 },
};
// Počítadlo: jedna IP adresa zvýší počet návštěv nejvýš jednou za tuto dobu
// (30 minut = obvyklá definice "návštěvy"); opakovaná načtení jen vrátí stav.
const COUNTER_DEDUP_SECONDS = 30 * 60;

// Nominatim (OpenStreetMap) vyžaduje identifikaci aplikace kontaktem, viz
// https://operations.osmfoundation.org/policies/nominatim/ - uveď svůj
// e-mail nebo URL projektu, ať je možné tě kontaktovat při zneužití.
const NOMINATIM_CONTACT = 'https://github.com/svoboda-koduje/UAP_map';

// Jak dlouho se cachují odpovědi na edge síti Cloudflare (v sekundách).
const GEOCODE_CACHE_TTL = 60 * 60 * 24; // 24 hodin - lokace se nemění
const NEWS_CACHE_TTL = 60 * 10;         // 10 minut - zprávy se aktualizují průběžně

function isAllowedOrigin(origin) {
    return !!origin && ALLOWED_ORIGINS.includes(origin);
}

function corsHeaders(origin) {
    const allowOrigin = isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
    return {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
    };
}

function jsonResponse(data, origin, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            ...corsHeaders(origin),
            ...extraHeaders,
        },
    });
}

// ----------------------------------------------------------------------------
// Omezení počtu požadavků (rate limiting)
// ----------------------------------------------------------------------------
// 1) Pokud má Worker binding "RATE_LIMITER" (Cloudflare Rate Limiting, nastavuje
//    se v souboru wrangler.toml přes nástroj wrangler), použije se ten: počítá napříč instancemi
//    v rámci datového centra.
// 2) Jinak se počty dotazů vedou v Cache API datového centra (sdílí ji všechny
//    instance Workeru v daném místě, kam míří i dotazy jednoho útočníka). Funguje
//    bez jakéhokoli nastavení; při souběžných dotazech je limit jen přibližný.
// 3) Kdyby Cache API selhala, použije se limit v paměti instance (nejslabší).
const memoryBuckets = new Map();

async function cacheRateLimit(key, limit, windowSec, now = Date.now()) {
    const windowMs = windowSec * 1000;
    const windowId = Math.floor(now / windowMs);
    const cache = caches.default;
    const cacheKey = new Request(`https://cache.internal/ratelimit/${await sha256Hex(key)}/${windowId}`);
    const hit = await cache.match(cacheKey);
    const count = hit ? (parseInt(await hit.text(), 10) || 0) : 0;
    if (count >= limit) {
        return { success: false, retryAfter: Math.max(1, Math.ceil(((windowId + 1) * windowMs - now) / 1000)) };
    }
    await cache.put(cacheKey, new Response(String(count + 1), {
        headers: { 'Cache-Control': `public, max-age=${windowSec}` },
    }));
    return { success: true };
}

function memoryRateLimit(key, limit, windowSec, now = Date.now()) {
    if (memoryBuckets.size > 5000) {
        for (const [k, b] of memoryBuckets) if (b.resetAt <= now) memoryBuckets.delete(k);
        if (memoryBuckets.size > 5000) memoryBuckets.clear();
    }
    let bucket = memoryBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + windowSec * 1000 };
        memoryBuckets.set(key, bucket);
    }
    if (bucket.count >= limit) {
        return { success: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
    }
    bucket.count++;
    return { success: true };
}

async function checkRateLimit(env, route, ip) {
    const cfg = RATE_LIMITS[route];
    if (!cfg) return { success: true };
    const key = `${route}:${ip}`;
    const binding = env && env.RATE_LIMITER;
    if (binding && typeof binding.limit === 'function') {
        try {
            const { success } = await binding.limit({ key });
            return { success, retryAfter: 60 };
        } catch (e) { /* při chybě bindingu použijeme záložní limit níže */ }
    }
    try {
        return await cacheRateLimit(key, cfg.limit, cfg.windowSec);
    } catch (e) {
        return memoryRateLimit(key, cfg.limit, cfg.windowSec);
    }
}

function getClientIp(request) {
    return request.headers.get('CF-Connecting-IP') || 'unknown';
}

async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ----------------------------------------------------------------------------
// /geocode - proxy na Nominatim, s cachováním výsledků na edge síti
// ----------------------------------------------------------------------------
async function handleGeocode(request, origin) {
    const url = new URL(request.url);
    // odstraníme řídicí znaky a nadbytečné mezery
    const q = (url.searchParams.get('q') || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    const langParam = (url.searchParams.get('lang') || 'en').toLowerCase();
    const lang = ALLOWED_LANGS.includes(langParam) ? langParam : 'en';
    const detail = url.searchParams.get('detail') === '1';

    if (!q) {
        return jsonResponse({ error: 'Chybí parametr q (hledaný dotaz).' }, origin, 400);
    }
    if (q.length > MAX_QUERY_LENGTH) {
        return jsonResponse({ error: `Dotaz je příliš dlouhý (max. ${MAX_QUERY_LENGTH} znaků).` }, origin, 400);
    }

    // Cache klíč zahrnuje dotaz i úroveň detailu, aby se nemíchaly výsledky
    const cacheKey = new Request(
        `https://cache.internal/geocode?q=${encodeURIComponent(q)}&lang=${lang}&detail=${detail ? 1 : 0}`
    );
    const cache = caches.default;
    let cached = await cache.match(cacheKey);
    if (cached) {
        const body = await cached.json();
        return jsonResponse(body, origin, 200, { 'X-Cache': 'HIT' });
    }

    let nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1&addressdetails=1&accept-language=${encodeURIComponent(lang)}&email=${encodeURIComponent(NOMINATIM_CONTACT)}`;
    if (detail) {
        nominatimUrl += '&polygon_geojson=1&polygon_threshold=0.005';
    }

    let data;
    try {
        const resp = await fetch(nominatimUrl, {
            headers: {
                // Nominatim vyžaduje identifikující User-Agent (browser fetch to
                // nastavit nedovolí, proto to dřív šlo jen přes cizí CORS proxy -
                // server-side Worker to ale nastavit smí).
                'User-Agent': `UAP-Map-Proxy/1.0 (${NOMINATIM_CONTACT})`,
            },
        });
        if (!resp.ok) {
            return jsonResponse({ error: `Nominatim vrátil chybu ${resp.status}` }, origin, 502);
        }
        data = await resp.json();
    } catch (err) {
        return jsonResponse({ error: 'Geokódovací služba je momentálně nedostupná.' }, origin, 502);
    }

    const responseToCache = jsonResponse(data, origin, 200, {
        'Cache-Control': `public, max-age=${GEOCODE_CACHE_TTL}`,
    });
    // Uložíme kopii do edge cache (nezávisle na tom, co dostane klient)
    try {
        await cache.put(cacheKey, new Response(JSON.stringify(data), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${GEOCODE_CACHE_TTL}` },
        }));
    } catch (e) { /* cachování je jen optimalizace, chyba zde appku nesmí shodit */ }

    return jsonResponse(data, origin, 200, { 'X-Cache': 'MISS' });
}

// ----------------------------------------------------------------------------
// /news - stáhne Google News RSS a rozparsuje ho do stejného tvaru,
// jaký appka dřív dostávala z rss2json.com
// ----------------------------------------------------------------------------
function decodeXmlEntities(str) {
    return String(str)
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .trim();
}

function extractTag(itemXml, tag) {
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const m = itemXml.match(re);
    return m ? decodeXmlEntities(m[1]) : '';
}

function parseGoogleNewsRss(xmlText) {
    const items = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/g;
    let m;
    while ((m = itemRe.exec(xmlText)) !== null) {
        const itemXml = m[1];
        const title = extractTag(itemXml, 'title');
        const link = extractTag(itemXml, 'link');
        const pubDate = extractTag(itemXml, 'pubDate');
        if (title) {
            items.push({ title, link, pubDate });
        }
    }
    return items;
}

// Běžná prohlížečová hlavička - na rozdíl od Nominatim výše (kde se appka
// naopak MUSÍ identifikovat) tady chceme vypadat jako běžný prohlížeč,
// protože zpravodajské RSS zdroje občas blokují požadavky, které vypadají
// jako automatizovaný nástroj z cloudové/datacenter sítě.
const NEWS_FETCH_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/rss+xml, application/xml, text/xml, */*',
    'Accept-Language': 'en-US,en;q=0.9',
};

const GOOGLE_NEWS_URL = 'https://news.google.com/rss/search?q=UFO+sighting&hl=en-US&gl=US&ceid=US:en';
const BING_NEWS_URL = 'https://www.bing.com/news/search?q=UFO+sighting&format=RSS&mkt=en-US';

// Zkusí stáhnout RSS XML z dané adresy. Vrací { ok: true, xmlText } při
// úspěchu, nebo { ok: false, reason } při chybě (nikdy nevyhazuje výjimku).
async function tryFetchRss(url) {
    try {
        const resp = await fetch(url, { headers: NEWS_FETCH_HEADERS });
        if (!resp.ok) {
            return { ok: false, reason: `HTTP ${resp.status}` };
        }
        return { ok: true, xmlText: await resp.text() };
    } catch (err) {
        return { ok: false, reason: 'síťová chyba' };
    }
}

async function handleNews(request, origin) {
    const cacheKey = new Request('https://cache.internal/news');
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
        const body = await cached.json();
        return jsonResponse(body, origin, 200, { 'X-Cache': 'HIT' });
    }

    // Primární zdroj: Google News RSS. Umí vracet 503, když požadavek
    // nevypadá jako běžný prohlížeč/RSS čtečka, nebo když blokuje celý
    // rozsah IP adres cloudových poskytovatelů (včetně Cloudflare Workers) -
    // bez ohledu na hlavičky. Proto appka má i záložní zdroj níže, aby
    // zůstala odolná, i kdyby Google News nebyl dostupný.
    let source = await tryFetchRss(GOOGLE_NEWS_URL);
    let usedFallback = false;

    // Záložní zdroj: Bing News RSS. Použije se, jen když Google News selže.
    if (!source.ok) {
        const bingResult = await tryFetchRss(BING_NEWS_URL);
        if (bingResult.ok) {
            source = bingResult;
            usedFallback = true;
        } else {
            return jsonResponse({
                status: 'error',
                items: [],
                error: `Zpravodajský zdroj je momentálně nedostupný (Google News: ${source.reason}, Bing News: ${bingResult.reason}).`,
            }, origin, 502);
        }
    }

    // Google News i Bing News RSS mají shodnou strukturu <item><title>/<link>/<pubDate>,
    // takže stejný parser funguje pro oba zdroje.
    const items = parseGoogleNewsRss(source.xmlText);

    const result = { status: 'ok', items, source: usedFallback ? 'bing' : 'google' };
    try {
        await cache.put(cacheKey, new Response(JSON.stringify(result), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${NEWS_CACHE_TTL}` },
        }));
    } catch (e) { /* cachování je jen optimalizace */ }

    return jsonResponse(result, origin, 200, { 'X-Cache': 'MISS' });
}

// ----------------------------------------------------------------------------
// /counter - počítadlo návštěv přes Workers KV
// ----------------------------------------------------------------------------
async function handleCounter(request, env, origin) {
    if (!env.COUNTER_KV) {
        return jsonResponse({ error: 'KV úložiště není nastavené (chybí binding COUNTER_KV).' }, origin, 500);
    }
    const noStore = { 'Cache-Control': 'no-store' };
    try {
        const current = parseInt((await env.COUNTER_KV.get('visits')) || '0', 10) || 0;

        // Stejný návštěvník (IP adresa) se během COUNTER_DEDUP_SECONDS započítá jen
        // jednou - opakované načítání stránky nebo skript tak počítadlo nenafoukne
        // a nevyčerpá denní limit zápisů do KV. IP se neukládá, jen její otisk.
        const cache = caches.default;
        const visitorKey = new Request(`https://cache.internal/counter-seen/${await sha256Hex(getClientIp(request))}`);
        let alreadyCounted = false;
        try { alreadyCounted = !!(await cache.match(visitorKey)); } catch (e) { }
        if (alreadyCounted) {
            return jsonResponse({ count: current }, origin, 200, noStore);
        }

        const next = current + 1;
        await env.COUNTER_KV.put('visits', String(next));
        try {
            await cache.put(visitorKey, new Response('1', {
                headers: { 'Cache-Control': `public, max-age=${COUNTER_DEDUP_SECONDS}` },
            }));
        } catch (e) { /* jen optimalizace */ }
        return jsonResponse({ count: next }, origin, 200, noStore);
    } catch (err) {
        return jsonResponse({ error: 'Počítadlo je momentálně nedostupné.' }, origin, 502);
    }
}

// ----------------------------------------------------------------------------
// Hlavní vstupní bod Workeru
// ----------------------------------------------------------------------------
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const origin = request.headers.get('Origin') || '';

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return jsonResponse({ error: 'Metoda není povolena.' }, origin, 405, { 'Allow': 'GET, OPTIONS' });
        }

        const route = { '/geocode': 'geocode', '/news': 'news', '/counter': 'counter' }[url.pathname];

        // Geokódování a počítadlo smí volat jen stránky z ALLOWED_ORIGINS. Prohlížeč
        // hlavičku Origin u těchto dotazů posílá vždy; dotazy bez ní (skripty, curl)
        // nebo z cizích webů se odmítnou, aby Worker nesloužil jako veřejná proxy.
        if ((route === 'geocode' || route === 'counter') && !isAllowedOrigin(origin)) {
            return jsonResponse({ error: 'Přístup odepřen.' }, origin, 403);
        }

        if (route) {
            const rl = await checkRateLimit(env, route, getClientIp(request));
            if (!rl.success) {
                return jsonResponse({ error: 'Příliš mnoho požadavků, zkuste to prosím za chvíli.' }, origin, 429,
                    { 'Retry-After': String(rl.retryAfter || 60) });
            }
        }

        if (route === 'geocode') {
            return handleGeocode(request, origin);
        }
        if (route === 'news') {
            return handleNews(request, origin);
        }
        if (route === 'counter') {
            return handleCounter(request, env, origin);
        }
        if (url.pathname === '/' || url.pathname === '/health') {
            return jsonResponse({ ok: true, service: 'uap-map-proxy', endpoints: ['/geocode', '/news', '/counter'] }, origin);
        }

        return jsonResponse({ error: 'Neznámá cesta.' }, origin, 404);
    },
};
