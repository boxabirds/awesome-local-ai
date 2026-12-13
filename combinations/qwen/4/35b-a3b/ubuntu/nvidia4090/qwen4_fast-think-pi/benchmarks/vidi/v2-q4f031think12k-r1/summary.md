# Vidi run — qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi

Model `qwen4-35b-a3b`, scope `canvas`, effort `low`, client pi 1.9.0, host 13th Gen Intel(R) Core(TM) i9-13900F 62GB, NVIDIA GeForce RTX 4090 24564 MiB.

## Per story

New work is the story's own held-out tests. Regressions are earlier stories' held-out tests that passed before this story and fail after it; repairs the reverse. Cumulative is every held-out test for the stories built so far ([evaluation policy](../../../../../../../../../../benchmarks/spec-bench/EVALUATION-POLICY.md)). Cumulative can grow by more than the new work: some earlier tests need a later story's feature and are skipped until it exists.

| Story | New work | Regressions | Repairs | Cumulative |
|---|---|---|---|---|
| 1 | 6/6 | 0 | 0 | 6/6 |
| 2 | 8/10 | 0 | 0 | 18/20 |
| 3 | 5/7 | 0 | 0 | 23/27 |
| 4 | 4/4 | 0 | 0 | 27/31 |
| 5 | 5/5 | 0 | 0 | 32/36 |
| 7 | 8/8 | 0 | 0 | 40/44 |
| 8 | 7/7 | 0 | 0 | 47/51 |
| 9 | 6/6 | 0 | 0 | 53/57 |
| 10 | 8/8 | 0 | 0 | 61/65 |
| 11 | 5/5 | 0 | 0 | 66/70 |
| 12 | 4/5 | 0 | 0 | 70/75 |

**New work** 66/71, **regressions** 0, **repairs** 0, **cumulative** 70/75.

| Story | Title | Status | Agent min | Requests | Prompt tok | Completion tok | TTFT med s | Decode tok/s med | Gate | Accept (cumulative) | Stalled | Resumes / nudges | Compactions | Max ctx | Conditions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pan and zoom around an infinite board | DONE | 10.3 | None | None | None | — | — | green | 6/6 |  | 0 / 0 | 0 | — | throttled 0% |
| 2 | Capture ideas on sticky notes and rearrange them | DONE | 18.2 | None | None | None | — | — | green | 18/20 |  | 0 / 0 | 2 | — | throttled 0% |
| 3 | See other people's edits appear live on the same board | DONE | 86.3 | None | None | None | — | — | red | 23/27 |  | 0 / 0 | 16 | — | throttled 0% |
| 4 | Return to a board and find everything as it was left | DONE | 59.2 | None | None | None | — | — | red | 27/31 |  | 0 / 0 | 13 | — | throttled 0% |
| 5 | Share a board with others using a link | DONE | 13.5 | None | None | None | — | — | red | 32/36 |  | 0 / 0 | 2 | — | throttled 0% |
| 7 | Select, move, resize and delete several objects at once | DONE | 25.8 | None | None | None | — | — | red | 40/44 |  | 0 / 0 | 3 | — | throttled 0% |
| 8 | Undo and redo my own changes without undoing anyone else's | DONE | 14.7 | None | None | None | — | — | red | 47/51 |  | 0 / 0 | 2 | — | throttled 0% |
| 9 | Write free text anywhere on the board | DONE | 24.5 | None | None | None | — | — | red | 53/57 |  | 0 / 0 | 6 | — | throttled 0% |
| 10 | Draw shapes and connect them with arrows that follow when moved | DONE | 33.0 | None | None | None | — | — | red | 61/65 |  | 0 / 1 | 8 | — | throttled 0% |
| 11 | Sketch freehand with a pen | DONE | 14.4 | None | None | None | — | — | red | 66/70 |  | 0 / 0 | 2 | — | throttled 0% |
| 12 | Drop images onto the board | DONE | 19.3 | None | None | None | — | — | red | 70/75 |  | 0 / 0 | 3 | — | throttled 0% |

**Totals:** 11 stories, 319 agent-minutes, 0 requests, 0 prompt / 0 completion tokens, gate green 2/11, final acceptance 70/75, stalled 0, partial 0, 29636 lines in src+tests.

## How it happened

Each story's commits, and which story broke or fixed an earlier story's held-out tests. Attribution is per commit, so an agent that commits once per story is blamed per story.

| Story | Commits | + / − lines | Most-changed source files (lines; tests and lockfiles left out) |
|---|---|---|---|
| 1 | 2 by the agent | 7628 / 32 | `BoardViewport.tsx` (282), `camera.ts` (183), `useCamera.ts` (157), `styles.css` (91), `NOTES.md` (77), `ZoomControls.tsx` (59), +14 more |
| 2 | 7 by the agent | 3096 / 119 | `StickyNote.tsx` (317), `board-model.ts` (256), `styles.css` (184), `App.tsx` (142), `StickyText.ts` (135), `StickyTextEditor.tsx` (116), +10 more |
| 3 | 10 by the agent | 4357 / 60 | `NOTES.md` (200), `board-room.ts` (183), `connectBoard.ts` (120), `protocol.ts` (99), `index.ts` (46), `ConnectionStatus.tsx` (38), +13 more |
| 4 | 10 by the agent | 3394 / 115 | `board-room.ts` (315), `NOTES.md` (304), `board-store.ts` (282), `room-state.ts` (80), `test-hooks.ts` (63), `connectBoard.ts` (52), +16 more |
| 5 | 1 by the agent | 2388 / 343 | `App.tsx` (216), `BoardView.tsx` (194), `styles.css` (186), `SharePanel.tsx` (158), `BoardPage.tsx` (106), `board-store.ts` (101), +14 more |
| 7 | 2 by the agent | 3639 / 566 | `useTransformGesture.ts` (334), `board-model.ts` (294), `StickyNote.tsx` (249), `geometry.ts` (232), `BoardView.tsx` (176), `useSelection.ts` (171), +11 more |
| 8 | 1 by the agent | 1965 / 26 | `undo.ts` (277), `UndoButtons.tsx` (80), `useUndo.ts` (68), `NOTES.md` (54), `useBoardKeys.ts` (46), `StickyTextEditor.tsx` (42), +7 more |
| 9 | 9 by the agent | 3018 / 306 | `text.ts` (228), `TextEditor.tsx` (211), `useTextBoxSync.ts` (153), `StickyTextEditor.tsx` (147), `textLayout.ts` (147), `NOTES.md` (129), +18 more |
| 10 | 3 by the agent | 4098 / 96 | `connector.ts` (322), `ConnectorTool.tsx` (273), `ConnectorObject.tsx` (265), `ShapeObject.tsx` (212), `shape.ts` (200), `ShapeTool.tsx` (180), +14 more |
| 11 | 1 by the agent | 2365 / 10 | `PenTool.tsx` (373), `stroke.ts` (177), `simplify.ts` (120), `StrokeObject.tsx` (99), `PenToolbar.tsx` (85), `styles.css` (67), +9 more |
| 12 | 1 by the agent | 3553 / 9 | `useImageInsert.ts` (427), `ImageObject.tsx` (233), `image.ts` (229), `styles.css` (141), `assets.ts` (112), `NOTES.md` (93), +15 more |

### Earlier stories broken or fixed

No story changed an earlier story's held-out results.

### Interruptions and dead time

A gap in a story's agent events with a restart or a logged intervention inside it is dead time (the machine or the run was down), not agent time. *Active* is the story's event span minus that dead time, across every attempt. *Recorded* is the harness's agent time, which covers only the attempt after the last restart.

No interruptions inside a story.
