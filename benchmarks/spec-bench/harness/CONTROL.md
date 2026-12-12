# Harness ↔ dbench contract: live progress and operator control

`drive.py` and `dbench serve` share two things through the run directory
(`combinations/<COMBINATION>/benchmarks/vidi/<run-id>/`). Neither is committed
(`.gitignore` in the run dir).

## `progress.json`: live story and task status (harness writes, dbench reads)

Rewritten atomically (temp file + rename) by the harness. It is updated when a
story starts or ends, and about once a minute while a story runs, whenever the
workspace's HEAD or working tree changed. dbench returns it in its status view
(`GET /v1/jobs/{id}` → `progress.stories`; `dbench status <node> <job>`).

```json
{
  "updated_at": 1790302781.2,
  "scope": "canvas",
  "stories": [
    {
      "id": 3,
      "title": "See other people's edits appear live on the same board",
      "status": "running",
      "ended_by": null,
      "reason": null,
      "partial_base": [],
      "started_at": 1790291590.0,
      "ended_at": null,
      "agent_minutes": 187.4,
      "calls": 572,
      "output_tokens": 526585,
      "compactions": 8,
      "last_commit_at": 1790299920.0,
      "last_task_change_at": 1790299920.0,
      "accept": {"passed": 5, "total": 7},
      "tasks": [
        {"n": 8, "title": "E2E live collaboration with multiple browser contexts (TC-22 to TC-28)",
         "type": "test:e2e", "implements": ["sync.client"], "tcs": ["TC-22", "TC-23"],
         "status": "written", "found": 7, "total": 7}
      ],
      "recent_activity": ["bash: npx playwright test --config=playwright.nightly.config.ts …"]
    }
  ]
}
```

- `status` is `pending` | `waiting` | `running` | `DONE` | `PARTIAL`. DONE means the agent
  finished the story by itself; PARTIAL means it was ended early (`ended_by: "operator"`).
- `waiting`: the story has not started because the machine is not fit to measure (on battery, Low Power Mode, or
  not at nominal thermals). `waiting_for` says which and the wait's limit (`"Low Power Mode is on (at most 1800 s)"`),
  and `recent_activity` holds the same sentence, which `dbench status <node> <job>` prints under the story. The file
  is rewritten each time the reason changes. When the machine is fit the story becomes `running` and `waiting_for`
  goes; at the limit (`drive.CONDITION_WAIT_LIMIT_S`) the run fails and the row is left as it was.
- The verdict on a PARTIAL story (`green` | `amber` | `red`) is not in this file: the host works it out at ingest,
  against every run that finished the story before it ended, and keeps it in the warehouse's `verdicts` table.
  Records from before 4 Nov 2026 still carry the verdict their machine made. `partial_base` lists the earlier PARTIAL stories this story was built on.
- Task `status` is `not-started` | `written` | `committed` | `verified` (see `progress.py`).
- Times are Unix seconds. Readers compute ages (e.g. "last commit 1h47m ago") at display time.
- Any field may be null or missing; readers must tolerate that.

## `control/skip-story.json`: end the running story (dbench writes, harness reads)

```json
{"story": 3, "reason": "3h, no commit for 107 min: e2e/WebKit flake triage", "by": "192.0.2.10", "at": 1790303000}
```

- dbench writes it atomically only if the job is running and `story` equals the
  run's `current_story`; otherwise it refuses (409). An existing, unapplied
  `skip-story.json` is replaced.
- `by` is the caller's address and stays in this git-ignored file: the harness records the story as ended by
  `"operator"` (`drive.OPERATOR`), since metrics.json, interventions.md and summary.md are public.
- The harness checks it every few seconds while a story runs, and once before a
  story's agent starts, so a skip can be placed before a restart. When `story`
  matches the running story, it stops the agent (no resume, no nudge), finishes
  the story as PARTIAL, and renames the file to `control/skip-story-<N>.applied.json`.
  A file for any other story is ignored and left in place.
- The harness always goes on to the next story, if there is one.
