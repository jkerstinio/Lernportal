(function () {
  "use strict";
  const U = window.UNI, esc = U.esc;

  const P = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5-10-5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M19 19v2H6"/>',
    chart: '<path d="M4 20V11"/><path d="M10 20V4"/><path d="M16 20v-6"/><path d="M22 20H2"/>',
    checks: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
    download: '<path d="M12 3v12M7 11l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 21V9M7 13l5-5 5 5M5 3h14"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    play: '<path d="M7 4v16l13-8z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'
  };
  U.icon = (name, size) => `<svg class="ic" width="${size || 18}" height="${size || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

  U.head = o => `<header class="phead"><div class="ptitle">${o.crumb ? `<div class="crumb">${o.crumb}</div>` : ""}<h1>${o.title}</h1>${o.lead ? `<p class="lead">${o.lead}</p>` : ""}</div>${o.actions ? `<div class="pact">${o.actions}</div>` : ""}</header>`;

  U.fachFarbe = id => {
    const sem = U.calc.currentSem(), fs = U.calc.faecherIn(sem), i = fs.findIndex(b => b.id === id);
    if (i >= 0) return U.calc.colorVar(i);
    let h = 0; String(id).split("").forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    return U.calc.colorVar(h % 7);
  };

  U.ring = (pct, label, size) => {
    const s = size || 72, r = (s - 10) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
    return `<div class="ring" style="width:${s}px;height:${s}px"><svg viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" role="img" aria-label="${esc(label || "")}"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="rg-bg"/><circle cx="${s / 2}" cy="${s / 2}" r="${r}" class="rg-fg" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${s / 2} ${s / 2})"/></svg><span>${Math.round(v)}<small>%</small></span></div>`;
  };
  const lesbar = () => {
    if (!document.body.classList.contains("web") || !matchMedia("(max-width: 860px)").matches) return;
    document.querySelectorAll("#rtask svg[viewBox]:not([data-breit])").forEach(s => {
      s.dataset.breit = "1"; if (s.closest("button, .am-editor, .am, .am-wrap, [contenteditable]") || s.querySelector("[data-s]")) return;
      const w = s.viewBox.baseVal.width, da = s.getBoundingClientRect().width;
      if (!da || da >= w * 0.75) return;
      const d = document.createElement("div"); d.className = "svgroll"; s.before(d); d.append(s); s.style.minWidth = Math.round(w * 0.75) + "px";
    });
  };
  document.addEventListener("change", e => {
    const s = e.target; if (!document.body.classList.contains("web") || !s.matches || !s.matches("#rtask select.lsel")) return;
    for (let n = s.nextElementSibling, k = 0; n && k < 2; n = n.nextElementSibling, k++) if (n.className === "lvoll") { n.remove(); break; } else if (!n.classList.contains("lrich")) break;
    if (!s.value || s.closest("table") || !matchMedia("(max-width: 860px)").matches) return;
    const c = document.createElement("canvas").getContext("2d"), t = s.options[s.selectedIndex].text; c.font = getComputedStyle(s).font;
    if (c.measureText(t).width + 40 <= s.clientWidth) return;
    const v = document.createElement("small"); v.className = "lvoll"; v.textContent = t; s.after(v);
  });
  new MutationObserver(lesbar).observe(document.documentElement, { childList: true, subtree: true });
})();
