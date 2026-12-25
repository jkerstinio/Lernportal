(function (root) {
  "use strict";
  const J = s => { try { return JSON.parse(s); } catch (e) { return null; } };
  const fest = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x)
    ? Object.keys(x).sort().reduce((o, y) => { o[y] = x[y]; return o; }, {}) : x);
  const rund = x => Math.round(x * 10) / 10;

  const zahl = (b, l, f) => b == null ? Math.max(l, f) : Math.max(0, rund(b + (l - b) + (f - b)));

  function tagesdaten(b, l, f) {          // u:d:<Tag> { s, n, ok, sk, nw, ty: { typ: [n, ok, sek] } }
    const o = Object.assign({}, f, l);
    ["s", "n", "ok", "sk", "nw"].forEach(k => { if (l[k] != null || f[k] != null) o[k] = zahl(b ? b[k] || 0 : null, l[k] || 0, f[k] || 0); });
    o.ty = {};
    Object.keys(Object.assign({}, f.ty, l.ty)).sort().forEach(k => {
      const x = (l.ty || {})[k] || [0, 0, 0], y = (f.ty || {})[k] || [0, 0, 0], z = b ? (b.ty || {})[k] || [0, 0, 0] : null;
      o.ty[k] = [0, 1, 2].map(i => zahl(z ? z[i] : null, x[i] || 0, y[i] || 0));
    });
    return o;
  }
  function stufe(b, l, f) {               // u:s:<typ> { b, due, h: [[ok, Sekunden, ms], …] }: Versuche vereinen, Stufe vom letzten Versuch
    const letzter = s => Math.max(0, ...(s.h || []).map(x => x[2] || 0)), neu = letzter(l) >= letzter(f) ? l : f;
    const m = new Map();
    (f.h || []).concat(l.h || []).forEach(x => m.set(String(x[2]), x));
    return Object.assign({}, neu, { h: Array.from(m.values()).sort((x, y) => x[2] - y[2]).slice(-15) });
  }
  function liste(b, l, f, key, beide) {
    const zu = a => { const m = new Map(); (a || []).forEach(e => { let k = key(e), i = 0; while (m.has(k + "#" + i)) i++; m.set(k + "#" + i, e); }); return m; };
    const B = b ? zu(b) : null, L = zu(l), F = zu(f), out = [];
    new Set([...F.keys(), ...L.keys()]).forEach(k => {
      const x = L.get(k), y = F.get(k), z = B && B.get(k);
      if (x && y) { out.push(fest(x) === fest(y) ? y : z && fest(x) === fest(z) ? y : z && fest(y) === fest(z) ? x : beide(z, x, y)); return; }
      const da = x || y;
      if (!z || fest(z) !== fest(da)) out.push(da);
    });
    return out;
  }
  const felder = (b, l, f) => {           // Objekte feldweise; beide geändert: lokal gewinnt
    const o = {};
    Object.keys(Object.assign({}, f, l)).forEach(k => {
      const x = l[k], y = f[k], z = b ? b[k] : undefined;
      const w = fest(x) === fest(y) ? x : b && fest(x) === fest(z) ? y : b && fest(y) === fest(z) ? x : x !== undefined ? x : y;
      if (w !== undefined) o[k] = w;
    });
    return o;
  };
  const sitzungen = (b, l, f) => liste(b, l, f, s => String(s.kt || s.t), (z, x, y) => (x.ed || 0) >= (y.ed || 0) ? x : y).sort((x, y) => x.t - y.t);

  function wert(k, b, l, f, tl, tf) {
    const t = Math.max(tl || 0, tf || 0);
    const zaehler = /^r:.*:(n|ok)$/.test(k), addiert = zaehler || /^u:[dt]:/.test(k);
    if (l === f && !(addiert && b !== null && l !== b && tl !== tf)) return [l, t];   // gleicher Zählerstand zu verschiedener Zeit: beide haben gezählt
    if (l == null) return [f, tf || 0];
    if (f == null) return [l, tl || 0];
    if (b != null && l === b) return [f, tf || 0];
    if (b != null && f === b) return [l, tl || 0];
    const neuer = (tl || 0) !== (tf || 0) ? ((tl || 0) > (tf || 0) ? l : f) : (l > f ? l : f);
    if (zaehler) return [String(zahl(b === null ? null : +b || 0, +l || 0, +f || 0)), t + 1];
    const art = /^u:d:/.test(k) ? tagesdaten : /^u:s:/.test(k) ? stufe : /^f:d:/.test(k) ? sitzungen
      : /^u:t:/.test(k) ? (z, x, y) => ({ ms: zahl(z ? z.ms || 0 : null, x.ms || 0, y.ms || 0), e: Math.max(x.e || 0, y.e || 0) })
      : k === "kal:weg" ? (z, x, y) => Array.from(new Set(y.concat(x))).sort() : null;
    if (art) {
      const L = J(l), F = J(f);
      if (L && F) return [JSON.stringify(art(b === null ? null : b === undefined ? (addiert ? {} : null) : J(b), L, F)), t + 1];
    }
    return [neuer, t];                    // auch bei „zurückgesetzt“ (Wert "null") gegen Daten: die neuere Änderung gilt
  }
  function lernstand(b, l, f) {
    const o = { werte: {}, t: {} };
    Object.keys(Object.assign({}, f.werte, l.werte)).sort().forEach(k => {
      if (k === "__t") return;
      const [v, t] = wert(k, b ? b.werte[k] : null, l.werte[k], f.werte[k], (l.t || {})[k], (f.t || {})[k]);
      o.werte[k] = v; if (t) o.t[k] = t;
    });
    return o;
  }
  const autoKey = e => e.quelle === "anki" || e.quelle === "ueben";
  const sKey = e => e.id != null ? "id:" + e.id : autoKey(e) ? [e.quelle, e.datum, e.modul, e.semester].join("|") : fest(e);
  function sammlung(b, l, f) {
    if (!Array.isArray(l) || !Array.isArray(f)) return felder(b, l || {}, f || {});
    const r = liste(b, l, f, sKey, (z, x, y) => autoKey(x) ? (x.angepasst && !y.angepasst ? x : y.angepasst && !x.angepasst ? y : (x.min || 0) >= (y.min || 0) ? x : y) : felder(z, x, y));
    if (r.length && r.every(e => e.datum)) return r.map((e, i) => [e, i]).sort((a, c) => a[0].datum.localeCompare(c[0].datum) || a[1] - c[1]).map(x => x[0]);
    return r;
  }

  function schritt(ich, zust, lokal, fern, mischen) {
    const z = zust || { n: 0, vor: {} }, vor = Object.assign({}, z.vor);
    const rev = Object.assign({}, fern ? fern.rev : {}), m = rev[ich] || 0;
    const basis = vor[m] != null ? J(vor[m]) : null;
    const d = fern ? mischen(basis, lokal, fern.d) : lokal;
    if (fern) vor[m] = fest(fern.d);
    let n = Math.max(z.n, m), datei = null;
    if (!fern || fest(d) !== fest(fern.d)) { n++; rev[ich] = n; vor[n] = fest(d); datei = fest({ rev, d }); }
    const ks = Object.keys(vor).map(Number).sort((x, y) => x - y);
    ks.slice(0, Math.max(0, ks.length - 3)).forEach(k => { if (k !== m) delete vor[k]; });   // vor[m] bleibt: Basis, bis ein eigener Schreibvorgang ankommt
    return { d, zust: { n, vor }, datei };
  }

  const api = { schritt, lernstand, sammlung, wert, fest };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.UNI.mischen = api;
})(typeof window !== "undefined" ? window : globalThis);
