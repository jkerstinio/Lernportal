(function () {
  "use strict";
  const U = (window.UNI = window.UNI || {});
  U.version = "2.1.0";           // steht oben neben dem Namen; bei jedem Hochladen erhöhen (Fehler: letzte Stelle, Neues: mittlere)
  U.faecher = U.faecher || {};   // Fach-Daten je Belegung-ID, z. B. "<modul>@<semester>"
  U.plugins = U.plugins || {};   // Fach-Plugins (Darstellung eigener Lerninhalte)
  U.views = U.views || {};       // Kern-Ansichten
  U.fach = id => U.faecher[id] || (U.faecher[id] = { id, content: {}, glossar: [] });

  const p2 = n => String(n).padStart(2, "0");
  U.esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  U.$ = (s, r) => (r || document).querySelector(s);
  U.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const LS = U.LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    keys() { try { return Object.keys(localStorage); } catch (e) { return []; } }
  };

  const C = (U.calc = {});
  C.iso = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  C.today = () => C.iso(new Date());
  C.date = s => new Date(s.slice(0, 10) + "T00:00:00");
  C.daysTo = s => Math.ceil((C.date(s) - C.date(C.today())) / 864e5);
  C.addDays = (s, n) => { const d = C.date(s); d.setDate(d.getDate() + n); return C.iso(d); };
  C.fmtDate = s => s ? C.date(s).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
  C.fmtDay = s => C.date(s).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  C.fmtTime = s => (s && s.length > 10) ? s.slice(11, 16) + " Uhr" : "";
  C.num = (x, d) => Number(x).toLocaleString("de-DE", { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d });
  C.hm = min => { min = Math.round(min); return Math.floor(min / 60) + ":" + p2(min % 60) + " h"; };
  C.semOf = s => { const y = +s.slice(0, 4), m = +s.slice(5, 7); return m >= 10 ? `WiSe${p2(y % 100)}-${p2((y + 1) % 100)}` : m <= 3 ? `WiSe${p2((y - 1) % 100)}-${p2(y % 100)}` : `SoSe${p2(y % 100)}`; };
  C.semIdx = k => { const m = /^(WiSe|SoSe)(\d\d)/.exec(k || ""); return m ? (2000 + +m[2]) * 2 + (m[1] === "WiSe" ? 1 : 0) : 0; };
  C.semLabel = k => (k || "").replace(/^(WiSe|SoSe)(\d\d)(?:-(\d\d))?$/, (a, t, y, z) => `${t} ${y}${z ? "/" + z : ""}`);
  C.semNr = k => { const ref = (U.belegungen || []).find(b => b.semesterNr); return ref ? ref.semesterNr + C.semIdx(k) - C.semIdx(ref.semester) : null; };
  C.currentSem = () => LS.get("uni:setting:sem") || C.semOf(C.today());
  C.isoWeek = s => {
    const d = C.date(s), t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return [t.getUTCFullYear(), Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)];
  };
  C.weekStart = s => { const d = C.date(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return C.iso(d); };

  C.minutenMap = () => {           // "modul@semester" -> Minuten
    const m = {};
    (U.tagebuch || []).forEach(e => { if (e.modul) { const k = e.modul + "@" + e.semester; m[k] = (m[k] || 0) + (+e.min || 0); } });
    return m;
  };
  C.stunden = (b, mm) => (b.stundenManuell || 0) + ((mm || C.minutenMap())[b.id] || 0) / 60;
  C.credits = () => (U.belegungen || []).filter(b => b.bestanden).reduce((a, b) => a + (b.credits || 0), 0);
  C.schnitt = () => {
    const r = (U.belegungen || []).filter(b => b.bestanden && b.noteRelevant && b.note != null);
    const w = r.reduce((a, b) => a + b.credits, 0);
    return w ? r.reduce((a, b) => a + b.note * b.credits, 0) / w : null;
  };
  C.schnittText = "Notenschnitt";
  C.schnittPO = () => {
    const d = C.schnitt(), n = (U.belegungen || []).filter(b => b.bestanden && b.noteRelevant && b.note != null).length;
    return d == null ? null : { d, t: Math.round(d * 10) / 10, n };
  };
  U.name = () => (U.webcfg || {}).name || "Lernportal";
  U.allgemein = () => (U.webcfg || {}).allgemein || "Allgemein";
  C.stundenGesamt = () => {
    const mm = C.minutenMap();
    return (U.belegungen || []).reduce((a, b) => a + C.stunden(b, mm), 0);
  };
  C.belegung = id => (U.belegungen || []).find(b => b.id === id);
  C.faecherIn = sem => (U.belegungen || []).filter(b => b.semester === sem);
  C.status = b => b.bestanden === true ? "bestanden" : b.angetreten === true ? "nicht bestanden" : C.semIdx(b.semester) < C.semIdx(C.currentSem()) && b.credits ? "nicht angetreten" : "offen";
  C.naechsteKlausur = () => (U.belegungen || []).filter(b => b.klausur && b.klausur.slice(0, 10) >= C.today() && b.angetreten !== true)
    .sort((a, b) => a.klausur.localeCompare(b.klausur));

  C.colorVar = i => `var(--series-${Math.min(i, 7) + 1})`;

  U.nurLokal = (id, k) => id === "fokus" && /^(run|cfg|voll|w|fach)$/.test(k);

  U.kv = ns => {
    const pre = "uni:" + ns + ":";
    const base = () => U.fach(ns).fortschritt || {};
    const get = k => { const v = LS.get(pre + k); return v !== null ? v : (base()[k] !== undefined ? base()[k] : null); };
    const times = () => { try { return JSON.parse(get("__t")) || {}; } catch (e) { return {}; } };
    return {
      get,
      set(k, v) {
        const old = get(k);
        LS.set(pre + k, v);
        if (old !== v && k !== "__t") { const t = times(); t[k] = Date.now(); LS.set(pre + "__t", JSON.stringify(t)); }
        S.schedule("fortschritt:" + ns);
      },
      all() { const o = Object.assign({}, base()); LS.keys().forEach(k => { if (k.startsWith(pre)) o[k.slice(pre.length)] = LS.get(k); }); return o; },
      times
    };
  };

  const COLL = {
    studium: "Ziele: Credits und Credits je Semester.",
    belegungen: "Belegungen = Modul x Semester (Studienverlauf).",
    tagebuch: "Lerntagebuch: ein Eintrag pro Lerneinheit (min = Minuten).",
    selbsttests: "Ergebnisse von Selbsttests.",
    lernwuensche: "Was ich lernen will.",
    aufgaben: "Aufgabentracker (richtig/falsch mit Datum).",
    klausurplanung: "Klausurplanung: Stundenbudget je Abgabeperiode."
  };
  U.COLL = COLL;
  const serColl = name => {
    const d = U[name];
    const body = Array.isArray(d) ? "[\n" + d.map(x => "  " + JSON.stringify(x)).join(",\n") + "\n]" : JSON.stringify(d, null, 1);
    return `// ${COLL[name]}\n// Gespeichert vom Portal (Ordner verbunden).\nwindow.UNI = window.UNI || {};\nwindow.UNI.${name} = ${body};\n`;
  };
  const serFortObj = (id, o) => `// Lernstand (Häkchen, Antworten, Statistik) von ${id}. Wird vom Portal automatisch gespeichert.\nUNI.fach(${JSON.stringify(id)}).fortschritt = ${JSON.stringify(o, null, 1)};\n`;
  const serFort = id => serFortObj(id, U.kv(id).all());

  const idb = () => new Promise((res, rej) => { const r = indexedDB.open("uni-portal", 1); r.onupgradeneeded = () => r.result.createObjectStore("h"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const idbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction("h").objectStore("h").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
  const idbSet = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction("h", "readwrite").objectStore("h").put(v, k); q.onsuccess = () => res(); q.onerror = () => rej(q.error); }); };

  const S = (U.sync = { state: "none", msg: "", pending: new Set(), listeners: [], handle: null, timer: null, last: null });
  S.on = fn => S.listeners.push(fn);
  const emit = () => S.listeners.forEach(f => { try { f(); } catch (e) {} });

  async function writeFile(rel, text) {
    const parts = rel.split("/");
    let d = S.handle;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await w.write(text); await w.close();
  }
  S.init = async () => {
    if (U.web) return U.web.los();   // Web-Version: Google Drive statt Ordner (core/drive.js)
    if (!window.showDirectoryPicker) { S.state = "unsupported"; return emit(); }
    try { S.handle = await idbGet("root"); } catch (e) {}
    if (S.handle) {
      try { S.state = (await S.handle.queryPermission({ mode: "readwrite" })) === "granted" ? "ready" : "needs"; } catch (e) { S.state = "none"; }
    }
    emit();
    if (S.state === "ready") { await S.flush(); S.abgleich(); }
  };
  S.connect = async neu => {
    try {
      if (!neu && S.handle && S.state === "needs") {
        if ((await S.handle.requestPermission({ mode: "readwrite" })) !== "granted") return false;
      } else {
        const h = await window.showDirectoryPicker({ id: "uni-portal", mode: "readwrite" });
        let istPortal = true; try { await h.getDirectoryHandle("core"); } catch (e) { istPortal = false; }
        if (!istPortal && !confirm("In „" + h.name + "“ liegt kein Lernportal.\nTrotzdem dorthin speichern? Dann landen data/ und faecher/ in diesem Ordner.")) return false;
        const wechsel = !S.handle || !(await S.handle.isSameEntry(h).catch(() => false));
        S.handle = h; S.msg = "";
        try { await idbSet("root", h); } catch (e) {}
        if (wechsel) {   // neuer Ordner: alle Sammlungen und alle Lernstände schreiben
          Object.keys(COLL).forEach(n => { if (U[n] != null) S.pending.add("coll:" + n); });
          Object.keys(U.faecher || {}).forEach(id => { if (Object.keys(U.kv(id).all()).length) S.pending.add("fortschritt:" + id); });
        }
      }
      S.state = "ready"; S.msg = ""; emit();
      await S.flush();
      S.abgleich();   // auch beim gleichen Ordner: alles schreiben, was in der Datei noch fehlt
      return true;
    } catch (e) {
      if (e.name !== "AbortError") { S.msg = "Verbinden fehlgeschlagen: " + e.message; emit(); }
      return false;
    }
  };
  S.schedule = job => {
    S.pending.add(job);
    if (job.startsWith("coll:")) LS.set("uni:draft:" + job.slice(5), JSON.stringify(U[job.slice(5)]));
    emit();
    if (U.web) return U.web.geplant();
    if (S.state === "ready") { clearTimeout(S.timer); S.timer = setTimeout(S.flush, 500); }
  };
  S.flush = async () => {
    if (S.state !== "ready") return;
    clearTimeout(S.timer);
    if (S.busy) { S.again = true; return; }   // nie zwei Schreibläufe zugleich (gleiche Datei zweimal offen)
    S.busy = true;
    try {
      for (const job of Array.from(S.pending)) {
        const i = job.indexOf(":"), kind = job.slice(0, i), arg = job.slice(i + 1);
        try {
          S.pending.delete(job);   // vor dem Schreiben: Änderungen währenddessen planen den Auftrag neu ein
          if (kind === "coll") { await writeFile("data/" + arg + ".js", serColl(arg)); LS.del("uni:draft:" + arg); }
          else { const txt = serFort(arg); await writeFile("faecher/" + arg.replace("@", "_") + "/fortschritt.js", txt); S.stand[arg] = txt; } // Ordner heißen <modul>_<semester>, die Belegungs-ID hat ein @
        } catch (e) { S.pending.add(job); S.state = "error"; S.msg = "Speichern fehlgeschlagen: " + e.message; break; }
      }
      if (S.state === "ready") S.last = new Date();
    } finally { S.busy = false; }
    emit();
    if (S.again) { S.again = false; if (S.pending.size) S.flush(); }
  };
  S.stand = {};
  S.abgleich = () => {
    if (S.state !== "ready") return;
    let neu = false;
    Object.keys(U.faecher || {}).forEach(id => {
      const all = U.kv(id).all();
      if (!Object.keys(all).length) return;
      const datei = S.stand[id] != null ? S.stand[id] : serFortObj(id, U.fach(id).fortschritt || {});
      if (serFortObj(id, all) !== datei && !S.pending.has("fortschritt:" + id)) { S.pending.add("fortschritt:" + id); neu = true; }
    });
    if (neu) { emit(); S.flush(); }
  };
  setInterval(async () => {
    if (S.state === "error" && S.handle) {   // nach einem Fehler: Zugriff noch da? Dann neu versuchen
      try { if ((await S.handle.queryPermission({ mode: "readwrite" })) === "granted") { S.state = "ready"; S.msg = ""; await S.flush(); } } catch (e) {}
    }
    S.abgleich();
  }, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") S.abgleich(); });
  U.save = name => S.schedule("coll:" + name);

  U.boot = () => {
    Object.keys(COLL).forEach(n => {
      const d = LS.get("uni:draft:" + n);
      if (d) { try { U[n] = JSON.parse(d); S.pending.add("coll:" + n); } catch (e) {} }
    });
    U.studium = U.studium || { name: "Studium", creditsZiel: 180, creditsProSemester: 15 };
    ["belegungen", "tagebuch", "selbsttests", "lernwuensche", "aufgaben"].forEach(n => { U[n] = U[n] || []; });
  };

  U.dialog = function (opt) {
    const dlg = document.createElement("dialog");
    dlg.className = "dlg";
    const vals = opt.values || {};
    const id = k => "dlg-" + k;
    const row = f => {
      const v = f.enc ? f.enc(vals[f.k]) : vals[f.k];
      const val = v == null ? "" : v;
      let inp;
      if (f.type === "select") inp = `<select id="${id(f.k)}">${f.options.map(o => `<option value="${U.esc(o.v)}" ${String(o.v) === String(val) ? "selected" : ""}>${U.esc(o.t)}</option>`).join("")}</select>`;
      else if (f.type === "textarea") inp = `<textarea id="${id(f.k)}" rows="3">${U.esc(val)}</textarea>`;
      else if (f.type === "checkbox") inp = `<input id="${id(f.k)}" type="checkbox" ${val ? "checked" : ""}>`;
      else inp = `<input id="${id(f.k)}" type="${f.type || "text"}" ${f.step ? `step="${f.step}"` : ""} ${f.list ? `list="${f.list}"` : ""} value="${U.esc(val)}" ${f.req ? "required" : ""}>`;
      return `<label class="frow"><span>${U.esc(f.label)}</span>${inp}${f.hint ? `<small>${f.hint}</small>` : ""}</label>`;
    };
    dlg.innerHTML = `<form method="dialog"><h3>${U.esc(opt.title)}</h3>${opt.fields.map(row).join("")}
      <div class="dbar">${opt.onDelete ? '<button type="button" class="btn del" value="del">Löschen</button>' : ""}<span style="flex:1"></span>
      <button type="button" class="btn" value="cancel">Abbrechen</button><button type="submit" class="btn primary" value="ok">Speichern</button></div></form>`;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[value="cancel"]').onclick = close;
    const del = dlg.querySelector('[value="del"]');
    if (del) del.onclick = () => { if (confirm("Wirklich löschen?")) { opt.onDelete(); close(); } };
    dlg.querySelector("form").onsubmit = e => {
      e.preventDefault();
      const out = {};
      opt.fields.forEach(f => {
        const el = dlg.querySelector("#" + id(f.k));
        let v = f.type === "checkbox" ? el.checked : el.value;
        if (f.type === "number") v = v === "" ? null : Number(v);
        if (f.dec) v = f.dec(v);
        out[f.k] = v;
      });
      opt.onSave(out); close();
    };
    dlg.addEventListener("cancel", () => dlg.remove());
    dlg.showModal();
  };
})();
