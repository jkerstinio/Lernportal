(function () {
  "use strict";
  const U = window.UNI, W = U.web, LS = U.LS;
  if (!W) return;
  const SCOPES = ["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/calendar.events.owned"];
  const API = "https://www.googleapis.com/drive/v3/", UP = "https://www.googleapis.com/upload/drive/v3/files", ORDNER = "application/vnd.google-apps.folder";
  const PAKETE = ["paket_inhalt.json", "paket_anki.json"], TOK = "uni:web:tok";
  const J = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
  Object.assign(W, { state: "start", msg: "", last: null, neu: false });
  const melden = () => { U.sync.listeners.forEach(f => { try { f(); } catch (e) {} }); if (W.onStatus) W.onStatus(); };
  const setze = (s, m) => { W.state = s; W.msg = m || ""; melden(); };

  let ich = LS.get("uni:web:geraet");
  if (!ich) { ich = "g" + Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(16).padStart(2, "0")).join(""); LS.set("uni:web:geraet", ich); }

  let gis = null;
  W.token = () => { const t = J(LS.get(TOK), null); return t && t.e > Date.now() ? t : null; };
  W.gis = () => gis || (gis = new Promise((ok, nein) => {
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = ok; s.onerror = () => { gis = null; s.remove(); nein(new Error("Google-Anmeldung nicht erreichbar. Bist du online?")); };
    document.head.appendChild(s);
  }));
  W.anmelden = async () => {
    if (!W.clientId) throw new Error("Die Google-Client-ID ist noch nicht eingetragen (config.js).");
    await W.gis();
    const hint = LS.get("uni:web:konto");
    await new Promise((ok, nein) => {
      google.accounts.oauth2.initTokenClient({
        client_id: W.clientId, scope: SCOPES.join(" "), ...(hint ? { login_hint: hint, prompt: "" } : {}),
        callback: r => {
          if (r.error) return nein(new Error(r.error_description || r.error));
          LS.set(TOK, JSON.stringify({ t: r.access_token, s: r.scope || "", e: Date.now() + (Number(r.expires_in) - 120) * 1000 })); ok();
        },
        error_callback: e => nein(new Error(e.type === "popup_closed" ? "Anmeldung abgebrochen." : e.type === "popup_failed_to_open" ? "Der Browser hat das Anmeldefenster blockiert." : e.message || e.type))
      }).requestAccessToken();
    });
    if (!W.darf("drive.file")) { LS.del(TOK); throw new Error("Der Zugriff auf Google Drive wurde nicht erlaubt."); }
    if (!hint) try { const u = await (await W.api(API + "about?fields=user(emailAddress)")).json(); if (u.user && u.user.emailAddress) LS.set("uni:web:konto", u.user.emailAddress); } catch (e) {}
  };
  W.darf = s => { const t = W.token(); return !!t && t.s.includes(s); };
  W.verbinden = async () => {
    try { await W.anmelden(); } catch (e) { setze(W.token() ? "error" : "anmelden", e.message); return false; }
    return W.abgleich();
  };
  W.api = async (url, opt = {}) => {
    const t = W.token();
    if (!t) throw Object.assign(new Error("Anmeldung abgelaufen"), { auth: true });
    let r;
    try { r = await fetch(url, { ...opt, headers: { Authorization: "Bearer " + t.t, ...(opt.headers || {}) } }); }
    catch (e) { throw Object.assign(new Error("Keine Verbindung"), { netz: true }); }
    if (r.status === 401) { LS.del(TOK); throw Object.assign(new Error("Anmeldung abgelaufen"), { auth: true }); }
    if (!r.ok) throw Object.assign(new Error("Google " + r.status + ": " + (await r.text()).slice(0, 200)), { status: r.status });
    return r;
  };

  let wurzel = null, dateien = {}, ordner = {};
  const FELDER = "id,name,mimeType,md5Checksum,modifiedTime";
  async function liste(q) {
    const out = []; let pt = "";
    do {
      const r = await (await W.api(API + "files?" + new URLSearchParams({ q: q + " and trashed=false", fields: "nextPageToken,files(" + FELDER + ")", pageSize: "1000", ...(pt ? { pageToken: pt } : {}) }))).json();
      out.push(...r.files); pt = r.nextPageToken;
    } while (pt);
    return out;
  }
  const neuOrdner = async (name, parent, props) => (await (await W.api(API + "files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: ORDNER, ...(parent ? { parents: [parent] } : {}), ...(props ? { appProperties: props } : {}) }) })).json()).id;
  async function oeffnen() {
    if (!wurzel) {
      const f = (await liste("appProperties has { key='uni' and value='root' }")).sort((a, b) => a.id < b.id ? -1 : 1)[0];
      wurzel = f ? f.id : await neuOrdner("Lernportal", null, { uni: "root" });
    }
    const d = {}, o = {};
    (await liste(`'${wurzel}' in parents`)).sort((a, b) => a.id < b.id ? 1 : -1).forEach(f => { (f.mimeType === ORDNER ? o : d)[f.name] = f; });   // bei Dubletten nehmen alle Geräte dieselbe
    dateien = d; ordner = o;
  }
  const lesen = async name => (await W.api(API + "files/" + dateien[name].id + "?alt=media")).text();
  async function schreiben(name, text) {
    const f = dateien[name]; let r;
    if (f) r = await W.api(UP + "/" + f.id + "?uploadType=media&fields=" + FELDER, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: text });
    else {
      const fd = new FormData();
      fd.append("metadata", new Blob([JSON.stringify({ name, parents: [wurzel] })], { type: "application/json" }));
      fd.append("file", new Blob([text], { type: "application/json" }));
      r = await W.api(UP + "?uploadType=multipart&fields=" + FELDER, { method: "POST", body: fd });
    }
    return (dateien[name] = await r.json());
  }
  async function sichern() {
    const tag = U.calc.today(); if (LS.get("uni:web:sicherung") === tag) return;
    const b = ordner.backups ? ordner.backups.id : (ordner.backups = { id: await neuOrdner("backups", wurzel) }).id;
    const tage = (await liste(`'${b}' in parents`)).filter(f => f.mimeType === ORDNER);
    if (!tage.some(t => t.name === tag)) {
      const ziel = await neuOrdner(tag, b);
      for (const f of Object.values(dateien)) if (!PAKETE.includes(f.name)) await W.api(API + "files/" + f.id + "/copy?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, parents: [ziel] }) });
      for (const alt of tage.sort((x, y) => x.name.localeCompare(y.name)).slice(0, Math.max(0, tage.length - 29))) await W.api(API + "files/" + alt.id, { method: "DELETE" });
    }
    LS.set("uni:web:sicherung", tag);
  }

  const idb = () => new Promise((ok, nein) => { const r = indexedDB.open("uni-portal-web", 1); r.onupgradeneeded = () => r.result.createObjectStore("p"); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
  const idbTue = async (art, f) => { const db = await idb(); return new Promise((ok, nein) => { const t = db.transaction("p", art), q = f(t.objectStore("p")); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); nein(t.error); }; }); };
  W.pakete = async () => {
    const ps = (await Promise.all(PAKETE.map(n => idbTue("readonly", s => s.get(n))))).filter(Boolean);
    return ps.length === PAKETE.length ? ps.flatMap(p => p.dateien).sort((a, b) => a.i - b.i) : null;
  };
  async function paketeLaden() {
    for (const n of PAKETE) {
      const f = dateien[n];
      if (!f) throw new Error("In Google Drive fehlen die Lerninhalte (" + n + "). Am PC einmal tools/drive_sync.py push starten.");
      const da = await idbTue("readonly", s => s.get(n));
      if (da && da.md5 === f.md5Checksum) continue;
      const p = JSON.parse(await lesen(n)); p.md5 = f.md5Checksum;
      await idbTue("readwrite", s => s.put(p, n));
      if (W.gestartet) W.neu = true;
    }
  }

  const M = U.mischen, zKey = n => "uni:sync:" + n;
  const kurz = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length; };
  function quellen() {
    const q = Object.keys(U.faecher).map(id => ({
      name: "lernstand_" + id.replace("@", "_") + ".json", mischen: M.lernstand, job: "fortschritt:" + id,
      leer: d => !Object.keys(d.werte).length,
      hol: () => { const kv = U.kv(id), werte = kv.all(), t = kv.times(); delete werte.__t;
        Object.keys(werte).forEach(k => { if (U.nurLokal(id, k)) { delete werte[k]; delete t[k]; } }); return { werte, t }; },
      setz(d) {
        const pre = "uni:" + id + ":", kv = U.kv(id); let n = 0;
        Object.keys(d.werte).forEach(k => { if (kv.get(k) !== d.werte[k]) { if (!LS.set(pre + k, d.werte[k])) throw new Error("Der Browser-Speicher ist voll."); n++; } });
        LS.set(pre + "__t", JSON.stringify(d.t));
        return n;
      }
    }));
    Object.keys(U.COLL).forEach(c => q.push({
      name: "daten_" + c + ".json", mischen: M.sammlung, job: "coll:" + c, leer: d => d == null || !Object.keys(d).length,
      hol: () => J(LS.get("uni:draft:" + c), null),           // null: auf diesem Gerät noch nie geladen
      setz(d) { const neu = JSON.stringify(d); if (LS.get("uni:draft:" + c) === neu) return 0; if (!LS.set("uni:draft:" + c, neu)) throw new Error("Der Browser-Speicher ist voll."); U[c] = d; return 1; }
    }));
    return q;
  }
  async function eine(q) {
    const f = dateien[q.name], z = J(LS.get(zKey(q.name)), null);
    let lokal = q.hol();
    if (!f && (lokal == null || q.leer(lokal))) return 0;
    if (f && z && z.md5 === f.md5Checksum && lokal != null && z.lok === kurz(M.fest(lokal))) return 0;
    const fern = f ? JSON.parse(await lesen(q.name)) : null;
    if (fern && (!fern.rev || fern.d == null)) throw new Error(q.name + " in Drive ist beschädigt.");
    U.sync.pending.delete(q.job);
    lokal = q.hol();
    if (lokal == null) lokal = fern.d;
    const r = M.schritt(ich, z, lokal, fern, q.mischen);
    const neu = q.setz(r.d), merken = md5 => { if (!LS.set(zKey(q.name), JSON.stringify({ ...r.zust, lok: kurz(M.fest(r.d)), md5 }))) throw new Error("Der Browser-Speicher ist voll."); };
    merken(r.datei ? null : f.md5Checksum);
    if (r.datei) { await sichern(); merken((await schreiben(q.name, r.datei)).md5Checksum); }
    return neu;
  }
  let laeuft = null, nochmal = false, timer = null;
  W.abgleich = () => {
    if (laeuft) { nochmal = true; return laeuft; }
    laeuft = (async () => {
      if (!W.token()) { setze("anmelden", W.msg); return false; }
      setze("busy");
      try {
        let neu = 0;
        await oeffnen();
        await paketeLaden();
        if (W.gestartet || W.erstes) for (const q of quellen()) neu += await eine(q);
        if (W.gestartet && U.kalender) neu += await U.kalender.abgleich();
        W.last = new Date(); LS.set("uni:web:last", W.last.toISOString());
        setze("ok");
        if (neu && W.gestartet) W.zeichnen();
        return true;
      } catch (e) {
        setze(e.auth ? "anmelden" : e.netz ? "offline" : "error", e.auth || e.netz ? "" : e.message);
        return false;
      }
    })();
    laeuft.finally(() => { laeuft = null; if (nochmal) { nochmal = false; W.geplant(); } });
    return laeuft;
  };
  W.zeichnen = () => {
    const a = document.activeElement, tippt = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (tippt || document.querySelector("dialog[open]") || /\/rechnen/.test(location.hash)) U.refreshNav(); else U.rerender();
  };
  W.geplant = () => { clearTimeout(timer); timer = setTimeout(W.abgleich, 6000); };
  W.los = () => {
    W.gestartet = true;
    W.abgleich();
    setInterval(() => { if (!document.hidden && W.token()) W.abgleich(); else if (!W.token() && W.state !== "anmelden") setze("anmelden"); }, 60000);
    document.addEventListener("visibilitychange", () => { if (W.token()) W.abgleich(); });
    window.addEventListener("online", () => { if (W.token()) W.abgleich(); });
  };
  W.abmelden = () => {
    const t = W.token(); if (t && window.google && google.accounts) google.accounts.oauth2.revoke(t.t, () => {});
    LS.del(TOK); LS.del("uni:web:konto"); setze("anmelden");
  };
  W.geraetLeeren = async () => {
    W.abmelden(); LS.keys().filter(k => k.startsWith("uni:")).forEach(LS.del);
    await new Promise(ok => { const r = indexedDB.deleteDatabase("uni-portal-web"); r.onsuccess = r.onerror = r.onblocked = ok; });
    location.hash = ""; location.reload();
  };

  W.text = () => {
    const zuletzt = W.last || (LS.get("uni:web:last") ? new Date(LS.get("uni:web:last")) : null);
    const z = zuletzt ? "Zuletzt " + zuletzt.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Noch nie abgeglichen";
    return {
      start: ["Startet …", z, "ok"], busy: ["Gleicht ab …", z, "ok"], ok: ["Abgeglichen", z, "ok"], offline: ["Offline", "Alles wird auf dem Gerät gespeichert. " + z, "warn"],
      anmelden: ["Mit Google verbinden", W.msg || "Änderungen bleiben bis dahin auf dem Gerät. " + z, "warn"], error: ["Abgleich fehlgeschlagen", W.msg, "err"]
    }[W.state];
  };
  W.syncHtml = () => {
    const [t, sub, cls] = W.text();
    return { cls, html: `<div class="srow"><span class="sdot"></span><div class="stxt"><b>${U.esc(t)}</b><span>${U.esc(sub)}</span></div></div><div class="sbtns">` +
      `<button class="btn sm" type="button" data-web="${W.state === "anmelden" ? "verbinden" : "abgleich"}">${W.state === "anmelden" ? "Verbinden" : "Jetzt abgleichen"}</button>${W.neu ? `<button class="btn sm primary" type="button" data-web="neu">Neue Inhalte laden</button>` : ""}<a class="btn sm" href="#/einstellungen">Einstellungen</a></div>` };
  };
  W.panel = () => {
    const [t, sub, cls] = W.text();
    return `<section class="panel"><div class="ph"><h3>${U.icon("folder", 18)}Google Drive</h3><span class="badge ${cls === "ok" ? "ja" : "nein"}">${U.esc(t)}</span></div>
      <p>Lernstand, Tagebuch und Lerninhalte liegen in deinem Google Drive im Ordner „Lernportal“. Ohne Netz wird auf dem Gerät gespeichert und später zusammengeführt.</p>
      <p class="meta">${U.esc(sub)}</p><div class="fc-cta"><button class="btn primary" type="button" data-web="verbinden">Neu anmelden und abgleichen</button><button class="btn" type="button" data-web="leeren">Dieses Gerät leeren …</button></div></section>` + (U.kalender ? U.kalender.panel() : "");
  };
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-web]"); if (!b) return;
    const a = b.dataset.web;
    if (a === "verbinden") { b.disabled = true; await W.verbinden(); b.disabled = false; }
    else if (a === "abgleich") W.abgleich();
    else if (a === "neu") location.reload();
    else if (a === "leeren" && confirm("Alle Portal-Daten von diesem Gerät entfernen? Noch nicht abgeglichene Änderungen gehen verloren. Google Drive bleibt unverändert.")) W.geraetLeeren();
  });
})();
