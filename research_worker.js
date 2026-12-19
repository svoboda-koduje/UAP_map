/* ============================================================================
 * UAP MAPA - WEB WORKER BADATELSKÝCH NÁSTROJŮ (research_worker.js)
 * ----------------------------------------------------------------------------
 * Těžké výpočty mimo hlavní vlákno stránky, aby mapa během nich nezamrzala.
 * Úlohy:
 *   "sun" = převod místního času na UT a poloha Slunce pro všechna pozorování
 *           najednou (viz sunBatch v research_core.js),
 *   "pip" = které body leží v polygonech (viz pointsInIndex).
 * Číslo verze v adrese držet stejné jako u research_core.js v index.html.
 * ========================================================================== */
importScripts('research_core.js?v=3');

self.onmessage = function (e) {
    const msg = e.data || {};
    try {
        if (msg.task === 'sun') {
            const r = self.RC.sunBatch(msg.input);
            self.postMessage({ ok: true, result: r }, [r.ut.buffer, r.alt.buffer, r.after.buffer, r.method.buffer]);
        } else if (msg.task === 'pip') {
            const r = self.RC.pointsInIndex(msg.input);
            self.postMessage({ ok: true, result: r }, [r.buffer]);
        } else {
            self.postMessage({ ok: false, error: 'unknown task' });
        }
    } catch (err) {
        self.postMessage({ ok: false, error: String(err && err.message || err) });
    }
};
