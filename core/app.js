(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc, $ = U.$, $$ = U.$$;
  const main = $("#main"), side = $("#side");
  U.boot();

  const GLOBAL = [
    ["", "Heute"], ["ueben", "Üben"], ["studium", "Studium"], ["tagebuch", "Lerntagebuch"], ["dashboard", "Dashboard"],
    ["tests", "Tests & Aufgaben"], ["klausuren", "Klausuren"], ["einstellungen", "Einstellungen"]
  ];

  U.fachHref = (id, rest) => "#/f/" + id + (rest ? "/" + rest : "");
  U.rerender = () => route(true);
  U.refreshNav = () => { renderSide(); wireSpy(); };

  const tip = document.createElement("div"); tip.id = "tip"; document.body.appendChild(tip);
  document.addEventListener("mouseover", e => {
    const t = e.target.closest("[data-tip]");
    if (!t) { tip.style.display = "none"; return; }
    tip.innerHTML = t.dataset.tip; tip.style.display = "block";
  });
  document.addEventListener("mousemove", e => {
    if (tip.style.display === "none") return;
    const w = tip.offsetWidth, x = Math.min(e.clientX + 14, innerWidth - w - 8);
    tip.style.left = x + "px"; tip.style.top = (e.clientY + 16) + "px";
  });

  let cur = { view: "", fach: null, parts: [] };
  const NAV = [["", "Tracken", "clock"], ["ueben", "Üben", "bolt"], ["allgemein", "Allgemein", "cap"], ["dashboard", "Dashboard", "chart"]];
  function fachMeta(b) {
    if (b.bestanden) return `<span class="fm ok" title="bestanden">${U.icon("check", 13)}</span>`;
    const d = b.klausur ? C.daysTo(b.klausur) : null;
    return d != null && d >= 0 ? `<span class="fm" title="Tage bis zur Klausur">${d} T</span>` : "";
  }
  function fachItem(b, act) {
    const pl = U.plugins[b.id], inner = `<span class="fdot" style="background:${U.fachFarbe(b.id)}"></span><span class="fn">${esc(shortName(b.name))}</span>${fachMeta(b)}`;
    return `<li class="fach">${pl && pl.ueben ? `<a href="${pl.ueben}" class="${act ? "active" : ""}">${inner}</a>` : `<span class="fnolink">${inner}</span>`}</li>`;
  }
  const fachKurz = b => ((U.webcfg || {}).kurz || {})[b.modul] || shortName(b.name);
  function lernstandNav(fs) {
    return ["lernstand", "klausur"].map(feld => fs.map(b => { const pl = U.plugins[b.id]; if (!pl || !pl[feld]) return "";
      const act = cur.fach === b.id && cur.parts[0] === feld;
      return `<li class="sub"><a href="${pl[feld].href}" class="${act ? "active" : ""}"><span>${esc(pl[feld].label)}</span></a></li>`; }).join("")).join("");
  }
  function uebenNav(fs) {
    return fs.map(b => { const pl = U.plugins[b.id]; if (!pl || !pl.ueben) return "";
      const act = cur.fach === b.id && cur.parts[0] === "rechnen";
      return `<li class="sub"><a href="${pl.ueben}" class="${act ? "active" : ""}"><span class="fdot" style="background:${U.fachFarbe(b.id)}"></span><span>${esc(fachKurz(b))}</span></a></li>`; }).join("");
  }
  const verHtml = () => U.neueFassung ? `<span class="ver neu" role="button" tabindex="0" title="Neue Version bereit (jetzt v${esc(U.version)})">Neu laden</span>` : `<span class="ver" title="Version des Portals">v${esc(U.version)}</span>`;
  side.addEventListener("click", e => { if (e.target.closest(".ver.neu")) { e.preventDefault(); location.reload(); } });
  side.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.closest(".ver.neu")) { e.preventDefault(); location.reload(); } });
  U.zeigeFassung = () => renderSide();
  function renderSide() {
    const sem = C.currentSem(), nk = C.naechsteKlausur()[0], fs = C.faecherIn(sem);
    let h = `<a class="brand" href="#/"><span class="logo">${esc(U.name()[0])}</span><span class="bwords"><span class="bt">${esc(U.name())} ${verHtml()}</span><span class="bs">${esc(C.semLabel(sem))}</span></span></a>
      <ul class="gnav">${NAV.filter(([v]) => v !== "allgemein" || U.views.allgemein).map(([v, t, ic]) => `<li><a href="#/${v}" class="${!cur.fach && cur.view === v ? "active" : ""}">${U.icon(ic)}<span>${t}</span></a></li>` + (v === "dashboard" ? lernstandNav(fs) : v === "ueben" ? uebenNav(fs) : "")).join("")}</ul>
      <div class="grp">Fächer${verHtml()}</div><ul class="fachnav">`;
    fs.forEach(b => { h += fachItem(b, cur.fach === b.id && !["lernstand", "klausur", "rechnen"].includes(cur.parts[0])); });
    if (!fs.length) h += `<li class="meta empty-note">Keine Belegung in diesem Semester. Unter „Studium“ anlegen.</li>`;
    if (cur.fach && !fs.some(b => b.id === cur.fach)) { const b = C.belegung(cur.fach); if (b) h += `<li class="grp">${esc(C.semLabel(b.semester))}</li>` + fachItem(b, true); }
    h += `</ul>`;
    if (nk) { const d = C.daysTo(nk.klausur); h += `<a class="nextexam" href="${U.fachHref(nk.id)}"><span class="ne-n">${d > 0 ? d : 0}</span><span class="ne-t">${d > 0 ? "Tage bis zur Klausur" : "Klausur heute"}<b>${esc(shortName(nk.name))}</b></span></a>`; }
    h += `<div class="sidefoot"><div class="sync" id="syncBox"></div></div>`;
    side.innerHTML = h;
    renderSync();
    if ($("#q")) $("#q").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.value.trim()) location.hash = "#/suche/" + encodeURIComponent(e.target.value.trim()); });
  }
  function shortName(n) { return n.length > 44 ? n.replace(/^Einführung in (die |den )?/, "").slice(0, 44) + "…" : n; }
  U.shortName = shortName;

  function renderSync() {
    const box = $("#syncBox"); if (!box) return;
    if (U.web) { const w = U.web.syncHtml(); box.className = "sync " + w.cls; box.innerHTML = w.html; return; }
    const S = U.sync, n = S.pending.size;
    let t = "", sub = "", cls = "ok", btn = "";
    if (S.state === "ready") { t = "Ordner „" + (S.handle ? S.handle.name : "") + "“"; sub = n ? `Speichert … (${n})` : "Gespeichert" + (S.last ? " · " + S.last.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : ""); }
    else if (S.state === "needs") { t = "Zugriff erneuern"; sub = "Sonst bleiben Änderungen nur im Browser" + (n ? ` (${n} offen)` : ""); cls = "warn"; btn = "Zugriff erneuern"; }
    else if (S.state === "error") { t = "Speichern fehlgeschlagen"; sub = S.msg; cls = "err"; btn = "Erneut verbinden"; }
    else if (S.state === "unsupported") { t = "Kein Ordnerzugriff"; sub = "Edge oder Chrome nutzen. Änderungen bleiben im Browser."; cls = "warn"; }
    else { t = "Nicht mit Ordner verbunden"; sub = "Änderungen bleiben nur im Browser" + (n ? ` (${n} offen)` : ""); cls = "warn"; btn = "Ordner verbinden"; }
    const CL = U.lernstand && U.lernstand.cloud;
    if (CL && CL.aktiv && S.state !== "ready") {
      cls = CL.state === "error" ? "err" : CL.state === "busy" ? "warn" : "ok"; btn = "";
      t = CL.state === "error" ? "Cloud-Abgleich fehlgeschlagen" : "Cloud-Abgleich";
      sub = CL.state === "error" ? CL.msg : CL.state === "busy" ? "Gleicht ab …" : "Lernstand abgeglichen" + (CL.last ? " · " + CL.last.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "");
    }
    if (S.msg && S.state !== "error" && !(CL && CL.aktiv && S.state !== "ready")) sub += " " + S.msg;
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    box.className = "sync " + cls;
    box.innerHTML = `<div class="srow"><span class="sdot"></span><div class="stxt"><b>${esc(t)}</b><span>${esc(sub)}</span></div></div>` +
      (btn || S.state === "ready" ? `<div class="sbtns">${btn ? `<button class="btn sm" type="button" id="syncBtn">${U.icon("folder", 15)}${btn}</button>` : ""}${S.state !== "unsupported" && S.handle ? `<button class="btn sm" type="button" id="syncNeu" title="Anderen Ordner zum Speichern wählen">${U.icon("folder", 15)}${btn ? "Anderer Ordner" : "Ordner wechseln"}</button>` : ""}</div>` : "") +
      `<div class="stools"><button class="ibtn" type="button" id="stExp" title="Lernstand exportieren (JSON)" aria-label="Lernstand exportieren">${U.icon("download", 17)}</button><button class="ibtn" type="button" id="stImp" title="Lernstand importieren" aria-label="Lernstand importieren">${U.icon("upload", 17)}</button><button class="ibtn" type="button" id="themeBtn" title="Hell / Dunkel wechseln" aria-label="Hell oder Dunkel wechseln">${U.icon(dark ? "sun" : "moon", 17)}</button></div>`;
    const b = $("#syncBtn"); if (b) b.onclick = () => U.sync.connect(S.state !== "needs");
    const bn = $("#syncNeu"); if (bn) bn.onclick = () => U.sync.connect(true);
    $("#stExp").onclick = () => U.lernstand.exportieren(); $("#stImp").onclick = () => U.lernstand.waehleDatei();
    $("#themeBtn").onclick = () => {
      const root = document.documentElement;
      const dk = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      root.dataset.theme = dk ? "light" : "dark"; U.LS.set("uni:theme", root.dataset.theme); renderSync();
    };
  }
  U.sync.on(renderSync);


  let spy = null;
  function route(keep) {
    const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    const v = parts[0] || "";
    const y = window.scrollY;
    let out;
    cur = { view: v, fach: null, parts: [] };
    if (v === "f") {
      const id = parts[1], rest = parts.slice(2);
      cur = { view: "f", fach: id, parts: rest };
      const pl = U.plugins[id];
      out = (pl && rest[0] !== "verlauf") ? pl.render(rest) : U.views.fach(id, rest);
    } else if (v === "suche") out = U.views.suche(parts.slice(1).join("/"));
    else if (v === "" || v === "fokus") { cur.view = ""; out = U.views.fokus(); }   // Startseite = Tracken
    else { cur.view = U.views[v] ? v : ""; out = (U.views[v] || U.views.fokus)(parts.slice(1)); }
    main.dataset.view = cur.fach ? "fach-" + (cur.parts[0] || "uebersicht") : (cur.view || "heute");
    main.innerHTML = (U.fokus && !/class="uebenpage ufokus/.test(out.html) ? U.fokus.barHtml() : "") + out.html;   // Tracker-Leiste oben auf jeder Seite (nicht beim Üben)
    renderSide();
    if (out.wire) out.wire();
    wireSpy();
    const h1 = main.querySelector("h1"); document.title = (h1 ? h1.textContent.trim() + " · " : "") + U.name();
    if (keep === true) window.scrollTo(0, y);
    else if (!(cur.fach && cur.parts[2])) window.scrollTo(0, 0);
  }
  function wireSpy() {
    if (spy) spy.disconnect();
    const links = $$("main [data-target]");
    links.forEach(a => { a.onclick = e => { e.preventDefault(); const el = document.getElementById(a.dataset.target); if (el) el.scrollIntoView(); }; });
    if (!links.length) return;
    spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle("spy", a.dataset.target === e.target.id)); }), { rootMargin: "-10% 0px -80% 0px" });
    $$("main section[id]").forEach(s => spy.observe(s));
  }

  U.views.suche = q => {
    const ql = q.toLowerCase(), hits = [];
    const mark = t => esc(t).replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), m => `<mark>${m}</mark>`);
    const snip = t => { const i = t.toLowerCase().indexOf(ql); return i < 0 ? t.slice(0, 120) : (i > 50 ? "…" : "") + t.slice(Math.max(0, i - 50), i + 110) + "…"; };
    U.belegungen.forEach(b => { if ((b.name + " " + b.modul).toLowerCase().includes(ql)) hits.push({ k: "Studium", title: b.name, s: `${C.semLabel(b.semester)} · ${b.credits} Credits`, href: U.fachHref(b.id, "verlauf") }); });
    U.tagebuch.forEach(e => { const t = (e.was || "") + " " + (e.kommentar || ""); if (t.toLowerCase().includes(ql)) { const b = U.belegungen.find(x => x.modul === e.modul && x.semester === e.semester); hits.push({ k: "Tagebuch " + C.fmtDate(e.datum), title: e.was || "", s: snip(e.kommentar || ""), href: "#/tagebuch" }); } });
    U.lernwuensche.forEach(w => { if (w.text.toLowerCase().includes(ql)) hits.push({ k: "Lernwunsch", title: w.text, s: "", href: "#/" }); });
    Object.keys(U.plugins).forEach(id => { const pl = U.plugins[id]; if (pl.search) pl.search(q, ql, mark, snip).forEach(h => hits.push(h)); });
    return { html: U.head({ title: "Suche: „" + esc(q) + "“", lead: hits.length + " Treffer" }) + "<div class=\"hits\">" +
      hits.slice(0, 200).map(h => `<div class="hit"><div class="hs">${esc(h.k)}</div><a class="ht" href="${h.href}">${mark(h.title)}</a><div class="hs">${h.s ? mark(h.s) : ""}</div></div>`).join("") + "</div>" };
  };

  document.addEventListener("keydown", e => {
    const a = document.activeElement, tippt = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
    if (e.key === "/" && !tippt && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const q = $("#q"); if (q) q.focus(); }
  });
  U.ankiToTagebuch();
  if (!U.web && U.webcfg && U.webcfg.umgestellt) {   // Lernstand lebt in der Web-Version, diese Datei ist nur noch Notlösung
    const b = document.createElement("div"); b.className = "webbar warn";
    b.innerHTML = `<span>Diese lokale Version wird nicht mehr abgeglichen.</span><a class="btn sm" href="${esc(U.webcfg.adresse)}">Zur Web-Version</a>`;
    document.body.prepend(b);
  }
  const th = U.LS.get("uni:theme"); if (th) document.documentElement.dataset.theme = th;
  window.addEventListener("hashchange", () => route());
  route();
  U.sync.init();
  if (U.fokus) U.fokus.boot();
})();
