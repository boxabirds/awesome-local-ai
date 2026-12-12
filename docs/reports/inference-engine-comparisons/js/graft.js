/* Figure C: the graft. Decisions in a column; conflicts as arcs on the left (tension edges);
   each open question linked to its experiment on the right; source engines on the far left. */
(function (IEC) {
  'use strict';
  var G = IEC.G, g = IEC.data.graft;
  var W = 1040, Y0 = 48, RH = 34, BH = 26;
  var EX = 8, EW = 100, DX = 268, DW = 356, XX = 706, XW = 296;
  var items = g.decisions.concat(g.pending);
  var H = Y0 + items.length * RH + 14;
  var dIdx = {}; items.forEach(function (d, i) { dIdx[d.id] = i; });
  var xIdx = {}; g.experiments.forEach(function (x, i) { xIdx[x.id] = i; });
  var XRH = (items.length * RH) / g.experiments.length;
  /* source engines, most used first */
  var engCount = {}; items.forEach(function (d) { d.engines.forEach(function (e) { engCount[e] = (engCount[e] || 0) + 1; }); });
  var engs = Object.keys(engCount).sort(function (a, b) { return engCount[b] - engCount[a] || (a < b ? -1 : 1); });
  var ERH = (items.length * RH) / engs.length, eIdx = {}; engs.forEach(function (e, i) { eIdx[e] = i; });
  var dy = function (i) { return Y0 + i * RH + RH / 2; }, xy = function (i) { return Y0 + i * XRH + XRH / 2; }, ey = function (i) { return Y0 + i * ERH + ERH / 2; };

  var BASIS = { tested: { label: 'quality comparison, with and without', icon: 'ring' }, context: { label: 'quality context', icon: 'full' }, speed: { label: 'speed evidence only', icon: 'half' }, claimed: { label: 'claims only, no measurement of ours', icon: 'none' } };
  function basisIcon(kind, cx, cy) {
    var k = BASIS[kind].icon;
    if (k === 'ring') return G.circle(cx, cy, 5.2, 'fs ink w15') + G.circle(cx, cy, 2.6, 'fi');
    if (k === 'full') return G.circle(cx, cy, 5, 'fi');
    if (k === 'half') return G.circle(cx, cy, 4.5, 'fs ink w15') + '<path d="M' + cx + ' ' + (cy - 4.5) + ' a4.5 4.5 0 0 0 0 9 z" class="fi"/>';
    return G.circle(cx, cy, 4.5, 'fs ink2 w15', { extra: 'stroke-dasharray="0.1 2.8" stroke-linecap="round"' });
  }
  IEC.basisChip = function (d) {
    var b = BASIS[d.evidenceBasis];
    return '<span class="rate"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">' + basisIcon(d.evidenceBasis, 7, 7) + '</svg>' + b.label + '</span>' +
      (d.qualityEvidence && d.qualityEvidence.length ? ' <span class="cell-note">cites ' + d.qualityEvidence.map(function (q) { return '<a href="#quality">' + q + '</a>'; }).join(', ') + '; no comparison isolates this decision</span>' : '');
  };

  function related(sel) {
    var r = {}; if (!sel) return null; r[sel] = 1;
    var d = items.filter(function (x) { return x.id === sel; })[0];
    if (d) { d.engines.forEach(function (e) { r['e:' + e] = 1; }); (d.experiments || []).forEach(function (x) { r[x] = 1; }); if (d.id === 'thinking-budget') r.T = 1;
      g.tensions.forEach(function (t) { if (t.a === sel) r[t.b] = 1; if (t.b === sel) r[t.a] = 1; }); }
    if (sel.indexOf('e:') === 0) items.forEach(function (x) { if (x.engines.indexOf(sel.slice(2)) >= 0) r[x.id] = 1; });
    var x = g.experiments.filter(function (q) { return q.id === sel; })[0];
    if (x) { x.decisions.forEach(function (q) { r[q] = 1; }); x.deps.forEach(function (q) { r[q] = 1; }); g.experiments.forEach(function (q) { if (q.deps.indexOf(sel) >= 0) r[q.id] = 1; }); }
    return r;
  }

  function draw(t, env) {
    var sel = env.sel, rel = related(sel), out = '';
    var aD = function (i) { return IEC.ease(IEC.seg(t, 0.02 + i * 0.012, 0.1 + i * 0.012)); };
    var aE = IEC.ease(IEC.seg(t, 0.28, 0.4)), aT = IEC.ease(IEC.seg(t, 0.46, 0.6)), aX = IEC.ease(IEC.seg(t, 0.64, 0.78)), aB = IEC.ease(IEC.seg(t, 0.84, 0.94));
    var on = function (id) { return !rel || rel[id]; }, dimv = function (v) { return v ? 1 : 0.13; };
    out += G.text(EX, 26, 'Taken from', 't tb', { op: aE }) + G.text(DX, 26, 'Design decisions', 't tb') + G.text(DX - 16, 26, 'Conflicts', 't tb', { anchor: 'end', op: aT }) + G.text(XX, 26, 'Experiments that would settle the open questions', 't tb', { op: aX });
    /* engine -> decision links: only for the selection, to keep the default view readable */
    if (sel) items.forEach(function (d, i) { d.engines.forEach(function (e) {
      if ((sel === d.id || sel === 'e:' + e)) out += G.path('M' + (EX + EW) + ' ' + ey(eIdx[e]).toFixed(1) + ' C' + (EX + EW + 90) + ' ' + ey(eIdx[e]).toFixed(1) + ' ' + (DX - 90) + ' ' + dy(i) + ' ' + DX + ' ' + dy(i), 'nf ink w15', { op: aE });
    }); });
    /* tension arcs */
    g.tensions.forEach(function (tn) {
      var y1 = dy(dIdx[tn.a]), y2 = dy(dIdx[tn.b]), d = Math.min(150, 26 + Math.abs(y2 - y1) * 0.36), hot = !sel || sel === tn.a || sel === tn.b;
      var mx = DX - d * 0.75, my = (y1 + y2) / 2;
      out += '<g opacity="' + (aT * dimv(hot)).toFixed(2) + '" data-tip="' + IEC.esc('<strong>' + tn.a + ' against ' + tn.b + '</strong>: ' + IEC.esc(tn.why)) + '">' +
        G.path('M' + DX + ' ' + y1 + ' C' + (DX - d) + ' ' + y1 + ' ' + (DX - d) + ' ' + y2 + ' ' + DX + ' ' + y2, 'nf ink w15', { extra: 'stroke-dasharray="6 3"' }) +
        G.path('M' + DX + ' ' + y1 + ' C' + (DX - d) + ' ' + y1 + ' ' + (DX - d) + ' ' + y2 + ' ' + DX + ' ' + y2, 'nf', { extra: 'stroke="transparent" stroke-width="10"' }) +
        G.circle(mx, my, 8, 'fs ink w1') + G.path('M' + (mx - 3.2) + ' ' + (my - 3.2) + ' l6.4 6.4 M' + (mx + 3.2) + ' ' + (my - 3.2) + ' l-6.4 6.4', 'nf ink w15') + '</g>';
    });
    /* decision -> experiment links */
    items.forEach(function (d, i) {
      var xs = (d.experiments || []).slice(); if (d.id === 'thinking-budget') xs = ['T'];
      xs.forEach(function (x) { if (xIdx[x] == null) return; var hot = !sel || sel === d.id || sel === x;
        out += G.path('M' + (DX + DW) + ' ' + dy(i) + ' C' + (DX + DW + 50) + ' ' + dy(i) + ' ' + (XX - 50) + ' ' + xy(xIdx[x]).toFixed(1) + ' ' + XX + ' ' + xy(xIdx[x]).toFixed(1), 'nf ink2 w1', { op: aX * dimv(hot) * (sel ? 1 : 0.75) }); });
    });
    /* experiment dependencies */
    g.experiments.forEach(function (x, i) { x.deps.forEach(function (dep) {
      var y1 = xy(xIdx[dep]), y2 = xy(i), d = 10 + Math.abs(y2 - y1) * 0.07, hot = !sel || sel === x.id || sel === dep;
      out += G.path('M' + (XX + XW) + ' ' + y1.toFixed(1) + ' C' + (XX + XW + d) + ' ' + y1.toFixed(1) + ' ' + (XX + XW + d) + ' ' + y2.toFixed(1) + ' ' + (XX + XW + 3) + ' ' + y2.toFixed(1), 'nf ink2 w1', { op: aX * dimv(hot), extra: 'marker-end="url(#ah)"' });
    }); });
    var cur = env.cur || items[0].id, tab = function (id) { return id === cur ? 0 : -1; };
    engs.forEach(function (e, i) {
      var y = ey(i) - 11;
      out += '<g tabindex="' + tab('e:' + e) + '" role="button" data-id="e:' + e + '" aria-pressed="' + (sel === 'e:' + e) + '" aria-label="' + IEC.esc(IEC.engineName(e) + ', source of ' + engCount[e] + ' decisions') + '" opacity="' + (aE * dimv(on('e:' + e))).toFixed(2) + '">' +
        G.rect(EX, y, EW, 22, 'fs focus-ring ' + (sel === 'e:' + e ? 'ink w2' : 'mut w1'), { rx: 11 }) + G.text(EX + 10, y + 15, IEC.engineName(e), 't ts') + G.text(EX + EW - 8, y + 15, String(engCount[e]), 't2 ts', { anchor: 'end' }) +
        '<rect class="hit" x="' + EX + '" y="' + y + '" width="' + EW + '" height="22"/></g>';
    });
    var lastArea = null;
    items.forEach(function (d, i) {
      var y = dy(i) - BH / 2, pend = !/^D\d/.test(d.id), a = aD(i) * dimv(on(d.id));
      out += '<g tabindex="' + tab(d.id) + '" role="button" data-id="' + d.id + '" aria-pressed="' + (sel === d.id) + '" aria-label="' + IEC.esc((pend ? 'Not yet numbered: ' : d.id + ': ') + d.short + '. Evidence rests on: ' + BASIS[d.evidenceBasis].label) + '" opacity="' + a.toFixed(2) + '">' +
        G.rect(DX, y, DW, BH, 'fs focus-ring ' + (sel === d.id ? 'ink w2' : (pend ? 'ink2 w1' : 'ink w1')), { rx: 4, extra: pend ? 'stroke-dasharray="5 4"' : '' }) +
        (pend ? '' : G.rect(DX, y, 36, BH, 'fi', { rx: 4 }) + G.text(DX + 18, y + 17.5, d.id, 'tinv', { anchor: 'middle' })) +
        G.text(DX + (pend ? 10 : 44), y + 17.5, d.short, 't') +
        G.group(basisIcon(d.evidenceBasis, DX + DW - 14, dy(i)), { op: aB }) +
        '<rect class="hit" x="' + DX + '" y="' + y + '" width="' + DW + '" height="' + BH + '"/></g>';
      if (d.area && d.area !== lastArea) { /* no bracket: the area is in the panel and the table */ }
      lastArea = d.area;
    });
    g.experiments.forEach(function (x, i) {
      var y = xy(i) - 12;
      out += '<g tabindex="' + tab(x.id) + '" role="button" data-id="' + x.id + '" aria-pressed="' + (sel === x.id) + '" aria-label="' + IEC.esc((x.id === 'T' ? 'Planned, not yet numbered: ' : x.id + ': ') + x.short) + '" opacity="' + (aX * dimv(on(x.id))).toFixed(2) + '">' +
        G.rect(XX, y, XW, 24, 'fs focus-ring ' + (sel === x.id ? 'ink w2' : 'mut w1'), { rx: 4, extra: x.id === 'T' ? 'stroke-dasharray="5 4"' : '' }) +
        G.text(XX + 8, y + 16, (x.id === 'T' ? '' : x.id + '  ') + x.short, 't ts') +
        '<rect class="hit" x="' + XX + '" y="' + y + '" width="' + XW + '" height="24"/></g>';
    });
    return out;
  }

  function panel(fig) {
    var p = fig.panel, sel = fig.env.sel; if (fig._ps === sel && p.firstChild) return; fig._ps = sel;
    if (!sel) { p.innerHTML = '<p class="fig-hint">Select a decision, a source engine or an experiment. With the keyboard: Tab into the figure, move with the arrow keys, press Enter. The full text of every decision is in the table below.</p>'; return; }
    var d = items.filter(function (x) { return x.id === sel; })[0], h = '';
    if (d) {
      var ts = g.tensions.filter(function (t) { return t.a === sel || t.b === sel; });
      h = '<h5>' + (/^D\d/.test(d.id) ? d.id + ': ' : 'Not yet numbered: ') + IEC.esc(d.short) + '</h5><p>' + IEC.md(d.decision) + '</p>' + (d.addedConsequence ? '<p><span class="folded">added ' + (d.addedConsequence.date || '11 Dec') + '</span> ' + IEC.md(d.addedConsequence.text) + '</p>' : '') + '<dl>' +
        '<dt>Takes from</dt><dd>' + d.engines.map(IEC.engineName).join(', ') + '</dd>' +
        '<dt>Ideas</dt><dd>' + (d.innovations.length ? d.innovations.map(function (id) { var c = IEC.data.innovations.filter(function (q) { return q.id === id; })[0]; return '<a href="#card-' + id + '">' + IEC.md(c.title, { nolink: true }) + '</a>'; }).join('; ') : 'none with a card') + '</dd>' +
        '<dt>Evidence it works</dt><dd>' + IEC.md(d.evidence) + '</dd>' +
        '<dt>Evidence rests on</dt><dd>' + IEC.basisChip(d) + '<span class="cell-note">' + IEC.esc(g.basisVocabulary[d.evidenceBasis]) + '</span></dd>' +
        '<dt>Conflicts</dt><dd>' + (ts.length ? ts.map(function (t) { var o = t.a === sel ? t.b : t.a; return '<strong>' + o + '</strong>: ' + IEC.esc(t.why); }).join('<br>') : IEC.md(d.conflictsWith || 'none between decisions')) + '</dd>' +
        '<dt>Open question</dt><dd>' + IEC.md(d.openQuestion) + '</dd></dl><p><a href="#row-' + d.id + '">This decision in the table</a></p>';
    } else if (sel.indexOf('e:') === 0) {
      var e = sel.slice(2);
      h = '<h5>' + IEC.esc(IEC.engineName(e)) + '</h5><p>A source for:</p><ul>' + items.filter(function (x) { return x.engines.indexOf(e) >= 0; }).map(function (x) { return '<li><strong>' + (/^D\d/.test(x.id) ? x.id : 'not yet numbered') + '</strong> ' + IEC.esc(x.short) + ': ' + IEC.md(x.takenFrom || x.decision) + '</li>'; }).join('') + '</ul>';
    } else {
      var x = g.experiments.filter(function (q) { return q.id === sel; })[0];
      h = '<h5>' + (x.id === 'T' ? 'Planned, not yet numbered' : x.id) + ': ' + IEC.esc(x.short) + '</h5><p>' + IEC.md(x.experiment) + '</p><dl><dt>Settles</dt><dd>' + IEC.md(x.settles) + '</dd><dt>Depends on</dt><dd>' + IEC.md(x.dependsOn) + '</dd><dt>Decisions</dt><dd>' + (x.decisions.join(', ') || 'none') + '</dd><dt>State</dt><dd>' + IEC.esc(x.state) + '</dd></dl>';
    }
    p.innerHTML = h;
  }

  var nTested = items.filter(function (d) { return d.evidenceBasis === 'tested'; }).length, nContext = items.filter(function (d) { return d.evidenceBasis === 'context'; }).length, nClaimed = items.filter(function (d) { return d.evidenceBasis === 'claimed'; }).length;
  IEC.registerFigure('graft', {
    title: 'The graft: seventeen decisions, their sources, their conflicts and the experiments they wait on',
    sub: 'A design to be tested, not a result. Dashed arcs with a cross are tensions between two decisions. The mark at the right of each decision says what its evidence rests on.',
    w: W, h: H, duration: 14, keyT: 1, panel: true,
    steps: [
      { at: 0, text: 'Seventeen decisions, from the weight file (D1) to a second kernel set for Apple silicon (D17).' },
      { at: 0.26, text: 'They take from ' + engs.length + ' engines. The number beside each is how many decisions draw on it. Select one to see which.' },
      { at: 0.44, text: g.tensions.length + ' pairs of decisions pull against each other. The design proposes to resolve them per request at run time, not at build time.' },
      { at: 0.62, text: 'Each open question leads to the experiment that would settle it. Arrows on the right are dependencies between experiments.' },
      { at: 0.82, text: 'What the evidence rests on: ' + nTested + ' has a quality comparison with and without it, ' + nContext + ' have a quality series as context, ' + nClaimed + ' rest on claims only, the rest on speed or source reading only.' }
    ],
    draw: draw, after: panel,
    legend: function () {
      return Object.keys(BASIS).map(function (k) { return '<span><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">' + basisIcon(k, 7, 7) + '</svg>' + BASIS[k].label + '</span>'; }).join('') +
        '<span><svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true"><line x1="1" y1="8" x2="39" y2="8" class="ink w15" stroke-dasharray="6 3"/><circle cx="20" cy="8" r="7" class="fs ink w1"/><path d="M17 5 l6 6 M23 5 l-6 6" class="nf ink w15"/></svg>tension between two decisions</span>' +
        '<span><svg width="30" height="14" aria-hidden="true"><rect x="1" y="1" width="28" height="12" rx="3" class="fs ink2 w1" stroke-dasharray="5 4"/></svg>from the changelog, not yet numbered</span>';
    },
    alt: function () {
      return '<p>Tensions between decisions:</p><ul>' + g.tensions.map(function (t) { return '<li>' + t.a + ' against ' + t.b + ': ' + IEC.esc(t.why) + '</li>'; }).join('') + '</ul>' +
        '<p>Each decision, its sources and its experiments:</p><ul>' + items.map(function (d) { return '<li>' + (/^D\d/.test(d.id) ? d.id : 'Not yet numbered') + ', ' + IEC.esc(d.short) + '. From ' + d.engines.map(IEC.engineName).join(', ') + '. Experiments: ' + ((d.experiments || []).join(', ') || (d.id === 'thinking-budget' ? 'thinking reruns' : 'none')) + '. Evidence rests on: ' + BASIS[d.evidenceBasis].label + '.</li>'; }).join('') + '</ul>';
    },
    mount: function (fig) {
      var cols = [engs.map(function (e) { return 'e:' + e; }), items.map(function (d) { return d.id; }), g.experiments.map(function (x) { return x.id; })];
      function pick(target) { var el = target.closest && target.closest('[data-id]'); if (!el) return; var id = el.getAttribute('data-id'); fig.env.cur = id; fig.env.sel = fig.env.sel === id ? null : id; fig.render(); }
      fig.svg.addEventListener('click', function (e) { pick(e.target); });
      fig.svg.addEventListener('keydown', function (e) {
        var el = e.target.closest && e.target.closest('[data-id]'); if (!el) return;
        var id = el.getAttribute('data-id'), c = cols.findIndex(function (l) { return l.indexOf(id) >= 0; }), i = cols[c].indexOf(id);
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return pick(e.target); }
        if (e.key === 'Escape') { fig.env.sel = null; return fig.render(); }
        var frac = i / Math.max(1, cols[c].length - 1);
        if (e.key === 'ArrowDown') i++; else if (e.key === 'ArrowUp') i--; else if (e.key === 'ArrowRight') { c++; i = -1; } else if (e.key === 'ArrowLeft') { c--; i = -1; } else return;
        e.preventDefault(); c = IEC.clamp(c, 0, 2); if (i === -1) i = Math.round(frac * (cols[c].length - 1)); i = IEC.clamp(i, 0, cols[c].length - 1);
        fig.env.cur = cols[c][i]; fig.render();
        var nx = fig.svg.querySelector('[data-id="' + fig.env.cur + '"]'); if (nx) nx.focus();
      });
    }
  });
})(window.IEC);
