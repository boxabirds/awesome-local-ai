# Vidi run — qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi

Model `qwen4-35b-a3b`, scope `canvas`, effort `low`, client pi 1.9.0, host 13th Gen Intel(R) Core(TM) i9-13900F 62GB, NVIDIA GeForce RTX 4090 24564 MiB.

## Per story

New work is the story's own held-out tests. Regressions are earlier stories' held-out tests that passed before this story and fail after it; repairs the reverse. Cumulative is every held-out test for the stories built so far ([evaluation policy](../../../../../../../../../../benchmarks/spec-bench/EVALUATION-POLICY.md)). Cumulative can grow by more than the new work: some earlier tests need a later story's feature and are skipped until it exists.

| Story | New work | Regressions | Repairs | Cumulative |
|---|---|---|---|---|
| 1 | 6/6 | 0 | 0 | 6/6 |
| 2 | 9/10 | 0 | 0 | 19/20 |
| 3 | 5/7 | 0 | 1 | 25/27 |
| 4 | 4/4 | 0 | 0 | 29/31 |
| 5 | 5/5 | 0 | 0 | 34/36 |
| 7 | 8/8 | 0 | 0 | 42/44 |
| 8 | 7/7 | 0 | 0 | 49/51 |
| 9 | 4/6 | 0 | 0 | 53/57 |
| 10 | 8/8 | 0 | 0 | 61/65 |
| 11 | 5/5 | 0 | 0 | 66/70 |
| 12 | 3/5 | 0 | 0 | 69/75 |

**New work** 64/71, **regressions** 0, **repairs** 1, **cumulative** 69/75.

| Story | Title | Status | Agent min | Requests | Prompt tok | Completion tok | TTFT med s | Decode tok/s med | Gate | Accept (cumulative) | Stalled | Resumes / nudges | Compactions | Max ctx | Conditions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pan and zoom around an infinite board | DONE | 41.5 | None | None | None | — | — | green | 6/6 |  | 0 / 0 | 9 | — | throttled 0% |
| 2 | Capture ideas on sticky notes and rearrange them | DONE | 21.3 | None | None | None | — | — | green | 19/20 |  | 0 / 0 | 1 | — | throttled 0% |
| 3 | See other people's edits appear live on the same board | DONE | 41.1 | None | None | None | — | — | green | 25/27 |  | 0 / 0 | 5 | — | throttled 0% |
| 4 | Return to a board and find everything as it was left | DONE | 74.8 | None | None | None | — | — | green | 29/31 |  | 0 / 0 | 13 | — | throttled 0% |
| 5 | Share a board with others using a link | DONE | 19.0 | None | None | None | — | — | green | 34/36 |  | 0 / 0 | 1 | — | throttled 0% |
| 7 | Select, move, resize and delete several objects at once | DONE | 23.9 | None | None | None | — | — | green | 42/44 |  | 0 / 0 | 5 | — | throttled 0% |
| 8 | Undo and redo my own changes without undoing anyone else's | DONE | 32.2 | None | None | None | — | — | green | 49/51 |  | 0 / 0 | 2 | — | throttled 0% |
| 9 | Write free text anywhere on the board | DONE | 31.0 | None | None | None | — | — | red | 53/57 |  | 0 / 0 | 3 | — | throttled 0% |
| 10 | Draw shapes and connect them with arrows that follow when moved | DONE | 25.7 | None | None | None | — | — | red | 61/65 |  | 0 / 0 | 5 | — | throttled 0% |
| 11 | Sketch freehand with a pen | DONE | 58.0 | None | None | None | — | — | green | 66/70 |  | 0 / 0 | 2 | — | throttled 0% |
| 12 | Drop images onto the board | DONE | 27.8 | None | None | None | — | — | green | 69/75 |  | 0 / 0 | 5 | — | throttled 0% |

**Totals:** 11 stories, 396 agent-minutes, 0 requests, 0 prompt / 0 completion tokens, gate green 9/11, final acceptance 69/75, stalled 0, partial 0, 111937 lines in src+tests.

## How it happened

Each story's commits, and which story broke or fixed an earlier story's held-out tests. Attribution is per commit, so an agent that commits once per story is blamed per story.

| Story | Commits | + / − lines | Most-changed source files (lines; tests and lockfiles left out) |
|---|---|---|---|
| 1 | 4 by the agent | 7445 / 32 | `useCamera.ts` (192), `BoardViewport.tsx` (192), `camera.ts` (154), `styles.css` (131), `NOTES.md` (59), `App.tsx` (49), +14 more |
| 2 | 1 by the agent | 3176 / 18 | `StickyNote.tsx` (305), `board-model.ts` (184), `styles.css` (179), `StickyTextEditor.tsx` (141), `NOTES.md` (136), `App.tsx` (121), +9 more |
| 3 | 6 by the agent | 4269 / 100 | `board-room.ts` (172), `NOTES.md` (143), `connectBoard.ts` (117), `vitest.config.ts` (116), `cloudflare.d.ts` (66), `useBoardDoc.ts` (57), +15 more |
| 4 | 7 by the agent | 3354 / 139 | `board-store.ts` (350), `board-room.ts` (302), `NOTES.md` (122), `room-state.ts` (80), `test-hooks.ts` (44), `connectBoard.ts` (37), +14 more |
| 5 | 3 by the agent | 2355 / 269 | `App.tsx` (217), `SharePanel.tsx` (208), `BoardView.tsx` (189), `styles.css` (162), `NOTES.md` (103), `BoardPage.tsx` (101), +15 more |
| 7 | 1 by the agent | 3756 / 401 | `useTransformGesture.ts` (332), `board-model.ts` (254), `StickyNote.tsx` (237), `useSelection.ts` (171), `geometry.ts` (171), `BoardView.tsx` (134), +10 more |
| 8 | 1 by the agent | 1886 / 29 | `undo.ts` (123), `NOTES.md` (119), `useUndo.ts` (113), `BoardView.tsx` (54), `useBoardKeys.ts` (43), `StickyTextEditor.tsx` (42), +7 more |
| 9 | 14 by the agent | 2990 / 394 | `TextEditor.tsx` (222), `StickyTextEditor.tsx` (213), `text.ts` (213), `TextObject.tsx` (139), `useTextBoxSync.ts` (139), `textLayout.ts` (133), +18 more |
| 10 | 1 by the agent | 4620 / 116 | `ConnectorTool.tsx` (290), `ConnectorObject.tsx` (283), `connector.ts` (258), `ShapeObject.tsx` (245), `NOTES.md` (207), `shape.ts` (185), +15 more |
| 11 | 1 by the agent | 2372 / 19 | `PenTool.tsx` (292), `stroke.ts` (163), `StrokeObject.tsx` (111), `simplify.ts` (110), `NOTES.md` (89), `PenToolbar.tsx` (83), +10 more |
| 12 | 1 by the agent | 3679 / 36 | `useImageInsert.ts` (409), `ImageObject.tsx` (311), `image.ts` (231), `NOTES.md` (118), `assets.ts` (114), `Toast.tsx` (107), +17 more |

### Earlier stories broken or fixed

- **Story 3 broke 0, fixed 1** earlier held-out tests (story 3: See other people's edits appear live on the same board; story 3: task 7 — connection status badge component tests (TC-19 to TC-21); story 3: tasks 4-6 — client connection, Worker routing + BoardRoom integration tests; story 3: task 3 — BoardRoom Durable Object (Yjs sync relay, awareness relay); story 3: task 2 — Worker entry, board ids, protocol decode, wrangler DO config; story 3: task 1 — board id + protocol unit tests (red), story settings, deps). Source files it changed most: `board-room.ts` (172), `NOTES.md` (143), `connectBoard.ts` (117), `vitest.config.ts` (116), `cloudflare.d.ts` (66), `useBoardDoc.ts` (57), +15 more.
  - story 2: 9/10 → 10/10; fixed 1

### Interruptions and dead time

A gap in a story's agent events with a restart or a logged intervention inside it is dead time (the machine or the run was down), not agent time. *Active* is the story's event span minus that dead time, across every attempt. *Recorded* is the harness's agent time, which covers only the attempt after the last restart.

No interruptions inside a story.
