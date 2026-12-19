/* ============================================================================
 * UAP MAPA - WEB WORKER BADATELSKÝCH NÁSTROJŮ (research_worker.js)
 * ----------------------------------------------------------------------------
 * Těžké výpočty mimo hlavní vlákno stránky, aby mapa během nich nezamrzala.
 * Úlohy:
 *   "sun" = převod místního času na UT a poloha Slunce pro všechna pozorování
 *           najednou (viz sunBatch v research_core.js),
 *   "pip" = které body leží v polygonech (viz pointsInIndex),
 *   "dups" = duplicitní záznamy mezi archivy (viz findDuplicates),
 *   "waves" = vlny hlášení (viz stDbscan a waveSummaries).
 * Číslo verze v adrese držet stejné jako u research_core.js v index.html.
 * ========================================================================== */
importScripts('research_core.js?v=4');

self.onmessage = function (e) {
    const msg = e.data || {};
    try {
        if (msg.task === 'sun') {
            const r = self.RC.sunBatch(msg.input);
            self.postMessage({ ok: true, result: r }, [r.ut.buffer, r.alt.buffer, r.after.buffer, r.method.buffer]);
        } else if (msg.task === 'pip') {
            const r = self.RC.pointsInIndex(msg.input);
            self.postMessage({ ok: true, result: r }, [r.buffer]);
        } else if (msg.task === 'dups') {
            const r = self.RC.findDuplicates(msg.input);
            self.postMessage({ ok: true, result: r }, [r.hidden.buffer, r.kind.buffer, r.group.buffer, r.nArch.buffer, r.mate.buffer]);
        } else if (msg.task === 'waves') {
            const inp = msg.input, W = self.RC.stDbscan(inp.lat, inp.lon, inp.day, inp);
            const r = { labels: W.labels, waves: self.RC.waveSummaries(W, inp.lat, inp.lon, inp.day, inp) };
            self.postMessage({ ok: true, result: r }, [r.labels.buffer]);
        } else {
            self.postMessage({ ok: false, error: 'unknown task' });
        }
    } catch (err) {
        self.postMessage({ ok: false, error: String(err && err.message || err) });
    }
};
