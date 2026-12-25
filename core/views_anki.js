(function () {
  "use strict";
  const U = window.UNI, C = U.calc, esc = U.esc;
  const ZIEL_MIN = 15;   // Tagesziel Anki in Minuten (Budget aus der Lernplanung)
  const int0 = v => String(Math.round(v));
  const dm = s => s.slice(8, 10) + "." + s.slice(5, 7) + ".";
  const lerntag = () => { const d = new Date(Date.now() - 4 * 3600 * 1000); return C.iso(d); };   // Anki-Tag beginnt um 4 Uhr

  U.ankiToTagebuch = function () {
    let changed = 0;
    Object.keys(U.faecher).forEach(id => {
      const A = U.faecher[id].anki, b = C.belegung(id);
      if (!A || !A.tage || !b) return;
      Object.keys(A.tage).forEach(d => {
        const t = A.tage[d], min = Math.round(t.min * 10) / 10, was = "Anki: " + t.n + " Karten";
        if (min <= 0) return;
        const ex = U.tagebuch.find(e => e.quelle === "anki" && e.datum === d && e.modul === b.modul && e.semester === b.semester);
        if (!ex) { U.tagebuch.push({ datum: d, modul: b.modul, semester: b.semester, min, was, quelle: "anki" }); changed++; }
        else if (!ex.angepasst && (ex.min !== min || ex.was !== was)) { ex.min = min; ex.was = was; changed++; }
      });
    });
    if (changed) U.save("tagebuch");
    return changed;
  };

  U.ankiPanel = function (id) {
    const A = U.fach(id).anki;
    if (!A) return `<div class="empty">Noch kein Anki-Stand. <code>Portal/tools/anki_sync.bat</code> doppelklicken, danach hier F5 drücken.</div>`;
    const tage = A.tage || {}, heute = lerntag(), CH = U.charts;
    const day = s => tage[s] || { n: 0, min: 0, nochmal: 0, neu: 0 };
    const back = n => C.addDays(heute, -n);
    const sum = (from, f) => { let a = 0; for (let d = from; d <= heute; d = C.addDays(d, 1)) a += f(day(d)); return a; };

    const t = day(heute);
    const w7 = sum(back(6), x => x.n), m7 = sum(back(6), x => x.min), d7 = sum(back(6), x => x.n > 0 ? 1 : 0);
    const n30 = sum(back(29), x => x.n), a30 = sum(back(29), x => x.nochmal);
    let streak = 0; for (let d = t.n > 0 ? heute : back(1); day(d).n > 0; d = C.addDays(d, -1)) streak++;
    const all = Object.keys(tage).sort(), total = all.reduce((a, d) => a + tage[d].n, 0), totalMin = all.reduce((a, d) => a + tage[d].min, 0);

    const ks = Object.values(A.karten || {});
    const st = { neu: 0, lernt: 0, jung: 0, reif: 0, pausiert: 0, problem: 0 };
    ks.forEach(k => { if (k.pausiert) st.pausiert++; else if (k.typ === 0) st.neu++; else if (k.typ === 1) st.lernt++; else if (k.ivl >= 21) st.reif++; else st.jung++; if (k.lapses >= 2) st.problem++; });
    const due = ks.filter(k => !k.pausiert && k.faellig && k.faellig <= heute).length;

    const days30 = Array.from({ length: 30 }, (_, i) => back(29 - i));
    const colsN = days30.map(d => { const x = day(d); return { label: dm(d), tipTitle: C.fmtDay(d), parts: [{ name: "Gewusst", color: "var(--series-1)", v: x.n - x.nochmal }, { name: "Nochmal", color: "var(--series-2)", v: x.nochmal }] }; });
    const colsM = days30.map(d => ({ label: dm(d), tipTitle: C.fmtDay(d), parts: [{ name: "Minuten", color: "var(--series-3)", v: day(d).min }] }));
    const fut = Array.from({ length: 14 }, (_, i) => C.addDays(heute, i));
    const colsF = fut.map((d, i) => ({ label: dm(d), tipTitle: (i === 0 ? "Heute (inkl. überfällig) " : "") + C.fmtDay(d), parts: [{ name: "Fällig", color: "var(--series-7)", v: ks.filter(k => !k.pausiert && k.faellig && (i === 0 ? k.faellig <= d : k.faellig === d)).length }] }));

    const tableRows = all.slice().reverse().map(d => [C.fmtDate(d), tage[d].n, tage[d].neu, tage[d].nochmal, tage[d].n ? Math.round(100 * (tage[d].n - tage[d].nochmal) / tage[d].n) + " %" : "", C.num(tage[d].min, 1)]);

    return `<div class="kpis">
        <div class="kpi"><div class="n">${t.n}</div><div class="l">Karten heute</div><div class="s">${C.num(t.min, 1)} von ${ZIEL_MIN} Min Ziel${t.min >= ZIEL_MIN ? " ✓" : ""}</div></div>
        <div class="kpi"><div class="n">${w7}</div><div class="l">Karten in 7 Tagen</div><div class="s">${C.num(m7, 0)} Min · an ${d7} von 7 Tagen gelernt</div></div>
        <div class="kpi"><div class="n">${streak}</div><div class="l">${streak === 1 ? "Tag" : "Tage"} in Folge gelernt</div><div class="s">${t.n ? "inkl. heute" : "heute noch nichts"}</div></div>
        <div class="kpi"><div class="n">${n30 ? Math.round(100 * (n30 - a30) / n30) + " %" : "–"}</div><div class="l">Gewusst (30 Tage)</div><div class="s">${a30} mal „Nochmal“ bei ${n30}</div></div>
        <div class="kpi"><div class="n">${due}</div><div class="l">Heute fällig</div><div class="s">${st.neu} neue noch nicht gelernt</div></div>
      </div>
      <p class="meta">Stand ${esc(A.stand)} (Aktualisieren: <code>Portal/tools/anki_sync.bat</code>, dann F5). Insgesamt ${total} Wiederholungen, ${C.num(totalMin / 60, 1)} Stunden an ${all.length} Tagen. Ein Anki-Tag beginnt um 4 Uhr.</p>
      <div class="ankigrid"><section class="panel"><div class="ph"><h3>Wiederholungen pro Tag</h3><span class="meta">30 Tage</span></div>${CH.legend([{ name: "Gewusst", color: "var(--series-1)" }, { name: "Nochmal", color: "var(--series-2)" }])}<div class="chart">${CH.stacked(colsN, 760, 220, "Karten", int0)}</div></section>
      <section class="panel"><div class="ph"><h3>Minuten pro Tag</h3><span class="meta">Ziel: ${ZIEL_MIN} Minuten täglich</span></div><div class="chart">${CH.stacked(colsM, 760, 200, "Min", v => C.num(v, 1))}</div></section>
      <section class="panel"><div class="ph"><h3>Was kommt: fällige Karten</h3><span class="meta">14 Tage</span></div><div class="chart">${CH.stacked(colsF, 760, 200, "Karten", int0)}</div></section>
      <section class="panel"><div class="ph"><h3>Kartenstatus</h3></div><table class="tbl narrow"><tr><th>Neu</th><th>Lernt</th><th>Jung (&lt; 21 T)</th><th>Reif (≥ 21 T)</th><th>Pausiert</th><th>Problemkarten</th></tr>
        <tr><td class="r">${st.neu}</td><td class="r">${st.lernt}</td><td class="r">${st.jung}</td><td class="r">${st.reif}</td><td class="r">${st.pausiert}</td><td class="r">${st.problem}</td></tr></table>
        <p class="meta">Problemkarten: mindestens 2 Fehlversuche.</p>
        ${CH.tableView(["Datum", "Wiederholungen", "davon erstmals", "Nochmal", "Gewusst", "Minuten"], tableRows)}</section></div>`;
  };
})();
