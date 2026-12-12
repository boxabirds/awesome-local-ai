# spec-bench telemetry

What the harness records about every run and story, where it lands, and where it comes from. The
aim is to be able to say *why* a story took as long as it did (model, tools, compaction, the
machine) and not only *how long*.

Keep this file current: [`harness/test_telemetry_doc.py`](harness/test_telemetry_doc.py) fails when
the harness records a field this file does not name. Update the coverage table when a machine starts
or stops producing something.

## Where it lands

Everything is under the run directory,
`combinations/<COMBINATION>/benchmarks/<pack>/<run-id>/` (or `<RUN_BASE>/<run-id>/` for a reference
stack).

Published means pushed to git after each story. **Collected** means it stays on the machine and `dbench collect`
pulls it from there into the lake (`<private repo>/state/collected/<node>/<run path>/`, a byte-for-byte copy with
`collection.json` beside it saying what was collected and whether the run is complete), from which the ingest
builds the conversation database (`tools/dbench/README.md`, "Collecting what git does not carry"). A collected
file still being appended to is read up to its last complete line.

| File | Published | What |
|---|---|---|
| `run.json` | yes | the run's configuration, written at each start (the previous one is kept in `run-history.jsonl`) |
| `metrics.json` | yes | one record per story (the fields below) |
| `run-history.jsonl` | yes | every earlier `run.json`, one line per start: run.sh appends the old one before it writes the new, so a restart never loses what an earlier start ran (`provenance.py` reads it) |
| `run-status.json` | yes | the run's current state, and `host`: the machine's hardware (`host-desc.sh`), never its hostname |
| `progress.json`, `current_story`, `control/` | no (git-ignored); `progress.json` collected | live state of the current story, for dbench and watchers |
| `summary.md` | yes | the report (`report.py`), ending with *How it happened* (`history.py`): each story's commits and source files changed, how many of an earlier story's held-out tests each story broke or fixed (counts only; the tests and their errors are in the git-ignored `summary-detail.md`), and *Interruptions and dead time*: every machine freeze, harness crash or restart inside a story, how long it was down, the cause logged in `interventions.md`, and each story's active agent time across all its attempts |
| `workspace-git-log.txt` | yes | the agent's commit history |
| `stories/NN/prompt.md`, `base-commit` | yes | what the agent was given, and from which commit |
| `stories/NN/agent-events.compact.jsonl.gz` | yes | the agent's session, lossless: every event line exactly as the agent wrote it, home paths redacted, nothing cut; only the stream deltas (`message_update`, `tool_execution_update`) are dropped, except the first `message_update` of each model call, whose arrival is when prefill ended (`accounting.py` times prefill and decode by it), and the last delta before a new agent process or the log's end, kept as a stamp (`_rx`, `type`, `toolCallId`; no payload): when a process that died mid-call was last heard from, which is where the accounting ends the call, so the compact log gives the record's figures (from the harness release after 3 Oct 2026; gufo05-r1 story 3's log was rebuilt from the machine's full log for it). A restarted story's log also holds a `harness_attempt` line where each restart began (`attempt`, `harness_commit`, `pack_version`). About 1/40 of the full log (a 30.9 MB story: 0.7 MB). Its own size cap is 50 MB (GitHub warns over 50 MB and refuses over 100 MB); past it strings are cut and a first `harness_log_cut` line says so. Logs committed before 30 Sep 2026 cut strings at 2,000 characters (down to 80 over 512 KB) and have no deltas: `backfill_timing.py` rebuilds them from the full log where the machine kept it |
| `stories/NN/agent-events.jsonl` | no (git-ignored); collected | the full session as pi streamed it, each line stamped `_rx` on arrival |
| `stories/NN/conditions.jsonl` | no (git-ignored); collected | every reading of the machine while the story ran, one JSON line per tick (every `CONDITION_POLL_S`): `t`, `ac`, `low_power`, `power_mode` (from the harness release after 12 Dec 2026; null on Linux), `thermal`, `swap_gb`, `free_pct`, `footprint_gb`, `footprint_peak_gb`, `gpu` (the GPU sample, or null). `conditions` in `metrics.json` is this series summarised; runs started before the harness release of 3 Oct 2026 have only the summary and, from 9 Oct 2026, `host` (what the machine itself was doing, below; null where it could not be read) |
| `stories/NN/gate.json` | yes | the agent's own checks |
| `stories/NN/accept-summary.json` (and `accept-final-summary.json`) | yes | the held-out result's counts: passed, total, per story, fallbacks, fault; never a test, its title or its output |
| `stories/NN/accept.json`, `accept-report.json`, `screenshots/`, `artifacts/`, `scoring-N/`; `accept-final.json`; `AUDIT.md`, `audit.jsonl`; `heldout-detail.json`, `summary-detail.md` | **no, never** (git-ignored; `publicise.py`) | the held-out suite's detail. Kept on the machine and copied to the private repo under `runs/<run path>/`; tools that need it read it there (`heldout.find`). The harness refuses any commit whose files carry a held-out test title |
| `finalize.json` | yes | the end of the run (`finalize.py`): its bundle and its score of record, or why there is none (below) |
| `workspace.bundle` | yes | the workspace's whole git history, from which every story's code is re-scored and reviewed |
| `rescore/<version>/rescore.json`, `per-story.md`, `stories/NN/accept-summary.json` | yes | a re-score under suite `<version>` (`rescore.py`; below); its `stories/NN/accept.json` and `scoring-N/` are held-out detail, private like the live ones |
| `rescore-spoiled/<version>-<UTC time>/` | yes (its detail private, as above) | a re-score that was not recorded: the machine spoiled it, the live-vs-record guard flagged it, or the run went on after it (it scored an earlier checkpoint); `set-aside.json` says why (`reason`, `at`). The next finalize, or the sweep, re-scores |
| `base/accept-summary.json` | yes, partial reruns only | the held-out suite's counts on the base before the agent starts, so the story's regressions and repairs are measured |
| `server.log` | no (`*.log` is ignored); collected | the model server's own log, appended across restarts, each start after a `=== server start <epoch> ===` marker |
| `proxy.log` | no; collected | the metering proxy's log, only with `run.sh --meter` |
| `<VIDI_BENCH_HOME>/egress/<work id>.jsonl` | no; collected as `egress.jsonl` | the agent's egress log (the sandbox's allow-listed network), named by `work_dir.txt`'s basename; absent for runs before 1 Oct 2026 |
| `~/.mtplx/logs/request-log-<port>.jsonl` | no; not collected | MTPLX's request log is per port and shared across runs, so nothing in the run directory names it |
| `requests.jsonl` | yes, if present | per-request figures from the Python metering proxy; only with `run.sh --meter` (off by default; it adds a hop) |

dbench keeps its own job log and events (`story_start`, `agent_done`, `scored`, `crash`), attempts,
pull records and failure reasons in `~/.dbench/jobs/` on the node (`dbench status`, `dbench logs`).

## Per run: `run.json`

`install_id`, `combination`, `model_id`, `pack`, `scope`, `backend`, `backend_version`,
`mtplx_memory_limit_bytes` (MTPLX only), `client`, `client_version`, `reasoning_effort` (what the
harness passed to the server launcher; a server without server-side effort, such as mlx-serve, ignores
it), `client_thinking` (the effort pi itself sends with each request, empty when it sends none),
`known_good_from` (a partial rerun's reference run, empty for a full run), `context_limit`, `output_limit`, `compact_at` (the client's compaction threshold), `metered`
(whether the Python proxy was on), `host` (CPU, RAM, GPU), `harness_commit`, `harness_release`, `pack_version`,
`started_at`, `sandbox`, `identity`, `engine_settings`.

`sandbox` is what the run's agent ran in ([`harness/sandbox.py`](harness/sandbox.py), [`tools/agent-sandbox`](../../tools/agent-sandbox/README.md)):
`mode` (`enforced`: every agent session ran in agent-sandbox, deny by default; `permissive`: no sandbox at all,
`SPEC_BENCH_SANDBOX=permissive`, which only the harness's own tests may use: such a run cannot record, and the
publishing step refuses it), and for an enforced run `version` (agent-sandbox's), `platform` (`macos-aarch64`,
`linux-x86_64`) and `policy_hash` (SHA-256 of the policy it enforces: the Seatbelt profile or the bubblewrap command
line of an empty run, and the preset hosts), so that runs can be compared and a run that did not use it is told apart.
The monitor's faults feed names such a run (`sandbox_not_enforced`); no page shows it. Records from before the agent ran in
a sandbox (before 1 Oct 2026) have no `sandbox`: they ran with the whole machine visible and a list of paths hidden.
What the agent sees in a sandboxed run: its own run directory at `/w` on Linux (a short neutral directory,
`~/.w/<id>`, on macOS, which cannot remap a path), `spec/` read-only, a private `/tmp`, a home of its own, an environment
that is an allow-list (`sandbox.ENV_ALLOWED`), the npm registry and Playwright's CDN (and Claude Code's API host) through an
allow-listing proxy whose log is `<bench home>/egress/<id>.jsonl` (local only, never published), and a block of ports of its own
(`AGENT_PORT_FIRST`, `AGENT_PORT_LAST`).

`harness_commit` and `harness_release` name the harness code this start ran ([`harness/roots.py`](harness/roots.py)).
A benchmark node runs the harness of the latest release: dbench materialises the newest `harness-vYYYY.MM.DD.n` tag
on main as a directory of its own and runs it with `SPEC_BENCH_RESULTS_ROOT` naming the node's checkout, where the
run is written, committed and pushed. `harness_release` is then that tag and `harness_commit` the commit it tags.
Run from a checkout (a developer's `run.sh`, or a node started with `--allow-unreleased` before any release exists),
`harness_release` is null and `harness_commit` is the checkout's HEAD, which may never have passed the release checks.
Run records from before 1 Oct 2026 have no `harness_release`: all of them ran from a checkout.

`identity` is what the start actually ran, from [`harness/identity.py`](harness/identity.py), so runs can
be compared as variations over time: `backend`; `install_manifest` (every setting in the install's
`install.env`: engine settings, sampling, draft method and depth, model file names, pinned images and
versions); `server_command` (the engine's own command line, `$HOME` written as `~` and keys masked: when
the port's listener is a container's network helper (Podman's pasta, slirp4netns, rootlessport, conmon;
docker-proxy), the process inside that container, from `podman inspect` / `docker inspect` of the
launcher's `<install id>-<port>` container, else the container publishing the port; null when neither
is found); `engine_version` (what the engine prints for `--version`: inside its container for gufo, of
`mtplx` rather than the Python interpreter MTPLX's server runs in, e.g. llama.cpp's commit);
`listener_command` (the host process on the port when it isn't the engine, e.g. pasta; else null);
`container` (`runtime`, `name`, `image` of the engine's container; else null);
`model_files` (per model file: `role`, `name`, `bytes`, and the Hugging Face `revision` and `sha256`
saved when it was downloaded, or a pinned directory's verified revision); `drivers` (NVIDIA driver,
Linux kernel); `os`. Anything it can't find is null; it never stops a run. Runs before 29 Sep 2026 have
no `identity`. Runs before 30 Sep 2026 have gufo's `server_command` and `engine_version` as pasta's
(Podman's network helper), not gufo's, and MTPLX's `engine_version` as its Python interpreter's.

`engine_settings` is what the engine actually applies, read from `identity.server_command` by
[`harness/engine_settings.py`](harness/engine_settings.py) (llama.cpp, gufo, mlx-serve, MTPLX, Strata; any other
backend, a cloud one, or a command line that isn't the engine's own process gets every setting
`unknown` with the reason). `engine` and `engine_version`, then one entry per setting:
`thinking_mode` (the chat template's thinking mode: `on`/`off`), `thinking_budget` (tokens),
`context_size`, `kv_cache_type` (`{k, v}` on llama.cpp), `speculative` (`method`, and where set
`draft_max`, `p_min`, `draft_quantisation`, `depth`), `temperature`, `top_p`, `top_k`, `min_p`,
`quantisation` (from the model file's name). Each entry is `{value, source, evidence}`; `source` is one
of `command line`, `model file name`, `model config` (a file the engine loads: mlx-serve's served `generation_config.json`, Strata's run configuration and its shared-settings file, where its settings are and not on a command line),
`client`, `engine startup` (the engine printed it as it loaded; for what a setting resolved to at run time,
such as the size an `auto` cache actually took), `not set` (nothing sets it; the value is `not set` and the
evidence says what applies then), or `unknown` (the value is `unknown` and the evidence says why). No value
is inferred from an engine's defaults.

A field only one engine has is recorded only for that engine, rather than as `not set` everywhere.
`expert_cache` (Strata only) is the hot-expert cache the engine settled on, read from its server log:
`requested` (what `--expert-cache` asked for, usually `auto`), `experts` (how many it held) and `vram_gib`
(how much VRAM they took). With `auto` the size is chosen from the VRAM that is free, so it is a fact of
the run and not a setting: two runs of one combination can differ, and a run with a smaller cache decodes
more slowly. Without the server log for that start it is `unknown`, never a guess.
`engine_build` (qwen4_fast only) is which of its image's builds of the engine served the run: `release`
(the project's own binary), `src` (the same source compiled in the image build), `cache` or `cachealign`
(that source with a prompt-cache patch; `lib/runtime/qwen4_fast/Dockerfile`). It is read from `--build` on
the container's command line, so its `source` is `command line`; without that flag it is `unknown`, because
the container's environment chose the build and the record does not hold it. For this engine `quantisation`
is the packed model's track (`--track`), and the sampling settings are `not set`: the server takes them
from each request.

`reasoning_effort` separates what was asked from what was applied: `requested` (what the harness passed
to the launcher, the old top-level `reasoning_effort`), `engine` (the effort on the engine's command line),
`client` (what the client sends per request: pi's `--thinking`, from `client_thinking`), `effective` (the
client's if it sends one, else `thinking off` when thinking is off, else the engine's, else `unknown`), and
`matches_request` (true, false, or null when the effective effort is unknown). `gaps` lists, in words,
where what was asked is not what the engine was given (effort; context against `context_limit`). The
record is written at every start, so a restart mid-run records its own; `engine_settings.for_story()`
gives a story the settings of the start it ran under, stamped `server_started_at`. Runs before 30 Sep
2026 have no `engine_settings`.

## Per run: `metrics.json` top level

`processed` (the stories processed so far, in order, each with its `status` and `ended_by`), and for a
partial rerun (EVALUATION-POLICY rule 7) `known_good`: `from_run` (the reference run), `commit` (its
code when the story before ended, the workspace's starting point), `story` (the story run, or the first of
them), `continues` (false: that one story, `--only N`; true: that story and every later story of the scope, each
built on the one before in this run, `--from-story N`; absent in records before 1 Oct 2026, all of one story) and
`spec_updated` (the reference predates this pack's spec, so the base got the current spec in a harness
commit). A
partial rerun's earlier stories are in `processed` with `ended_by` "known-good base"; progress
baselines and the review tool leave these runs out.

## Per story: `metrics.json` → `stories[]`

| Field | What |
|---|---|
| `title`, `status`, `ended_by`, `verdict` | the story, DONE or PARTIAL, whether the agent or an operator ended it, and the operator's verdict on a skip |
| `end_reason` | how the story ended, in one word, from the fields above (harness of 1 Oct 2026 and later): `agent-finished` (a verified DONE line at its first stop), `stop-message-then-finished` (a verified DONE line after the one message), `stop-message-exhausted` (a second stop without one: the harness ended it), `cap-time` (4 h of agent time), `operator-skip` (dbench skip-story), `engine-fault-gave-up` (errors past their resumes, or no session at all), `stalled` (the loop detector), `harness-fault` (the reply check itself failed, so the story was taken as it stood). No token or other cap exists, so no such reason is written; a crash leaves no record at all (the story is run again) |
| `started`, `agent_finished`, `finished` | epoch seconds: story start, agent done, scoring done |
| `continued_session` | set when a harness restart resumed the agent's own session (the first reply then re-plans: expect one long call) |
| `first_started` | a restarted story only: when its first attempt started (its first logged event). `started` stays the last attempt's start |
| `provenance` | what the story ran under: `harness_commit` (HEAD when this harness process started, as `run.json` records it; the harness's code is loaded once per process), `harness_dirty` (the harness had uncommitted edits; null for a release, whose files are made from the tag and not compared with it again), `harness_release` (the release tag the harness ran from, `harness-vYYYY.MM.DD.n`; null when it ran from a checkout, i.e. unreleased code; absent in stories recorded before 1 Oct 2026), `pack_version` (`pack-version.sh` when the story was scored, so a suite checkout moved mid-run is caught), `started_under` (the `pack_version`, and in a backfill the `harness_commit`, at the story's start when they differ from its scoring), `source` (`drive`: recorded live; `run-history`: backfilled from the start that was current when the agent finished, with its `run_started_at`) |
| `time_split_covers` | `last attempt`: a restarted story recomputed from an old published log (cut strings, no deltas), whose `time_split` could not be redone over every attempt |
| `agent_commits`, `commit`, `loc` | commits the agent made; the story's recorded commit; `files` and `lines` of code |
| `spec_tampered`, `spec_changed_files` | the workspace's spec differed from the pack's after the story: the files that differed (so a status edited in a `tasks.md` can be told from changed requirements or design). The spec is put back from the harness's own commit, in a harness commit when the agent had committed its change, so only the story in which the change was made is flagged. From the harness of 1 Oct 2026 the sandbox makes `spec/` read-only for the agent (`drive.sandboxed`), so this should not occur; records before it have `spec_tampered` alone, and there a committed change was never put back, so every later story of the run is flagged too |
| `tasks_claimed` | what the agent itself said of each task, read from its `PROGRESS.md` at the end of the story: `file` (`read`, `missing` or `unparseable`) and `tasks`, task number → status (`todo`, `doing`, `done`, `blocked`; any other wording is kept as written, up to 80 characters). The harness writes `PROGRESS.md` at the workspace root at the start of each story, for that story, every task at `todo`, in a harness commit made before the story's starting commit (so it is not among `agent_commits` nor the story's own lines); the agent edits it freely. A claim, never evidence: `tasks` beside it is the harness's own table, and a story still ends only on its verified DONE line. Not in `progress.json`, which carries evidence only |
| `tasks`, `partial_base`, `stub_markers`, `partial_heldout_changes` | per-task evidence from the workspace; for a PARTIAL story, what later stories build on |
| `skipped_output` | only where it happened: lines of the agent's output that were valid JSON but not objects (`42`, `null`, a list), which are not events. `count` over every attempt of the story, and `samples`, the first 3, each cut to 200 characters. Each such line is skipped, as a line that is not JSON is, and stays in the story's event log as it arrived; the console says how many, once per story. Before the harness of 1 Oct 2026 that adds this, such a line crashed the agent's session. The benchmarker's faults feed lists it as `agent_output_skipped`; no page shows it |
| `record` | `commit`, `committed`, `pushed`: whether the story reached the repo. `credentials_redacted`, only where it happened: `count` and `names` of the credentials the publishing step found in the files staged for that commit and replaced before it was made (`credentials.py`, applied in `drive.record_story` to every new or changed file of the run: the compact event log, summaries, interventions, gate output, `metrics.json`, the mirrored workspace). A name is an environment variable's (`DEEPSEEK_API_KEY`) or a kind (`sk- key`, `GitHub token`, `AWS access key id`, `Bearer token`, `provider key`, `private key block`); the value is recorded nowhere, and in the published text it reads `DEEPSEEK_API_KEY=[redacted: 35 characters]`. The full log on the machine is not changed. A value that stands in `metrics.json` is counted again by each later story's record, since that file is written whole each time. Not scanned: `workspace.bundle` (the agent's git history, packed). The benchmarker's faults feed lists it as `credentials_redacted`; no page shows it. From the harness release after 1 Oct 2026; logs published before it were not rescanned |
| `memory_start` | what the model server held as the story began (`memory_snapshot.py`; harness releases after 7 Oct 2026, and only for a story that starts fresh, not one a restart resumed): `at`; `resident_mib` (the server process's total, or `null` where it could not be read, never 0); `model_bytes` (the exact size of the files the install manifest names, every shard and the draft head, `null` where the model is not on the machine); `engine`; `prompt_cache` and `extras` as THAT engine reports them. gufo: `retained_mib` against `capacity_mib`, `skipped_for_capacity`, `last_snapshot_mib`, and extras `gpu_device_used_mib`, `gpu_device_total_mib`, `host_available_mib`, `engine_rss_mib`. llama.cpp: `evictions`, `evicted_mib`, `last_evicted_mib` and `checkpoints_erased`, cumulative since the server STARTED (it prints no cache size). MTPLX (harness releases after 8 Oct 2026): extras from its `memory guard` lines, the LAST entry that carried each: `guard_active_mib` (what the engine counts as active), `guard_footprint_mib` (what macOS says the process holds), `guard_host_overhang_mib` (their gap), `guard_limit_mib`, `guard_bank_after_mib`, and cumulative `guard_admission_sheds` and `guard_system_aborts` since the server started; absent until the guard has acted once. How the process's memory divides, when it could be read: `footprint_categories_mib` on macOS (the DIRTY MiB of each `footprint -p` category: MALLOC_* is its heap, IOAccelerator its GPU buffers, `untagged (VM_ALLOCATE)` its anonymous mappings; categories holding none are left out) and `process_split_mib` on Linux (`anon_mib` and `file_mib` from the kernel's RssAnon and RssFile). What an engine does not say is absent. Nothing is derived: there is no KV-cache figure, because no engine here reports one |

### `agent`: what the agent did (from pi's session events)

`seconds` (the agent's time over every attempt of the story: summed per attempt, so the time the harness was down between attempts is left out; records before 30 Sep 2026 counted only the last attempt until backfilled), `steps` (model calls), `tool_calls`, `tool_interruptions`, `compactions`,
`tokens` (`input`, `output`, `reasoning`, `cache_read`, `cache_write`, as the server reported them to
the client), `exit`, `stalled` (the loop detector stopped it), `resumes` (after errors), `nudges`
(times the stop message was sent: once for the first clean stop that was not a verified finish, and never again
in that story since the harness of 1 Oct 2026 (one intervention per story); up to 5 before; see below),
`toolcall_text_resumes` (stops whose last reply was a tool call the engine returned as text instead of running it,
see gufo-org/gufo#304: each gets the stop message too and is counted here, not as a nudge, up to 3),
`finished` (true when the story ended on a verified finish, false when it ended any other way: the cap, an error,
a stall, a guard or the operator), `errors`, `ended_by_operator`, `ended_in_error`, `sessions`, and
`interventions`: every time the harness stepped in, `total` = `stop_message` (the one message: a decision about
the model) + `toolcall_text_resumes` + `error_resumes` (the engine's faults, recovered from without using up the
message). How they interact: a tool call written as text is continued (up to 3 times) and an error fork-resumed
(up to 3 times) whenever they happen, before or after the message; the message goes out at the first clean stop
that is not a verified finish and not a tool call as text, once; the next such stop ends the story. A tool call as
text past its three continues is a stop like any other: it gets the message if that is still to come, else ends
the story.

The stop rule (`drive.py`: `story_finished`, `STOP_MESSAGE_TMPL`; tests: `test_stop_rule.py`), from the harness
of 1 Oct 2026 that records `finished`: a story is finished only when the agent's last reply has the line
`STORY <n> DONE <hash>` for that story, the hash is the workspace's HEAD and nothing is left uncommitted. Every
other clean stop is answered with the same message, once per story; a second such stop ends the story (PARTIAL,
`ended_by` operator, `skip.by` "harness (stop message already sent)", its work committed by the harness). Until
1 Oct 2026 (18:00 BST) the message went out up to 5 times before the story was capped. The share of a run's stops that ended in a verified finish is `finished` stories over stories
plus `nudges`. In records without `finished` (earlier harnesses) a nudge was the sentence "Continue with the
task…", sent only when the agent stopped with no commit since the story began, and any commit ended the story;
over the 227 such nudges in this repo's logs 15% led to a commit.

Claude Code reports `tokens` per `result` event, one per stretch of a session (a session can end in more than one),
and they are added. Until 30 Sep 2026 each overwrote the last, so a story ending in two kept only the second
(Opus v2-r3 story 12: 1,230 output tokens recorded against 91,850). `recount_tokens.py` rebuilds a story's `tokens`
from its event log; a record it changed has `tokens_recounted`: `previous` (what was there), `from` (the log it
read) and `at`.

A story the harness restarted mid-way (`harness/attempts.py`, tests: `test_attempts.py`) has these as totals over
every attempt, how it ended (`exit`, `stalled`, `ended_in_error`, `finished`) from the last, and also `restarted` (true),
`harness_attempts` (how many), and `attempts`: per attempt, `attempt` (1-based), `source` (`harness`: the harness's
own record of the attempt it ran; `log`: an earlier attempt counted from the story's event log), `started`, `ended`,
`seconds`, `steps`, `tool_calls`, `compactions`, `tokens`, `sessions`, the resume and nudge counts where the harness
kept them, and its own `time_split`. An attempt is one harness process: nudges and resumes within it are not
attempts. Earlier attempts are told apart by the log's `harness_attempt` lines, else by run.sh's start times. A story
run once has none of these fields. `backfill_timing.py` recomputes past records (canvas-gufo-r3 story 5: recorded
at 18 minutes and 27 tool calls, 88 minutes and 284 over its two attempts).

### `time_split`: where the story's wall time went

`harness/accounting.py` (tests: `test_accounting.py`). The story's window, agent start to agent done, is laid out
as one timeline and every second has exactly one owner: a compaction, a tool call, the model's prefill, its
decode, the wait between the agent's sessions, or other. Where things overlap the higher owns the second
(compaction > tool > prefill > decode > between sessions), and
anything outside the window doesn't count. So the parts never overlap,
never go negative, and always sum to `wall_s`. A restarted story's split is one per attempt, over that attempt's own
window, summed (`attempts`: how many; rates are tokens over the summed raw seconds; a problem names its attempt);
the time the harness was down between attempts belongs to no attempt and isn't counted.

| Field | What |
|---|---|
| `wall_s` | agent start to agent done |
| `model` | the agent's model calls: `source` (`llama-log`: llama-server's own log, used when it has requests in the window; `client-stream`: the agent's own streamed events, request sent, first chunk, last chunk, which match the server's log to within 0.5% where both exist), `requests`, `prefill_s` and `decode_s` (the seconds each owns on the timeline), `prefill_tokens` (tokens actually processed, not served from the prompt cache), `cached_tokens`, `prefill_tok_s` and `decode_tok_s` (from the counted calls' own durations), `decode_tokens`, `draft_acceptance` (MTP drafts accepted / drafted), `mean_accepted_len` (tokens per verification step, weighted by tokens generated). Both come from the engine's own log whatever timed the calls: llama-server's `draft acceptance` lines; gufo's per-request `draft_accepted`/`draft_proposed` (gufo logs no rounds, so no `mean_accepted_len`); mlx-serve's `[spec-stats]` lines. gufo's and mlx-serve's requests can't be placed by time (mlx-serve's log has no timestamps), so each is matched to the agent's call by its token counts, in order, within the server run that was up (engine_log.py; since 1 Oct 2026, filled for earlier runs by backfill_draft.py). A call is counted in `requests`, tokens and rates when it lies wholly inside the window and isn't a compaction's own call |
| `tools_s`, `tools_by_kind` | time inside tool calls, by kind: `e2e`, `unit`, `build` (the agent's own tests and builds), `bash` (any other shell command), `read`, `edit`, `write` |
| `compaction_s`, `compactions` | time spent compacting the context, including the compaction's own model call |
| `between_sessions_s` | from the end of one agent session to the start of the next: the harness resuming the agent after its session ended in an error (it waits 60 s first) or sending it the stop message after it stopped before the story was finished. The agent's own clock (`agent.seconds`) runs only while a session does |
| `other_s` | the rest: the client's own overhead, and gaps |
| `suspended_s` | of the wall, how long the machine was suspended (asleep) while a session ran. Not a part beside the others: these seconds are inside them, owned by whatever was running when the machine stopped (the log can't say where in the session they lie), so the parts sum to `wall_s` with or without it. The wall clock goes on through a suspension; the agent's own clock (`agent.seconds`) and Claude Code's (its result's `duration_ms`) stop. It is each session's length on the wall less its length by Claude Code's clock, where that is 1 s or more (over 94 recorded sessions the two differ by 0.16 s at most; Sonnet 5.5 v2-r4 story 4, its lid closed mid-session, by 30.8 s). pi's log has no clock of its own, so a pi story is always 0.0 here. Absent from records made before accounting version 4: read as 0 |
| `accounting` | the checks recorded with the split: `version` of the calculation, `ok`, `problems` (what makes `ok` false: a tool call that ended without starting, parts not summing to the wall, tools by kind not summing to tools, `suspended_s` negative or more than the wall, and the clock check below), `abandoned_calls` (model calls cut off before they ended: a session killed mid-reply), and what was cut off, which is information and leaves `ok` true: `interrupted_tools` (each tool call with no end event: its `kind`, its `seconds` inside the window, `ended_by`, and in a restarted story's summed split its `attempt`) and `interrupted_compactions` (how many compactions had no end event) |

A tool call has no end event when something cut it off: the hang guard or the swap guard killing it, its session
ending, the harness restarting, the story's cap. `ended_by` names what showed it was over: `the agent's next step`
or `its session's end` (counted to there); `a harness restart` (the log's `harness_attempt` line) or `the next
session's start` (a new agent process: the call is counted to the last line the process before it wrote, when it
was last heard from); else `the window's end`. It is listed in the window it started in, so once for a restarted
story, and owns nothing after the restart. A compaction with no end event ends the same way at a restart or a new
session, else at the window's end. A session with no end (its process died) ended when it was last heard from, and
the wait until the harness started the next one is `between_sessions_s`, except across a `harness_attempt` line,
where the harness itself was down. Until version 4 a call or compaction with no end was a problem and failed the
check, a call cut off by a restart was reported by both attempts and owned the next attempt's first seconds, and
the wait after a session that died was `other_s`.

The clock check: `wall_s` against `agent.seconds` + `between_sessions_s` + `suspended_s`, which must agree within
1% of the wall (or 1 s). It fails one of two ways, and says which: the agent's clock is more than the wall (agent
time was counted twice: mlx-serve v2-r2 story 4 counted an earlier attempt's waits twice), or the wall is longer
than the agent's clock (the machine was suspended with nothing in the log to show it, which is how a pi story on a
machine that slept reads, or agent time is missing from the record).

`version` is `accounting.VERSION`, and changes with the calculation: `test_accounting.py` keeps a digest of the
calculation's output for the fixture logs (`harness/fixtures/accounting`) per version (`accounting.DIGESTS`) and
fails when the output changes under the same version. Version 3 covered several calculations (the waits between
sessions, Claude Code's stream and the kinds that round to zero all changed under it); 4 is the calculation above.

`model` is null when neither source has a model call: a cloud model (Claude Code logs no stream), or a record
made before the accounting timed every engine and not yet backfilled. `harness/backfill_timing.py` recomputes a
finished run's splits with the current calculation from the full event logs its machine kept.
`python3 harness/llama_log.py <server.log> [from to]` prints llama-server's own summary for any window.

### `conversation`: what the agent's conversation looked like

`harness/conversation.py` (tests: `test_conversation.py`), counted from the story's event log inside its window
(from `first_started` for a restarted story, so every attempt counts);
no LLM. Null when the log has no receive stamps (runs before the harness stamped them) or no model call pi logged
(Claude Code runs).

| Field | What |
|---|---|
| `calls`, `tool_calls` | model calls, and the tool calls they made |
| `thinking_chars`, `text_chars`, `tool_arg_chars` | characters of reasoning, of reply text, and of tool arguments (file contents written, edits, commands) |
| `thinking_median`, `thinking_median_before`, `thinking_median_after` | median reasoning characters per call; and before and after the largest block (null when there is nothing on that side) |
| `largest_thinking` | the longest reasoning block: `chars`, `call` (1-based), `at_s` (seconds into the story) |
| `context_start`, `context_end`, `largest_context_jump` | what the model read on its first and last call (fresh plus cached tokens), and the largest growth between two consecutive calls (`tokens`, `call`) |
| `tools_by_name`, `tool_errors` | tool calls by tool, and results marked as errors |
| `longest_tool` | the longest tool call: `seconds`, `name`, `gist` (its command or path); one that never ended runs to the story's end |
| `signals` | signs abnormal on any stack: `hung-command` (a single tool call of 600 s or more). A long thinking block is not one: its normal size differs by combination (median largest block 10.6k characters for gufo, 30.5k for Swift 1.5, 38.9k for mlx-serve), so it is judged against the same story in the combination's other runs |

`backfill_timing.py` fills it for past stories from the full logs each machine keeps.

### `requests`: the server's own request log (MTPLX only)

`requests`, `prompt_tokens`, `completion_tokens`, `cached_tokens`, `ttft_median_s`,
`prefill_tok_s_median`, `decode_tok_s_median`, `max_context`, `decode_by_context`; over every attempt's window
of a restarted story.

### `conditions_start`, `conditions`: the machine during the story

Sampled every 30 s (`CONDITION_POLL_S`).

| Field | What |
|---|---|
| `ac`, `low_power`, `thermal` | at the start (`conditions_start`) and in every sample; a story waits until they are fit, for at most `CONDITION_WAIT_LIMIT_S` (30 minutes; `SPEC_BENCH_CONDITION_WAIT_LIMIT_S` or `--condition-wait-limit-s` sets another), after which the run fails with `CONDITIONS UNFIT: ...` naming what was unfit. Fit is mains power, not Low Power Mode, and a thermal state of `nominal` or `unmonitored` |
| `power_mode` | macOS: the power mode in use by name, from `pmset -g`: `automatic`, `low`, `high`, or `unknown` (no mode printed, or a value with no name here). Only `low` is `low_power` and holds a story back; `automatic` and `high` are both fit, and are recorded so that results taken in each can be told apart (`summary.md` names it in the Conditions column). Absent from records made before the harness release after 12 Dec 2026, which read every mode other than 0, High Power included, as Low Power; absent on Linux, where `low_power` comes from the platform profile |
| `samples`, `degraded`, `throttled_share`, `bad_samples` | power trouble marks the story DEGRADED (not comparable); thermal throttling is reported as a share, since that is how the setup really performs |
| `swap_start_gb`, `swap_max_gb`, `aborted_swap` | the swap guard stops the story if swap grows more than 4 GB |
| `free_min_pct`, `aborted_memory` | the memory guard stops it below 8% free |
| `containment` | Linux with a systemd user manager: the story's agent sessions ran in their own scopes (tools/agent-containment/PROPOSAL.md). `enabled`, `units`, `memory_max_gb` (the agent's limit: memory available at the session's start less a reserve), `memory_peak_gb`, `left_at_story_end` (processes killed with the scope) and `reaped`: each process killed during the story (`pid`, `comm`, `age_s`, `rss_gb`, `rule`: `interrupted` when the hang guard cut its tool call off, `memory pressure` for an orphan past the grace period while free memory was below 30%). `{"enabled": false}` on macOS |
| `outside_workspace` | written at finalize by `harness/logscan.py` from the story's agent log, on the machine that ran it: whether the agent's own tool calls reached outside its workspace for anything that could give it answers (reference builds, other runs' workspaces or `/tmp` leftovers, the held-out suite, clones of this repo, this repo on GitHub). `version`, `ok` (true, false, or null with no readable log), `log` (file and format read), `truncated` (a clean verdict from a truncated log is weaker), `reaches` (`route`, `target`, `calls`, `example`). In a sandboxed run (`run.json` `sandbox`) it finds nothing by construction: nothing it names exists for the agent, so it is a backstop, and a reach there is a fault in the sandbox. The run's summary goes in `finalize.json` and a reach is named in the record's message |
| `engine_settings` | the engine settings of the server start this story ran under (`engine_settings.for_story`: run.json's `engine_settings`, stamped `server_started_at`); null when the run records none |
| `harness_faults` | present only when a step of the harness's own bookkeeping failed for this story (`drive.derived`): each `step` ("time split", "conversation profile", "reply check", "summary", "record", …), `error` and `where` (file:line). The story was still scored, committed and recorded; the field that step fills is null or empty, each fault is also in the run's interventions, and `backfill_timing.py` can fill the time split and profile afterwards from the logs |
| `memory_snapshot` | what held memory at the story's lowest point, once free memory fell below 20%: `t`, `free_pct`, `total_rss_gb`, `processes` (the 15 largest: `pid`, `rss_gb`, `command` with home paths and keys hidden) and `by_program` (totals per program: `program`, `count`, `rss_gb`). Null when memory never ran that low |
| `server_footprint_max_gb`, `server_footprint_peak_gb` | the model server's memory |
| `gpu` | the GPU, summarised: `samples`, `busy_mean_pct`, `sclk_min_busy_mhz` (the lowest shader clock while more than 50% busy: a drop here is throttling, not idling), `sclk_max_mhz`, `power_mean_w`, `power_max_w`, `temp_max_c`, `gtt_max_gb` (amdgpu: unified memory mapped for the GPU) or `vram_max_gb` (NVIDIA), `throttled_samples` (NVIDIA's clock throttle reasons) |
| `host` | the host's own load, summarised (`hostenv.summarise_host`; null when no reading could be taken, and absent from stories run before 9 Oct 2026): `samples`, `cpu_busy_pct` (`median`, `max`), `load1_max`, `psi_cpu_some_pct_max`, `psi_memory_some_pct_max`, `psi_memory_full_pct_max`, `psi_io_some_pct_max`, `psi_io_full_pct_max` (the most the kernel reported work stalled on CPU, memory or disk, as a share of a 30 s interval), `major_faults_per_s_max`, `cache_gb` (`min`, `median` of the page cache) and `top_comm` (the process most often busiest) |

### `host`: what the machine was doing, in every reading of `conditions.jsonl`

Added 9 Oct 2026, after the one full Strata run fell from about 100 to about 25 tok/s partway through story 2 with its GPU reading 100% busy at half its power, and nothing recorded could say whether the host was the cause. One object per 30 s tick from `hostenv.HostSampler`; rates are over the interval since the last tick, so the first tick of a story has the instantaneous figures only. Linux reads `/proc`; macOS has none of those files, so only the load average is read there and the rest is null.

| Field | What |
|---|---|
| `cpus`, `load1`, `load5`, `load15` | the machine's CPU count and its load averages |
| `cpu_busy_pct`, `cpu_iowait_pct` | share of all CPU ticks in the interval spent working (not idle, not waiting on disk), and waiting on disk |
| `psi` | the kernel's pressure-stall figures, `cpu`, `memory` and `io`, each with `some_pct` (the share of the interval during which at least one task was stalled) and `full_pct` (all tasks stalled; null for cpu); high memory or io pressure says the machine was waiting on the host, not computing |
| `cache_gb`, `avail_gb`, `dirty_mb` | the page cache (where an engine reading its weights through the file cache keeps them), the memory the kernel says is available, and unwritten data |
| `major_faults_per_s`, `disk_read_mb_per_s`, `swap_in_per_s`, `swap_out_per_s` | paging: pages that had to be read from disk, megabytes read in, and swap traffic |
| `top` | up to three busiest processes in the interval: `comm` (the kernel's short name, 15 characters; never a command line or a pid, since an argument can hold a secret) and `cpu_pct` (percent of one CPU, so more than 100 for a multi-threaded process); idle processes are left out |

### `gate`: the agent's own checks

Run after the agent finishes, in the workspace, against the agent's own browsers: `steps` (per npm
script: `cmd`, `exit`, `seconds`, `passed`, `failed`, `tail`; `browser_install` if the gate had to
fetch a browser), `all_green`, `harness_fault`.

### `accept`: the held-out suite

`skipped` (the pack has none: n/a, not 0/0), `build_exit`, `runner_exit`, `runner_tail`, `passed`,
`total`, `on_partial` (tests built on PARTIAL stories), `by_story`, `setup_fallbacks` (from pack
vidi-v1.2: `tests` whose setup fell back to the documented flow, and their count `by_owner`, the story
that owns the behaviour; EVALUATION-POLICY rule 9), `harness_fault`; and, in the private copy only, `runner_tail`
and `tests` (per test, each with its own `setup_fallbacks` list). The public `metrics.json` keeps the counts;
the rest is in the git-ignored `heldout-detail.json` beside it.

Also `environment`: what the scoring ran on (`scoring_env.py`): `node`, `npm`, `playwright` (the held-out suite's
own), `chromium` (the build it launches, `<version> (r<revision>)`), `os`, `arch`, `workers` (held-out workers,
`ACCEPT_WORKERS`); a re-score adds `install_command`. And `build_tail`, the build's last output, when it failed.
Both are kept in the private copy only.

A `harness_fault` (`missing resources: …`, `scoring interrupted: …`) means the machine couldn't run the tests: the
story's scores are void and the run stops with exit 3, which dbench reports without restarting. Among the causes: no
browser; the runner killed or crashed before it wrote a report; a scoring port held by another process, before the
suite starts or while it waits for one (`waitPortFree`).

## Re-scores and the score of record

`finalize.py` ends every run: it bundles the workspace, brings the run's own records up to date, re-scores its final
commit (`rescore.py --final`) on a clean install, and records the result as the score of record unless the re-score
is spoiled or flagged. The suite it scores with is the one at the pack's tag (`pack_ref`), taken from the private
repo's git objects and kept on the machine (`tagsuite.py`): where the private checkout is (on a branch, past the tag,
detached, dirty) changes nothing, and the version recorded is the tag that was scored. The live score of each story
during a run still comes from the checkout's working tree, under the version `pack-version.sh` gives it.

A run that ends without its score is retried with nobody asking: `finalize_pending.py` (the sweep) runs at the start
of every run on the machine, after the preflight and before the model server, and again at the end. It takes the
runs under the results root that ran on this machine, ended (`run-status.json`: `finished`, `failed` or `stopped`,
with at least one story's code recorded), are not marked `invalid` in `run.json`, and either have no score of record
and don't need a person, or have stale records with their full logs still here; the most recent first, at most
`SWEEP_MAX_RUNS` (3) a sweep, within `SWEEP_BUDGET_S` (900 s), and never while another harness run or re-score is
active on the machine. `finalize_pending.py --list` shows what is pending and what is waiting for a person.

**`rescore/<version>/rescore.json`**: `pack_version`, `suite_commit` (the commit of the pack's tag the suite was taken
from; null for a pack with no `pack_ref`, scored from its working tree), `harness_commit`, `host` (the scorer's hardware, as `run.json` names a
machine; never its hostname: records written before 1 Oct 2026 carried the hostname and were rewritten), `held_out_workers`, `host_limits`,
`finished_at`, `environment` (as above, for the scorer), `passing_sample` (`fraction`, `min`: the rule below), and
`results`, one per checkpoint: `story`, `passed`, `total`, `fallbacks`, `scores` (each scoring's passed count),
`flaky` (tests whose result changed between scorings), `flaky_failing` (of those, failed the first time),
`flaky_passing` (passed the first time), `passing_sampled` (passing tests rerun), `harness_fault`, `build_exit`,
`environment` (with `install_command`), `seconds`, `commit` (the workspace commit that was scored: finalize tells a
score of the run's final build from one of an earlier checkpoint by it). Counts only: no test is named in it.

Each checkpoint's `stories/NN/accept.json` (private) holds the result as under `accept`, and, after repeats,
`scorings`, `scores`, `flaky`, `flaky_failing`, `flaky_passing` (as lists of tests), `passing_sampled`, `sample_seed`
(the checkpoint's commit: the same code gets the same sample), each test's `statuses`, and `install` (`ok`,
`command`, `fallback`, `error`).

Every checkpoint is scored three times: the tests that failed, and a sample of those that passed (a fifth, at least
5), are rerun twice without a rebuild, and each rerun test takes its majority result. Rerunning only the failures
made a test passing half the time count as passing 62.5% of the time; a sampled one counts as a majority of three
would (`rescore.py`, `PASSING_SAMPLE_FRACTION`).

A checkpoint is a harness fault, not a score, when its dependencies don't install from its own lockfile with the
workspace's package manager (no `package.json`, no lockfile, or the install refused: npm gets one fallback,
`--legacy-peer-deps`; bun none), when its build fails in the re-score where the live build of the same commit
passed (or there is no live build to compare), or when a repeat scoring was spoiled.

**`finalize.json`**: `version` (the suite version scored under: the pack's tag), `pack_ref`, `at`, `code` (what the
re-score was taken from: `repository`, the run's own, or `workspace.bundle` for a run from before story 23 whose
repository is gone; records from before 5 Nov 2026 say `bundle` instead),
`rescore` (`done`; `failed`: no score this time; `flagged`: the guard stopped it. Records from before 1 Oct 2026 may
say `skipped`, when the suite checkout was not exactly at its tag: that state no longer exists, and the sweep
re-scores those runs), `reason`, `score` (only when `done`), and `guard`, the live-vs-record
check: `story`, `record` and `live` (passed/total), `live_version` (the suite the live score ran under: the story's
own `pack_version`, else run.json's), `comparable` (same suite version, or unknown), `difference` (record minus
live), `threshold` (`DIVERGENCE_TESTS`, 3), `failures`, `one_signature` (every failure has one cause, across at
least two stories and five failures), `live_same_signature`, `flagged` (why, or null). A flagged re-score is set
aside in `rescore-spoiled/` and the run stays unscored, its live score shown in the record message.

Every outcome says whether a person is needed:

| field | meaning |
|---|---|
| `needs_person` | `false`: the run is scored, or what stopped it can change by trying again and the sweep will retry it. `true`: nothing will change without someone looking; the sweep leaves the run alone (`finalize.py <run>` by hand still tries) |
| `reason` | why there is no score, in words; empty when `done`. Public: one line, no path of the machine's home |
| `reason_kind` | the same as one word. Retried: `tool_missing` (uv, node, npm or npx not found), `suite_fetch_failed`, `suite_unavailable`, `suite_install_failed` (the suite at the tag could not be fetched, read or installed this time), `install_failed` (the app's dependencies), `scoring_spoiled` (the runner crashed, a port was held, a repeat was spoiled), `flagged`, `rescore_failed` (`rescore.py` itself failed), `harness_failed` (finalize could not run: the harness did not load), `out_of_time` (stopped at the sweep's time budget; not counted as an attempt). Needs a person at once: `build_fails_from_clean_clone` (the build passes where the agent worked and fails from a clean clone: a result, not a fault of the machine), `no_code` (neither the run's repository nor an old `workspace.bundle` is left; records from before 5 Nov 2026 say `no_bundle`), `nothing_to_score` (no story recorded any code), `suite_tag_missing`, `suite_not_in_tag`, `suite_not_in_git`. `scored` when `done` |
| `attempts`, `max_attempts` | re-scores tried under this `version`, and the cap (`MAX_ATTEMPTS`, 5). A retryable failure at the cap becomes `needs_person` |
| `migrated` | only on runs that ended before finalize existed: the score of record was made from that run's existing final re-score (`migrate_rescore_to_record.py`, 1 Oct 2026), not from a fresh one: `at`, `from` (the re-score file), `rescore_at`, `note`. Their `outside_workspace` is not judged (`ok` null: the agent logs were not read where the migration ran) |
| `retries_exhausted` | `true` when `needs_person` is true only because the cap was reached |
| `last_attempt_at` | when the last counted attempt was made (UTC); null before the first |
| `history` | the attempts, oldest first (the last 10): `at`, `rescore`, `reason_kind`, `reason` |
| `repair` | the run's own records brought up to date before it was recorded: `repaired` (story ids whose time accounting or conversation profile was recomputed from the machine's full log, `backfill_timing.py`), `left` (story id: why it is still stale, e.g. no full log on this machine), `accounting_version` and `harness_commit` (what did the repair; the sweep repeats one that changed nothing only under another), `at` when anything was recomputed, `error` when the repair itself failed (never fatal) |

A run with no `finalize.json` has not been finalized yet (it is still running, or its run ended before finalize): the
sweep will. `outside_workspace` is the run's summary of the per-story verdicts: `ok`, `reached` (the stories whose
agent reached outside its workspace) and `unjudged` (those with no readable log); it carries `error`, with `ok`
null, when the scan itself failed (the run is still scored).

## Coverage by machine

| | Strix Halo (llama.cpp, Vulkan) | RTX 4090 (llama.cpp) | M5 Max (Mac, MTPLX) |
|---|---|---|---|
| agent, gate, accept, conditions | all runs | all runs | all runs |
| `time_split.model` | canvas-vk-01 from story 7 (dbench job canvas-vk-01g, harness 5b17d48, 26 Sep 08:45 UTC); stories 1–5 have none | canvas-pi-04 and later jobs; canvas-pi-03 can be backfilled (see below) | no: `requests` instead |
| `time_split` tools and compaction | as above | as above | canvas-pi-03 (harness 61ac40e) and later |
| `conditions.gpu` | as above, from sysfs | as above, from `nvidia-smi` | no (needs `powermetrics`, which needs root) |
| lossless conversation log, every attempt counted, per-story `provenance` | runs started on the harness that adds them (30 Sep 2026) and later; earlier runs after `backfill_timing.py` (the log rebuild needs the machine's full logs) | as Strix Halo | as Strix Halo |
| Strata: `engine_settings` (read from its run configuration), `engine_version` (its checkout's release tag) and the draft figures (from its engine log, which the launcher follows into the server's output) | runs of the strata-pi combination started on the harness release that adds them (after 3 Oct 2026); none before | RTX 4090 only | n/a |
| `agent.finished`, and `nudges` counting stop messages (the stop rule) | runs started on the harness that adds them (1 Oct 2026) and later | as Strix Halo | as Strix Halo |
| read-only `spec/` in the sandbox, `PROGRESS.md`, `tasks_claimed`, `spec_changed_files`, `skipped_output`, `record.credentials_redacted` | runs started on the harness release that adds them (after 1 Oct 2026) and later | as Strix Halo | as Strix Halo (sandbox-exec) |
| the harness a machine's jobs run (`provenance.harness_release`) | newest release at the job's start; the box has the new dbench | `harness-v2026.10.01.1` for the running Swift 1.5 v2-r5 job, which keeps it until it ends (a restart keeps the release); a job started after 2 Oct 2026 takes `harness-v2026.10.01.2` (stop rule, read-only spec, credential scanner, agent-sandbox) once the node's dbench is restarted; the machine runs the old dbench, which already reads releases | the running vidi mlx-serve job started before releases and runs the checkout's harness (`harness_release` null); a job started after the restart onto the new dbench takes `harness-v2026.10.01.2` |
| `memory_start` footprint categories (macOS `footprint -p`) and MTPLX guard figures; on Linux the process's memory split from `/proc` | runs started on harness releases from 8 Oct 2026 (`10.08.1`) and later | as Strix Halo (Linux split, no MTPLX guard) | as Strix Halo (footprint categories and, for MTPLX, the engine guard's figures) |
| `conditions.host` in every reading, and its per-story summary (CPU, stall figures, page cache, paging, busiest processes by short name) | runs started on the harness release that adds them (9 Oct 2026) and later; Linux reads `/proc` in full | as Strix Halo | load average only (macOS has no `/proc`); the rest null |
| OpenCode as the client (`client: opencode`): every reader reads its events (final reply and DONE line, conversation profile, `time_split` with `model.source` `opencode-stream` and the model's time not split into reading and writing, sandbox-reach scan, timeline, peek audit, warehouse ingest); no thinking text, so thinking is not available | runs started on `harness-v2026.10.09.2` and later (gufo-opencode on the Strix Halo box); an OpenCode story recorded earlier was misjudged and is removed or re-read | not run | not run |
| the agent in agent-sandbox (deny by default: `run.json` `sandbox`, the run at `/w`, an allow-listed environment and network, a private `/tmp`, process namespace and ports; the old permissive sandbox is gone), `egress/<id>.jsonl` | runs started on the harness release that adds it (1 Oct 2026) and later; earlier runs have no `sandbox` | as Strix Halo (bubblewrap) | as Strix Halo (Seatbelt; the run is in `~/.w/<id>`, not `/w`; the loopback ports of other runs are closed except the kernel-picked range, an accepted gap) |

A server log without a start marker (before 0ef8480) can still be read by prepending a marker with
the server's start time, which is the log file's creation time (`stat -c %W server.log`).

## Not captured yet

- **Context per request** on llama.cpp: the server log gives prefill tokens processed, not the total
  context. pi's per-call usage has it, by time; the join is not built.
- **MTP acceptance by draft position**: llama.cpp prints it only at trace verbosity. This decides
  whether draft depth 4 beats 3.
- **Memory bandwidth**, which competes with the GPU on unified memory and cannot be read cheaply without hardware counters. CPU load, stall figures, page-cache size and paging rates are captured from 9 Oct 2026 (`host`, above) and stand in for it.
- **Energy**: 30 s power samples are too coarse to integrate, and the RTX 4090 machine's driver has no energy
  counter.
- **Power comparability**: the 4090 reports board power; whether amdgpu's `power1_average` on Strix
  Halo is the GPU alone or the whole package is unverified. Compare throttling, not watts, across
  machines.
