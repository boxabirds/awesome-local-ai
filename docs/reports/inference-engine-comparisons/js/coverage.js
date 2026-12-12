/* Coverage: engines x topics, computed from the tables. Colour (one hue, four steps) is the
   strongest evidence held; shape and icon carry the three statuses, so nothing is colour-alone. */
(function (IEC) {
  'use strict';
  var G = IEC.G, memo = null;
  var LOOKS = ['not-present', 'not-found', 'pending'];

  IEC.coverage = function () {
    if (memo) return memo;
    var T = IEC.data.tables, topics = IEC.data.coverage.topics, engines = IEC.data.engines, cell = {};
    engines.forEach(function (e) {
      cell[e.id] = {};
      topics.forEach(function (tp) {
        var c = { tags: { M: 0, S: 0, D: 0, I: 0 }, st: { 'not-present': 0, 'not-found': 0, pending: 0, na: 0 }, untagged: 0, items: [], norow: false };
        if (tp.measured) {
          tp.measured.forEach(function (tid) { T[tid].rows.forEach(function (r) { if (r.engines.indexOf(e.id) >= 0) { c.tags.M++; c.items.push({ table: T[tid].title, text: IEC.cellText(r.cells[0]) + ': ' + IEC.cellText(r.cells[1]) }); } }); });
          if (!c.tags.M) { c.st.pending = 1; c.notMeasured = true; }
        } else if (tp.quality) {
          IEC.data.quality.series.forEach(function (s) { if (s.engine === e.id) s.runs.forEach(function (r) { if ((r.stories && r.stories.length) || r.summary) { c.tags.M++; c.items.push({ table: 'dbench', text: s.label + ', ' + r.id + ' (' + r.state + ')' }); } }); });
          if (!c.tags.M) { c.st.pending = 1; c.notMeasured = true; }
        } else {
          tp.from.forEach(function (f) {
            var t = T[f.table];
            t.rows.forEach(function (r) {
              if (!r.engines || r.engines.indexOf(e.id) < 0) return;
              r.cells.forEach(function (cl, ci) {
                if (ci === t.engineCol || (f.cols && f.cols.indexOf(ci) < 0)) return;
                var text = IEC.cellText(cl), st = IEC.cellStatus(cl), tags = IEC.tagsIn(text);
                IEC.cellMarks(cl).forEach(function (m) { c.st[IEC.statusLook(m.st)]++; c.items.push({ table: t.title, col: t.columns[ci], st: m.st, text: m.what }); });
                if (st) { c.st[IEC.statusLook(st)]++; c.items.push({ table: t.title, col: t.columns[ci], st: st, text: text }); return; }
                if (!text) return;
                var top = IEC.strongest(tags) || (t.evidenceCol != null ? IEC.strongest(IEC.tagsIn(IEC.cellText(r.cells[t.evidenceCol]))) : null) || (t.evidence ? t.evidence.tag : null);
                if (top) c.tags[top]++; else c.untagged++;
                c.items.push({ table: t.title, col: t.columns[ci], tag: top, text: text });
              });
            });
          });
          if (!c.items.length) { c.st.pending = 1; c.norow = true; }
        }
        c.level = c.tags.M ? 'M' : c.tags.S ? 'S' : c.tags.D ? 'D' : c.tags.I ? 'I' : (c.untagged ? 'U' : null);
        c.facts = c.tags.M + c.tags.S + c.tags.D + c.tags.I + c.untagged;
        cell[e.id][tp.id] = c;
      });
    });
    var totals = { M: 0, S: 0, D: 0, I: 0, U: 0, none: 0, 'not-present': 0, 'not-found': 0, pending: 0 };
    engines.forEach(function (e) { topics.forEach(function (tp) { var c = cell[e.id][tp.id]; totals[c.level || 'none']++; LOOKS.forEach(function (k) { if (c.st[k]) totals[k]++; }); }); });
    memo = { engines: engines, topics: topics, cell: cell, totals: totals };
    return memo;
  };

  IEC.engineEvidence = function (id) {
    var cov = IEC.coverage(), out = { tags: { M: 0, S: 0, D: 0, I: 0 }, st: { 'not-present': 0, 'not-found': 0, pending: 0 } };
    cov.topics.forEach(function (tp) { var c = cov.cell[id][tp.id]; IEC.TAG_ORDER.forEach(function (k) { out.tags[k] += c.tags[k]; }); LOOKS.forEach(function (k) { out.st[k] += c.st[k]; }); });
    return out;
  };

  function describe(e, tp, c) {
    var parts = [];
    IEC.TAG_ORDER.forEach(function (k) { if (c.tags[k]) parts.push(c.tags[k] + ' ' + IEC.TAGS[k].name.toLowerCase().split(';')[0]); });
    if (c.untagged) parts.push(c.untagged + ' untagged in the snapshot');
    if (c.st['not-present']) parts.push(c.st['not-present'] + ' not present');
    if (c.st['not-found']) parts.push(c.st['not-found'] + ' not found');
    if (c.st.pending) parts.push(c.notMeasured ? 'not measured' : (c.norow ? 'pending analysis: no row for this engine' : c.st.pending + ' pending analysis'));
    if (c.st.na) parts.push(c.st.na + ' not applicable');
    return e.name + ', ' + tp.label + ': ' + parts.join('; ');
  }

  var W = 1040, X0 = 128, Y0 = 62, CW = 82, CH = 27, GAP = 3;
  function cellDraw(x, y, w, h, c, mini) {
    var out = '', bw = mini ? w : 40;
    if (c.level && c.level !== 'U') {
      out += G.rect(x, y, bw, h, 'f' + c.level, { rx: 3 });
      if (!mini) out += G.text(x + 7, y + h / 2 + 4.5, c.level, 't tb t' + c.level) + G.text(x + bw - 6, y + h / 2 + 4.5, String(c.facts), 't ts t' + c.level, { anchor: 'end' });
    } else if (c.level === 'U') {
      out += G.rect(x, y, bw, h, 'fw', { rx: 3 });
      if (!mini) out += G.text(x + 7, y + h / 2 + 4.5, '–', 't2 tb') + G.text(x + bw - 6, y + h / 2 + 4.5, String(c.facts), 't2 ts', { anchor: 'end' });
    } else {
      var k = c.st['not-present'] ? 'not-present' : (c.st['not-found'] ? 'not-found' : 'pending');
      if (k === 'not-found') out += G.rect(x + 0.5, y + 0.5, bw - 1, h - 1, 'ink w1', { rx: 3, extra: 'fill="url(#hatch)" fill-opacity="0.35" stroke-dasharray="4 3"' });
      else out += G.rect(x + 0.5, y + 0.5, bw - 1, h - 1, 'fs ' + (k === 'pending' ? 'ink2 w1' : 'ink w15'), { rx: 3, extra: k === 'pending' ? 'stroke-dasharray="0.1 3.2" stroke-linecap="round"' : '' });
    }
    if (mini) return out;
    var ix = x + bw + 4;
    LOOKS.forEach(function (k2) { if (c.st[k2]) { out += '<g transform="translate(' + ix + ',' + (y + h / 2 - 6) + ')">' + IEC.statusIconPaths(k2) + '</g>'; ix += 12.5; } });
    return out;
  }
  var STAGE = function (c) { return c.level === 'M' ? 0 : c.level === 'S' ? 1 : (c.level === 'D' || c.level === 'I' || c.level === 'U') ? 2 : (c.st['not-present'] || c.st['not-found']) ? 3 : 4; };

  function draw(t, env) {
    var cov = IEC.coverage(), out = '';
    cov.topics.forEach(function (tp, j) {
      var x = X0 + j * CW;
      G.wrapLines(tp.label, 12).forEach(function (l, i) { out += G.text(x + 2, Y0 - 26 + i * 13, l, 't ts tb'); });
    });
    cov.engines.forEach(function (e, i) {
      var y = Y0 + i * (CH + GAP);
      out += G.text(X0 - 10, y + CH / 2 + 4.5, e.name, 't', { anchor: 'end' });
      cov.topics.forEach(function (tp, j) {
        var c = cov.cell[e.id][tp.id], x = X0 + j * CW, id = e.id + '|' + tp.id;
        var a = IEC.ease(IEC.seg(t * 5, STAGE(c), STAGE(c) + 0.8));
        var first = (env.cur || (cov.engines[0].id + '|' + cov.topics[0].id)) === id;
        out += '<g data-id="' + id + '" role="gridcell" tabindex="' + (first ? 0 : -1) + '" aria-label="' + IEC.esc(describe(e, tp, c)) + '" opacity="' + a.toFixed(2) + '" data-tip="' + IEC.esc(describe(e, tp, c)) + '">' +
          G.rect(x - 2, y - 2, CW - 3, CH + 4, 'f0 focus-ring' + (env.sel === id ? ' ink w2' : ''), { rx: 4 }) + cellDraw(x, y, CW - 8, CH, c) +
          '<rect class="hit" x="' + (x - 2) + '" y="' + (y - 2) + '" width="' + (CW - 2) + '" height="' + (CH + 4) + '"/></g>';
      });
    });
    return out;
  }

  function panel(fig) {
    var p = fig.panel, sel = fig.env.sel; if (fig._ps === sel && p.firstChild) return; fig._ps = sel;
    if (!sel) { p.innerHTML = '<p class="fig-hint">Select a cell to list what the report holds for that engine and topic. With the keyboard: Tab into the grid, move with the arrow keys, press Enter.</p>'; return; }
    var cov = IEC.coverage(), ids = sel.split('|'), e = IEC.engineById(ids[0]), tp = cov.topics.filter(function (x) { return x.id === ids[1]; })[0], c = cov.cell[ids[0]][ids[1]];
    var h = '<h5>' + IEC.esc(e.name) + ': ' + IEC.esc(tp.label) + '</h5><p>' + IEC.esc(describe(e, tp, c).split(': ').slice(1).join(': ')) + '. <a href="' + tp.href + '">Go to the tables</a></p>';
    if (c.items.length) h += '<ul>' + c.items.slice(0, 14).map(function (it) {
      return '<li>' + (it.st ? IEC.statusChip(it.st) + ' ' : '') + (it.col ? '<em>' + IEC.md(it.col, { nolink: true }) + '</em>: ' : '') + IEC.md(it.text || '') + '</li>'; }).join('') + (c.items.length > 14 ? '<li>and ' + (c.items.length - 14) + ' more in the tables</li>' : '') + '</ul>';
    p.innerHTML = h;
  }

  function untaggedFacts() { var cov = IEC.coverage(), n = 0; cov.engines.forEach(function (e) { cov.topics.forEach(function (tp) { n += cov.cell[e.id][tp.id].untagged; }); }); return n; }
  function legend() {
    var sw = function (k) { return '<span><svg width="22" height="16" aria-hidden="true"><rect width="22" height="16" rx="3" class="f' + k + '"/><text x="11" y="12" text-anchor="middle" class="t ts tb t' + k + '">' + k + '</text></svg>' + IEC.TAGS[k].name.split(';')[0] + '</span>'; };
    return '<span>Strongest evidence held, and how many facts:</span>' + IEC.TAG_ORDER.map(sw).join('') +
      '<span><svg width="22" height="16" aria-hidden="true"><rect width="22" height="16" rx="3" class="fw"/></svg>untagged in the snapshot: ' + untaggedFacts() + ' facts stated with no evidence tag (' + IEC.coverage().totals.U + ' cells hold nothing stronger)</span>' +
      LOOKS.map(function (k) { return '<span>' + IEC.statusIcon(k) + IEC.STATUS[k].label + (k === 'pending' ? ' (or not measured)' : '') + '</span>'; }).join('');
  }

  var cov0 = IEC.coverage(), tot = cov0.totals, cells = cov0.engines.length * cov0.topics.length;
  IEC.registerFigure('coverage', {
    title: 'Coverage: what is known, absent, hard to find, and not yet looked at',
    sub: 'One cell per engine and topic. The filled block shows the strongest evidence in that cell and the number of facts; icons beside it show that the cell also contains something not present, not found or pending. An empty outlined cell holds no fact at all.',
    w: W, h: Y0 + cov0.engines.length * (CH + GAP) + 8, duration: 10, keyT: 1, panel: true,
    steps: [
      { at: 0, text: tot.M + ' of ' + cells + ' cells hold something we measured ourselves.' },
      { at: 0.2, text: 'In ' + tot.S + ' more, the strongest evidence is a reading of the engine\'s source, most of it read once.' },
      { at: 0.4, text: 'In ' + (tot.D + tot.I + tot.U) + ' more, the best we hold is a maker\'s statement, an inference, or an untagged sentence from the snapshot.' },
      { at: 0.6, text: 'Cells with no positive fact but an established absence or a documented search that found nothing: ' + cov0.engines.reduce(function (a, e) { return a + cov0.topics.filter(function (tp) { var c = cov0.cell[e.id][tp.id]; return !c.level && (c.st['not-present'] || c.st['not-found']); }).length; }, 0) + '.' },
      { at: 0.8, text: tot.none + ' cells are empty: pending analysis or not measured. The lower rows are the half of the field we have not run.' }
    ],
    draw: draw, legend: legend, after: panel,
    alt: function () {
      var cov = IEC.coverage();
      return '<div class="tbl-scroll"><table><thead><tr><th scope="col">Engine</th>' + cov.topics.map(function (tp) { return '<th scope="col">' + tp.label + '</th>'; }).join('') + '</tr></thead><tbody>' +
        cov.engines.map(function (e) { return '<tr><th scope="row">' + IEC.esc(e.name) + '</th>' + cov.topics.map(function (tp) { return '<td>' + IEC.esc(describe(e, tp, cov.cell[e.id][tp.id]).split(': ').slice(1).join(': ')) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    },
    mount: function (fig) {
      var cov = IEC.coverage();
      function pick(target) { var g = target.closest && target.closest('[data-id]'); if (!g) return; var id = g.getAttribute('data-id'); fig.env.cur = id; fig.env.sel = fig.env.sel === id ? null : id; fig.render(); }
      fig.svg.setAttribute('role', 'grid');
      fig.svg.addEventListener('click', function (e) { pick(e.target); });
      fig.svg.addEventListener('keydown', function (e) {
        var g = e.target.closest && e.target.closest('[data-id]'); if (!g) return;
        var ids = g.getAttribute('data-id').split('|'), i = cov.engines.findIndex(function (x) { return x.id === ids[0]; }), j = cov.topics.findIndex(function (x) { return x.id === ids[1]; });
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return pick(e.target); }
        if (e.key === 'ArrowRight') j++; else if (e.key === 'ArrowLeft') j--; else if (e.key === 'ArrowDown') i++; else if (e.key === 'ArrowUp') i--; else return;
        e.preventDefault();
        i = IEC.clamp(i, 0, cov.engines.length - 1); j = IEC.clamp(j, 0, cov.topics.length - 1);
        fig.env.cur = cov.engines[i].id + '|' + cov.topics[j].id; fig.render();
        var el = fig.svg.querySelector('[data-id="' + fig.env.cur + '"]'); if (el) el.focus();
      });
    }
  });

  /* the small matrix in the masthead: same data, no text */
  IEC.coverageSmall = function () {
    var cov = IEC.coverage(), cw = 30, ch = 11, g = 3, w = cov.topics.length * (cw + g), h = cov.engines.length * (ch + g), out = '';
    cov.engines.forEach(function (e, i) { cov.topics.forEach(function (tp, j) { out += cellDraw(j * (cw + g), i * (ch + g), cw, ch, cov.cell[e.id][tp.id], true); }); });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="A miniature of the coverage matrix">' + G.defs + out + '</svg>' +
      '<p class="mast-cov-cap">What the report holds: ' + cov.engines.length + ' engines down, ' + cov.topics.length + ' topics across. A stronger fill is stronger evidence; an outline is something not yet looked at. <a href="#fig-coverage">The full matrix</a></p>';
  };
})(window.IEC);
