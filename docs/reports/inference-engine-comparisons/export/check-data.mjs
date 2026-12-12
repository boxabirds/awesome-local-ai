#!/usr/bin/env node
// Data integrity checks for the report. Run from anywhere:  node export/check-data.mjs
// Exits 1 on any error. Warnings (untagged cells from the snapshot, arithmetic notes) do not fail.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.IEC = {};
require(path.join(ROOT, 'js/core.js'));
for (const f of fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.js')).sort()) require(path.join(ROOT, 'data', f));
const IEC = globalThis.IEC, D = IEC.data, errors = [], warns = [];
const err = m => errors.push(m), warn = m => warns.push(m);
const TAGS = Object.keys(IEC.TAGS), STATUSES = Object.keys(IEC.STATUS);
const engineIds = new Set(D.engines.map(e => e.id));
const needEngine = (id, where) => { if (!engineIds.has(id)) err(`${where}: unknown engine "${id}"`); };
const needTags = (tags, where) => { if (!tags || !tags.length) err(`${where}: no evidence tag`); else for (const t of tags) if (!TAGS.includes(t)) err(`${where}: bad tag "${t}"`); };

/* ---- tables ---- */
const count = { tables: 0, rows: 0, cells: 0, tags: { M: 0, S: 0, D: 0, I: 0 }, status: {}, marks: {}, untagged: 0, byDefault: 0, blank: 0, meta: 0 };
const untaggedBy = {};
for (const [id, t] of Object.entries(D.tables)) {
  count.tables++;
  if (t.id !== id) err(`table ${id}: id field is "${t.id}"`);
  for (const [ri, r] of t.rows.entries()) {
    count.rows++;
    const where = `table ${id} row ${ri + 1}`;
    if (r.cells.length !== t.columns.length) err(`${where}: ${r.cells.length} cells for ${t.columns.length} columns`);
    if (t.engineCol != null) { if (!Array.isArray(r.engines)) err(`${where}: no engines list`); else r.engines.forEach(e => needEngine(e, where)); }
    r.cells.forEach((c, ci) => {
      count.cells++;
      const text = IEC.cellText(c), st = IEC.cellStatus(c), tags = IEC.tagsIn(text);
      tags.forEach(x => count.tags[x]++);
      for (const m of IEC.cellMarks(c)) {
        if (!STATUSES.includes(m.st)) err(`${where} col ${ci + 1}: bad mark status "${m.st}"`);
        if (!m.what || !m.basis) err(`${where} col ${ci + 1}: a mark needs "what" and "basis"`);
        count.marks[m.st] = (count.marks[m.st] || 0) + 1;
      }
      if (st) {
        if (!STATUSES.includes(st)) err(`${where} col ${ci + 1}: bad status "${st}"`);
        if ((st === 'not-found' || st === 'not-present') && !c.note) err(`${where} col ${ci + 1}: "${st}" needs a note (what was searched, or the evidence of absence)`);
        count.status[st] = (count.status[st] || 0) + 1; return;
      }
      if (!text) { count.blank++; return; }
      if (ci === (t.engineCol ?? 0)) return;               // the row's name
      if (t.meta) { count.meta++; return; }                // definitions, plans, lists of gaps
      if (tags.length) return;
      if (t.evidenceCol != null && IEC.tagsIn(IEC.cellText(r.cells[t.evidenceCol])).length) { count.byDefault++; return; }  // the row's own evidence column
      if (t.evidence) { if (!TAGS.includes(t.evidence.tag)) err(`table ${id}: bad default tag`); count.byDefault++; return; }
      count.untagged++; untaggedBy[id] = (untaggedBy[id] || 0) + 1;
    });
  }
}
if (count.untagged) warn(`${count.untagged} table cells state something with no evidence tag, as in the snapshot of 11 Dec: ` + Object.entries(untaggedBy).map(([k, v]) => `${k} ${v}`).join(', '));

/* ---- lineage ---- */
const L = D.lineage, nodeIds = new Set(L.nodes.map(n => n.id)), typeIds = new Set(L.edgeTypes.map(t => t.id)), laneIds = new Set(L.lanes.map(l => l.id));
for (const n of L.nodes) { if (!laneIds.has(n.lane)) err(`lineage node ${n.id}: unknown lane`); if (n.kind !== 'outside') needEngine(n.id, 'lineage node'); else if (!n.name || !n.note) err(`lineage node ${n.id}: an outside node needs a name and a note`); }
for (const e of D.engines) { if (!nodeIds.has(e.id)) err(`engine ${e.id} has no lineage node`); if (!laneIds.has(e.group)) err(`engine ${e.id}: unknown group`); }
const edgeTypes = {};
for (const [i, e] of L.edges.entries()) {
  const where = `lineage edge ${i + 1} (${e.from} to ${e.to})`;
  if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) err(`${where}: unknown node`);
  if (!typeIds.has(e.type)) err(`${where}: unknown type`);
  needTags(e.tags, where); if (!e.src) err(`${where}: no source text`);
  for (const t of e.tags || []) if (!IEC.tagsIn(e.src).includes(t)) err(`${where}: tag ${t} is not written in the source text`);
  edgeTypes[e.type] = (edgeTypes[e.type] || 0) + 1;
}
for (const d of L.dates) { if (!nodeIds.has(d.node)) err(`lineage date: unknown node ${d.node}`); needTags([d.tag], 'lineage date'); }

/* ---- innovations ---- */
const RATINGS = ['original', 'refinement', 'inherited', 'established', 'shared', 'model', 'proposal', 'unrated'];
const innIds = new Set(), ratings = {}, explainers = fs.readFileSync(path.join(ROOT, 'js/explainers.js'), 'utf8');
for (const c of D.innovations) {
  const where = `innovation ${c.id}`;
  if (innIds.has(c.id)) err(`${where}: duplicate id`); innIds.add(c.id);
  for (const k of ['title', 'oneLine', 'who', 'effect', 'cost', 'kind']) if (!c[k]) err(`${where}: missing ${k}`);
  if (!c.holders || !c.holders.length) err(`${where}: no holders`);
  for (const h of c.holders || []) { needEngine(h.e, where); needTags([h.tag], `${where} holder ${h.e}`); }
  if (!IEC.tagsIn(c.who + c.effect).length) err(`${where}: who/effect carry no evidence tag`);
  const n = c.novelty || {};
  if (!RATINGS.includes(n.rating)) err(`${where}: bad rating "${n.rating}"`);
  if (!['high', 'medium', 'low'].includes(n.confidence)) err(`${where}: bad confidence`);
  if (!n.why || !n.prior) err(`${where}: novelty needs "why" and "prior"`);
  ratings[n.rating] = (ratings[n.rating] || 0) + 1;
  if (!explainers.includes(`reg('${c.id}'`)) warn(`${where}: no drawing in js/explainers.js yet`);
}

/* ---- graft ---- */
const g = D.graft, decIds = new Set(g.decisions.concat(g.pending).map(d => d.id)), expIds = new Set(g.experiments.map(x => x.id)), seriesIds = new Set(D.quality.series.map(s => s.id)), basis = {};
for (const d of g.decisions.concat(g.pending)) {
  const where = `decision ${d.id}`;
  d.engines.forEach(e => needEngine(e, where));
  d.innovations.forEach(i => { if (!innIds.has(i)) err(`${where}: unknown innovation ${i}`); });
  (d.experiments || []).forEach(x => { if (!expIds.has(x)) err(`${where}: unknown experiment ${x}`); });
  if (!g.basisVocabulary[d.evidenceBasis]) err(`${where}: bad evidenceBasis`);
  (d.qualityEvidence || []).forEach(q => { if (!seriesIds.has(q)) err(`${where}: unknown quality series ${q}`); });
  if (d.evidenceBasis === 'context' && !(d.qualityEvidence || []).length) err(`${where}: "context" needs a quality series`);
  basis[d.evidenceBasis] = (basis[d.evidenceBasis] || 0) + 1;
}
for (const c of D.innovations) for (const d of c.decisions || []) if (!decIds.has(d)) err(`innovation ${c.id}: unknown decision ${d}`);
for (const t of g.tensions) { if (!decIds.has(t.a) || !decIds.has(t.b)) err(`tension ${t.a}/${t.b}: unknown decision`); if (!t.why) err(`tension ${t.a}/${t.b}: no reason`); }
for (const c of g.conflicts) c.decisions.forEach(d => { if (!decIds.has(d)) err(`conflict "${c.conflict}": unknown decision ${d}`); });
for (const x of g.experiments) { x.deps.forEach(d => { if (!expIds.has(d)) err(`experiment ${x.id}: unknown dependency ${d}`); }); x.decisions.forEach(d => { if (!decIds.has(d)) err(`experiment ${x.id}: unknown decision ${d}`); }); }

/* ---- quality ---- */
const STATES = ['done', 'partial', 'stopped', 'running', 'queued'];
for (const s of D.quality.series) {
  const where = `quality series ${s.id}`, pack = D.quality.packs[s.pack];
  needEngine(s.engine, where); needTags([s.tag], where);
  if (!pack) { err(`${where}: unknown pack`); continue; }
  for (const k of ['version', 'weights', 'hardware', 'date', 'short']) if (!s[k]) err(`${where}: missing ${k}`);
  if (s.speed && !(s.speed.decode > 0 && s.speed.whole > 0)) err(`${where}: a speed needs both forms, decode and whole`);
  for (const r of s.runs) {
    if (!STATES.includes(r.state)) err(`${where} ${r.id}: bad state`);
    const stories = r.stories || [];
    if (r.stories && r.summary) err(`${where} ${r.id}: give per-story rows or summary totals, not both`);
    if (r.summary) {
      const k = r.summary.stories, own = pack.stories.slice(0, k).reduce((a, x) => a + x.tests, 0);
      if (!(k >= 1 && k <= pack.stories.length)) err(`${where} ${r.id}: summary.stories out of range`);
      else { if (r.summary.newWork > own) err(`${where} ${r.id}: summary new work above ${own}`); if (r.summary.cumulative > pack.stories[k - 1].cumulative) err(`${where} ${r.id}: summary cumulative above the pack's total at that story`); }
    }
    if (stories.length > pack.stories.length) err(`${where} ${r.id}: more stories than the pack has`);
    let prev = 0, prevTotal = 0;
    stories.forEach((v, i) => {
      const st = pack.stories[i], [nw, reg, rep, cum] = v;
      if (v.length !== 4) err(`${where} ${r.id} story ${st.n}: needs [new work, regressions, repairs, cumulative]`);
      if (nw < 0 || nw > st.tests) err(`${where} ${r.id} story ${st.n}: new work ${nw} out of range`);
      if (cum < 0 || cum > st.cumulative) err(`${where} ${r.id} story ${st.n}: cumulative ${cum} out of range`);
      /* tests that join the cumulative count at this story without being the story's own (4 at story 2 in vidi v2) */
      const extra = st.cumulative - prevTotal - st.tests, gap = cum - (prev + nw - reg + rep);
      if (gap < 0 || gap > extra) err(`${where} ${r.id} story ${st.n}: cumulative ${cum} does not follow from ${prev} + ${nw} new - ${reg} regressions + ${rep} repairs (at most ${extra} other tests join here)`);
      prev = cum; prevTotal = st.cumulative;
    });
    if (r.state === 'done' && stories.length !== pack.stories.length) err(`${where} ${r.id}: done but not every story scored`);
  }
}
for (const [id, p] of Object.entries(D.quality.packs)) { let c = 0; for (const s of p.stories) { c += s.tests; if (s.cumulative < c) err(`pack ${id} story ${s.n}: cumulative total below the sum of the stories' own tests`); } }

/* ---- coverage definition ---- */
for (const tp of D.coverage.topics) for (const f of (tp.from || []).concat((tp.measured || []).map(t => ({ table: t })))) {
  const t = D.tables[f.table]; if (!t) { err(`coverage topic ${tp.id}: unknown table ${f.table}`); continue; }
  (f.cols || []).forEach(c => { if (c >= t.columns.length) err(`coverage topic ${tp.id}: column ${c} is outside table ${f.table}`); });
}

/* ---- privacy: this repository is public ---- */
/* The names are split so that this file does not itself match the check. */
const BAD = new RegExp(['gem' + 'ini', 'grun' + 'tus', 'hel' + 'ios', 'thi' + 'ng1', 'thi' + 'ng2', 'quin' + 'tus', 'alex' + 'andria', 'sole' + '-jazz',
  '100\\.[0-9]+\\.[0-9]+\\.[0-9]+', '192\\.' + '168', '/Us' + 'ers/', 'jul' + 'ian'].join('|'), 'i');
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p); continue; }
    if (!/\.(js|mjs|py|html|css|md|svg|json|txt)$/.test(f.name)) continue;
    fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => { if (BAD.test(line)) err(`private name or address in ${path.relative(ROOT, p)}:${i + 1}`); });
  }
})(ROOT);

/* ---- report ---- */
const stAll = {}; for (const k of STATUSES) stAll[k] = (count.status[k] || 0) + (count.marks[k] || 0);
console.log(`engines ${D.engines.length}; tables ${count.tables}; rows ${count.rows}; cells ${count.cells}`);
console.log(`evidence tags written in table cells: M ${count.tags.M}, S ${count.tags.S}, D ${count.tags.D}, I ${count.tags.I}; covered by a table default ${count.byDefault}; untagged ${count.untagged}; meta ${count.meta}; blank ${count.blank}`);
console.log('statuses (whole cells + marks inside cells): ' + STATUSES.map(k => `${k} ${count.status[k] || 0}+${count.marks[k] || 0}=${stAll[k]}`).join('; '));
console.log(`lineage: ${L.nodes.length} nodes (${L.nodes.filter(n => n.kind === 'outside').length} outside), ${L.edges.length} edges: ` + Object.entries(edgeTypes).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`innovations ${D.innovations.length}: ` + RATINGS.filter(r => ratings[r]).map(r => `${r} ${ratings[r]}`).join(', '));
console.log(`graft: ${g.decisions.length} decisions + ${g.pending.length} not yet numbered; ${g.tensions.length} tensions; ${g.experiments.length} experiments; evidence basis: ` + Object.entries(basis).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`quality: ${D.quality.series.length} series, ${D.quality.series.reduce((a, s) => a + s.runs.length, 0)} runs`);
for (const w of warns) console.log('WARN  ' + w);
for (const e of errors) console.log('ERROR ' + e);
console.log(errors.length ? `FAIL: ${errors.length} error(s)` : `PASS: 0 errors, ${warns.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
