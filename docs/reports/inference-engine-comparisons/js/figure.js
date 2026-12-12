/* Figure framework. Every illustration is a pure function draw(t, env) -> SVG markup,
   with t in 0..1. That makes a frame at any time reproducible, which is what the
   exporter in export/ relies on:  IEC.figures[id].render(t)  and  IEC.exportSVG(id, t). */
(function (IEC) {
  'use strict';
  var specs = {};
  var CAP_H = 50;
  var reduced = function () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

  /* ---------- drawing helpers (strings, so a frame is one innerHTML) ---------- */
  var G = IEC.G = {};
  var n = function (x) { return Math.round(x * 10) / 10; };
  function common(cls, o) {
    o = o || {};
    var s = cls ? ' class="' + cls + '"' : '';
    if (o.op != null && o.op < 1) s += ' opacity="' + Math.round(Math.max(0, o.op) * 100) / 100 + '"';
    if (o.extra) s += ' ' + o.extra;
    return s;
  }
  var gone = function (o) { return o && o.op != null && o.op <= 0.004; };
  G.rect = function (x, y, w, h, cls, o) { if (gone(o) || w <= 0 || h <= 0) return ''; return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + ((o && o.rx != null) ? o.rx : 3) + '"' + common(cls, o) + '/>'; };
  G.text = function (x, y, s, cls, o) { if (gone(o)) return ''; return '<text x="' + n(x) + '" y="' + n(y) + '"' + ((o && o.anchor) ? ' text-anchor="' + o.anchor + '"' : '') + common(cls || 't', o) + '>' + IEC.esc(s) + '</text>'; };
  G.line = function (x1, y1, x2, y2, cls, o) { if (gone(o)) return ''; return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '"' + common(cls || 'ink w1', o) + '/>'; };
  G.path = function (d, cls, o) { if (gone(o)) return ''; return '<path d="' + d + '"' + common(cls || 'ink w1 nf', o) + '/>'; };
  G.circle = function (cx, cy, r, cls, o) { if (gone(o)) return ''; return '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '"' + common(cls, o) + '/>'; };
  G.arrow = function (x1, y1, x2, y2, cls, o) { o = o || {}; o.extra = (o.extra || '') + ' marker-end="url(#ah)"'; return G.line(x1, y1, x2, y2, cls || 'ink w15', o); };
  G.group = function (inner, o) { if (gone(o)) return ''; return '<g' + common('', o) + '>' + inner + '</g>'; };
  /* a filled, labelled block; label centred. tcls defaults to the in-fill ink */
  G.block = function (x, y, w, h, label, fcls, o) {
    o = o || {};
    return G.rect(x, y, w, h, fcls, o) + (label ? G.text(x + w / 2, y + h / 2 + 4.5, label, o.tcls || 'tin', { anchor: 'middle', op: o.op }) : '');
  };
  /* an outlined container with its name at the top left */
  G.frame = function (x, y, w, h, label, o) {
    o = o || {};
    return G.rect(x, y, w, h, 'f0 ' + (o.cls || 'mut w1'), { rx: 5, op: o.op, extra: o.dashed ? 'stroke-dasharray="5 4"' : '' }) + (label ? G.text(x + 8, y + 16, label, 't tb', { op: o.op }) : '') + (o.sub ? G.text(x + 8, y + 31, o.sub, 't2 ts', { op: o.op }) : '');
  };
  G.wrapLines = function (s, max) {
    var words = String(s).split(' '), lines = [], cur = '';
    words.forEach(function (w) { if ((cur + ' ' + w).trim().length > max) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
    if (cur) lines.push(cur); return lines;
  };
  G.wrap = function (x, y, s, max, cls, o) { o = o || {}; return G.wrapLines(s, max).map(function (l, i) { return G.text(x, y + i * (o.lh || 15), l, cls, o); }).join(''); };
  /* the dotted "pending analysis" badge used inside drawings */
  G.pending = function (x, y, w, label, o) {
    var lines = G.wrapLines(label, Math.floor((w - 30) / 6.1)), h = 10 + lines.length * 14;
    return G.group(G.rect(x, y, w, h, 'f0 ink2 w15', { rx: 5, extra: 'stroke-dasharray="1 4" stroke-linecap="round"' }) +
      '<g transform="translate(' + (x + 7) + ',' + (y + h / 2 - 6) + ')">' + IEC.statusIconPaths('pending') + '</g>' +
      lines.map(function (l, i) { return G.text(x + 24, y + 16 + i * 14, l, 't2 ts'); }).join(''), o);
  };
  G.defs = '<defs><marker id="ah" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" class="fi"/></marker>' +
    '<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="ink2 w15"/></pattern></defs>';

  IEC.registerFigure = function (id, spec) { spec.id = id; specs[id] = spec; };
  IEC.figureSpec = function (id) { return specs[id]; };

  function stepIndex(spec, t) { var k = 0; (spec.steps || []).forEach(function (s, i) { if (t >= s.at - 1e-6) k = i; }); return k; }
  /* the time at which a step is fully drawn: just before the next one starts */
  function stepHold(spec, i) { var s = spec.steps; return i + 1 < s.length ? s[i + 1].at - 0.002 : 1; }

  function frame(spec, t, env) {
    var h = spec.h, out = G.defs + spec.draw(t, env || {});
    if (spec.steps && spec.steps.length) {
      var i = stepIndex(spec, t), lines = G.wrapLines(spec.steps[i].text, Math.floor(spec.w / 7.4));
      out += G.line(0, h + 0.5, spec.w, h + 0.5, 'hair w1');
      out += G.text(14, h + 20, (i + 1) + ' of ' + spec.steps.length, 'capn');
      lines.slice(0, 2).forEach(function (l, k) { out += G.text(64, h + 20 + k * 18, l, 'cap'); });
    }
    return out;
  }

  IEC.mountFigure = function (el) {
    var id = el.getAttribute('data-figure'), spec = specs[id];
    if (!spec) { el.innerHTML = '<div class="fig-stage"><p class="tbl-none">This idea has no drawing yet.</p></div>'; return null; }
    var hasSteps = spec.steps && spec.steps.length, anim = hasSteps && spec.duration > 0;
    var totalH = spec.h + (hasSteps ? CAP_H : 0);
    var tid = 'figt-' + id, did = 'figd-' + id;
    el.innerHTML =
      '<figcaption><div class="fig-title" id="' + tid + '">' + IEC.md(spec.title, { nolink: true }) + '</div>' + (spec.sub ? '<p class="fig-sub">' + IEC.md(spec.sub) + '</p>' : '') + '</figcaption>' +
      '<div class="fig-stage"><svg viewBox="0 0 ' + spec.w + ' ' + totalH + '" role="img" aria-labelledby="' + tid + '" aria-describedby="' + did + '" preserveAspectRatio="xMidYMid meet"></svg></div>' +
      (anim ? '<div class="fig-ctl"><button type="button" class="primary" data-act="play"></button><button type="button" data-act="prev" aria-label="Previous step">‹ Step</button><button type="button" data-act="next" aria-label="Next step">Step ›</button>' +
        '<input type="range" min="0" max="1000" value="0" aria-label="Position in the animation: ' + IEC.esc(spec.title.replace(/`/g, '')) + '"><span class="fig-step"></span></div>' : '') +
      (spec.legend ? '<div class="fig-legend">' + spec.legend() + '</div>' : '') +
      (spec.panel ? '<div class="fig-panel" aria-live="polite"></div>' : '') +
      '<details class="fig-alt" id="' + did + '"><summary>Text description of this figure</summary>' +
      (hasSteps ? '<ol>' + spec.steps.map(function (s) { return '<li>' + IEC.md(s.text) + '</li>'; }).join('') + '</ol>' : '') + (spec.alt ? spec.alt() : '') + '</details>';
    var svg = el.querySelector('svg'), range = el.querySelector('input[type=range]'), playBtn = el.querySelector('[data-act=play]'), stepLbl = el.querySelector('.fig-step');
    var st = { t: spec.keyT != null ? spec.keyT : 1, playing: false, raf: 0, last: 0, env: { sel: null, hover: null } };
    var fig = IEC.figures[id] = { id: id, el: el, svg: svg, spec: spec, duration: spec.duration || 0, keyT: st.t, steps: spec.steps || [], w: spec.w, h: totalH, env: st.env,
      panel: el.querySelector('.fig-panel'),
      render: function (t) {
        if (t != null) st.t = IEC.clamp(t, 0, 1);
        var act = document.activeElement, keep = act && svg.contains(act) ? act.getAttribute('data-id') : null;
        svg.innerHTML = frame(spec, st.t, st.env);
        if (keep) { var again = svg.querySelector('[data-id="' + keep + '"][tabindex]'); if (again) again.focus(); }
        if (range) range.value = Math.round(st.t * 1000);
        if (stepLbl && hasSteps) stepLbl.textContent = 'step ' + (stepIndex(spec, st.t) + 1) + ' of ' + spec.steps.length;
        if (playBtn) playBtn.textContent = reduced() ? 'Next step' : (st.playing ? 'Pause' : (st.t >= 1 ? 'Replay' : 'Play'));
        if (spec.after) spec.after(fig);
      },
      stop: function () { st.playing = false; cancelAnimationFrame(st.raf); },
      time: function () { return st.t; }
    };
    function tick(now) {
      if (!st.playing) return;
      var dt = (now - st.last) / 1000; st.last = now;
      st.t += dt / spec.duration;
      if (st.t >= 1) { st.t = 1; st.playing = false; }
      fig.render();
      if (st.playing) st.raf = requestAnimationFrame(tick);
    }
    function step(d) {
      fig.stop();
      var i = stepIndex(spec, st.t);
      if (d > 0) { i = (st.t >= stepHold(spec, i) - 1e-4) ? Math.min(i + 1, spec.steps.length - 1) : i; }
      else { i = Math.max(i - 1, 0); }
      fig.render(stepHold(spec, i));
    }
    if (anim) {
      el.querySelector('.fig-ctl').addEventListener('click', function (e) {
        var act = e.target.getAttribute && e.target.getAttribute('data-act'); if (!act) return;
        if (act === 'prev') return step(-1);
        if (act === 'next') return step(1);
        if (reduced()) { if (st.t >= 1) fig.render(stepHold(spec, 0)); else step(1); return; }
        if (st.playing) { fig.stop(); fig.render(); return; }
        if (st.t >= 1) st.t = 0;
        st.playing = true; st.last = performance.now(); st.raf = requestAnimationFrame(tick); fig.render();
      });
      range.addEventListener('input', function () { fig.stop(); fig.render(range.value / 1000); });
    }
    if (spec.mount) spec.mount(fig);
    fig.render();
    return fig;
  };

  IEC.mountFigures = function (root) { (root || document).querySelectorAll('figure[data-figure]').forEach(function (el) { if (!el.firstChild) IEC.mountFigure(el); }); };

  /* A standalone SVG of a figure at time t, with the page's computed styles written
     into each element so the file needs no stylesheet. */
  var PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric'];
  IEC.exportSVG = function (id, t) {
    var fig = IEC.figures[id]; if (!fig) return null;
    fig.stop(); fig.render(t == null ? fig.keyT : t);
    var src = fig.svg, copy = src.cloneNode(true);
    var a = src.querySelectorAll('*'), b = copy.querySelectorAll('*');
    for (var i = 0; i < a.length; i++) {
      var tag = a[i].tagName.toLowerCase();
      if (tag === 'defs' || tag === 'marker' || tag === 'pattern' || tag === 'g' || tag === 'title') { b[i].removeAttribute('class'); continue; }
      if (a[i].classList.contains('hit')) { b[i].setAttribute('fill', 'none'); b[i].removeAttribute('class'); continue; }
      var cs = getComputedStyle(a[i]);
      PROPS.forEach(function (p) {
        if ((tag !== 'text' && tag !== 'tspan') && p.indexOf('font') === 0) return;
        var v = cs.getPropertyValue(p); if (v && v !== 'normal' && !(p === 'stroke-dasharray' && v === 'none')) b[i].setAttribute(p, v);
      });
      b[i].removeAttribute('class'); b[i].removeAttribute('tabindex'); b[i].removeAttribute('role');
    }
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff';
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', fig.w); copy.setAttribute('height', fig.h);
    copy.removeAttribute('aria-labelledby'); copy.removeAttribute('aria-describedby');
    var title = '<title>' + IEC.esc(fig.spec.title.replace(/`/g, '')) + '</title>';
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + copy.outerHTML.replace(/^(<svg[^>]*>)/, '$1' + title + '<rect width="' + fig.w + '" height="' + fig.h + '" fill="' + bg + '"/>');
  };

  /* Before printing: every figure at its static key state, every description open. */
  window.addEventListener('beforeprint', function () {
    Object.keys(IEC.figures).forEach(function (k) { IEC.figures[k].stop(); IEC.figures[k].render(IEC.figures[k].keyT); });
  });
})(window.IEC);
