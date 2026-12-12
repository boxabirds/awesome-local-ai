# Database schemas: warehouse and analytics

Source: `tools/dbench/src/ingest/schema.sql`, `ingest/db.rs`, `analytics/schema.sql`, `analytics/store.rs`.
How they are filled: [warehouse](../components/warehouse.md). `dbench ingest --schema` prints the warehouse script.

## 1. Warehouse `conversations.db`

- `pragma journal_mode = wal`, `pragma user_version = 3` (`SCHEMA_VERSION` 3). The file's header comment still says
  version 2.
- 14 tables. Only `ingest` writes them (inside the collector, or `dbench ingest`).
- `sk` is the integer key of a story run, assigned once and kept across re-ingests. `stories.rel` is its stable id,
  `<run>/stories/NN`.
- One declared foreign key: `stories.run_id references runs(id)`. All other links are by value.
- Times are epoch seconds (`real`) unless the name ends in `_ms`.

### 1.1 Diagram: runs, stories and conversation

```mermaid
erDiagram
  runs ||--o{ stories : "run_id, declared"
  stories ||--o{ calls : "sk"
  stories ||--o{ tools : "sk"
  stories ||--o{ msgs : "sk"
  stories ||--o{ compactions : "sk"
  stories ||--o{ attempts : "sk"
  stories ||--o{ sessions : "sk"
  calls ||--o{ tools : "sk, call_idx"
  runs {
    text id PK
    text node
    integer invalid
  }
  stories {
    integer sk PK
    text rel UK
    text run_id FK
    integer story
  }
  calls {
    integer sk
    integer idx
  }
  tools {
    integer sk
    integer idx
    integer call_idx
  }
  msgs {
    integer sk
    integer idx
  }
  compactions {
    integer sk
  }
  attempts {
    integer sk PK
    integer n PK
  }
  sessions {
    integer sk PK
    integer attempt PK
    integer idx PK
  }
```

### 1.2 Diagram: telemetry and bookkeeping

```mermaid
erDiagram
  runs ||--o{ requests : "run_id"
  runs ||--o{ conditions : "run_id"
  stories ||--o{ requests : "sk, may be null"
  stories ||--o{ conditions : "sk"
  stories ||--o| memory : "sk"
  stories ||--o| verdicts : "sk"
  stories ||--o| collection : "sk"
  stories ||--o{ events : "sk"
  runs {
    text id PK
  }
  stories {
    integer sk PK
  }
  requests {
    text run_id PK
    text source PK
    integer idx PK
    integer sk
  }
  conditions {
    text run_id PK
    real at PK
    integer sk
  }
  memory {
    integer sk PK
    text run_id
  }
  verdicts {
    integer sk PK
  }
  collection {
    integer sk PK
  }
  events {
    integer sk PK
    integer ord PK
  }
  meta {
    text key PK
    text value
  }
```

### 1.3 `meta`

| Column | Type | Key |
|---|---|---|
| `key` | text | primary key |
| `value` | text | |

Keys written: `schema_version`, `built_at` (epoch seconds, 3 places), `source` (`lake <path>` or `tree <path>`),
`ingest_version` (1).

### 1.4 `runs`

| Column | Type | Content |
|---|---|---|
| `id` | text, primary key | Run directory |
| `pack`, `stack`, `family`, `variant`, `engine`, `client`, `machine`, `run` | text | Parts of the path (`ingest/mod.rs`, `run_parts`). `stack` is the combination path without `combinations/` |
| `node` | text | Node of the lake copy. Kept if a later pass has none |
| `host` | text | `run.json` `host`, as JSON text |
| `pack_version`, `harness_commit`, `harness_release`, `model_id` | text | From `run.json` |
| `started_at` | real | `run.json` `started_at` |
| `ended_at` | real | `run-status.json` `at` (set for any state) |
| `state`, `state_at` | text | `run-status.json` |
| `invalid` | integer | 1 if the operator marked the run invalid |
| `known_good` | integer | 1 if `run.json` `known_good_from` is non-empty |
| `run_json`, `run_status_json` | text | Verbatim JSON |
| `ingested_at` | real | |
| `requests_digest` | text | `server:<size>:<mtime>` or `server:none`, what requests were last placed from. Added to older files |

### 1.5 `stories`

Indexes: unique `s_rel(rel)`, `s_run(run_id)`.

| Column | Type | Content |
|---|---|---|
| `sk` | integer, primary key autoincrement | |
| `pack`, `stack`, `family`, `variant`, `engine`, `client`, `machine`, `run` | text | As in `runs`. **`run` is not unique**; use (`stack`, `run`) |
| `story` | integer | Story number |
| `rel` | text | Story id |
| `status` | text | Record `status` |
| `passed`, `total` | integer | Record `accept` counts (cumulative over the suite) |
| `wall` | real | `time_split.wall_s` |
| `fmt` | text | Log format `pi`, `opencode`, `claude`, or null |
| `source` | text | `full`, `compact`, `none` |
| `truncated_strings`, `truncated_chars` | integer | Text lost to truncation markers in the log |
| `v2` | integer | 1 if the run name starts `v2-` |
| `invalid` | integer | Decision |
| `nudges` | integer | `agent.nudges` |
| `started` | real | `first_started`, else `started` |
| `finished` | real | `agent_finished` |
| `run_id` | text, references `runs(id)` | |
| `title`, `ended_by` | text | Record |
| `attempts` | integer | Number of `agent.attempts` |
| `first_started` | real | |
| `agent_seconds` | real | `agent.seconds` |
| `out_tok`, `in_tok`, `cache_tok` | integer | `agent.tokens` `output`, `input`, `cache_read` |
| `not_comparable` | text | Decision reason |
| `time_split_json`, `conversation_json`, `conditions_json`, `requests_json`, `provenance_json` | text | Record objects, verbatim |

### 1.6 `calls` (one model call)

Indexes: unique `c_sk_idx(sk, idx)`, `c_sk(sk)`.

| Column | Type | Content |
|---|---|---|
| `sk`, `idx` | integer | Story, call number |
| `rx` | real | When the client received the end |
| `think`, `text` | integer | Characters of thinking and visible text |
| `n_tools`, `out_tok`, `in_tok`, `cache_tok` | integer | |
| `stop` | text | Stop reason |
| `sub` | integer | Sub-agent marker |
| `think_flags`, `text_flags` | text | Comma-joined flags |
| `think_full`, `text_full` | text | Whole text |
| `think_head`, `think_tail`, `text_head`, `text_tail` | text | First 400 and last 700 characters |
| `sent`, `first` | real | Request sent, first chunk; null if unknown |
| `attempt` | integer | Always null today |

### 1.7 `tools` (one tool call)

Indexes: unique `t_sk_idx(sk, idx)`, `t_sk(sk)`, `t_name(name)`, `t_call(sk, call_idx)`.

| Column | Type | Content |
|---|---|---|
| `sk`, `call_idx`, `idx` | integer | |
| `tid` | text | Client's tool id |
| `name` | text | |
| `arg` | text | Main argument |
| `arg_full` | integer | Characters of `arg` |
| `arg_chars` | integer | Argument size |
| `start`, `end` | real | |
| `error` | integer | 0 or 1, null if no result |
| `res_chars`, `sub` | integer | |
| `arg_flags`, `res_flags` | text | |
| `n_edits`, `old_chars`, `new_chars` | integer | Edit figures |
| `passed`, `failed`, `flaky`, `skipped` | integer | Test counts read from the result |
| `args_json` | text | Arguments as sent |
| `res_full`, `res_head`, `res_tail` | text | |
| `kind` | text | `e2e`, `unit`, `build`, `bash`, or the tool name |

### 1.8 `msgs`

Indexes: unique `m_sk_idx(sk, idx)`, `m_sk(sk)`.

| Column | Type | Content |
|---|---|---|
| `sk`, `idx` | integer | |
| `rx` | real | |
| `role` | text | `user` |
| `chars` | integer | |
| `text_full`, `text_head` | text | Head is 600 characters |

### 1.9 `compactions`

Index `cp_sk(sk)`. No primary key.

`sk` integer, `start` real, `end` real, `reason` text, `summary_chars` integer, `summary` text.

### 1.10 `attempts`

Primary key (`sk`, `n`). From the record's `agent.attempts`.

`sk`, `n` integer, `source` text, `started`, `ended`, `seconds` real, `steps`, `tool_calls`, `compactions`, `nudges`,
`resumes` integer, `tokens_json`, `time_split_json` text.

### 1.11 `sessions`

Primary key (`sk`, `attempt`, `idx`). `session_id` text. If the record has only `agent.sessions`, `attempt` is 1.

### 1.12 `requests` (one request the model server finished)

Primary key (`run_id`, `source`, `idx`). Index `r_sk(sk, call_idx)`. Replaced per run and source.

| Column | Type | llama-log | engine-log |
|---|---|---|---|
| `run_id` | text | run | run |
| `source` | text | `llama-log` | `engine-log` |
| `idx` | integer | order in the log | order in the log |
| `sk`, `call_idx` | integer | by time window | by token match; null if unmatched |
| `ts` | real | end time | matched call's end |
| `server_start` | real | last start marker | server run start |
| `prompt_tok` | integer | prompt count | prompt count |
| `prefill_tok` | integer | prompt count | call's fresh tokens |
| `generated_tok` | integer | yes | yes |
| `cached_tok` | integer | null | call's cached tokens |
| `prefill_s`, `decode_s` | real | from the log | from the client's timing |
| `ttft_s` | real | null | equals `prefill_s` |
| `prefill_tok_s`, `decode_tok_s` | real | derived | derived |
| `draft_accepted`, `draft_proposed` | integer | where logged | where logged |
| `rounds` | integer | null | null |
| `mean_len` | real | where logged | mlx-serve only |
| `context_len` | integer | null | null |
| `finish` | text | null | null |
| `status` | integer | null | null |

The two sources do not count tokens the same way. Do not compare them field by field.

### 1.13 `conditions` (30 s machine readings)

Primary key (`run_id`, `at`). Index `cd_sk(sk, at)`. Replaced per story. A missing value is null, never 0.

| Columns | Type |
|---|---|
| `run_id` | text |
| `at` | real |
| `sk`, `ac`, `low_power` | integer |
| `thermal` | text |
| `swap_gb`, `free_pct`, `footprint_gb`, `footprint_peak_gb`, `gpu_busy_pct` | real |
| `gpu_sclk_mhz` | integer |
| `gpu_mem_gb` (from `mem_gb`, else `vram_gb`, else `gtt_gb`), `gpu_temp_c`, `gpu_power_w` | real |
| `gpu_throttle` | text |
| `host_cpus` | integer |
| `host_load1`, `host_load5`, `host_load15`, `host_cpu_busy_pct`, `host_cpu_iowait_pct` | real |
| `host_psi_cpu_some_pct`, `host_psi_mem_some_pct`, `host_psi_mem_full_pct`, `host_psi_io_some_pct`, `host_psi_io_full_pct` | real |
| `host_cache_gb`, `host_avail_gb`, `host_dirty_mb`, `host_major_faults_per_s`, `host_disk_read_mb_per_s`, `host_swap_in_per_s`, `host_swap_out_per_s` | real |
| `host_top` | text (JSON array) |

The `host_*` columns are added to older files (`HOST_COLUMNS`).

### 1.14 `memory` (server memory at a story's start)

Primary key `sk`. Index `mem_run(run_id, at)`. One row only when the record has `memory_start`.

`sk` integer, `run_id` text, `at`, `resident_mib` real, `model_bytes` integer, `engine` text, `cache_retained_mib`,
`cache_capacity_mib` real, `cache_skipped_for_capacity` integer, `cache_last_snapshot_mib` real, `cache_evictions`
integer, `cache_evicted_mib`, `cache_last_evicted_mib` real, `cache_checkpoints_erased` integer, `extras_json` text.

**Defect:** the purges do not delete from `memory`, so rows of archived runs remain with no story.

### 1.15 `verdicts`

Primary key `sk`. All rows are replaced on every ingest.

`sk` integer, `verdict` text (`green`, `amber`, `red`), `gate_green` integer, `heldout_floor` real, `heldout_ok`
integer, `unverified_tasks`, `unverified_implementation_tasks`, `heldout_json` text (JSON), `baselines` integer.

### 1.16 `collection` (what a story was ingested from)

Primary key `sk`.

`sk` integer, `node` text, `collected_at` real, `complete` integer, `events_source` text (`full`, `compact`, `none`),
`events_path` text, `events_bytes`, `events_consumed`, `has_server_log`, `has_proxy_log`, `has_egress`,
`has_progress`, `has_conditions` integer, `inputs_digest` text, `ingested_at` real, `ingest_version` integer,
`ingest_s` real.

### 1.17 `events` (time-ordered stream)

Primary key (`sk`, `ord`). Index `e_sk_t(sk, t_ms, ord)`.

`sk`, `ord`, `t_ms` integer, `kind` text, `ref_idx` integer, `payload_json` text.

| `kind` | `ref_idx` | Payload fields |
|---|---|---|
| `call` | call idx | `idx, think, text, nTools, outTok, inTok, cacheTok, stop, sub, thinkFlags, textFlags, sentMs, firstMs, thinking, textBody` |
| `tool_start` | tool idx | `idx, callIdx, name, toolKind, arg, argChars, sub, argFlags` |
| `tool_end` | tool idx | `idx, callIdx, name, toolKind, error, resChars, resFlags, passed, failed, flaky, skipped, seconds, result` |
| `msg` | msg idx | `idx, role, chars, textBody` |
| `compaction_start`, `compaction_end` | order | `idx, reason` (end adds `summaryChars, seconds`) |
| `between_sessions` | order | `idx, endMs, seconds` |
| `request` | order in its source | `idx, callIdx, promptTok, prefillTok, generatedTok, cachedTok, prefillS, decodeS, ttftS, prefillTokS, decodeTokS, draftAccepted, draftProposed, meanLen` |
| `condition` | order | `ac, lowPower, thermal, swapGb, freePct, footprintGb, gpu{...}, host` |

Text over 4000 characters (`INLINE_CHARS`) is stored as `{head, tail, chars}`, else `{text}`.

## 2. Analytics `analytics.db`

- Journal mode `delete`. No `user_version`. Rows are keyed by `rel`, not `sk`.
- No declared foreign keys. No extra indexes beyond primary keys.

```mermaid
erDiagram
  analytics_story ||--o{ call_context : "rel"
  analytics_story ||--o{ think_text : "rel"
  analytics_story ||--o{ theme_story : "rel"
  theme_story ||--o{ theme_share : "rel, version"
  theme ||--o{ theme_share : "version, theme id"
  analytics_meta {
    text key PK
    text value
  }
  analytics_story {
    text rel PK
  }
  call_context {
    text rel PK
    integer idx PK
  }
  think_text {
    text rel PK
    integer idx PK
  }
  theme {
    integer version PK
    integer id PK
  }
  theme_story {
    text rel PK
    integer version PK
  }
  theme_share {
    text rel PK
    integer version PK
    integer theme PK
  }
```

| Table | Writer |
|---|---|
| `analytics_meta` | Nothing writes it today |
| `analytics_story`, `call_context`, `think_text` | `dbench analyse` code (collector or by hand) |
| `theme`, `theme_story`, `theme_share` | `themes_to_analytics.py`. `analyse` only purges and carries them over |

### 2.1 `analytics_meta`

`key` text primary key, `value` text.

### 2.2 `analytics_story`

| Column | Type | Meaning |
|---|---|---|
| `rel` | text, primary key | Story id |
| `run_id`, `stack`, `run` | text | Copied from the warehouse |
| `story` | integer | |
| `n_calls`, `think_chars` | integer | |
| `think_chars_recorded` | integer | The record's `conversation.thinking_chars` |
| `think_complete` | integer | 1 if equal, 0 if not, null without a record figure |
| `source_digest` | text | `<inputs_digest>\|<calls>\|v<version>` |
| `version` | integer | `ANALYTICS_VERSION` |
| `computed_at` | real | |

### 2.3 `call_context`

Primary key (`rel`, `idx`).

| Column | Type | Meaning |
|---|---|---|
| `rel` | text | |
| `idx` | integer | |
| `attempt` | integer | Null today |
| `frac` | real | Position, 0 to 1 |
| `t_s` | real | Seconds from the first call's end to this call's end |
| `gap_s` | real | Previous call's end to this call's send |
| `dur_s` | real | Send to end |
| `in_tok`, `cache_tok`, `out_tok` | integer | |
| `context_tok` | integer | `in_tok + cache_tok` |
| `n_tools` | integer | |
| `stop` | text | |
| `compactions_before` | integer | Compactions ended before the send |
| `since_compaction` | integer | Calls since the last one |
| `after_compaction` | integer | 1 for the first call after one |
| `prev_tool_kinds` | text | Previous call's tool kinds, sorted, comma-joined |
| `prev_tool_errors`, `prev_tests_passed`, `prev_tests_failed`, `prev_res_chars` | integer | Sums over the previous call's tools |
| `commits_before` | integer | Earlier calls' `bash` tools containing `git commit` |
| `since_commit_s` | real | Seconds since the last such tool ended |

### 2.4 `think_text`

Primary key (`rel`, `idx`).

| Column | Type | Meaning |
|---|---|---|
| `rel` | text | |
| `idx`, `chars`, `words`, `lines` | integer | |
| `gzip_ratio` | real | Compressed over raw bytes |
| `repeat5` | real | Share of word 5-grams repeating an earlier one |
| `max_line_repeat` | integer | Most repeats of one line of 20 or more characters |
| `n_wait`, `n_hmm`, `n_actually`, `n_but_wait`, `n_alternatively`, `n_verify` | integer | Marker counts |
| `code_share` | real | Share inside code fences |
| `prompt_overlap`, `result_overlap` | real | Shared 5-grams with the first message, and the previous call's results |
| `prev_sim`, `max_prev_sim` | real | Jaccard similarity with the previous block, and the best of the last 10 |

### 2.5 Theme tables

| Table | Columns | Primary key |
|---|---|---|
| `theme` | `version` integer, `id` integer, `name` text, `definition` text | (`version`, `id`) |
| `theme_story` | `rel` text, `version` integer, `source_digest` text, `paragraphs` integer, `computed_at` real | (`rel`, `version`) |
| `theme_share` | `rel` text, `version` integer, `theme` integer, `chars` real, `paragraphs` integer | (`rel`, `version`, `theme`) |

## 3. Rebuild, and what cannot be rebuilt

Stop the collector first. See [repair](../repair/collector-and-data.md#damaged-warehouse).

```sh
# new warehouse beside nothing: move the old files away first, then
dbench ingest --db <state>/insights/conversations.db --repo <repo> --store <state>/collected
dbench analyse --db <state>/insights/conversations.db --out <state>/insights/analytics.db
```

| Data | Rebuildable from | Lost or changed |
|---|---|---|
| All warehouse tables | Lake records, logs and annotations | Needs the lake. A story whose full log is gone comes back from the compact log with less detail |
| `sk` and `events.ord` | Reassigned | Saved queries keyed on `sk` and API cursors become wrong |
| Rows of runs no longer in the lake | **Nothing** | Restore a backup |
| `analytics_story`, `call_context`, `think_text` | The warehouse | None |
| `theme`, `theme_story`, `theme_share` | The Python script plus the saved model | `analyse --rebuild` carries them over only if the old file is readable. If the model file is lost, refitted themes would differ **[unverified]** |

Back up a live database with SQLite's online backup, never with a plain copy:

```sh
sqlite3 <state>/insights/conversations.db ".backup '<destination>'"
```
