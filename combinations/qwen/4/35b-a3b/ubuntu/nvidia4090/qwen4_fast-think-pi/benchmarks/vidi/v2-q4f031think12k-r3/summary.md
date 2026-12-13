# Vidi run — qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi

Model `qwen4-35b-a3b`, scope `canvas`, effort `low`, client pi 1.9.0, host 13th Gen Intel(R) Core(TM) i9-13900F 62GB, NVIDIA GeForce RTX 4090 24564 MiB.

## Per story

New work is the story's own held-out tests. Regressions are earlier stories' held-out tests that passed before this story and fail after it; repairs the reverse. Cumulative is every held-out test for the stories built so far ([evaluation policy](../../../../../../../../../../benchmarks/spec-bench/EVALUATION-POLICY.md)). Cumulative can grow by more than the new work: some earlier tests need a later story's feature and are skipped until it exists.

| Story | New work | Regressions | Repairs | Cumulative |
|---|---|---|---|---|
| 1 | 6/6 | 0 | 0 | 6/6 |
| 2 | 6/10 | 0 | 0 | 16/20 |
| 3 | 5/7 | 0 | 2 | 23/27 |
| 4 | 4/4 | 0 | 0 | 27/31 |
| 5 | 4/5 | 0 | 1 | 32/36 |
| 7 | 8/8 | 0 | 1 | 41/44 |
| 8 | 7/7 | 0 | 0 | 48/51 |
| 9 | 6/6 | 0 | 0 | 54/57 |
| 10 | 8/8 | 0 | 0 | 62/65 |
| 11 | 5/5 | 0 | 0 | 67/70 |
| 12 | 4/5 | 0 | 0 | 71/75 |

**New work** 63/71, **regressions** 0, **repairs** 4, **cumulative** 71/75.

| Story | Title | Status | Agent min | Requests | Prompt tok | Completion tok | TTFT med s | Decode tok/s med | Gate | Accept (cumulative) | Stalled | Resumes / nudges | Compactions | Max ctx | Conditions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pan and zoom around an infinite board | DONE | 5.1 | None | None | None | — | — | green | 6/6 |  | 0 / 0 | 0 | — | throttled 0% |
| 2 | Capture ideas on sticky notes and rearrange them | DONE | 5.6 | None | None | None | — | — | green | 16/20 |  | 0 / 0 | 1 | — | throttled 0% |
| 3 | See other people's edits appear live on the same board | DONE | 72.0 | None | None | None | — | — | green | 23/27 |  | 0 / 0 | 15 | — | throttled 0% |
| 4 | Return to a board and find everything as it was left | DONE | 79.3 | None | None | None | — | — | green | 27/31 |  | 0 / 0 | 19 | — | throttled 0% |
| 5 | Share a board with others using a link | DONE | 15.0 | None | None | None | — | — | green | 32/36 |  | 0 / 0 | 1 | — | throttled 0% |
| 7 | Select, move, resize and delete several objects at once | DONE | 18.9 | None | None | None | — | — | green | 41/44 |  | 0 / 0 | 4 | — | throttled 0% |
| 8 | Undo and redo my own changes without undoing anyone else's | DONE | 22.8 | None | None | None | — | — | green | 48/51 |  | 0 / 0 | 1 | — | throttled 0% |
| 9 | Write free text anywhere on the board | DONE | 35.1 | None | None | None | — | — | green | 54/57 |  | 0 / 0 | 8 | — | throttled 0% |
| 10 | Draw shapes and connect them with arrows that follow when moved | DONE | 32.6 | None | None | None | — | — | green | 62/65 |  | 0 / 0 | 9 | — | throttled 0% |
| 11 | Sketch freehand with a pen | DONE | 11.2 | None | None | None | — | — | green | 67/70 |  | 0 / 0 | 2 | — | throttled 0% |
| 12 | Drop images onto the board | DONE | 20.6 | None | None | None | — | — | green | 71/75 |  | 0 / 0 | 5 | — | throttled 0% |

**Totals:** 11 stories, 318 agent-minutes, 0 requests, 0 prompt / 0 completion tokens, gate green 11/11, final acceptance 71/75, stalled 0, partial 0, 27345 lines in src+tests.

## How it happened

Each story's commits, and which story broke or fixed an earlier story's held-out tests. Attribution is per commit, so an agent that commits once per story is blamed per story.

| Story | Commits | + / − lines | Most-changed source files (lines; tests and lockfiles left out) |
|---|---|---|---|
| 1 | 5 by the agent | 6256 / 39 | `BoardViewport.tsx` (269), `useCamera.ts` (167), `camera.ts` (152), `ZoomControls.tsx` (108), `NOTES.md` (71), `package.json` (36), +13 more |
| 2 | 7 by the agent | 2508 / 70 | `StickyNote.tsx` (312), `board-model.ts` (217), `StickyTextEditor.tsx` (171), `StickyText.ts` (127), `App.tsx` (101), `NOTES.md` (93), +8 more |
| 3 | 7 by the agent | 4121 / 108 | `board-room.ts` (169), `connectBoard.ts` (115), `NOTES.md` (113), `ConnectionStatus.tsx` (82), `App.tsx` (59), `protocol.ts` (59), +11 more |
| 4 | 1 by the agent | 2803 / 91 | `board-store.ts` (307), `board-room.ts` (302), `NOTES.md` (240), `test-hooks.ts` (89), `room-state.ts` (65), `playwright.config.ts` (32), +10 more |
| 5 | 5 by the agent | 1914 / 255 | `BoardPage.tsx` (231), `App.tsx` (179), `SharePanel.tsx` (174), `board-store.ts` (125), `HomePage.tsx` (89), `NOTES.md` (81), +11 more |
| 7 | 7 by the agent | 3622 / 423 | `useTransformGesture.ts` (297), `board-model.ts` (255), `StickyNote.tsx` (244), `useSelection.ts` (238), `BoardPage.tsx` (188), `geometry.ts` (184), +10 more |
| 8 | 1 by the agent | 1858 / 19 | `undo.ts` (110), `NOTES.md` (83), `useUndo.ts` (69), `UndoButtons.tsx` (55), `StickyTextEditor.tsx` (53), `BoardPage.tsx` (28), +8 more |
| 9 | 11 by the agent | 3018 / 418 | `TextEditor.tsx` (289), `StickyTextEditor.tsx` (264), `text.ts` (185), `TextObject.tsx` (148), `textLayout.ts` (139), `useTextBoxSync.ts` (108), +17 more |
| 10 | 1 by the agent | 4082 / 38 | `ConnectorObject.tsx` (297), `ConnectorTool.tsx` (279), `connector.ts` (204), `ShapeTool.tsx` (196), `shape.ts` (190), `ShapeObject.tsx` (177), +12 more |
| 11 | 1 by the agent | 2303 / 13 | `PenTool.tsx` (339), `stroke.ts` (150), `PenToolbar.tsx` (119), `StrokeObject.tsx` (107), `simplify.ts` (101), `NOTES.md` (91), +9 more |
| 12 | 1 by the agent | 3712 / 35 | `useImageInsert.ts` (295), `ImageObject.tsx` (279), `image.ts` (235), `BoardPage.tsx` (144), `Toast.tsx` (122), `assets.ts` (120), +14 more |

### Earlier stories broken or fixed

- **Story 3 broke 0, fixed 2** earlier held-out tests (story 3: See other people's edits appear live on the same board; story 3 task 9: nightly e2e TC-29 (idle connection stability) + TC-30 (capacity soak, latency p50/p95/max reported, not asserted); test:e2e:nightly script, nightly excluded from default test:e2e; story 3 task 8: e2e live collaboration (TC-22..TC-28) across isolated browser contexts; fix concurrent-text race in StickyTextEditor so remote inserts merge into the live textarea (transaction.local) + remote-sync component test; story 3 task 4+7: y-websocket client connection + /b/:boardId route + connection status badge; badge component tests (TC-19..21); story 3 tasks 3,5,6: BoardRoom Durable Object (Yjs sync relay, awareness relay, malformed close 1003); workerd integration tests for routing + merge/broadcast/error handling; story 3 task 2: Worker entry routes /api/rooms/:boardId to BoardRoom DO; board-id + protocol decode implemented; wrangler.jsonc + integration vitest project; story 3 task 1: board id + protocol decode unit tests, named settings, stubs (red)). Source files it changed most: `board-room.ts` (169), `connectBoard.ts` (115), `NOTES.md` (113), `ConnectionStatus.tsx` (82), `App.tsx` (59), `protocol.ts` (59), +11 more.
  - story 2: 6/10 → 8/10; fixed 2
- **Story 5 broke 0, fixed 1** earlier held-out tests (story 5: Share a board with others using a link; story 5 task 6: component tests for pages (TC-16, TC-17, TC-19..21) and Share panel (TC-22..25); story 5 tasks 4-5: router, api client, Home/Board/NotFound pages with existence-check state machine, Share panel with clipboard fallback; story 5 tasks 2-3: board API (POST/GET /api/boards, 404 unknown rooms), initialize/exists RPCs, read-only existence rule, integration tests; story 5 task 1: TC-04 link-code unit test + story 5 named settings). Source files it changed most: `BoardPage.tsx` (231), `App.tsx` (179), `SharePanel.tsx` (174), `board-store.ts` (125), `HomePage.tsx` (89), `NOTES.md` (81), +11 more.
  - story 2: 8/10 → 9/10; fixed 1
- **Story 7 broke 0, fixed 1** earlier held-out tests (story 7: Select, move, resize and delete several objects at once; story 7 task 14: component tests TC-16..TC-31 + test-only testbox fixture; story 7: implement registry, multi-selection, marquee, transform gesture and keyboard commands (tasks 8, 10-13); story 7 task 9: selection reducer unit tests first (TC-13..TC-15); stub throws not implemented; story 7 task 7: registry unit tests first (TC-11, TC-12, duplicate registration); stub throws not implemented; story 7 task 2: implement geometry.ts and generic group operations (TC-01..TC-10 pass); story 7 task 6: geometry + group-operation unit tests first (TC-01..TC-10), stubs throw not implemented; story 7 named settings). Source files it changed most: `useTransformGesture.ts` (297), `board-model.ts` (255), `StickyNote.tsx` (244), `useSelection.ts` (238), `BoardPage.tsx` (188), `geometry.ts` (184), +10 more.
  - story 2: 9/10 → 10/10; fixed 1

### Interruptions and dead time

A gap in a story's agent events with a restart or a logged intervention inside it is dead time (the machine or the run was down), not agent time. *Active* is the story's event span minus that dead time, across every attempt. *Recorded* is the harness's agent time, which covers only the attempt after the last restart.

No interruptions inside a story.
