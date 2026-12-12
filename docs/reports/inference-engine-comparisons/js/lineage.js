/* Figure A: lineage. Lanes are the roots of section 4; edges carry type, tag and source. */
(function (IEC) {
  'use strict';
  var G = IEC.G, L = IEC.data.lineage, W = 1040, H = 648, NW = 132, NH = 30, STAGES = 6;
  var nodeBy = {}; L.nodes.forEach(function (n) { nodeBy[n.id] = n; });
  var laneBy = {}; L.lanes.forEach(function (l) { laneBy[l.id] = l; });
  var typeBy = {}; L.edgeTypes.forEach(function (t) { typeBy[t.id] = t; });
  var amountBy = {}; (L.amounts || []).forEach(function (a) { amountBy[a.id] = a; });
  /* line weight: how much was taken (the edge's amount); the type's own width only where an edge has none */
  function edgeWidth(e) { return e.amount && amountBy[e.amount] ? amountBy[e.amount].width : typeBy[e.type].width; }
  function amountText(e) { return e.amount && amountBy[e.amount] ? ' Taken: ' + amountBy[e.amount].label + '.' : ''; }

  function nodeName(n) { return n.name || IEC.engineName(n.id); }
  function nodeW(n) { return n.w || (n.kind === 'outside' ? 168 : NW); }
  /* how far the report has got with an engine: measured, source read, or not read */
  function reach(id) {
    var T = IEC.data.tables, measured = false, read = false;
    ['m-3090', 'm-4090', 'm-5090', 'm-spark', 'm-m5'].forEach(function (k) { T[k].rows.forEach(function (r) { if (r.engines.indexOf(id) >= 0) measured = true; }); });
    T.sources.rows.forEach(function (r) { if (r.engines.indexOf(id) >= 0 && !/file names only/.test(IEC.cellText(r.cells[2]))) read = true; });
    return measured ? 'measured' : (read ? 'read' : 'unread');
  }
  function clip(n, tx, ty) {
    var hw = nodeW(n) / 2 + 3, hh = NH / 2 + 3, dx = tx - n.x, dy = ty - n.y;
    if (!dx && !dy) return [n.x, n.y];
    var s = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9);
    return [n.x + dx * s, n.y + dy * s];
  }
  function edgeGeom(e, i) {
    var a = nodeBy[e.from], b = nodeBy[e.to], bend = e.bend || 0;
    L.edges.forEach(function (o, j) { if (j !== i && !e.bend && ((o.from === e.to && o.to === e.from) || (o.from === e.from && o.to === e.to))) bend = 13; });
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var cx = mx - dy / len * bend * 2, cy = my + dx / len * bend * 2;
    if (e.via) { cx = e.via[0]; cy = e.via[1]; }
    var p0 = clip(a, cx, cy), p1 = clip(b, cx, cy);
    return { d: 'M' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1),
      mid: [0.25 * p0[0] + 0.5 * cx + 0.25 * p1[0], 0.25 * p0[1] + 0.5 * cy + 0.25 * p1[1]] };
  }
  function stageAlpha(t, step) { return IEC.ease(IEC.seg(t * STAGES, step, step + 0.7)); }
  function nodeStep(n) { return n.step != null ? n.step : laneBy[n.lane].step; }

  function draw(t, env) {
    var sel = env.sel, out = '';
    var near = {};
    if (sel) { near[sel] = 1; L.edges.forEach(function (e) { if (e.from === sel) near[e.to] = 1; if (e.to === sel) near[e.from] = 1; }); }
    L.lanes.forEach(function (l) {
      var a = stageAlpha(t, l.step);
      out += G.rect(0, l.y0, W, l.y1 - l.y0, 'fw', { rx: 0, op: 0.55 * a + 0.25 });
      out += G.rect(0, l.y0, 5, l.y1 - l.y0, l.slot ? 'f' + l.slot : 'fn', { rx: 0, op: a * 0.9 + 0.1 });
      var ll = G.wrapLines(l.label, 18);
      ll.forEach(function (s, i) { out += G.text(16, l.y0 + 22 + i * 15, s, 't tb', { op: a * 0.7 + 0.3 }); });
      G.wrapLines(l.sub, 22).forEach(function (s, i) { out += G.text(16, l.y0 + 24 + ll.length * 15 + i * 14, s, 't2 ts', { op: a * 0.7 + 0.3 }); });
    });
    /* edges under nodes */
    L.edges.forEach(function (e, i) {
      var ty = typeBy[e.type], g = edgeGeom(e, i);
      var a = Math.min(stageAlpha(t, e.step), stageAlpha(t, nodeStep(nodeBy[e.from])), stageAlpha(t, nodeStep(nodeBy[e.to])));
      if (a <= 0.004) return;
      var on = !sel || e.from === sel || e.to === sel;
      var tip = '<strong>' + IEC.esc(nodeName(nodeBy[e.from])) + (e.both ? ' ↔ ' : ' → ') + IEC.esc(nodeName(nodeBy[e.to])) + '</strong>: ' + ty.label + '.' + amountText(e) + ' ' + IEC.md(e.src);
      out += '<g opacity="' + (a * (on ? 1 : 0.12)).toFixed(2) + '" data-tip="' + IEC.esc(tip) + '">' +
        '<path d="' + g.d + '" class="nf ink" stroke-width="' + edgeWidth(e) + '"' + (ty.dash ? ' stroke-dasharray="' + ty.dash + '"' : '') + (e.both ? '' : ' marker-end="url(#ah)"') + '/>' +
        '<path d="' + g.d + '" class="nf" stroke="transparent" stroke-width="12"/>' +
        G.circle(g.mid[0], g.mid[1], 8.5, 'fs ink w1') + G.text(g.mid[0], g.mid[1] + 4, ty.glyph, 't ts tb', { anchor: 'middle' }) + '</g>';
    });
    L.nodes.forEach(function (nd) {
      var a = stageAlpha(t, nodeStep(nd)); if (a <= 0.004) return;
      var w = nodeW(nd), x = nd.x - w / 2, y = nd.y - NH / 2, lane = laneBy[nd.lane], outside = nd.kind === 'outside';
      var on = !sel || near[nd.id], r = outside ? null : reach(nd.id);
      var label = nodeName(nd) + (outside ? ' (not profiled in this report)' : ', ' + lane.label + ', ' + (r === 'measured' ? 'measured by us' : r === 'read' ? 'source read, not measured' : 'not read'));
      var g = '<g tabindex="0" role="button" data-id="' + nd.id + '" aria-label="' + IEC.esc(label) + '" aria-pressed="' + (sel === nd.id) + '" opacity="' + (a * (on ? 1 : 0.2)).toFixed(2) + '">';
      g += G.rect(x, y, w, NH, 'fs focus-ring ' + (outside ? 'ink2 w1' : (sel === nd.id ? 'ink w3' : 'ink w1')), { rx: 5, extra: outside ? 'stroke-dasharray="4 3"' : '' });
      if (!outside && lane.slot) g += G.rect(x + 1, y + 1, 5, NH - 2, 'f' + lane.slot, { rx: 2 });
      g += G.text(x + (outside ? 10 : 13), nd.y + 4.5, nodeName(nd), outside ? 't2' : 't tb');
      if (!outside) {
        var mx = x + w - 13;
        if (r === 'measured') g += G.circle(mx, nd.y, 4.5, 'fi');
        else if (r === 'read') g += G.circle(mx, nd.y, 4, 'fs ink w15');
        else g += G.circle(mx, nd.y, 4, 'fs ink2 w15', { extra: 'stroke-dasharray="0.1 2.6" stroke-linecap="round"' });
      }
      if (nd.also) g += G.text(nd.x, nd.alsoAbove ? nd.y - NH / 2 - 5 : nd.y + NH / 2 + 13, 'also in the NVFP4 group', 't2 ts', { anchor: 'middle' });
      g += '<rect class="hit" x="' + x + '" y="' + y + '" width="' + w + '" height="' + NH + '"/></g>';
      out += g;
    });
    out += G.text(W - 12, 20, 'Ordered by derivation, left to right. Not a time axis: the report holds too few dates.', 't2 ts', { anchor: 'end' });
    return out;
  }

  function evidenceLine(id) {
    var ev = IEC.engineEvidence ? IEC.engineEvidence(id) : null; if (!ev) return '';
    return IEC.TAG_ORDER.map(function (k) { return '<span class="ev"><abbr class="ev-l ev-l-' + k + '" title="' + IEC.TAGS[k].name + '">' + k + '</abbr></span> ' + ev.tags[k]; }).join(' &nbsp; ') +
      ' &nbsp; ' + ['not-present', 'not-found', 'pending'].map(function (s) { return IEC.statusChip(s) + ' ' + ev.st[s]; }).join(' &nbsp; ');
  }
  function panel(fig) {
    var p = fig.panel, sel = fig.env.sel;
    if (fig._ps === sel && p.firstChild) return; fig._ps = sel;
    if (!sel) { p.innerHTML = '<p class="fig-hint">Select an engine (click it, or Tab to it and press Enter) to see its goal, language, backends, concurrency model, evidence and links. Point at an edge for its source.</p>'; return; }
    var nd = nodeBy[sel], h = '<h5>' + IEC.esc(nodeName(nd)) + '</h5>';
    var row = null; IEC.data.tables.field.rows.forEach(function (r) { if (r.engines.indexOf(sel) >= 0 && !row) row = r; });
    if (nd.kind === 'outside') h += '<p>' + IEC.md(nd.note) + '</p>';
    else {
      var c = row ? row.cells : null, f = function (i) { return IEC.cellHtml(c[i]); };
      h += '<dl><dt>Lane</dt><dd>' + laneBy[nd.lane].label + (nd.also ? '; also in the NVFP4 group (' + IEC.esc(nd.alsoNote) + ')' : '') + '</dd>';
      if (c) h += '<dt>Goal</dt><dd>' + f(1) + '</dd><dt>Language</dt><dd>' + f(2) + '</dd><dt>Backends</dt><dd>' + f(3) + '</dd><dt>Concurrency</dt><dd>' + f(4) + '</dd><dt>How far we got</dt><dd>' + f(8) + '</dd>';
      h += '<dt>Facts held</dt><dd>' + evidenceLine(sel) + ' <a href="#fig-coverage">coverage matrix</a></dd>';
      L.dates.forEach(function (d) { if (d.node === sel) h += '<dt>Date</dt><dd>' + IEC.md(d.text + ' [' + d.tag + ' ' + d.src + ']') + '</dd>'; });
      h += '</dl>';
      if (nd.note) h += '<p>' + IEC.md(nd.note) + '</p>';
      if (row && row.engines.length === 1 && /Metal/.test(IEC.cellText(row.cells[0])) === false && sel === 'qwen4fast') h += '<p class="fig-hint">Shown: the CUDA build. The Metal build has its own row in the field table.</p>';
    }
    var es = L.edges.filter(function (e) { return e.from === sel || e.to === sel; });
    h += es.length ? '<p><strong>Links</strong></p><ul>' + es.map(function (e) {
      return '<li>' + IEC.esc(nodeName(nodeBy[e.from])) + (e.both ? ' ↔ ' : ' → ') + IEC.esc(nodeName(nodeBy[e.to])) + ' (' + typeBy[e.type].label + '):' + amountText(e) + ' ' + IEC.md(e.src) + '</li>'; }).join('') + '</ul>'
      : '<p>No link to another engine is recorded. ' + (reach(sel) === 'unread' ? 'This engine has not been read, so that is pending analysis, not an absence.' : '') + '</p>';
    p.innerHTML = h;
  }

  IEC.registerFigure('lineage', {
    title: 'Lineage of the field: four roots and the engines that stand alone',
    sub: 'Each edge runs from the earlier engine to the one that took from it. Its line style and letter say what kind of link it is; its weight says how much was taken. Play builds the picture root by root.',
    w: W, h: H, duration: 18, keyT: 1, panel: true,
    steps: [
      { at: 0, text: 'llama.cpp is the base for file formats. Six engines vendor or build on its format code, and tqLLM also carries its quantised kernels [S notices].' },
      { at: 1 / 6, text: 'The Strata line. Basalt is a fork with shared commit history [S]; Basalt-Ada forks Basalt [S]; Maya says it started from Strata [D].' },
      { at: 2 / 6, text: 'The NVFP4 engines are a group by weights, not by code. qwengine and Aldrise each descend from engines the report cannot name.' },
      { at: 3 / 6, text: 'The Mac kernel pool. oMLX and MTPLX run on MLX and copy kernels from each other; sushi is a fork of an MLX server (heavy line) and ports kernels from both (medium, dashed); Splash adapts one oMLX kernel [S notices].' },
      { at: 4 / 6, text: 'Standing alone: the least borrowed structure (qwen4_fast, Magnitude, TensorFold), or simply not read yet (uzu, vLLM, SGLang).' },
      { at: 5 / 6, text: 'Cross links, all thin: qwen4_fast benchmarks against Strata and reads the same files; sushi took one tree policy from TensorFold; tqLLM reimplements one idea each from Strata and Splash; Perence resembles Strata in one drafter.' }
    ],
    draw: draw,
    legend: function () {
      return L.edgeTypes.map(function (t) {
        return '<span><svg width="46" height="18" viewBox="0 0 46 18" aria-hidden="true"><line x1="1" y1="9" x2="45" y2="9" class="ink" stroke-width="1.8"' + (t.dash ? ' stroke-dasharray="' + t.dash + '"' : '') + '/><circle cx="23" cy="9" r="8" class="fs ink w1"/><text x="23" y="13" text-anchor="middle" class="t ts tb">' + t.glyph + '</text></svg>' + t.label + '</span>';
      }).join('') +
        (L.amounts || []).map(function (a) {
          return '<span><svg width="46" height="18" viewBox="0 0 46 18" aria-hidden="true"><line x1="1" y1="9" x2="45" y2="9" class="ink" stroke-width="' + a.width + '"/></svg>line weight: took ' + a.label + '</span>';
        }).join('') +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" class="fi"/></svg>measured by us</span>' +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4" class="fs ink w15"/></svg>source read, not measured</span>' +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4" class="fs ink2 w15" stroke-dasharray="0.1 2.6" stroke-linecap="round"/></svg>not read</span>' +
        '<span><svg width="30" height="14" aria-hidden="true"><rect x="1" y="1" width="28" height="12" rx="3" class="fs ink2 w1" stroke-dasharray="4 3"/></svg>named by a source, not profiled here</span>';
    },
    alt: function () {
      return '<p>Every edge, as a list:</p><ul>' + L.edges.map(function (e) { return '<li>' + IEC.esc(nodeName(nodeBy[e.from])) + (e.both ? ' and ' : ' to ') + IEC.esc(nodeName(nodeBy[e.to])) + ': ' + typeBy[e.type].label + '.' + amountText(e) + ' ' + IEC.md(e.src) + '</li>'; }).join('') + '</ul>' +
        '<ul>' + L.notes.map(function (x) { return '<li>' + IEC.md(x) + '</li>'; }).join('') + '</ul>' +
        '<p>Dates the report holds: ' + L.dates.map(function (d) { return IEC.esc(nodeName(nodeBy[d.node])) + ', ' + IEC.md(d.text + ' [' + d.tag + ' ' + d.src + ']'); }).join('; ') + '.</p>';
    },
    mount: function (fig) {
      function pick(target) {
        var g = target.closest && target.closest('[data-id]'); if (!g) return;
        var id = g.getAttribute('data-id'); fig.env.sel = fig.env.sel === id ? null : id; fig.render();
      }
      fig.svg.addEventListener('click', function (e) { pick(e.target); });
      fig.svg.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e.target); } if (e.key === 'Escape') { fig.env.sel = null; fig.render(); } });
    },
    after: panel
  });
})(window.IEC);
