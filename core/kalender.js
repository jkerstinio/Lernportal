(function () {
  "use strict";
  const U = window.UNI, W = U.web, C = U.calc, LS = U.LS, esc = U.esc;
  if (!W) return;
  const SCOPE = "calendar.events.owned", CACHE = "uni:kal";
  const J = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
  const p2 = n => String(n).padStart(2, "0");
  const lokal = ms => { const d = new Date(ms); return C.iso(d) + "T" + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); };
  const lerntag = t => C.iso(new Date(t - 4 * 3600e3)), sek = ms => Math.floor(ms / 1000) * 1000;
  const cfg = () => U.webcfg || {};
  const fk = () => U.kv("fokus"), ab = () => +fk().get("kal:ab") || 0;
  const url = (rest, q) => "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(cfg().kalender) + "/events" + (rest || "") + (q ? "?" + new URLSearchParams(q) : "");
  const K = (U.kalender = { msg: "" });
  let cache = J(LS.get(CACHE), null);
  if (!cache || cache.kal !== cfg().kalender) cache = null;      // cfg kommt erst mit dem Paket, siehe start()

  const istStand = k => k.startsWith("stand:");      // Tagesstand, keine gelernte Zeit: zählt nirgends mit
  const zeile = (d, re) => { const m = re.exec(d); return m ? m[1].trim() : null; };
  function lies(e) {
    const ganz = !e.start.dateTime, s = ganz ? e.start.date : Date.parse(e.start.dateTime), en = ganz ? e.end.date : Date.parse(e.end.dateTime);
    const d = (e.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/&nbsp;/g, " ");
    const o = { t: e.summary || "", s, e: en, g: ganz ? 1 : 0 };
    if (d.startsWith("[Stand]")) { o.k = zeile(d, /^id:\s*(\S+)\s*$/m) || undefined; o.m = 0; return o; }
    if (!d.startsWith("[Ist]")) return o;
    o.k = zeile(d, /^id:\s*(\S+)\s*$/m); if (!o.k) return o;
    const m = /\((\d+), ([^)]+)\)\s*$/.exec(zeile(d, /^Fach:\s*(.+)$/m) || ""), dauer = zeile(d, /^Dauer:\s*(\d+)\s*Min/m);
    o.b = m ? m[1] + "@" + m[2] : null; o.m = dauer != null ? +dauer : ganz ? 0 : Math.round((en - s) / 60e3);
    const p = (e.extendedProperties || {}).private; if (p && p.uni) o.sig = p.sig;
    return o;
  }
  async function lesen() {
    const alt = JSON.stringify(cache);
    let c = cache || { kal: cfg().kalender, tok: null, ev: {} }, seite = "", tok = null;
    c = J(JSON.stringify(c), null);
    do {
      let r;
      try { r = await (await W.api(url("", { maxResults: "2500", singleEvents: "true", ...(c.tok ? { syncToken: c.tok } : {}), ...(seite ? { pageToken: seite } : {}) }))).json(); }
      catch (e) { if (e.status !== 410) throw e; c = { kal: cfg().kalender, tok: null, ev: {} }; seite = ""; tok = null; continue; }   // Token verfallen: neu von vorn
      (r.items || []).forEach(e => {
        if (e.status === "cancelled") { delete c.ev[e.id]; return; }
        const o = lies(e), ende = o.g ? C.date(o.e).getTime() : o.e;
        if (o.k || (ende > Date.now() - 864e5 && ende < Date.now() + 120 * 864e5)) c.ev[e.id] = o; else delete c.ev[e.id];
      });
      seite = r.nextPageToken || ""; tok = r.nextSyncToken || tok;
    } while (seite || !tok);
    c.tok = tok; Object.keys(c.ev).forEach(id => { const o = c.ev[id]; if (!o.k && (o.g ? C.date(o.e).getTime() : o.e) < Date.now() - 864e5) delete c.ev[id]; });
    cache = c; sichern();
    const neu = JSON.stringify({ ...c, tok: 0 }) !== JSON.stringify({ ...(J(alt, {}) || {}), tok: 0 });
    if (neu) uebernehmen();
    return neu ? 1 : 0;
  }
  const sichern = () => LS.set(CACHE, JSON.stringify(cache));
  function uebernehmen() {
    if (!cache) return;
    const m = new Map();
    Object.values(cache.ev).forEach(o => { if (o.k && !istStand(o.k)) m.set(o.k, { d: o.g ? o.s : lokal(o.s).slice(0, 10), b: o.b, min: o.m, q: o.k.split(":")[0], id: o.k, von: o.g ? null : lokal(o.s), bis: o.g ? null : lokal(o.e), w: o.t.split(" · ").slice(1).join(" · ") || o.t }); });
    U.kalenderIst = Array.from(m.values()).sort((x, y) => (x.von || x.d).localeCompare(y.von || y.d));
    if (ab()) { const b = U.kalenderIstBis || {}; U.kalenderIstBis = { ...b, tracker: !b.tracker || new Date(b.tracker).getTime() > ab() ? lokal(ab()) : b.tracker }; }
  }

  function fach(id) {
    if (!id) return [(cfg().kurz || {})[""] || "Allgemein", U.allgemein()];
    const [modul, sem] = id.split("@"), b = C.belegung(id) || (U.belegungen || []).find(x => x.modul === modul);
    return [(cfg().kurz || {})[modul] || modul, (b ? b.name : modul) + " (" + modul + ", " + sem + ")"];
  }
  const sigVon = o => [o.t, o.s, o.e, o.m].join("|");
  K.soll = (seit = ab()) => {
    const out = [], kv = fk(), alle = kv.all(), vorhanden = new Set();
    const anki = (U.kalenderIst || []).filter(k => k.q === "anki" && k.von).map(k => [Date.parse(k.von), Date.parse(k.bis)]);
    const neu = (k, f, w, s, e, m, quelle) => { const [kz, name] = fach(f); s = sek(s); e = sek(e); out.push({ k, t: "✓ " + kz + " · " + w, s, e, m, quelle, name }); };
    const alt = Object.values((cache || { ev: {} }).ev).filter(o => o.k && !o.sig).map(o => o.k), altFk = new Set(alt.filter(k => k.startsWith("fk:")).map(k => k.split(":")[1])), altTb = new Set(alt.filter(k => k.startsWith("tb:")));
    const ueb = {};
    Object.keys(alle).filter(k => k.startsWith("f:d:")).forEach(k => (J(alle[k], []) || []).forEach(x => {
      const imTag = x.src === "ueben" && altTb.has("tb:" + k.slice(4) + ":" + x.f + ":ueben");
      if (x.src === "ueben" && x.n && !imTag) { const u = k.slice(4) + "|" + x.f; ueb[u] = ueb[u] || { ms: 0, e: 0 }; ueb[u].ms += x.n; ueb[u].e = Math.max(ueb[u].e, x.e); }
      if (x.e < seit) return;
      const id = x.kt || x.t; vorhanden.add(String(id));
      if (imTag || altFk.has(String(id))) return;
      const ivs = x.n != null ? [[x.t, x.t + x.n]] : U.fokus.intervalle(x);
      ivs.forEach(([s, e], i) => {
        const m = Math.round((e - s) / 60e3);
        if (m < 1 || anki.some(([a, b]) => s < b && e > a)) return;       // Überschneidung mit Anki: zählt schon dort
        neu("fk:" + id + ":" + i, x.f, x.w || "Lernen", s, e, m, x.src === "ueben" ? "Portal-Üben · aktive Zeit" : x.ed ? "Tracker · von Hand geändert" : "Tracker · Uhrzeit genau");
      });
    }));
    const uebTage = new Set();
    Object.keys((U.ueben || {}).byId || {}).forEach(id => {
      const w = U.kv(id).all(), h = Object.keys(w).filter(k => k.startsWith("u:s:")).flatMap(k => (J(w[k], {}) || {}).h || []).filter(x => x[2]);
      Object.keys(w).filter(k => k.startsWith("u:d:") && k.slice(4) >= lerntag(seit)).forEach(k => {
        const tag = k.slice(4), r = J(w[k], null) || { s: 0 }, u = ueb[tag + "|" + id] || { ms: 0, e: 0 }, m = Math.round((r.s * 1000 - u.ms) / 60e3);
        uebTage.add("tb:" + tag + ":" + id + ":ueben");
        if (m <= 2) return;
        const v = h.filter(x => lerntag(x[2]) === tag && x[2] > u.e), s = Math.max(u.e, v.length ? Math.min(...v.map(x => x[2] - x[1] * 1000)) : u.e || C.date(tag).getTime() + 18 * 3600e3);
        neu("tb:" + tag + ":" + id + ":ueben", id, "Aufgaben üben", s, Math.max(s + m * 60e3, ...v.map(x => x[2])), m, "Portal-Üben · Uhrzeit aus den Versuchen abgeleitet");
      });
    });
    return { termine: out, vorhanden, uebTage };
  };
  let start = Date.now();                             // Start des Tages auf diesem Gerät; Tab über Nacht offen: erste Eingabe am neuen Tag
  ["pointerdown", "keydown"].forEach(a => document.addEventListener(a, () => { if (lerntag(start) !== lerntag(Date.now())) { start = Date.now(); W.geplant(); } }, true));
  async function ankiFrisch() {                       // neu geladene Pakete gelten sonst erst nach dem Neuladen der Seite
    const o = {};
    (await W.pakete() || []).filter(p => /anki_stand\.js$/.test(p.p)).forEach(p => { const m = /\.fach\(("[^"]+")\)\.anki = ([\s\S]*?);\s*$/.exec(p.t); if (m) o[J(m[1], "")] = J(m[2], null); });
    return o;
  }
  async function standTermin() {
    const tag = lerntag(start), k = "stand:" + tag;
    if (tag !== lerntag(Date.now()) || (cache.geloescht || []).includes(k) || Object.values(cache.ev).some(o => o.k === k)) return null;
    const A = await ankiFrisch(), titel = [], text = [], werte = {}, plus = o => Object.values(o).reduce((a, c) => a.map((x, i) => x + c[i]), [0, 0, 0, 0]);
    Object.entries((U.ueben || {}).byId || {}).forEach(([id, ue]) => {
      const st = ue.stand(A[id] || (U.faecher[id] || {}).anki), a = plus(st.aufgaben), c = plus(st.karten), ges = x => x.reduce((p, q) => p + q, 0), [kz, name] = fach(id), kurz = [];
      const block = (was, o, s, ende, zusatz) => { text.push(`${kz} · ${was}: ${s[2] + s[3]} von ${ges(s)} fest${zusatz}`, `  ${s[3]} ${ende}, ${s[2]} jung, ${s[1]} lernen, ${s[0]} neu`);
        Object.keys(o).sort((x, y) => x - y).forEach(l => text.push(`  Lektion ${+l || "–"}: ${o[l][3]} ${ende}, ${o[l][2]} jung, ${o[l][1]} lernen, ${o[l][0]} neu`)); };
      if (ges(a)) { block("Aufgaben", st.aufgaben, a, "sitzen", ""); kurz.push(`${a[2] + a[3]}/${ges(a)}`); }
      if (ges(c)) { block("Anki", st.karten, c, "reif", ` (Stand ${st.kartenStand.replace(/^(\d+)-(\d+)-(\d+)/, "$3.$2.$1")})`); kurz.push(`Anki ${c[2] + c[3]}/${ges(c)}`); }
      if (kurz.length) { titel.push(kz + " " + kurz.join(", ")); werte[id] = { a: st.aufgaben, k: st.karten, ks: st.kartenStand }; }
    });
    if (!titel.length) return null;
    const s = sek(start);
    return { k, t: "📊 Stand · " + titel.join(" · "), s, e: s, m: 0, text: `[Stand] Erster Start des Tages\n${text.join("\n")}\nfest = Abstand ab 1 Tag, sitzen/reif = ab 21 Tagen\nDauer: 0 Min\nwerte: ${JSON.stringify(werte)}\nid: ${k}` };
  }
  async function gid(k) { return "uni" + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(k))), x => x.toString(16).padStart(2, "0")).join(""); }
  const koerper = (o, g) => ({ ...(g ? { id: g } : {}), summary: o.t, colorId: o.text ? "8" : "10", ...(o.text ? { transparency: "transparent" } : {}), reminders: { useDefault: false },
    start: { dateTime: new Date(o.s).toISOString(), timeZone: "Europe/Berlin" }, end: { dateTime: new Date(o.e).toISOString(), timeZone: "Europe/Berlin" },
    description: o.text || `[Ist] Quelle: ${o.quelle}\nFach: ${o.name}\nDauer: ${o.m} Min\nid: ${o.k}`, extendedProperties: { private: { uni: o.k, sig: sigVon(o) } } });
  const senden = async (methode, u, o, g) => (await W.api(u, { method: methode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(koerper(o, g)) })).json();
  K.plan = seit => {
    const S = K.soll(seit), da = new Map(), tun = [], weg = new Set(J(fk().get("kal:weg"), []));
    Object.entries((cache || { ev: {} }).ev).forEach(([id, o]) => { if (o.k) da.set(o.k, [id, o]); });
    const gemerkt = new Set((cache || {}).geloescht || []);
    S.termine.forEach(o => {
      const x = da.get(o.k);
      if (!x) { if (!gemerkt.has(o.k)) tun.push(["neu", null, o]); return; }
      const [id, e] = x;
      if (sigVon(e) === sigVon(o)) return;
      if (e.sig ? e.sig === sigVon(e) : o.k.startsWith("tb:") && o.m > e.m) tun.push(["aendern", id, o]);   // eigener, unveränderter Termin bzw. gewachsene Übungszeit
    });
    const soll = new Set(S.termine.map(o => o.k));
    da.forEach(([id, e], k) => {
      if (soll.has(k) || !e.sig || e.sig !== sigVon(e)) return;
      const t = k.split(":")[1];
      if (k.startsWith("fk:") ? weg.has(t) || S.vorhanden.has(t) : S.uebTage.has(k)) tun.push(["weg", id, e]);
    });
    return tun;
  };
  async function schreiben() {
    let n = 0; const st = await standTermin();
    for (const [was, id, o] of (st ? [["neu", null, st]] : []).concat(K.plan())) {
      if (was === "neu") {
        const g = await gid(o.k);
        try { cache.ev[g] = lies(await senden("POST", url(), o, g)); }
        catch (e) {
          if (e.status !== 409) throw e;                       // ID vergeben: anderes Gerät war schneller oder du hast den Termin gelöscht
          const da = await (await W.api(url("/" + g))).json();
          if (da.status === "cancelled") cache.geloescht = (cache.geloescht || []).concat(o.k); else cache.ev[g] = lies(da);
        }
      } else if (was === "aendern") cache.ev[id] = lies(await senden("PATCH", url("/" + id), o));
      else { try { await W.api(url("/" + id), { method: "DELETE" }); } catch (e) { if (e.status !== 410 && e.status !== 404) throw e; } delete cache.ev[id]; }
      n++; sichern();
    }
    if (n) uebernehmen();
    return n;
  }
  K.start = () => { cache = J(LS.get(CACHE), null); if (cache && cache.kal !== cfg().kalender) cache = null; uebernehmen(); };
  K.abgleich = async () => {
    if (!cfg().kalender) return 0;
    if (!W.darf(SCOPE)) { K.msg = "Der Zugriff auf den Kalender wurde nicht erlaubt. Neu anmelden und das Häkchen setzen."; return 0; }
    try { let n = await lesen(); if (ab()) n += await schreiben(); K.msg = ""; return n; }
    catch (e) { if (e.auth || e.netz) throw e; K.msg = e.message; return 0; }
  };

  K.planPanel = () => {
    if (!cache) return "";
    const heute = C.today(), l = Object.values(cache.ev).filter(o => !o.k).map(o => ({ ...o, tag: o.g ? o.s : lokal(o.s).slice(0, 10) }))
      .filter(o => (o.g ? o.e > heute : o.e > Date.now()) && o.tag <= C.addDays(heute, 7)).sort((x, y) => x.tag.localeCompare(y.tag) || (x.g ? 0 : x.s) - (y.g ? 0 : y.s)).slice(0, 8);
    if (!l.length) return "";
    return `<section class="panel"><div class="ph"><h3>Geplant</h3><span class="meta">aus dem Kalender</span></div><ul class="ql-list">${l.map(o =>
      `<li class="qlrow"><span class="qlt">${esc(o.t)}<small>${o.tag <= heute ? "heute" : C.fmtDay(o.tag)}${o.g ? "" : " · " + lokal(o.s).slice(11, 16) + "–" + lokal(o.e).slice(11, 16)}</small></span></li>`).join("")}</ul></section>`;
  };
  K.panel = () => {
    const an = ab(), n = cache ? Object.values(cache.ev).filter(o => o.k && !istStand(o.k)).length : 0;
    return `<section class="panel"><div class="ph"><h3>${U.icon("calendar", 18)}Google-Kalender</h3><span class="badge ${an ? "ja" : "nein"}">${an ? "liest und schreibt" : cache ? "liest" : "nicht verbunden"}</span></div>
      <p>${cache ? n + " Ist-Termine geladen, das Dashboard rechnet damit." : "Noch keine Termine geladen."} ${an ? "Tracker- und Übungszeit wird seit " + esc(new Date(an).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })) + " automatisch eingetragen, dazu beim ersten Start des Tages dein Lernstand (0 Min)." : "Das Portal trägt noch nichts ein."}</p>
      ${K.msg ? `<p class="meta">${esc(K.msg)}</p>` : ""}<div class="fc-cta">${an ? `<button class="btn" type="button" data-kal="aus">Eintragen ausschalten</button>` : `<button class="btn primary" type="button" data-kal="an" ${cache ? "" : "disabled"}>Automatisch eintragen einschalten</button>`}<button class="btn" type="button" data-kal="probe" ${cache ? "" : "disabled"}>Probelauf</button></div><div id="kalProbe"></div></section>`;
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-kal]"); if (!b) return;
    if (b.dataset.kal === "probe") {
      const tun = K.plan(ab() || C.date(C.addDays(C.today(), -3)).getTime()), z = U.$("#kalProbe");
      z.innerHTML = `<p class="meta">${ab() ? "Das würde jetzt eingetragen:" : "Beispiel mit den letzten 3 Tagen, es wird nichts eingetragen:"}</p>` + (tun.length ? `<ul>${tun.map(([w, , o]) => `<li>${{ neu: "neu", aendern: "ändern", weg: "löschen" }[w]}: ${esc(o.t)}, ${lokal(o.s).slice(8, 10)}.${lokal(o.s).slice(5, 7)}. ${lokal(o.s).slice(11, 16)}–${lokal(o.e).slice(11, 16)} (${o.m} Min)</li>`).join("")}</ul>` : `<p>Nichts offen.</p>`);
      return;
    }
    if (b.dataset.kal === "an") {
      if (!confirm("Ab jetzt trägt das Portal Tracker- und Übungszeit selbst in den Kalender ein. Alles davor muss vorher übertragen sein. Einschalten?")) return;
      fk().set("kal:ab", String(Date.now()));
    } else fk().set("kal:ab", "0");
    uebernehmen(); U.rerender(); W.abgleich();
  });
})();
