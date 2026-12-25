(function () {
  "use strict";
  const U = window.UNI, LS = U.LS, esc = U.esc;
  const APP = "uni-portal-lernstand", VERSION = 1;
  const pad = n => String(n).padStart(2, "0");
  const stamp = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes());
  const zeit = iso => { const d = new Date(iso); return isNaN(d) ? "?" : d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); };
  const fachName = id => { const b = (U.belegungen || []).find(x => x.id === id); return b ? b.name : id; };

  function sammeln() {
    const faecher = {};
    Object.keys(U.faecher || {}).forEach(id => {
      const kv = U.kv(id), werte = kv.all(), t = kv.times(), tt = {};
      delete werte.__t;
      const ks = Object.keys(werte).filter(k => { if (U.nurLokal(id, k)) delete werte[k]; return k in werte; });
      if (!ks.length) return;
      ks.forEach(k => { if (t[k]) tt[k] = t[k]; });
      faecher[id] = { werte, t: tt };
    });
    return { app: APP, version: VERSION, gespeichert: new Date().toISOString(), faecher };
  }

  function exportieren() {
    const d = sammeln(), name = "Lernstand_" + stamp(new Date()) + ".json";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: "application/json" }));
    a.download = name; a.click(); URL.revokeObjectURL(a.href);
    LS.set("uni:lernstand:export", d.gespeichert);
    return name;
  }

  function lesen(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { return { fehler: "Das ist keine gültige JSON-Datei." }; }
    if (!d || d.app !== APP || !d.faecher) return { fehler: "Das ist keine Lernstand-Datei dieses Portals." };
    if (d.version !== VERSION) return { fehler: "Die Datei hat Version " + d.version + ", dieses Portal versteht Version " + VERSION + "." };
    return { d };
  }

  function planen(d) {
    return Object.keys(d.faecher).map(id => {
      const f = d.faecher[id], kv = U.kv(id), lt = kv.times(), take = [], r = { id, name: fachName(id), neu: 0, akt: 0, gleich: 0, lokal: 0, konflikt: 0, take };
      Object.keys(f.werte || {}).forEach(k => {
        if (k === "__t" || U.nurLokal(id, k)) return;
        const v = String(f.werte[k]), loc = kv.get(k), tf = +((f.t || {})[k]) || 0, tl = +lt[k] || 0;
        if (loc === null) { take.push([k, v, tf]); r.neu++; }
        else if (loc === v) { r.gleich++; if (tf > tl) take.push([k, v, tf]); }
        else if (tf > tl) { take.push([k, v, tf]); r.akt++; }
        else if (tf < tl) r.lokal++;
        else r.konflikt++;
      });
      return r;
    });
  }

  function anwenden(pl, still) {
    pl.forEach(r => {
      if (!r.take.length) return;
      const kv = U.kv(r.id), pre = "uni:" + r.id + ":", t = kv.times();
      r.take.forEach(([k, v, tf]) => { LS.set(pre + k, v); if (tf) t[k] = tf; });   // direkt schreiben: die Zeit aus der Datei bleibt erhalten
      LS.set(pre + "__t", JSON.stringify(t));
      U.sync.schedule("fortschritt:" + r.id);
    });
    Object.values((U.ueben && U.ueben.byId) || {}).forEach(c => { if (c.tagebuchAlle) c.tagebuchAlle(); });
    LS.set("uni:lernstand:import", new Date().toISOString());
    if (!still) U.rerender();
  }

  function dialog(d, pl) {
    const dlg = document.createElement("dialog");
    dlg.className = "dlg";
    const wirklich = pl.reduce((a, r) => a + r.neu + r.akt, 0);
    const konf = pl.reduce((a, r) => a + r.konflikt, 0);
    const zeilen = pl.map(r => `<tr><td>${esc(r.name)}</td><td class="r">${r.neu}</td><td class="r">${r.akt}</td><td class="r">${r.gleich}</td><td class="r">${r.lokal}</td><td class="r">${r.konflikt}</td></tr>`).join("");
    dlg.innerHTML = `<form method="dialog"><h3>Lernstand importieren</h3>
      <p class="meta">Datei vom ${esc(zeit(d.gespeichert))} Uhr. Es wird zusammengeführt, nichts wird gelöscht: Je Wert gewinnt die neuere Änderung.</p>
      <table class="tbl narrow"><tr><th>Fach</th><th>neu</th><th>aktualisiert</th><th>gleich</th><th>hier neuer</th><th>Konflikt</th></tr>${zeilen}</table>
      <p class="meta">„Hier neuer“ bleibt unverändert. ${konf ? `Bei ${konf} Werten unterscheiden sich beide Stände ohne Zeitangabe (z. B. erster Abgleich); sie bleiben so, wie sie hier sind.` : ""} Manuelle Tagebucheinträge und Belegungen werden nicht übertragen. Übungs- und Anki-Zeit schon.</p>
      ${wirklich ? "" : `<div class="box"><span class="t">Nichts zu übernehmen.</span>Der Stand hier ist schon so neu oder neuer.</div>`}
      <div class="dbar"><span style="flex:1"></span><button type="button" class="btn" value="cancel">${wirklich ? "Abbrechen" : "Schließen"}</button>${wirklich ? `<button type="submit" class="btn primary">${wirklich} Werte übernehmen</button>` : ""}</div></form>`;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[value="cancel"]').onclick = close;
    dlg.querySelector("form").onsubmit = e => { e.preventDefault(); anwenden(pl); close(); };
    dlg.addEventListener("cancel", () => dlg.remove());
    dlg.showModal();
  }

  function waehleDatei() {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const r = lesen(String(rd.result));
        if (r.fehler) { alert(r.fehler); return; }
        dialog(r.d, planen(r.d));
      };
      rd.readAsText(f);
    };
    inp.click();
  }

  const CL = { aktiv: false, state: "none", last: null, msg: "" };
  let DB = null, busy = false;
  const gesendet = {};
  const docId = id => id.replace(/[^\w-]/g, "_");
  const melden = () => (U.sync.listeners || []).forEach(f => { try { f(); } catch (e) {} });
  async function dbHolen() {
    if (DB) return DB;
    try { DB = (window.claude && window.claude.use) ? await window.claude.use("db") : null; } catch (e) { DB = null; }
    CL.aktiv = !!DB;
    return DB;
  }
  async function abgleich(still) {
    if (busy) return;
    const db = await dbHolen(); if (!db) return;
    busy = true; CL.state = "busy"; melden();
    try {
      const fremd = { app: APP, version: VERSION, gespeichert: new Date().toISOString(), faecher: {} };
      for (const id of Object.keys(U.faecher || {})) {
        const s = await db.doc("lernstand/" + docId(id)).get();
        if (!s.exists) continue;
        try { fremd.faecher[id] = JSON.parse(s.data().daten); gesendet[id] = s.data().daten; } catch (e) {}
      }
      if (Object.keys(fremd.faecher).length) {
        const pl = planen(fremd);
        if (pl.some(r => r.take.length)) anwenden(pl, still);
      }
      const mein = sammeln();
      for (const id of Object.keys(mein.faecher)) {
        const txt = JSON.stringify(mein.faecher[id]);
        if (txt === gesendet[id]) continue;
        await db.doc("lernstand/" + docId(id)).set({ fach: id, gespeichert: mein.gespeichert, daten: txt });
        gesendet[id] = txt;
      }
      CL.state = "ok"; CL.last = new Date(); CL.msg = "";
    } catch (e) { CL.state = "error"; CL.msg = (e && (e.message || e.code)) || "Fehler"; }
    busy = false; melden();
  }
  function cloudStart() {
    dbHolen().then(db => {
      if (!db) return;
      abgleich(false);
      setInterval(() => { if (!document.hidden) abgleich(true); }, 60000);
      document.addEventListener("visibilitychange", () => abgleich(true));
    });
  }
  window.addEventListener("load", () => setTimeout(cloudStart, 1500));

  U.lernstand = { sammeln, exportieren, lesen, planen, anwenden, waehleDatei, zeit, dialog, cloud: CL, abgleich,
    letzter: () => ({ export: LS.get("uni:lernstand:export"), import: LS.get("uni:lernstand:import") }) };
})();
