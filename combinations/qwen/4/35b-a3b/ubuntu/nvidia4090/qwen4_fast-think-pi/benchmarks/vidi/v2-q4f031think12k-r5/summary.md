# Vidi run — qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi

Model `qwen4-35b-a3b`, scope `canvas`, effort `low`, client pi 1.9.0, host 13th Gen Intel(R) Core(TM) i9-13900F 62GB, NVIDIA GeForce RTX 4090 24564 MiB.

## Per story

New work is the story's own held-out tests. Regressions are earlier stories' held-out tests that passed before this story and fail after it; repairs the reverse. Cumulative is every held-out test for the stories built so far ([evaluation policy](../../../../../../../../../../benchmarks/spec-bench/EVALUATION-POLICY.md)). Cumulative can grow by more than the new work: some earlier tests need a later story's feature and are skipped until it exists.

| Story | New work | Regressions | Repairs | Cumulative |
|---|---|---|---|---|
| 1 | 6/6 | 0 | 0 | 6/6 |
| 2 | 10/10 | 0 | 0 | 20/20 |
| 3 | 5/7 | 0 | 0 | 25/27 |
| 4 | 4/4 | 0 | 0 | 29/31 |
| 5 | 5/5 | 0 | 0 | 34/36 |
| 7 | 8/8 | 0 | 0 | 42/44 |
| 8 | 6/7 | 0 | 0 | 48/51 |
| 9 | 6/6 | 0 | 0 | 54/57 |
| 10 | 8/8 | 0 | 0 | 62/65 |
| 11 | 1/5 | 0 | 0 | 63/70 |
| 12 | 4/5 | 0 | 0 | 67/75 |

**New work** 63/71, **regressions** 0, **repairs** 0, **cumulative** 67/75.

| Story | Title | Status | Agent min | Requests | Prompt tok | Completion tok | TTFT med s | Decode tok/s med | Gate | Accept (cumulative) | Stalled | Resumes / nudges | Compactions | Max ctx | Conditions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pan and zoom around an infinite board | DONE | 5.0 | None | None | None | — | — | green | 6/6 |  | 0 / 0 | 0 | — | throttled 0%, server peak 13 GB |
| 2 | Capture ideas on sticky notes and rearrange them | DONE | 10.9 | None | None | None | — | — | green | 20/20 |  | 0 / 0 | 2 | — | throttled 0%, server peak 13 GB |
| 3 | See other people's edits appear live on the same board | DONE | 46.8 | None | None | None | — | — | green | 25/27 |  | 0 / 0 | 2 | — | throttled 0%, server peak 13 GB |
| 4 | Return to a board and find everything as it was left | DONE | 56.8 | None | None | None | — | — | green | 29/31 |  | 0 / 0 | 6 | — | throttled 0%, server peak 13 GB |
| 5 | Share a board with others using a link | DONE | 17.6 | None | None | None | — | — | green | 34/36 |  | 0 / 0 | 2 | — | throttled 0%, server peak 13 GB |
| 7 | Select, move, resize and delete several objects at once | DONE | 16.2 | None | None | None | — | — | green | 42/44 |  | 0 / 0 | 3 | — | throttled 0%, server peak 13 GB |
| 8 | Undo and redo my own changes without undoing anyone else's | DONE | 30.4 | None | None | None | — | — | red | 48/51 |  | 0 / 0 | 6 | — | throttled 0%, server peak 13 GB |
| 9 | Write free text anywhere on the board | DONE | 19.6 | None | None | None | — | — | green | 54/57 |  | 0 / 0 | 6 | — | throttled 0%, server peak 13 GB |
| 10 | Draw shapes and connect them with arrows that follow when moved | DONE | 41.6 | None | None | None | — | — | green | 62/65 |  | 0 / 0 | 6 | — | throttled 0%, server peak 13 GB |
| 11 | Sketch freehand with a pen | DONE | 21.7 | None | None | None | — | — | green | 63/70 |  | 0 / 0 | 2 | — | throttled 0%, server peak 13 GB |
| 12 | Drop images onto the board | DONE | 11.7 | None | None | None | — | — | green | 67/75 |  | 0 / 0 | 1 | — | throttled 0%, server peak 13 GB |

**Totals:** 11 stories, 278 agent-minutes, 0 requests, 0 prompt / 0 completion tokens, gate green 10/11, final acceptance 67/75, stalled 0, partial 0, 28102 lines in src+tests.

## How it happened

Each story's commits, and which story broke or fixed an earlier story's held-out tests. Attribution is per commit, so an agent that commits once per story is blamed per story.

| Story | Commits | + / − lines | Most-changed source files (lines; tests and lockfiles left out) |
|---|---|---|---|
| 1 | 6 by the agent | 6802 / 59 | `BoardViewport.tsx` (264), `useCamera.ts` (181), `camera.ts` (117), `ZoomControls.tsx` (76), `NOTES.md` (50), `playwright.config.ts` (46), +14 more |
| 2 | 6 by the agent | 2492 / 99 | `StickyNote.tsx` (366), `board-model.ts` (201), `StickyTextEditor.tsx` (152), `StickyText.ts` (120), `NoteToolbar.tsx` (81), `App.tsx` (80), +8 more |
| 3 | 9 by the agent | 3587 / 89 | `board-room.ts` (155), `connectBoard.ts` (91), `protocol.ts` (66), `NOTES.md` (63), `ConnectionStatus.tsx` (46), `board-id.ts` (46), +13 more |
| 4 | 1 by the agent | 3098 / 100 | `board-room.ts` (340), `board-store.ts` (244), `room-state.ts` (137), `NOTES.md` (87), `test-hooks.ts` (84), `connectBoard.ts` (43), +10 more |
| 5 | 5 by the agent | 1888 / 215 | `SharePanel.tsx` (215), `BoardPage.tsx` (191), `App.tsx` (162), `board-store.ts` (77), `HomePage.tsx` (69), `board-room.ts` (66), +12 more |
| 7 | 1 by the agent | 3369 / 388 | `useTransformGesture.ts` (292), `board-model.ts` (201), `useSelection.ts` (195), `StickyNote.tsx` (190), `geometry.ts` (170), `BoardPage.tsx` (144), +9 more |
| 8 | 1 by the agent | 1837 / 24 | `undo.ts` (114), `useUndo.ts` (92), `UndoButtons.tsx` (77), `NOTES.md` (72), `StickyTextEditor.tsx` (43), `BoardPage.tsx` (26), +7 more |
| 9 | 1 by the agent | 3029 / 268 | `text.ts` (241), `TextEditor.tsx` (209), `StickyTextEditor.tsx` (200), `textLayout.ts` (136), `TextObject.tsx` (134), `NOTES.md` (100), +17 more |
| 10 | 1 by the agent | 4747 / 41 | `ConnectorTool.tsx` (265), `ConnectorObject.tsx` (258), `connector.ts` (250), `shape.ts` (233), `ShapeObject.tsx` (177), `ShapeTool.tsx` (175), +15 more |
| 11 | 1 by the agent | 2313 / 21 | `PenTool.tsx` (292), `stroke.ts` (183), `PenToolbar.tsx` (135), `NOTES.md` (114), `simplify.ts` (114), `StrokeObject.tsx` (105), +8 more |
| 12 | 1 by the agent | 3094 / 15 | `ImageObject.tsx` (349), `useImageInsert.ts` (258), `image.ts` (236), `Toast.tsx` (104), `assets.ts` (75), `NOTES.md` (67), +14 more |

### Earlier stories broken or fixed

No story changed an earlier story's held-out results.

### Interruptions and dead time

A gap in a story's agent events with a restart or a logged intervention inside it is dead time (the machine or the run was down), not agent time. *Active* is the story's event span minus that dead time, across every attempt. *Recorded* is the harness's agent time, which covers only the attempt after the last restart.

No interruptions inside a story.
