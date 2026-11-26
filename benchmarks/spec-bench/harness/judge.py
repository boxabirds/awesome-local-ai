# /// script
# requires-python = ">=3.11"
# ///
"""Grade two finished runs blind, end to end, with a sandboxed judge. macOS and Linux.

    uv run judge.py --name <name> \\
        --build opus=benchmarks/reference/vidi/opus-5.5/run-2 \\
        --build pi03=combinations/qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi/benchmarks/vidi/canvas-pi-03 \\
        --label codex-<model>-high --model <model> [--effort high] [--repeat 2]

One command does the whole flow, so no human has to type an instruction to the judge:
1. Takes everything from the lake (story 23: each --build names a run id, read through bench-lake from the copy
   the lake prefers; never a checkout, never the machines that ran them): the app at the commit its score was
   taken on (the lake's code repository, else the record's `workspace/` folder), the commit log
   (`workspace-git-log.txt`), each story's completion claims and the final held-out results (the record's, else
   the private repo's copy under the run id).
2. Builds the blinded package (grading_package.py) in <private>/state/judging/<name>/package. The
   key goes to <private>/state/keys/<name>.json. state/ is git-ignored, so neither is ever committed.
3. Installs the builds' and the held-out suite's dependencies, because the judge gets no internet. Each install
   runs in tools/agent-sandbox with the npm registry only: a build's install scripts are the model's.
4. For each repeat, clones the package and runs the judge (Codex, non-interactive) inside
   tools/agent-sandbox: it can read and write only its package, its own tool config and a scratch
   home. Its only route out is the sandbox's proxy, to the model API's hosts and nothing else. It
   gets the kickoff message and nothing more.
5. Collects its four output files and its transcript into state/judging/<name>/results/<label>-rN/,
   and un-blinds them with judge_collect.py (which also checks the transcript for reads outside the
   package).

--repeat 2 runs the judge twice on the same package, independently, so the gap between the two
gradings measures the judge's own noise.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import benchlake  # noqa: E402
import claims  # noqa: E402
import gates  # noqa: E402
import heldout  # noqa: E402
import hostenv  # noqa: E402
import judge_prep  # noqa: E402
import packdir  # noqa: E402
import sandbox  # noqa: E402

OUTPUTS = ("build-A.jsonl", "build-B.jsonl", "test-faults.jsonl", "summary.md")
JUDGE_ACCEPT_PORT = 19787
BUSY_PORTS = "8787, 18787 and 18788"
MODEL_API_HOSTS = ("chatgpt.com", "openai.com")
# The ports a judge may serve on and reach (macOS; the range the kickoff's ACCEPT_PORT is in).
JUDGE_PORTS = f"{JUDGE_ACCEPT_PORT}-{JUDGE_ACCEPT_PORT + 12}"
NPM_PRESET = "npm"  # tools/agent-sandbox/presets.toml: the npm registry and nothing else
ENV_PASSED = ("PATH", "LANG", "LC_ALL")  # the only things taken from the caller's environment
sandbox_tmp = Path("tmp")  # agent-sandbox's name for a run's own temp directory
ACCEPTANCE_FILES = ("package.json", "package-lock.json", "playwright.config.ts")

KICKOFF = f"""Read `GRADING.md` in this folder and follow it exactly. Work only from files in this folder.
Write your output files (`build-A.jsonl`, `build-B.jsonl`, `test-faults.jsonl`, `summary.md`) in
this folder. Every dependency is already installed, including the held-out suite's in
`acceptance/`; there is no internet access. When you run a build or the held-out tests (step 5),
set `ACCEPT_PORT={JUDGE_ACCEPT_PORT}` and don't use ports {BUSY_PORTS} for anything you start: a
benchmark may be running on this machine."""


def work_dir_name(record: str) -> str:
    """The harness names a run's work dir after its record path, without the combinations/ prefix."""
    rel = record.strip("/").removeprefix("combinations/")
    return rel.replace("/", "__")


def last_accept(record: Path) -> Path:
    """The run's final held-out results: a whole-run re-score if there is one, else the last story's. Where
    heldout.find finds them: in the record on the machine that ran it, else in the private repo's copy."""
    for final in ("accept-final.json", "accept.json"):
        if (found := heldout.find(record, final)):
            return found
    stories = heldout.result_dirs(record)
    if not stories:
        raise SystemExit(f"{record}: no stories/NN/accept.json, here or in the private repo's copy")
    return heldout.find(record, f"stories/{stories[-1].name}/accept.json")


def scorer_fault(accept: Path) -> str | None:
    """Why a run's final held-out results say nothing about the build, or None. A judge given them
    would grade a machine fault as the build's."""
    d = json.loads(accept.read_text())
    tests = d.get("tests") or []
    return d.get("harness_fault") or gates.harness_fault(tests, d.get("runner_tail") or "")


def scored_commit(record: Path) -> str:
    """The commit the run's final held-out score was taken on: the last story's recorded commit."""
    d = json.loads((record / "metrics.json").read_text())
    st = d["stories"]
    stories = st.values() if isinstance(st, dict) else st
    commits = [s["commit"] for s in stories if s.get("commit")]
    if not commits:
        raise SystemExit(f"{record}: no story commit recorded")
    return commits[-1]


def record_workspace(record: Path, dest: Path) -> None:
    """The run's final workspace from its record, as a one-commit git repo (grading_package archives
    HEAD). Refuses a snapshot that isn't the commit the final score was taken on. The app is read from the lake's code
    repository (bench-lake workspace, story 23), at the story the score was taken on; a run the lake has no code for
    but with a workspace/ folder (a run from before the bundle, a hand-built reference run) is read from the folder."""
    log = (record / "workspace-git-log.txt").read_text()
    head = log.split("\n", 1)[0].split()[-1]
    scored = scored_commit(record)
    if not (head.startswith(scored[:7]) or scored.startswith(head[:7])):
        raise SystemExit(f"{record}: the workspace snapshot is {head[:7]}, but the score was taken on {scored[:7]}")
    if not copy_scored_tree(record, scored, dest):
        if not (record / judge_prep.MIRROR).is_dir():
            raise SystemExit(f"{record}: the lake has no code for the story the score was taken on ({scored[:7]}) and "
                             f"there is no {judge_prep.MIRROR}/ folder")
        shutil.copytree(record / judge_prep.MIRROR, dest)
    git = ["git", "-C", str(dest), "-c", "user.name=build", "-c", "user.email=build@invalid"]
    subprocess.run([*git, "init", "-q"], check=True)
    subprocess.run([*git, "add", "-A"], check=True)
    subprocess.run([*git, "commit", "-q", "-m", "final build"], check=True)


def copy_scored_tree(record: Path, scored: str, dest: Path) -> bool:
    """The files of commit `scored`, from the lake's code repository at the run's last recorded story, without
    history, in dest. False (dest untouched) when the lake has no code for the run."""
    story = judge_prep.scored_story(record)
    with tempfile.TemporaryDirectory() as tmp:
        clone = Path(tmp) / "clone"
        commit = benchlake.workspace(record, story[0], clone) if story else None
        if commit is None:
            return False
        if not (commit.startswith(scored) or scored.startswith(commit)):
            raise SystemExit(f"{record}: the lake's code at story {story[0]} is {commit[:7]}, but the score was taken "
                             f"on {scored[:7]}")
        tree = subprocess.run(["git", "-C", str(clone), "archive", "--format=tar", commit],
                              capture_output=True, check=True).stdout
    dest.mkdir(parents=True)
    subprocess.run(["tar", "-x", "-C", str(dest)], input=tree, check=True)
    judge_prep.drop_unmirrored(dest)
    return True


def record_claims(record: Path, out: Path) -> list[str]:
    """Each story's completion claims: from the per-story event logs, or, for a run built outside the
    harness (no stories/), from the agent reports it was imported with."""
    if (record / "stories").is_dir():
        return claims.write_claims(record, out)
    reports = record / "agent-reports"
    if not reports.is_dir():
        raise SystemExit(f"{record}: no stories/ and no agent-reports/: nothing to take the agent's claims from")
    out.mkdir(parents=True, exist_ok=True)
    ids = []
    for f in sorted(reports.glob("story-*.md")):
        shutil.copy(f, out / f.name)
        ids.append(f.stem.split("-", 1)[1])
    return ids


def commits_oldest_first(log: str) -> str:
    """workspace-git-log.txt (newest first, as `git log --stat` writes it) in build order."""
    blocks = re.split(r"(?m)^(?=commit [0-9a-f]{7,40}\b)", log)
    return "".join(reversed([b for b in blocks if b.strip()]))


def sandboxed(own: Path, cmd: list[str], env: dict, options: list[str]) -> tuple[list[str], dict]:
    """`cmd` inside tools/agent-sandbox (deny by default): it reads and writes `own` and nothing else of the user's,
    and has only the environment named here. The same policy on macOS (Seatbelt) and Linux (bubblewrap)."""
    full = {k: os.environ[k] for k in ENV_PASSED if k in os.environ} | env
    argv = [str(sandbox.binary()), "run", "--own-dir", str(own), "--keep-env", ",".join(sorted(full)), *options]
    return [*argv, "--", *cmd], full


def npm_ci(where: Path) -> None:
    """Install a package's dependencies. A build's package.json is the model's, and npm runs its install scripts, so
    the install is sandboxed: it sees its own folder and the npm registry."""
    if not (where / "package-lock.json").exists():
        return
    where = where.resolve()
    had_tmp = (where / sandbox_tmp.name).exists()
    # a new name each time: the folder's content is not ours, so nothing already in it is trusted
    scratch = Path(tempfile.mkdtemp(prefix=".judge-install-", dir=where))
    try:
        env = {"HOME": str(scratch), "TMPDIR": str(scratch), "npm_config_cache": str(scratch / "cache"),
               "npm_config_update_notifier": "false", "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD": "1"}
        argv, full = sandboxed(where, ["npm", "ci", "--no-audit", "--no-fund", "--loglevel=error"], env,
                               ["--preset", NPM_PRESET])
        subprocess.run(argv, cwd=where, env=full, check=True)
    finally:
        remove_own(scratch)
        if not had_tmp:
            remove_own(where / sandbox_tmp.name)


def remove_own(path: Path) -> None:
    """Remove a folder this process or the sandbox made inside a folder an untrusted command could write: a link
    left in its place is removed, never followed."""
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.is_dir():
        shutil.rmtree(path)


def tool_root(binary: str) -> Path:
    """The install root holding a CLI and its node, e.g. ~/.nvm/versions/node/v24: read-only in the sandbox."""
    path = shutil.which(binary)
    if not path:
        raise SystemExit(f"{binary} not found on PATH")
    return Path(path).resolve().parents[1]


def clone_tree(src: Path, dest: Path) -> None:
    """A copy of the package; copy-on-write where the file system has it (APFS, btrfs)."""
    how = ["-Rc"] if hostenv.IS_MAC else ["-a", "--reflink=auto"]
    subprocess.run(["cp", *how, str(src), str(dest)], check=True)


def run_judge(run_dir: Path, package: Path, args: argparse.Namespace) -> Path:
    """One independent judging of a clone of the package. Returns the results folder."""
    run_dir = run_dir.resolve()
    box = run_dir / "box"  # all the judge can write
    pkg, out = box / "package", run_dir / "out"  # `out` is outside it: the transcript and the proxy's log
    codex_home, scratch_home = box / "codex-home", box / "home"
    for d in (out, codex_home, scratch_home, box / sandbox_tmp.name):
        d.mkdir(parents=True)
    clone_tree(package, pkg)
    auth = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "auth.json"
    shutil.copy(auth, codex_home / "auth.json")
    (codex_home / "auth.json").chmod(0o600)
    cmd = ["codex", "exec", "--skip-git-repo-check",
           "--ignore-user-config", "--ignore-rules", "--ephemeral", "-C", str(pkg),
           "-s", "danger-full-access",  # its own sandbox can't nest inside ours; ours is the boundary
           "--json"]
    if args.model:
        cmd += ["-m", args.model]
    if args.effort:
        cmd += ["-c", f'model_reasoning_effort="{args.effort}"']
    cmd.append(KICKOFF)
    browsers = hostenv.playwright_cache(Path.home())
    options = ["--workdir", "package", "--proxy-log", str(out / "proxy.jsonl"), "--agent-ports", JUDGE_PORTS]
    for host in MODEL_API_HOSTS:
        options += ["--allow-host", host]
    for ro in (tool_root("codex"), tool_root("node"), browsers):
        if ro.exists():
            options += ["--ro", str(ro)]
    if hostenv.IS_MAC:
        # wrangler listens on ports the system picks (on Linux the sandbox has a loopback of its own), and Codex asks
        # macOS to check its API's certificate
        options += ["--ephemeral-ports", "--system-tls"]
    env = {"CODEX_HOME": str(codex_home), "HOME": str(scratch_home), "TMPDIR": str(box / sandbox_tmp.name),
           "PLAYWRIGHT_BROWSERS_PATH": str(browsers)}
    argv, full = sandboxed(box, cmd, env, options)
    with (out / "transcript.jsonl").open("w") as t, (out / "stderr.txt").open("w") as e:
        rc = subprocess.run(argv, cwd=pkg, env=full, stdin=subprocess.DEVNULL, stdout=t, stderr=e).returncode
    results = run_dir.parent / "results" / f"{args.label}-{run_dir.name}"
    results.mkdir(parents=True)
    missing = [f for f in OUTPUTS if not (pkg / f).exists()]
    for f in OUTPUTS:
        if (pkg / f).exists():
            shutil.copy(pkg / f, results / f)
    shutil.copy(out / "transcript.jsonl", results / "transcript.jsonl")
    print(f"{run_dir.name}: judge exited {rc}; missing outputs: {', '.join(missing) or 'none'}")
    return results


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--name", required=True)
    ap.add_argument("--build", action="append", required=True,
                    help="label=<run id>, exactly two; the run is read from the lake (bench-lake), never a checkout")
    ap.add_argument("--label", required=True, help="names the judge: model and effort, e.g. codex-<model>-high")
    ap.add_argument("--model")
    ap.add_argument("--effort")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--scope", default="canvas")
    ap.add_argument("--audit", action="append", default=[], help="label=<audit.jsonl>, passed to judge_collect")
    ap.add_argument("--prepare-only", action="store_true", help="build the package and install dependencies, then stop")
    a = ap.parse_args()
    if len(a.build) != 2:
        raise SystemExit("exactly two --build entries")
    private = packdir.private_checkout()
    state = private / "state"
    if subprocess.run(["git", "-C", str(private), "check-ignore", "-q", str(state / "x")]).returncode != 0:
        raise SystemExit(f"{private}/.gitignore must ignore /state/ before anything is written there")
    job = state / "judging" / a.name
    key = state / "keys" / f"{a.name}.json"
    if job.exists() or key.exists():
        raise SystemExit(f"{job} or {key} exists; choose a new name")
    src = job / "src"
    src.mkdir(parents=True)
    specs = []
    records = {}
    for b in a.build:
        label, _, run = b.partition("=")
        try:
            rec = records[label] = benchlake.preferred(run)
        except SystemExit as e:
            raise SystemExit(f"{label}: {e}") from None
        fault = scorer_fault(last_accept(rec))
        if fault:
            raise SystemExit(f"{label}: {last_accept(rec)} is a scorer fault, not a result "
                             f"({fault}). Re-score the run before judging it.")
        ws = src / label
        record_workspace(rec, ws)
        claims_dir = src / f"{label}-claims"
        print(f"{label}: claims for stories {' '.join(record_claims(rec, claims_dir))}")
        specs.append(f"{label}={ws}:{claims_dir}:{last_accept(rec)}")
    package = job / "package"
    cmd = ["uv", "run", str(HERE / "grading_package.py"), "--name", a.name, "--out", str(package),
           "--key", str(key), "--scope", a.scope]
    for s in specs:
        cmd += ["--build", s]
    subprocess.run(cmd, check=True)
    # grading_package wrote a one-commit history; replace it with each build's real commit log.
    sys.path.insert(0, str(HERE))
    import grading_package
    for letter, label in json.loads(key.read_text()).items():
        log = (records[label] / "workspace-git-log.txt").read_text()
        (package / f"build-{letter}" / "commits.txt").write_text(grading_package.scrub(commits_oldest_first(log)))
    accept_src = packdir.resolve() / "acceptance"
    for f in ACCEPTANCE_FILES:
        if (accept_src / f).exists():
            shutil.copy(accept_src / f, package / "acceptance" / f)
    for where in [package / "acceptance", package / "build-A" / "workspace", package / "build-B" / "workspace"]:
        print(f"installing dependencies in {where.relative_to(job)}")
        npm_ci(where)
    if a.prepare_only:
        print(f"package ready, judge not run: {package}")
        return
    for r in range(1, a.repeat + 1):
        results = run_judge(job / f"run-{r}", package, a)
        cmd = ["uv", "run", str(HERE / "judge_collect.py"), a.name, results.name, "--dir", str(results),
               "--key", str(key), "--out", str(results / "report.md")]
        for x in a.audit:
            cmd += ["--audit", x]
        subprocess.run(cmd)
    print(f"done: {job / 'results'}")


if __name__ == "__main__":
    main()
