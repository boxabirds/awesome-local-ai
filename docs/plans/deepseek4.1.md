# DeepSeek V4.1-Flash-1017 on two DGX Sparks, allocated by Nomad and benchmarked by dbench

**Status:** plan, 4 Dec 2026. Nothing here is downloaded, built, installed or run. Every figure about the model, the engine
and the recipe is somebody else's until a step below measures it. Statements marked **[unverified]** were not checked.

This repository is public. Machines are named by role: **Spark A** (head, rank 0), **Spark B** (worker, rank 1), the
**scheduler host** (Nomad server), the **store** (network storage holding model files), the **harness node** (where the
agent and the tests run). Hostnames, addresses and paths belong in the installation's own private notes.

Background: [the two-Spark recipe](../../horizon/deepseek-v4.1-flash-1017-two-sparks-mia.md), [the model](../../horizon/deepseek-v4.1-flash-1017-vq.md),
[making a Spark a benchmark node](../dgx-spark-node-setup.md), [the dbench manual](../../benchmarking/docs/README.md).

## 1. Why, and what "done" means

Two aims, in the owner's words of 4 Dec 2026: run this model, and use it as "a good excuse to get dbench running using
nomad and nomad allocating those machines and setting them up".

**Why this model.** It is the one candidate left for a 1M-token context on the owner's hardware. On 4 Dec 2026 three engines
were measured with Qwen4-35B-A3B on 24 GB cards and none held 1M: the largest sizes that worked were 131K, 262K and 500K.
DeepSeek's design keeps about 890 bytes of context per token (its paper's figure) against roughly 20,000 for Qwen4, so the
limit that stopped those tests should not apply. That is a reason to test, not a result.

**Done means, in this order:**

1. Nomad places the model on both Sparks and nothing else can be placed there while it runs. No hand-started process, no ssh
   launch from one Spark to the other.
2. A dbench run of the standard pack completes against it, with the run's records naming the engine, the Nomad job and
   both machines.
3. The questions in section 7 have measured answers: the largest context that works, whether a repeated prompt is reused,
   speed at each size, and behaviour under agent load.
4. It can be stopped and started again by one command, and comes back by itself after either Spark restarts.

**Not in scope:** the refusal-removed variant (BLACKFOLD; the owner's notes say no). Moving every existing combination to
Nomad (section 9 lists it as follow-on work). Making this the daily operator model: that is a decision after the results.

## 2. What exists today (read 4 Dec 2026)

| Thing | State | How known |
|---|---|---|
| Nomad on both Sparks | Client 2.1.1, ready, eligible. Drivers: docker, exec. Labels `gpu=gb10`, `arch=arm64`. No host volumes, no devices, no host networks declared | Nomad API |
| Docker on both Sparks | 29.6.2, runtimes `runc` only: **a container cannot use the GPU** | `docker info` |
| Direct link between the Sparks | Up, addressed at both ends, large packets set; RDMA port active on both | `ip`, `ibv_devinfo` |
| Memory | 121 GiB total on each, about 117 GiB available with nothing running | `free` |
| Disk | About 2.1 TB and 2.5 TB free | `df` |
| sudo | Needs a password on both. No passwordless sudo anywhere in the installation | `sudo -n` |
| dbench on both Sparks | `dbench serve` running as a user service, outside Nomad | `systemctl --user` |
| dbench and Nomad | **No connection at all.** No dbench code mentions Nomad | `git grep` |
| The harness and a model server on another machine | **Not supported.** `run.sh` talks to `127.0.0.1:$BENCH_PORT`; the only server-less backend is the cloud one (`BACKEND=anthropic`) | `benchmarks/spec-bench/harness/run.sh` |
| The two Sparks' OS versions | Differ | read earlier the same week |
| The recipe | Parked by the owner on 22 Oct 2026 "to settle". On 4 Dec its repository showed 123 commits and 25 open issues; on 5 Dec the hang on a sub-agent tool call was closed, and the crash with four agent streams at 100K+ and the cache eviction of the main conversation were still open (section 4) | repository page, issue list |

## 3. The design

### 3.1 Three layers, each a Nomad job

```
          scheduler host (Nomad server)
                    |
   +----------------+-----------------------------+
   |                                              |
 job: deepseek-v41-flash-tp2 (service)        job: one dbench run (batch)
   group rank0 -> Spark A                       group harness -> harness node
   group rank1 -> Spark B                         waits for the service to be healthy,
   registers service "deepseek-v41-flash"         reads its address from Nomad,
   health check on the API                        runs the harness, saves the run
```

1. **Node preparation** is not a job: it is a script per Spark, run once with the owner's sudo (section 5, DS-10 to DS-14).
2. **The model server** is one Nomad service job with two groups, one per Spark, each constrained to its machine. Each group
   reserves nearly all the machine's memory, so the scheduler will place nothing else there. Prestart tasks check the link,
   the files and free memory, and fail the allocation with a plain message if a check fails.
3. **A dbench run** is a Nomad batch job on the harness node. It declares that it needs the service, so the run cannot start
   on a model that is not there, and two runs cannot share one model unless that is asked for.

### 3.2 What changes from the recipe as published

The recipe expects a person and standing root permissions. Under Nomad neither is acceptable.

| The recipe does this | Here instead | Open risk |
|---|---|---|
| Head starts the worker over passwordless ssh | Each rank is its own Nomad task on its own Spark. No ssh between the Sparks | **[unverified]** that the launcher can be split this way. Read `start.sh` at a pinned commit first (DS-01). If rank 1 must be started by rank 0, this design does not work as drawn |
| Passwordless sudo for some commands, a root service, a network hook | One node-preparation script run once by the owner with sudo; nothing standing | **[unverified]** which commands need root at every start (GPU clock lock, cache drop). Anything needed at every start must become a root-owned unit installed once, or be dropped and its cost measured |
| `docker run` by hand, image by tag | Nomad's docker driver, image pinned by digest | The driver must be allowed the NVIDIA runtime, host networking, the RDMA devices and locked memory (DS-12). Exact option names for Nomad 2.1 **[unverified]** |
| API on every interface, key optional | Bound to the node's private address only; reached through Nomad's service lookup | Whether the engine can bind one address **[unverified]** |
| No return after a reboot; one channel stays broken after a link drop | Nomad restarts a task whose health check fails | The health check must fail when the link channel is broken, not only when the port is closed. To be designed from what the engine exposes (DS-23) |

### 3.3 How dbench gets its resources: a provider seam (owner's decision, 5 Dec)

Nomad does not become a prerequisite of dbench, and there is no second product. dbench asks a **resource provider** for one
thing: a running endpoint for this stack on this class of hardware, a description of what was given, and its release
afterwards. Two providers live in the repository:

| Provider | What it does | Who uses it |
|---|---|---|
| `local` | Today's behaviour, unchanged: the harness starts the server on its own machine and talks to loopback | One machine, no scheduler |
| `nomad` | Submits the stack's Nomad job, waits for healthy, reads the service's address from Nomad, stops the job after the run unless told to keep it | An installation that allocates machines with Nomad |

- **The agent still talks to loopback** under both: the harness's local metering proxy points at whatever address the
  provider returned, so the sandbox rules do not change. Precedent in the code: the cloud backend already runs with no
  local server.
- **Hardware is named by class, never by host.** A combination's machine segment (`dgx-spark`, `dgx-spark-x2`) is the
  class. The `nomad` provider turns a class into label constraints on the job; the installation labels its nodes. With one
  node of a class the run gets that node; with several it gets whichever Nomad counts as free. The class-to-labels table
  is public; which machine carries which label is not.
- **"Free" is Nomad's bookkeeping.** A stack's job must reserve the memory it really uses, or Nomad will place two things
  on one machine. Each combination's job file states its reservation and where the number was measured.
- **One scheduler per node.** `dbench serve` has its own queue, which Nomad cannot see. On a node that Nomad allocates,
  that queue is off; `dbench serve` stays only for what the collector needs (files, code, change feed). **[owner to
  confirm]**
- **With the `nomad` provider the run itself is a Nomad batch job** submitted by `dbench submit` and placed on the harness
  node.
- **The provider's description goes into the run records:** for `nomad`, the job's version, allocation ids, node ids, the
  engine and image digest, and the link's speed at start. Without these a result cannot be tied to what produced it.

The combination: `combinations/deepseek/4.1/flash-1017/ubuntu/dgx-spark-x2/tensorfold-pi/`. `dgx-spark-x2` is a new machine
class: two units as one. `lib/select.sh` must never offer it to a single Spark.

New code is Rust where it is in `dbench`, and shell or Python where it is in the harness, as now. The dbench manual and the
benchmark guide change in the same work (node, harness, job lifecycle, packs and combinations, installation); installation
gains "with Nomad" as an optional section, not a prerequisite.

### 3.4 Where the harness runs

Not on a Spark. The recipe refuses to start with less than 112 GiB free on each unit, and a unit has about 117 GiB free when
idle, so about 5 GiB would remain (arithmetic, not measured). The agent alone would probably fit. The harness is more than
the agent: Chromium, Playwright, a dev server, `npm ci` and test servers. Its own guards settle it: it stops a run when
free memory falls below 8 % of the machine (about 9.5 GiB here), and caps the agent's session at available memory minus
4 GiB. With the model loaded the first guard is already tripped. The recipe also warns that a rank which takes all memory
freezes the unit until a power cycle, so nothing else should compete there.

So the harness node is a third machine, and its link to Spark A is ordinary networking. That adds network latency to every
request, which must be measured once and recorded (DS-31), because no other combination has it.

## 4. Decisions

| # | Problem | Decision |
|---|---|---|
| D1 | The model takes both Sparks entirely. No other benchmark or model can run on either while it is up | **Approved, 5 Dec.** The pair is reserved only while a run or a session is active; the Nomad job is stopped otherwise |
| D2 | The recipe wants standing root permissions and ssh between the Sparks | **Approved, 5 Dec.** Both refused; one sudo-run preparation script and one Nomad task per Spark (3.2). If DS-01 shows that cannot work, back to the owner with the minimum |
| D3 | dbench has no Nomad support and the harness only accepts a server on loopback | **Decided, 5 Dec:** a provider seam inside dbench, `local` and `nomad` (3.3). Nomad is not a prerequisite |
| D4 | The compiled GPU kernels in the recipe's image come without source, and the image is published by tag | **Accepted, 5 Dec.** Pin by digest, no extra privileges where possible, no secrets on the Sparks. Revisit before any personal data goes near it |
| D5 | The recipe was parked on 22 Oct for open defects | **Open.** State read 5 Dec, titles only, below |
| D6 | The harness node: which machine | **Open.** The installation's choice; see 3.4 for why it is not a Spark |

### The recipe's issues, read 5 Dec (titles and state only, not the threads)

| Issue | State | What it is |
|---|---|---|
| #34 | Closed 26 Oct | Whole system hangs when a sub-agent runs a local tool call |
| #18 | Closed 24 Oct | With prefill interleave on and several long prompts queued, no request gets a first token |
| #36 | **Open**, last activity 22 Nov | Rank 0 segfault with 4 agent streams and 100-130K-token prompts |
| #27, #16 | **Open**, last activity 6 Nov | Prompt cache drops an agent's idle main conversation, or the previous turn's prefix. Our harness depends on reuse across turns |
| #74, #47 | **Open**, opened after parking | Hard lockups of one or both units under long-session load (kernel freeze) |
| #145 | **Open**, 21 Nov | Rank 0 segfault while serving (use after free) |
| #75 | **Open**, 28 Oct | An idle long conversation resumes at 26,624 tokens and reads about 240K again |
| #84 | **Open**, 30 Oct | A client that times out during reading loses the whole pass |
| #148 | Open, 3 Dec (a data point, not a defect) | A user reports the 1M window working, recall to 1.04M tokens |

By the test this plan set for D5 (the parked defects closed, or not reachable in our use), the recipe does not pass today:
#36, #27 and #16 are open and all three are on the path of an agent run. DS-01 reads the threads to see whether a fix or
a setting avoids them. The lockups matter most for an installation left unattended.

## 5. Steps

Order is by dependency and by cost: the cheap proofs come before the 400 GB download. Every step that changes a machine is
a script (dry run by default, `--apply`, safe to re-run, PASS, FAIL or SKIP), with a test written first. IDs are never reused.

### Read and prove (changes nothing)

| ID | Step | Done when |
|---|---|---|
| DS-01 | Read the recipe at one pinned commit: `start.sh`, the launcher, the container entry point, every use of sudo and ssh, how rank 1 is started, what it binds to, what it exposes for health. Read the open issues | A written answer to each **[unverified]** in 3.2, and the state of the three October issues |
| DS-02 | Read the Nomad 2.1 docker-driver documentation for: NVIDIA runtime, host networking, device mounts, locked memory, capabilities | The exact client settings and job stanzas, with the page for each |
| DS-03 | Present D1 to D6 with DS-01 and DS-02's findings | The owner's answers recorded here |

### Prepare the two Sparks (owner's sudo, once each)

| ID | Step | Done when |
|---|---|---|
| DS-10 | Bring both Sparks to the same OS version, or record why not | Same version read from both, or a note |
| DS-11 | Docker: install and register the NVIDIA container runtime | A container on each Spark prints the GPU with `nvidia-smi` |
| DS-12 | Nomad client: allow that runtime, host networking, the RDMA devices and locked memory; declare a host volume for model files; add labels `pair=<name>`, `rank=0` or `1`, `link=<speed>` | Nomad's API shows the volume and labels on both; a job asking for them is placed |
| DS-13 | Whatever DS-01 found needs root at every start, as a root-owned unit installed once | The unit is active after a reboot, on both |
| DS-14 | Take the Sparks' existing `dbench serve` GPU work under the same rule: nothing uses the GPU there outside Nomad | No model server on either Spark that Nomad did not start |

### Prove the plumbing with small jobs (before any large download)

| ID | Step | Done when |
|---|---|---|
| DS-20 | Nomad job: a GPU container on each Spark | Both allocations print the GPU and exit 0 |
| DS-21 | Nomad job: two groups, one per Spark, that pass data over the direct link by RDMA (the standard `perftest` tools) | A measured rate, recorded with its date; both tasks ran without privileges beyond those in DS-12 |
| DS-22 | Pull the link's cable during DS-21, put it back | What Nomad saw and did is written down; this sets what the real job's health check must detect |
| DS-23 | Design the model job's health check from DS-01 and DS-22 | A check that fails when a rank or the link channel is gone |

### Files

| ID | Step | Done when |
|---|---|---|
| DS-30 | Listing file: every shard of the 2.9-bit checkpoint and the two lookup-table shards, with revision and SHA-256 (about 196 GiB and about 203 GB by the recipe's figures) | Listing committed; sizes sum to the published totals |
| DS-31 | Download **once**, to the store; then copy to each Spark's local disk from the store, never from the internet again. Between the Sparks use the direct link with several streams. The lookup tables must be on local SSD (the recipe reports reads ten times slower over network storage) | Every file on each Spark matches its SHA-256; free disk recorded |
| DS-32 | Build or pull the engine image, pinned by digest, on both | Same digest on both; engine version read back |

### The model as a Nomad job

| ID | Step | Done when |
|---|---|---|
| DS-40 | The job file (two groups, constraints, memory reservation, prestart checks, service registration, health check, private address only) with tests of the file itself | `nomad job plan` places one group on each Spark and nothing else fits beside it |
| DS-41 | Start it at a modest context first | Healthy; chat and tool-call checks pass from the harness node |
| DS-42 | Stop, start, and restart each Spark in turn | Comes back healthy by itself each time; what did not is listed |

### Measure it (section 7), then dbench

| ID | Step | Done when |
|---|---|---|
| DS-50 | The measurements in section 7, by script, results in the combination's README | Every row filled or marked failed with the error |
| DS-60 | The provider seam in the harness, test first: `local` keeps every existing test passing unchanged; `nomad` added behind it; the class-to-labels table; the combination's `config.sh`, `profiles.tsv`, `help.txt`, `README.md` | Harness tests pass under `local` with no Nomad installed; a dry run under `nomad` prints the service's address |
| DS-61 | One story of the standard pack, watched | Passes or fails for a reason that is the model's, not the plumbing's |
| DS-62 | Under the `nomad` provider, the run as a Nomad batch job from `dbench submit`, with the node's own queue off; records carry the fields in 3.3 | A full run collected into the lake with those fields |
| DS-63 | Manual and guide updated; the horizon notes' status changed from parked | Pages listed in the report |

## 6. Risks, stated plainly

- **One author, young engine.** The engine is pinned to a commit of a project in maintenance upstream, with patches. If it
  breaks there may be nobody to ask.
- **Every published score is for the full model.** This is a 2.9-bit compression with no published measure of what that
  costs in generation quality. A result here is a result for this compression only.
- **Freeze risk.** The recipe's own README says a rank can take all shared memory and the machine then needs a power cycle,
  and calls its guard "a brake, not a guarantee". A power cycle needs hands. During any period with nobody on site the job
  stays stopped unless a remote power switch exists.
- **Claims of 1M context have failed here before.** Two of three engines tested on 4 Dec 2026 advertised it and neither
  delivered. Treat the figure as unproven until DS-50.
- **Hands-on reports of the model fall short of its vendor scores** in at least one write-up. The benchmark is the answer,
  not the leaderboard.
- **Agent load is where reports of trouble cluster:** out-of-memory with concurrent long requests, sub-agents reduced to
  one at a time. Our harness uses sub-agents.
- **Latency between the harness node and the model** is new to this combination and makes its timings not directly
  comparable with combinations where both are on one machine.

## 7. What gets measured (DS-50)

Each with thinking on, three repeats, median and range, and the date.

| Question | How |
|---|---|
| Largest context that works | Speed check behind 50K, 230K, 500K, 900K tokens of filler, then 1M. Stop at the first failure and record the error text |
| Is a repeated prompt reused | First-piece time on the first and the last repeat at each size |
| Writing and reading speed at each size | From the same runs; the server's own figure beside the client's |
| Does it find a fact planted deep | One fact placed early in the filler at each size, asked for at the end |
| Tool calls | Structured calls, a newline kept inside a string argument, several calls in one turn, a call from a sub-agent |
| Two and four requests at once, long prompts | The case in the October crash report |
| Memory left on each Spark while serving | Read during each run |
| Round-trip time harness node to model | Once per run, recorded |
| Recovery | Link pulled while serving; one Spark restarted while serving |

Comparison targets, same pack and stories: Qwen4-35B-A3B and Qwen3.8-Flash-Next on their existing combinations.

## 8. What this plan does not know

- Whether the launcher can be split into one task per machine (DS-01). The design depends on it.
- The exact Nomad 2.1 settings (DS-02).
- Whether the October issues are fixed.
- The real memory left on Spark A while serving, so whether anything else can share the pair.
- Whether the engine has a drafter that works here, and whether its prompt reuse survives sub-agents.
- How long anything takes. There is no basis for an estimate; the order above is what is known.

## 9. Follow-on work this opens (not part of this plan)

- Every other combination's model server as a Nomad job, so dbench never starts a server itself.
- GPU booking in Nomad by device instead of by memory reservation and labels.
- The same two-group pattern for any other model that spans machines.
