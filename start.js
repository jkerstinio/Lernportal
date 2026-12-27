(function () {
  "use strict";
  const $ = s => document.querySelector(s), U = window.UNI, W = U.web;
  const VOR = ["core", "ui", "ueben", "lernstand", "abgleich", "drive", "kalender", "fokus"], NACH = ["views_main", "views_dash", "views_anki", "app"];
  window.addEventListener("error", e => {
    const f = $("#fehler"); f.style.display = "block";
    f.textContent += (e.filename || "").split("/").pop() + ":" + e.lineno + " " + e.message + "\n";
  });
  const skript = (src, name) => new Promise((ok, nein) => {
    const s = document.createElement("script"); s.src = src; s.async = false;
    s.onload = ok; s.onerror = () => nein(new Error(name + " konnte nicht geladen werden."));
    document.body.appendChild(s);
  });
  const kern = l => Promise.all(l.map(n => skript("core/" + n + ".js", n)));
  const inhalte = ds => Promise.all(ds.map(d => {
    const u = URL.createObjectURL(new Blob([d.t + "\n//# sourceURL=" + d.p], { type: "text/javascript" }));
    return skript(u, d.p).finally(() => URL.revokeObjectURL(u));
  }));

  const nt = $("#navtoggle"), setze = zu => { document.body.classList.toggle("navzu", zu); nt.textContent = zu ? "›" : "‹"; try { localStorage.setItem("uni:navzu", zu ? "1" : "0"); } catch (e) {} };
  nt.addEventListener("click", () => setze(!document.body.classList.contains("navzu")));
  try { setze(localStorage.getItem("uni:navzu") === "1"); const th = localStorage.getItem("uni:theme"); if (th) document.documentElement.dataset.theme = th; } catch (e) {}

  const willkommen = pruefen => new Promise(ok => {
    const b = $("#wbtn"), t = $("#wtext"); $("#willkommen").hidden = false;
    W.gis().catch(() => {});                                   // vorab laden, damit das Anmeldefenster direkt beim Tippen aufgeht
    const los = async anmelden => {
      b.disabled = true; t.textContent = "Lädt aus Google Drive …";
      const gut = anmelden ? await W.verbinden() : await W.abgleich();
      if (gut && await pruefen()) { $("#willkommen").hidden = true; return ok(); }
      t.textContent = W.msg || (W.state === "offline" ? "Keine Verbindung. Beim ersten Mal braucht das Portal Internet." : "Bitte mit Google verbinden."); b.disabled = false;
    };
    b.onclick = () => los(!W.token());
    if (W.token()) los(false);
  });

  function mobilNavigation() {
    const nav = $("#mnav"), P = [["", "Tracken", "clock"], ["ueben", "Üben", "bolt"], ["dashboard", "Dashboard", "chart"], ["allgemein", "Allgemein", "cap"]].filter(([v]) => v !== "allgemein" || U.views.allgemein);
    const malen = () => {
      const v = location.hash.replace(/^#\/?/, "").split("/"), akt = v[0] === "f" ? (v[2] === "rechnen" ? "ueben" : v[2] === "lernstand" || v[2] === "klausur" ? "dashboard" : "-") : v[0] === "fokus" ? "" : v[0];
      nav.innerHTML = P.map(([h, t, i]) => `<a href="#/${h}" class="${akt === h ? "active" : ""}">${U.icon(i, 21)}<span>${t}</span></a>`).join("") + `<button type="button" id="mmehr" aria-expanded="false">${U.icon("list", 21)}<span>Mehr</span></button>`;
      document.body.classList.remove("mauf");
    };
    nav.addEventListener("click", e => { if (e.target.closest("#mmehr")) $("#mmehr").setAttribute("aria-expanded", String(document.body.classList.toggle("mauf"))); else if (e.target.closest("a")) document.body.classList.remove("mauf"); });
    $("#side").addEventListener("click", e => { if (e.target.closest("a")) document.body.classList.remove("mauf"); });
    window.addEventListener("hashchange", malen); malen(); nav.hidden = false;
  }
  function leiste() {                                          // Hinweis oben, nur wenn etwas zu tun ist
    const b = $("#webbar"), [t, sub, cls] = W.text(), zeigen = W.state === "anmelden" || W.state === "error";
    b.hidden = !zeigen; b.className = "webbar " + cls;
    if (zeigen) b.innerHTML = `<span>${U.esc(W.state === "error" ? t + ": " + sub : W.msg || "Nicht verbunden, Änderungen bleiben auf dem Gerät.")}</span><button type="button" class="btn sm" data-web="${W.state === "error" ? "abgleich" : "verbinden"}">${W.state === "error" ? "Erneut versuchen" : "Verbinden"}</button>`;
  }

  (async () => {
    await kern(VOR);
    let ds = await W.pakete();
    if (!ds) { await willkommen(async () => !!(ds = await W.pakete())); }
    await inhalte(ds);
    if (U.LS.get("uni:draft:belegungen") === null) { W.erstes = true; await willkommen(async () => U.LS.get("uni:draft:belegungen") !== null); W.erstes = false; }
    U.kalender.start();
    $("#layout").hidden = false; nt.hidden = false;
    W.onStatus = leiste;
    if (!W.token()) W.gis().catch(() => {});
    await kern(NACH);
    $("#mnav").style.gridTemplateColumns = "repeat(" + (U.views.allgemein ? 5 : 4) + ", 1fr)";
    mobilNavigation();
  })().catch(e => { const f = $("#fehler"); f.style.display = "block"; f.textContent += e.message + "\n"; });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    const sw = navigator.serviceWorker; let vorher = !!sw.controller;
    sw.addEventListener("controllerchange", () => { if (vorher) { U.neueFassung = true; if (U.zeigeFassung) U.zeigeFassung(); } vorher = true; });
    sw.register("sw.js").then(r => {
      const suchen = () => { if (!document.hidden) r.update().catch(() => {}); };
      document.addEventListener("visibilitychange", suchen); setInterval(suchen, 30 * 60e3);
    }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
