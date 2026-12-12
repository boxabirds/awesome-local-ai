# /// script
# requires-python = ">=3.11"
# ///
"""Summarise Vidi runs.

    uv run report.py <run-dir>                 # writes <run-dir>/summary.md (and summary-detail.md)
    uv run report.py --compare <run> <run> ... # prints a cross-combination table

summary.md is what may be public: counts only (publicise.redact_markdown). The same report with the held-out
tests each story broke, and their most common error, is written to summary-detail.md, which git ignores.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import heldout
import history
import progress
import publicise

SECONDS_PER_MINUTE = 60


def load(run: Path) -> tuple[dict, dict]:
    meta = json.loads((run / "run.json").read_text()) if (run / "run.json").exists() else {}
    return meta, heldout.load_metrics(run)


SHORT_SHA = 7


def known_good_note(m: dict) -> list[str]:
    """EVALUATION-POLICY rule 7: a partial rerun is never to be read as a full run."""
    kg = m.get("known_good")
    if not kg:
        return []
    which, measures = ((f"Story {kg['story']} and every later story of the scope", "those stories")
                       if kg.get("continues") else (f"Story {kg['story']} only", "that story on its own"))
    return [f"**Partial rerun (diagnostic).** {which}, built on `{kg['from_run']}` at commit "
            f"`{kg['commit'][:SHORT_SHA]}` (its code when the story before ended). It measures {measures}, "
            "with no earlier mistakes carried in; not comparable with full runs."
            + (" The reference was built from an older spec, so the base's spec was brought up to this pack's version."
               if kg.get("spec_updated") else ""), ""]


def fmt(x, nd=1):
    return "—" if x is None else (f"{x:.{nd}f}" if isinstance(x, float) else str(x))


def totals(m: dict) -> dict:
    ss = list(m["stories"].values())
    last = ss[-1] if ss else {}
    acc = last.get("accept", {})
    return {
        "stories": len(ss),
        "agent_minutes": sum(s["agent"]["seconds"] for s in ss) / SECONDS_PER_MINUTE,
        "requests": sum(s["requests"].get("requests", 0) for s in ss),
        "prompt_tokens": sum(s["requests"].get("prompt_tokens", 0) for s in ss),
        "completion_tokens": sum(s["requests"].get("completion_tokens", 0) for s in ss),
        "stalled": sum(bool(s["agent"]["stalled"]) for s in ss),
        "partial": sum(s.get("status") == "PARTIAL" for s in ss),
        "gate_green": sum(bool(s["gate"].get("all_green")) for s in ss),
        "accept_final": f"{acc.get('passed', 0)}/{acc.get('total', 0)}",
        "loc": last.get("loc", {}).get("lines"),
    }


def conditions_cell(c: dict, start: dict | None = None) -> str:
    """start: the story's conditions_start. Its power mode is named when the record has one (records from 12 Dec 2026,
    macOS), so stories measured in Automatic and in High Power can be told apart."""
    # Re-derived from raw samples so runs recorded under the older "any non-nominal = degraded" rule read the same.
    bad = c.get("bad_samples", [])
    power = any(not b["ac"] or b["low_power"] for b in bad)
    n = c.get("samples") or 0
    share = sum(b["thermal"] not in ("nominal", "unmonitored") for b in bad) / n if n else 0.0
    fp = c.get("server_footprint_peak_gb")
    mode = (start or {}).get("power_mode")
    return (("DEGRADED (power) " if power else "") + f"throttled {share:.0%}"
            + (f", server peak {fp:.0f} GB" if fp else "") + (f", power mode {mode}" if mode else "")
            + (" SWAP-ABORT" if c.get("aborted_swap") else "") + (" MEMORY-ABORT" if c.get("aborted_memory") else ""))


def status_cell(s: dict) -> str:
    """DONE, PARTIAL (with its verdict where an older record holds one: the verdict is now worked out on the host at
    ingest), and whether the story was built on an earlier PARTIAL story."""
    st = s.get("status", "DONE")
    if st == "PARTIAL" and (s.get("verdict") or {}).get("verdict"):
        st += f" ({s['verdict']['verdict']})"
    if s.get("partial_base"):
        st += f", on partial {', '.join(map(str, s['partial_base']))}"
    return st


def partial_notes(m: dict) -> list[str]:
    """What happened to each PARTIAL story, and what later stories did on top of it."""
    out = []
    for sid, s in m["stories"].items():
        if s.get("status") == "PARTIAL":
            v = s.get("verdict") or {}
            skip = s.get("skip") or {}
            own = ((s.get("accept") or {}).get("by_story") or {}).get(f"{int(sid):02d}") or {}
            unverified = [r.get("n") for r in s.get("tasks") or [] if r.get("status") != progress.VERIFIED]
            implementation = [r.get("n") for r in s.get("tasks") or []
                              if r.get("status") != progress.VERIFIED and r.get("type") == progress.IMPLEMENTATION]
            verdict = f"Verdict **{v['verdict']}** (floor {v.get('heldout_floor')}): " if v.get("verdict") else ""
            out.append(f"- **Story {sid} PARTIAL**, ended by the operator ({skip.get('by', '?')}): {skip.get('reason', '')}. "
                       f"{verdict}gate {'green' if (s.get('gate') or {}).get('all_green') else 'red'}, "
                       f"tasks not verified {unverified or 'none'} "
                       f"(implementation: {implementation or 'none'}), "
                       f"held-out {own.get('passed')}/{own.get('total')}.")
        if s.get("partial_base"):
            changes = s.get("partial_heldout_changes") or {}
            fixed = {p: _count(c["fixed"]) for p, c in changes.items() if c.get("fixed")}
            regressed = {p: _count(c["regressed"]) for p, c in changes.items() if c.get("regressed")}
            stubs = s.get("stub_markers") or []
            onp = (s.get("accept") or {}).get("on_partial") or {}
            out.append(f"- Story {sid}, built on partial {', '.join(map(str, s['partial_base']))}: held-out tests on the "
                       f"partial base {onp.get('passed')}/{onp.get('total')}; partial story's tests fixed "
                       f"{sum(fixed.values())}, regressed {sum(regressed.values())}; "
                       f"{len(stubs)} stub-like lines added to src/.")
    return out


def _count(tests: list | int) -> int:
    """How many tests: the titles where the detail is, their count where it isn't (public metrics.json)."""
    return len(tests) if isinstance(tests, list) else int(tests)


def summary(run: Path) -> str:
    meta, m = load(run)
    t = totals(m)
    lines = [f"# Vidi run — {meta.get('combination', run.parent.parent.parent.name)}", "",
             f"Model `{meta.get('model_id')}`, scope `{meta.get('scope')}`, effort `{meta.get('reasoning_effort')}`, "
             f"client {meta.get('client', 'opencode')} {meta.get('client_version') or meta.get('opencode', '')}, "
             f"host {meta.get('host')}.", "",
             *known_good_note(m),
             *([history.render_per_story(run).rstrip(), ""] if history.render_per_story(run) else []),
             "| Story | Title | Status | Agent min | Requests | Prompt tok | Completion tok | TTFT med s | Decode tok/s med | Gate | Accept (cumulative) | Stalled | Resumes / nudges | Compactions | Max ctx | Conditions |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for sid, s in m["stories"].items():
        r, a = s["requests"], s["accept"]
        lines.append(
            f"| {sid} | {s['title']} | {status_cell(s)} | {s['agent']['seconds'] / SECONDS_PER_MINUTE:.1f} | {r.get('requests')} | "
            f"{r.get('prompt_tokens')} | {r.get('completion_tokens')} | {fmt(r.get('ttft_median_s'))} | "
            f"{fmt(r.get('decode_tok_s_median'))} | {'green' if s['gate'].get('all_green') else 'red'} | "
            f"{a.get('passed')}/{a.get('total')} | {'yes' if s['agent']['stalled'] else ''} | "
            f"{s['agent'].get('resumes', 0)} / {s['agent'].get('nudges', 0)}{' (ended in error)' if s['agent'].get('ended_in_error') else ''} | "
            f"{s['agent'].get('compactions', 0)} | {r.get('max_context', '—')} | "
            f"{conditions_cell(s.get('conditions', {}), s.get('conditions_start'))} |")
    lines += ["", f"**Totals:** {t['stories']} stories, {t['agent_minutes']:.0f} agent-minutes, "
              f"{t['requests']} requests, {t['prompt_tokens']:,} prompt / {t['completion_tokens']:,} completion tokens, "
              f"gate green {t['gate_green']}/{t['stories']}, final acceptance {t['accept_final']}, "
              f"stalled {t['stalled']}, partial {t['partial']}, {t['loc']} lines in src+tests."]
    notes = partial_notes(m)
    if notes:
        lines += ["", "### Stories ended early (PARTIAL) and what was built on them", "", *notes]
    degraded = [sid for sid, s in m["stories"].items() if conditions_cell(s.get("conditions", {})).startswith("DEGRADED")]
    if degraded:
        lines.append(f"\n> Stories {', '.join(degraded)} ran partly on battery or in Low Power Mode. "
                     "Their timings are not comparable; re-run them.")
    bands: dict[str, list[float]] = {}
    for s in m["stories"].values():
        for band, b in s["requests"].get("decode_by_context", {}).items():
            bands.setdefault(band, []).extend([b["decode_tok_s_median"]] * b["requests"])
    if bands:
        lines += ["", "### Decode tok/s by context (server log, all stories)", "",
                  "| Context | Requests | Decode tok/s (request-weighted median of per-story medians) |", "|---|---|---|"]
        for band, xs in bands.items():
            xs = sorted(x for x in xs if x is not None)
            lines.append(f"| {band} | {len(xs)} | {fmt(xs[len(xs) // 2] if xs else None)} |")
    missing = sum(s["requests"].get("usage_missing", 0) for s in m["stories"].values())
    if missing:
        lines.append(f"\n> {missing} requests returned no `usage`; token totals are a lower bound.")
    lines += ["", history.render(run).rstrip()]
    return "\n".join(lines) + "\n"


def compare(runs: list[Path]) -> str:
    rows = ["| Combination | Stories | Agent min | Requests | Completion tok | Gate green | Final accept | Stalled | LOC |",
            "|---|---|---|---|---|---|---|---|---|"]
    for run in runs:
        meta, m = load(run)
        t = totals(m)
        rows.append(f"| {meta.get('combination', run)} | {t['stories']} | {t['agent_minutes']:.0f} | {t['requests']} | "
                    f"{t['completion_tokens']:,} | {t['gate_green']}/{t['stories']} | {t['accept_final']} | {t['stalled']} | {t['loc']} |")
    return "\n".join(rows) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("runs", nargs="+", type=Path)
    ap.add_argument("--compare", action="store_true")
    a = ap.parse_args()
    if a.compare:
        print(compare(a.runs))
        return
    for run in a.runs:
        print(write_summary(run))


def write_summary(run: Path) -> str:
    """summary.md without held-out titles or errors, and the full report beside it (git-ignored). Returns the full one."""
    text = summary(run)
    (run / publicise.SUMMARY_DETAIL).write_text(text)
    (run / "summary.md").write_text(publicise.redact_markdown(text))
    return text


if __name__ == "__main__":
    main()
