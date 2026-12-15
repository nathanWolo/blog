(function () {
  "use strict";
  const D = JSON.parse(document.getElementById("rjb-data").textContent);
  const NS = "http://www.w3.org/2000/svg";
  const root = document.documentElement;
  const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
  const fmt = (n) => (n == null ? "–" : Number(n).toLocaleString("en-US"));
  const usd = (n) => (n == null ? "–" : "$" + n.toFixed(2));
  const shortName = (n) => n.replace(/^Claude |^Gemini 4 /, "");
  function s(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, str, attrs) {
    const t = s("text", Object.assign({ x: x, y: y }, attrs || {}), parent);
    t.textContent = str;
    return t;
  }
  function h(tag, cls, text, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  // A bar from the baseline x0 to x1, square at the baseline, 4px rounded data end.
  function hbar(x0, x1, y, bh) {
    const w = x1 - x0;
    if (w <= 0) return "";
    const r = Math.min(4, w, bh / 2);
    return `M${x0},${y}H${x1 - r}A${r},${r} 0 0 1 ${x1},${y + r}V${y + bh - r}A${r},${r} 0 0 1 ${x1 - r},${y + bh}H${x0}Z`;
  }
  function svgRoot(el, W, H, label) {
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": label });
    el.appendChild(svg);
    return svg;
  }

  // ---------------------------------------------------------------- tooltip
  const tip = document.getElementById("tip");
  function showTip(rows, x, y) {
    tip.replaceChildren();
    for (const r of rows) {
      const d = h("div", r.cls || "", null, tip);
      if (r.key) { const k = h("span", "tk", null, d); k.style.background = r.key; }
      if (r.b != null) h("b", null, String(r.b), d);
      h("span", null, r.t, d);
    }
    tip.hidden = false;
    const b = tip.getBoundingClientRect();
    let L = x + 14, T = y + 14;
    if (L + b.width > innerWidth - 8) L = x - b.width - 14;
    if (T + b.height > innerHeight - 8) T = y - b.height - 14;
    tip.style.left = Math.max(8, L) + "px";
    tip.style.top = Math.max(8, T) + "px";
  }
  function hideTip() { tip.hidden = true; }
  function bindTip(el, rowsFn, onEnter, onLeave) {
    const show = (e) => { showTip(rowsFn(), e.clientX, e.clientY); if (onEnter) onEnter(); };
    el.addEventListener("pointermove", show);
    el.addEventListener("pointerdown", show);
    el.addEventListener("pointerleave", () => { hideTip(); if (onLeave) onLeave(); });
    el.addEventListener("focus", () => {
      const r = el.getBoundingClientRect();
      showTip(rowsFn(), r.left + r.width / 2, r.top + r.height / 2);
      if (onEnter) onEnter();
    });
    el.addEventListener("blur", () => { hideTip(); if (onLeave) onLeave(); });
  }
  addEventListener("scroll", hideTip, { passive: true });

  // One tab stop per chart: the SVG root takes focus and the arrow keys move between its marks.
  // items: [{ hit, rows, enter, leave }]; cols > 0 makes a grid (left/right in a row, up/down by a row).
  function keyNav(svg, items, label, cols) {
    svg.setAttribute("tabindex", 0);
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", label);
    const fig = svg.closest("figure");
    const cap = fig && fig.querySelector("figcaption");
    if (cap) { if (!cap.id) cap.id = fig.id + "-cap"; svg.setAttribute("aria-describedby", cap.id); }
    const ring = s("rect", { fill: "none", stroke: css("--ink"), "stroke-width": 1.5, rx: 3, visibility: "hidden", "pointer-events": "none" }, svg);
    let cur = -1;
    const leave = () => { if (cur >= 0 && items[cur].leave) items[cur].leave(); };
    const go = (i) => {
      leave();
      cur = Math.max(0, Math.min(items.length - 1, i));
      const it = items[cur];
      if (it.enter) it.enter();
      const b = it.hit.getBBox();
      ring.setAttribute("x", b.x - 1); ring.setAttribute("y", b.y - 1);
      ring.setAttribute("width", Math.max(0, b.width + 2)); ring.setAttribute("height", Math.max(0, b.height + 2));
      ring.setAttribute("visibility", it.noRing ? "hidden" : "visible");
      const r = it.hit.getBoundingClientRect();
      showTip(it.rows(), r.left + Math.min(r.width / 2, 60), r.top + r.height / 2);
    };
    svg.addEventListener("keydown", (e) => {
      const c = cols || 1;
      const step = { ArrowLeft: cols ? -1 : -1, ArrowRight: 1, ArrowUp: cols ? -c : -1, ArrowDown: cols ? c : 1 }[e.key];
      if (e.key === "Home" || e.key === "End") { e.preventDefault(); go(e.key === "Home" ? 0 : items.length - 1); return; }
      if (step == null) return;
      e.preventDefault();
      go(cur < 0 ? 0 : cur + step);
    });
    svg.addEventListener("blur", () => { leave(); cur = -1; ring.setAttribute("visibility", "hidden"); hideTip(); });
  }
  const tooNarrow = (el, min) => el.clientWidth < (min || 200);

  // ---------------------------------------------------------------- tables
  const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  function sortKey(value, numeric) {
    const text = String(value ?? "").trim();
    if (!text || text === "–" || text === "—") return null;
    if (!numeric) return text;
    // Display values include tied ranks (19=), estimates (~$27) and grouped counts.
    const n = Number(text.replace(/[$~,=]/g, "").replace("−", "-"));
    return Number.isFinite(n) ? n : null;
  }
  function table(head, rows, numeric) {
    const t = document.createElement("table");
    const tr = h("tr", null, null, h("thead", null, null, t));
    const tb = h("tbody", null, null, t);
    const entries = rows.map((r, index) => {
      const row = h("tr", null, null, tb);
      r.forEach((c, i) => h("td", numeric[i] ? "num" : "", c == null ? "–" : String(c), row));
      return { row, index, keys: r.map((c, i) => sortKey(c, numeric[i])) };
    });
    let active;
    head.forEach((label, i) => {
      const th = h("th", numeric[i] ? "num" : "", null, tr);
      th.scope = "col";
      const button = h("button", "sort-column", label, th);
      button.type = "button";
      button.addEventListener("click", () => {
        const descending = th.getAttribute("aria-sort") === "ascending";
        if (active) active.removeAttribute("aria-sort");
        active = th;
        th.setAttribute("aria-sort", descending ? "descending" : "ascending");
        entries.sort((a, b) => {
          const x = a.keys[i], y = b.keys[i];
          if (x === y) return a.index - b.index;
          if (x == null || y == null) return x == null ? 1 : -1;
          const cmp = numeric[i] ? x - y : names.compare(x, y);
          return (descending ? -cmp : cmp) || a.index - b.index;
        });
        tb.replaceChildren(...entries.map(e => e.row));
        t.parentElement.scrollTop = 0;
      });
    });
    return t;
  }
  const TABLES = {};

  // ---------------------------------------------------------------- leaderboard
  const lbGroups = [
    { key: "GPT", color: "--s1" },
    { key: "Claude", color: "--s2" },
    { key: "Gemini", color: "--s4" },
  ];
  const lbGroup = m => m.name.split(/[ -]/)[0];
  const lbColor = m => css(lbGroups.find(g => g.key === lbGroup(m)).color);
  const trialCost = m => usd(m.cost);
  function costNote(m) {
    if (m.cost != null) return `Estimated cost ${trialCost(m)}` + (m.cpp ? ` · ${usd(m.cpp)} per point` : "");
    return "No cost estimate";
  }
  let lbFilter = "all";
  function drawLB(el) {
    if (tooNarrow(el)) return;
    const W = el.clientWidth;
    const small = W < 440;
    const list = D.models.filter((m) => lbFilter === "all" || lbGroup(m) === lbFilter);
    const leg = h("div", "legend", null, el);
    for (const hh of lbGroups) {
      const sp = h("span", null, null, leg);
      h("i", null, null, sp).style.background = css(hh.color);
      sp.appendChild(document.createTextNode(hh.key));
    }
    const nameW = small ? 116 : 136, right = 26, top = 30, rowH = small ? 20 : 21, bh = small ? 11 : 10;
    const H = top + list.length * rowH + 26;
    const svg = svgRoot(el, W, H, `Bar chart of verified points per model, with the author baseline at ${D.human.points}`);
    const items = [];
    const max = 120, x0 = nameW, x1 = W - right;
    const X = (v) => x0 + (x1 - x0) * v / max;
    for (let v = 0; v <= max; v += small ? 40 : 20) {
      s("line", { x1: X(v), x2: X(v), y1: top - 4, y2: H - 22, class: v ? "gridline" : "baseline" }, svg);
      txt(svg, X(v), H - 7, v, { class: "tick", "text-anchor": "middle" });
    }
    s("line", { x1: X(D.human.points), x2: X(D.human.points), y1: top - 12, y2: H - 22, class: "ref" }, svg);
    txt(svg, X(D.human.points) - 5, top - 15, `${D.human.label}: ${D.human.points}`,
        { class: "reflab", "text-anchor": "end" });
    list.forEach((m, i) => {
      const y = top + i * rowH;
      const g = s("g", { class: "mark" }, svg);
      txt(g, x0 - 8, y + bh - 1, m.name, { class: "lab", "text-anchor": "end", style: small ? "font-size:11px" : null });
      if (m.points > 0) s("path", { d: hbar(X(0), X(m.points), y, bh), fill: lbColor(m) }, g);
      txt(g, X(m.points) + 5, y + bh - 1.5, m.points, { class: "val" });
      const hit = s("rect", { x: 0, y: y - (rowH - bh) / 2, width: W, height: rowH, class: "hit" }, svg);
      const rows = () => [
        { cls: "tv", t: `${m.points} point${m.points === 1 ? "" : "s"}` },
        { cls: "tn", t: m.name },
        { cls: "tm", t: `Rank ${m.rank} · ${fmt(m.sims)} simulated runs · ${m.subs} submissions` },
        { cls: "tm", t: costNote(m) },
      ];
      const enter = () => g.classList.add("hl"), leave = () => g.classList.remove("hl");
      bindTip(hit, rows, enter, leave);
      items.push({ hit, rows, enter, leave });
    });
    keyNav(svg, items, `Bar chart of verified points for ${list.length} models, with the author baseline at ${D.human.points}. Use the up and down arrow keys to read each bar, or open the table below.`);
  }
  function lbFilters() {
    const box = document.getElementById("lb-filter");
    if (!box) return;
    const opts = [["all", `All (${D.models.length})`]].concat(
      lbGroups.map((x) => [x.key, `${x.key} (${D.models.filter((m) => lbGroup(m) === x.key).length})`]));
    for (const [k, label] of opts) {
      const b = h("button", null, label, box);
      b.type = "button";
      b.setAttribute("aria-pressed", String(k === lbFilter));
      b.addEventListener("click", () => {
        lbFilter = k;
        for (const c of box.children) c.setAttribute("aria-pressed", String(c === b));
        redraw("lb");
      });
    }
  }
  TABLES.lb = () => table(["Rank", "Model", "Family", "Points", "Simulated runs", "Submissions", "Est. cost"],
    D.models.map((m) => [m.rank, m.name, lbGroup(m), m.points, fmt(m.sims), m.subs, trialCost(m)]).concat(
      [["", D.human.label, "—", D.human.points, "", "", ""]]),
    [0, 0, 0, 1, 1, 1, 1]);
  // ---------------------------------------------------------------- pareto
  function drawPareto(el) {
    if (tooNarrow(el)) return;
    const W = el.clientWidth, small = W < 520;
    const pts = D.models.filter((m) => m.cost != null);
    const leg = h("div", "legend", null, el);
    lbGroups.filter(hh => pts.some(p => lbGroup(p) === hh.key)).forEach((hh) => {
      const sp = h("span", null, null, leg); h("i", "ring", null, sp).style.background = css(hh.color);
      sp.appendChild(document.createTextNode(hh.key));
    });
    const sp = h("span", null, null, leg); const k = h("i", "line", null, sp); k.style.background = css("--ink2");
    sp.appendChild(document.createTextNode("price-performance frontier"));
    const sp2 = h("span", null, null, leg); const k2 = h("i", "ring frontier", null, sp2);
    k2.style.boxShadow = `0 0 0 2px var(--surface), 0 0 0 3.5px ${css("--ink")}`; k2.style.background = css("--ink3");
    sp2.appendChild(document.createTextNode("trial on the frontier"));
    const H = small ? 320 : 380;
    const m = { l: 34, r: 16, t: 14, b: 38 };
    const lx = (c) => Math.log10(c), d0 = lx(0.7), d1 = lx(80);
    const X = (c) => m.l + (W - m.l - m.r) * (lx(c) - d0) / (d1 - d0);
    const Y = (p) => H - m.b - (H - m.t - m.b) * p / 70;
    const svg = svgRoot(el, W, H, "Scatter of estimated cost against verified points, with the Pareto frontier");
    for (let p = 0; p <= 70; p += 10) {
      s("line", { x1: m.l, x2: W - m.r, y1: Y(p), y2: Y(p), class: p ? "gridline" : "baseline" }, svg);
      txt(svg, m.l - 6, Y(p) + 3.5, p, { class: "tick", "text-anchor": "end" });
    }
    for (const c of [1, 2, 5, 10, 20, 50]) {
      s("line", { x1: X(c), x2: X(c), y1: m.t, y2: H - m.b, class: "gridline" }, svg);
      txt(svg, X(c), H - m.b + 15, "$" + c, { class: "tick", "text-anchor": "middle" });
    }
    txt(svg, W - m.r, H - 4, "Estimated cost per trial (log scale)", { class: "tick", "text-anchor": "end" });
    txt(svg, m.l, m.t - 2, "Points", { class: "tick" });
    const fr = pts.filter((p) => p.pareto).sort((a, b) => a.cost - b.cost);
    let d = `M${X(fr[0].cost)},${Y(fr[0].points)}`;
    for (const p of fr.slice(1)) d += `H${X(p.cost)}V${Y(p.points)}`;
    s("path", { d: d, fill: "none", stroke: css("--ink2"), "stroke-width": 1.5, "stroke-linejoin": "round" }, svg);
    const boxes = [];
    const place = (x, y, w, hgt) => {
      const b = [x, y - hgt, x + w, y];
      if (b[0] < m.l || b[2] > W - 2 || b[1] < 0) return false;
      if (boxes.some((q) => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]))) return false;
      boxes.push(b); return true;
    };
    pts.forEach((p) => boxes.push([X(p.cost) - 6, Y(p.points) - 6, X(p.cost) + 6, Y(p.points) + 6]));
    for (let i = 1; i < fr.length; i++) {
      const xa = X(fr[i - 1].cost), xb = X(fr[i].cost), ya = Y(fr[i - 1].points), yb = Y(fr[i].points);
      boxes.push([xa, ya - 2, xb, ya + 2]);
      boxes.push([xb - 2, Math.min(ya, yb), xb + 2, Math.max(ya, yb)]);
    }
    const order = fr.slice().sort((a, b) => b.points - a.points);
    for (const p of order) {
      const x = X(p.cost), y = Y(p.points), label = small ? shortName(p.name) : p.name, w = label.length * 6.1;
      const cands = [[x + 9, y + 4, "start"], [x - 9 - w, y + 4, "end"], [x + 6, y - 7, "start"], [x - 6 - w, y - 7, "end"],
                     [x + 6, y + 16, "start"], [x - 6 - w, y + 16, "end"], [x - w / 2, y - 10, "middle"], [x - w / 2, y + 19, "middle"]];
      for (const [cx, cy, anchor] of cands) {
        if (place(cx, cy, w, 11)) {
          const tx = anchor === "start" ? cx : anchor === "end" ? cx + w : cx + w / 2;
          txt(svg, tx, cy - 1, label, { class: "lab", "text-anchor": anchor, style: "font-size:11px" });
          break;
        }
      }
    }
    const items = [];
    pts.slice().sort((a, b) => a.points - b.points).forEach((p) => {
      const g = s("g", { class: "mark" }, svg);
      if (p.pareto) s("circle", { cx: X(p.cost), cy: Y(p.points), r: 8.5, fill: "none", stroke: css("--ink"), "stroke-width": 1.5 }, g);
      s("circle", { cx: X(p.cost), cy: Y(p.points), r: 5, fill: lbColor(p), stroke: css("--surface"), "stroke-width": 2 }, g);
      const hit = s("circle", { cx: X(p.cost), cy: Y(p.points), r: 12, class: "hit" }, svg);
      const overlaps = pts.filter(q => q !== p && Math.hypot(X(q.cost)-X(p.cost), Y(q.points)-Y(p.points)) < 9);
      const rows = () => [
        { cls: "tv", t: `${p.points} points · ${trialCost(p)}` },
        { cls: "tn", t: p.name },
        { cls: "tm", t: [p.cpp ? `${usd(p.cpp)} per point` : "",
          p.tokens != null ? `${fmt(p.tokens)}M tokens` : "",
          p.pareto ? "on the frontier" : "not on the frontier"].filter(Boolean).join(" · ") },
        ...overlaps.map(q => ({ cls: "tm", t: `${q.name} · ${q.points} points · ${trialCost(q)}` })),
      ];
      const enter = () => g.classList.add("hl"), leave = () => g.classList.remove("hl");
      bindTip(hit, rows, enter, leave);
      items.push({ hit, rows, enter, leave, cost: p.cost });
    });
    items.sort((a, b) => a.cost - b.cost);
    keyNav(svg, items, `Scatter of estimated cost against verified points for ${pts.length} trials, with the price-performance frontier. Use the arrow keys to move from the cheapest trial to the most expensive, or open the table below.`);
  }
  TABLES.pareto = () => table(["Model", "Family", "Est. cost", "Points", "Cost per point", "Tokens (M)", "Frontier"],
    D.models.filter((m) => m.cost != null).slice().sort((a, b) => a.cost - b.cost)
      .map((m) => [m.name, lbGroup(m), trialCost(m), m.points, usd(m.cpp), m.tokens ?? "–", m.pareto ? "yes" : "no"]),
    [0, 0, 1, 1, 1, 1, 0]);

  const author = D.human.race ? { ...D.human, name: "Me" } : null;
  const runners = author ? [author, ...D.models] : D.models;
  const TOP = runners.slice(0, author ? 9 : 8);
  const maxPoints = Math.ceil(Math.max(...TOP.map(m => m.points)) / 10) * 10;
  const raceStyle = i => {
    const mm = TOP[i];
    if (mm === author) return { color: css("--ink"), dash: "" };
    const k = TOP.slice(1, i).filter(x => lbGroup(x) === lbGroup(mm)).length;
    return { color: lbColor(mm), dash: ["", "7 3", "2 3", "9 3 2 3"][k % 4] };
  };
  const topColor = (i) => raceStyle(i).color;
  const raceName = (n, small) => (small ? n.replace(/^Claude |^Gemini 4 /, "").replace(/^GPT-/, "") : n.replace(/^Claude |^Gemini 4 /, ""));
  const valueAt = (race, t) => { let v = 0; for (const [m, p] of race) { if (m <= t) v = p; else break; } return v; };
  // Spread label centres so no two are closer than gap, keeping them inside [lo, hi].
  function spread(ys, gap, lo, hi) {
    const ord = ys.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = ord.map((o) => o[0]);
    for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k], out[k - 1] + gap);
    if (out.length && out[out.length - 1] > hi) out[out.length - 1] = hi;
    for (let k = out.length - 2; k >= 0; k--) out[k] = Math.min(out[k], out[k + 1] - gap);
    if (out.length && out[0] < lo) { out[0] = lo; for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k], out[k - 1] + gap); }
    const res = new Array(ys.length);
    ord.forEach((o, k) => { res[o[1]] = out[k]; });
    return res;
  }
  let raceT = 120, raceUpdate = null, racePlaying = null;
  function drawRace(el) {
    if (tooNarrow(el, 260)) return;
    const W = el.clientWidth, small = W < 560;
    const leg = h("div", "legend", null, el);
    TOP.forEach((m, i) => {
      const sp = h("span", null, null, leg);
      const st = raceStyle(i);
      const ls = s("svg", { width: 22, height: 8, "aria-hidden": "true", class: "key" }, sp);
      s("line", { x1: 1, x2: 21, y1: 4, y2: 4, stroke: st.color, "stroke-width": 2.5, "stroke-dasharray": st.dash || null }, ls);
      sp.appendChild(document.createTextNode(m.name));
    });
    const sp = h("span", null, null, leg); const k = h("i", "line", null, sp); k.style.background = css("--grid");
    sp.appendChild(document.createTextNode(`the other ${D.models.length - 8} trials`));
    const H = small ? 300 : 380;
    const m = { l: 30, r: small ? 98 : 134, t: 14, b: 30 };
    const X = (t) => m.l + Math.max(0, W - m.l - m.r) * t / 120;
    const Y = (p) => H - m.b - (H - m.t - m.b) * p / maxPoints;
    const svg = svgRoot(el, W, H, "Step chart of cumulative points over the 120 minutes of each trial");
    for (let p = 0; p <= maxPoints; p += 10) {
      s("line", { x1: m.l, x2: W - m.r, y1: Y(p), y2: Y(p), class: p ? "gridline" : "baseline" }, svg);
      txt(svg, m.l - 6, Y(p) + 3.5, p, { class: "tick", "text-anchor": "end" });
    }
    for (let t = 0; t <= 120; t += small ? 30 : 15) txt(svg, X(t), H - 10, t + (t === 120 ? " min" : ""), { class: "tick", "text-anchor": "middle" });
    const cid = "race-clip";
    const clip = s("rect", { x: 0, y: 0, width: X(raceT) + 1, height: H }, s("clipPath", { id: cid }, s("defs", {}, svg)));
    const lines = s("g", { "clip-path": `url(#${cid})` }, svg);
    const path = (race) => {
      let d = `M${X(0)},${Y(0)}`;
      for (const [t, p] of race) d += `H${X(t)}V${Y(p)}`;
      return d + `H${X(120)}`;
    };
    D.models.slice(8).forEach((mm) => s("path", { d: path(mm.race), fill: "none", stroke: css("--grid"), "stroke-width": 1.25, "stroke-linejoin": "round" }, lines));
    const paths = [];
    TOP.slice().reverse().forEach((mm) => {
      const i = TOP.indexOf(mm), st = raceStyle(i);
      paths[i] = s("path", { d: path(mm.race), fill: "none", stroke: st.color, "stroke-width": mm === author ? 3 : 2, "stroke-linejoin": "round",
                              "stroke-linecap": st.dash ? "butt" : "round", "stroke-dasharray": st.dash || null }, lines);
    });
    const cursor = s("line", { y1: m.t, y2: H - m.b, stroke: css("--ink2"), "stroke-width": 1 }, svg);
    const leaders = TOP.map(() => s("line", { stroke: css("--ink3"), "stroke-width": 0.75, visibility: "hidden" }, svg));
    const dots = TOP.map((mm, i) => s("circle", { r: 4, fill: topColor(i), stroke: css("--surface"), "stroke-width": 2 }, svg));
    const labs = TOP.map((mm, i) => txt(svg, 0, 0, "", { class: "lab", style: `font-weight:600;fill:${topColor(i)}` + (small ? ";font-size:11px" : "") }));
    const hover = s("line", { y1: m.t, y2: H - m.b, stroke: css("--ink3"), "stroke-width": 1, visibility: "hidden" }, svg);
    raceUpdate = (t) => {
      clip.setAttribute("width", X(t) + 1);
      cursor.setAttribute("x1", X(t)); cursor.setAttribute("x2", X(t));
      const vals = TOP.map((mm) => valueAt(mm.race, t));
      TOP.forEach((mm, i) => { dots[i].setAttribute("cx", X(t)); dots[i].setAttribute("cy", Y(vals[i])); });
      // At the end every line is labelled; during play, the top three at the current minute.
      const end = t >= 119.99;
      const shown = end ? TOP.map((_, i) => i)
        : TOP.map((_, i) => i).sort((a, b) => vals[b] - vals[a] || a - b).slice(0, 3);
      if (author && !shown.includes(0)) shown.push(0);
      const ys = spread(shown.map((i) => Y(vals[i])), small ? 12 : 13, m.t + 4, H - m.b - 2);
      TOP.forEach((mm, i) => { labs[i].setAttribute("visibility", "hidden"); leaders[i].setAttribute("visibility", "hidden"); });
      shown.forEach((i, k) => {
        const lx = X(t) + 10, ly = ys[k];
        labs[i].setAttribute("x", lx); labs[i].setAttribute("y", ly + 4);
        labs[i].textContent = `${raceName(TOP[i].name, small)} ${vals[i]}`;
        labs[i].setAttribute("visibility", "visible");
        if (Math.abs(ly - Y(vals[i])) > 3) {
          leaders[i].setAttribute("x1", X(t) + 4); leaders[i].setAttribute("y1", Y(vals[i]));
          leaders[i].setAttribute("x2", lx - 2); leaders[i].setAttribute("y2", ly);
          leaders[i].setAttribute("visibility", "visible");
        }
      });
      const out = document.getElementById("race-out");
      if (out) out.value = (Math.round(t * 2) / 2).toFixed(t % 1 ? 1 : 0) + " min";
    };
    raceUpdate(raceT);
    const ov = s("rect", { x: m.l, y: m.t, width: Math.max(0, W - m.l - m.r), height: H - m.t - m.b, fill: "transparent" }, svg);
    const rowsAt = (t) => {
      const rows = [{ cls: "tn", t: `Minute ${t.toFixed(0)}` }];
      TOP.map((mm, i) => ({ mm, i, v: valueAt(mm.race, t) })).sort((a, b) => b.v - a.v || a.i - b.i)
        .forEach(({ mm, i, v }) => rows.push({ cls: "tr", key: topColor(i), b: v, t: mm.name }));
      const rest = Math.max(...D.models.slice(8).map((mm) => valueAt(mm.race, t)));
      rows.push({ cls: "tm", t: `Best of the other ${D.models.length - 8}: ${rest}` });
      return rows;
    };
    const showAt = (t, cx, cy) => {
      hover.setAttribute("x1", X(t)); hover.setAttribute("x2", X(t)); hover.setAttribute("visibility", "visible");
      showTip(rowsAt(t), cx, cy);
    };
    ov.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect();
      const sx = (e.clientX - r.left) * W / r.width;
      const t = Math.max(0, Math.min(120, (sx - m.l) / Math.max(1, W - m.l - m.r) * 120));
      showAt(t, e.clientX, e.clientY);
    });
    ov.addEventListener("pointerleave", () => { hover.setAttribute("visibility", "hidden"); hideTip(); });
    // Keyboard: the chart is one tab stop; left and right move a reading cursor by a minute (shift: ten).
    svg.setAttribute("tabindex", 0);
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", "Step chart of cumulative points over the 120 minutes. Use the left and right arrow keys to read each highlighted line at a minute, or open the table below.");
    const cap = el.closest("figure").querySelector("figcaption");
    if (cap) { cap.id = cap.id || "fig-race-cap"; svg.setAttribute("aria-describedby", cap.id); }
    let kt = null;
    svg.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (e.key === "Home" || e.key === "End") kt = e.key === "Home" ? 0 : 120;
      else if (d == null) return;
      else kt = Math.max(0, Math.min(120, (kt == null ? Math.min(raceT, 120) : kt) + d * (e.shiftKey ? 10 : 1)));
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      showAt(kt, r.left + X(kt) * r.width / W, r.top + 30);
    });
    svg.addEventListener("blur", () => { kt = null; hover.setAttribute("visibility", "hidden"); hideTip(); });
  }
  function raceControls() {
    const range = document.getElementById("race-t"), play = document.getElementById("race-play");
    if (!range || !play) return;
    range.addEventListener("input", () => { stopRace(); raceT = +range.value; raceUpdate && raceUpdate(raceT); });
    play.addEventListener("click", () => {
      if (racePlaying) { stopRace(); return; }
      if (raceT >= 120) raceT = 0;
      play.textContent = "Pause";
      let last = performance.now();
      const step = (now) => {
        raceT = Math.min(120, raceT + (now - last) / 1000 * 10); // 10 trial minutes per second
        last = now;
        range.value = raceT;
        raceUpdate && raceUpdate(raceT);
        if (raceT < 120) racePlaying = requestAnimationFrame(step); else stopRace();
      };
      racePlaying = requestAnimationFrame(step);
    });
    function stopRace() { if (racePlaying) cancelAnimationFrame(racePlaying); racePlaying = null; play.textContent = "Play"; }
  }
  TABLES.race = () => table(["Runner", "10 min", "30 min", "60 min", "90 min", "120 min"],
    runners.map((m) => [m.name].concat([10, 30, 60, 90, 120].map((t) => valueAt(m.race, t)))), [0, 1, 1, 1, 1, 1]);

  const DRAW = { race: drawRace, lb: drawLB, pareto: drawPareto };
  const widths = {};
  function redraw(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.replaceChildren();
    hideTip();
    DRAW[id](el);
  }
  function redrawAll() { Object.keys(DRAW).forEach(redraw); }
  lbFilters();
  raceControls();
  redrawAll();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const w = Math.round(e.contentRect.width);
      if (widths[e.target.id] !== w) { const first = widths[e.target.id] == null; widths[e.target.id] = w; if (!first) redraw(e.target.id); }
    }
  });
  Object.keys(DRAW).forEach((id) => { const el = document.getElementById(id); if (el) ro.observe(el); });
  document.addEventListener("themechange", redrawAll);
  document.querySelectorAll("details.tableview").forEach((d) => {
    d.addEventListener("toggle", () => {
      const wrap = d.querySelector(".tablewrap");
      if (d.open && !wrap.firstChild && TABLES[d.dataset.for]) wrap.appendChild(TABLES[d.dataset.for]());
    });
  });
})();
