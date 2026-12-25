(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc, $ = U.$, $$ = U.$$, LS = U.LS, I = U.icon;
  const NS = "fokus", RUN = "uni:fokus:run", CFG = "uni:fokus:cfg", VOLL = "uni:fokus:voll";
  const LUECKE = 90e3, ABBRUCH = 2 * 3600e3;          // Lücke ab 90 s = Ruhezustand; ab 2 h wird die Sitzung am letzten Takt beendet
  const ART = { p: "Pause", u: "Unterbrochen", l: "Leerlauf", s: "ruhte" };
  const store = () => U.kv(NS);
  const lerntag = t => C.iso(new Date(t - 4 * 3600e3));
  const J = (k, d) => { try { const v = JSON.parse(k); return v == null ? d : v; } catch (e) { return d; } };
  const minTxt = ms => { const m = Math.floor(Math.max(0, ms) / 60e3), h = Math.floor(m / 60); return h ? h + " h " + String(m % 60).padStart(2, "0") + " Min" : m + " Min"; };
  const kurz = ms => ms < 60e3 ? "<1 Min" : minTxt(ms);
  const uhr = t => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const kuerzel = n => n.split(/\s+/).filter(w => /^[A-ZÄÖÜ]/.test(w)).map(w => w[0]).join("");
  const fachName = id => { const b = id ? C.belegung(id) : null; return !b ? U.allgemein() : b.name.length > 24 ? kuerzel(b.name) : U.shortName(b.name); };
  const fachColor = id => id ? U.fachFarbe(id) : "var(--series-8)";
  const fchip = id => `<span class="qchip" style="--c:${fachColor(id)}">${esc(fachName(id))}</span>`;
  const key = (f, w) => (f || "") + "|" + String(w || "").trim().toLowerCase();

  const run = () => J(LS.get(RUN), null);
  const setRun = r => { if (r) LS.set(RUN, JSON.stringify(r)); else LS.del(RUN); };
  const cfg = () => Object.assign({ block: 50, idle: false, idleMin: 2 }, J(LS.get(CFG), {}));
  const setCfg = c => LS.set(CFG, JSON.stringify(c));
  const qcfg = () => Object.assign({ ziel: 120 }, J(store().get("q:cfg"), {}));
  const vorher = () => J(store().get("q:vorher"), {});
  const offen = r => { const p = r && r.p[r.p.length - 1]; return p && p[1] == null ? p : null; };
  const segStart = r => { const p = r.p[r.p.length - 1]; return p && p[1] != null ? p[1] : p ? p[0] : r.t; };

  function days() { return Object.keys(store().all()).filter(k => k.startsWith("f:d:")).map(k => k.slice(4)).sort(); }
  const dayList = d => J(store().get("f:d:" + d), []);
  const putDay = (d, l) => store().set("f:d:" + d, JSON.stringify(l.sort((x, y) => x.t - y.t)));

  function met(s, now) {
    const e = s.e || now;
    if (s.n != null) return { t: s.t, e, netto: s.n, uN: 0, uMs: 0, pN: 0, pMs: 0, bl: [s.n] };
    let paused = 0, uN = 0, uMs = 0, pN = 0, pMs = 0, cur = s.t; const bl = [];
    (s.p || []).map(x => [x[0], x[1] == null ? e : x[1], x[2]]).forEach(([a, b, ty]) => {
      const d = Math.max(0, b - a); paused += d;
      if (ty === "p") { pN++; pMs += d; } else { uN++; uMs += d; }
      if (a > cur) bl.push(a - cur);
      cur = Math.max(cur, b);
    });
    if (e > cur) bl.push(e - cur);
    return { t: s.t, e, netto: Math.max(0, e - s.t - paused), uN, uMs, pN, pMs, bl };
  }
  function intervalle(s, now) {
    const e = s.e || now;
    if (s.n != null) return e > s.t ? [[s.t, e]] : [];
    const out = []; let cur = s.t;
    (s.p || []).map(x => [x[0], x[1] == null ? e : x[1]]).sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { if (a > cur) out.push([cur, a]); cur = Math.max(cur, b); });
    if (e > cur) out.push([cur, e]);
    return out;
  }
  function agg(list, now) {
    const a = { n: list.length, netto: 0, bl: [], uN: 0, uMs: 0, pN: 0, pMs: 0 };
    list.forEach(s => { const m = met(s, now); a.netto += m.netto; a.bl = a.bl.concat(m.bl); a.uN += m.uN; a.uMs += m.uMs; a.pN += m.pN; a.pMs += m.pMs; });
    a.laengster = a.bl.length ? Math.max.apply(null, a.bl) : 0;
    return a;
  }
  const QNAME = { anki: "Anki", tb: "Lerntagebuch", q: "Import", fk: "Tracker" };
  function kalSitz() {
    const eigene = new Set(); days().forEach(d => dayList(d).forEach(s => eigene.add(String(s.kt || s.t))));
    return (U.kalenderIst || []).filter(k => k.von && k.q !== "alt" && !(k.q === "fk" && eigene.has(String(k.id).split(":")[1])))
      .map(k => { const t = new Date(k.von).getTime(), e = new Date(k.bis).getTime(); return { tag: lerntag(t), t, e, f: k.b || null, w: k.w, n: k.min * 60e3, kal: QNAME[k.q] || k.q }; });
  }
  function zaehlt() {
    const K = U.kalenderIst; if (!K) return () => true;
    const imKal = new Set(K.filter(k => k.q === "fk").map(k => String(k.id).split(":")[1]));
    const bis = (U.kalenderIstBis || {}).tracker ? new Date(U.kalenderIstBis.tracker).getTime() : 0;
    return s => imKal.has(String(s.kt || s.t)) || (s.kt || s.t) > bis;   // kt = ursprünglicher Start einer bearbeiteten Sitzung (Kalender-Schlüssel fk:<kt>)
  }
  function sitzungen(vonT, bisT) {
    const out = [], r = run(), ok = zaehlt();
    days().filter(d => d >= vonT && (!bisT || d <= bisT)).forEach(d => dayList(d).forEach(s => { if (ok(s)) out.push(Object.assign({ tag: d }, s)); }));
    kalSitz().forEach(s => { if (s.tag >= vonT && (!bisT || s.tag <= bisT)) out.push(s); });
    if (r) { const d = lerntag(r.t); if (d >= vonT && (!bisT || d <= bisT)) out.push(Object.assign({ tag: d, laeuft: true }, r, { e: 0 })); }
    return out.sort((x, y) => x.t - y.t);
  }
  function addSession(s) {
    if (!s || !s.t || !s.e || s.e <= s.t) return false;
    const d = lerntag(s.t), l = dayList(d); l.push(s); putDay(d, l); basis.key = null; return true;
  }
  const heuteTag = () => lerntag(Date.now());
  const vorTagen = n => C.addDays(heuteTag(), -(n - 1));

  function summeMs(k, now) {
    let ms = vorher()[k] || 0;
    days().forEach(d => dayList(d).forEach(s => { if (key(s.f, s.w) === k) ms += met(s, now).netto; }));
    return ms;
  }
  let basis = { key: null, ms: 0 };
  function gesamtMs(r, now) {
    const k = key(r.f, r.w), c = k + "#" + r.t;
    if (basis.key !== c) basis = { key: c, ms: summeMs(k, now) };
    return basis.ms + met(r, now).netto;
  }

  let nudge = false, tickIv = null, note = null;
  const eingabe = () => {   // Text und Fach aus der Leiste (oder der Fokus-Ansicht)
    const w = $("#qlvW") || $("#qlbW"), f = $("#qlvF") || $("#qlbF");
    return { w: (w ? w.value : LS.get("uni:fokus:w") || "").trim(), f: f ? f.value : LS.get("uni:fokus:fach") || "" };
  };
  function aktion(a, arg) {
    const now = Date.now(); let r = run();
    if (a === "start" || a === "mit") {
      const x = a === "mit" ? arg : eingabe();
      if (!x.w) { const i = $("#qlvW") || $("#qlbW"); if (i) { i.focus(); i.classList.add("leer"); } return; }
      if (r) schliessen(r, now);
      LS.set("uni:fokus:w", x.w); LS.set("uni:fokus:fach", x.f || "");
      r = { t: now, last: now, f: x.f || null, w: x.w, p: [] }; nudge = false; note = null;
    } else if (r && a === "pause") {
      if (!offen(r)) { r.p.push([now, null, "p"]); nudge = false; }
    } else if (r && a === "weiter") {
      const o = offen(r); if (o) o[1] = now; nudge = false;
    } else if (r && a === "stopp") {
      schliessen(r, now); r = null;
    } else if (a === "undo" && r) {   // „Doch gelernt“: die zuletzt automatisch erkannte Lücke streichen
      if (note && note.i != null && r.p[note.i]) r.p.splice(note.i, 1);
      note = null;
    } else if (a === "voll") { LS.set(VOLL, "1"); }
    else if (a === "zu") { LS.del(VOLL); }
    setRun(r); ticker(); wechsel();
  }
  function schliessen(r, ende) {
    const o = offen(r);
    if (o) { r.p.pop(); ende = o[0]; }
    abschliessen(r, ende);
  }
  function abschliessen(r, ende) {
    const s = { t: r.t, e: ende, f: r.f || null, w: r.w || "", p: r.p.filter(x => x[1] != null && x[1] > x[0] && x[0] < ende) };
    if (met(s, ende).netto < 30e3) return;       // unter 30 s: kein Eintrag
    const d = lerntag(r.t), l = dayList(d); l.push(s); putDay(d, l);
  }
  function wechsel() {
    basis.key = null;
    if (/^#\/(fokus)?$/.test(location.hash || "#/") && U.rerender) U.rerender();
    else refreshBar();
    renderVoll();
    paint();
  }
  function aendern(feld, wert) {
    const r = run();
    if (feld === "w") { wert = wert.trim(); if (!wert) return; LS.set("uni:fokus:w", wert); if (r) r.w = wert; }
    else { LS.set("uni:fokus:fach", wert); if (r) r.f = wert || null; }
    if (r) { setRun(r); wechsel(); }
  }

  function luecke(r, now) {
    const gap = now - r.last;
    if (gap <= LUECKE) return false;
    if (gap > ABBRUCH) { const o = offen(r); if (o) o[1] = r.last; abschliessen(r, r.last); setRun(null); note = { text: "Sitzung um " + uhr(r.last) + " beendet, der Rechner war " + Math.round(gap / 60e3) + " Min aus." }; return "ende"; }
    if (!offen(r)) { r.p.push([r.last, now, "s"]); note = { text: "Ruhezustand oder Browser zu: " + kurz(gap) + " nicht mitgezählt.", i: r.p.length - 1 }; }
    return true;
  }
  function tick() {
    const r = run(); if (!r) { ticker(); return; }
    const now = Date.now(), l = luecke(r, now);
    if (l === "ende") { ticker(); return wechsel(); }
    r.last = now; setRun(r);
    if (l) wechsel();
    const c = cfg();
    if (c.block && !offen(r) && !nudge && now - segStart(r) >= c.block * 60e3) {
      nudge = true; wechsel();
      try { if (window.Notification && Notification.permission === "granted") new Notification(c.block + " Min am Stück", { body: "Zeit für eine kurze Pause." }); } catch (e) {}
    }
    paint();
  }
  function ticker() {
    if (run() && !tickIv) tickIv = setInterval(tick, 1000);
    else if (!run() && tickIv) { clearInterval(tickIv); tickIv = null; document.title = document.title.replace(TITEL, ""); }
  }

  let idleCtl = null;
  async function idleAn(frage) {
    if (!window.IdleDetector) return "Dieser Browser kann keine Leerlauf-Erkennung (Edge oder Chrome nutzen).";
    try {
      if (frage && (await IdleDetector.requestPermission()) !== "granted") return "Freigabe abgelehnt.";
      idleAus();
      idleCtl = new AbortController();
      const d = new IdleDetector(), thr = Math.max(60, cfg().idleMin * 60) * 1000;
      d.addEventListener("change", () => {
        const r = run(); if (!r) return;
        const now = Date.now();
        if (d.userState === "idle" || d.screenState === "locked") {
          if (offen(r)) return;
          r.p.push([Math.max(now - (d.screenState === "locked" ? 0 : thr), segStart(r)), null, "l"]); r.last = now; setRun(r); nudge = false; wechsel();
        } else {
          const o = offen(r); if (!o || o[2] !== "l") return;
          o[1] = now; note = { text: "Leerlauf " + kurz(now - o[0]) + " nicht mitgezählt.", i: r.p.length - 1 };
          setRun(r); wechsel();
        }
      });
      await d.start({ threshold: thr, signal: idleCtl.signal });
      return "";
    } catch (e) { idleCtl = null; return e.name === "NotAllowedError" ? "Freigabe fehlt (Leerlauf-Erkennung einmal aktivieren)." : "Leerlauf-Erkennung nicht verfügbar: " + (e.message || e.name); }
  }
  function idleAus() { if (idleCtl) { idleCtl.abort(); idleCtl = null; } }

  const zustand = r => !r ? "aus" : offen(r) ? "pause" : "laeuft";
  const lamp = z => `<i class="lamp" data-z="${z}" aria-hidden="true"></i>`;
  function fachOptionen(sel) {
    const fs = C.faecherIn(C.currentSem()), o = fs.map(b => `<option value="${esc(b.id)}"${b.id === sel ? " selected" : ""}>${esc(fachName(b.id))}</option>`);
    if (sel && !fs.some(b => b.id === sel)) o.push(`<option value="${esc(sel)}" selected>${esc(fachName(sel))}</option>`);
    return o.join("") + `<option value=""${sel ? "" : " selected"}>${esc(U.allgemein())}</option>`;
  }
  const knoepfe = (r, gross) => {
    const ic = gross ? 18 : 15;
    if (!r) return `<button class="btn primary" type="button" data-fk-act="start">${I("play", ic)}Start</button>`;
    return (offen(r) ? `<button class="btn primary" type="button" data-fk-act="weiter">${I("play", ic)}Weiter</button>` : `<button class="btn" type="button" data-fk-act="pause">❚❚ Pause</button>`) +
      `<button class="btn" type="button" data-fk-act="stopp" title="Sitzung beenden">${I("check", ic)}Beenden</button>`;
  };
  const hinweise = (r, z) => (r && nudge && z === "laeuft" ? `<span class="qlb-note warn">${cfg().block} Min am Stück. Zeit für eine Pause?</span>` : "") +
    (note ? `<span class="qlb-note">${esc(note.text)}${note.i != null && r ? ` <button type="button" class="lk" data-fk-act="undo">Doch gelernt</button>` : ""}</span>` : "");

  function barHtml() {
    const r = run(), now = Date.now(), z = zustand(r), heute = agg(sitzungen(heuteTag()), now);
    const w = r ? r.w : LS.get("uni:fokus:w") || "", f = r ? r.f || "" : LS.get("uni:fokus:fach") || "";
    return `<div class="qlbar" data-z="${z}">${lamp(z)}
      ${r ? `<span class="qlb-min" data-fk="t">${minTxt(gesamtMs(r, now))}</span>${offen(r) ? `<span class="qlb-st">${esc(ART[offen(r)[2]])}</span>` : ""}` : ""}
      <input type="text" id="qlbW" class="qlb-w" value="${esc(w)}" placeholder="Woran arbeitest du?" autocomplete="off" maxlength="120" aria-label="Woran arbeitest du?">
      <select id="qlbF" aria-label="Fach">${fachOptionen(f)}</select>
      <span class="qlb-b">${knoepfe(r)}<button class="ib" type="button" data-fk-act="voll" title="Fokus-Ansicht" aria-label="Fokus-Ansicht">⤢</button></span>
      ${hinweise(r, z)}<a class="qlb-heute" href="#/fokus" title="Lernzeit heute">heute <b data-fk="heute">${minTxt(heute.netto)}</b></a></div>`;
  }
  function refreshBar() { const b = $("main .qlbar"); if (b) b.outerHTML = barHtml(); }

  function renderVoll() {
    let el = $("#qlvoll");
    if (LS.get(VOLL) !== "1") { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "qlvoll"; el.className = "qlvoll"; document.body.appendChild(el); }
    const r = run(), now = Date.now(), z = zustand(r), o = r && offen(r);
    el.dataset.z = z;
    el.innerHTML = `<div class="qlv-top"><span>${lamp(z)}Fokus${r ? " · " + esc(fachName(r.f)) : ""}</span><button class="ib" type="button" data-fk-act="zu" title="Zurück (Esc)" aria-label="Zurück">←</button></div>
      <div class="qlv-mid">${r ? `${fchip(r.f)}<div class="qlv-w">${esc(r.w)}</div>
        <div class="qlv-zeit">${lamp(z)}<span data-fk="t">${minTxt(gesamtMs(r, now))}</span></div>
        <div class="qlv-st">${o ? esc(ART[o[2]]) : "läuft"} · seit ${uhr(r.t)}</div>`
        : `<input type="text" id="qlvW" class="qlv-in" value="${esc(LS.get("uni:fokus:w") || "")}" placeholder="Woran arbeitest du?" autocomplete="off" maxlength="120">
           <select id="qlvF" aria-label="Fach">${fachOptionen(LS.get("uni:fokus:fach") || "")}</select>`}
        <div class="qlv-b">${knoepfe(r, true)}</div>
        <div class="qlv-hint"><kbd>Leertaste</kbd> ${r ? (o ? "Weiter" : "Pause") : "Start"} · <kbd>Esc</kbd> zurück</div>
        <div class="qlv-note">${hinweise(r, z)}</div></div>`;
  }

  const TITEL = /^(?:🟢|⏸) [^·]*· /;
  function paint() {
    const r = run(), now = Date.now();
    if (!r) return;
    const o = offen(r), heute = agg(sitzungen(heuteTag()), now), ges = gesamtMs(r, now);
    const set = (k, v) => $$('[data-fk="' + k + '"]').forEach(el => { if (el.textContent !== v) el.textContent = v; });
    set("t", minTxt(ges)); set("sitz", minTxt(met(r, now).netto)); set("heute", minTxt(heute.netto));
    const neu = (o ? "⏸ " : "🟢 ") + minTxt(ges) + " · " + document.title.replace(TITEL, "");
    if (document.title !== neu) document.title = neu;
  }

  let tagSicht = null;   // angezeigter Tag der Sitzungsliste (null = heute)
  let bearb = null;      // "<Tag>|<Start>" der Sitzung, die gerade bearbeitet wird

  const amTag = (tag, hhmm) => { const [h, m] = hhmm.split(":").map(Number), d = new Date(tag + "T00:00"); if (h < 4) d.setDate(d.getDate() + 1); d.setHours(h, m, 0, 0); return d.getTime(); };

  function bearbZeile(s, now) {
    const netto = Math.floor(met(s, now).netto / 60e3);
    return `<tr class="ql-edrow"><td colspan="5"><form id="qlEd" class="ql-add" data-key="${s.tag}|${s.t}">
      <input type="text" id="qledW" value="${esc(s.w || "")}" required maxlength="120" aria-label="Was"><select id="qledF" aria-label="Fach">${fachOptionen(s.f || "")}</select>
      <label>von <input type="time" id="qledV" value="${uhr(s.t)}" required></label><label>bis <input type="time" id="qledB" value="${uhr(s.e)}" required></label>
      <label>aktiv <input type="number" id="qledM" min="1" max="1440" value="${netto}" data-alt="${netto}" style="width:72px" required> Min</label>
      <button class="btn primary" type="submit">Speichern</button><button class="btn" type="button" id="qledX">Abbrechen</button>
      <span class="meta" style="flex-basis:100%">Pausen bleiben abgezogen. Änderst du „aktiv“, zählt genau diese Zahl. Steht die Sitzung schon im Kalender, wird der Termin beim nächsten Übertrag angepasst.</span></form></td></tr>`;
  }

  function bearbSpeichern(form) {
    const [d, t0] = form.dataset.key.split("|"), l = dayList(d), alt = l.find(s => String(s.t) === t0);
    if (!alt) { bearb = null; return U.rerender(); }
    const zeit = (id, orig) => $(id).value === uhr(orig) ? orig : amTag(d, $(id).value);   // unverändert: sekundengenau lassen
    const a = zeit("#qledV", alt.t), b = zeit("#qledB", alt.e), mins = parseInt($("#qledM").value, 10);
    if (b <= a) return alert("„bis“ muss nach „von“ liegen.");
    if (b > Date.now()) return alert("Das Ende liegt in der Zukunft.");
    if (!(mins > 0)) return alert("Bitte die aktiven Minuten angeben.");
    if (mins * 60e3 > b - a + 59e3) return alert(`Zwischen ${$("#qledV").value} und ${$("#qledB").value} liegen nur ${Math.floor((b - a) / 60e3)} Min.`);
    const neu = Object.assign({}, alt, { t: a, e: b, w: $("#qledW").value.trim(), f: $("#qledF").value || null, kt: alt.kt || alt.t, ed: Date.now() });
    neu.p = (alt.p || []).map(x => [Math.max(x[0], a), Math.min(x[1] == null ? b : x[1], b), x[2]]).filter(x => x[1] > x[0]);
    if (mins !== +$("#qledM").dataset.alt) neu.n = Math.min(mins * 60e3, b - a);        // Minuten von Hand: genau diese Zahl zählt
    else if (alt.n != null) neu.n = Math.min(alt.n, b - a);                              // importierte Sitzung: Nettozeit behalten
    else delete neu.n;                                                                   // sonst aus von, bis und Pausen
    if (neu.kt === neu.t) delete neu.kt;
    putDay(d, l.filter(s => s !== alt).concat([neu]));
    bearb = null; wechsel();
  }

  function sitzungsPanel(now) {
    const tag = tagSicht || heuteTag(), heute = heuteTag(), l = sitzungen(tag, tag), a = agg(l, now);
    const rows = l.slice().reverse().map(s => {
      const m = met(s, now), iv = intervalle(s, now);
      const bis = x => (s.laeuft && x[1] >= now - 1000 ? "jetzt" : uhr(x[1]));
      const abschn = iv.map(x => uhr(x[0]) + "–" + bis(x)).join(", ");
      const zeit = iv.length ? uhr(iv[0][0]) + "–" + bis(iv[iv.length - 1]) + (iv.length > 1 ? ` <span class="meta" title="Abschnitte: ${esc(abschn)}">· ${iv.length - 1} Pause${iv.length === 2 ? "" : "n"}</span>` : "") : uhr(s.t);
      const info = s.kal ? ` title="Aus dem Kalender (${esc(s.kal)})"` : s.n != null ? ` title="${s.src === "ueben" ? "Aus „Aufgaben üben“" : "Importiert"}: ${uhr(s.t)}–${uhr(s.e)}, davon ${minTxt(s.n)} aktiv (Pausen ohne Uhrzeit)"` : "";
      if (!s.laeuft && !s.kal && bearb === s.tag + "|" + s.t) return bearbZeile(s, now);
      const geaendert = s.ed ? ` <span class="meta" title="Von Hand geändert am ${esc(new Date(s.ed).toLocaleString("de-DE"))}">✎ geändert</span>` : "";
      return `<tr><td class="ql-zeit"${info}>${zeit}${s.kal ? " †" : s.n != null && !s.ed ? " *" : ""}</td><td>${esc(s.w || "")}${s.laeuft ? ` <span class="pill ok">läuft</span>` : ""}${s.kal ? ` <span class="meta">${esc(s.kal)}</span>` : ""}${geaendert}</td><td>${fchip(s.f)}</td>
        <td class="r"><b>${minTxt(m.netto)}</b></td><td class="ql-act">${s.laeuft || s.kal ? "" : `<button class="ib" type="button" data-fk-mit="${esc(s.w || "")}" data-fk-f="${esc(s.f || "")}" title="Fortsetzen" aria-label="Fortsetzen">${I("play", 13)}</button><button class="ib" type="button" data-fk-ed="${s.tag}|${s.t}" title="Dauer ändern" aria-label="Eintrag bearbeiten">✎</button><button class="x" type="button" data-fk-del="${s.tag}|${s.t}" title="Eintrag löschen" aria-label="Eintrag löschen">✕</button>`}</td></tr>`;
    }).join("");
    const imp = (l.some(s => s.n != null && !s.kal && s.src === "ueben") ? `<p class="meta" style="padding:0 20px">* aus „Aufgaben üben“ (ins Tracken übernommen): Dauer = aktive Übungszeit, Start = erster Versuch, Ende = letzte Aktivität.</p>` : "") +
      (l.some(s => s.n != null && !s.kal && s.src !== "ueben") ? `<p class="meta" style="padding:0 20px">* importiert: Start und Ende stimmen, Pausen dazwischen sind unbekannt.</p>` : "") +
      (l.some(s => s.kal) ? `<p class="meta" style="padding:0 20px">† aus dem Kalender (Anki, Lerntagebuch, Zeit ohne Uhrzeit). Ändern im Kalender, beim nächsten Übertrag erscheint es hier.</p>` : "");
    return `<section class="panel flat"><div class="ph"><h3>Sitzungen</h3><span class="ql-day"><button class="ib" type="button" data-ql-tag="-1" aria-label="Tag zurück">‹</button><b>${tag === heute ? "Heute" : C.fmtDay(tag)}</b><button class="ib" type="button" data-ql-tag="1" aria-label="Tag vor" ${tag >= heute ? "disabled" : ""}>›</button></span></div>
      <div class="ql-sum"><span><b>${minTxt(a.netto)}</b> gelernt</span>${a.pN ? `<span>${a.pN} Pause${a.pN === 1 ? "" : "n"} (${kurz(a.pMs)})</span>` : ""}${a.uN ? `<span>${a.uN}× nicht mitgezählt (${kurz(a.uMs)})</span>` : ""}</div>
      ${rows ? `<table class="tbl ql-tab"><tr><th>Zeit</th><th>Was</th><th>Fach</th><th class="r">Dauer</th><th></th></tr>${rows}</table>${imp}` : `<p class="meta" style="padding:0 20px 8px">Noch nichts getrackt.</p>`}
      <details class="ql-man"><summary>Eintrag nachtragen</summary><form id="qlMan" class="ql-add">
        <input type="text" id="qlmW" placeholder="Was hast du gemacht?" required maxlength="120"><select id="qlmF" aria-label="Fach">${fachOptionen(LS.get("uni:fokus:fach") || "")}</select>
        <label>von <input type="time" id="qlmV" required></label><label>bis <input type="time" id="qlmB" required></label><button class="btn" type="submit">Nachtragen</button></form></details></section>`;
  }

  function verlaufChart(now) {
    const heute = heuteTag(), tage = []; for (let i = 13; i >= 0; i--) tage.push(C.addDays(heute, -i));
    const ziel = qcfg().ziel / 60, fs = {};
    const an = tage.map(d => { const by = {}; let sum = 0; sitzungen(d, d).forEach(s => { const k = s.f || "", v = met(s, now).netto / 3600e3; by[k] = (by[k] || 0) + v; sum += v; fs[k] = (fs[k] || 0) + v; }); return { d, by, sum }; });
    const order = Object.keys(fs).sort((a, b) => fs[b] - fs[a]);
    const maxH = Math.max(ziel, Math.ceil(Math.max.apply(null, an.map(a => a.sum).concat([0.5])) * 2) / 2);
    const W = 700, H = 210, L = 46, B = 28, T = 12, bw = (W - L - 8) / 14, y = h => T + (H - T - B) * (1 - h / maxH);
    let svg = `<svg class="fkchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lernzeit der letzten 14 Tage nach Fach">`;
    const step = maxH <= 2 ? 0.5 : maxH <= 6 ? 1 : 2;
    for (let h = 0; h <= maxH + 1e-9; h += step) svg += `<line x1="${L}" x2="${W - 4}" y1="${y(h)}" y2="${y(h)}" stroke="var(--grid, var(--line))"/><text x="${L - 6}" y="${y(h) + 4}" text-anchor="end" class="fkax">${C.num(h, step < 1 ? 1 : 0)} h</text>`;
    an.forEach((a, i) => {
      const x = L + i * bw + bw * 0.15, w = bw * 0.7;
      const tip = `<b>${C.fmtDay(a.d)}</b><br>${minTxt(a.sum * 3600e3)}` + order.filter(k => a.by[k]).map(k => `<br>${esc(fachName(k))}: ${minTxt(a.by[k] * 3600e3)}`).join("");
      svg += `<g data-tip="${esc(tip)}">`;
      let top = 0;
      order.forEach(k => { const v = a.by[k]; if (v > 0) { svg += `<rect x="${x}" y="${y(top + v)}" width="${w}" height="${Math.max(1, y(top) - y(top + v))}" fill="${fachColor(k)}" rx="2"/>`; top += v; } });
      svg += `<rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"/><text x="${x + w / 2}" y="${H - 9}" text-anchor="middle" class="fkax">${a.d.slice(8, 10)}.${a.d.slice(5, 7)}.</text></g>`;
    });
    svg += `<line x1="${L}" x2="${W - 4}" y1="${y(ziel)}" y2="${y(ziel)}" stroke="var(--text)" stroke-dasharray="4 4" opacity=".5"/></svg>`;
    const tab = `<table class="tbl narrow"><tr><th>Tag</th><th class="r">Gesamt</th>${order.map(k => `<th class="r">${esc(fachName(k))}</th>`).join("")}</tr>` +
      an.slice().reverse().map(a => `<tr><td>${C.fmtDay(a.d)}</td><td class="r">${a.sum ? minTxt(a.sum * 3600e3) : "–"}</td>${order.map(k => `<td class="r">${a.by[k] ? minTxt(a.by[k] * 3600e3) : "–"}</td>`).join("")}</tr>`).join("") + `</table>`;
    const leg = `<div class="legend fklegend">${order.map(k => `<span><i style="background:${fachColor(k)}"></i>${esc(fachName(k))}</span>`).join("")}<span><i class="gl"></i>Tagesziel</span></div>`;
    return `<div id="fkChart">${svg}${leg}</div><div id="fkTab" hidden>${tab}</div>`;
  }

  function zuletztPanel(now) {
    const m = new Map();
    sitzungen(vorTagen(30)).forEach(s => { if (!s.w || s.kal) return; const k = key(s.f, s.w); m.set(k, { w: s.w, f: s.f || "", t: s.t }); });
    Object.keys(vorher()).forEach(k => { if (!m.has(k)) { const i = k.indexOf("|"); m.set(k, { w: k.slice(i + 1), f: k.slice(0, i), t: 0 }); } });
    const r = run(), l = Array.from(m.entries()).sort((a, b) => b[1].t - a[1].t).slice(0, 8);
    if (!l.length) return "";
    return `<section class="panel"><div class="ph"><h3>Weitermachen</h3><span class="meta">Gesamtzeit</span></div><ul class="ql-list">${l.map(([k, x]) => {
      const lauf = r && key(r.f, r.w) === k;
      return `<li class="qlrow"><button class="ib" type="button" data-fk-mit="${esc(x.w)}" data-fk-f="${esc(x.f)}" title="Fortsetzen" ${lauf ? "disabled" : ""}>${I("play", 13)}</button><span class="qlt">${esc(x.w)}<small>${esc(fachName(x.f))}${lauf ? " · läuft" : ""}</small></span><b class="ql-ges">${minTxt(summeMs(k, now) + (lauf ? met(r, now).netto : 0))}</b></li>`;
    }).join("")}</ul></section>`;
  }

  let lpSicht = "offen", lpAlle = false, lpForm = null, lpWeg = null;   // lpForm: Block-ID oder "neu"; lpWeg: zuletzt gelöscht
  const lpAendern = (id, felder) => store().set("lp:" + id, JSON.stringify(Object.assign({}, J(store().get("lp:" + id), {}), felder)));
  function lpListe(now) {
    const all = store().all(), eig = {}, r = run();
    Object.keys(all).forEach(k => { if (k.startsWith("lp:")) { const v = J(all[k], null); if (v) eig[k.slice(3)] = v; } });
    const L = (U.lernplan || []).map(b => { const id = b.id || [b.tag, b.f, b.w].join("|"), v = eig[id]; delete eig[id]; return Object.assign({}, b, v, { id }); });
    Object.keys(eig).sort().forEach(id => { if (eig[id].w && eig[id].tag) L.push(Object.assign({}, eig[id], { id })); });
    return L.map((b, i) => {
      const k = key(b.f, b.w), lauf = !!(r && key(r.f, r.w) === k), ms = summeMs(k, now) + (lauf ? met(r, now).netto : 0);
      return Object.assign(b, { i, ms, lauf, fertig: b.ok != null ? !!b.ok : ms >= 120e3 });
    }).sort((x, y) => x.tag.localeCompare(y.tag) || x.i - y.i);
  }
  const lpFormHtml = b => `<form id="lpForm" class="ql-add lp-form" data-id="${esc(b ? b.id : "")}">
      <input type="text" id="lpW" value="${esc(b ? b.w : "")}" placeholder="Was willst du machen?" required maxlength="120" aria-label="Was">
      <select id="lpF" aria-label="Fach">${fachOptionen(b ? b.f || "" : LS.get("uni:fokus:fach") || "")}</select>
      <label>am <input type="date" id="lpT" value="${esc(b ? b.tag : heuteTag())}" required></label>
      <label>ca. <input type="number" id="lpM" min="1" max="600" value="${b ? +b.min || 30 : 30}" style="width:70px" required> Min</label>
      <input type="text" id="lpI" value="${esc(b ? b.info || "" : "")}" placeholder="Notiz (freiwillig)" maxlength="200" aria-label="Notiz">
      <button class="btn primary" type="submit">Speichern</button><button class="btn" type="button" data-lp="zu">Abbrechen</button></form>`;
  function planPanel(now) {
    const wd = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], tagTxt = d => { const x = new Date(d + "T12:00:00"); return wd[x.getDay()] + " " + d.slice(8, 10) + "." + d.slice(5, 7) + "."; };
    const heute = heuteTag(), L = lpListe(now), da = L.filter(b => !b.weg);
    const G = { offen: da.filter(b => !b.fertig), fertig: da.filter(b => b.fertig), weg: L.filter(b => b.weg) };
    if (!G[lpSicht].length) lpSicht = "offen";
    const l = G[lpSicht], zeigen = lpAlle || lpSicht !== "offen" ? l : l.slice(0, 8), alt = G.offen.filter(b => b.tag < heute).length;
    const kn = (act, b, ic, t) => `<button class="ib" type="button" data-lp="${act}" data-id="${esc(b.id)}" title="${t}" aria-label="${t}: ${esc(b.w)}">${ic}</button>`;
    let last = "";
    const li = b => {
      const kopf = b.tag !== last ? `<li class="lp-tag">${tagTxt(b.tag)}${b.tag === heute ? " · heute" : lpSicht === "offen" && b.tag < heute ? ` · <span class="lp-alt">überfällig</span>` : ""}</li>` : ""; last = b.tag;
      if (lpForm === b.id) return kopf + `<li class="qlrow">${lpFormHtml(b)}</li>`;
      const start = lpSicht === "offen" ? `<button class="ib" type="button" data-fk-mit="${esc(b.w)}" data-fk-f="${esc(b.f || "")}" title="Block starten" ${b.lauf ? "disabled" : ""}>${I("play", 13)}</button>` : "";
      const akt = lpSicht === "weg" ? kn("zurueck", b, "↺", "Wiederherstellen") : (lpSicht === "fertig" ? kn("auf", b, "↺", "Wieder öffnen") : kn("ok", b, "✓", "Erledigt")) + kn("ed", b, "✎", "Bearbeiten") + kn("weg", b, "✕", "Löschen");
      return kopf + `<li class="qlrow">${start}<span class="qlt">${esc(b.w)}<small>${esc(fachName(b.f))}${b.info ? " · " + esc(b.info) : ""} · ca. ${+b.min || 0} Min${b.lauf ? " · läuft" : b.ms ? " · bisher " + minTxt(b.ms) : ""}</small></span><span class="ql-act">${akt}</span></li>`;
    };
    const weg = lpWeg && L.find(b => b.id === lpWeg && b.weg);
    const chip = (k, t) => G[k].length || k === "offen" ? `<button class="chip${lpSicht === k ? " on" : ""}" type="button" data-lp="sicht" data-id="${k}" aria-pressed="${lpSicht === k}">${t} ${G[k].length}</button>` : "";
    return `<section class="panel" id="lpPanel"><div class="ph"><h3>Lernplan</h3><button class="chip" type="button" data-lp="neu">+ Block</button></div>
      <div class="lp-bar">${chip("offen", "Offen")}${chip("fertig", "Erledigt")}${chip("weg", "Gelöscht")}${alt && lpSicht === "offen" ? `<button class="lk" type="button" data-lp="heute">${alt} überfällige auf heute</button>` : ""}</div>
      ${lpForm === "neu" ? lpFormHtml(null) : ""}${weg ? `<p class="lp-undo" role="status">„${esc(weg.w)}“ gelöscht. <button class="lk" type="button" data-lp="zurueck" data-id="${esc(weg.id)}">Rückgängig</button></p>` : ""}
      <ul class="ql-list">${zeigen.map(li).join("")}</ul>${l.length ? "" : `<p class="meta">Nichts offen.</p>`}
      ${lpSicht === "offen" && l.length > 8 ? `<p class="meta"><button class="lk" type="button" data-lp="alle">${lpAlle ? "Weniger anzeigen" : `Alle ${l.length} anzeigen`}</button></p>` : ""}</section>`;
  }
  function lpKlick(act, id) {
    if (act !== "weg") lpWeg = null;
    if (act === "neu") lpForm = lpForm === "neu" ? null : "neu";
    else if (act === "ed") lpForm = id;
    else if (act === "zu") lpForm = null;
    else if (act === "sicht") { lpSicht = id; lpForm = null; }
    else if (act === "alle") lpAlle = !lpAlle;
    else if (act === "ok") lpAendern(id, { ok: true });
    else if (act === "auf") lpAendern(id, { ok: false });
    else if (act === "weg") { lpAendern(id, { weg: 1 }); lpWeg = id; }
    else if (act === "zurueck") lpAendern(id, { weg: 0 });
    else if (act === "heute") { const h = heuteTag(); lpListe(Date.now()).filter(b => !b.weg && !b.fertig && b.tag < h).forEach(b => lpAendern(b.id, { tag: h })); }
    U.rerender();
    if (lpForm) { const w = $("#lpW"); if (w) w.focus(); }
  }
  function lpSpeichern(form) {
    const w = $("#lpW").value.trim(), min = parseInt($("#lpM").value, 10), tag = $("#lpT").value;
    if (!w || !tag || !(min > 0)) return;
    lpAendern(form.dataset.id || "e" + Date.now(), { w, tag, min, f: $("#lpF").value, info: $("#lpI").value.trim() });
    lpForm = null; U.rerender();
  }

  U.views.fokus = () => {
    const now = Date.now(), c = cfg(), qc = qcfg();
    const heute = agg(sitzungen(heuteTag()), now), woche = agg(sitzungen(vorTagen(7)), now);
    const kpis = `<div class="kpis">
      <div class="kpi accent"><div class="n" data-fk="heute">${minTxt(heute.netto)}</div><div class="l">Heute gelernt</div><div class="s">Tagesziel ${minTxt(qc.ziel * 60e3)}</div></div>
      <div class="kpi"><div class="n">${minTxt(woche.netto)}</div><div class="l">Letzte 7 Tage</div><div class="s">Ø ${minTxt(woche.netto / 7)} pro Tag</div></div>
      <div class="kpi"><div class="n">${heute.laengster ? minTxt(heute.laengster) : "–"}</div><div class="l">Längster Block heute</div><div class="s">${heute.n} ${heute.n === 1 ? "Sitzung" : "Sitzungen"}</div></div></div>`;
    const ein = `<div class="fk-set"><label>Tagesziel <input type="number" id="qlZiel" min="10" max="900" step="5" value="${qc.ziel}" style="width:80px"> Min</label>
      <label>Hinweis nach <select id="fkBlock">${[0, 25, 45, 50, 60, 90].map(v => `<option value="${v}"${v === c.block ? " selected" : ""}>${v ? v + " Min am Stück" : "aus"}</option>`).join("")}</select></label>
      <label>Leerlauf nach <select id="fkIdleMin">${[1, 2, 3, 5, 10].map(v => `<option value="${v}"${v === c.idleMin ? " selected" : ""}>${v} Min</option>`).join("")}</select></label>
      <div class="fk-idle"><button class="btn" type="button" id="fkIdle">${c.idle ? "Leerlauf-Erkennung: an" : "Leerlauf-Erkennung aktivieren"}</button><span class="meta" id="fkIdleMsg">${window.IdleDetector ? "Zeit ohne Tastatur und Maus am Rechner wird nicht mitgezählt." : "Nur in Edge oder Chrome."}</span></div>
      <button class="btn" type="button" id="fkNotif">Benachrichtigung für den Pausen-Hinweis erlauben</button></div>`;
    const html = U.head({ title: "Tracken", lead: "Was du liest und lernst, mit Start, Pausen und Ende. " + (U.web ? "Die Blöcke stehen danach im Google-Kalender." : "Sie werden in den Google-Kalender übertragen.") }) + kpis +
      `<div class="split"><div class="stack">${sitzungsPanel(now)}
        <section class="panel"><div class="ph"><h3>Letzte 14 Tage</h3><button class="chip" type="button" id="fkView">Tabelle</button></div>${verlaufChart(now)}</section></div>
        <aside class="rail">${U.kalender ? U.kalender.planPanel() : ""}${planPanel(now)}${zuletztPanel(now)}<section class="panel"><div class="ph"><h3>Einstellungen</h3></div>${ein}</section></aside></div>`;
    return { html, wire() {
      const v = $("#fkView"); if (v) v.onclick = () => { const t = $("#fkTab"); t.hidden = !t.hidden; $("#fkChart").hidden = !t.hidden; v.textContent = t.hidden ? "Tabelle" : "Diagramm"; };
      $$("[data-fk-del]").forEach(b => b.onclick = () => {
        const [d, t] = b.dataset.fkDel.split("|");
        if (!confirm("Diesen Eintrag löschen?")) return;
        const weg = dayList(d).find(s => String(s.t) === t);
        if (U.web && weg) store().set("kal:weg", JSON.stringify(J(store().get("kal:weg"), []).concat(String(weg.kt || weg.t))));   // Kalender-Termin mit entfernen
        putDay(d, dayList(d).filter(s => String(s.t) !== t)); U.rerender();
      });
      $$("[data-fk-ed]").forEach(b => b.onclick = () => { bearb = b.dataset.fkEd; U.rerender(); const w = $("#qledM"); if (w) w.focus(); });
      const ed = $("#qlEd"); if (ed) {
        ed.onsubmit = e => { e.preventDefault(); bearbSpeichern(ed); };
        $("#qledX").onclick = () => { bearb = null; U.rerender(); };
        ed.onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); bearb = null; U.rerender(); } };
      }
      $$("[data-ql-tag]").forEach(b => b.onclick = () => { bearb = null; const n = C.addDays(tagSicht || heuteTag(), +b.dataset.qlTag); tagSicht = n >= heuteTag() ? null : n; U.rerender(); });
      const man = $("#qlMan"); if (man) man.onsubmit = e => {
        e.preventDefault();
        const tag = tagSicht || heuteTag(), at = hhmm => amTag(tag, hhmm);
        const a = at($("#qlmV").value), b = at($("#qlmB").value);
        if (b <= a) return alert("„bis“ muss nach „von“ liegen.");
        if (b > Date.now()) return alert("Das Ende liegt in der Zukunft.");
        const l = dayList(tag); l.push({ t: a, e: b, f: $("#qlmF").value || null, w: $("#qlmW").value.trim(), p: [], man: true }); putDay(tag, l);
        wechsel();
      };
      const z = $("#qlZiel"); if (z) z.onchange = () => { const n = parseInt(z.value, 10); if (n > 0) { const o = qcfg(); o.ziel = n; store().set("q:cfg", JSON.stringify(o)); wechsel(); } };
      const bl = $("#fkBlock"); if (bl) bl.onchange = () => { const c2 = cfg(); c2.block = +bl.value; setCfg(c2); nudge = false; };
      const im = $("#fkIdleMin"); if (im) im.onchange = () => { const c2 = cfg(); c2.idleMin = +im.value; setCfg(c2); if (c2.idle) idleAn(false); };
      const ib = $("#fkIdle"); if (ib) ib.onclick = async () => {
        const c2 = cfg();
        if (c2.idle) { idleAus(); c2.idle = false; setCfg(c2); ib.textContent = "Leerlauf-Erkennung aktivieren"; $("#fkIdleMsg").textContent = "Aus."; return; }
        const fehler = await idleAn(true);
        c2.idle = !fehler; setCfg(c2);
        ib.textContent = c2.idle ? "Leerlauf-Erkennung: an" : "Leerlauf-Erkennung aktivieren"; $("#fkIdleMsg").textContent = fehler || "An. Läuft nur, solange das Portal geöffnet ist.";
      };
      const nb = $("#fkNotif"); if (nb) nb.onclick = async () => { try { const p = await Notification.requestPermission(); nb.textContent = p === "granted" ? "Benachrichtigung erlaubt" : "Benachrichtigung nicht erlaubt"; } catch (e) { nb.textContent = "Nicht verfügbar"; } };
    } };
  };

  document.addEventListener("click", e => {
    const m = e.target.closest("[data-fk-mit]");
    if (m) { e.preventDefault(); return aktion("mit", { w: m.dataset.fkMit, f: m.dataset.fkF || "" }); }
    const lp = e.target.closest("[data-lp]");
    if (lp) { e.preventDefault(); return lpKlick(lp.dataset.lp, lp.dataset.id); }
    const b = e.target.closest("[data-fk-act]"); if (!b) return;
    e.preventDefault();
    aktion(b.dataset.fkAct);
  });
  document.addEventListener("submit", e => { if (e.target.id === "lpForm") { e.preventDefault(); lpSpeichern(e.target); } });
  document.addEventListener("change", e => {
    if (e.target.id === "qlbW" || e.target.id === "qlvW") aendern("w", e.target.value);
    else if (e.target.id === "qlbF" || e.target.id === "qlvF") aendern("f", e.target.value);
  });
  document.addEventListener("input", e => { if (e.target.id === "qlbW" || e.target.id === "qlvW") e.target.classList.remove("leer"); });
  document.addEventListener("keydown", e => {
    if ((e.target.id === "qlbW" || e.target.id === "qlvW") && e.key === "Enter") { e.preventDefault(); if (!run()) aktion("start"); else e.target.blur(); return; }
    if (!$("#qlvoll")) return;
    const a = document.activeElement, tippt = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (e.key === "Escape") { e.preventDefault(); aktion("zu"); }
    else if (e.key === " " && !tippt) { e.preventDefault(); const r = run(); aktion(!r ? "start" : offen(r) ? "weiter" : "pause"); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  window.addEventListener("beforeunload", () => { const r = run(); if (r) { r.last = Date.now(); setRun(r); } });

  function migrieren() {
    if (store().get("q:vorher") != null) return;
    const qs = J(store().get("q:quests"), []), v = {};
    J(store().get("q:tasks"), []).forEach(t => { if (t.vorher) { const q = qs.find(x => x.id === t.q); v[key(q && q.f, t.title)] = t.vorher; } });
    if (Object.keys(v).length) store().set("q:vorher", JSON.stringify(v));
  }
  migrieren();   // schon beim Laden, damit die erste Seite die Gesamtzeiten kennt
  function boot() {
    const r = run();
    if (r) { const l = luecke(r, Date.now()); if (l !== "ende") { r.last = Date.now(); setRun(r); } ticker(); if (l) wechsel(); }
    if (cfg().idle) idleAn(false);
    renderVoll();
    paint();
  }
  function letzte() {
    const r = run();
    if (r && r.w) return { w: r.w, f: r.f || "", laeuft: true };
    const w = (LS.get("uni:fokus:w") || "").trim();
    return w ? { w, f: LS.get("uni:fokus:fach") || "", laeuft: false } : null;
  }
  function zurueck(bleiben) {
    const l = letzte(); if (!l) return;
    if (l.laeuft) aktion("weiter"); else aktion("mit", { w: l.w, f: l.f });
    if (!bleiben) location.hash = "#/";
  }
  function status() {
    const r = run(), now = Date.now();
    return r ? { z: zustand(r), w: r.w, f: r.f || "", ms: gesamtMs(r, now) } : { z: "aus" };
  }
  U.fokus = {
    barHtml, paint, boot, aktion, intervalle, sitzungen, addSession, letzte, zurueck, status, minTxt: ms => minTxt(ms),
    heuteText() { const a = agg(sitzungen(heuteTag()), Date.now()); return a.n ? "Getrackt " + minTxt(a.netto) : ""; }
  };
})();
