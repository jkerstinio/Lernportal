(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc, $ = U.$;

  const niceMax = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
  const h1 = v => C.num(v, 1);
  const scale = v => { const raw = Math.max(v, 0.5) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; return { step, max: Math.ceil(Math.max(v, 0.5) / step - 1e-9) * step }; };
  const legend = items => `<div class="legend">${items.map(i => `<span><i style="background:${i.color}"></i>${esc(i.name)}</span>`).join("")}</div>`;
  const tableView = (head, rows) => `<details class="tblview"><summary>Als Tabelle anzeigen</summary><table class="tbl narrow"><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table></details>`;

  function stacked(cols, W, H, unit, fmtv) {
    fmtv = fmtv || h1;
    const m = { l: 38, r: 8, t: 10, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const sc = scale(Math.max(...cols.map(c => c.parts.reduce((a, p) => a + p.v, 0)), 0.5)), max = sc.max;
    const bw = iw / cols.length, gap = Math.max(4, bw - 56);   // Säulen höchstens 56 breit
    const y = v => m.t + ih - (v / max) * ih;
    let g = "";
    for (let v = 0; v <= max + 1e-9; v += sc.step) { g += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${C.num(v, v % 1 ? 1 : 0)}</text>`; }
    const every = Math.ceil(cols.length / 14);
    cols.forEach((c, i) => {
      const x = m.l + i * bw + gap / 2, w = bw - gap;   // gap ist bei breiten Spalten groß: Säule bleibt zentriert
      let acc = 0;
      c.parts.filter(p => p.v > 0).forEach(p => {
        const y1 = y(acc + p.v), y0 = y(acc);
        g += `<rect x="${x}" y="${y1}" width="${w}" height="${Math.max(0, y0 - y1 - 2)}" rx="2" style="fill:${p.color}"/>`;
        acc += p.v;
      });
      const tip = `<strong>${esc(c.tipTitle)}</strong><br>` + (c.parts.filter(p => p.v > 0).map(p => `<span style="color:var(--muted)">${esc(p.name)}</span> ${fmtv(p.v)} ${unit}`).join("<br>") || "nichts eingetragen") + (c.parts.length > 1 ? `<br><strong>Summe ${fmtv(c.parts.reduce((a, p) => a + p.v, 0))} ${unit}</strong>` : "");
      g += `<rect x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(tip)}"/>`;
      if (i % every === 0) g += `<text class="ax" x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${esc(c.label)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }

  function lines(xs, series, W, H, unit) {
    const m = { l: 38, r: 70, t: 12, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const sc = scale(Math.max(...series.flatMap(s => s.v.filter(v => v != null)), 1)), max = sc.max;
    const x = i => m.l + (xs.length === 1 ? iw / 2 : i * iw / (xs.length - 1)), y = v => m.t + ih - v / max * ih;
    let g = "";
    for (let v = 0; v <= max + 1e-9; v += sc.step) { g += `<line class="gl" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${C.num(v, 0)}</text>`; }
    xs.forEach((l, i) => { g += `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`; });
    series.forEach(s => {
      const pts = s.v.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean);
      g += `<polyline points="${pts.map(p => p.join(",")).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2" ${s.dash ? 'stroke-dasharray="5 4"' : ""}/>`;
      if (!s.dash) pts.forEach((p, i) => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="4" style="fill:${s.color};stroke:var(--panel);stroke-width:2"/>`; });
      const last = pts[pts.length - 1]; if (last) g += `<text class="ax" x="${last[0] + 8}" y="${last[1] + 4}" style="fill:var(--text)">${esc(s.name)}</text>`;
    });
    xs.forEach((l, i) => { // Hover-Spalte je Semester
      const tip = `<strong>${esc(l)}</strong><br>` + series.map(s => s.v[i] == null ? "" : `<span style="color:var(--muted)">${esc(s.name)}</span> ${C.num(s.v[i], 0)} ${unit}`).join("<br>");
      g += `<rect x="${x(i) - iw / xs.length / 2}" y="${m.t}" width="${iw / xs.length}" height="${ih}" fill="transparent" data-tip="${esc(tip)}"/>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }

  function hbars(rows, W) {
    const rh = 24, m = { l: 360, r: 50, t: 4, b: 4 }, H = m.t + m.b + rows.length * rh, max = niceMax(Math.max(...rows.map(r => r.v), 1));
    let g = "";
    rows.forEach((r, i) => {
      const yy = m.t + i * rh, w = (W - m.l - m.r) * r.v / max;
      g += `<text class="ax" x="${m.l - 8}" y="${yy + rh / 2 + 4}" text-anchor="end" style="fill:var(--text)">${esc(r.label)}</text>
        <rect x="${m.l}" y="${yy + 3}" width="${Math.max(2, w)}" height="${rh - 8}" rx="3" style="fill:${r.color || "var(--series-1)"}" data-tip="${esc(r.tip)}"/>
        <text class="ax" x="${m.l + w + 6}" y="${yy + rh / 2 + 4}">${h1(r.v)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img">${g}</svg>`;
  }

  U.charts = { stacked, lines, legend, tableView, scale };   // auch für andere Ansichten (z. B. Anki)
  let dashSem = null;
  function quelle() {
    const K = Array.isArray(U.kalenderIst) && U.kalenderIst.length ? U.kalenderIst : null;
    if (!K) { const mm = C.minutenMap(); return { kal: false, eintraege: U.tagebuch, stunden: b => C.stunden(b, mm), gesamt: C.stundenGesamt() }; }
    const min = {}, allg = {}; let ges = 0;
    K.forEach(e => { if (e.b) min[e.b] = (min[e.b] || 0) + e.min; else { const s = C.semOf(e.d); allg[s] = (allg[s] || 0) + e.min; } ges += e.min; });
    const eintraege = K.filter(e => e.q !== "alt").map(e => ({ datum: e.d, modul: e.b ? e.b.split("@")[0] : null, semester: e.b ? e.b.split("@")[1] : C.semOf(e.d), min: e.min }));
    return { kal: true, eintraege, stunden: b => (min[b.id] || 0) / 60, gesamt: ges / 60, belegungsMin: min, allgemeinH: s => (allg[s] || 0) / 60 };
  }

  U.views.dashboard = () => {
    const S = U.studium, Q = quelle(), stunden = Q.stunden;
    const sems = [...new Set(U.belegungen.map(b => b.semester).concat(Q.eintraege.map(e => e.semester)).filter(Boolean))].sort((a, b) => C.semIdx(a) - C.semIdx(b));
    const hasData = s => Q.eintraege.some(e => e.semester === s);
    if (!dashSem || !sems.includes(dashSem)) dashSem = hasData(C.currentSem()) ? C.currentSem() : [...sems].reverse().find(hasData) || sems[sems.length - 1];

    const farbIdx = {}; let naechste = 0;
    sems.forEach(s => {
      const bs = C.faecherIn(s), belegt = new Set(bs.map(b => farbIdx[b.modul]).filter(i => i != null));
      bs.forEach(b => {
        if (farbIdx[b.modul] != null) return;
        let i = naechste % 7, n = 0; while (belegt.has(i) && n++ < 7) i = (i + 1) % 7;
        farbIdx[b.modul] = i; belegt.add(i); naechste = i + 1;
      });
    });
    const modFarbe = m => m == null ? "var(--series-8)" : C.colorVar(farbIdx[m] != null ? farbIdx[m] : 0);
    const farbe = b => modFarbe(b.modul);

    const entries = Q.eintraege.filter(e => e.semester === dashSem);
    const fach = C.faecherIn(dashSem), series = fach.map(b => ({ id: b.modul, name: U.shortName(b.name), color: modFarbe(b.modul) }));
    if (entries.some(e => !e.modul)) series.push({ id: null, name: "Allgemeines", color: "var(--series-8)" });
    entries.forEach(e => { if (e.modul && !series.some(s => s.id === e.modul)) series.push({ id: e.modul, name: U.shortName((U.belegungen.find(b => b.modul === e.modul) || { name: e.modul }).name), color: modFarbe(e.modul) }); });
    let weekHtml = "<p class='meta'>Keine Einträge in diesem Semester.</p>";
    if (entries.length) {
      const dates = entries.map(e => e.datum).sort(), first = C.weekStart(dates[0]);
      const lastD = dates[dates.length - 1] > C.today() || C.semOf(C.today()) !== dashSem ? dates[dates.length - 1] : C.today();
      const cols = [];
      for (let w = first; w <= lastD; w = C.addDays(w, 7)) {
        const we = C.addDays(w, 6), [yy, kw] = C.isoWeek(w);
        cols.push({ label: "KW " + kw, tipTitle: `KW ${kw} (${C.fmtDate(w)} bis ${C.fmtDate(we)})`, parts: series.map(s => ({ name: s.name, color: s.color, v: entries.filter(e => e.datum >= w && e.datum <= we && e.modul === s.id).reduce((a, e) => a + e.min, 0) / 60 })) });
      }
      const tot = entries.reduce((a, e) => a + e.min, 0) / 60;
      weekHtml = `<p class="meta">${h1(tot)} Stunden in ${cols.length} Wochen, im Schnitt ${h1(tot / cols.length)} pro Woche.</p>${legend(series)}<div class="chart">${stacked(cols, 760, 260, "h")}</div>` +
        tableView(["Woche", ...series.map(s => s.name)], cols.map(c => [c.tipTitle, ...c.parts.map(p => h1(p.v))]));
    }

    const perSem = sems.map(s => {
      const bs = C.faecherIn(s), h = bs.reduce((a, b) => a + stunden(b), 0);
      return { s, h, mods: bs.length, cr: bs.filter(b => b.bestanden).reduce((a, b) => a + b.credits, 0), angetreten: bs.filter(b => b.angetreten).length };
    }).filter(r => r.h > 0 || r.mods);
    const semCols = perSem.map(r => ({ label: C.semLabel(r.s).replace(" ", " "), tipTitle: C.semLabel(r.s),   // nach Modul gestapelt, Farbe je Fach
      parts: C.faecherIn(r.s).filter(b => stunden(b) > 0).sort((a, b) => stunden(b) - stunden(a)).map(b => ({ name: U.shortName(b.name), color: farbe(b), v: stunden(b) })) }));
    const semHtml = `<div class="chart">${stacked(semCols, 760, 220, "h")}</div>` + tableView(["Semester", "Stunden", "Module", "Credits bestanden"], perSem.map(r => [C.semLabel(r.s), h1(r.h), r.mods, r.cr]));

    const status = b => b.anerkannt ? "anerkannt" : b.bestanden ? "bestanden" + (b.note != null ? " · Note " + h1(b.note) : "")
      : C.semIdx(b.semester) > C.semIdx(C.currentSem()) ? "geplant" : C.semIdx(b.semester) === C.semIdx(C.currentSem()) ? "läuft" : b.angetreten ? "nicht bestanden" : "offen";
    const maxH = Math.max(1, ...U.belegungen.map(stunden));
    const smRows = [...perSem].reverse().filter(r => r.h > 0 || (Q.allgemeinH && Q.allgemeinH(r.s) > 0) || C.semIdx(r.s) <= C.semIdx(C.currentSem())).map(r => {
      const bs = C.faecherIn(r.s).slice().sort((a, b) => stunden(b) - stunden(a));
      const ah = Q.allgemeinH ? Q.allgemeinH(r.s) : 0, cr = bs.reduce((a, b) => a + (b.credits || 0), 0);
      const zeile = (name, farbe, h, credits, st) => `<tr><td><span class="qchip" style="--c:${farbe}">${esc(name)}</span></td>
        <td style="width:34%"><div class="bar" style="height:10px"><i style="display:block;height:100%;width:${(100 * h / maxH).toFixed(1)}%;background:${farbe}" data-tip="${esc(name)}: ${h1(h)} h"></i></div></td>
        <td class="r"><b>${h1(h)}</b></td><td class="r">${credits || "–"}</td><td class="r">${credits && h ? h1(h / credits) : "–"}</td><td class="meta">${esc(st)}</td></tr>`;
      return `<tr class="sem"><td colspan="2">${esc(C.semLabel(r.s))} <span class="meta" style="font-weight:500">· ${bs.length} Module</span></td><td class="r">${h1(r.h + ah)} h</td><td class="r">${cr || ""}</td><td class="r">${cr && r.h ? h1(r.h / cr) : ""}</td><td></td></tr>` +
        bs.map(b => zeile(U.shortName(b.name) + " (" + b.modul + ")", farbe(b), stunden(b), b.credits, status(b))).join("") +
        (ah >= 0.05 ? zeile(U.allgemein(), "var(--series-8)", ah, 0, "ohne Modul") : "");
    }).join("");
    const smHtml = `<table class="tbl"><tr><th>Modul</th><th></th><th class="r">Stunden</th><th class="r">Credits</th><th class="r">Std/Credit</th><th>Status</th></tr>${smRows}</table>`;

    let acc = 0; const ist = [], soll = [], xs = [];
    const upTo = Math.max(...sems.map(C.semIdx).concat([C.semIdx(C.currentSem())]));
    for (let i = Math.min(...sems.map(C.semIdx)); i <= upTo; i++) {
      const key = (i % 2 === 1 ? "WiSe" : "SoSe") + String(Math.floor(i / 2) % 100).padStart(2, "0") + (i % 2 === 1 ? "-" + String((Math.floor(i / 2) + 1) % 100).padStart(2, "0") : "");
      const nr = C.semNr(key);
      acc += U.belegungen.filter(b => b.semester === key && b.bestanden).reduce((a, b) => a + b.credits, 0);
      xs.push(C.semLabel(key).replace(" ", " ")); ist.push(C.semIdx(key) <= C.semIdx(C.currentSem()) ? acc : null); soll.push(Math.min(S.creditsZiel, nr * S.creditsProSemester));
    }
    const credHtml = `${legend([{ name: "Erreicht", color: "var(--series-1)" }, { name: "Regelstudienzeit (Ende des Semesters)", color: "var(--series-8)" }])}<div class="chart">${lines(xs, [{ name: "Soll", color: "var(--series-8)", v: soll, dash: true }, { name: "Ist", color: "var(--series-1)", v: ist }], 760, 240, "Credits")}</div>` +
      tableView(["Semester", "Credits erreicht (kumuliert)", "Regelstudienzeit"], xs.map((x, i) => [x.replace(" ", " "), ist[i] == null ? "" : ist[i], soll[i]]));

    const rows = U.belegungen.filter(b => b.credits && stunden(b) > 0 && b.bestanden).map(b => ({ label: U.shortName(b.name) + " · " + C.semLabel(b.semester), color: farbe(b), v: stunden(b) / b.credits, tip: `<strong>${esc(b.name)}</strong><br>${h1(stunden(b))} h bei ${b.credits} Credits${b.note != null ? "<br>Note " + h1(b.note) : ""}` }))
      .sort((a, b) => b.v - a.v);
    const spcHtml = rows.length ? `<div class="chart">${hbars(rows, 760)}</div>` + tableView(["Fach", "Stunden pro Credit"], rows.map(r => [r.label, h1(r.v)])) : "<p class='meta'>Noch keine bestandenen Module mit Stunden.</p>";

    const h = Q.gesamt, cr = C.credits(), po = C.schnittPO();
    return {
      html: U.head({ title: "Dashboard", lead: Q.kal ? "Stunden, Credits und Verlauf. Stunden aus den Ist-Terminen im Kalender (ohne Dopplungen), Credits aus den Belegungen." : "Stunden, Credits und Verlauf. Berechnet aus Lerntagebuch und Belegungen." }) + `
      <div class="kpis">
        <div class="kpi accent"><div class="n">${cr} / ${S.creditsZiel}</div><div class="l">Credits</div><div class="bar" style="margin-top:12px"><i style="width:${Math.min(100, 100 * cr / S.creditsZiel)}%"></i></div></div>
        <div class="kpi"><div class="n">${po ? C.num(po.t, 1) : "–"}</div><div class="l">${esc(C.schnittText)}</div><div class="s">${po ? `genau ${C.num(po.d, 2)} aus ${po.n} Noten` : ""}</div></div>
        <div class="kpi"><div class="n">${C.num(h, 0)} h</div><div class="l">Stunden insgesamt</div></div>
        <div class="kpi"><div class="n">${cr ? C.num(h / cr, 1) : "–"}</div><div class="l">Stunden pro Credit</div></div>
      </div>
      <div class="cols2 eq">
        <section class="panel"><div class="ph"><h3>Stunden pro Woche</h3><label class="meta" style="display:flex;gap:8px;align-items:center">Semester <select id="dsem">${[...sems].reverse().filter(hasData).map(s => `<option value="${s}" ${s === dashSem ? "selected" : ""}>${esc(C.semLabel(s))}</option>`).join("")}</select></label></div>${weekHtml}</section>
        <section class="panel"><div class="ph"><h3>Credits im Verlauf</h3></div>${credHtml}</section>
        <section class="panel"><div class="ph"><h3>Stunden pro Semester</h3></div>${semHtml}</section>
        <section class="panel"><div class="ph"><h3>Stunden pro Credit</h3><span class="meta">bestandene Module</span></div>${spcHtml}</section>
      </div>
      <section class="panel flat" style="margin-top:20px"><div class="ph"><h3>Stunden je Semester und Modul</h3><span class="meta">${Q.kal ? "aus dem Kalender, inkl. Zeit vor dem Tagebuch" : "aus Lerntagebuch und Stunden vor dem Tagebuch"}</span></div>${smHtml}</section>`,
      wire() { const s = $("#dsem"); if (s) s.onchange = e => { dashSem = e.target.value; U.rerender(); }; }
    };
  };
})();
