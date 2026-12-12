# Working in this repository

## Nothing reaches another project without asking

This repository is public, and every push is visible to the world under the owner's name. Never cause anything to appear on another project's GitHub (issues, pull requests, discussions, commits) without asking first and getting a clear yes. That includes indirect ways:

- **Commit messages must not reference other repositories' issues or pull requests.** Don't write `owner/repo#123`, `#123` meant for another project, or a github.com issue or pull-request URL in a commit message. GitHub copies the reference, with the whole commit message, onto that issue's timeline, and it can't be removed without rewriting history. To mention one, write it in plain words: "gufo issue 304".
- Links to other projects' issues inside committed documents are fine: GitHub doesn't cross-reference file contents.
- No issues, comments, pull requests, forks or reactions on other projects unless the owner asks for that specific action.

Why: on 28 September 2026 three commit messages saying `gufo-org/gufo#304` put this repository's internal notes (run names, harness constants, session links) on the timeline of an issue the owner had filed with the gufo maintainers, where they meant nothing to anyone.

## Every bug fix starts with a test that reproduces it

For any change to code in this repository, a bug fix begins with a test that fails because of the bug. Run it and see it fail for the reason you expect. Then fix the code until that test passes, and run the module's other tests. If the fix already exists when you find the bug (someone else's change fixed it, say), still write the test, and prove it would catch the bug: run it against the broken version, from git history or with the bug put back in a scratch copy. A test that has never been seen to fail proves nothing.

Where the failure happens late in a long run (the end of a story, after hours), the test must reach the same code in seconds. Prefer a focused test of the exact path to an end-to-end one; keep the end-to-end test as well where one exists.

Why: on 30 September 2026 a change to time accounting rebound the variable that held the story's held-out result. Every story then crashed after scoring and before its record was saved, and the mlx-serve v2-r2 run used up all three restarts on story 4. No test exercised that path before the run started.

## A fault found by looking is still a bug, and still starts with a test

The rule above covers a bug someone reports. This one covers the bug you find yourself, by opening the page in a
browser, running the tool, or reading the output of what you have just built. The temptation is to fix it on the
spot, because you are already looking at it and the fix is obvious. Don't.

**Write the test that fails because of it first**, at the level that would have caught it, and see it fail for that
reason. Then fix. A fault that the suite could not see is two defects: the fault, and the gap in the suite that let
it through. Fixing only the first leaves the second, and the next change walks into it.

The test has to assert the thing that was actually wrong — what the page renders, what the command prints — not that
the component exists or the function was called. A test that would have passed while the bug was present is not the
test.

Why: on 5 October 2026 three faults in one afternoon's work on the combination page were found only by opening it,
while 818 unit tests and 566 end-to-end tests were green for all three: an edit whose string did not match, so an
import was never added and the page rendered nothing; a block of CSS inserted inside the wrong rule, so the new panel
had no styling; and a helper function shadowed by a prop of the same name. Each was fixed in a minute. None of the
three left a test behind until this rule was written.

## Presenting to the owner

When reporting, keep information separate from requests for action. Put what happened and what was found under one heading. Put what needs the owner (decisions, approvals, things only they can do) under another, so neither has to be dug out of the other.

When problems lead to recommended actions, give each one as:

- **Problem:** what is wrong, with the evidence.
- **Recommended solution:** the change that would address it.
- **Proposed actions:** the concrete steps, marked with whether each needs the owner's approval.

## Never reset a bench checkout

A bench machine's repository is where the harness writes a run's records. `git reset --hard`,
`git checkout -- .`, `git clean -fd` and anything else that discards work are forbidden there. Use
`git pull --ff-only` and let it fail: a refusal costs a retry, a reset costs results.

Since story 23's release (7 November 2026) the harness commits and pushes nothing: a run's records, scores
included, stay in its folder until the collector takes them to the lake through the node's API, and its code stays
in the run's own repository in the work folder, which the node serves to the lake. The checkout's own history no
longer holds a run's only copy of anything. What a reset or a clean can still destroy is a run folder the collector
has not yet pulled (it pulls on a cadence), and the uncommitted state of a run in progress. The rule stands for them.

Why: on 6 October 2026 a session ran `git reset --hard origin/main` twice on a live bench checkout to pick up a
config change, while a benchmark was running in it. Nothing was lost, because both prior HEADs happened to be
ancestors of origin/main. Four days earlier, in A-044, fourteen story records sat unpushed on a machine for
twenty hours; the same command then would have deleted all of them. `--ff-only` would have done the job both
times.

## No branches

Never create a branch: not local, not remote, not temporary, not in a scratch clone, and not "to keep main safe". Work on the checked-out branch (main) and commit there. That rules out `git checkout -b`, `git switch -c`, `git checkout -B`, `git branch <name>`, `git worktree add` without `--detach`, and pushing to any new remote branch. Agents and subagents follow the same rule. If some work seems to need isolation, ask the owner first.

Why: the owner works on main only. During the 30 September 2026 history rewrite a temporary `local-main` branch was created in a scratch clone, against this rule.

## New code bases are Rust

A new code base (a new tool, service, library or program) is written in Rust, unless the owner agrees that another language is needed.

An existing code base keeps its language. Any work inside it, new files and modules included, is written in that language: the harness's Python stays Python. Nothing is rewritten into Rust unless the owner asks.

One behaviour is never built twice in two languages. When a program needs something that another program already does, it runs that program and reads its output (JSON). Two implementations drift, and then need a test suite just to stay equal.

Why: the owner, 16 Oct 2026: "Python only when necessary. it's a resource hungry language that is easy to make mistakes in. Its NOT a good agentic language." The case that prompted it: the shared lake reader (story 21) was a new library designed as a Rust crate plus a Python copy. The Python copy was built, differed from the Rust crate in three behaviours, and was dropped the same day; Python callers run the `bench-lake` command. On 3 Nov 2026 the owner made clear the rule is for new code bases only, after the earlier wording ("a new module ... is Rust") was read as covering new modules inside the existing Python harness.

## Refactor DELETE FIRST

Refactoring breaks things easily, so all refactoring in this repository follows three steps, in order. The unit of deletion is **the code that depends on the thing being replaced**, not the function or file around it. Name those statements first: the **cut statements** (a call to a git command, a path built from a checkout) and the statements that use their results.

1. **Prove coverage of the cut statements and what depends on them.** Assert 100% test coverage (lines and branches) of the cut statements and of the code that consumes their results, with exhaustive test fixtures. The fixtures must include the ways the old code can go wrong and the properties it gave for free (a consistent snapshot, an atomic write, one copy per id), because nothing else asserts those. If coverage is short, write the missing tests first, against the code as it is, until it is complete. Never refactor code that isn't covered.
2. **Delete first.** Delete the cut statements only, and put a stand-in that raises where each one was. Everything else in the function stays as it is. The tests stay, and the ones that depend on the cut now fail. A cut that makes no test fail has found a coverage gap: go back to step 1. When a whole function is the thing being replaced (a push helper, a function that only turns a checkout path into an id), the whole function is the cut: delete its body and leave the signature as a stub.
3. **Rebuild step by step.** Put new code in place of each stand-in, in the new design, piece by piece, until every test passes again.

Why: moving working code around keeps its untested assumptions and hides what was lost. Deleting the dependent code makes the tests the only definition of its behaviour, so whatever they don't pin down is found in step 1, before the refactor, and not on a live run after it. Deleting only what depends on the replaced code keeps the rest of the program working code, so the change stays small and the tests that fail are the ones that should.

History: until 16 October 2026 this section said to delete all the code and leave only the signatures, and the refactor tool did that per function (about 3,200 lines across 112 sites, including two functions of over 200 lines with a handful of git lines each). The owner: "I'm not saying delete all the code everywhere, I'm saying delete the code that depends on the code that has to be refactored."

## Least privilege

Apply the principle of least privilege for all resource access. Deny by default and allow only what the task needs: files, network, processes, credentials, tokens and tool permissions alike. A list of things to hide is the wrong shape, because it only covers what someone has already thought of.

Why: the agent sandbox allowed everything and denied a list of paths. Each leak in the week of 28 September 2026 was a path nobody had listed: a file share holding a clone of this repo, other runs' leftovers in `/tmp`, and `~/node_modules`, which gave a build a package it never declared and cost a run its score. Since 1 October 2026 the agent runs in `tools/agent-sandbox`, which allows only what the run is given (its own directory, a read-only toolchain, an allow-listed environment and network); the allow-everything sandbox is gone, and a run that did not use the new one cannot be published.

## The app shows results, never its own faults

The benchmarker (and anything else a person reads results in) presents benchmark results. It never shows its own or the harness's bugs, diagnoses, likely causes, remedies, shell commands or instructions to the reader, and it has no "needs you" list. Where a figure is unreliable or missing because of an internal fault, it shows as not available, the same as any other missing figure, with nothing about why. A run that an internal fault spoiled (marked invalid) does not appear in the app at all.

Operational observations are not faults and may be shown: an idle machine, a queue's length, a story far slower than its stack's median, a series that has finished. They are facts found in the data of normal operation, stated with their numbers and no cause, remedy or instruction. The test is whether it could be written from the benchmark's own results and schedule without knowing what is broken: if it needs an explanation of a fault, it is a bug and goes to the log (the owner, 3 Oct 2026: "bugs in the app should be logged; operational observations are data insights from normal operation").

Internal faults go where they are worked on: the monitor's log (`ops/anomaly-tracking.md`), tests, and fixes. The fix for a fault is to make the system repair itself or not fail, not to explain the fault better on screen.

Why: on 1 October 2026 the dashboard listed skipped re-scores and failed time-accounting checks under "Needs you", with causes and commands to run on bench machines, and then explained them at greater length. The owner: "Apps don't share their bugs with users like this. Stop it. Everywhere."

## Keep the dbench manual current

The manual in `benchmarking/docs/` says how the dbench suite works, in enough detail to repair any part of it. It is kept up to
date when changes are made, with judgement about how much each batch of changes matters: a wrong page is worse than a missing one.

Judge each batch of work (what a session or a series of commits changed, not every edit):

| The change | What to do |
|---|---|
| Alters what a person repairing or installing relies on: commands, flags, routes, ports, file formats, database schemas, states, error codes, configuration, units, install or upgrade steps, where data lives, backup and restore, security limits; or a component is added, moved or removed | **Update in the same session**, including affected diagrams and explainers |
| Changes how something works inside, and the manual describes that inner working | Fix any sentence or diagram that is now false. Add detail only if a repairer would need it |
| Tests, refactoring with the same behaviour, wording, formatting | No update, unless a cited file or function moved |

- Never leave a page stating something known to be false. If it cannot be updated now, mark that passage "out of date" with the date
  and the reason.
- Check every statement against the code before writing it; mark what is unverified. Check that changed diagrams still render.
- This repository is public: roles and placeholders only, no machine names, addresses, user paths or secrets.
- Move the "describes commit" line in the manual's `README.md` only after the changes up to that commit have been considered.
- At the end of the work, say which pages changed, or why none needed to.

## Keep the benchmark guide current

`benchmarks/docs/guide/index.html` is the interactive guide to how the benchmark system works: its concepts, entities and their relationships, components, key flows and the operational insights that illustrate them. Whenever you make a major change to the benchmark system, update the guide in the same piece of work, and update the insights it embeds when a new analysis is added. Major means: a new or removed entity, component or flow; a change to how a run, a story, a stop or finish rule, scoring, a sandbox boundary, a release or the benchmarker's presentation works; a new combination kind; a change to what is measured or reported. The guide's own `README.md` lists where each entity, flow and insight lives and what to check. Say in the final report what you changed in the guide, or that nothing needed changing and why.

Why: on 1 October 2026 the system's rules changed several times in a day (what ends a story, what the agent can see, how a score is made, what the app shows) while the only documentation was the code and a long conversation. A guide that is not updated with the system is wrong the first time someone relies on it.

## Check a strategic insight before saying it

A strategic insight is any claim that would change a decision: which combination is better, what to run next, what to stop
running, whether something is worth building. Before one is said to the owner, it is checked, and the check is reported with
it. Three rules, in order of how often they are broken:

1. **A surprising absence in the data is a fault in the reading until proved otherwise.** "No run has a score", "no stack
   records this", "nothing has that field" is almost always the wrong field, the wrong key or the wrong filter. Find where
   the figure really lives before building anything on its absence. Never route around it with a substitute metric.
2. **Check the figure against something independent.** The app's own screen, another field in the record, a count from the
   raw files. One query is not a finding. If the two disagree, say so and stop.
3. **Name the metric exactly, and where it came from.** "Median score of record, `scores[suite].passed` of 75, over 6
   finished runs" is a figure a reader can check. "79%" is not, and a figure computed as a fallback is not a headline.

The same care applies to anything that names a person or their work. This repository is public and its model repositories
belong to real people. A judgement on someone's quantisation, engine or fine-tune is a published judgement on their work, and
it must rest on the figure the benchmark actually recorded.

Why: on 3 October 2026 the owner was told that ddalcu's mlx-serve quantisation was 3.8 times more verbose and bought no
quality, on a per-story average invented as a fallback after looking for the score of record in the wrong field and
concluding that none of the three local combinations had one. The real scores were there, keyed by suite version, and said
the opposite: that quantisation was the **best** local combination, 69.5 of 75 against gufo's 66. The owner: "your laziness
was at fault", and the name was "held in vain".

## A smoke run takes ten minutes or less

A smoke run is a check that finishes in ten minutes or less: the engine starts, answers a request, returns a tool call, reuses a prompt. Anything longer is not a smoke run and must not be called one or run as one. A benchmark story is never a smoke run, recorded or not: a story takes as long as the stories of a normal run.

For an engine or client version change, the check before a series is the short one (the installer's own smoke test, or a few requests against the server). Then queue the series and watch its first story; a problem shows there as soon as it would in a separate story, and the machine's time is not spent twice.

Why: on 2 October 2026 an unrecorded "smoke" story for mlx-serve 26.10.1 ran for an hour on the M5 Max before the five-run series it was holding up. The owner had not asked for it: "it's not necessary to do a smoke run when it takes as long as a normal run! that's not smoke!"

## Every coding agent has its own parser, and the smoke test proves it

A combination names a coding agent (pi, OpenCode, Claude Code, and any other we add, such as a DeepSeek harness). Each agent writes its own event stream, in its own shape, and everything the harness decides from a session (the final reply, the `STORY n DONE <hash>` line, tool calls, tokens, errors, the conversation profile) is read from that stream. There is no generic parser. Before a combination with a given agent is queued:

- **A parser exists for that agent**, in the harness's client adapter, for every reader of the stream: the final reply (`drive.final_reply_text`), the scan of steps, tokens and errors (`scan`), and ingestion into the conversation database. A reader that handles only one agent's shape returns nothing for another's, and nothing is not an error: it looks like an agent that never finished.
- **The smoke test runs the real agent and checks the parser's output**, not only that the agent ran: the harness's own reader must find the agent's final reply and its DONE line in the stream the agent really wrote, and the scan must count its steps and tokens. A smoke that checks only the file the agent wrote cannot see a missing parser.
- **A new agent adds a recorded-stream test first**: a real stream from the agent, kept as a fixture, with the reply, the DONE line and the token counts it must yield.

Why: on 8 October 2026 the gufo-opencode series started with an OpenCode smoke that passed (the file was written), but `final_reply_text` knew only pi's and Claude Code's event shape. Story 1 finished with `STORY 1 DONE <hash>`, a clean tree and held-out 6/6, and was recorded PARTIAL after a stop message, 30 minutes in. The conversation profile was empty for the same reason. Every story of the series would have been the same, and the first hour was lost.
