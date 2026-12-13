/* data/quality.js
   dbench quality series. Every later engine's series is added here as one more entry in `series`.
   Each run lists, for every story it has scored so far and in pack order:
     [new work, regressions, repairs, cumulative]
   new work    = the story's own held-out tests passed (out of the pack's `tests` for that story)
   regressions = earlier stories' held-out tests that passed before this story and fail after it
   repairs     = earlier held-out tests that failed before and pass after
   cumulative  = every held-out test for the stories built so far (out of the pack's `cumulative` at that story)
   The check enforces: cumulative = previous cumulative + new work - regressions + repairs, plus any tests that join the
   cumulative count at that story without being the story's own (vidi v2 has 4 such, at story 2: 20 against 6 + 10).
   Run states: done | partial | stopped | running | queued.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {};
  IEC.data.quality = {
    suite: {
      name: 'dbench',
      what: 'This repository\'s own agent benchmark: a coding agent builds one web application story by story from specifications, and each story is scored by held-out acceptance tests the agent never sees.',
      manual: '../../../benchmarking/docs/README.md',
      policy: '../../../benchmarks/spec-bench/EVALUATION-POLICY.md',
      indistinguishableTests: 12,
      smallN: 5,
      ruleSource: 'benchmarking/docs/components/benchmarker.md, section 8.7'
    },
    packs: {
      'vidi-v2': {
        name: 'vidi', version: 'v2',
        /* Story numbers skip 6. `tests` is the story's own held-out tests (they sum to 71);
           `cumulative` is every held-out test for the stories built so far (75 at the end). */
        stories: [{ n: 1, tests: 6, cumulative: 6 }, { n: 2, tests: 10, cumulative: 20 }, { n: 3, tests: 7, cumulative: 27 }, { n: 4, tests: 4, cumulative: 31 },
          { n: 5, tests: 5, cumulative: 36 }, { n: 7, tests: 8, cumulative: 44 }, { n: 8, tests: 7, cumulative: 51 }, { n: 9, tests: 6, cumulative: 57 },
          { n: 10, tests: 8, cumulative: 65 }, { n: 11, tests: 5, cumulative: 70 }, { n: 12, tests: 5, cumulative: 75 }]
      }
    },
    series: [
      {
        id: 'q4f-4090-s1', engine: 'qwen4fast', label: 'qwen4_fast 0.3.1 with the prefix-cache patch', short: 'qwen4_fast, patched',
        version: '0.3.1', patch: 'the prefix-cache patch (pull request #8); not the released engine',
        weights: 'UD-IQ4_XS', settings: 'int8 KV, drafter on', hardware: 'RTX 4090, 24 GB',
        pack: 'vidi-v2', client: 'pi', window: 131072, thinking: 'low', conversations: 1,
        tag: 'M', date: '10-11 Dec 2026', slot: 1,
        speed: { decode: 387, whole: 344, unit: 'tok/s', from: 'run 1' },
        runs: [
          { id: 'run 1', state: 'done',
            stories: [[6, 0, 0, 6], [0, 0, 0, 6], [5, 0, 12, 23], [4, 0, 0, 27], [5, 0, 0, 32], [8, 0, 0, 40], [7, 0, 0, 47], [6, 0, 0, 53], [8, 0, 0, 61], [5, 0, 0, 66], [3, 0, 0, 69]] },
          { id: 'run 2', state: 'done',
            stories: [[6, 0, 0, 6], [0, 0, 0, 6], [5, 0, 13, 24], [4, 0, 0, 28], [5, 0, 0, 33], [8, 0, 0, 41], [7, 0, 0, 48], [1, 0, 0, 49], [7, 0, 1, 57], [5, 1, 0, 61], [3, 0, 0, 64]] },
          { id: 'run 3', state: 'stopped', stories: [[0, 0, 0, 0], [0, 0, 0, 0]], note: 'stopped by us after story 2' }
        ],
        notes: [
          'The series was halted on 11 Dec: the thinking overrun is a documented fault with a fix.',
          'Story 2 fails in the same way each time: the planning reply\'s thinking overruns the 32,768-token reply limit and is discarded.',
          'Across 8 attempts at story 2 with this configuration (5 in-series runs and 3 others), 4 passed fully and 4 scored 0.'
        ]
      },
      {
        id: 'mtplx-m5-s1', engine: 'mtplx', label: 'MTPLX 3.0.0', short: 'MTPLX',
        version: '3.0.0', patch: null,
        weights: 'its "Optimized Quality" pack', settings: 'makers\' defaults', hardware: 'M5 Max, 128 GB',
        pack: 'vidi-v2', client: 'pi', window: 131072, thinking: 'low', conversations: 1,
        tag: 'M', date: '10-12 Dec 2026', slot: 2,
        speed: { decode: 123, whole: 97, unit: 'tok/s', from: 'one agent-work run' },
        runs: [
          { id: 'run 1', state: 'done', note: 'interrupted by us after story 3 and resumed; new work 69 of 71',
            stories: [[6, 0, 0, 6], [10, 0, 0, 20], [6, 0, 0, 26], [4, 0, 0, 30], [5, 0, 0, 35], [8, 0, 0, 43], [7, 0, 1, 51], [6, 3, 0, 54], [7, 0, 0, 61], [5, 0, 0, 66], [5, 0, 0, 71]] },
          { id: 'run 2', state: 'done', note: 'new work 67 of 71; the machine was in Automatic power mode at all 443 readings',
            stories: [[6, 0, 0, 6], [10, 0, 0, 20], [5, 0, 0, 25], [4, 0, 0, 29], [5, 0, 0, 34], [8, 0, 0, 42], [7, 0, 0, 49], [4, 0, 0, 53], [8, 0, 0, 61], [5, 0, 0, 66], [5, 0, 0, 71]] },
          { id: 'run 3', state: 'queued', note: 'cancelled before its first request (the harness waited on the machine\'s power mode); to be submitted again' }
        ],
        notes: [
          'The machine spent 66 % of a 5-hour run thermally nominal, 11 % moderate, 23 % heavy.',
          'Both finished runs end at 71 of 75 cumulative [M 11 to 12 Dec, each run\'s own summary]. Run 1 lost 3 earlier tests at story 9 and never repaired them; run 2 lost 2 of story 9\'s own.',
          'Runs 1 and 2 were served with the engine\'s SSD session cache on (its default); runs from 3 on with it off (`--ssd-session-cache off`; each run\'s recorded server command line) [M 12 Dec]. The cache saves each conversation to disk so it can be resumed after a restart, which a benchmark never does. Its makers say a restored turn "decodes as if it had never been paused" [D README, 3.0.0]; we did not compare output with it on and off, so the two groups of runs differ in one engine setting.'
        ]
      },
      {
        id: 'q4f-4090-think12k-check', engine: 'qwen4fast', label: 'qwen4_fast 0.3.1 with the prefix-cache patch and the thinking-budget patch: two-story check', short: 'qwen4_fast with the thinking-budget patch',
        version: '0.3.1', patch: 'the prefix-cache patch and the thinking-budget patch (budget 12,000 thinking tokens); not the released engine',
        weights: 'UD-IQ4_XS as in the halted series [I: not restated with these runs]', settings: 'thinking budget 12,000', hardware: 'RTX 4090, 24 GB',
        pack: 'vidi-v2', client: 'pi', window: 131072, thinking: 'low', conversations: 1,
        tag: 'M', date: '11 Dec 2026', slot: 3,
        scope: 'partial', scopeNote: 'partial scope: 2 of 11 stories',
        runs: [
          { id: 'run 1', state: 'partial', summary: { stories: 2, newWork: 15, cumulative: 19 }, note: 'partial scope: stories 1 and 2 only' },
          { id: 'run 2', state: 'partial', summary: { stories: 2, newWork: 14, cumulative: 18 }, note: 'partial scope: stories 1 and 2 only' },
          { id: 'run 3', state: 'partial', summary: { stories: 2, newWork: 16, cumulative: 20 }, note: 'partial scope: stories 1 and 2 only' }
        ],
        notes: ['0 of 578 replies cut off; the budget fired 7 times.']
      },
      {
        id: 'v2-q4f031think12k', engine: 'qwen4fast', label: 'qwen4_fast 0.3.1 with the prefix-cache patch and the thinking-budget patch: full series', short: 'qwen4_fast with budget',
        version: '0.3.1', patch: 'the prefix-cache patch and the thinking-budget patch (budget 12,000 thinking tokens); build 0.3.1-cache-think1 (release v0.3.1 plus both patches); not the released engine and not upstream main',
        weights: 'UD-IQ4_XS', settings: 'int8 KV, drafter on, thinking budget 12,000', hardware: 'RTX 4090, 24 GB',
        pack: 'vidi-v2', client: 'pi', window: 131072, thinking: 'low', conversations: 1,
        tag: 'M', date: '11-12 Dec 2026', slot: 3,
        runs: [
          { id: 'run 1', state: 'done', note: 'new work 66 of 71, cumulative 70 of 75',
            stories: [[6, 0, 0, 6], [8, 0, 0, 18], [5, 0, 0, 23], [4, 0, 0, 27], [5, 0, 0, 32], [8, 0, 0, 40], [7, 0, 0, 47], [6, 0, 0, 53], [8, 0, 0, 61], [5, 0, 0, 66], [4, 0, 0, 70]] },
          { id: 'run 2', state: 'done', note: 'new work 66 of 71, cumulative 72 of 75, 2 repairs',
            stories: [[6, 0, 0, 6], [8, 0, 0, 18], [6, 0, 1, 25], [4, 0, 0, 29], [5, 0, 0, 34], [8, 0, 1, 43], [7, 0, 0, 50], [6, 0, 0, 56], [8, 0, 0, 64], [5, 0, 0, 69], [3, 0, 0, 72]] },
          { id: 'run 3', state: 'done', note: 'new work 63 of 71, cumulative 71 of 75, 0 regressions, 4 repairs',
            stories: [[6, 0, 0, 6], [6, 0, 0, 16], [5, 0, 2, 23], [4, 0, 0, 27], [4, 0, 1, 32], [8, 0, 1, 41], [7, 0, 0, 48], [6, 0, 0, 54], [8, 0, 0, 62], [5, 0, 0, 67], [4, 0, 0, 71]] },
          { id: 'run 4', state: 'done', note: 'new work 64 of 71, cumulative 69 of 75, 0 regressions, 1 repair',
            stories: [[6, 0, 0, 6], [9, 0, 0, 19], [5, 0, 1, 25], [4, 0, 0, 29], [5, 0, 0, 34], [8, 0, 0, 42], [7, 0, 0, 49], [4, 0, 0, 53], [8, 0, 0, 61], [5, 0, 0, 66], [3, 0, 0, 69]] },
          { id: 'run 5', state: 'done', note: 'new work 63 of 71, cumulative 67 of 75; ran under the next harness release (harness-v2026.12.12.1)',
            stories: [[6, 0, 0, 6], [10, 0, 0, 20], [5, 0, 0, 25], [4, 0, 0, 29], [5, 0, 0, 34], [8, 0, 0, 42], [6, 0, 0, 48], [6, 0, 0, 54], [8, 0, 0, 62], [1, 0, 0, 63], [4, 0, 0, 67]] }
        ],
        notes: [
          'Series complete, 5 of 5 [M 12 Dec, each run\'s own summary]. Runs 4 and 5: new work 64 and 63 of 71, cumulative 69 and 67 of 75. Score of record (the final build re-scored at the pack\'s tag, finalize.json), runs 1 to 5: 71, 74, 72, 70, 68 of 75. The budget ended thinking 46, 45, 81, 13 and 10 times (the server\'s log). Records published with the combination; the build is kept as lib/runtime/qwen4_fast/as-tested/0.3.1-cache-think1.',
          'Story 2, lost in every run of the series without the budget, scored 8, 8 and 6 of 10 new work.',
          'Each run from its own summary: run 1 new work 66 of 71, cumulative 70 of 75; run 2 new work 66 of 71, cumulative 72 of 75; run 3 new work 63 of 71, cumulative 71 of 75. Without the budget the two finished runs scored new work 57 and 51 of 71, cumulative 69 and 64 of 75.',
          'No agent-work speed pair (decode and whole request) is recorded here for this series, so it has no point in the speed figure.'
        ]
      },
      {
        id: 'aldrise-spark-s1', engine: 'aldrise', label: 'Aldrise 5.9.2', short: 'Aldrise',
        version: '5.9.2', patch: null,
        weights: 'its makers\' 3.25 bits-per-weight pack', settings: 'makers\' serve settings but for disk snapshots, which are off; effort set to low in the launcher', hardware: 'DGX Spark (GB10), 128 GB',
        pack: 'vidi-v2', client: 'pi', window: 131072, thinking: 'low', conversations: 1,
        tag: 'M', date: '11-12 Dec 2026', slot: 4,
        runs: [
          { id: 'run 1', state: 'done', note: 'new work 51 of 71; stories 3 and 4 lost to loops of identical replies, mostly repaired at story 5',
            stories: [[6, 0, 0, 6], [8, 0, 0, 18], [0, 0, 0, 18], [1, 0, 0, 19], [5, 1, 8, 31], [7, 0, 0, 38], [7, 0, 1, 46], [6, 0, 0, 52], [8, 0, 0, 60], [1, 0, 0, 61], [2, 0, 0, 63]] },
          { id: 'run 2', state: 'stopped', note: 'stopped by us during story 4, after story 3 failed in the same way',
            stories: [[6, 0, 0, 6], [10, 0, 0, 20], [0, 20, 0, 0]] }
        ],
        notes: [
          'The series was stopped on 12 Dec after the loop recurred; three further runs were cancelled.',
          'These two are the second and third submissions: the first was cancelled six minutes in, because the engine\'s disk snapshots, on as its makers ship it, were filling the disk.',
          'In both runs story 3 ended with one tool call repeated until the harness\'s rule of 8 identical calls stopped it. What was tried, and what each test ruled out, is in Appendix A.13. The cause of the higher loop rate under this engine is not established.',
          'A partial rerun of stories 3 and 4 with cut-short thoughts trimmed: story 3 new work 5 of 7 (cumulative 25 of 27); story 4 looped again (4 of 4, 28 of 31, 1 regression). One run; kept out of the series.'
        ]
      }
    ],
    /* Every full-pack series with per-story rows gets a panel in the story figure (a grid of two columns).
       A series without `speed` is named under the speed figure, not drawn as a point.
       scope 'partial' = a check on part of the pack; its runs give `summary` totals, not per-story rows,
       because only the totals were reported. It is drawn as points and kept out of the per-story strip. */
    caveats: [
      'Different hardware classes, different weight files and quantisers.',
      'Incomplete series: no engine has 5 finished runs, so no winner is declared.',
      'Three hardware classes now: an RTX 4090, an M5 Max and a DGX Spark. The Aldrise series uses a 3.25-bit pack, the others 4-bit and 8-bit files.',
      'The two engines differ in how much the model thinks.'
    ]
  };
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
