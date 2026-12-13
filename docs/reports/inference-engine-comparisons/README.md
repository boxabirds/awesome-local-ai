# Inference engines for Qwen4-35B-A3B: the report, its data and its figures

`index.html` is the report. Open it by double-click or serve the folder statically; it loads nothing from the network and has no
build step. `../inference-engine-comparisons.md` is the snapshot of 11 Dec 2026 that this folder was made from. It is no longer
updated.

## What is where

| Path | What it holds |
|---|---|
| `index.html` | The prose, in reading order. Tables and figures are placeholders (`data-table`, `data-view`, `data-figure`) filled from the data |
| `data/*.js` | **The facts. The single source of truth**: every table and every figure is drawn from these files |
| `js/core.js` | Vocabulary (evidence tags, statuses) and the inline-text renderer. Also loaded by the Node check |
| `js/tables.js` | Sortable, filterable tables |
| `js/figure.js` | The figure framework: play, step, scrub, static state, SVG export |
| `js/lineage.js`, `js/graft.js`, `js/coverage.js`, `js/quality.js` | The four large figures |
| `js/explainers.js`, `js/cards.js` | One drawing per idea, and the card around it |
| `css/report.css` | Styles, light and dark, and the print sheet |
| `export/check-data.mjs` | Integrity checks. Run after every edit |
| `export/export.py` | Writes an SVG, a PNG and an MP4 for every figure into `export/out/` |

No library is vendored: the page is plain HTML, CSS and classic scripts (not ES modules, which browsers refuse to load from
`file://`).

## The data files

Each file assigns into `IEC.data`. They are JSON inside a small wrapper and are **edited by hand**: they were generated once from the
Markdown snapshot by an importer that is not kept, so nothing regenerates them and nothing will overwrite an edit.

| File | Contents |
|---|---|
| `meta.js` | Title and date; the tables of section 1 (patches to qwen4_fast and their upstream status, evidence tags, three speeds, sources read) |
| `engines.js` | The engine list (`id`, `name`, lineage `group`) and the field table |
| `comparisons.js` | Section 3: architecture, language, prefill, decode, KV, experts, weight encodings, thinking control, Apple silicon, goals, concurrency, and the small measured tables beside them |
| `near-duplicates.js` | The table of section 4 |
| `lineage.js` | The lineage figure: lanes, node positions, edges (type, tags, source text), and the few dates the report holds |
| `innovations.js` | One record per idea: holders with tags, effect, cost, the novelty rating and its justification. Also the ideas with no card |
| `usecases.js` | Section 6 |
| `quality.js` | dbench series: one entry per engine configuration, one run per repeat |
| `graft.js` | Section 7: decisions, tensions between them, run-time conflicts, experiments |
| `gaps.js` | Section 8, the table by engine |
| `measurements.js` | Appendix A |
| `changelog.js` | The changelog |
| `coverage.js` | Which tables and columns feed each topic of the coverage matrix. The matrix itself is computed |

### Tables

```js
IEC.data.tables["prefill"] = {
  id: "prefill", title: "...", columns: ["Engine", "..."],
  engineCol: 0,                      // the column that names the engine; rows then carry engines: [...]
  evidence: { tag: "M", note: "..." },   // optional: a default for cells with no tag of their own
  evidenceCol: 4,                    // optional: a column whose tags cover the whole row
  rows: [ { engines: ["qwen4fast"], cells: [ "...", "...", { t: "", st: "pending" } ] } ]
};
```

A cell is a string, or an object when it needs more:

| Field | Meaning |
|---|---|
| `t` | The text. Markdown inline: `` `code` ``, `**bold**`, `~~struck~~`, and evidence tags |
| `st` | A status for the whole cell (below) |
| `note` | Why that status. Required for `not-found` and `not-present` |
| `marks` | Statuses for one thing inside a cell that otherwise holds facts: `[{ st, what, basis }]` |
| `folded` | Says the text was added from a changelog entry, and which |

### Evidence tags

Written in the text exactly as in the snapshot, and drawn as chips by the page:

| Tag | Meaning |
|---|---|
| `[M 9 Dec]` | Measured by us. Hardware by class only; conditions beside the number or in Appendix A |
| `[S \`file:line\`]` | Read in the engine's source at the commit in the sources table |
| `[D]` | Stated by the makers. Not verified by us |
| `[I: from what]` | Inferred |

Two tags can share brackets: `[S/D]`, `[D; I]`. A maker's figure is never ours and never sits beside ours unremarked.

### The status vocabulary

| `st` | Shown as | Use it when |
|---|---|---|
| `not-present` | not present | We established the engine does not have it. Needs the evidence in `note`: a source reading that covered where it would be, or the makers saying so |
| `not-found` | not found | We looked properly and could not locate it. `note` names what was searched. It may exist |
| `pending` | pending analysis | We have not looked, or only superficially. **The default for anything unknown** |
| `not-measured` | not measured | The same as pending, for a measurement. Drawn identically |
| `na` | not applicable | The concept cannot apply to this engine or row |

The snapshot's "not found" was used loosely, so it was converted to `pending` unless the text documented a search. Keep to
that: an unknown is `pending` until someone has done the search and can say where they looked.

## How to add things

**A measurement.** Add a row to the right table in `measurements.js` (`m-3090`, `m-4090`, `m-5090`, `m-spark`, `m-m5`, or a new
table for a new hardware class, plus a placeholder `<div class="tbl" data-table="...">` in `index.html` and the table id in
`coverage.js` under the `speed` topic). Give the engine version, the weight file, the settings and the date. Never delete a
superseded number: strike it and say why. If the number belongs in a comparison table, add it there too with the same tag.

**A dbench series.** Add an entry to `series` in `quality.js`: engine, version, weights, hardware class, pack, the speed pair
(`decode` and `whole`, never mixed), and one run per repeat with its state (`done`, `partial`, `stopped`, `running`, `queued`) and,
for each story scored so far, `[new work, regressions, repairs, cumulative]` from the run's own summary. Cumulative is the
headline; the check verifies that each cumulative equals the one before plus new work, minus regressions, plus repairs. Give it a colour `slot`; the three figures and the table pick it up. The story-by-story figure gives every full-pack
series with per-story rows its own panel, two to a row, and grows by a row as series are added. The speed figure draws a
series as a point only when it has a `speed` pair; a series without one is named under the panels as not measured.

**An engine.** Add it to `engines.js` (list and field table), to the sources table in `meta.js`, and give it a node in
`lineage.js` with a position and any edges, each with its tag and source text. Rows in other tables are optional: where an engine
has no row, the coverage matrix shows the topic as pending analysis, which is the truth.

In `lineage.js` an edge has a `type` (what kind of link: drawn as the line's style and letter) and an `amount` of 3, 2 or 1
(how much was taken: drawn as the line's weight; the three steps are defined in `amounts` in the same file). Give both, from what
the project's own notice says.

**An idea.** Add a record to `innovations.js`: `id`, `title`, `kind`, `oneLine`, `who`, `effect`, `cost`, `holders` (each with an
engine id and a tag; `absent: true` for an engine established not to have it), `decisions`, and `novelty` with `rating`,
`confidence`, `why` and `prior`. Ratings: `original`, `refinement`, `inherited`, `established`, `shared`, `model`, `proposal`,
`unrated`; the rubric is in the page above the cards. Then draw it: add `reg('<id>', ...)` to `js/explainers.js`. A drawing is a
function of `t` from 0 to 1 that returns SVG markup, plus captions with the time each starts. Draw only what the evidence
describes, and use `G.pending(...)` for the rest. Until a drawing exists the card says so and the check warns.

**A design decision or experiment.** Edit `graft.js`. A decision lists the engines and ideas it takes from, its experiments, and
`evidenceBasis`: `context` (a dbench series ran with it in place; cite it in `qualityEvidence`), `speed`, or `claimed`. A conflict
between two decisions is an entry in `tensions`.

**A changelog entry.** Add a row to `changelog.js`, and fold its facts into the tables they belong in. A changelog row alone is
not enough: the tables are what readers and figures use.

Then run the check and look at the page.

## Checks

```sh
node export/check-data.mjs
```

It verifies that every engine named in a row, edge, holder, decision or series exists; every status is one of the five; every
`not-found` and `not-present` has its note; every edge, holder and series has a tag; decisions, ideas, experiments and tensions
refer to things that exist; run scores fit their pack; and no file here contains a machine name, address, user name or home
path. It prints the counts and exits 1 on any error. One warning is expected at present: table cells that state something
with no tag, as the snapshot did. They are left untagged on purpose and counted in the coverage matrix as "untagged in the
snapshot".

## Exporting figures

```sh
uv run export/export.py                                  # every figure: SVG, PNG and MP4, light theme
uv run export/export.py --figures lineage,ex-lookup-window
uv run export/export.py --theme dark --no-mp4            # dark SVG and PNG, as <id>.dark.svg
uv run export/export.py --list
```

Outputs go to `export/out/`. The SVG and PNG show each figure's static key state (the same state the print sheet and
reduced-motion readers get). The MP4 is made by stepping the figure's time parameter frame by frame and joining the frames with
ffmpeg, so it does not depend on the machine's speed.

Needs `uv`, Google Chrome (or `uv run --with playwright playwright install chromium`), and `ffmpeg` on the PATH for MP4. Without
ffmpeg the script still writes SVG and PNG.

From the browser console the same hooks are available: `IEC.figures[id].render(t)` draws a figure at time `t` (0 to 1), and
`IEC.exportSVG(id, t)` returns a standalone SVG string.

## Accessibility and print

Every figure has a text description under it, a static state, and keyboard access (Tab to a figure; in the lineage, Tab between
engines and press Enter; in the graft and the coverage matrix, arrow keys move and Enter selects). With "reduce motion" set in the
system, Play becomes "Next step" and nothing tweens. Statuses and ratings are carried by shape and label, never by colour alone.
Printing gives each figure in its static state.
