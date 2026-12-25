(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc, $ = U.$, $$ = U.$$, V = U.views, I = U.icon;

  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const belId = (modul, sem, name) => `${modul || slug(name)}@${sem}`;
  const bOf = e => U.belegungen.find(b => b.modul === e.modul && b.semester === e.semester);
  const fachName = e => { if (!e.modul) return "Allgemeines"; const b = bOf(e); return b ? b.name : (U.belegungen.find(x => x.modul === e.modul) || { name: e.modul }).name + " (" + C.semLabel(e.semester) + ")"; };
  const sortedBel = () => U.belegungen.slice().sort((a, b) => C.semIdx(b.semester) - C.semIdx(a.semester) || a.name.localeCompare(b.name, "de"));
  const semList = () => { const s = [...new Set(U.belegungen.map(b => b.semester).concat([C.currentSem()]))]; return s.sort((a, b) => C.semIdx(b) - C.semIdx(a)); };
  const fachOptions = (sem, extra) => {
    const o = [{ v: "", t: "Allgemeines (kein Fach)" }];
    sortedBel().filter(b => !sem || b.semester === sem || (extra && b.id === extra)).forEach(b => o.push({ v: b.id, t: `${b.name} · ${C.semLabel(b.semester)}` }));
    return o;
  };
  const nowFach = () => C.faecherIn(C.currentSem());
  const main = () => $("#main");
  const panel = (title, body, opt) => `<section class="panel${opt && opt.cls ? " " + opt.cls : ""}"${opt && opt.id ? ` id="${opt.id}"` : ""}><div class="ph"><h3>${title}</h3>${opt && opt.right ? opt.right : ""}</div>${body}</section>`;

  function addEntry(e) {
    U.tagebuch.push(e); U.save("tagebuch");
  }
  function entryFromForm(f, old) {
    const b = f.fach ? C.belegung(f.fach) : null;
    const e = { datum: f.datum, modul: b ? b.modul : (old && old.fach_orphan ? old.modul : null), semester: b ? b.semester : C.semOf(f.datum), min: f.min || 0, was: f.was || "" };
    if (f.kommentar) e.kommentar = f.kommentar;
    if (!b) e.allgemein = true;
    return e;
  }

  function lastFach() {
    const cur = C.currentSem();
    for (let i = U.tagebuch.length - 1; i >= 0; i--) { const e = U.tagebuch[i]; if (e.modul && e.semester === cur) { const b = bOf(e); if (b) return b.id; } }
    return nowFach().length ? nowFach()[0].id : "";
  }
  function quickForm(defaultBel) {
    const t = +U.LS.get("uni:timer") || 0;
    return `<form class="qform" id="qf">
      <label class="qd">Datum<input type="date" id="qd" value="${C.today()}"></label>
      <label class="qm">Minuten<input type="number" id="qm" min="1" step="1" placeholder="45"></label>
      <label class="qfach">Fach<select id="qfach">${fachOptions(null).filter(o => o.v === "" || (C.belegung(o.v) && (C.belegung(o.v).semester === C.currentSem() || o.v === defaultBel))).map(o => `<option value="${esc(o.v)}" ${o.v === defaultBel ? "selected" : ""}>${esc(o.t)}</option>`).join("")}</select></label>
      <label class="grow">Was habe ich gemacht?<input type="text" id="qw" list="qwl" placeholder="z. B. Lektion 2 lesen" autocomplete="off"></label>
      <button type="submit" class="btn primary">${I("check", 16)}Eintragen</button>
      <span class="qtimer"><span class="timer" id="qt">${t ? "…" : ""}</span><button type="button" class="btn" id="qtb">${I("clock", 16)}${t ? "Stopp" : "Timer starten"}</button></span>
    </form><datalist id="qwl">${[...new Set(U.tagebuch.slice(-200).map(e => e.was).filter(Boolean))].slice(-30).map(w => `<option value="${esc(w)}">`).join("")}</datalist>`;
  }
  let timerHandle = null;
  function wireQuick() {
    const f = $("#qf"); if (!f) return;
    const tb = $("#qtb"), tt = $("#qt");
    const lab = (stop) => { tb.innerHTML = I("clock", 16) + (stop ? "Stopp" : "Timer starten"); };
    const tick = () => {
      if (!document.body.contains(tt)) { clearInterval(timerHandle); return; }
      const st = +U.LS.get("uni:timer") || 0; if (!st) { tt.textContent = ""; return; }
      const s = Math.floor((Date.now() - st) / 1000); tt.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
    };
    clearInterval(timerHandle); timerHandle = setInterval(tick, 1000); tick();
    tb.onclick = () => {
      const st = +U.LS.get("uni:timer") || 0;
      if (!st) { U.LS.set("uni:timer", String(Date.now())); lab(true); tick(); }
      else { $("#qm").value = Math.max(1, Math.round((Date.now() - st) / 60000)); U.LS.del("uni:timer"); lab(false); tt.textContent = ""; $("#qw").focus(); }
    };
    f.onsubmit = e => {
      e.preventDefault();
      const m = +$("#qm").value; if (!m) { $("#qm").focus(); return; }
      addEntry(entryFromForm({ datum: $("#qd").value || C.today(), fach: $("#qfach").value, min: m, was: $("#qw").value.trim() }));
      U.rerender();
    };
  }

  function entryDialog(e, after) {
    const isNew = !e;
    const cur = e ? (bOf(e) || {}).id || "" : "";
    const orphan = e && e.modul && !bOf(e);
    const opts = fachOptions(null, cur);
    if (orphan) opts.push({ v: "__orphan", t: fachName(e) });
    U.dialog({
      title: isNew ? "Lerneinheit eintragen" : "Lerneinheit bearbeiten",
      values: e ? { datum: e.datum, fach: orphan ? "__orphan" : cur, min: e.min, was: e.was, kommentar: e.kommentar || "" } : { datum: C.today(), fach: "", min: null, was: "", kommentar: "" },
      fields: [
        { k: "datum", label: "Datum", type: "date", req: true },
        { k: "fach", label: "Fach", type: "select", options: opts },
        { k: "min", label: "Dauer in Minuten", type: "number", step: "0.5", req: true },
        { k: "was", label: "Was", type: "text" },
        { k: "kommentar", label: "Kommentar", type: "textarea" }
      ],
      onSave: f => {
        let n;
        if (f.fach === "__orphan") { n = { datum: f.datum, modul: e.modul, semester: e.semester, min: f.min || 0, was: f.was || "" }; if (f.kommentar) n.kommentar = f.kommentar; }
        else n = entryFromForm(f, e);
        if (e && e.quelle) { n.quelle = e.quelle; n.angepasst = true; }   // von Hand geändert: nicht mehr automatisch überschreiben
        if (e) U.tagebuch[U.tagebuch.indexOf(e)] = n; else U.tagebuch.push(n);
        U.save("tagebuch"); (after || U.rerender)();
      },
      onDelete: e ? () => { U.tagebuch.splice(U.tagebuch.indexOf(e), 1); U.save("tagebuch"); (after || U.rerender)(); } : null
    });
  }

  function entriesTable(list, limit, key) {
    const rows = list.slice().sort((a, b) => b.datum.localeCompare(a.datum) || U.tagebuch.indexOf(b) - U.tagebuch.indexOf(a));
    const shown = rows.slice(0, limit);
    return `<table class="tbl"><tr><th>Datum</th><th>Fach</th><th class="r">Dauer</th><th>Was</th><th>Kommentar</th></tr>` +
      shown.map(e => { const b = bOf(e); return `<tr class="klick" data-i="${U.tagebuch.indexOf(e)}"><td>${C.fmtDate(e.datum)}</td><td><span class="fdot" style="background:${b ? U.fachFarbe(b.id) : "var(--series-8)"};display:inline-block;margin-right:8px"></span>${esc(e.modul ? U.shortName(fachName(e)) : "Allgemeines")}</td><td class="r">${C.hm(e.min)}</td><td>${esc(e.was)}</td><td class="meta">${esc(e.kommentar || "")}</td></tr>`; }).join("") +
      `</table>` + (rows.length > limit ? `<button class="btn more" type="button" data-more="${key}">Mehr anzeigen (${rows.length - limit} weitere)</button>` : "");
  }
  function wireEntries(root) {
    $$("tr.klick[data-i]", root).forEach(tr => tr.onclick = () => entryDialog(U.tagebuch[+tr.dataset.i]));
  }

  const dayWord = d => d === 1 ? "1 Tag" : d + " Tage";
  function fachKarte(b) {
    const pl = U.plugins[b.id], d = b.klausur ? C.daysTo(b.klausur) : null, mm = C.minutenMap();
    const chip = d != null && d >= 0 ? `<a class="chip-ex" href="${U.fachHref(b.id)}">${dayWord(d)} bis zur Klausur</a>` : "";
    if (pl && pl.heute) return `<section class="panel fachcard"><div class="ph"><h3><span class="fdot" style="background:${U.fachFarbe(b.id)}"></span>${esc(pl.titel || b.name)}</h3>${chip}</div>${pl.heute()}</section>`;
    const h = C.stunden(b, mm);
    return `<section class="panel fachcard"><div class="ph"><h3><span class="fdot" style="background:${U.fachFarbe(b.id)}"></span>${esc(b.name)}</h3>${chip}</div>
      <div class="fc-stats"><div class="fcs"><b>${C.num(h, 1)} h</b><span>investiert</span></div><div class="fcs"><b>${b.credits || "–"}</b><span>Credits</span></div><div class="fcs"><b>${d != null && d >= 0 ? d : "–"}</b><span>Tage bis zur Klausur</span></div></div>
      <div class="fc-cta"><a class="btn" href="${U.fachHref(b.id, "verlauf")}">Lernzeit &amp; Tests</a></div></section>`;
  }
  V[""] = () => {
    const today = C.today(), ws = C.weekStart(today), sem = C.currentSem();
    const mins = f => U.tagebuch.filter(f).reduce((a, e) => a + (+e.min || 0), 0);
    const tm = mins(e => e.datum === today), wm = mins(e => e.datum >= ws), sm = mins(e => e.semester === sem);
    const kl = C.naechsteKlausur();
    const wish = U.lernwuensche;
    const fs = C.faecherIn(sem);
    const pluginFach = fs.find(b => U.plugins[b.id] && U.plugins[b.id].ueben);
    const date = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const open = wish.filter(w => !w.erledigt).length;
    const html = U.head({ crumb: esc(date), title: "Heute", lead: `${esc(C.semLabel(sem))}${kl[0] ? ` · ${dayWord(C.daysTo(kl[0].klausur))} bis ${esc(U.shortName(kl[0].name))}` : ""}`,
        actions: pluginFach ? `<a class="btn primary" href="${U.plugins[pluginFach.id].ueben}">${I("bolt", 16)}Aufgaben üben</a>` : "" }) +
      `<div class="kpis">
        <div class="kpi accent"><div class="n">${C.hm(tm)}</div><div class="l">Heute gelernt</div>${U.fokus && U.fokus.heuteText() ? `<div class="s"><a href="#/fokus">${U.fokus.heuteText()}</a></div>` : ""}</div>
        <div class="kpi"><div class="n">${C.hm(wm)}</div><div class="l">Diese Woche</div><div class="s">seit ${C.fmtDate(ws)}</div></div>
        <div class="kpi"><div class="n">${C.num(sm / 60, 1)} h</div><div class="l">Semester ${esc(C.semLabel(sem))}</div></div>
        <div class="kpi"><div class="n">${kl[0] ? C.daysTo(kl[0].klausur) : "–"}</div><div class="l">${kl[0] ? "Tage bis " + esc(U.shortName(kl[0].name)) : "Keine Klausur eingetragen"}</div>${kl[0] ? `<div class="s">${C.fmtDate(kl[0].klausur)}</div>` : ""}</div>
      </div>
      <div class="split"><div class="stack">${fs.map(fachKarte).join("")}
        <section class="panel flat"><div class="ph"><h3>Zuletzt gelernt</h3><a href="#/tagebuch">Ganzes Lerntagebuch ${I("arrow", 14)}</a></div>${entriesTable(U.tagebuch, 8, "heute")}</section></div>
        <aside class="rail">
          <section class="panel formpanel"><div class="ph"><h3>Lerneinheit eintragen</h3></div>${quickForm(lastFach())}</section>
          <section class="panel"><div class="ph"><h3>Klausuren</h3><a href="#/klausuren">Alle</a></div>${kl.length ? `<div class="exlist">${kl.slice(0, 5).map(b => `<a class="exitem" href="${U.fachHref(b.id)}"><span class="exd"><b>${C.daysTo(b.klausur)}</b><span>Tage</span></span><span class="exn"><b>${esc(U.shortName(b.name))}</b><span>${C.fmtDate(b.klausur)}${C.fmtTime(b.klausur) ? " · " + C.fmtTime(b.klausur) : ""}</span></span></a>`).join("")}</div>` : '<p class="meta">Keine anstehenden Klausuren. Termine unter „Studium“ bei der Belegung eintragen.</p>'}</section>
          <section class="panel"><div class="ph"><h3>Was ich lernen will</h3><span class="meta">${open} offen</span></div><ul class="tasks wish" id="wish">${wish.map((w, i) => `<li><label><input type="checkbox" data-w="${i}" ${w.erledigt ? "checked" : ""}><span>${esc(w.text)}</span></label><button class="x" type="button" data-x="${i}" title="Entfernen" aria-label="Entfernen">✕</button></li>`).join("")}</ul>
            <form class="qform" id="wf" style="margin-top:12px;flex-wrap:nowrap"><label class="grow" style="flex:1"><input type="text" id="wt" placeholder="Neuer Lernwunsch …" style="width:100%"></label><button class="btn" type="submit">${I("plus", 16)}</button></form></section>
        </aside></div>`;
    return {
      html, wire() {
        wireQuick(); wireEntries(main());
        $$("tr[data-go]").forEach(tr => tr.onclick = () => { location.hash = tr.dataset.go; });
        $$("#wish input[data-w]").forEach(cb => cb.onchange = () => { wish[+cb.dataset.w].erledigt = cb.checked; U.save("lernwuensche"); U.rerender(); });
        $$("#wish [data-x]").forEach(b => b.onclick = () => { wish.splice(+b.dataset.x, 1); U.save("lernwuensche"); U.rerender(); });
        $("#wf").onsubmit = e => { e.preventDefault(); const t = $("#wt").value.trim(); if (t) { wish.push({ text: t, erledigt: false }); U.save("lernwuensche"); U.rerender(); } };
      }
    };
  };

  U.belDialog = b => belDialog(b);
  function belDialog(b) {
    const phases = [...new Set(U.belegungen.map(x => x.phase).filter(Boolean))];
    const sems = []; const lo = Math.min(...U.belegungen.map(x => C.semIdx(x.semester)), C.semIdx(C.currentSem())), hi = Math.max(...U.belegungen.map(x => C.semIdx(x.semester)), C.semIdx(C.currentSem())) + 4;
    for (let i = hi; i >= lo; i--) { const y = Math.floor(i / 2), wi = i % 2 === 1; sems.push({ v: wi ? `WiSe${String(y % 100).padStart(2, "0")}-${String((y + 1) % 100).padStart(2, "0")}` : `SoSe${String(y % 100).padStart(2, "0")}`, t: "" }); }
    sems.forEach(s => { s.t = C.semLabel(s.v); });
    const st = b ? (C.status(b) === "nicht angetreten" ? "offen" : C.status(b)) : "offen";
    U.dialog({
      title: b ? "Belegung bearbeiten" : "Belegung hinzufügen",
      values: b ? Object.assign({}, b, { status: st }) : { modul: "", name: "", semester: C.currentSem(), phase: "Zweite Studienphase", credits: 10, status: "offen", note: null, noteRelevant: true, klausur: "" },
      fields: [
        { k: "modul", label: "Modulnummer (leer bei Platzhaltern)", type: "text" },
        { k: "name", label: "Name", type: "text", req: true },
        { k: "semester", label: "Semester", type: "select", options: sems },
        { k: "phase", label: "Phase", type: "text", list: "phl" },
        { k: "credits", label: "Credits", type: "number", step: "1" },
        { k: "status", label: "Status", type: "select", options: [{ v: "offen", t: "offen / läuft" }, { v: "bestanden", t: "bestanden" }, { v: "nicht bestanden", t: "nicht bestanden" }] },
        { k: "note", label: "Note", type: "number", step: "0.1", hint: "leer lassen, wenn unbenotet oder offen" },
        { k: "noteRelevant", label: "Note zählt für den Schnitt", type: "checkbox" },
        { k: "klausur", label: "Klausurtermin", type: "date", enc: v => v ? String(v).slice(0, 10) : "", dec: v => v ? v + ((b && b.klausur && b.klausur.slice(0, 10) === v) ? b.klausur.slice(10) : "") : null }
      ],
      onSave: f => {
        const n = Object.assign({}, b || {}, f);
        n.modul = String(f.modul || "").trim() || slug(f.name);
        n.id = belId(n.modul, n.semester, n.name); n.semesterNr = C.semNr(n.semester);
        n.bestanden = f.status === "bestanden" ? true : f.status === "nicht bestanden" ? false : null;
        n.angetreten = f.status !== "offen";
        delete n.status;
        if (b) { const old = b.id; U.belegungen[U.belegungen.indexOf(b)] = n; if (old !== n.id) U.aufgaben.forEach(a => { if (a.belegung === old) a.belegung = n.id; }); U.save("aufgaben"); }
        else U.belegungen.push(n);
        U.save("belegungen"); U.rerender();
      },
      onDelete: b ? () => { U.belegungen.splice(U.belegungen.indexOf(b), 1); U.save("belegungen"); U.rerender(); } : null
    });
    if (!$("#phl")) { const dl = document.createElement("datalist"); dl.id = "phl"; dl.innerHTML = phases.map(p => `<option value="${esc(p)}">`).join(""); document.body.appendChild(dl); }
  }

  const stf = { q: "", f: "alle" };
  V.studium = () => {
    const S = U.studium, mm = C.minutenMap();
    const cr = C.credits(), pct = 100 * cr / S.creditsZiel, sch = C.schnitt(), h = C.stundenGesamt();
    const sem = C.currentSem(), nr = C.semNr(sem), soll = nr ? Math.min(S.creditsZiel, (nr - 1) * S.creditsProSemester) : null;
    const FILTER = [["alle", "Alle"], ["offen", "Laufend und offen"], ["bestanden", "Bestanden"], ["nicht bestanden", "Nicht bestanden"]];
    const passt = b => {
      const st = C.status(b);
      const okF = stf.f === "alle" || (stf.f === "offen" ? st === "offen" || st === "nicht angetreten" : st === stf.f);
      const q = stf.q.trim().toLowerCase();
      return okF && (!q || (b.name + " " + b.modul + " " + (b.phase || "")).toLowerCase().includes(q));
    };
    const tableHtml = () => {
      let rows = "", last = null, list = sortedBel().filter(passt);
      list.forEach(b => {
        if (b.semester !== last) {
          last = b.semester; const nrr = C.semNr(b.semester), same = list.filter(x => x.semester === b.semester);
          const cs = same.filter(x => x.bestanden).reduce((a, x) => a + (x.credits || 0), 0), hs = same.reduce((a, x) => a + C.stunden(x, mm), 0);
          rows += `<tr class="sem"><td colspan="8">${nrr ? nrr + ". Semester · " : ""}${esc(C.semLabel(b.semester))}<span class="meta" style="float:right;font-weight:500">${same.length} ${same.length === 1 ? "Modul" : "Module"} · ${cs} Credits bestanden${hs ? " · " + C.num(hs, 0) + " h" : ""}</span></td></tr>`;
        }
        const st = C.status(b), hh = C.stunden(b, mm);
        rows += `<tr class="klick" data-id="${esc(b.id)}"><td><a href="${U.fachHref(b.id)}"><strong>${esc(b.name)}</strong></a><div class="meta" style="font-size:.82rem">${esc(/^\d+$/.test(b.modul) ? b.modul : "")} ${esc(b.phase || "")}</div></td>
          <td class="r">${b.credits || ""}</td><td><span class="badge ${st === "bestanden" ? "ja" : st === "nicht bestanden" ? "nein" : ""}" style="white-space:nowrap">${st}</span></td>
          <td class="r">${b.note != null ? C.num(b.note, 1) : "–"}${b.note != null && !b.noteRelevant ? "*" : ""}</td>
          <td class="r">${hh ? C.num(hh, 1) : ""}</td><td class="r">${hh && b.credits ? C.num(hh / b.credits, 1) : ""}</td>
          <td>${b.klausur ? C.fmtDate(b.klausur) : ""}</td><td class="meta">${b.angetreten ? "angetreten" : ""}</td></tr>`;
      });
      return `<table class="tbl"><tr><th>Modul</th><th class="r">Credits</th><th>Status</th><th class="r">Note</th><th class="r">Stunden</th><th class="r">Std/Credit</th><th>Klausur</th><th></th></tr>${rows || '<tr><td colspan="8" class="meta">Keine Belegungen passen zum Filter.</td></tr>'}</table>`;
    };
    return {
      html: U.head({ title: "Studium", lead: "Alle Belegungen (Modul × Semester) mit Credits, Noten und investierter Zeit. Zeile anklicken zum Bearbeiten.", actions: `<button class="btn primary" id="addB" type="button">${I("plus", 16)}Belegung</button>` }) +
      `<div class="kpis">
        <div class="kpi accent"><div class="n">${cr} / ${S.creditsZiel}</div><div class="l">Credits geholt (${C.num(pct, 0)} %)</div><div class="bar" style="margin-top:12px"><i style="width:${Math.min(100, pct)}%"></i></div></div>
        <div class="kpi"><div class="n">${sch != null ? C.num(sch, 2) : "–"}</div><div class="l">Notenschnitt, nach Credits gewichtet</div></div>
        <div class="kpi"><div class="n">${C.num(h, 0)} h</div><div class="l">Stunden insgesamt</div><div class="s">${cr ? C.num(h / cr, 1) : "–"} Stunden pro Credit</div></div>
        <div class="kpi"><div class="n">${soll != null ? (cr >= soll ? "+" : "") + (cr - soll) : "–"}</div><div class="l">Credits gegenüber der Regelstudienzeit</div><div class="s">Soll vor ${esc(C.semLabel(sem))}: ${soll != null ? soll : "–"} (${S.creditsProSemester} pro Semester)</div></div>
      </div>
      <div class="tcard"><div class="tbar"><div class="seg2" id="stseg">${FILTER.map(([k, t]) => `<button type="button" data-f="${k}" class="${stf.f === k ? "on" : ""}">${t}</button>`).join("")}</div>
        <input type="search" class="search" id="stq" placeholder="Modul suchen …" value="${esc(stf.q)}" aria-label="Modul suchen"><span class="counter" id="stcnt"></span></div>
        <div id="sttab"></div></div>
      <p class="meta" style="margin-top:12px">* Note zählt nicht für den Schnitt</p>`,
      wire() {
        $("#addB").onclick = () => belDialog(null);
        const draw = () => {
          $("#sttab").innerHTML = tableHtml();
          $("#stcnt").textContent = U.belegungen.filter(passt).length + " von " + U.belegungen.length + " Belegungen";
          $$("#sttab tr.klick[data-id]").forEach(tr => tr.onclick = ev => { if (ev.target.closest("a")) return; belDialog(C.belegung(tr.dataset.id)); });
        };
        $$("#stseg button").forEach(b => b.onclick = () => { stf.f = b.dataset.f; $$("#stseg button").forEach(x => x.classList.toggle("on", x === b)); draw(); });
        $("#stq").oninput = e => { stf.q = e.target.value; draw(); };
        draw();
      }
    };
  };


  const tb = { sem: "alle", fach: "alle", q: "", limit: 100 };
  function weekSummary() {
    const today = C.today(), ws = C.weekStart(today), es = U.tagebuch.filter(e => e.datum >= ws);
    const groups = new Map();
    es.forEach(e => { const b = bOf(e), k = b ? b.id : "_allg"; const g = groups.get(k) || { name: b ? U.shortName(b.name) : "Allgemeines", color: b ? U.fachFarbe(b.id) : "var(--series-8)", min: 0 }; g.min += +e.min || 0; groups.set(k, g); });
    const arr = [...groups.values()].sort((a, b) => b.min - a.min), mx = Math.max(1, ...arr.map(g => g.min)), tot = arr.reduce((a, g) => a + g.min, 0);
    return `<section class="panel"><div class="ph"><h3>Diese Woche</h3><span class="meta">${C.hm(tot)}</span></div>${arr.length ? `<div class="weekbars">${arr.map(g => `<div class="wb"><div class="wl"><span>${esc(g.name)}</span><span>${C.hm(g.min)}</span></div><div class="wt"><i style="width:${Math.round(100 * g.min / mx)}%;background:${g.color}"></i></div></div>`).join("")}</div>` : '<p class="meta">Diese Woche noch nichts eingetragen.</p>'}</section>`;
  }
  V.tagebuch = () => {
    const sems = semList();
    const list = () => U.tagebuch.filter(e => (tb.sem === "alle" || e.semester === tb.sem) &&
      (tb.fach === "alle" || (tb.fach === "" ? !e.modul : (bOf(e) || {}).id === tb.fach)) &&
      (!tb.q || ((e.was || "") + " " + (e.kommentar || "")).toLowerCase().includes(tb.q.toLowerCase())));
    const l = list(), sum = l.reduce((a, e) => a + (+e.min || 0), 0);
    return {
      html: U.head({ title: "Lerntagebuch", lead: "Jede Lerneinheit mit Datum, Fach und Dauer. Daraus entstehen Stunden pro Fach und das Dashboard." }) +
      `<div class="split"><div class="stack"><div class="tcard"><div class="tbar"><select id="fs"><option value="alle">Alle Semester</option>${sems.map(s => `<option value="${s}" ${tb.sem === s ? "selected" : ""}>${esc(C.semLabel(s))}</option>`).join("")}</select>
        <select id="ff"><option value="alle">Alle Fächer</option><option value="" ${tb.fach === "" ? "selected" : ""}>Allgemeines</option>${sortedBel().filter(b => tb.sem === "alle" || b.semester === tb.sem).map(b => `<option value="${esc(b.id)}" ${tb.fach === b.id ? "selected" : ""}>${esc(U.shortName(b.name))} · ${esc(C.semLabel(b.semester))}</option>`).join("")}</select>
        <input type="search" class="search" id="fq" placeholder="Im Text suchen (Enter)" value="${esc(tb.q)}"><span class="counter">${l.length} Einträge · ${C.hm(sum)}</span></div>
        <div id="tbl">${entriesTable(l, tb.limit, "tb")}</div></div></div>
        <aside class="rail"><section class="panel formpanel"><div class="ph"><h3>Neue Lerneinheit</h3></div>${quickForm(lastFach())}</section>${weekSummary()}</aside></div>`,
      wire() {
        wireQuick(); wireEntries(main());
        $("#fs").onchange = e => { tb.sem = e.target.value; tb.fach = "alle"; tb.limit = 100; U.rerender(); };
        $("#ff").onchange = e => { tb.fach = e.target.value; tb.limit = 100; U.rerender(); };
        $("#fq").onkeydown = e => { if (e.key === "Enter") { tb.q = e.target.value; tb.limit = 100; U.rerender(); } };
        const m = $("[data-more]"); if (m) m.onclick = () => { tb.limit += 200; U.rerender(); };
      }
    };
  };

  const heatBg = p => `color-mix(in srgb, var(--series-1) ${Math.round(Math.max(0, Math.min(1, p)) * 80)}%, var(--panel))`;
  function testsPanel(sel) {
    const tests = U.selbsttests.filter(t => t.modul === sel.modul && t.semester === sel.semester);
    const nrs = [...new Set(tests.map(t => t.nr))].sort((a, b) => a - b), dates = [...new Set(tests.map(t => t.datum))].sort();
    const cell = (d, n) => { const t = tests.filter(x => x.datum === d && x.nr === n).pop(); return t ? `<td class="klick" data-t="${U.selbsttests.indexOf(t)}" style="background:${heatBg(t.prozent)};${t.prozent > 0.6 ? "color:#fff" : ""}" data-tip="${esc(C.fmtDate(d))}: Selbsttest ${n}, ${C.num(t.prozent * 100, 0)} %">${C.num(t.prozent * 100, 0)}</td>` : "<td></td>"; };
    return `<div class="ph"><h3>Selbsttests <span class="meta" style="font-weight:500">Prozent richtig</span></h3></div>${tests.length ? `<table class="tbl heat"><tr><th>Datum</th>${nrs.map(n => `<th class="c">Nr. ${n}</th>`).join("")}</tr>${dates.map(d => `<tr><td>${C.fmtDate(d)}</td>${nrs.map(n => cell(d, n)).join("")}</tr>`).join("")}</table>` : '<p class="meta">Noch keine Selbsttests eingetragen.</p>'}
      <form class="qform" id="stf" style="margin-top:16px"><label>Datum<input type="date" id="std" value="${C.today()}"></label><label>Selbsttest Nr.<input type="number" id="stn" min="1" style="width:100px"></label><label>Ergebnis in %<input type="number" id="stp" min="0" max="100" step="0.1" style="width:110px"></label><button class="btn" type="submit">${I("plus", 16)}Eintragen</button></form>`;
  }
  function wireTests(sel) {
    const f = $("#stf"); if (!f) return;
    f.onsubmit = e => { e.preventDefault(); const n = +$("#stn").value, p = $("#stp").value; if (!n || p === "") return; U.selbsttests.push({ datum: $("#std").value, modul: sel.modul, semester: sel.semester, nr: n, prozent: +p / 100 }); U.save("selbsttests"); U.rerender(); };
    $$("td[data-t]").forEach(td => td.onclick = () => { const t = U.selbsttests[+td.dataset.t]; U.dialog({ title: "Selbsttest bearbeiten", values: { prozent: t.prozent * 100, datum: t.datum, nr: t.nr }, fields: [{ k: "datum", label: "Datum", type: "date" }, { k: "nr", label: "Nr.", type: "number" }, { k: "prozent", label: "Ergebnis in %", type: "number", step: "0.1" }], onSave: v => { Object.assign(t, { datum: v.datum, nr: v.nr, prozent: v.prozent / 100 }); U.save("selbsttests"); U.rerender(); }, onDelete: () => { U.selbsttests.splice(U.selbsttests.indexOf(t), 1); U.save("selbsttests"); U.rerender(); } }); });
  }
  const latestTasks = id => {
    const m = new Map();
    U.aufgaben.forEach((a, i) => { if (a.belegung !== id) return; const k = a.thema + "|" + a.aufgabe, o = m.get(k); if (!o || a.datum >= o.datum) m.set(k, a); });
    return [...m.values()];
  };
  let onlyOpen = false;
  function aufgabenPanel(id) {
    const all = latestTasks(id), tasks = all.filter(a => !onlyOpen || !a.richtig);
    const themen = [...new Set(tasks.map(a => a.thema))];
    const ok = all.filter(a => a.richtig).length;
    return `<div class="ph"><h3>Aufgabentracker</h3><span class="meta">${all.length ? `${ok} von ${all.length} zuletzt richtig (${Math.round(100 * ok / all.length)} %)` : ""}</span></div>
      <p class="meta" style="margin:0 0 10px">Zählt je Aufgabe den neuesten Versuch. Aufgabe anklicken, um einen neuen Versuch einzutragen.</p>
      <div class="toolbar"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="oo" ${onlyOpen ? "checked" : ""}> nur noch nicht richtige zeigen</label></div>
      ${themen.length ? `<table class="tbl"><tr><th>Thema</th><th>Aufgaben</th><th class="r">Quote</th></tr>${themen.map(t => { const ts = all.filter(a => a.thema === t), q = ts.filter(a => a.richtig).length; return `<tr><td>${esc(t)}</td><td><div class="chips">${tasks.filter(a => a.thema === t).map(a => `<button class="ach ${a.richtig ? "ok" : "no"}" type="button" data-a="${U.aufgaben.indexOf(a)}" data-tip="${esc(a.aufgabe)}: zuletzt ${a.richtig ? "richtig" : "falsch"} am ${C.fmtDate(a.datum)}">${a.richtig ? "✓" : "✗"} ${esc(a.aufgabe)}</button>`).join("")}</div></td><td class="r">${Math.round(100 * q / ts.length)} %</td></tr>`; }).join("")}</table>` : '<p class="meta">Keine Aufgaben.</p>'}
      <form class="qform" id="af" style="margin-top:16px"><label>Thema<input type="text" id="at" list="atl" style="width:160px"></label><datalist id="atl">${[...new Set(all.map(a => a.thema))].map(t => `<option value="${esc(t)}">`).join("")}</datalist>
        <label>Aufgabe<input type="text" id="an" placeholder="z. B. EA 2 A3b" style="width:150px"></label><label>Ergebnis<select id="ar"><option value="1">richtig</option><option value="0">falsch</option></select></label><label>Datum<input type="date" id="ad" value="${C.today()}"></label><button class="btn" type="submit">${I("plus", 16)}Eintragen</button></form>`;
  }
  function wireAufgaben(id) {
    const o = $("#oo"); if (o) o.onchange = () => { onlyOpen = o.checked; U.rerender(); };
    const f = $("#af"); if (!f) return;
    f.onsubmit = e => { e.preventDefault(); const t = $("#at").value.trim(), n = $("#an").value.trim(); if (!t || !n) return; U.aufgaben.push({ belegung: id, thema: t, aufgabe: n, richtig: $("#ar").value === "1", datum: $("#ad").value }); U.save("aufgaben"); U.rerender(); };
    $$("button[data-a]").forEach(b => b.onclick = () => { const a = U.aufgaben[+b.dataset.a]; U.aufgaben.push({ belegung: id, thema: a.thema, aufgabe: a.aufgabe, richtig: !a.richtig, datum: C.today() }); U.save("aufgaben"); U.rerender(); });
  }
  let testsSel = null;
  V.tests = () => {
    const withData = sortedBel().filter(b => U.selbsttests.some(t => t.modul === b.modul && t.semester === b.semester) || U.aufgaben.some(a => a.belegung === b.id));
    const pool = withData.length ? sortedBel().filter(b => b.semester === C.currentSem() || withData.includes(b)) : sortedBel();
    let sel = C.belegung(testsSel) || withData[0] || pool[0];
    if (!sel) return { html: U.head({ title: "Tests &amp; Aufgaben" }) + "<p>Noch keine Belegung vorhanden.</p>" };
    testsSel = sel.id;
    return {
      html: U.head({ title: "Tests &amp; Aufgaben", lead: "Selbsttest-Ergebnisse und Aufgabentracker je Belegung.",
          actions: `<label class="meta" style="display:flex;gap:10px;align-items:center">Fach <select id="tsel" style="min-width:320px">${pool.map(b => `<option value="${esc(b.id)}" ${b.id === sel.id ? "selected" : ""}>${esc(U.shortName(b.name))} · ${esc(C.semLabel(b.semester))}</option>`).join("")}</select></label>` }) +
        `<div class="cols2"><section class="panel">${testsPanel(sel)}</section><section class="panel">${aufgabenPanel(sel.id)}</section></div>`,
      wire() { $("#tsel").onchange = e => { testsSel = e.target.value; U.rerender(); }; wireTests(sel); wireAufgaben(sel.id); }
    };
  };

  V.ueben = () => {
    const fs = sortedBel().filter(b => U.plugins[b.id] && U.plugins[b.id].ueben);
    if (!fs.length) return { html: U.head({ title: "Üben" }) + `<p class="meta">Noch kein Fach mit Übungsaufgaben.</p>` };
    const last = U.LS.get("uni:uebenFach");
    const sel = fs.find(b => b.id === last) || fs.find(b => b.semester === C.currentSem()) || fs[0];
    const go = b => { U.LS.set("uni:uebenFach", b.id); location.replace(U.plugins[b.id].ueben); };
    if (fs.length === 1) return { html: `<p class="meta">Öffne Aufgaben …</p>`, wire() { go(sel); } };
    return {
      html: U.head({ title: "Üben", lead: "Fach wählen, dann geht es mit den Aufgaben los.",
        actions: `<label class="meta" style="display:flex;gap:10px;align-items:center">Fach <select id="usel" style="min-width:320px">${fs.map(b => `<option value="${esc(b.id)}" ${b.id === sel.id ? "selected" : ""}>${esc(U.shortName(b.name))} · ${esc(C.semLabel(b.semester))}</option>`).join("")}</select></label><button class="btn primary" type="button" id="ugo">${I("bolt", 16)}Los geht’s</button>` }) +
        `<p class="meta">Der Modus „Geführt“ wählt die nächste Aufgabe automatisch.</p>`,
      wire() { const s = $("#usel"); $("#ugo").onclick = () => go(C.belegung(s.value)); s.onchange = () => go(C.belegung(s.value)); }
    };
  };

  V.klausuren = () => {
    const mm = C.minutenMap(), today = C.today();
    const withK = U.belegungen.filter(b => b.klausur).sort((a, b) => a.klausur.localeCompare(b.klausur));
    const up = withK.filter(b => b.klausur.slice(0, 10) >= today && b.angetreten !== true), past = withK.filter(b => !up.includes(b)).reverse();
    const recent = b => { const from = C.addDays(today, -28); return U.tagebuch.filter(e => e.modul === b.modul && e.semester === b.semester && e.datum >= from).reduce((a, e) => a + e.min, 0) / 60 / 4; };
    const kp = b => { const t = latestTasks(b.id); return t.length ? Math.round(100 * t.filter(a => a.richtig).length / t.length) + " %" : "–"; };
    const S = U.studium;
    const card = b => {
      const d = C.daysTo(b.klausur), wk = Math.max(0, d / 7), tm = C.fmtTime(b.klausur);
      return `<div class="examcard" data-go="${U.fachHref(b.id)}"><div class="big"><b>${d}</b><span>Tage</span></div>
        <div><h3>${esc(U.shortName(b.name))}</h3><div class="meta">${C.fmtDate(b.klausur)}${tm ? " · " + tm : ""} · ${esc(C.semLabel(b.semester))} · noch ${C.num(wk, 1)} Wochen</div></div>
        <div class="exstats"><div><b>${C.num(C.stunden(b, mm), 1)} h</b><span>Stunden bisher</span></div><div><b>${C.num(recent(b), 1)} h</b><span>Ø pro Woche (4 Wo.)</span></div><div><b>${kp(b)}</b><span>Aufgaben richtig</span></div></div></div>`;
    };
    return {
      html: U.head({ title: "Klausuren", lead: `Termine trägst du bei der Belegung unter „Studium“ ein.${S.anmeldung ? ` Anmeldung im Prüfungsportal: <a href="${esc(S.anmeldung)}" target="_blank">${esc(S.anmeldung.replace(/^https?:\/\/|\/$/g, ""))}</a>.` : ""}` }) +
      `<h2>Anstehend</h2>${up.length ? `<div class="exams">${up.map(card).join("")}</div>` : '<p class="meta" style="margin-bottom:26px">Keine anstehenden Klausuren eingetragen.</p>'}
      <h2>Bisherige Termine</h2><div class="tcard"><table class="tbl"><tr><th>Fach</th><th>Termin</th><th>Ergebnis</th><th class="r">Stunden</th></tr>${past.map(b => `<tr class="klick" data-go="${U.fachHref(b.id)}"><td><strong>${esc(U.shortName(b.name))}</strong><div class="meta" style="font-size:.82rem">${esc(C.semLabel(b.semester))}</div></td><td>${C.fmtDate(b.klausur)}</td><td><span class="badge ${C.status(b) === "bestanden" ? "ja" : "nein"}">${C.status(b)}</span>${b.note != null ? " Note " + C.num(b.note, 1) : ""}</td><td class="r">${C.num(C.stunden(b, mm), 1)}</td></tr>`).join("")}</table></div>`,
      wire() { $$("[data-go]").forEach(tr => tr.onclick = () => { location.hash = tr.dataset.go; }); }
    };
  };

  V.fach = (id, rest) => {
    const b = C.belegung(id);
    if (!b) return { html: U.head({ title: "Fach nicht gefunden", lead: esc(id) }) };
    const mm = C.minutenMap(), h = C.stunden(b, mm), pl = U.plugins[id];
    const entries = U.tagebuch.filter(e => e.modul === b.modul && e.semester === b.semester);
    const tl = latestTasks(id);
    return {
      html: U.head({ crumb: `<a href="#/studium">Studium</a> <span>›</span> ${esc(C.semLabel(b.semester))}`, title: esc(b.name), lead: `${esc(/^\d+$/.test(b.modul) ? b.modul + " · " : "")}${b.credits || 0} Credits · ${esc(b.phase || "")}`,
          actions: (pl ? `<a class="btn primary" href="${U.fachHref(id)}">Zum Lernportal ${I("arrow", 15)}</a>` : "") + `<button class="btn" id="editB" type="button">Belegung bearbeiten</button>` }) +
      `<div class="kpis">
        <div class="kpi accent"><div class="n">${C.num(h, 1)} h</div><div class="l">Stunden investiert</div><div class="s">${b.credits ? C.num(h / b.credits, 1) + " Stunden pro Credit" : ""}</div></div>
        <div class="kpi"><div class="n">${b.klausur ? C.daysTo(b.klausur) : "–"}</div><div class="l">${b.klausur ? "Tage bis zur Klausur" : "Kein Klausurtermin"}</div>${b.klausur ? `<div class="s">${C.fmtDate(b.klausur)}</div>` : ""}</div>
        <div class="kpi"><div class="n" style="font-size:1.5rem">${C.status(b)}</div><div class="l">Status${b.note != null ? ", Note " + C.num(b.note, 1) : ""}</div></div>
        <div class="kpi"><div class="n">${tl.length ? Math.round(100 * tl.filter(a => a.richtig).length / tl.length) + " %" : "–"}</div><div class="l">Aufgaben zuletzt richtig</div></div>
      </div>
      <div class="split"><div class="stack">
        <section class="panel flat"><div class="ph"><h3>Lerntagebuch</h3><span class="meta">${entries.length} Einträge</span></div>${entries.length ? entriesTable(entries, 25, "fach") : '<p class="meta" style="padding:0 20px 18px">Noch keine Einträge.</p>'}</section>
        <section class="panel">${testsPanel(b)}</section><section class="panel">${aufgabenPanel(id)}</section>
        ${U.fach(id).anki && !pl ? `<section><h2>Anki</h2>${U.ankiPanel(id)}</section>` : ""}</div>
        <aside class="rail"><section class="panel formpanel"><div class="ph"><h3>Lerneinheit eintragen</h3></div>${quickForm(id)}</section>
          ${b.einsendungen && b.einsendungen.length ? `<section class="panel flat"><div class="ph"><h3>Einsendeaufgaben</h3></div><table class="tbl"><tr><th>KE</th><th>Einsendeschluss</th><th class="r">Noch</th></tr>${b.einsendungen.map(e => `<tr><td>${e.nr}</td><td>${C.fmtDate(e.ende)} ${C.fmtTime(e.ende)}</td><td class="r">${C.daysTo(e.ende) >= 0 ? C.daysTo(e.ende) + " T" : "vorbei"}</td></tr>`).join("")}</table></section>` : ""}</aside></div>`,
      wire() { wireQuick(); wireEntries(main()); $("#editB").onclick = () => belDialog(b); wireTests(b); wireAufgaben(id); const m = $("[data-more]"); if (m) m.onclick = () => { m.parentElement.querySelector("table").outerHTML = entriesTable(entries, 9999, "x"); m.remove(); wireEntries(main()); }; }
    };
  };

  V.einstellungen = () => {
    const S = U.sync, st = { ready: "verbunden", needs: "Zugriff muss erneuert werden", none: "nicht verbunden", error: "Fehler", unsupported: "nicht unterstützt" }[S.state];
    const L = U.lernstand.letzter();
    return {
      html: U.head({ title: "Einstellungen", lead: "Speicherort, Semester, Lernstand übertragen und Datensicherung." }) +
      `<div class="cols2"><div class="stack">${U.web ? U.web.panel() : `
        <section class="panel"><div class="ph"><h3>${I("folder", 18)}Speicherort</h3><span class="badge ${S.state === "ready" ? "ja" : "nein"}">${st}</span></div>
          <p>Das Portal speichert Änderungen direkt in die Dateien im Ordner <code>Portal/data</code> und <code>Portal/faecher</code>. Dafür musst du den Ordner <code>Portal</code> einmal freigeben.</p>
          <p class="meta">${S.pending.size ? `${S.pending.size} Änderungen noch nicht gespeichert. ` : ""}${esc(S.msg)}</p>
          <button class="btn primary" id="conn" type="button">${S.state === "ready" ? "Anderen Ordner verbinden" : S.state === "needs" ? "Zugriff erneuern" : "Ordner verbinden"}</button></section>`}
        <section class="panel"><div class="ph"><h3>${I("calendar", 18)}Aktuelles Semester</h3></div><p class="meta" style="margin-top:0">Bestimmt, welche Fächer links stehen. Standard: automatisch nach Datum (${esc(C.semLabel(C.semOf(C.today())))}).</p>
          <select id="semsel" style="min-width:260px"><option value="">Automatisch</option>${semList().map(s => `<option value="${s}" ${U.LS.get("uni:setting:sem") === s ? "selected" : ""}>${esc(C.semLabel(s))}</option>`).join("")}</select></section>
        <section class="panel"><div class="ph"><h3>${I("download", 18)}Datensicherung</h3></div><p class="meta" style="margin-top:0">Alle Daten (Belegungen, Tagebuch, Tests, Aufgaben) als eine JSON-Datei herunterladen. </p>
          <div class="fc-cta"><button class="btn" id="bk" type="button">Backup herunterladen</button><button class="btn" id="csv" type="button">Tagebuch als CSV</button></div></section></div>
        <section class="panel"><div class="ph"><h3>${I("upload", 18)}Lernstand übertragen</h3><span class="meta">z. B. Arbeit ↔ Zuhause</span></div>
          <p>Ohne Ordnerzugriff, nur per Datei. Der Lernstand (Häkchen, Antworten, Statistik, Üben mit Abständen und Zeiten) wird als JSON-Datei exportiert und auf dem anderen Rechner wieder eingelesen.</p>
          <ol class="steps"><li><strong>Beim Start:</strong> Datei vom anderen Rechner <em>importieren</em>.</li><li><strong>Am Ende:</strong> Lernstand <em>exportieren</em> und die Datei für den nächsten Start bereitlegen.</li></ol>
          <p class="meta">Beim Import gewinnt je Wert die neuere Änderung, nichts wird gelöscht. Nicht enthalten: Belegungen und manuelle Tagebucheinträge (die liegen im Ordner). Übungs- und Anki-Zeit im Tagebuch entstehen aus den Lerndaten.</p>
          <p class="meta">Letzter Export: ${L.export ? esc(U.lernstand.zeit(L.export)) : "noch nie"} · Letzter Import: ${L.import ? esc(U.lernstand.zeit(L.import)) : "noch nie"}</p>
          <div class="fc-cta"><button class="btn primary" id="lsexp" type="button">${I("download", 16)}Lernstand exportieren</button><button class="btn" id="lsimp" type="button">${I("upload", 16)}Lernstand importieren …</button></div></section></div>`,
      wire() {
        if ($("#conn")) $("#conn").onclick = async () => { if (S.state === "ready") S.state = "none"; await S.connect(); U.rerender(); };
        $("#lsexp").onclick = () => { U.lernstand.exportieren(); U.rerender(); };
        $("#lsimp").onclick = () => U.lernstand.waehleDatei();
        $("#semsel").onchange = e => { e.target.value ? U.LS.set("uni:setting:sem", e.target.value) : U.LS.del("uni:setting:sem"); U.rerender(); };
        const dl = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href); };
        $("#bk").onclick = () => { const o = {}; Object.keys(U.COLL).forEach(k => { o[k] = U[k]; }); dl("uni-portal-backup-" + C.today() + ".json", JSON.stringify(o, null, 1), "application/json"); };
        $("#csv").onclick = () => dl("lerntagebuch.csv", "﻿Datum;Fach;Semester;Minuten;Was;Kommentar\n" + U.tagebuch.map(e => [e.datum, fachName(e), e.semester, e.min, e.was, e.kommentar || ""].map(x => '"' + String(x).replace(/"/g, '""') + '"').join(";")).join("\n"), "text/csv;charset=utf-8");
      }
    };
  };
})();
