/* eslint-disable no-use-before-define */
(() => {
  /** @type {{ nodes: Map<string, {id: string, x: number, y: number}>, edges: Array<{id: string, from: string, to: string, w: number}> }} */
  const state = {
    nodes: new Map(),
    edges: [],
  };

  /** @type {null | {dist: Map<string, number>, prev: Map<string, string|null>, path: string[], cost: number, from: string, to: string}} */
  let lastRun = null;

  // DOM
  const addNodeForm = document.getElementById("addNodeForm");
  const nodeIdInput = document.getElementById("nodeIdInput");
  const nodesChips = document.getElementById("nodesChips");
  const addEdgeForm = document.getElementById("addEdgeForm");
  const edgeFromSelect = document.getElementById("edgeFromSelect");
  const edgeToSelect = document.getElementById("edgeToSelect");
  const edgeWeightInput = document.getElementById("edgeWeightInput");
  const edgesTbody = document.getElementById("edgesTbody");
  const edgeCount = document.getElementById("edgeCount");
  const runForm = document.getElementById("runForm");
  const runFromSelect = document.getElementById("runFromSelect");
  const runToSelect = document.getElementById("runToSelect");
  const resultText = document.getElementById("resultText");
  const distTbody = document.getElementById("distTbody");
  const resetBtn = document.getElementById("resetBtn");
  const autoLayoutBtn = document.getElementById("autoLayoutBtn");
  const graphSvg = document.getElementById("graphSvg");
  const edgesLayer = document.getElementById("edgesLayer");
  const nodesLayer = document.getElementById("nodesLayer");

  // --------- Helpers
  const SVG_NS = "http://www.w3.org/2000/svg";

  function normId(raw) {
    return String(raw ?? "").trim();
  }

  function edgeKey(from, to) {
    return `${from}→${to}`;
  }

  function fmtDist(d) {
    if (d === Infinity) return "∞";
    if (Number.isInteger(d)) return String(d);
    return d.toFixed(3);
  }

  function getNodeIds() {
    return Array.from(state.nodes.keys()).sort((a, b) => a.localeCompare(b, "es"));
  }

  function defaultLayout() {
    const ids = getNodeIds();
    const cx = 450;
    const cy = 230;
    const r = Math.min(170, Math.max(90, ids.length * 12));
    const angleStep = (Math.PI * 2) / Math.max(1, ids.length);
    ids.forEach((id, i) => {
      const n = state.nodes.get(id);
      if (!n) return;
      const ang = -Math.PI / 2 + i * angleStep;
      n.x = cx + Math.cos(ang) * r;
      n.y = cy + Math.sin(ang) * r;
    });
  }

  function clearRun() {
    lastRun = null;
    resultText.textContent = "Aún no se ha calculado ninguna ruta.";
    resultText.classList.add("muted");
    renderDistances();
    renderGraph();
  }

  // --------- UI: node management
  addNodeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = normId(nodeIdInput.value);
    if (!id) return;
    if (state.nodes.has(id)) {
      nodeIdInput.focus();
      nodeIdInput.select();
      return;
    }
    state.nodes.set(id, { id, x: 0, y: 0 });
    nodeIdInput.value = "";
    defaultLayout();
    clearRun();
    renderAll();
  });

  function removeNode(id) {
    state.nodes.delete(id);
    state.edges = state.edges.filter((e) => e.from !== id && e.to !== id);
    defaultLayout();
    clearRun();
    renderAll();
  }

  // --------- UI: edge management
  addEdgeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const from = normId(edgeFromSelect.value);
    const to = normId(edgeToSelect.value);
    const w = Number(edgeWeightInput.value);
    if (!from || !to) return;
    if (from === to) return;
    if (!Number.isFinite(w) || w < 0) return;

    const id = edgeKey(from, to);
    const existing = state.edges.find((ed) => ed.id === id);
    if (existing) {
      existing.w = w;
    } else {
      state.edges.push({ id, from, to, w });
    }
    clearRun();
    renderAll();
  });

  function removeEdge(id) {
    state.edges = state.edges.filter((e) => e.id !== id);
    clearRun();
    renderAll();
  }

  // --------- Dijkstra
  function buildAdj() {
    /** @type {Map<string, Array<{to: string, w: number}>>} */
    const adj = new Map();
    for (const id of state.nodes.keys()) adj.set(id, []);
    for (const e of state.edges) {
      if (!adj.has(e.from)) adj.set(e.from, []);
      adj.get(e.from).push({ to: e.to, w: e.w });
      if (!adj.has(e.to)) adj.set(e.to, []);
    }
    return adj;
  }

  function dijkstra(from, to) {
    const adj = buildAdj();
    /** @type {Map<string, number>} */
    const dist = new Map();
    /** @type {Map<string, string|null>} */
    const prev = new Map();
    const Q = new Set(adj.keys());
    for (const v of Q) {
      dist.set(v, Infinity);
      prev.set(v, null);
    }
    dist.set(from, 0);

    while (Q.size) {
      let u = null;
      let best = Infinity;
      for (const v of Q) {
        const dv = dist.get(v) ?? Infinity;
        if (dv < best) {
          best = dv;
          u = v;
        }
      }
      if (u === null) break;
      Q.delete(u);
      if (u === to) break;
      const du = dist.get(u) ?? Infinity;
      if (du === Infinity) continue;
      const edges = adj.get(u) ?? [];
      for (const { to: v, w } of edges) {
        if (!Q.has(v)) continue;
        const alt = du + w;
        if (alt < (dist.get(v) ?? Infinity)) {
          dist.set(v, alt);
          prev.set(v, u);
        }
      }
    }

    const path = [];
    if ((dist.get(to) ?? Infinity) !== Infinity) {
      let cur = to;
      while (cur) {
        path.push(cur);
        cur = prev.get(cur);
      }
      path.reverse();
    }
    return { dist, prev, path, cost: dist.get(to) ?? Infinity };
  }

  runForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const from = normId(runFromSelect.value);
    const to = normId(runToSelect.value);
    if (!from || !to) return;
    if (!state.nodes.has(from) || !state.nodes.has(to)) return;
    const { dist, prev, path, cost } = dijkstra(from, to);
    lastRun = { dist, prev, path, cost, from, to };
    renderResult();
    renderDistances();
    renderGraph();
  });

  function renderResult() {
    if (!lastRun) return;
    const { from, to, path, cost } = lastRun;
    if (!path.length) {
      resultText.textContent = `No existe una ruta desde ${from} hasta ${to}.`;
      resultText.classList.remove("muted");
      return;
    }
    resultText.classList.remove("muted");
    resultText.textContent = `Ruta óptima: ${path.join(" → ")}  (costo: ${fmtDist(cost)})`;
  }

  // --------- Render: selects / chips / tables
  function renderSelectOptions(sel, ids) {
    const prev = sel.value;
    sel.innerHTML = "";
    for (const id of ids) {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      sel.appendChild(opt);
    }
    if (ids.includes(prev)) sel.value = prev;
  }

  function renderNodes() {
    const ids = getNodeIds();
    nodesChips.innerHTML = "";
    for (const id of ids) {
      const chip = document.createElement("div");
      chip.className = "chip";
      chip.textContent = id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = `Eliminar nodo ${id}`;
      btn.setAttribute("aria-label", `Eliminar nodo ${id}`);
      btn.textContent = "×";
      btn.addEventListener("click", () => removeNode(id));
      chip.appendChild(btn);
      nodesChips.appendChild(chip);
    }

    renderSelectOptions(edgeFromSelect, ids);
    renderSelectOptions(edgeToSelect, ids);
    renderSelectOptions(runFromSelect, ids);
    renderSelectOptions(runToSelect, ids);
  }

  function renderEdges() {
    const rows = [...state.edges].sort((a, b) => {
      const k1 = a.from.localeCompare(b.from, "es");
      if (k1 !== 0) return k1;
      const k2 = a.to.localeCompare(b.to, "es");
      if (k2 !== 0) return k2;
      return a.w - b.w;
    });
    edgesTbody.innerHTML = "";
    for (const e of rows) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(e.from)}</td>
        <td>${escapeHtml(e.to)}</td>
        <td>${escapeHtml(String(e.w))}</td>
        <td class="actions"></td>
      `;
      const actions = tr.querySelector(".actions");
      const del = document.createElement("button");
      del.type = "button";
      del.className = "iconBtn danger";
      del.textContent = "Eliminar";
      del.addEventListener("click", () => removeEdge(e.id));
      actions.appendChild(del);
      edgesTbody.appendChild(tr);
    }
    edgeCount.textContent = `${rows.length} conexión(es)`;
  }

  function renderDistances() {
    const ids = getNodeIds();
    distTbody.innerHTML = "";
    if (!lastRun) return;
    for (const id of ids) {
      const d = lastRun.dist.get(id) ?? Infinity;
      const p = lastRun.prev.get(id);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(id)}</td>
        <td>${escapeHtml(fmtDist(d))}</td>
        <td>${escapeHtml(p ?? "—")}</td>
      `;
      distTbody.appendChild(tr);
    }
  }

  // --------- Graph rendering (SVG)
  function renderGraph() {
    const ids = getNodeIds();
    // clear
    edgesLayer.innerHTML = "";
    nodesLayer.innerHTML = "";

    const pathEdges = new Set();
    const pathNodes = new Set();
    if (lastRun?.path?.length) {
      for (let i = 0; i < lastRun.path.length; i++) pathNodes.add(lastRun.path[i]);
      for (let i = 0; i < lastRun.path.length - 1; i++) {
        pathEdges.add(edgeKey(lastRun.path[i], lastRun.path[i + 1]));
      }
    }

    // edges first
    for (const e of state.edges) {
      const a = state.nodes.get(e.from);
      const b = state.nodes.get(e.to);
      if (!a || !b) continue;

      const { x1, y1, x2, y2 } = lineBetweenNodes(a.x, a.y, b.x, b.y, 18);

      const g = document.createElementNS(SVG_NS, "g");

      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(x1));
      line.setAttribute("y1", String(y1));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(y2));
      line.setAttribute("class", pathEdges.has(e.id) ? "edgeLine shortest" : "edgeLine");
      g.appendChild(line);

      // label at mid
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("x", String(mx));
      label.setAttribute("y", String(my - 6));
      label.setAttribute("class", "edgeLabel");
      label.setAttribute("text-anchor", "middle");
      label.textContent = String(e.w);
      g.appendChild(label);

      edgesLayer.appendChild(g);
    }

    // nodes
    for (const id of ids) {
      const n = state.nodes.get(id);
      if (!n) continue;
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("class", "node");
      g.setAttribute("data-id", id);
      g.setAttribute("transform", `translate(${n.x},${n.y})`);

      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("r", "18");
      circle.setAttribute("class", [
        "nodeCircle",
        lastRun?.from === id || lastRun?.to === id ? "selected" : "",
        pathNodes.has(id) ? "onPath" : "",
      ]
        .filter(Boolean)
        .join(" "));
      g.appendChild(circle);

      const text = document.createElementNS(SVG_NS, "text");
      text.setAttribute("class", "nodeText");
      text.textContent = id;
      g.appendChild(text);

      nodesLayer.appendChild(g);
    }

    wireDragHandlers();
  }

  function lineBetweenNodes(ax, ay, bx, by, pad) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    return {
      x1: ax + ux * pad,
      y1: ay + uy * pad,
      x2: bx - ux * pad,
      y2: by - uy * pad,
    };
  }

  function svgPointFromEvent(evt) {
    const pt = graphSvg.createSVGPoint();
    pt.x = evt.clientX;
    pt.y = evt.clientY;
    const ctm = graphSvg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = pt.matrixTransform(ctm.inverse());
    return { x: clamp(p.x, 18, 882), y: clamp(p.y, 18, 442) };
  }

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  let dragging = null; // { id: string, dx: number, dy: number }
  let dragWired = false;

  function wireDragHandlers() {
    if (dragWired) return;
    dragWired = true;

    nodesLayer.addEventListener("pointerdown", (evt) => {
      const target = evt.target;
      const g = target?.closest?.("g.node");
      if (!g) return;
      const id = g.getAttribute("data-id");
      if (!id || !state.nodes.has(id)) return;
      const n = state.nodes.get(id);
      const p = svgPointFromEvent(evt);
      dragging = { id, dx: n.x - p.x, dy: n.y - p.y };
      nodesLayer.setPointerCapture(evt.pointerId);
    });

    nodesLayer.addEventListener("pointermove", (evt) => {
      if (!dragging) return;
      const n = state.nodes.get(dragging.id);
      if (!n) return;
      const p = svgPointFromEvent(evt);
      n.x = clamp(p.x + dragging.dx, 18, 882);
      n.y = clamp(p.y + dragging.dy, 18, 442);
      renderGraph();
    });

    nodesLayer.addEventListener("pointerup", (evt) => {
      if (!dragging) return;
      dragging = null;
      try {
        nodesLayer.releasePointerCapture(evt.pointerId);
      } catch {
        // ignore
      }
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // --------- global actions
  resetBtn.addEventListener("click", () => {
    state.nodes.clear();
    state.edges = [];
    lastRun = null;
    dragWired = false;
    dragging = null;
    renderAll();
    clearRun();
  });

  autoLayoutBtn.addEventListener("click", () => {
    defaultLayout();
    renderGraph();
  });

  function renderAll() {
    renderNodes();
    renderEdges();
    renderDistances();
    renderGraph();
  }

  // seed minimal demo
  function seed() {
    ["A", "B", "C", "D", "E"].forEach((id) => state.nodes.set(id, { id, x: 0, y: 0 }));
    defaultLayout();
    state.edges = [
      { id: edgeKey("A", "B"), from: "A", to: "B", w: 4 },
      { id: edgeKey("A", "C"), from: "A", to: "C", w: 2 },
      { id: edgeKey("C", "B"), from: "C", to: "B", w: 1 },
      { id: edgeKey("B", "D"), from: "B", to: "D", w: 5 },
      { id: edgeKey("C", "D"), from: "C", to: "D", w: 8 },
      { id: edgeKey("C", "E"), from: "C", to: "E", w: 10 },
      { id: edgeKey("D", "E"), from: "D", to: "E", w: 2 },
    ];
  }

  seed();
  renderAll();
})();

