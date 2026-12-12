/* Page start-up: options bar, legends, tables, cards, figures, tooltips, contents highlight. */
(function (IEC) {
  'use strict';
  var root = document.documentElement;

  function bar() {
    var el = document.getElementById('bar'), sts = ['not-present', 'not-found', 'pending'];
    var n = {}; sts.forEach(function (s) { n[s] = 0; });
    Object.keys(IEC.data.tables).forEach(function (k) { IEC.data.tables[k].rows.forEach(function (r) { r.cells.forEach(function (c) {
      var s = IEC.cellStatus(c); if (s) n[IEC.statusLook(s)] = (n[IEC.statusLook(s)] || 0) + 1; IEC.cellMarks(c).forEach(function (m) { n[IEC.statusLook(m.st)]++; }); }); }); });
    el.innerHTML = '<div class="bar-in">' +
      '<fieldset><legend>Table rows</legend><button type="button" class="seg" data-stf="" aria-pressed="true">all</button>' +
      sts.map(function (s) { return '<button type="button" class="seg" data-stf="' + s + '" aria-pressed="false">' + IEC.statusIcon(s) + 'with ' + IEC.STATUS[s].label + (s === 'pending' ? ' or not measured' : '') + ' <span class="bar-count">' + n[s] + '</span></button>'; }).join('') + '</fieldset>' +
      '<fieldset><legend>Sources in tables</legend><button type="button" class="seg" data-src="full" aria-pressed="true">in full</button><button type="button" class="seg" data-src="compact" aria-pressed="false">tag only</button></fieldset>' +
      '<fieldset><legend>Theme</legend><button type="button" class="seg" data-theme="" aria-pressed="true">auto</button><button type="button" class="seg" data-theme="light" aria-pressed="false">light</button><button type="button" class="seg" data-theme="dark" aria-pressed="false">dark</button></fieldset></div>';
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      ['stf', 'src', 'theme'].forEach(function (k) {
        if (!b.hasAttribute('data-' + k)) return;
        var v = b.getAttribute('data-' + k);
        if (v && !(k === 'src' && v === 'full')) root.setAttribute('data-' + k, v); else root.removeAttribute('data-' + k);
        b.parentNode.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        if (k === 'theme') Object.keys(IEC.figures).forEach(function (f) { IEC.figures[f].render(); });
      });
    });
  }

  function legends() {
    var el = document.getElementById('status-legend'); if (!el) return;
    el.innerHTML = ['not-present', 'not-found', 'pending', 'na'].map(function (s) {
      return '<div class="legend-item">' + IEC.statusChip(s) + (s === 'pending' ? ' ' + IEC.statusChip('not-measured') : '') + '<p>' + IEC.esc(IEC.STATUS[s].def) + (s === 'pending' ? ' "Not measured" is the same status for a measurement and is drawn the same way.' : '') + '</p></div>';
    }).join('');
  }

  /* one tooltip for anything carrying data-tip (figure marks and edges) */
  function tips() {
    var tip = document.getElementById('tip'), cur = null;
    function show(el, x, y) { cur = el; tip.innerHTML = el.getAttribute('data-tip'); tip.hidden = false; var w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px'; tip.style.top = (y + h + 24 > window.innerHeight ? y - h - 12 : y + 16) + 'px'; }
    function hide() { cur = null; tip.hidden = true; }
    document.addEventListener('mousemove', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) show(el, e.clientX, e.clientY); else if (cur) hide(); });
    document.addEventListener('focusin', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) { var r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.bottom); } else if (cur) hide(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    window.addEventListener('scroll', function () { if (cur) hide(); }, { passive: true });
  }

  function tocSpy() {
    if (!('IntersectionObserver' in window)) return;
    var links = {}; document.querySelectorAll('.toc a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting && links[en.target.id]) { Object.keys(links).forEach(function (k) { links[k].removeAttribute('aria-current'); }); links[en.target.id].setAttribute('aria-current', 'true'); } }); }, { rootMargin: '-10% 0px -80% 0px' });
    document.querySelectorAll('main > section').forEach(function (s) { io.observe(s); });
    if (window.matchMedia('(max-width: 1020px)').matches) document.querySelector('.toc details').removeAttribute('open');
  }

  function start() {
    bar(); legends();
    IEC.mountTables();
    IEC.mountCards();
    IEC.mountFigures();
    var hero = document.getElementById('hero-coverage'); if (hero) hero.innerHTML = IEC.coverageSmall();
    tips(); tocSpy();
    root.setAttribute('data-ready', '1');
    if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.IEC);
