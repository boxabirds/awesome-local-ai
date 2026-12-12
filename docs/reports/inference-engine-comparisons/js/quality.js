/* Quality figures, drawn from data/quality.js. Colour is the series (its `slot`, also named in each panel title
   and label); a hollow mark or dashed line is a run that has not finished.
   A story entry is [new work, regressions, repairs, cumulative]. */
(function (IEC) {
  'use strict';
  var G = IEC.G, Q = IEC.data.quality, NEW = 0, REG = 1, REP = 2, CUM = 3;
  function pack(s) { return Q.packs[s.pack]; }
  /* a run has per-story rows (`stories`), or only totals for a partial check (`summary`), or nothing yet */
  var reached = function (r) { return r.stories ? r.stories.length : (r.summary ? r.summary.stories : 0); };
  var live = function (s) { return s.runs.filter(function (r) { return r.stories && r.stories.length; }); };
  var summed = function (s) { return s.runs.filter(function (r) { return r.summary; }); };
  /* the series compared story by story: full-pack series that have scores */
  /* every full-pack series with per-story scores gets a panel; the panels are laid out in a grid of PANEL_COLS */
  var MAIN = Q.series.filter(function (s) { return s.scope !== 'partial' && live(s).length; });
  var PANEL_COLS = 2;
  /* "a", "a and b", "a, b and c" */
  function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  IEC.qualityAndList = andList;
  IEC.qualityReached = reached;
  var finished = function (r) { return r.state === 'done'; };
  /* the last story that every series has reached in at least one run */
  function commonIndex() { return Math.min.apply(null, MAIN.map(function (s) { return Math.max.apply(null, live(s).map(function (r) { return r.stories.length; })); })) - 1; }
  /* cumulative scores at story index i, for the runs of a series that reached it */
  function cumAt(s, i) { return live(s).filter(function (r) { return r.stories.length > i; }).map(function (r) { return r.stories[i][CUM]; }).sort(function (a, b) { return a - b; }); }
  function median(a) { var m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  IEC.qualityAt = function () {
    var i = commonIndex(), st = Q.packs[MAIN[0].pack].stories[i];
    return { index: i, story: st.n, of: st.cumulative, series: MAIN.map(function (s) { var c = cumAt(s, i); return { s: s, scores: c, median: median(c) }; }) };
  };
  var AT = IEC.qualityAt();
  var atText = AT.series.map(function (x) { return x.s.short + ' ' + andList(x.scores); }).join('; ');

  /* ---- 1. cumulative score: the headline ---- */
  (function () {
    var W = 720, H = 350, X0 = 56, X1 = 560, Y0 = 34, Y1 = 290, st = Q.packs['vidi-v2'].stories, YMAX = 80;
    var sx = function (j) { return X0 + (j + 1) * (X1 - X0) / st.length; }, sy = function (v) { return Y1 - v / YMAX * (Y1 - Y0); };
    var LBL = { 'q4f-4090-s1/run 1': [10, -2, 'start'], 'q4f-4090-s1/run 2': [10, 10, 'start'], 'q4f-4090-s1/run 3': [56, -10, 'start', ' (blue, at story 2)'], 'aldrise-spark-s1/run 2': [10, 4, 'start'], 'mtplx-m5-s1/run 1': [10, -10, 'start'], 'mtplx-m5-s1/run 2': [10, -22, 'start'] };
    function draw(t) {
      var out = '';
      [0, 20, 40, 60, 80].forEach(function (v) { out += G.line(X0, sy(v), X1, sy(v), v ? 'hair w1' : 'mut w1') + G.text(X0 - 8, sy(v) + 4, String(v), 't2 ts', { anchor: 'end' }); });
      st.forEach(function (s, j) { out += G.text(sx(j), Y1 + 16, String(s.n), 't ts', { anchor: 'middle' }); });
      out += G.text((X0 + X1) / 2, Y1 + 34, 'after story', 't2 ts', { anchor: 'middle' }) + G.text(X0, Y0 - 14, 'cumulative: held-out tests passed, of all tests for the stories built so far', 't2 ts');
      var d = 'M' + X0 + ' ' + sy(0);
      st.forEach(function (s, j) { d += ' L' + sx(j) + ' ' + sy(s.cumulative); });
      out += G.path(d, 'nf mut w1', { extra: 'stroke-dasharray="3 3"' }) + G.text(sx(st.length - 1) - 8, sy(75) - 14, 'every test passed (75)', 't2 ts', { anchor: 'end' });
      var k = 0, n = 0; Q.series.forEach(function (s) { n += live(s).length; });
      Q.series.forEach(function (s) {
        live(s).forEach(function (r) {
          var p = IEC.seg(t, 0.04 + k * (0.5 / n), 0.04 + (k + 1) * (0.5 / n)); k++; if (p <= 0) return;
          var pts = [[X0, sy(0)]]; r.stories.forEach(function (v, j) { pts.push([sx(j), sy(v[CUM])]); });
          var upto = p * (pts.length - 1), dd = '', last = pts[0];
          pts.forEach(function (pt, i) { if (i <= upto) { dd += (i ? ' L' : 'M') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1); last = pt; } else if (i - 1 < upto) { var f = upto - (i - 1); last = [IEC.lerp(pts[i - 1][0], pt[0], f), IEC.lerp(pts[i - 1][1], pt[1], f)]; dd += ' L' + last[0].toFixed(1) + ' ' + last[1].toFixed(1); } });
          var done = finished(r), fin = r.stories[r.stories.length - 1], of = pack(s).stories[r.stories.length - 1].cumulative;
          out += G.path(dd, 'nf s' + s.slot + ' w2', { extra: 'stroke-linejoin="round" stroke-linecap="round"' + (done ? '' : ' stroke-dasharray="5 4"') });
          out += G.circle(last[0], last[1], 6, 'fs') + G.circle(last[0], last[1], done ? 4.5 : 3.5, done ? 'f' + s.slot : 'fs s' + s.slot + ' w2');
          /* only the runs placed in LBL are labelled at their ends; the rest end too close together and are named in the legend */
          if (p >= 1 && LBL[s.id + '/' + r.id]) { var L = LBL[s.id + '/' + r.id]; out += G.text(last[0] + L[0], last[1] + L[1], s.short.replace(', patched', '') + ' ' + r.id + (L[3] || '') + ': ' + fin[CUM] + ' of ' + of + (done ? '' : ' (' + r.state + ')'), 't ts', { anchor: L[2] }); }
        });
      });
      var a = IEC.ease(IEC.seg(t, 0.58, 0.68)), x8 = sx(AT.index), LH = 13, yTop = Y1 - 44 - (AT.series.length - 1) * LH;
      /* the list sits left of the line, under the lines' ends, where the chart is empty */
      out += G.group(G.line(x8, Y0, x8, Y1, 'ink w1', { extra: 'stroke-dasharray="2 3"' }) + G.text(x8 - 6, yTop, 'after story ' + AT.story + ', of ' + AT.of + ':', 't ts tb', { anchor: 'end' }) +
        AT.series.map(function (x, i) { return G.text(x8 - 6, yTop + (i + 1) * LH, x.s.short + ' ' + x.scores.join(', '), 't ts', { anchor: 'end' }); }).join(''), { op: a });
      /* partial checks: totals only, so points and one label, not lines */
      Q.series.forEach(function (s) {
        var rs = summed(s); if (!rs.length) return;
        var b = IEC.ease(IEC.seg(t, 0.78, 0.88)), j = rs[0].summary.stories - 1, of = pack(s).stories[j].cumulative, vals = rs.map(function (r) { return r.summary.cumulative; }).sort(function (p, q) { return p - q; });
        var same = MAIN.filter(function (m) { return m.engine === s.engine; })[0], lx = X0 + 12, ly = sy(72), pts = '';
        rs.forEach(function (r, i) { var x = sx(j) + (i - (rs.length - 1) / 2) * 9, y = sy(r.summary.cumulative); pts += G.circle(x, y, 6.5, 'fs') + G.circle(x, y, 4, 'fs s' + s.slot + ' w2'); });
        out += G.group(G.line(lx + 40, ly + 34, sx(j) - 4, sy(of) - 9, 'ink2 w1') + pts +
          G.text(lx, ly, s.short + ',', 't ts tb') + G.text(lx, ly + 14, 'stories 1 ' + (j === 1 ? 'and ' : 'to ') + pack(s).stories[j].n + ' only: ' + vals.join(', ') + ' of ' + of, 't ts') +
          (same ? G.text(lx, ly + 28, 'without it: ' + cumAt(same, j).join(', ') + ' of ' + of, 't2 ts') : ''), { op: b });
      });
      return out;
    }
    IEC.registerFigure('quality-cumulative', {
      title: 'Cumulative score after each story: the suite\'s headline measure',
      sub: 'One line per run. A dashed line is a run that did not finish. The grey dashed line is the ceiling: every held-out test for the stories built so far. Labelled: the runs of the first two series and the stopped Aldrise run; the others end too close together and are named in the legend and the table. [M 10-12 Dec 2026]',
      w: W, h: H, duration: 9, keyT: 1,
      steps: [
        { at: 0, text: 'Patched qwen4_fast stalls at story 2 (6 of 20), then recovers at story 3: the next story repairs 12 or 13 of the failed story\'s tests. Final: 69 and 64 of 75.' },
        { at: 0.4, text: 'MTPLX\'s two finished runs both end at 71 of 75. With the thinking budget qwen4_fast no longer stalls at story 2: 70, 72 and 71 of 75. Aldrise ends at 63; its run 2 stopped at 0 of 27.' },
        { at: 0.56, text: 'After story ' + AT.story + ', of ' + AT.of + ': ' + atText + '. No winner: series incomplete, on different hardware and weights.' },
        { at: 0.76, text: 'The first check of the thinking-budget patch: three runs of stories 1 and 2 reached 18 to 20 of 20, against 0 to 6 without it. The full series followed: in progress, 3 of 5 complete.' }
      ],
      draw: draw,
      legend: function () { return Q.series.filter(function (s) { return live(s).length || summed(s).length; }).map(function (s) { return '<span><svg width="24" height="12" aria-hidden="true">' + (live(s).length ? '<line x1="1" y1="6" x2="23" y2="6" class="s' + s.slot + ' w2"/>' : '<circle cx="12" cy="6" r="4" class="fs s' + s.slot + ' w2"/>') + '</svg>' + IEC.esc(s.label) + (s.scopeNote ? ' (' + s.scopeNote + ')' : '') + '</span>'; }).join(''); },
      alt: function () { return '<p>Every score is in the table below this section.</p>'; }
    });
  })();

  /* ---- 2. new work, story by story: one mark per run per story ---- */
  (function () {
    /* per panel: a title, up to two wrapped lines of conditions, the axis note, then room above the 100 % line for
       one repairs label per run (LBL_STEP apart) before the plot */
    var W = 1040, PW = 470, PX = [56, 562], PH = 190, COND_CHARS = 84, LBL_STEP = 12, PY0 = 124, RH = PY0 + PH + 64, ROWS = Math.ceil(MAIN.length / PANEL_COLS), H = ROWS * RH;
    var NRUNS = Math.max.apply(null, MAIN.map(function (s) { return live(s).length; })), SPAN = 0.84 / NRUNS;
    function draw(t) {
      var out = '';
      MAIN.forEach(function (s, si) {
        var x0 = PX[si % PANEL_COLS], dy0 = Math.floor(si / PANEL_COLS) * RH, PY = PY0 + dy0, st = pack(s).stories, bw = PW / st.length, runs = live(s);
        out += G.text(x0, dy0 + 24, s.short + ' (' + s.version + ')', 't tb') + G.wrapLines(s.hardware + '; ' + s.weights + '; ' + s.settings, COND_CHARS).slice(0, 2).map(function (l, k) { return G.text(x0, dy0 + 40 + k * 14, l, 't2 ts'); }).join('');
        [0, 0.5, 1].forEach(function (f) { var y = PY + PH - f * PH; out += G.line(x0, y, x0 + PW, y, f === 0 ? 'mut w1' : 'hair w1') + G.text(x0 - 8, y + 4, (f * 100) + '%', 't2 ts', { anchor: 'end' }); });
        st.forEach(function (sty, j) {
          var cx = x0 + j * bw + bw / 2;
          out += G.text(cx, PY + PH + 16, String(sty.n), 't ts', { anchor: 'middle' }) + G.text(cx, PY + PH + 30, sty.tests + ' tests', 't2', { anchor: 'middle', extra: 'style="font-size:10px"' });
          runs.forEach(function (r, ri) {
            if (!r.stories[j]) return;
            var a = IEC.ease(IEC.seg(t, 0.05 + ri * SPAN, 0.05 + (ri + 0.7) * SPAN)); if (a <= 0) return;
            var v = r.stories[j], f = v[NEW] / sty.tests, x = cx + (ri - (runs.length - 1) / 2) * 11, y = PY + PH - f * PH, done = finished(r);
            out += '<g opacity="' + a.toFixed(2) + '" data-tip="' + IEC.esc(s.label + ', ' + r.id + ' (' + r.state + '), story ' + sty.n + ': new work ' + v[NEW] + ' of ' + sty.tests + '; regressions ' + v[REG] + ', repairs ' + v[REP] + '; cumulative ' + v[CUM] + ' of ' + sty.cumulative) + '">' +
              G.circle(x, y, 7, 'fs') + G.circle(x, y, done ? 5 : 4, done ? 'f' + s.slot : 'fs s' + s.slot + ' w2') + '<circle class="hit" cx="' + x + '" cy="' + y + '" r="9"/>' +
              (v[REP] ? G.text(x + (ri ? 6 : -6), y - 11 - ri * LBL_STEP, '+' + v[REP], 't ts tb', { anchor: 'middle' }) : '') +
              /* a regression on a mark near 0 % would sit on the story numbers: put it beside the mark instead */
              (v[REG] ? (y + 20 > PY + PH + 4 ? G.text(x + 9, y - 6, '−' + v[REG], 't ts tb') : G.text(x, y + 20, '−' + v[REG], 't ts tb', { anchor: 'middle' })) : '') + '</g>';
          });
        });
        out += G.text(x0 + PW / 2, PY + PH + 48, 'story (stories are numbered 1 to 5 and 7 to 12)', 't2 ts', { anchor: 'middle' });
        out += G.text(x0, dy0 + 74, 'new work: share of the story\'s own held-out tests passed; runs left to right: ' + runs.map(function (r) { return r.id.replace('run ', ''); }).join(', '), 't2 ts');
      });
      return out;
    }
    IEC.registerFigure('quality-stories', {
      title: 'New work, story by story: why the cumulative score is what it is',
      sub: 'One panel per series, one mark per run per story. A number above a mark (+12) is repairs: earlier tests that story fixed. A number below (−1) is regressions: earlier tests it broke. Different hardware and weight files: not a head-to-head. [M 10-12 Dec 2026]',
      w: W, h: H, duration: 7, keyT: 1,
      steps: [
        { at: 0, text: 'Run 1. Patched qwen4_fast scores 0 of 10 at story 2 (its planning reply is cut off) and story 3 repairs 12. With the thinking budget story 2 scores 8. Aldrise loses stories 3 and 4 to a loop.' },
        { at: 0.33, text: 'Run 2. Without the budget, 0 of 10 at story 2 again and 13 repaired at story 3; with it, 8 of 10. MTPLX loses tests only at stories 3, 9 and 10. Aldrise\'s run 2 was stopped in story 4.' },
        { at: 0.62, text: 'Run 3. Without the budget it was stopped after two stories and the series halted. With it, story 2 scores 6 and 4 tests are repaired; 3 of 5 runs complete. No winner is declared.' }
      ],
      draw: draw,
      legend: function () {
        return MAIN.map(function (s) { return '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" class="f' + s.slot + '"/></svg>' + IEC.esc(s.label) + ', finished run</span><span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4" class="fs s' + s.slot + ' w2"/></svg>the same, run not finished</span>'; }).join('');
      },
      alt: function () { return '<p>The table below this section gives every score as numbers.</p>'; }
    });
  })();

  /* ---- 3. speed against quality: one point per engine, one panel per definition of speed ---- */
  (function () {
    var W = 720, H = 346, PX = [64, 400], PW = 270, Y0 = 62, Y1 = 250, XMAX = 400;
    /* a series is a point only where its run recorded both speeds; the others are named under the panels */
    var PTS = AT.series.filter(function (x) { return x.s.speed; }), NOSPEED = AT.series.filter(function (x) { return !x.s.speed; });
    var defs = [{ k: 'decode', label: 'Decode speed: writing only' }, { k: 'whole', label: 'Whole-request speed: reading included' }];
    function draw(t) {
      var out = '';
      defs.forEach(function (df, pi) {
        var x0 = PX[pi], sx = function (v) { return x0 + v / XMAX * PW; }, sy = function (f) { return Y1 - f * (Y1 - Y0); };
        out += G.text(x0, 26, df.label, 't tb');
        [0, 0.5, 1].forEach(function (f) { out += G.line(x0, sy(f), x0 + PW, sy(f), f ? 'hair w1' : 'mut w1') + G.text(x0 - 8, sy(f) + 4, (f * 100) + '%', 't2 ts', { anchor: 'end' }); });
        [0, 100, 200, 300, 400].forEach(function (v) { out += G.line(sx(v), Y1, sx(v), Y1 + 4, 'mut w1') + G.text(sx(v), Y1 + 17, String(v), 't2 ts', { anchor: 'middle' }); });
        out += G.text(x0 + PW / 2, Y1 + 34, 'tok/s in agent work', 't2 ts', { anchor: 'middle' });
        if (pi === 0) out += G.text(x0, Y0 - 14, 'cumulative score after story ' + AT.story + ', as a share of ' + AT.of + ' tests', 't2 ts');
        PTS.forEach(function (x, si) {
          var s = x.s, a = IEC.ease(IEC.seg(t, 0.1 + si * 0.3 + pi * 0.05, 0.3 + si * 0.3 + pi * 0.05)), px = sx(s.speed[df.k]), py = sy(x.median / AT.of), right = px < x0 + PW * 0.6, dy = right ? 24 : 58;
          out += G.group(G.circle(px, py, 8, 'fs') + G.circle(px, py, 6, 'f' + s.slot) +
            G.text(px + (right ? 12 : -12), py + dy, s.short, 't ts tb', { anchor: right ? 'start' : 'end' }) +
            G.text(px + (right ? 12 : -12), py + dy + 14, s.speed[df.k] + ' tok/s; ' + andList(x.scores) + ' of ' + AT.of, 't2 ts', { anchor: right ? 'start' : 'end' }), { op: a });
        });
      });
      if (NOSPEED.length) out += G.group(G.text(W / 2, H - 32, 'No agent-work speed recorded for: ' + NOSPEED.map(function (x) { return x.s.short + ' (' + andList(x.scores) + ' of ' + AT.of + ')'; }).join('; ') + '. Not measured, so not drawn.', 't2 ts', { anchor: 'middle' }), { op: IEC.ease(IEC.seg(t, 0.75, 0.9)) });
      out += G.text(W / 2, H - 14, 'Different hardware and weight files; series incomplete; one or two runs behind each point. Not a ranking.', 't2 ts', { anchor: 'middle' });
      return out;
    }
    IEC.registerFigure('quality-speed', {
      title: 'Speed against quality, one point per engine',
      sub: 'The two definitions of speed are kept in separate panels with the same scales. Quality is the cumulative score after story ' + AT.story + ', the last story every series has reached; where several runs reached it the point is at their median. A series with no agent-work speed recorded is named under the panels, not drawn. [M 10-12 Dec 2026]',
      w: W, h: H, duration: 5, keyT: 1,
      steps: [
        { at: 0, text: 'Patched qwen4_fast on an RTX 4090: 387 tok/s decode, 344 whole request; ' + andList(PTS[0].scores) + ' of ' + AT.of + ' after story ' + AT.story + '.' },
        { at: 0.45, text: 'MTPLX on an M5 Max: 123 and 97 tok/s; ' + andList(PTS[1].scores) + ' of ' + AT.of + ' at the same point. Close on quality, far apart on speed, and not on the same hardware.' },
        { at: 0.75, text: 'No agent-work speed pair recorded, so no point: ' + NOSPEED.map(function (x) { return x.s.short + ' ' + andList(x.scores) + ' of ' + AT.of; }).join('; ') + '.' }
      ],
      draw: draw,
      alt: function () { return '<p>' + AT.series.map(function (x) { return IEC.esc(x.s.label) + ' (' + IEC.esc(x.s.hardware) + '): ' + (x.s.speed ? x.s.speed.decode + ' tok/s decode, ' + x.s.speed.whole + ' tok/s whole request' : 'no agent-work speed recorded') + '; cumulative ' + andList(x.scores) + ' of ' + AT.of + ' after story ' + AT.story + '.'; }).join(' ') + '</p>'; }
    });
  })();
})(window.IEC);
