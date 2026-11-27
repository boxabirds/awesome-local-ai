// The real operations run the dbench command line. A stand-in on the PATH records what it was given and, like the
// installed dbench, refuses a cancel that carries no reason.
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { realOps } from "./ops.ts";

const SCRATCH = mkdtempSync(join(tmpdir(), "benchmarker-ops-"));
const CALLS = join(SCRATCH, "calls");
const PATH_BEFORE = process.env.PATH;

beforeAll(() => {
  const fake = join(SCRATCH, "dbench");
  writeFileSync(fake, `#!/bin/sh
printf '%s\\n' "$@" > '${CALLS}'
case "$1 $*" in
  "cancel "*--reason*) echo "node-a: job job-1 cancelled" ;;
  "cancel "*) echo "error: the following required arguments were not provided: --reason <REASON>" >&2; exit 2 ;;
esac
`);
  chmodSync(fake, 0o755);
  process.env.PATH = `${SCRATCH}${delimiter}${PATH_BEFORE}`;
});
afterAll(() => { process.env.PATH = PATH_BEFORE; rmSync(SCRATCH, { recursive: true, force: true }); });

describe("stopping or removing a job", () => {
  it("gives dbench the reason it requires, saying the page did it", async () => {
    expect(await realOps().cancel("node-a", "job-1")).toEqual({ ok: true, message: "node-a: job job-1 cancelled" });
    const args = readFileSync(CALLS, "utf8").trim().split("\n");
    expect(args).toEqual(["cancel", "node-a", "job-1", "--reason", "cancelled from the benchmarker page"]);
  });
});
