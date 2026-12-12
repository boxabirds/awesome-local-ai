/* Innovation cards: the mechanism drawn, who has it, effect, cost, and OUR novelty assessment. */
(function (IEC) {
  'use strict';
  IEC.RATINGS = {
    original: { label: 'original', def: 'First seen in this field in this engine: no ancestor in its lineage, as section 4 draws it, has it, and we know of no earlier engine that does.' },
    refinement: { label: 'lineage refinement', def: 'Present in an ancestor, or in the framework the engine runs on, and materially improved.' },
    inherited: { label: 'inherited', def: 'Taken unchanged from an ancestor or a sibling. The card says which.' },
    established: { label: 'established technique', def: 'Known prior art outside this field. Named only where we are sure of it; otherwise "believed to be established practice".' },
    shared: { label: 'shared, order unknown', def: 'Several engines with no code link between them have it, and the report cannot say who had it first.' },
    model: { label: 'the model\'s own', def: 'Part of the model\'s design, not an engine idea.' },
    proposal: { label: 'proposed here', def: 'Not found in any engine read. Proposed in this report.' },
    unrated: { label: 'not rated', def: 'Too little has been read to rate it: pending analysis.' }
  };
  var ORDER = ['original', 'refinement', 'inherited', 'established', 'shared', 'model', 'proposal', 'unrated'];
  /* one shape per rating, so the rating is not carried by colour */
  function icon(r) {
    var p = {
      original: '<path d="M8 1.5 L14.5 8 L8 14.5 L1.5 8 z" class="fi"/>',
      refinement: '<path d="M8 1.5 L14.5 8 L8 14.5 L1.5 8 z" class="fs ink w15"/><path d="M8 1.5 L14.5 8 L8 14.5 z" class="fi"/>',
      inherited: '<path d="M3 3 v6 h7" class="nf ink w2"/><path d="M9 5.5 l4 3.5 l-4 3.5 z" class="fi"/>',
      established: '<rect x="2.5" y="2.5" width="11" height="11" class="fs ink w15"/><path d="M5 8 h6 M5 5.5 h6 M5 10.5 h6" class="nf ink w1"/>',
      shared: '<circle cx="5.8" cy="8" r="4.2" class="f0 ink w15"/><circle cx="10.2" cy="8" r="4.2" class="f0 ink w15"/>',
      model: '<path d="M8 1.5 L13.6 4.75 V11.25 L8 14.5 L2.4 11.25 V4.75 z" class="fs ink w15"/><circle cx="8" cy="8" r="1.8" class="fi"/>',
      proposal: '<path d="M8 1.5 L14.5 8 L8 14.5 L1.5 8 z" class="fs ink w15" stroke-dasharray="2.5 2"/>',
      unrated: '<circle cx="8" cy="8" r="5.5" class="fs ink2 w15" stroke-dasharray="0.1 2.9" stroke-linecap="round"/>'
    }[r] || '';
    return '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">' + p + '</svg>';
  }
  IEC.ratingChip = function (r) { return '<span class="rate">' + icon(r) + IEC.RATINGS[r].label + '</span>'; };

  function card(c) {
    var nv = c.novelty, dec = (c.decisions || []);
    var holders = c.holders.map(function (h) {
      return '<li' + (h.absent ? ' class="absent"' : '') + '>' + (h.absent ? IEC.statusChip('not-present') + ' ' : '') + '<strong>' + IEC.esc(IEC.engineName(h.e)) + '</strong> ' + IEC.md('[' + h.tag + ']') + (h.note ? ' ' + IEC.md(h.note) : '') + '</li>';
    }).join('');
    return '<article class="card" id="card-' + c.id + '" data-rating="' + nv.rating + '" aria-labelledby="card-' + c.id + '-h">' +
      '<div class="card-h"><h4 id="card-' + c.id + '-h">' + IEC.md(c.title, { nolink: true }) + '</h4><span class="card-kind">' + c.kind + (c.n ? ', number ' + c.n + ' in the snapshot\'s list' : ', added from the tables, the graft or the changelog') + '</span></div>' +
      '<p class="card-line">' + IEC.md(c.oneLine) + '</p>' +
      '<div class="card-body"><figure class="fig" id="fig-ex-' + c.id + '" data-figure="ex-' + c.id + '"></figure>' +
      '<div class="card-facts">' +
      '<div><h5>Who has it</h5><p>' + IEC.md(c.who) + '</p><ul class="holders">' + holders + '</ul></div>' +
      '<div><h5>Effect, measured or claimed</h5><p>' + IEC.md(c.effect) + '</p></div>' +
      '<div><h5>What it costs</h5><p>' + IEC.md(c.cost) + '</p>' +
      '<h5>In the graft</h5><p>' + (dec.length ? dec.map(function (d) { return '<a href="#row-' + d + '">' + (/^D\d/.test(d) ? d : 'the thinking-budget consequence') + '</a>'; }).join(', ') : 'Not used by a numbered decision.') + '</p></div>' +
      '</div></div>' +
      '<div class="novelty"><div>' + IEC.ratingChip(nv.rating) + ' <span class="conf">assessment confidence: ' + nv.confidence + '</span> <span class="who-says">(our assessment, not a finding of priority; see <a href="#rubric">the rubric</a>)</span></div>' +
      '<p>' + IEC.md(nv.why) + '</p><p><strong>Prior art outside the field:</strong> ' + IEC.md(nv.prior) + '</p></div>' +
      (c.pendingMechanism ? '<div class="pendmech">' + IEC.statusChip('pending') + ' <strong>Mechanism:</strong> ' + IEC.md(c.pendingMechanism) + '</div>' : '') +
      '</article>';
  }

  IEC.mountCards = function () {
    var host = document.getElementById('innovation-cards'); if (!host) return;
    var list = IEC.data.innovations, counts = {};
    list.forEach(function (c) { counts[c.novelty.rating] = (counts[c.novelty.rating] || 0) + 1; });
    document.getElementById('rubric-legend').innerHTML = ORDER.map(function (r) { return '<div>' + IEC.ratingChip(r) + '<p>' + IEC.esc(IEC.RATINGS[r].def) + '</p></div>'; }).join('');
    host.innerHTML = list.map(card).join('');
    var tools = document.getElementById('card-tools');
    tools.innerHTML = '<span class="lbl">Show ideas rated:</span><button type="button" class="seg" aria-pressed="true" data-r="">all ' + list.length + '</button>' +
      ORDER.filter(function (r) { return counts[r]; }).map(function (r) { return '<button type="button" class="seg" aria-pressed="false" data-r="' + r + '">' + icon(r) + IEC.RATINGS[r].label + ' ' + counts[r] + '</button>'; }).join('');
    tools.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var r = b.getAttribute('data-r');
      tools.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      host.querySelectorAll('.card').forEach(function (el) { el.hidden = !!r && el.getAttribute('data-rating') !== r; });
    });
    var u = document.getElementById('uncarded');
    u.innerHTML = '<h4>Ideas named in the report that have no card</h4><ul>' + IEC.data.uncarded.map(function (x) { return '<li><strong>' + IEC.md(x.idea) + '</strong> (' + IEC.esc(x.where) + '). ' + IEC.md(x.why) + '</li>'; }).join('') + '</ul>';
  };
})(window.IEC);
