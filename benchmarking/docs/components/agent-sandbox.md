# Agent sandbox

Code described: checked-out `main`, commit `0c8a7c95c`. Source: `tools/agent-sandbox` (Rust, crate version
0.2.0) and `benchmarks/spec-bench/harness/sandbox.py`. Words are defined in
[harness.md](harness.md#1-words-used-here).

## 1. Purpose

Every agent session runs with the least access it needs. Everything not named is denied. One policy has two
enforcers: Seatbelt (`sandbox-exec`) on macOS, bubblewrap (`bwrap`) on Linux.

It does **not** contain the harness's own steps. The gate, the held-out scoring and the re-score run the
agent's code outside the sandbox ([security](harness.md#16-security-boundaries)).

## 2. Components

```mermaid
flowchart TB
  drive["drive.run_agent"] --> launch["sandbox.launch<br/>argv, env, secret pipes"]
  launch --> run["agent-sandbox run"]
  run --> policy["policy.rs<br/>paths allowed"]
  run --> proxy["proxy.rs<br/>CONNECT allow-list"]
  proxy --> net["allowed hosts"]
  proxy --> log[("egress log")]
  run -->|"macOS"| sb["sandbox-exec<br/>seatbelt.rs profile"]
  run -->|"Linux"| bw["bwrap<br/>bwrap.rs arguments"]
  bw --> init["init: bridge.rs"]
  sb --> client["agent client"]
  init --> client
  init -->|"unix sockets"| host["model server and proxy<br/>on the host loopback"]
```

| Source file | Responsibility |
|---|---|
| `main.rs`, `cli.rs` | Commands and options. A process with `AGENT_SANDBOX_INNER` set acts as the sandbox's first process. |
| `run.rs` | Builds the policy, starts the proxy and bridge, runs the command, passes signals and exit status. |
| `policy.rs`, `paths.rs` | What may be read and written; validation. |
| `toolchain.rs` | Finds the install of the command and of `node` (and git on macOS). |
| `ports.rs` | Loopback port rules. |
| `seatbelt.rs` | macOS profile. |
| `bwrap.rs` | Linux command line. |
| `bridge.rs` | Linux: carries named host loopback ports into the private network through unix sockets. |
| `proxy.rs` | HTTP `CONNECT` proxy with an allow-list. |
| `presets.rs`, `presets.toml` | Named host sets, built into the binary. |
| `identity.rs` | Version, platform, policy hash. |

## 3. Commands

```text
agent-sandbox run   [options] -- <command ...>
agent-sandbox print [options] -- <command ...>   # the Seatbelt profile, or the bwrap arguments
agent-sandbox identity                           # {"version","platform","policy_hash"}
agent-sandbox proxy [--preset N]... [--allow-host H]... [--log F] [--port P]   # prints its port, then serves
agent-sandbox inner --sockets <dir>              # hidden; Linux first process
```

| Option (`run`, `print`) | Meaning |
|---|---|
| `--own-dir <dir>` | Required. The only writable place. |
| `--own-at <path>` | Linux: show `--own-dir` at this path. macOS refuses a different path. Not a system directory. |
| `--own-ro <rel>` | Repeatable. A path inside `--own-dir` that stays read-only. Must exist and resolve inside. |
| `--workdir <rel>` | Start directory inside `--own-dir`. |
| `--keep-env <A,B,...>` | The environment is exactly these names (if present) plus `PATH` and the proxy variables. Without it, everything is inherited. |
| `--ro <path>` | Repeatable. Read and execute. A missing path stays closed. |
| `--allow-host <host[:port]>` (alias `--allow`), `--preset <name>` | Hosts the proxy tunnels to. With neither there is no proxy. |
| `--proxy-log <file>` | One JSON line per proxy request. |
| `--host-port <p>` | Repeatable. A loopback port outside the sandbox to connect to. |
| `--agent-ports <p\|a-b>` | Repeatable, at most 1024 ports in all. macOS: the ports the command may serve on. |
| `--ephemeral-ports` | macOS: allow binding any loopback port and connecting to the kernel's ephemeral range. No effect on Linux. |
| `--system-tls` | macOS: two Apple certificate services. Used by the judge only. |
| `--linux-net isolated\|shared` | Default `isolated`. `shared` enforces no network rule and says so on stderr. |

Exit status: the command's; 128+N when signal N killed it; 126 when the sandbox could not be set up
(`EXIT_CANNOT_RUN`). SIGTERM, SIGINT and SIGHUP are passed on. After the command ends, remaining output is
waited for up to 500 ms (`RELAY_DRAIN`).

`policy.rs` refuses: `--own-dir` that is `/` or contains the home directory; `--ro` that contains `--own-dir` or
the home directory.

## 4. Policy

| | macOS (`seatbelt.rs`) | Linux (`bwrap.rs`) |
|---|---|---|
| Default | `(deny default)` | empty `tmpfs` root, remounted read-only |
| System | read `/usr`, `/bin`, `/sbin`, `/System`, `/private/etc` and a few named files | read-only `/usr`, `/etc`, `/sys`, `/bin`, `/sbin`, `/lib*`; private `/proc`, minimal `/dev` |
| Writable | `--own-dir`, minus `--own-ro` | `--own-dir` (shown at `--own-at`), `<own>/tmp` as `/tmp` and `/var/tmp` |
| Processes | no listing or signalling of other processes | private pid, ipc and uts namespaces; host name `agent-sandbox` |
| Privileges | as the profile allows | `--cap-drop ALL`, no new privileges |
| Network | only named loopback ports | `--unshare-net`; named host ports bridged |
| Lifetime | | `--die-with-parent`, `--new-session` |

A symlink at `<own>/tmp` is removed and a directory created before the run (`make_own_tmp`).

### Linux bridge

For each `--host-port` and for the proxy port, `run` listens on `<port>.sock` in
`/tmp/agent-sandbox-<pid>/` (mode 0700). That directory is mounted read-only at
`/run/agent-sandbox/sockets`. The first process (`/run/init`) listens on the same port numbers on the sandbox's
loopback and connects each connection to the socket. The command to run is written to the file `command` in that
directory, NUL-separated.

### Proxy

| Request | Reply |
|---|---|
| `CONNECT host:port` allowed | `200 Connection Established`, then a tunnel |
| `CONNECT` to a host or port not allowed; any other method; no complete head within 30 s or over 16 KiB | `403 Forbidden` |
| allowed but the upstream cannot be reached within 15 s | `502 Bad Gateway` |

A rule matches the named host and its subdomains, on port 443 unless the rule names another. An address matches
only itself. Log line: `{"t": <epoch>, "request": "<first line, 200 characters>", "allowed": true|false}`.

The command gets `HTTPS_PROXY`, `HTTP_PROXY`, `https_proxy`, `http_proxy`, `NO_PROXY`, `no_proxy` (loopback
names) and `NODE_USE_ENV_PROXY=1`.

### Presets (`presets.toml`)

| Preset | Hosts |
|---|---|
| `npm` | `registry.npmjs.org` |
| `playwright` | `cdn.playwright.dev`, `playwright.download.prss.microsoft.com` |
| `claude` | `api.anthropic.com` |

Changing the file needs a rebuild and changes `policy_hash`.

## 5. How the harness uses it

```bash
agent-sandbox run --own-dir <work> --workdir workspace --keep-env <names> \
  --own-ro workspace/spec [--own-at /w] \
  --ro ~/.cache/vidi-agent-ms-playwright --ro ~/.dbench/tools \
  --preset npm --preset playwright [--preset claude] \
  [--host-port <model port>] --agent-ports <first>-<last> [--ephemeral-ports] \
  --proxy-log <bench home>/egress/<id>.jsonl -- <client command>
```

(`sandbox.launch`; `--ro` paths only if they exist; `--ephemeral-ports` on macOS only; `--own-at /w` on Linux
only.)

- The model server URL must be on loopback with a port, or `cloud` (`sandbox.world_for`).
- `PATH` is the directories of `node` and the client, `~/.dbench/tools/bin` if present, and system directories
  (`agent_path`).
- Ports: 16 per run, `20000 + 16 * (sha256(work id) mod 600)`.

### Environment allow-list (`sandbox.ENV_ALLOWED`)

A requested name outside the list raises `not on the agent's environment allow-list`.

| Group | Names |
|---|---|
| Base | `PATH`, `HOME`, `TERM` (`dumb`), `PWD`, `OLDPWD` |
| Temp | `TMPDIR`, `TMP`, `TEMP`, `CLAUDE_CODE_TMPDIR` |
| XDG | `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME` |
| Tools | `PLAYWRIGHT_BROWSERS_PATH`, `WRANGLER_SEND_METRICS`, `npm_config_update_notifier` |
| Git | `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL` |
| Ports | `AGENT_PORT_FIRST`, `AGENT_PORT_LAST` |
| Clients | `PI_CODING_AGENT_DIR`, `PI_OFFLINE`, `CLAUDE_CONFIG_DIR`, `DISABLE_AUTOUPDATER`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR` |
| From the harness | `LANG` (default `C.UTF-8`), `LC_ALL` |

### Secrets

Each secret is written to a pipe; the agent's environment holds `<NAME>_FILE_DESCRIPTOR`
(`sandbox.secret_fds`). The harness closes its end after starting the process.

## 6. Build, cache, identity, upgrade

- `sandbox.binary()` uses `$AGENT_SANDBOX_BIN` if set. Else it builds
  `cargo build --release --locked` from the code root into
  `<cache>/<16-hex source hash>/release/agent-sandbox`, where `<cache>` is `$SPEC_BENCH_SANDBOX_CACHE` or
  `<bench home>/agent-sandbox`. Limit 900 s. Needs cargo (1.77 or newer) and, for a first build, access to the
  crate registry.
- The hash covers `Cargo.toml`, `Cargo.lock`, `presets.toml`, `src/**/*.rs` and the platform.
- `python3 sandbox.py build` and `python3 sandbox.py identity` build or report.
- Upgrade: change the source and cut a harness release. Rollback: as for the harness. Old builds stay in the
  cache; deleting a cache directory forces a rebuild.
- `run.json` `sandbox` = `{"mode": "enforced", "version", "platform", "policy_hash"}` or
  `{"mode": "permissive"}`.

## 7. Proving and testing

```bash
benchmarks/spec-bench/harness/prove-sandbox.sh          # or tools/agent-sandbox/prove.sh
cd tools/agent-sandbox && cargo test
cd tools/agent-sandbox && cargo clippy --all-targets -- -D warnings
```

`prove-sandbox.sh` runs a probe through `drive.run_agent`, with canaries outside, and prints PASS or FAIL per
item. It exits 1 on any FAIL. It uses a temporary directory and no benchmark data.

Tests: `tests/policy.rs`, `seatbelt.rs`, `ports.rs`, `bwrap.rs`, `proxy.rs`, `bridge.rs`, `presets.rs`,
`toolchain.rs`, `sandbox.rs` (the real enforcer). Both cargo commands are release checks.

## 8. Known limits

Stated in `tools/agent-sandbox/README.md`; the experiments behind them were not repeated for this manual.

- macOS with `--ephemeral-ports`: the agent can connect to any listener in the ephemeral port range.
- macOS: other processes can connect to the agent's servers. Seatbelt cannot show the run at `/w`.
- Linux: `/proc/self/mountinfo` names the work folder's host path.
- No seccomp filter and no resource limits in the sandbox itself (memory limit comes from
  [containment](harness.md#66-containment-linux-containmentpy)).
- The proxy log can be changed by the machine's own user.

## 9. Documents that disagree with the code

| `tools/agent-sandbox/README.md` | Fact |
|---|---|
| The top says it is proven on Linux, in CI and on a VM, and points to a section "Linux: where it was proven". | No such section; a later section says "Nothing in this crate has run on Linux". One of the two is stale. The repository has no `.github/workflows`. |
| `drive.record_refusal`; "a run that used it cannot be published". | No such function. Permissive mode is refused with `--record` in `run.sh` and `drive.py`; nothing is published. |
| "both clients (pi, Claude Code)". | `clients.CLIENTS` also has OpenCode. |
