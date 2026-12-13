/* Shared namespace and pure helpers. Classic script (no modules) so the page
   opens from file:// as well as from a static server. Also loaded by the Node
   tools in export/, so nothing here touches the DOM at load time. */
(function (root) {
  'use strict';
  var IEC = root.IEC = root.IEC || {};
  IEC.data = IEC.data || {};
  IEC.figures = IEC.figures || {};

  /* ---------- vocabulary: evidence tags and the three statuses ---------- */
  IEC.TAGS = {
    M: { name: 'Measured by us', rank: 4 },
    S: { name: 'Read in the engine\'s source', rank: 3 },
    D: { name: 'Stated by the makers; not verified by us', rank: 2 },
    I: { name: 'Inferred; the sentence says from what', rank: 1 }
  };
  IEC.TAG_ORDER = ['M', 'S', 'D', 'I'];

  IEC.STATUS = {
    'not-present': { label: 'not present', short: 'absent',
      def: 'We established that the engine does not have it: a source reading that covered where it would be, or the makers saying so.' },
    'not-found': { label: 'not found', short: 'not found',
      def: 'We looked properly (the note names what was searched) and could not locate it. It may exist.' },
    'pending': { label: 'pending analysis', short: 'pending',
      def: 'We have not looked, or looked only superficially.' },
    'not-measured': { label: 'not measured', short: 'not measured',
      def: 'The measurement form of pending analysis: we have not run it.' },
    'na': { label: 'not applicable', short: 'n/a',
      def: 'The concept cannot apply to this engine or this row.' }
  };
  IEC.STATUS_ORDER = ['not-present', 'not-found', 'pending', 'not-measured', 'na'];
  /* "not measured" is drawn exactly like "pending analysis". */
  IEC.statusLook = function (st) { return st === 'not-measured' ? 'pending' : st; };

  /* ---------- text helpers ---------- */
  IEC.esc = function (s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  /* An evidence tag as the Markdown wrote it: [M 9 Dec], [S `file:12`], [D], [S/D], [I: from what].
     One level of nested brackets is allowed inside. */
  var TAG_RE = /\[(M|S|D|I)(?:\/(M|S|D|I))?(?![A-Za-z0-9_])((?:[^\[\]]|\[[^\[\]]*\])*)\]/g;
  IEC.TAG_RE = TAG_RE;

  /* Every tag letter found in a piece of text, in order of appearance. */
  IEC.tagsIn = function (text) {
    var out = [], m, re = new RegExp(TAG_RE.source, 'g');
    while ((m = re.exec(String(text || '')))) {
      out.push(m[1]); if (m[2]) out.push(m[2]);
      /* a second tag after a separator, as in [D; I] or [S `file`; M 9 Dec] */
      var m2, re2 = /[;:]\s+(M|S|D|I)(?=$|[\s;,:])/g;
      while ((m2 = re2.exec(m[3].replace(/\[[^\[\]]*\]/g, '')))) out.push(m2[1]);
      IEC.tagsIn(m[3]).forEach(function (t) { out.push(t); });
    }
    return out;
  };
  IEC.strongest = function (tags) {
    var best = null;
    tags.forEach(function (t) { if (!best || IEC.TAGS[t].rank > IEC.TAGS[best].rank) best = t; });
    return best;
  };

  var LINKS = [
    [/(Patches to qwen4_fast|Our patches|prefix-cache patch(?:es)?|prefix-cache change|Metal prefix-cache patch|thinking-budget patch)/g, '#t-our-patches'],
    [/\b(dbench)\b/g, '#quality'],
    [/\b(agent work|cool and empty)\b/g, '#t-three-speeds'],
    [/\b(grid prose|the grid)\b/g, '#appendix-a']
  ];

  /* Inline Markdown to HTML: code, bold, strike, autolinks, evidence tags. */
  IEC.md = function (text, opts) {
    opts = opts || {};
    var src = String(text == null ? '' : text);
    var out = '', last = 0, m, re = new RegExp(TAG_RE.source, 'g');
    while ((m = re.exec(src))) {
      out += plain(src.slice(last, m.index));
      var letters = m[2] ? [m[1], m[2]] : [m[1]];
      var detail = m[3].replace(/^[\s:,;]+/, '');
      out += '<span class="ev ev-' + letters[0] + '">' +
        letters.map(function (l) {
          return '<abbr class="ev-l ev-l-' + l + '" title="' + IEC.esc(IEC.TAGS[l].name) + '">' + l + '</abbr>';
        }).join('') +
        (detail ? '<span class="ev-d">' + IEC.md(detail, { nolink: true }) + '</span>' : '') + '</span>';
      last = m.index + m[0].length;
    }
    out += plain(src.slice(last));
    return out;

    function plain(s) {
      var parts = s.split(/(`[^`]*`)/), h = '';
      parts.forEach(function (p) {
        if (p.length > 1 && p[0] === '`') { h += '<code>' + IEC.esc(p.slice(1, -1)) + '</code>'; return; }
        var t = IEC.esc(p);
        t = t.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1" rel="noopener">$1</a>');
        t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        t = t.replace(/~~([^~]+)~~/g, '<s>$1</s>');
        t = t.replace(/ -&gt; /g, ' → ');
        if (!opts.nolink) LINKS.forEach(function (l) { t = t.replace(l[0], '<a class="term" href="' + l[1] + '">$1</a>'); });
        h += t;
      });
      /* bold spanning a code span or a tag: close it rather than leak asterisks */
      return h.replace(/\*\*/g, '');
    }
  };

  /* Plain text of a cell (for sorting, filtering and tooltips). */
  IEC.cellText = function (c) { return c == null ? '' : (typeof c === 'string' ? c : (c.t || '')); };
  IEC.cellStatus = function (c) { return c && typeof c === 'object' ? (c.st || null) : null; };
  IEC.cellMarks = function (c) { return c && typeof c === 'object' && c.marks ? c.marks : []; };

  /* ---------- status icon: one drawing used in HTML and in SVG figures ---------- */
  /* Drawn in a 12x12 box. Shape, not colour, carries the meaning. */
  IEC.statusIconPaths = function (st) {
    switch (IEC.statusLook(st)) {
      case 'not-present': return '<circle cx="6" cy="6" r="4.6" class="si-ring"/><line x1="2.9" y1="9.1" x2="9.1" y2="2.9" class="si-ring"/>';
      case 'not-found': return '<circle cx="6" cy="6" r="4.6" class="si-dash"/><path d="M4.4 4.7c0-1 .7-1.6 1.6-1.6s1.6.6 1.6 1.5c0 1.3-1.6 1.2-1.6 2.5" class="si-ring"/><circle cx="6" cy="9" r=".7" class="si-fill"/>';
      case 'pending': return '<circle cx="6" cy="6" r="4.6" class="si-dot"/>';
      case 'na': return '<line x1="3" y1="6" x2="9" y2="6" class="si-ring"/>';
    }
    return '';
  };
  IEC.statusIcon = function (st) {
    return '<svg class="si" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">' + IEC.statusIconPaths(st) + '</svg>';
  };
  IEC.statusChip = function (st, note) {
    var s = IEC.STATUS[st]; if (!s) return '';
    return '<span class="st st-' + IEC.statusLook(st) + '" data-st="' + st + '"' + (note ? ' title="' + IEC.esc(note) + '"' : '') + '>' +
      IEC.statusIcon(st) + '<span class="st-l">' + s.label + '</span></span>';
  };

  /* ---------- numeric helpers for the figures ---------- */
  IEC.clamp = function (x, a, b) { return x < a ? a : (x > b ? b : x); };
  /* progress of t through [a, b], clamped to 0..1 */
  IEC.seg = function (t, a, b) { return IEC.clamp((t - a) / (b - a), 0, 1); };
  IEC.ease = function (x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
  IEC.lerp = function (a, b, x) { return a + (b - a) * x; };
  IEC.r1 = function (x) { return Math.round(x * 10) / 10; };

  IEC.engineById = function (id) {
    var list = IEC.data.engines || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  IEC.engineName = function (id) { var e = IEC.engineById(id); return e ? e.name : id; };

  if (typeof module !== 'undefined' && module.exports) module.exports = IEC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
