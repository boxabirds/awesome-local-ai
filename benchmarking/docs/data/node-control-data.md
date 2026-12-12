# Node control data: schemas, files and rules

Documented from `main` at commit `0c8a7c95c`. The JSON schemas below are written for this page from the Rust types; the
code does not ship or check schema files.

Companion pages: [node](../components/node.md), [CLI](../components/dbench-cli.md), [repair](../repair/node.md).

## Names

`tools/dbench/src/ids.rs`.

| Kind | Rule |
|---|---|
| id (job id, run id, install id, scope, `PROFILE`) | 1 to 64 of `A-Z a-z 0-9 . _ -`, not only dots. |
| pack path | At most 256 characters; ids joined by `/`; no leading or trailing `/`. |
| run folder path (`from_run`, `run=`) | The same rule, at most 512 characters. |

## Job spec

`job.rs` `JobSpec`. Unknown fields are refused.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "JobSpec",
  "type": "object",
  "additionalProperties": false,
  "required": ["pack", "run_id", "client", "record"],
  "properties": {
    "install_id":  { "type": "string", "description": "Either this or combination" },
    "combination": { "type": ["string", "null"], "description": "Input only; resolved to install_id and not stored" },
    "pack":        { "type": "string", "maxLength": 256 },
    "scope":       { "type": ["string", "null"] },
    "stories":     { "type": ["array", "null"], "minItems": 1, "items": { "type": "integer", "minimum": 1 } },
    "run_id":      { "type": "string", "maxLength": 64 },
    "client":      { "enum": ["pi", "opencode", "claude"] },
    "record":      { "type": "boolean" },
    "server_env":  {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "GPU_BACKEND":      { "enum": ["vulkan", "rocm"] },
        "SPEC_MTP":         { "enum": ["0", "1"] },
        "SPEC_DRAFT_N_MAX": { "type": "string", "description": "integer 1..16" },
        "SPEC_DRAFT_P_MIN": { "type": "string", "description": "digits and dot, 0..1" },
        "PROFILE":          { "type": "string", "description": "an id" }
      }
    },
    "from_run":   { "type": ["string", "null"], "maxLength": 512 },
    "from_story": { "type": ["integer", "null"], "minimum": 1 }
  }
}
```

Cross-field rules (`JobSpec::validate`):

- exactly one of a non-empty `install_id` or `combination`;
- `from_run` needs `stories` or `from_story`;
- `from_story` needs `from_run` and excludes `stories`.

Identity: two submits of one job id are the same job when the specs are equal after `combination` is resolved. Absent and
empty `server_env` are equal.

## Submit body

The job spec fields, plus two optional members that are removed before the spec is parsed.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Submit body extras",
  "type": "object",
  "properties": {
    "inputs": {
      "type": "object",
      "additionalProperties": false,
      "required": ["code_bundle", "metrics"],
      "properties": {
        "code_bundle": { "type": "string", "contentEncoding": "base64" },
        "metrics":     { "type": "string", "description": "text of the reference run's metrics.json" }
      }
    },
    "invalid_runs": { "type": "array", "items": { "type": "string" } }
  }
}
```

`inputs` is required when `from_run` is set and refused otherwise. Decoded bundle plus metrics text must be at most
32 MiB.

## Job record

`<dbench-home>/jobs/<id>.json`, pretty-printed (`job.rs` `Job`, `store.rs`). The API returns the same object plus
`progress`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Job",
  "type": "object",
  "required": ["id", "spec", "state", "attempt", "submitted_at", "updated_at"],
  "properties": {
    "id":               { "type": "string" },
    "spec":             { "$comment": "JobSpec, above" },
    "state":            { "$ref": "#/$defs/state" },
    "attempt":          { "type": "integer", "minimum": 0 },
    "submitted_at":     { "type": "integer", "description": "Unix seconds" },
    "seq":              { "type": "integer", "default": 0, "description": "submit order on this node" },
    "updated_at":       { "type": "integer" },
    "cancel_requested": { "type": "boolean", "default": false },
    "cancel_reason":    { "type": "string" },
    "last_pull": {
      "type": "object",
      "required": ["at", "ok", "detail"],
      "properties": { "at": { "type": "integer" }, "ok": { "type": "boolean" }, "detail": { "type": "string" } }
    },
    "harness": {
      "oneOf": [
        { "type": "object", "required": ["kind", "tag", "commit"],
          "properties": { "kind": { "const": "release" }, "tag": { "type": "string" }, "commit": { "type": "string" } } },
        { "type": "object", "required": ["kind"], "properties": { "kind": { "const": "unreleased" } } }
      ]
    },
    "history": {
      "type": "array",
      "items": { "type": "object", "required": ["at", "text"],
                 "properties": { "at": { "type": "integer" }, "text": { "type": "string" } } }
    },
    "last_failure": {
      "type": "object",
      "required": ["signature", "stories"],
      "properties": { "signature": { "type": "string" }, "stories": { "type": "integer" } }
    }
  },
  "$defs": {
    "state": {
      "oneOf": [
        { "type": "object", "required": ["status"], "properties": { "status": { "const": "queued" } } },
        { "type": "object", "required": ["status", "pid", "pgid", "attempt", "started_at"],
          "properties": { "status": { "const": "running" }, "pid": { "type": "integer" }, "pgid": { "type": "integer" },
                          "attempt": { "type": "integer" }, "started_at": { "type": "integer" },
                          "boot_time": { "type": "integer" } } },
        { "type": "object", "required": ["status", "exit_code"],
          "properties": { "status": { "const": "done" }, "exit_code": { "type": "integer" } } },
        { "type": "object", "required": ["status", "reason"],
          "properties": { "status": { "const": "failed" }, "reason": { "type": "string" },
                          "exit_code": { "type": ["integer", "null"] } } },
        { "type": "object", "required": ["status"], "properties": { "status": { "const": "cancelled" } } }
      ]
    }
  }
}
```

Example with placeholders:

```json
{
  "id": "<job-id>",
  "spec": { "install_id": "<install-id>", "pack": "benchmarks/vidi", "run_id": "<run-id>", "client": "pi", "record": true },
  "state": { "status": "queued" },
  "attempt": 1,
  "submitted_at": 1790000000,
  "seq": 7,
  "updated_at": 1790000100,
  "cancel_requested": false,
  "history": [ { "at": 1790000100, "text": "harness exited 1 on attempt 1; restarting" } ],
  "last_failure": { "signature": "exit 1: <last meaningful line>", "stories": 0 }
}
```

## State rules

| From | To | Cause |
|---|---|---|
| (none) | `queued` | submit |
| `queued` | `running` | runner spawned the harness |
| `queued` | `cancelled` | cancel |
| `queued` | `failed` | preparation failed |
| `running` | `done` | exit 0 |
| `running` | `cancelled` | cancel asked, harness gone |
| `running` | `queued` | restart, machine unfit, adopted harness ended, or recovery requeue |
| `running` | `failed` | exit 3, repeated failure, restarts used, or recovery with restarts used |

By design `done`, `failed` and `cancelled` never change state again. Two narrow races can break this
([node.md](../components/node.md#concurrency-and-failure-handling)). A `cancelled` job without a reason can gain one.

## Restart and failure-signature rules

The full order is in [node.md](../components/node.md#when-the-harness-exits). In short:

| Exit | Restart | Counts as attempt |
|---|---|---|
| 0 | no | yes |
| 3 | no | yes |
| 75 | after 300 s, any number of times | no |
| repeat of the last signature, no new story | no | yes |
| other, `attempt <= max_restarts` | after 30 s | yes |
| other, `attempt > max_restarts` | no | yes |

`last_failure` = `{signature, stories}`. Signature: `exit <code>: <normalised last meaningful line>`.

To compare two signatures by hand, apply the placeholders in
[the signature rules](../components/node.md#failure-signature).

## Queue order

- Held in memory only (`Inner.queue`). `GET /v1/node` (field `queue`) reports it.
- Submit: back. Requeue: front. `move`: front or before a named job.
- At start: jobs requeued by recovery, then jobs already queued; each group sorted by `(submitted_at, seq, id)`.
  Adopted jobs join the front when they end.

## Hold file

`<dbench-home>/hold.json`. Present means held.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Hold",
  "type": "object",
  "required": ["reason", "by", "at"],
  "properties": {
    "reason": { "type": "string" },
    "by":     { "type": "string", "description": "caller's address" },
    "at":     { "type": "integer", "description": "Unix seconds" }
  }
}
```

A file that does not parse is reported as reason `hold.json could not be read; release to clear it`, `by: "dbench"`,
`at: 0`.

## Request bodies

| Route | Body | Unknown fields |
|---|---|---|
| `POST /v1/hold` | `{"reason": string}` | refused as a missing reason (400) |
| `POST /v1/jobs/{id}/cancel` | `{"reason": string}` | refused as a missing reason (400) |
| `POST /v1/jobs/{id}/move` | `{"before": string or null}` | treated as an empty body: front |
| `POST /v1/jobs/{id}/skip-story` | `{"story": integer, "reason": string}` | refused (422) |

## Skip-story file

`<run folder>/control/skip-story.json`, one line, written atomically by the node (`control.rs`), read by the harness.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "SkipStory",
  "type": "object",
  "required": ["story", "reason", "by", "at"],
  "properties": {
    "story":  { "type": "integer" },
    "reason": { "type": "string" },
    "by":     { "type": "string", "description": "caller's address; the harness records only 'operator'" },
    "at":     { "type": "integer" }
  }
}
```

| File after the harness acts | Meaning |
|---|---|
| `control/skip-story-<N>.applied.json` | Applied. Story N is `PARTIAL`. |
| `control/skip-story-<N>.too-late.json` | The agent finished first. Story N is `DONE`. |
| `control/skip-story.json` still there | Not picked up, or it names another story. A new request replaces it. |

## Node report

`GET /v1/node` (`node.rs` `NodeInfo`).

| Field | Type | Meaning |
|---|---|---|
| `hostname`, `os`, `arch` | string | |
| `cpus` | integer | |
| `total_ram_bytes` | integer or null | |
| `cpu_brand` | string or null | |
| `gpus` | list of `{name, memory_mib, unified}` | |
| `combinations` | list of `{install_id, combination, backend}` | From every `install.env`. |
| `tools` | map tool to version line or null | `node`, `pi`, `git`, `uv`. |
| `dbench_version` | string | |
| `repo_head` | string or null | |
| `current_job` | string or null | Preparing, running or adopted. |
| `hold` | Hold, absent when not held | |
| `queue` | list of job ids | Run order. |

## Progress

Added to each job view (`progress.rs`). Not stored.

| Field | Meaning |
|---|---|
| `combination`, `run_dir` | Where dbench looked. Null when `install.env` could not be used. |
| `current_story` | Trimmed text of `current_story`; empty between stories. |
| `stories` | From `progress.json`, else finished stories from `metrics.json`. |
| `stories_updated_at` | `updated_at` of `progress.json`; absent without that file. |
| `log_tail` | Last 20 log lines. |
| `error` | Why something could not be read. |

Story fields: `id` (string), `title`, `passed`, `total`, `status` (`pending`, `waiting`, `running`, `DONE`, `PARTIAL`;
any other text is passed through as written), `ended_by`,
`reason`, `verdict`, `partial_base`, `started_at`, `ended_at`, `agent_minutes`, `calls`, `output_tokens`, `compactions`,
`last_commit_at`, `last_task_change_at`, `accept {passed,total}`, `tasks`
(`n`, `title`, `type`, `implements`, `tcs`, `status`, `found`, `total`), `baselines`
(`source`, `agent_minutes`, `calls`, `output_tokens`, `status`), `recent_activity`.

Files read from the run folder: `current_story`, `metrics.json`, `progress.json`. The harness contract for
`progress.json` is `benchmarks/spec-bench/harness/CONTROL.md`.

## Events

`events.rs`. Each has `line` (1-based in the job log), `story` (or null) and `kind`.

| `kind` | Extra fields | Log line it comes from |
|---|---|---|
| `story_start` | `title` | `[story N] <title> — agent starting` |
| `story_continue` | `session` | `[story N] continuing the agent's own session <id> ...` |
| `agent_done` | `seconds` | `[story N] agent done in <s>s; ...` |
| `recorded` | `commit`, `pushed` | `[story N] recorded: commit <c> pushed=<bool>` |
| `scored` | `green`, `passed`, `total`, `stalled`, `degraded` | `[story N] ... gate green=<b> accept P/T stalled=<b> [DEGRADED]` |
| `agent_error` | `message` | `agent error: <message>` |
| `nudge` | `n` | `agent stopped before the story was finished — message N ...` (older wording also read) |
| `hang_interrupt` | `silent_s` | `... interrupted a tool call silent for Ns ...` or `tool call silent N min — interrupted ...` |
| `crash` | `exception` | `Traceback (most recent call last):` and the line that ends it |

## The dbench home folder

Default `~/.dbench`. The folder itself and `jobs` are set to `0700` at each start.

| Path | Writer | Content | Safe to delete? |
|---|---|---|---|
| `token` | server, first start | 64 hex characters, `0600` | Yes, then restart; every client needs the new one. |
| `hold.json` | server | Hold | Use `dbench release` instead. |
| `node-id` | server, first change-feed request | 16 hex characters | No: the collector's cursor is refused and it takes a full look. See [collector.md](../components/collector.md). |
| `.node-id.partial` | server | Temporary | Yes, if left behind. |
| `jobs/<id>.json` | server | Job record | No: the job is forgotten at the next start. |
| `jobs/<id>.log` | server and harness | Job log, append only | Loses history and events. |
| `jobs/<id>.inputs/code.bundle` | server at submit | Partial rerun code | Not while the job can still run. |
| `jobs/<id>.inputs/metrics.json` | server at submit | Partial rerun record | Not while the job can still run. |
| `jobs/<id>.inputs/invalid-runs.json` | server at submit | JSON list of run ids | Not while the job can still run. |
| `jobs/.<name>.<pid>.tmp`, `.hold.json.<pid>.tmp` | server | Atomic-write temporary | Yes, if left behind. |
| `releases/<tag>/` | server | Harness release, read-only, with `RELEASE.json` | Only when no unfinished job uses it and its tag exists. Needs `chmod -R u+w` first. |
| `releases/.<tag>.partial`, `releases/.<tag>.tar` | server | Interrupted materialise | Yes; removed at the next prune. |
| `dbench.log` | launchd | Server output on macOS | Can be truncated. Never rotated. |
| `collect.log` | launchd | Collector output on the Mac set up by `ops/dbench/install.sh` | See [collector.md](../components/collector.md). |
| `claude-oauth-token` | the operator | Read by the harness for the `claude` client, `0600`; path can be changed with `CLAUDE_BENCH_TOKEN_FILE` | No. |
| `tools/bin/dbench`, `dbench.before-<id>` | rollout | The binary and old copies on Linux nodes | Keep at least one old copy. |
| other folders | node setup | Some nodes keep their checkout and tools here (a setup choice, not made by dbench) | No. |

Job files are never removed by dbench.

### `RELEASE.json`

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Release manifest",
  "type": "object",
  "required": ["tag", "commit", "commit_short"],
  "properties": {
    "tag":          { "type": "string", "pattern": "^harness-v[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+$" },
    "commit":       { "type": "string" },
    "commit_short": { "type": "string" }
  }
}
```

### Job log

Text. Harness output and dbench lines in one file. dbench lines are `[dbench <YYYY-MM-DDTHH:MM:SSZ>] <message>`.

| Message starts | Meaning |
|---|---|
| `submitted by` | Job created. |
| `git pull --ff-only:` | `ok` or `FAILED (running anyway): ...` |
| `fetching release tags FAILED` | Local tags used. |
| `harness release` / `harness:` | Which harness. |
| `pruned release` | Folder removed. |
| `attempt N: bash` | Start of an attempt. |
| `harness exited` | Exit and what follows. |
| `machine unfit (exit 75)` | Waiting. |
| `failed:` | Preparation failure. |
| `stopping processes the harness left running` | Leftovers. |
| `still running after SIGTERM; SIGKILL` (after a count) | Leftovers forced. |
| `cancelled while queued by`, `cancel requested by`, `cancel: SIGTERM` | Cancel. |
| `skip-story N requested by` | Skip. |
| `node held by` | Hold placed while this job was current. |
| `moved ` | Queue move. |
| `server restarted; adopted`, `adopted harness ended` | Recovery. |
| `reason given after the cancel` | Late cancel reason. |
| `wait failed` | The exit could not be read. |

## Outside the dbench home

| Path | Writer | Node's use |
|---|---|---|
| `<share-dir>/<install-id>/install.env` | combination installer or `benchmarks/reference/install-stack.sh` | Reads `INSTALL_ID`, `COMBINATION`, `BACKEND`, `RUN_BASE`. |
| `<repo>/combinations/<combination>/config.sh` | repository | Reads `INSTALL_ID` at submit. |
| run folder | harness | Reads status; writes only `control/skip-story.json`. |
| `<bench home>` (default `~/.vidi-bench`) | harness | Egress logs served to the collector; work folders. |

`install.env` and `config.sh` are read as `KEY=value` or `KEY="value"` lines; comments are ignored
(`progress::parse_env`).

## nodes.toml

`~/.config/dbench/nodes.toml` on each client (`client.rs`). It holds tokens: keep it private and out of git.

```toml
[nodes.<node-name>]
url = "http://<node-address>:7717"   # required; a trailing slash is removed
token = "<contents of <dbench-home>/token on that node>"

[nodes.<other-node-name>]
url = "http://<other-node-address>:7717"
token = "<token>"

# only on the collector host
[collect]
store = "<state>/collected"
db = "<state>/insights/conversations.db"
repo = "<checkout>"
api = "<bind-address>:7761"   # or "none"
reference = "<state>/reference"
```

| Key | Required | Meaning |
|---|---|---|
| `nodes.<name>.url` | yes | Base URL. |
| `nodes.<name>.token` | no | Sent as the bearer token. Without it every route but health gives 401. |
| `collect.store` | for the collector | The lake. Its parent is the state folder `submit` uses. |
| `collect.db`, `collect.repo`, `collect.api`, `collect.reference` | collector | See [collector.md](../components/collector.md). |

A misspelt key inside a table is ignored without a message, so a misspelt `token` shows up as 401.

Use the ssh host name of the node as `<node-name>` if `ops/dbench/rollout.sh` is to reach it.
