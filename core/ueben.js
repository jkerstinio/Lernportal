(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc;
  const GRENZE = 60e3, HINWEIS = 45e3, LANG = 300e3, KURZ_LANG = 120e3, HERZ = 60e3;
  const STUFEN = [0, 1, 2, 4, 7, 14, 30];            // nur für alte Einträge: Abstand in Tagen je früherer Stufe
  const FAKTOR = 2.5, FAKTOR_MIN = 1.3, REIF = 21, NOCHMAL = 10 * 60e3;
  const ZIELE = [10, 15, 20, 30, 45, 60];
  const clock = { now: () => Date.now() };

  const lerntag = t => C.iso(new Date(t - 4 * 3600e3));           // Der Tag beginnt um 4 Uhr, wie bei Anki
  const dayStart = t => new Date(lerntag(t) + "T04:00:00").getTime();
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const lang = d => !!d && (/selbsttest/.test(d.id || "") || ["automat", "tabelle", "luecken", "cyk"].indexOf(d.typ) >= 0);
  const median = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const dm = s => s.slice(8, 10) + "." + s.slice(5, 7) + ".";
  function inText(due, now) {
    const d = due - now;
    if (d <= 0) return "jetzt";
    if (d < 3600e3) return "in " + Math.max(1, Math.round(d / 60e3)) + " Min";
    const days = Math.round((dayStart(due) - dayStart(now)) / 864e5);
    return days <= 0 ? "heute später" : days === 1 ? "morgen" : "in " + days + " Tagen";
  }
  const RUECKSTAND = 30;   // ab mehr fälligen Typen haben Wiederholungen Vorrang
  const dueFrom = (now, tage) => tage === 0 ? now + NOCHMAL : dayStart(now) + tage * 864e5;
  const tageText = n => n + (n === 1 ? " Tag" : " Tage");
  function plan(ivl, f, art, her) {
    if (art === "falsch") return { ivl: 0, f: ivl ? Math.max(FAKTOR_MIN, f - 0.2) : f };
    if (!ivl) return { ivl: 1, f };
    if (her < ivl) return { ivl: art === "gut" ? Math.max(ivl, Math.round(her * f)) : ivl, f };
    const schwer = Math.max(ivl + 1, Math.round(ivl * 1.2));
    if (art === "langsam") return { ivl: schwer, f: Math.max(FAKTOR_MIN, f - 0.15) };
    return { ivl: Math.max(schwer + 1, Math.round((ivl + (her - ivl) / 2) * f)), f };
  }

  function make(opt) {
    const store = opt.store, id = opt.id, types = () => opt.types() || [];
    const T = { attached: false, paused: false, on: false, last: 0, active: 0, flushed: 0, limit: GRENZE, ext: false, hint: false, iv: null, hb: 0, t0: 0, recent: [], mode: false, cb: null, pill: null };
    const ctl = { T, mode: false };

    const J = k => { try { return JSON.parse(store.get(k)); } catch (e) { return null; } };
    const put = (k, v) => store.set(k, JSON.stringify(v));
    const cfg = () => Object.assign({ ziel: 20, fokus: null }, J("u:cfg") || {});
    const dayRec = d => Object.assign({ s: 0, n: 0, ok: 0, sk: 0, nw: 0, ty: {} }, J("u:d:" + d) || {});
    const allDays = () => Object.keys(store.all()).filter(k => k.startsWith("u:d:")).map(k => k.slice(4)).sort();
    function state(d, jetzt) {
      const s = J("u:s:" + d.id);
      if (s) return Object.assign({}, s, { ivl: s.ivl == null ? STUFEN[s.b] || 0 : s.ivl, f: s.f || FAKTOR, h: s.h || [] });
      const n = (+store.get("r:" + d.id + ":n") || 0) - (jetzt ? 1 : 0), ok = (+store.get("r:" + d.id + ":ok") || 0) - (jetzt && jetzt.ok ? 1 : 0);
      if (n <= 0) return null;                       // Alter Stand nur aus der Statistik: grob einordnen, sofort fällig
      const q = ok / n;
      return { ivl: q >= 0.95 ? 2 : q >= 0.75 ? 1 : 0, f: FAKTOR, due: 0, h: [], seeded: true };
    }
    function faelligAb(d, now, tage) {
      const due = dueFrom(now, tage), b = C.belegung(id), k = b && b.klausur;
      if (!k || !tage) return due;
      let z = 0; for (const c of d.id) z = (z * 31 + c.charCodeAt(0)) % 9973;
      const grenze = new Date(C.addDays(k.slice(0, 10), -1 - z % 7) + "T04:00:00").getTime();
      return grenze > dayStart(now) && due > grenze ? grenze : due;
    }
    const lektionen = () => Array.from(new Set(types().map(d => d.lektion))).sort((a, b) => a - b);
    function fokus() {
      const c = cfg(), ls = lektionen();
      if (c.fokus && ls.includes(c.fokus)) return c.fokus;
      return ls[ls.length - 1] || 1;
    }

    function tagebuch(day) {
      const b = C.belegung(id); if (!b) return;
      const rec = dayRec(day), min = Math.round(rec.s / 6) / 10;
      if (min <= 0) return;
      const was = rec.n ? "Aufgaben üben: " + rec.n + (rec.n === 1 ? " Aufgabe" : " Aufgaben") : "Aufgaben üben";
      const ex = U.tagebuch.find(e => e.quelle === "ueben" && e.datum === day && e.modul === b.modul && e.semester === b.semester);
      if (!ex) U.tagebuch.push({ datum: day, modul: b.modul, semester: b.semester, min, was, quelle: "ueben" });
      else if (!ex.angepasst && (ex.min !== min || ex.was !== was)) { ex.min = min; ex.was = was; }
      else return;                                   // von Hand geändert (angepasst) oder nichts neu: nicht anfassen
      U.save("tagebuch");
    }
    function flush() {
      const delta = T.active - T.flushed;
      const day = lerntag(T.last || clock.now());
      if (delta > 0) { const r = dayRec(day); r.s = Math.round((r.s + delta / 1000) * 10) / 10; put("u:d:" + day, r); T.flushed = T.active; }
      tagebuch(day);
    }

    function start(now) {
      T.auto = false; T.msg = ""; if (!T.sess) T.sess = { t: now, act0: T.active }; T.on = true; T.last = now; T.hb = now; T.limit = GRENZE; T.ext = false; T.hint = false;
      if (!T.iv) T.iv = setInterval(tick, 1000);
    }
    function stop() {
      if (!T.on) return;
      const gap = clock.now() - T.last;
      T.active += Math.min(gap, T.limit);            // die Wartezeit bis zum Stopp zählt mit (höchstens bis zur Grenze)
      T.end = T.last + Math.min(gap, T.limit);
      T.on = false; T.hint = false;
      flush();
      clearInterval(T.iv); T.iv = null;
      paint(); paintKpis(); paintZeit();
    }
    function activity(e) {
      if (!T.attached || T.paused) return;
      if (e && e.target && e.target.closest && e.target.closest("#uzeit")) return;   // Klicks auf die Uhren-Knöpfe steuern selbst (sonst zeichnet pointerdown das Feld neu und der Klick geht verloren)           // in der Pause startet nur „Weiter“ die Zeit wieder
      if (trackerLaeuft()) return;                   // läuft die letzte Tätigkeit im Tracker, zählt Üben nicht mit (sonst doppelt)
      const now = clock.now();
      if (T.on && now - T.last > T.limit) stop();   // war eigentlich schon abgelaufen (z. B. Rechner schlief)
      const neu = !T.on;
      if (!T.on) start(now); else T.active += Math.min(now - T.last, T.limit);
      T.last = now; T.limit = GRENZE; T.ext = false; T.hint = false;
      paint(); if (neu) paintZeit();
    }
    function tick() {
      if (!T.on) return;
      const now = clock.now(), gap = now - T.last;
      if (gap > T.limit) return stop();
      if (gap > HINWEIS && !T.ext && !T.hint) T.hint = true;
      if (now - T.hb >= HERZ) { flush(); T.hb = now; }
      paint();
    }
    ctl._tick = tick; ctl._activity = activity;
    ctl.taskStart = () => { T.t0 = T.active; };
    ctl.taskSek = () => Math.max(0, (T.active - T.t0) / 1000);
    const togglePause = () => {
      if (T.paused) { T.paused = false; activity(); }
      else if (T.on || T.auto) { stop(); T.auto = false; T.paused = true; paint(); }
    };
    const uebernommen = day => J("u:t:" + day) || { ms: 0, e: 0 };
    const offenMs = () => Math.max(0, heuteMs() - uebernommen(lerntag(clock.now())).ms);
    function ersterStart(day, nach, bis) {
      let m = Infinity;
      Object.keys(store.all()).forEach(k => {
        if (!k.startsWith("u:s:")) return;
        const s = J(k);
        if (s && s.h) s.h.forEach(h => { if (h[2] && h[2] > (nach || 0) && (!bis || h[2] <= bis) && lerntag(h[2]) === day) m = Math.min(m, h[2] - h[1] * 1000); });
      });
      return isFinite(m) ? m : 0;
    }
    const startVon = (day, vorE, e, ms) => {
      const t0 = ersterStart(day, vorE, e) || vorE || (e - ms);
      return Math.max(vorE || 0, Math.min(t0, e - ms));
    };
    function startReparieren() {
      const fk = U.kv("fokus");
      Object.keys(fk.all()).filter(k => k.startsWith("f:d:")).forEach(k => {
        let l; try { l = JSON.parse(fk.get(k)) || []; } catch (e) { return; }
        let neu = false;
        l.forEach(s => {
          if (s.src !== "ueben" || s.f !== id || s.kt || s.n == null) return;
          const t = startVon(k.slice(4), s.t, s.e, s.n);
          if (t > s.t + 60e3) { s.kt = s.t; s.t = t; neu = true; }
        });
        if (neu) fk.set(k, JSON.stringify(l.sort((x, y) => x.t - y.t)));
      });
    }
    try { startReparieren(); } catch (e) {}   // läuft beim Laden von fach.js, beide fortschritt.js sind dann schon geladen, die Seite noch nicht gezeichnet
    const beenden = () => {
      stop(); T.paused = false; T.auto = false;
      const now = clock.now(), day = lerntag(now), vor = uebernommen(day), ms = offenMs();
      if (ms >= 5e3 && U.fokus && U.fokus.addSession) {
        const e = Math.max(T.end || 0, now - 1000), t = startVon(day, vor.e, e, ms);
        U.fokus.addSession({ t, e, f: id, w: "Aufgaben üben", p: [], n: Math.round(ms), src: "ueben" });
        put("u:t:" + day, { ms: vor.ms + Math.round(ms), e });
        T.msg = mmss(ms) + " ins Tracken übernommen.";
      } else T.msg = "Nichts Neues zum Übernehmen.";
      paint();
    };
    const nochDa = () => { T.ext = true; T.limit = LANG; T.hint = false; paint(); };
    const weg = () => { if (T.on) { stop(); T.auto = true; paint(); } };
    const zurueck = () => { if (!T.auto) return; T.auto = false; if (T.attached && !T.paused && !document.hidden) { start(clock.now()); paint(); } else paint(); };

    function heuteMs() {
      const now = clock.now(), r = dayRec(lerntag(now));
      return r.s * 1000 + (T.active - T.flushed) + (T.on ? Math.min(now - T.last, T.limit) : 0);
    }
    function paint() {
      const el = T.pill; if (!el || !el.querySelector(".upt")) return;
      const ms = heuteMs(), ziel = cfg().ziel;
      ["on", "hint", "pause", "paused"].forEach(c => el.classList.remove(c));
      (T.paused ? ["pause", "paused"] : T.on ? [T.hint ? "hint" : "on"] : ["pause"]).forEach(c => el.classList.add(c));
      el.querySelector(".upt").textContent = mmss(offenMs());   // Uhr = noch nicht ins Tracken übernommene Zeit (nach dem Übernehmen wieder 0:00)
      el.querySelector("#ubarfill").style.width = Math.min(100, ms / (ziel * 600)) + "%";
      el.querySelector("#ubartxt").textContent = "heute " + Math.floor(ms / 60e3) + " von " + ziel + " Min" + (ms >= ziel * 60e3 ? " ✓" : "");
      el.querySelector(".upmsg").textContent = T.paused ? "Pause: Die Zeit läuft nicht."
        : T.auto ? "Pausiert, weil du das Fenster verlassen hast. Läuft von selbst weiter."
        : T.msg && !T.on ? T.msg
        : T.hint ? "Noch da? Gleich stoppt die Zeit."
        : T.on ? (T.ext ? "Zeit läuft (Denkpause bis 5 Min)" : "Zeit läuft")
        : (T.active || T.flushed || ms ? "Gestoppt. Eine Eingabe startet sie wieder." : "Die Zeit startet mit deiner ersten Eingabe.");
      el.querySelector(".upja").hidden = !T.hint;
      const ue = el.querySelector(".uende"), om = offenMs(); ue.disabled = om < 5e3; ue.textContent = "✓ " + mmss(om) + " ins Tracken übernehmen";
      el.querySelectorAll(".upause").forEach(b => { b.textContent = T.paused ? "Weiter" : "Pause"; b.disabled = !(T.on || T.paused || T.auto); });
    }
    function queue() {
      const now = clock.now(), P = types().filter(d => d.lektion <= fokus());
      const due = [], neu = [], spaeter = [];
      P.forEach(d => { const s = state(d); if (!s) neu.push({ d }); else if (s.due <= now) due.push({ d, s }); else spaeter.push({ d, s }); });
      due.sort((a, b) => a.s.due - b.s.due); spaeter.sort((a, b) => a.s.due - b.s.due);
      return { due, neu, spaeter, alle: P.length };
    }
    const counts = () => { const q = queue(); return { due: q.due.length, neu: q.neu.length, spaeter: q.spaeter.length, alle: q.alle }; };
    function streak() {
      const days = new Set(allDays().filter(d => dayRec(d).s > 0 || dayRec(d).n > 0)), t = lerntag(clock.now());
      let n = 0, d = days.has(t) ? t : C.addDays(t, -1);
      while (days.has(d)) { n++; d = C.addDays(d, -1); }
      return { n, heute: days.has(t) };
    }
    function weakList() {
      const weak = [];
      types().forEach(d => {
        const s = state(d); if (!s || s.seeded || s.h.length < 2) return;
        const h = s.h.slice(-10), fehler = h.filter(x => x[0] === 0).length / h.length;
        const oks = h.filter(x => x[0] === 1).map(x => x[1]), med = median(oks), slow = oks.length && !lang(d) ? oks.filter(x => x > Math.max(2 * med, 45)).length / oks.length : 0;
        const score = fehler * 3 + (s.ivl <= 1 ? 1 : 0) + slow;
        if (score >= 1) weak.push({ d, s, h, fehler, med, score });
      });
      return weak.sort((a, b) => b.score - a.score);
    }
    const qcls = f => (f <= 0.05 ? "gruen" : f <= 0.25 ? "orange" : "rot");
    function tilesHtml() {
      const t = lerntag(clock.now()), r = dayRec(t), st = streak();
      const tage7 = allDays().filter(d => d >= C.addDays(t, -6));
      const n7 = tage7.reduce((a, d) => a + dayRec(d).n, 0), sk7 = tage7.reduce((a, d) => a + dayRec(d).sk, 0);
      return `<div class="tile"><div class="tn">${r.n}</div><div class="tl">Aufgaben heute</div></div>
        <div class="tile"><div class="tn">${r.n ? Math.round(100 * r.ok / r.n) + " %" : "–"}</div><div class="tl">im ersten Versuch richtig</div></div>
        <div class="tile"><div class="tn">${r.n ? mmss(r.sk / r.n * 1000) : "–"}</div><div class="tl">Ø Zeit je Aufgabe${n7 ? "<br>7 Tage: " + mmss(sk7 / n7 * 1000) : ""}</div></div>
        <div class="tile"><div class="tn">${st.n}</div><div class="tl">${st.n === 1 ? "Tag" : "Tage"} in Folge${st.heute ? "" : "<br>heute noch nicht"}</div></div>`;
    }
    function ankiFest() {
      let A = null; try { A = U.fach(id).anki; } catch (e) {}
      if (!A || !A.karten) return "";
      const ks = Object.values(A.karten).filter(k => !k.pausiert), c = zaehle(ks, kartenKlasse);
      const KA = [["Neu", "var(--line)"], ["Lernt", "#c4b5fd"], ["Jung (< 21 Tage)", "#8b5cf6"], ["Reif (ab 21 Tagen)", "#4c1d95"]], n = ks.length || 1;
      const st = (A.stand || "").replace(/^(\d+)-(\d+)-(\d+) (.*)$/, "$3.$2. $4");
      return `<section class="rcard" style="grid-column:1/-1"><h3>Anki: Wie fest sitzen die Karten?<span class="cnt">${ks.length} Karten · Stand ${esc(st)} (Sync: tools/anki_sync.bat)</span></h3>
        <div style="display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--line);margin:4px 0 8px">${c.map((v, i) => v ? `<i style="width:${100 * v / n}%;background:${KA[i][1]}" title="${KA[i][0]}: ${v}"></i>` : "").join("")}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px 22px;font-size:0.82rem">${KA.map((k, i) => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${k[1]};margin-right:6px"></i>${k[0]}: <strong>${c[i]}</strong></span>`).join("")}</div>
        ${verlaufHtml(ankiVerlauf(A.verlauf || []), KA, "reif", "Oben kommt Grau dazu, wenn neue Karten angelegt werden. Pausierte Karten zählen nicht.")}</section>`;
    }
    const zaehle = (liste, klasse) => { const c = [0, 0, 0, 0]; liste.forEach(x => { c[klasse(x)]++; }); return c; };
    const kartenKlasse = k => k.typ === 0 ? 0 : k.typ === 1 || k.typ === 3 ? 1 : k.ivl >= REIF ? 3 : 2;
    function ankiVerlauf(z) {
      const heute = lerntag(clock.now()), mind = C.addDays(heute, -13), out = []; if (!z.length) return out;
      const m = new Map(z.map(x => [x[0], x.slice(1)])), vor = C.addDays(z[0][0], -1); let c = [0, 0, 0, 0];
      for (let tag = vor < mind ? vor : mind; tag <= heute; tag = C.addDays(tag, 1)) { c = m.get(tag) || c; out.push({ tag, c: c.slice(), neu: m.has(tag) }); }
      return out;
    }
    ctl.stand = function (A) {
      const je = (liste, l, klasse) => { const o = {}; liste.forEach(x => { const n = l(x) || 0; (o[n] = o[n] || []).push(x); }); Object.keys(o).forEach(n => { o[n] = zaehle(o[n], klasse); }); return o; };
      const ks = A && A.karten ? Object.values(A.karten).filter(k => !k.pausiert) : [];
      return { aufgaben: je(types(), d => d.lektion, ctl.klasse), karten: je(ks, k => k.l, kartenKlasse), kartenStand: ks.length ? A.stand || "" : "" };
    };
    function railInner() {
      const q = queue();
      const show = q.due.map(x => ({ d: x.d, l: "fällig", cls: "faellig" })).concat(q.neu.map(x => ({ d: x.d, l: "neu", cls: "neu" }))).slice(0, 7);
      const rest = q.due.length + q.neu.length - show.length;
      const queueHtml = show.length
        ? `<ul class="rq">${show.map(x => `<li><button type="button" class="rq-item" data-start="${esc(x.d.id)}" title="Diesen Typ gezielt üben"><span class="rq-t">${esc(x.d.titel)}</span><span class="rq-m"><span class="rq-l ${x.cls}">${x.l}</span></span></button></li>`).join("")}</ul>${rest > 0 ? `<p class="meta" style="margin:6px 2px 0">+ ${rest} weitere</p>` : ""}`
        : `<p class="meta">Gerade ist nichts fällig. „Geführt“ zieht dann Wiederholungen vor.</p>`;
      const weak = weakList().slice(0, 3);
      const weakHtml = weak.length
        ? `<ul class="rq">${weak.map(w => `<li><button type="button" class="rq-item" data-start="${esc(w.d.id)}" title="Diesen Typ gezielt üben"><span class="rq-t">${esc(w.d.titel)}</span><span class="rq-m"><span class="rq-l q-${qcls(w.fehler)}">${Math.round(100 * (1 - w.fehler))} % richtig</span><span class="meta">${w.med ? "Ø " + mmss(w.med * 1000) : ""}</span></span></button></li>`).join("")}</ul><a class="rlink" href="#uanalyse" data-scroll="uanalyse">Alle ansehen</a>`
        : `<p class="meta">Noch nichts auffällig. Ab 2 Versuchen je Typ wird ausgewertet.</p>`;
      const wieder = q.due.filter(x => { const l = x.s.h[x.s.h.length - 1]; return l && l[0] === 0; }).length, faellig = q.due.length - wieder;
      const zahl = (n, l, col) => `<div style="text-align:center;flex:1"><div style="font-size:1.9rem;font-weight:700;color:${col};font-variant-numeric:tabular-nums">${n}</div><div class="meta">${l}</div></div>`;
      return `<section class="rcard"><h3>Noch offen<span class="cnt">bis Lektion ${fokus()}</span></h3><div style="display:flex;gap:8px;padding:6px 0">${zahl(q.neu.length, "Neu", "#3b82f6")}${zahl(wieder, "Wieder", "#dc2626")}${zahl(faellig, "Fällig", "#16a34a")}</div></section>
        <section class="rcard"><h3>Heute</h3><div class="tiles">${tilesHtml()}</div></section>`;
    }
    ctl.railHtml = () => `<aside class="urail" id="urail" aria-label="Überblick">${railInner()}</aside>`;
    function countsInner() {
      const q = queue(), wieder = q.due.filter(x => { const l = x.s.h[x.s.h.length - 1]; return l && l[0] === 0; }).length;
      return `<span class="uc neu" title="Neue Aufgabentypen">${q.neu.length}</span><span class="uc wieder" title="Zuletzt falsch, kommen bald wieder">${wieder}</span><span class="uc faellig" title="Zur Wiederholung fällig">${q.due.length - wieder}</span>`;
    }
    function paintRail() {
      if (!T.attached) return;                      // sonst schreibt ein anderes Fach seine Zahlen in die Leiste
      const el = document.getElementById("urail"); if (el) el.innerHTML = railInner();
      const c = document.getElementById("ucounts"); if (c) c.innerHTML = countsInner();
    }
    function paintKpis() { paintRail(); }

    const trackerLaeuft = () => !!(U.fokus && U.fokus.status && U.fokus.status().z === "laeuft");
    function zeitInner() {
      const F = U.fokus, st = F && F.status ? F.status() : { z: "aus" }, minT = ms => ms > 0 && ms < 60e3 ? "< 1 Min" : F && F.minTxt ? F.minTxt(ms) : Math.floor(ms / 60e3) + " Min";
      const knopf = (cls, an, was) => `<button type="button" class="ib uz-knopf ${cls}${an ? "" : " an"}" title="${an ? was + " pausieren" : was + " starten (pausiert das andere)"}" aria-label="${an ? "Pause" : "Start"}">${an ? "❚❚" : "▶"}</button>`;
      const uz = T.paused ? "pause" : T.on ? "laeuft" : "aus";
      const om = offenMs(), frisch = T.okAt && Date.now() - T.okAt < 6000;
      const ueben = `<span class="uz-feld" title="${T.paused ? "Üben pausiert" : T.on ? "Übungszeit läuft" : "Bereit: die Übungszeit startet mit deiner ersten Eingabe"} (noch nicht ins Tracken übernommen; heute insgesamt ${minT(heuteMs())})"><i class="lamp" data-z="${uz}"></i><span class="uz-w">Üben</span><b>${minT(om)}</b>${knopf("uz-ueben", !T.paused, "Üben")}`
        + (frisch ? `<span class="uz-ok">✓ ${esc(T.okTxt)} im Tracken</span>` : `<button type="button" class="btn uz-fertig" ${om < 5e3 ? "disabled" : ""} title="Üben abschließen: ${minT(om)} als Sitzung „Aufgaben üben“ ins Tracken übernehmen">✓ Ins Tracken</button>`) + `</span>`;
      const l = F && F.letzte ? F.letzte() : null;
      if (!l) return ueben;
      const kurz = l.w.length > 28 ? l.w.slice(0, 27) + "…" : l.w, tz = st.z;
      const tracker = `<span class="uz-feld" title="${esc(l.w)} (Tracker)"><i class="lamp" data-z="${tz}"></i><span class="uz-w">${esc(kurz)}</span>${st.ms != null ? `<b>${minT(st.ms)}</b>` : ""}${knopf("uz-tracker", tz === "laeuft", "„" + esc(l.w) + "“")}</span>`;
      return ueben + `<span class="uz-trenn" aria-hidden="true"></span>` + tracker;
    }
    function paintZeit() {
      if (!T.attached) return;
      const el = document.getElementById("uzeit"); if (el) el.innerHTML = zeitInner();
    }
    ctl.paintZeit = paintZeit;
    function zeitKlick(e) {
      if (e.target.closest(".uz-fertig")) {
        const om = offenMs(); beenden(); T.paused = true;
        if (T.msg && !/^Nichts/.test(T.msg)) { T.okAt = Date.now(); T.okTxt = om < 60e3 ? "< 1 Min" : U.fokus.minTxt(om); setTimeout(paintZeit, 6100); }
        paint(); paintZeit(); return;
      }
      const b = e.target.closest(".uz-knopf"); if (!b) return;
      if (b.classList.contains("uz-ueben")) {
        if (!T.paused) { stop(); T.auto = false; T.paused = true; }                              // Üben pausieren
        else { T.paused = false; if (trackerLaeuft()) U.fokus.aktion("pause"); activity(); }      // Üben starten, Tracker pausieren
      } else {
        if (trackerLaeuft()) U.fokus.aktion("pause");                                              // Tätigkeit pausieren
        else { stop(); T.auto = false; T.paused = true; U.fokus.zurueck(true); }                  // Tätigkeit fortsetzen, Üben pausieren
      }
      paint(); paintZeit();
    }
    ctl.sessionHtml = function () {
      const ls = lektionen(), f = fokus();
      return `<header class="usession" id="usession">
        <h1 class="us-title">Aufgaben üben</h1>
        <div class="seg" id="useg" role="group" aria-label="Modus"><button type="button" data-m="plan" class="${ctl.mode ? "on" : ""}" title="Das Portal wählt die nächste Aufgabe: fällig, schwach oder neu">Geführt</button><button type="button" data-m="gezielt" class="${ctl.mode ? "" : "on"}" title="Lektion und Aufgabentyp selbst wählen">Gezielt</button></div>
        <div class="ucounts" id="ucounts" aria-label="Neu, Wieder, Fällig">${countsInner()}</div>
        <div class="uzeit" id="uzeit" aria-live="polite">${zeitInner()}</div>
        <span class="us-actions"><a class="btn" href="#/f/${esc(id)}/lernstand" title="Wie fest sitzt der Stoff, alle Aufgabentypen, wo es hakt">Lernstand</a>
          <details class="umenu"><summary class="btn" title="Einstellungen" aria-label="Einstellungen">⚙</summary><div class="umenu-body">
            <label>Aufgaben bis Lektion <select class="status" id="ufokus">${ls.map(l => `<option value="${l}" ${l === f ? "selected" : ""}>${l}</option>`).join("")}</select></label>
            <button type="button" class="btn del" id="ureset" title="Übungsdaten löschen (mit Rückfrage)">Zurücksetzen…</button></div></details></span></header>`;
    };
    ctl.wirePanel = function (cb) {
      T.cb = cb;
      const q = s => document.querySelector(s);
      document.querySelectorAll("#useg button").forEach(b => b.addEventListener("click", () => { ctl.setMode(b.dataset.m === "plan"); if (cb.modus) cb.modus(b.dataset.m); }));
      q("#ureset").addEventListener("click", () => { q(".umenu").open = false; ctl.zuruecksetzen(); });
      q("#uzeit").addEventListener("click", zeitKlick);
      q("#ufokus").addEventListener("change", e => { const c = cfg(); c.fokus = +e.target.value; put("u:cfg", c); paintRail(); if (ctl.mode && cb.next) cb.next(); });
    };
    ctl.setMode = on => { ctl.mode = !!on; document.querySelectorAll("#useg button").forEach(b => b.classList.toggle("on", (b.dataset.m === "plan") === ctl.mode)); };
    ctl.paintRail = paintRail;


    ctl.pick = function () {
      const now = clock.now(), P = types().filter(d => d.lektion <= fokus());
      if (!P.length) return null;
      const due = [], neu = [], spaeter = [];
      P.forEach(d => { const s = state(d); if (!s) neu.push({ d }); else if (s.due <= now) due.push({ d, s }); else spaeter.push({ d, s }); });
      const ex = new Set(T.recent.slice(-2));
      const frisch = l => { const f = l.filter(x => !ex.has(x.d.id)); return f.length ? f : l; };
      const rec = dayRec(lerntag(now));
      const stau = due.length > RUECKSTAND ? (rec.n + 1 >= 4 * (rec.nw + 1) ? 1 : 0) : 0.5;
      const pNeu = !neu.length ? 0 : !due.length ? 1 : rec.nw >= 12 ? 0.15 : stau;
      let x, grund;
      if (Math.random() < pNeu) {
        const L = frisch(neu), top = Math.max(...L.map(y => y.d.lektion)), w = L.map(y => (y.d.lektion === top ? 3 : 1));   // neue Typen bevorzugt aus der aktuellen Lektion
        let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
        while (i < L.length - 1 && (r -= w[i]) > 0) i++;
        x = L[i]; grund = "neu";
      }
      else if (due.length) {
        const L = frisch(due), w = L.map(y => 1 + Math.min(10, (now - y.s.due) / 864e5) * 0.6 + (y.s.ivl === 0 ? 2 : 0));
        let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
        while (i < L.length - 1 && (r -= w[i]) > 0) i++;
        x = L[i]; const last = x.s.h[x.s.h.length - 1];
        grund = last && last[0] === 0 && x.s.due - last[2] < 20 * 60e3 ? "nach einem Fehler" : "fällig";
      } else if (spaeter.length) { x = frisch(spaeter).sort((a, b) => a.s.due - b.s.due)[0]; grund = "vorgezogen (heute ist sonst nichts fällig)"; }
      else { x = P.map(d => ({ d }))[Math.floor(Math.random() * P.length)]; grund = "Wiederholung"; }
      T.recent.push(x.d.id); if (T.recent.length > 6) T.recent.shift();
      return { def: x.d, grund };
    };

    function wertung(def, h, ok, sek) {
      const oks = h.filter(x => x[0] === 1).map(x => x[1]);
      const med = oks.length >= 3 ? median(oks) : (def.typ === "automat" ? 240 : 90);
      return { med, art: !ok ? "falsch" : !lang(def) && sek > Math.max(2 * med, 45) ? "langsam" : "gut" };
    }
    ctl.attempt = function (def, res) {
      const now = clock.now(), day = lerntag(now), sek = res.sek == null ? ctl.taskSek() : res.sek;
      const alt = state(def, res), s = alt || { ivl: 0, f: FAKTOR, due: 0, h: [] };
      const { art, med } = wertung(def, s.h, res.ok, sek);
      const letzter = s.h.length ? s.h[s.h.length - 1][2] : 0, her = letzter ? Math.max(0, Math.round((dayStart(now) - dayStart(letzter)) / 864e5)) : s.ivl;
      const p = plan(s.ivl, s.f, art, her);
      s.ivl = p.ivl; s.f = Math.round(p.f * 100) / 100; s.due = faelligAb(def, now, s.ivl);
      const text = art === "falsch" ? "Kommt in 10 Minuten wieder, nach der nächsten richtigen Antwort dann morgen."
        : (art === "langsam" ? "Richtig, aber langsam (" + mmss(sek * 1000) + ", üblich " + mmss(med * 1000) + "). Abstand " : "Richtig. Abstand ") + tageText(s.ivl) + ", wieder " + inText(s.due, now) + (s.due < dueFrom(now, s.ivl) ? " (vor der Klausur noch einmal)" : "") + ".";
      s.h = (s.h || []).concat([[res.ok ? 1 : 0, Math.round(sek), now]]).slice(-15);
      put("u:s:" + def.id, { ivl: s.ivl, f: s.f, due: s.due, h: s.h });
      const r = dayRec(day);
      r.n++; if (res.ok) r.ok++; r.sk = Math.round((r.sk + sek) * 10) / 10;
      if (!alt) r.nw++;
      const y = r.ty[def.id] || [0, 0, 0]; r.ty[def.id] = [y[0] + 1, y[1] + (res.ok ? 1 : 0), Math.round(y[2] + sek)];
      put("u:d:" + day, r);
      tagebuch(day); paintKpis();
      return { art, text, sek };
    };

    ctl.versuche = function (d) {
      const n = +store.get("r:" + d.id + ":n") || 0, ok = +store.get("r:" + d.id + ":ok") || 0;
      return { n, ok, quote: n ? ok / n : null };
    };
    ctl.info = function (d) {
      const s = state(d), now = clock.now();
      if (!s) return { neu: true, label: "neu", cls: "" };
      const oks = s.h.filter(x => x[0] === 1).map(x => x[1]), med = oks.length ? median(oks) : null;
      const faellig = s.due <= now;
      return { ivl: s.ivl, kl: ctl.klasse(d), med, label: faellig ? "fällig" : inText(s.due, now), cls: faellig ? "faellig" : "", due: s.due, h: s.h };
    };
    const klasseVon = ivl => ivl < 1 ? 1 : ivl < REIF ? 2 : 3;
    ctl.klasse = d => { const s = state(d); return s ? klasseVon(s.ivl) : 0; };
    ctl.verlauf = function (typen) {
      const heute = lerntag(clock.now()), proTyp = {}, wechsel = {}, c = [0, 0, 0, 0];
      allDays().forEach(tag => { const ty = dayRec(tag).ty; Object.keys(ty).forEach(k => { (proTyp[k] = proTyp[k] || []).push([tag, ty[k][0], ty[k][1]]); }); });
      typen.forEach(d => {
        const s = state(d); if (!s) { c[0]++; return; }
        if (!s.h.length) { c[klasseVon(s.ivl)]++; return; }
        const erst = lerntag(s.h[0][2]), tage = proTyp[d.id] || [], v = [];
        tage.filter(x => x[0] < erst).forEach(([tag, n, ok]) => { const t0 = new Date(tag + "T12:00:00").getTime(); for (let i = 0; i < n; i++) v.push([i >= n - ok ? 1 : 0, 0, t0 + i]); });
        s.h.forEach(x => v.push(x));
        const summe = i => tage.reduce((a, x) => a + x[i], 0), vorN = ctl.versuche(d).n - Math.max(summe(1), v.length), q = vorN > 0 ? (ctl.versuche(d).ok - summe(2)) / vorN : 0;
        let ivl = vorN > 0 ? (q >= 0.95 ? 2 : q >= 0.75 ? 1 : 0) : 0, f = FAKTOR, kl = vorN > 0 ? klasseVon(ivl) : 0; c[kl]++;
        v.forEach((x, i) => {
          const h = v.slice(Math.max(0, i - 15), i), her = i ? Math.max(0, Math.round((dayStart(x[2]) - dayStart(v[i - 1][2])) / 864e5)) : ivl;
          const p = plan(ivl, f, wertung(d, h, x[0] === 1, x[1]).art, her); ivl = p.ivl; f = p.f;
          const neu = klasseVon(i === v.length - 1 ? s.ivl : ivl);
          if (neu !== kl) { let tag = lerntag(x[2]); if (tag > heute) tag = heute; (wechsel[tag] = wechsel[tag] || []).push([kl, neu]); kl = neu; }
        });
      });
      const erster = Object.keys(wechsel).sort()[0], mind = C.addDays(heute, -13), out = [];
      let tag = erster && C.addDays(erster, -1) < mind ? C.addDays(erster, -1) : mind;
      for (; tag <= heute; tag = C.addDays(tag, 1)) { (wechsel[tag] || []).forEach(([a, b]) => { c[a]--; c[b]++; }); out.push({ tag, c: c.slice(), neu: !!wechsel[tag] }); }
      return out;
    };
    ctl.sicherheit = d => { const s = state(d); return s ? 0.25 + 0.75 * Math.min(1, s.ivl / REIF) : 0; };
    const finger = () => matchMedia("(pointer: coarse)").matches, schmal = () => matchMedia("(max-width: 860px)").matches;
    const hin = el => window.scrollTo({ top: Math.max(0, window.scrollY + el.getBoundingClientRect().top - 12), behavior: "smooth" });
    ctl.fokusFeld = el => { if (el && !finger()) el.focus({ preventScroll: true }); };
    ctl.felder = root => {
      root.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]), textarea').forEach(x => { x.setAttribute("autocapitalize", "none"); x.setAttribute("autocorrect", "off"); x.spellcheck = false; });
      if (schmal() && root.getBoundingClientRect().top < 0) hin(root);
    };
    ctl.zeigeErgebnis = () => {
      const el = document.getElementById("rres"); if (!el || !el.firstElementChild || !schmal()) return;
      if (finger() && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) document.activeElement.blur();
      const r = el.getBoundingClientRect(); if (r.top < 0 || Math.min(r.bottom, r.top + 160) > innerHeight - 130) hin(el);
    };
    ctl.art = function (d) {
      const s = state(d); if (!s) return "neu";
      if (s.due > clock.now()) return "wdh";
      const l = s.h[s.h.length - 1]; return l && l[0] === 0 ? "wieder" : "faellig";
    };
    ctl.mmss = s => mmss(s * 1000);
    ctl.tagebuchAlle = () => allDays().forEach(tagebuch);   // nach einem Import: Tagebucheinträge aus den Tagesdaten nachziehen
    ctl.summary = () => Object.assign(counts(), { ms: heuteMs(), ziel: cfg().ziel });

    function verlaufHtml(V, KL, fertig, hinweis) {
      const summe = t => t.c.reduce((a, b) => a + b, 0), N = Math.max(0, ...V.map(summe)); if (!N || V.length < 8 || !V.some(x => x.neu)) return "";
      const seite = document.querySelector("main"), W = Math.max(320, Math.min(1760, ((seite && seite.clientWidth) || 1500) - (schmal() ? 64 : 110))), eng = W < 600,   // etwa 1:1 zur Karte, damit die Schrift lesbar bleibt
        H = eng ? 210 : 250, m = { l: eng ? 30 : 38, r: 8, t: 8, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b, bw = iw / V.length;
      const y = v => m.t + ih - v / N * ih, x = i => m.l + i * bw, r1 = v => Math.round(v * 10) / 10, step = U.charts.scale(N).step;
      let g = "", unten = V.map(() => 0);
      [3, 2, 1, 0].forEach(k => {
        const oben = V.map((t, i) => unten[i] + t.c[k]); let p = "";
        oben.forEach((o, i) => { p += `${i ? "L" : "M"}${r1(x(i))} ${r1(y(o))}L${r1(x(i + 1))} ${r1(y(o))}`; });
        for (let i = V.length - 1; i >= 0; i--) p += `L${r1(x(i + 1))} ${r1(y(unten[i]))}L${r1(x(i))} ${r1(y(unten[i]))}`;
        if (V.some(t => t.c[k])) g += `<path d="${p}Z" style="fill:${KL[k][1]}"/>`;
        unten = oben;
      });
      for (let v = 0; v <= N; v += step) g += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${r1(y(v))}" y2="${r1(y(v))}" style="opacity:.45"/><text class="ax" x="${m.l - 6}" y="${r1(y(v)) + 4}" text-anchor="end">${v}</text>`;
      const jede = Math.ceil(V.length / (eng ? 6 : 14));
      V.forEach((t, i) => {
        if ((V.length - 1 - i) % jede === 0 && x(i) + bw / 2 > m.l + 14) g += `<text class="ax" x="${r1(Math.min(x(i) + bw / 2, W - 18))}" y="${H - 6}" text-anchor="middle">${dm(t.tag)}</text>`;
        const tip = `<strong>${esc(C.fmtDay(t.tag))}</strong><br>` + [3, 2, 1, 0].map(k => `<span style="color:var(--muted)">${esc(KL[k][0])}</span> ${t.c[k]}`).join("<br>");
        g += `<rect class="vtag" x="${r1(x(i))}" y="${m.t}" width="${r1(bw)}" height="${ih}" data-tip="${esc(tip)}"/>`;
      });
      const fest = t => t.c[2] + t.c[3], jetzt = V[V.length - 1], vor = V[V.length - 8], diff = fest(jetzt) - fest(vor);
      const rows = V.filter(t => t.neu).reverse().map(t => [C.fmtDate(t.tag), t.c[0], t.c[1], t.c[2], t.c[3]]);
      return `<h3 style="margin-top:22px">Verlauf<span class="cnt">Jung oder ${fertig}: ${fest(jetzt)} von ${summe(jetzt)} (${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${Math.abs(diff)} in 7 Tagen)</span></h3>
        <div class="chart"><svg viewBox="0 0 ${W} ${H}"${eng ? ' style="max-width:560px;min-width:0"' : ""} role="img" aria-label="Verlauf: neu, lernt, jung, ${fertig}">${g}</svg></div>
        <p class="meta">Je mehr Violett und je dunkler, desto fester. ${hinweis}</p>
        ${U.charts.tableView(["Datum"].concat(KL.map(k => k[0])), rows)}`;
    }
    ctl.analyseHtml = function () {
      const CH = U.charts, t = lerntag(clock.now());
      const days = Array.from({ length: 14 }, (_, i) => C.addDays(t, -13 + i));
      const colsM = days.map(d => ({ label: dm(d), tipTitle: C.fmtDay(d), parts: [{ name: "Minuten", color: "var(--series-3)", v: dayRec(d).s / 60 }] }));
      const colsN = days.map(d => { const r = dayRec(d); return { label: dm(d), tipTitle: C.fmtDay(d), parts: [{ name: "Erster Versuch richtig", color: "var(--series-1)", v: r.ok }, { name: "Nicht richtig", color: "var(--series-2)", v: r.n - r.ok }] }; });
      const rows = days.slice().reverse().map(d => { const r = dayRec(d); return [C.fmtDate(d), C.num(r.s / 60, 1), r.n, r.n ? Math.round(100 * r.ok / r.n) + " %" : "", r.n ? mmss(r.sk / r.n * 1000) : ""]; });
      const weak = weakList();
      const weakRows = weak.slice(0, 10).map(w => `<tr class="klick" data-start="${esc(w.d.id)}" tabindex="0" title="Diesen Typ gezielt üben"><td class="c">${w.d.lektion}</td><td>${esc(w.d.titel)}</td><td class="c">${w.h.length}</td><td class="c q-${qcls(w.fehler)}">${Math.round(100 * (1 - w.fehler))} %</td><td class="c">${w.med ? mmss(w.med * 1000) : "–"}</td><td class="c">${w.s.ivl ? tageText(w.s.ivl) : "lernt"}</td><td class="c">${esc(ctl.info(w.d).label)}</td></tr>`).join("");
      const any = allDays().some(d => dayRec(d).n > 0);
      const now0 = clock.now(), P = types().filter(d => d.lektion <= fokus());
      const KL = [["Neu (nie geübt)", "var(--line)"], ["Lernt (unter 1 Tag)", "#c4b5fd"], ["Jung (< 21 Tage)", "#8b5cf6"], ["Sitzt (ab 21 Tagen)", "#4c1d95"]];   // Violett-Verlauf: eigene Farben, nicht die von Neu/Wieder/Fällig
      const cnt = L => { const c = [0, 0, 0, 0]; L.forEach(d => { c[ctl.klasse(d)]++; }); return c; };
      const bar = c => { const n = c.reduce((a, b) => a + b, 0) || 1; return `<div style="display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--line)">${c.map((v, i) => v ? `<i style="width:${100 * v / n}%;background:${KL[i][1]}" title="${KL[i][0]}: ${v}"></i>` : "").join("")}</div>`; };
      const lekN = Array.from(new Set(P.map(d => d.lektion))).sort((a, b) => a - b);
      const gesamt = cnt(P);
      const festHtml = `<div class="rcard"><h3>Wie fest sitzt der Stoff?<span class="cnt">${P.length} Aufgabentypen bis Lektion ${fokus()}</span></h3>
        ${CH.legend(KL.map((k, i) => ({ name: k[0] + ": " + gesamt[i], color: k[1] })))}
        <div style="margin:8px 0 14px">${bar(gesamt)}</div>
        ${lekN.map(n => { const L = P.filter(d => d.lektion === n); return `<div style="display:grid;grid-template-columns:90px 1fr 120px;gap:12px;align-items:center;margin:6px 0"><span class="meta">Lektion ${n}</span>${bar(cnt(L))}<span class="meta">${cnt(L)[3]} von ${L.length} sitzen</span></div>`; }).join("")}
        <p class="meta">Ein Typ „sitzt“, wenn sein Abstand mindestens 21 Tage beträgt, genau wie eine reife Karte in Anki. Immer richtig heißt: etwa an Tag 0, 1, 4, 12 und 32, dann sitzt er.</p>
        ${verlaufHtml(ctl.verlauf(P), KL, "sitzt", "Gezählt sind alle heute freigeschalteten Typen, nachgerechnet aus deinen Versuchen.")}</div>`;
      const d0 = dayStart(now0), prog = Array.from({ length: 7 }, (_, i) => ({ label: i === 0 ? "heute" : i === 1 ? "morgen" : dm(C.addDays(t, i)), tipTitle: i === 0 ? "heute (mit Überfälligem)" : C.fmtDay(C.addDays(t, i)),
        parts: [{ name: "Typen fällig", color: "var(--series-3)", v: P.filter(d => { const s = state(d); return s && (i === 0 ? s.due < d0 + 864e5 : s.due >= d0 + i * 864e5 && s.due < d0 + (i + 1) * 864e5); }).length }] }));
      const progHtml = `<div class="rcard"><h3>Was kommt in den nächsten 7 Tagen?<span class="cnt">fällige Aufgabentypen (+ ${gesamt[0]} neue)</span></h3><div class="chart">${CH.stacked(prog, 760, 180, "Typen", v => String(Math.round(v)))}</div></div>`;
      return `<section class="uanalyse" id="uanalyse"><h2>Auswertung</h2>
        ${any ? "" : `<p class="meta">Noch keine Daten. Nach den ersten Aufgaben erscheint hier dein Verlauf.</p>`}
        ${festHtml}${ankiFest()}
        <div class="rcard uhakt"><h3>Wo es hakt</h3>${weak.length ? `<table class="tbl uhtab"><tr><th class="c">Lektion</th><th>Aufgabentyp</th><th class="c">Versuche</th><th class="c">Richtig (zuletzt)</th><th class="c">Ø Zeit</th><th class="c">Abstand</th><th class="c">Wieder</th></tr>${weakRows}</table>
          <p class="meta">Typen mit vielen Fehlern, kurzem Abstand oder auffällig langer Zeit (letzte 10 Versuche). Sie kommen im Modus „Geführt“ häufiger. Klick auf eine Zeile übt den Typ.</p>` : `<p class="meta">Noch nichts auffällig oder zu wenige Versuche. Ab 2 Versuchen je Typ wird ausgewertet.</p>`}</div>
        ${progHtml}
        <div class="rcard"><h3>Übungszeit pro Tag (14 Tage)</h3><div class="chart">${CH.stacked(colsM, 760, 200, "Min", v => C.num(v, 1))}</div></div>
        <div class="rcard uvoll"><h3>Aufgaben pro Tag (14 Tage)</h3>${CH.legend([{ name: "Erster Versuch richtig", color: "var(--series-1)" }, { name: "Nicht richtig", color: "var(--series-2)" }])}<div class="chart">${CH.stacked(colsN, 760, 200, "Aufgaben", v => String(Math.round(v)))}</div>
          ${CH.tableView(["Datum", "Minuten", "Aufgaben", "Erster Versuch richtig", "Ø Zeit pro Aufgabe"], rows)}</div>
        <details class="rcard rhow"><summary>So wählt „Geführt“ die nächste Aufgabe</summary>
          <p>Der Plan rechnet wie Anki, nur ohne Tasten. Jeder Aufgabentyp hat einen Abstand in Tagen und einen Faktor (Start 2,5). <strong>Richtig</strong> (erster Versuch, ohne Lösung) = „Gut“: Abstand × Faktor, also etwa 1, 3, 8, 20, 50 Tage. <strong>Richtig, aber mehr als doppelt so lange wie üblich</strong> (mindestens 45 s) = „Schwer“: Abstand × 1,2, der Faktor sinkt etwas. Bei langen Aufgaben (Selbsttests, Zeichnen, Tabellen, Lückentexte) zählt die Zeit nicht. <strong>Falsch oder Lösung angesehen</strong> = „Nochmal“: in 10 Minuten wieder, nach der nächsten richtigen Antwort am nächsten Tag; der Faktor sinkt.</p>
          <p>Übst du einen Typ vor seinem Termin, wächst der Abstand nur, wenn seit dem letzten Mal genug Zeit vergangen ist. Mehrmals am selben Tag richtig macht ihn also nicht „fester“. Steht ein Klausurtermin fest, springt kein Termin über die letzte Woche davor: Dort kommt jeder geübte Typ noch einmal dran.</p>
          <p>Gezogen werden zuerst fällige Typen (überfällige und schwache häufiger), dazwischen neue Typen, bevorzugt aus der aktuellen Lektion. Der Typ von eben und der davor kommen nicht direkt wieder. Alte Ergebnisse aus der Statistik werden beim ersten Mal grob in einen Abstand übersetzt.</p>
          <p>Die Übungszeit wird im Hintergrund gemessen (für den Wiederholungsplan und den Kalender), angezeigt wird sie beim Üben nicht. Sie zählt ab deiner ersten Eingabe und stoppt nach 60 Sekunden ohne Klick, Taste, Mausbewegung oder Mausrad. Verlässt du den Tab oder das Fenster, pausiert sie sofort und läuft bei deiner Rückkehr von selbst weiter.</p></details></section>`;
    };


    function loeschen(umfang) {
      const heute = lerntag(clock.now());
      const nullen = k => { const v = store.get(k); if (v !== null && v !== "null") store.set(k, "null"); };   // "null" = leer; die Zeit wird mit gesetzt, der Import überträgt das Löschen
      if (umfang === "heute") nullen("u:d:" + heute);
      else {
        allDays().forEach(d => nullen("u:d:" + d));
        types().forEach(d => { nullen("u:s:" + d.id); if (store.get("r:" + d.id + ":n") !== null) { store.set("r:" + d.id + ":n", "0"); store.set("r:" + d.id + ":ok", "0"); } });
      }
      const b = C.belegung(id);
      if (b) {
        let n = 0;
        for (let i = U.tagebuch.length - 1; i >= 0; i--) {
          const e = U.tagebuch[i];
          if (e.quelle === "ueben" && e.modul === b.modul && e.semester === b.semester && !e.angepasst && (umfang === "alles" || e.datum === heute)) { U.tagebuch.splice(i, 1); n++; }
        }
        if (n) U.save("tagebuch");
      }
      T.active = 0; T.flushed = 0; T.t0 = 0; T.recent = [];
    }
    ctl.zuruecksetzen = function () {
      const war = T.paused; stop(); T.paused = true; paint();   // solange der Dialog offen ist, läuft keine Zeit
      const heute = lerntag(clock.now()), rh = dayRec(heute);
      const tage = allDays().filter(d => { const r = dayRec(d); return r.s > 0 || r.n > 0; });
      const sum = tage.reduce((a, d) => { const r = dayRec(d); return { s: a.s + r.s, n: a.n + r.n }; }, { s: 0, n: 0 });
      const stufen = types().filter(d => J("u:s:" + d.id)).length;
      const dlg = document.createElement("dialog");
      dlg.className = "dlg";
      const opt = "display:flex;gap:8px;align-items:flex-start;margin:8px 0;cursor:pointer";
      dlg.innerHTML = `<form method="dialog"><h3>Üben zurücksetzen</h3>
        <div class="box warn"><span class="t">Achtung: Das lässt sich nicht rückgängig machen.</span>Gelöschte Übungsdaten sind weg. Exportiere vorher den Lernstand, wenn du sie behalten willst.</div>
        <label style="${opt}"><input type="radio" name="umf" value="heute" checked><span><strong>Nur heute</strong>: Übungszeit (${mmss(rh.s * 1000)}) und ${rh.n} Aufgabe${rh.n === 1 ? "" : "n"} von heute. Abstände und frühere Tage bleiben.</span></label>
        <label style="${opt}"><input type="radio" name="umf" value="alles"><span><strong>Alles</strong>: ${tage.length} Tag${tage.length === 1 ? "" : "e"} mit zusammen ${mmss(sum.s * 1000)} und ${sum.n} Aufgaben, die Abstände von ${stufen} Aufgabentypen und die Statistik „Bearbeitet / Erster Versuch richtig“. Danach ist alles wieder neu.</span></label>
        <p class="meta">Die zugehörigen Einträge im Lerntagebuch („Aufgaben üben“) werden mitgelöscht. Von Hand angepasste bleiben. Tagesziel und Lektionsauswahl bleiben.</p>
        <label style="${opt}"><input type="checkbox" id="uok"><span>Ich habe verstanden, dass die Daten dauerhaft gelöscht werden.</span></label>
        <div class="dbar"><button type="button" class="btn" id="uexp">Lernstand vorher exportieren</button><span style="flex:1"></span><button type="button" class="btn" value="cancel">Abbrechen</button><button type="submit" class="btn del" id="uyes" disabled>Zurücksetzen</button></div></form>`;
      document.body.appendChild(dlg);
      let fertig = false;
      dlg.querySelector("#uok").addEventListener("change", e => { dlg.querySelector("#uyes").disabled = !e.target.checked; });
      dlg.querySelector("#uexp").addEventListener("click", () => { if (U.lernstand) U.lernstand.exportieren(); });
      dlg.querySelector('[value="cancel"]').addEventListener("click", () => dlg.close());
      dlg.querySelector("form").addEventListener("submit", e => {
        e.preventDefault();
        if (!dlg.querySelector("#uok").checked) return;
        loeschen(dlg.querySelector("input[name=umf]:checked").value); fertig = true; dlg.close();
      });
      dlg.addEventListener("close", () => {
        dlg.remove(); T.paused = fertig ? false : war; paint();
        if (fertig) { ctl.setMode(false); U.rerender(); }
      });
      dlg.showModal();
    };

    const EVT = ["pointerdown", "keydown", "input", "wheel", "touchstart", "mousemove"];
    const onVis = () => { if (document.hidden) weg(); else zurueck(); };
    const onFocus = () => zurueck();
    const onLeave = () => { stop(); };
    const onBlur = () => weg();
    const onDoc = e => { const m = document.querySelector(".umenu"); if (m && m.open && !m.contains(e.target)) m.open = false; };   // Einstellungsmenü bei Klick daneben schließen
    ctl.attach = function () {
      const erste = !T.attached;
      Object.values(U.ueben.byId).forEach(c => { if (c !== ctl) c.detach(); });   // nur ein Fach misst Zeit und zeichnet die Leiste
      if (U.fokus && U.fokus.aktion) U.fokus.aktion("pause");   // läuft gerade eine Tracker-Sitzung, pausiert sie (sonst zählt die Zeit doppelt)
      if (T.attached) detach(true);
      T.attached = true; T.pill = document.getElementById("usession");
      EVT.forEach(e => document.addEventListener(e, activity, { capture: true, passive: true }));
      document.addEventListener("click", onDoc);
      window.addEventListener("blur", onBlur); window.addEventListener("focus", onFocus); document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", onLeave); window.addEventListener("hashchange", onLeave);
      clearInterval(T.ziv); T.ziv = setInterval(paintZeit, 5000);
      return erste;
    };
    function detach(still) {
      if (!T.attached) return;
      stop();
      EVT.forEach(e => document.removeEventListener(e, activity, { capture: true }));
      document.removeEventListener("click", onDoc);
      window.removeEventListener("blur", onBlur); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onLeave); window.removeEventListener("hashchange", onLeave);
      clearInterval(T.ziv); T.ziv = null;
      T.pill = null; T.attached = false; T.paused = false; T.auto = false;
      if (!still) ctl.mode = false;
    }
    ctl.detach = () => detach(false);
    const eigeneSeite = "#/f/" + id + "/rechnen";
    window.addEventListener("hashchange", () => { if (T.attached && !(location.hash === eigeneSeite || location.hash.startsWith(eigeneSeite + "/"))) detach(false); });

    const txt = h => { const d = document.createElement("div"); d.innerHTML = h || ""; return (d.innerText || d.textContent || "").replace(/\n{3,}/g, "\n\n").trim(); };
    ctl.flaggen = () => Object.keys(store.all()).filter(k => k.startsWith("fl:")).map(k => { const v = J(k); return v ? Object.assign({ key: k }, v) : null; }).filter(Boolean).sort((a, b) => b.t - a.t);
    function antwortVon(root, editor) {
      const a = [];
      root.querySelectorAll(".rt-a input, .rt-a select, .rt-a textarea, .rt-body .lsel, .rt-body select").forEach(x => {
        if (x.closest(".uflagpop")) return;
        if (x.type === "checkbox" || x.type === "radio") { if (x.checked) { const l = x.closest("label"); a.push("☑ " + (l ? l.innerText.trim() : x.value)); } }
        else if (x.tagName === "SELECT") { if (x.value) a.push("Lücke: " + (x.options[x.selectedIndex] ? x.options[x.selectedIndex].text : x.value)); }
        else if (x.value && x.value.trim()) a.push(x.value.trim());
      });
      if (editor && editor.get) { try { a.push("Zeichnung: " + JSON.stringify(editor.get())); } catch (e) {} }
      return [...new Set(a)].join("\n");
    }
    function loesungVon(t) {
      if (!t) return "";
      const G = window[(U.webcfg || {}).rechner || "-"], l = t.loesungText != null ? t.loesungText : t.loesung == null ? ""
        : Array.isArray(t.loesung) && t.optionen ? t.loesung.map(k => { const o = t.optionen.find(x => x.k === k); return o ? o.label : k; }).join(", ") || "keine davon"
        : typeof t.loesung === "object" ? (G && G.fmt ? (() => { try { return G.fmt(t.loesung); } catch (e) { return JSON.stringify(t.loesung); } })() : JSON.stringify(t.loesung)) : String(t.loesung);
      return [l, txt(t.weg)].filter(Boolean).join("\n").slice(0, 6000);
    }
    ctl.flagKnopf = () => `<span class="uflagw"><button class="btn uflag" id="uflag" type="button" title="Aufgabe markieren, um sie später zu besprechen">⚑ Besprechen</button></span>`;
    ctl.flagWire = (root, info) => {
      const btn = root.querySelector("#uflag"); if (!btn) return;
      const paint = () => { const k = info().key, on = !!(k && J(k)); btn.classList.toggle("on", on); btn.textContent = on ? "⚑ Markiert" : "⚑ Besprechen"; };
      paint();
      btn.addEventListener("click", e => {
        e.stopPropagation();
        const w = btn.parentNode, alt = w.querySelector(".uflagpop"); if (alt) { alt.remove(); return; }
        const I = info(), on = !!(I.key && J(I.key)), v = on ? J(I.key) : null;
        const pop = document.createElement("div"); pop.className = "uflagpop";
        pop.innerHTML = `<label class="meta">Was willst du besprechen? (optional)</label>
          <textarea rows="3" spellcheck="true" placeholder="z. B. Warum ist Nr. 3 falsch?">${esc(v ? v.notiz || "" : "")}</textarea>
          <div class="uflagbtns"><button class="btn primary" type="button" data-f="ok">${on ? "Notiz speichern" : "Markieren"}</button>${on ? '<button class="btn" type="button" data-f="weg">Markierung entfernen</button>' : ""}<button class="btn" type="button" data-f="zu">Abbrechen</button></div>`;
        w.appendChild(pop);
        const ta = pop.querySelector("textarea"); ta.focus();
        ta.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); pop.querySelector('[data-f="ok"]').click(); } if (ev.key === "Escape") pop.remove(); ev.stopPropagation(); });
        pop.addEventListener("click", ev => {
          ev.stopPropagation();
          const f = ev.target.closest("[data-f]"); if (!f) return;
          if (f.dataset.f === "ok") {
            const now = Date.now(), k = I.key || "fl:" + now, q = root.querySelector(".rt-q"), res = root.querySelector("#rres");
            const frage = q ? q.innerHTML : "";
            put(k, Object.assign({}, v || {}, {
              t: v ? v.t : now, typ: I.def.id, titel: I.def.titel, lektion: I.def.lektion,
              frage: frage.length > 60000 ? txt(frage) : frage,
              antwort: antwortVon(root, I.editor), ergebnis: res ? txt(res.innerHTML).slice(0, 4000) : "",
              loesung: loesungVon(I.task), notiz: ta.value.trim()
            }));
            I.setKey(k);
          } else if (f.dataset.f === "weg") { store.set(I.key, "null"); }
          pop.remove(); paint();
        });
      });
    };
    const antwort = k => (U.fach(id).flagAntworten || {})[k];
    ctl.flagListeHtml = () => {
      const F = ctl.flaggen().sort((a, b) => (!!antwort(a.key) - !!antwort(b.key)) || b.t - a.t);   // offene zuerst
      if (!F.length) return `<section class="rcard uflags" id="uflags"><h2>Zum Besprechen</h2><p class="meta" style="margin:0">Noch nichts markiert. Mit „⚑ Besprechen“ im Kopf einer Aufgabe merkst du sie dir für später; sie steht dann hier.</p></section>`;
      const offen = F.filter(f => !antwort(f.key)).length;
      return `<section class="rcard uflags" id="uflags"><h2>Zum Besprechen <span class="cnt">${offen}</span>${F.length > offen ? `<span class="ufdone-n">${F.length - offen} umgesetzt</span>` : ""}</h2>
        <p class="meta">Aufgaben, die du besprechen willst. „✓ Umgesetzt“: die Anmerkung ist eingearbeitet, aufklappen zeigt was. Mit ✕ entfernen, wenn es geklärt ist.</p>
        ${F.map(f => { const a = antwort(f.key); return `<details class="uflagitem${a ? " done" : ""}"><summary>${a ? '<span class="ufdone">✓ Umgesetzt</span>' : ""}<span class="uft">${esc(f.titel || f.typ)}</span><span class="meta">Lektion ${esc(String(f.lektion || "?"))} · ${new Date(f.t).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>${f.notiz ? `<span class="ufn">${esc(f.notiz)}</span>` : ""}<button class="btn" type="button" data-flweg="${esc(f.key)}" title="Markierung entfernen">✕</button></summary>
          <div class="uflagbody">${a ? `<div class="box ok"><span class="t">Umgesetzt${a.t ? " am " + esc(a.t.split("-").reverse().join(".")) : ""}</span>${a.text}</div>` : ""}<div class="rt-q">${f.frage || ""}</div>
          ${f.antwort ? `<h4>Deine Antwort</h4><pre>${esc(f.antwort)}</pre>` : ""}${f.ergebnis ? `<h4>Rückmeldung damals</h4><pre>${esc(f.ergebnis)}</pre>` : ""}</div></details>`; }).join("")}</section>`;
    };
    ctl.flagListeWire = el => {
      if (!el) return;
      el.addEventListener("click", e => {
        const b = e.target.closest("[data-flweg]"); if (!b) return;
        e.preventDefault(); e.stopPropagation();
        store.set(b.dataset.flweg, "null");
        el.outerHTML = ctl.flagListeHtml(); ctl.flagListeWire(document.getElementById("uflags"));
      });
    };

    U.ueben.byId[id] = ctl;
    return ctl;
  }

  U.ueben = { make, clock, fmt: mmss, byId: {} };
})();
