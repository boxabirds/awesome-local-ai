/* Tables: every table on the page is drawn from IEC.data. Sortable, filterable,
   and each row carries the statuses it contains so the bar at the top can filter. */
(function (IEC) {
  'use strict';

  function cellHtml(c) {
    if (c && typeof c === 'object' && c.html != null) return c.html;
    var text = IEC.cellText(c), st = IEC.cellStatus(c), h = '';
    if (st) {
      h += IEC.statusChip(st, c.note || '');
      var orig = text.replace(/\*/g, '').trim().toLowerCase();
      if (text && orig !== IEC.STATUS[st].label) h += ' <span class="cell-orig">' + IEC.md(text) + '</span>';
      if (c.note) h += '<span class="cell-note">' + IEC.md(c.note) + '</span>';
    } else {
      h += IEC.md(text);
    }
    if (c && c.folded) h += ' <span class="folded" title="This text was folded in from the ' + IEC.esc(c.folded) + '">' + (/12 Dec/.test(c.folded) ? 'added 12 Dec' : 'added 11 Dec') + '</span>';
    IEC.cellMarks(c).forEach(function (m) {
      h += '<span class="mark">' + IEC.statusChip(m.st) + IEC.md(m.what) + (m.basis ? ' <span class="mark-b">(' + IEC.md(m.basis) + ')</span>' : '') + '</span>';
    });
    return h;
  }
  IEC.cellHtml = cellHtml;

  function rowStatuses(row) {
    var s = {};
    row.cells.forEach(function (c) {
      var st = IEC.cellStatus(c); if (st) s[IEC.statusLook(st)] = 1;
      IEC.cellMarks(c).forEach(function (m) { s[IEC.statusLook(m.st)] = 1; });
    });
    return Object.keys(s);
  }

  function sortKey(c) {
    var t = (c && c.sort != null) ? String(c.sort) : IEC.cellText(c).replace(/[*`~]/g, '');
    var m = t.match(/^[^0-9-]{0,3}(-?[0-9][0-9,]*\.?[0-9]*)/);
    return { n: m ? parseFloat(m[1].replace(/,/g, '')) : null, s: t.toLowerCase() };
  }

  IEC.renderTable = function (host, t) {
    var state = { col: -1, dir: 0, q: '' };
    var idBase = 'tb-' + t.id;
    host.innerHTML =
      '<div class="tbl-head"><span class="tbl-title" id="' + idBase + '-t">' + IEC.esc(t.title) + '</span>' +
      '<span class="tbl-meta"></span>' +
      '<input class="tbl-filter" type="search" placeholder="Filter rows" aria-label="Filter the rows of: ' + IEC.esc(t.title) + '"></div>' +
      '<div class="tbl-scroll" tabindex="0" role="group" aria-labelledby="' + idBase + '-t"><table><thead><tr></tr></thead><tbody></tbody></table></div>' +
      (t.evidence ? '<p class="tbl-note">Unless a cell says otherwise, every cell in this table is ' + IEC.md('[' + t.evidence.tag + ']') + ' ' + IEC.md(t.evidence.note) + '.</p>' : '') +
      (t.note ? '<p class="tbl-note">' + IEC.md(t.note) + '</p>' : '');
    var headRow = host.querySelector('thead tr'), body = host.querySelector('tbody'), meta = host.querySelector('.tbl-meta');
    t.columns.forEach(function (c, i) {
      var th = document.createElement('th'); th.scope = 'col'; th.setAttribute('aria-sort', 'none');
      var b = document.createElement('button'); b.type = 'button'; b.innerHTML = IEC.md(c, { nolink: true });
      b.addEventListener('click', function () {
        if (state.col !== i) { state.col = i; state.dir = 1; } else { state.dir = state.dir === 1 ? -1 : (state.dir === -1 ? 0 : 1); }
        draw();
      });
      th.appendChild(b); headRow.appendChild(th);
    });
    var rows = t.rows.map(function (r, i) {
      var tr = document.createElement('tr'); tr.setAttribute('data-row', '');
      var sts = rowStatuses(r); if (sts.length) tr.setAttribute('data-st', sts.join(' '));
      if (r.id) tr.id = r.id;
      tr.innerHTML = r.cells.map(function (c, ci) {
        var st = IEC.cellStatus(c), empty = !st && !IEC.cellText(c) && !(c && c.html);
        return '<td' + (empty ? ' class="c-empty"' : '') + '>' + (empty ? '<span aria-label="nothing recorded">–</span>' : cellHtml(c)) + '</td>';
      }).join('');
      return { tr: tr, r: r, i: i, text: r.cells.map(function (c) { return IEC.cellText(c) + ' ' + (IEC.cellStatus(c) ? IEC.STATUS[IEC.cellStatus(c)].label : ''); }).join(' ').toLowerCase() };
    });
    if (!rows.some(function (x) { return x.tr.hasAttribute('data-st'); })) host.setAttribute('data-nost', '');
    host.querySelector('.tbl-filter').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); draw(); });

    function draw() {
      var list = rows.slice();
      if (state.dir !== 0) {
        list.sort(function (a, b) {
          var ka = sortKey(a.r.cells[state.col]), kb = sortKey(b.r.cells[state.col]), d;
          if (ka.n != null && kb.n != null) d = ka.n - kb.n;
          else if (ka.n != null) d = -1; else if (kb.n != null) d = 1;
          else d = ka.s < kb.s ? -1 : (ka.s > kb.s ? 1 : 0);
          return d * state.dir || a.i - b.i;
        });
      }
      var shown = 0;
      list.forEach(function (x) { var hide = state.q && x.text.indexOf(state.q) < 0; x.tr.hidden = !!hide; if (!hide) shown++; body.appendChild(x.tr); });
      headRow.querySelectorAll('th').forEach(function (th, i) { th.setAttribute('aria-sort', i === state.col && state.dir ? (state.dir === 1 ? 'ascending' : 'descending') : 'none'); });
      meta.textContent = (state.q ? shown + ' of ' : '') + rows.length + (rows.length === 1 ? ' row' : ' rows');
    }
    draw();
  };

  /* ---------- views built from structured data ---------- */
  var RATING = function () { return IEC.RATINGS || {}; };
  var views = {
    innovations: function () {
      return { id: 'innovations', title: 'Ideas that do more than their size suggests (the snapshot\'s fourteen)',
        columns: ['#', 'Idea', 'Who has it', 'Effect', 'What it costs', 'Our novelty rating'],
        rows: IEC.data.innovations.filter(function (c) { return c.n; }).map(function (c) {
          var r = RATING()[c.novelty.rating] || { label: c.novelty.rating };
          return { cells: [String(c.n), { t: c.idea, html: '<a href="#card-' + c.id + '"><strong>' + IEC.md(c.idea) + '</strong></a>' }, c.who, c.effect, c.cost,
            { t: r.label, html: IEC.ratingChip ? IEC.ratingChip(c.novelty.rating) + ' <span class="conf">confidence ' + c.novelty.confidence + '</span>' : r.label }] };
        }) };
    },
    decisions: function () {
      var g = IEC.data.graft, basis = { tested: 'quality comparison', context: 'quality context', speed: 'speed only', claimed: 'claims only' };
      var rows = g.decisions.map(function (d) {
        return { id: 'row-' + d.id, cells: [d.id, d.decision + (d.addedConsequence ? ' **Added ' + (d.addedConsequence.date || '11 Dec') + ':** ' + d.addedConsequence.text : ''), d.takenFrom + (d.takenFromAdded ? '; ' + d.takenFromAdded : ''), d.evidence, d.conflictsWith, d.openQuestion,
          { t: basis[d.evidenceBasis], html: IEC.basisChip(d) }] };
      });
      g.pending.forEach(function (d) {
        rows.push({ id: 'row-' + d.id, cells: [{ t: 'not yet numbered', html: '<em>not yet numbered</em>' }, d.decision, d.takenFrom || 'the changelog of 11 Dec; MTPLX has a client-set budget [S]', d.evidence, d.conflictsWith || 'answer quality on problems that need the thinking: not measured', d.openQuestion, { t: basis[d.evidenceBasis], html: IEC.basisChip(d) }] });
      });
      return { id: 'decisions', title: 'Design decisions', columns: ['#', 'Decision', 'Taken from', 'Evidence it works', 'Conflicts with', 'Open question', 'Evidence rests on (our classification)'], rows: rows };
    },
    conflicts: function () {
      return { id: 'conflicts', title: 'Conflicts the design must resolve at run time', meta: true, columns: ['Conflict', 'The two sides', 'Proposed rule (to be tested)', 'Decisions involved'],
        rows: IEC.data.graft.conflicts.map(function (c) { return { cells: [c.conflict, c.sides, c.rule, { t: c.decisions.join(', '), html: c.decisions.map(function (d) { return '<a href="#row-' + d + '">' + d + '</a>'; }).join(', ') }] }; }) };
    },
    experiments: function () {
      return { id: 'experiments', title: 'Experiments, in dependency order', meta: true, columns: ['#', 'Experiment', 'Settles', 'Depends on', 'State'],
        rows: IEC.data.graft.experiments.map(function (x) { return { id: 'row-' + x.id, cells: [x.id === 'T' ? { t: 'not yet numbered', html: '<em>not yet numbered</em>' } : x.id, x.experiment, x.settles, x.dependsOn, x.state] }; }) };
    },
    quality: function () {
      var q = IEC.data.quality, rows = [];
      q.series.forEach(function (s) {
        var pack = q.packs[s.pack];
        s.runs.forEach(function (r, ri) {
          var n = r.stories ? r.stories.length : 0, nw = 0, nwOf = 0, reg = 0, rep = 0;
          var who = [s.label, s.weights + '; ' + s.settings + (s.patch && !/patch/.test(s.label) ? '; ' + s.patch : (s.patch ? '; not the released engine' : '')), s.hardware, r.id, r.state + (r.note ? ': ' + r.note : '')];
          var speed = ri === 0 && s.speed ? s.speed.decode + ' decode, ' + s.speed.whole + ' whole request (' + s.speed.from + ')' : (ri === 0 ? { t: '', st: 'not-measured', note: 'No agent-work speed was reported for this series.' } : '');
          if (r.summary) {
            var k = r.summary.stories, own = 0; for (var i = 0; i < k; i++) own += pack.stories[i].tests;
            var why = { t: '', st: 'pending', note: 'Only the totals over these stories were reported; the per-story rows have not been entered.' };
            rows.push({ cells: who.concat([{ t: r.summary.cumulative + ' of ' + pack.stories[k - 1].cumulative + ' through story ' + pack.stories[k - 1].n, html: '<strong>' + r.summary.cumulative + ' of ' + pack.stories[k - 1].cumulative + '</strong> through story ' + pack.stories[k - 1].n, sort: r.summary.cumulative },
              why, r.summary.newWork + ' of ' + own, why, why, speed, s.date]) });
            return;
          }
          if (!n) { var e = { t: '', st: 'not-measured', note: r.state === 'running' ? 'Running; no scores yet.' : 'Not run yet.' }; rows.push({ cells: who.concat([e, e, e, e, e, speed, s.date]) }); return; }
          r.stories.forEach(function (v, i) { nw += v[0]; nwOf += pack.stories[i].tests; reg += v[1]; rep += v[2]; });
          var last = r.stories[n - 1], of = pack.stories[n - 1].cumulative, through = n < pack.stories.length ? ' through story ' + pack.stories[n - 1].n : '';
          rows.push({ cells: who.concat([
            { t: last[3] + ' of ' + of + through, html: '<strong>' + last[3] + ' of ' + of + '</strong>' + through, sort: last[3] },
            r.stories.map(function (v, i) { return v[3] + '/' + pack.stories[i].cumulative; }).join(', '),
            nw + ' of ' + nwOf + ': ' + r.stories.map(function (v, i) { return v[0] + '/' + pack.stories[i].tests; }).join(', '),
            String(reg), String(rep), speed, s.date]) });
        });
      });
      return { id: 'quality', title: 'dbench series so far: pack vidi v2, client pi, one conversation, 131,072-token window, thinking low', engineCol: 0,
        evidence: { tag: 'M', note: '10-12 Dec 2026, from each run\'s own summary; stories 1 to 5 and 7 to 12 in order. The qwen4_fast series run with patches of ours, not the released engine; MTPLX and Aldrise are as released' },
        columns: ['Engine and version', 'Weights and settings', 'Hardware class', 'Run', 'State', 'Cumulative (the headline)', 'Cumulative after each story', 'New work, total and per story', 'Regressions', 'Repairs', 'Speed in agent work, tok/s', 'Date'], rows: rows,
        note: 'Speed is given once per series, from the run named. "Decode" is writing only; "whole request" includes reading. They are different measures and are never averaged.' };
    }
  };
  IEC.viewTable = function (name) { return views[name](); };

  IEC.mountTables = function () {
    document.querySelectorAll('.tbl[data-table]').forEach(function (el) {
      var t = IEC.data.tables[el.getAttribute('data-table')];
      if (!t) { el.innerHTML = '<p class="tbl-none">Missing table data: ' + IEC.esc(el.getAttribute('data-table')) + '</p>'; return; }
      IEC.renderTable(el, t);
    });
    document.querySelectorAll('.tbl[data-view]').forEach(function (el) { IEC.renderTable(el, views[el.getAttribute('data-view')]()); });
  };
})(window.IEC);
