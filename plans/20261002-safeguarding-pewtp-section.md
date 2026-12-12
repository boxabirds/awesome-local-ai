# Guide: a plain-English walkthrough of safeguarding ("PEWTP")

Status: **plan for review**. Nothing here is built yet.
Scope: a new top-level section of `benchmarks/docs/guide/index.html` (not a separate page), covering the
sandbox and its companion guards. Owner's decisions already made, folded in below: new section (not a
standalone page); mac vs Linux as the "different machines" axis, with Windows marked TODO; the opening
problem is "an agent can be given a task it won't finish honestly, so the system must restrict what it
can *do*, not trust what it *says*."

## 1. What PEWTP means here, concretely

Plain English by default. A technical term is never used cold: the first time a sentence needs one, a
small "Technical" box introduces it in a sentence or two, collapsed by default, right before the term is
used — not a glossary link the reader follows away from the page.

This is a new inline markup token, `{t:id}`, distinct from the existing glossary link (`{g:id|text}`),
which links a term that's already been used. `{t:id}` is a foldout prerequisite; `{g:id|text}` is a
backward reference. Defined once in `GUIDE_DATA.techterms` (new top-level data section: `id`, `term`,
`plain`, `technical`), rendered as a `<details>` inline. Scoped to this section for now; nothing stops it
being reused elsewhere later.

## 2. Structure (MECE: problem, solution, zoom-in, nothing left over)

A new section, `<section id="safeguarding">`, placed after "Components" and before "Key flows" (the
reader has met the parts by then; flows and this section are both about dynamics, but this one explains
*why*, the flows explain *how, step by step*). In the left contents list as "How the agent is kept honest"
— working title, open to a better one.

1. **The problem.** One paragraph, no jargon: a coding agent is given a task and works unsupervised for
   up to hours. It can misreport what it did (a real example: the gufo analysis, 2 Oct 2026 — a run's own
   notes said "all gates green" while its end-to-end tests were failing). It can also, deliberately or by
   accident, try to read or change things outside its task: another run's code, the person's files, a
   network it has no business reaching. **The system's answer is not to detect dishonesty — it restricts
   what the agent can physically do, so what it says about itself stops mattering for safety.** This
   reframes the user's "agents lie" into what the sandbox actually defends against (capability, not
   honesty); the honesty problem (misreporting results) is a different system's job — scoring and judging
   — and this section says so and links there, rather than silently dropping it.

2. **The big picture.** One static diagram: the agent, the sandbox boundary around it, and the four
   things outside that boundary it might want to reach (the repo and other runs, the person's files, the
   network, other processes) — each shown refused. A second small diagram places this inside the whole
   benchmark pipeline (reuses the entity map's data, filtered to the Safeguards group and its one
   neighbour, "session"), so a reader leaves knowing this is one guard among several (containment,
   credential scanning, machine guard, the private repo), not the whole safety story.

3. **Zoom in: the same policy, two mechanisms.** Mac and Linux enforce an identical policy
   (own directory read-write, the toolchain read-only, the system's own directories read-only, network to
   an allow-list only, nothing else) through different OS primitives:

   | | macOS | Linux |
   |---|---|---|
   | Mechanism | Seatbelt (`sandbox-exec`), a profile of allow/deny rules | bubblewrap, a new empty root with only named paths bound in |
   | Enforced by | the kernel, per syscall | kernel namespaces, set up once at the start |
   | What differs in practice | can't remap a path to a different name inside; ephemeral ports aren't confined (owner accepted this) | the run is shown at a short path (`/w`), hiding where it really lives; a private process list closes a `/proc` leak |

   **Windows: not yet covered — TODO.** No bench machine runs native Windows today (the Strix Halo
   machine dual-boots Ubuntu/Windows but benchmarks run under Ubuntu). Said plainly, not hidden.

   Each mechanism gets one static diagram (box = what's visible, arrow = denied) and reuses the real
   policy data already in the `sandbox` entity and `tools/agent-sandbox/README.md`, so the diagrams can
   never disagree with the code — same principle as the existing flow diagrams.

4. **Zoom in: what changes while a story runs (dynamic).** A stepper, in the same step-through style as
   the existing flows, narrating 5–6 concrete, real attempts and their outcome — drawn only from what the
   sandbox's own proof actually tests (`prove_sandbox.py` / `prove-sandbox.sh`), not invented scenarios:
   read this repo, read another run's directory, read the real home directory, write to the spec, reach a
   host not on the allow-list, read another process's environment through `/proc`. Each step: plain
   English ("it tries to look at another run's unfinished work"), the technical term if one is needed
   (`{t:...}`), and the real refusal (exit code / error text from the proof's own fixtures). Mac and
   Linux shown side by side per step where the mechanism differs (e.g. the `/proc` case is Linux-only).

5. **What this does not solve.** Short, explicit, MECE with section 1: it does not stop the agent from
   writing bad code, claiming false success, or wasting its own time — those are scoring, judging and the
   stop rule's job, each linked. It does not defend against a kernel vulnerability (stated already in the
   sandbox README; carried over here in plain words). It does not (yet) cover Windows.

## 3. The collapsible, resizable left panel

Applies to the whole page's existing `.toc-wrap`, not only this section — it's a general improvement the
owner asked for "to make it easier to focus," and the new section is the densest part of the page, so it
benefits most, but there's no reason to make it section-specific.

- **Collapse:** an icon button fixed at the top of `.toc-wrap` (▸/▾ or similar, `aria-expanded`). Collapsed
  state shows a slim rail (just the icon, ~32px) so it's one click to get it back, not gone. Remembered in
  `localStorage` (the page already has a small `pref(key, value)` helper for the theme toggle; reused
  here).
- **Resize:** a drag handle on the panel's right edge, width clamped (e.g. 200–420px), remembered the same
  way. Keyboard users get the same result via two buttons (narrower/wider) for accessibility — a drag-only
  control fails the page's own keyboard-navigability tests.
- Unaffected: print and `prefers-reduced-motion` styles already hide `.toc-wrap`; no-JS readers get the
  panel at its default width, uncollapsible (same honest degradation the rest of the page already does).

## 4. What is NOT changed

- The existing `sandbox`, `containment`, `machine-guard`, `credential-scan`, `private-repo` entities and
  the "wiring the sandbox in" flow stay as the factual reference; this section is a narrative layer on top
  of them, not a replacement, and links into them rather than repeating their detail.
- No new build tooling: reuses `build.mjs`'s existing SVG-from-data diagram rendering, the stepper
  component, and the glossary/markup pipeline, extended with the one new `{t:id}` token.

## 5. One piece of now-stale content to fix in the same pass

The `sandbox` entity's status note still says "The machines run release 1 ... until release 2 is cut" and
describes the deny-list policy as current. Release 2 (and .2.1, .2.2) are out and every machine runs
deny-by-default now. This entity needs updating regardless of this new section, and the new section's
"big picture" diagram depends on the entity data being current — done together, not left for later.

## 6. Tests

- `guide.test.mjs`: the new section renders with JS off (content is in the HTML); every `{t:id}` resolves
  (build fails loudly on an unknown id, same as `{g:...}` today); the collapse/resize controls work by
  keyboard; contrast of the new "Technical" foldouts meets 4.5:1 in both themes; no new console errors or
  network requests.
- A fact check pass: every claim in step 4 traced to an exact line in `prove_sandbox.py` /
  `prove-sandbox.sh` before it's written, the same discipline the insights panels already use (`build.mjs`
  already fails the build if an insight's number isn't found in its cited file — the same mechanism is not
  currently applied to flow/section prose, so this check is manual for now).
- `links-test.sh`, `privacy-test.sh` as usual.

## 7. Order of work

1. Update the `sandbox` entity to current state (section 5) — small, independent, do first.
2. `{t:id}` token: data shape, build.mjs rendering, one test.
3. Collapsible/resizable panel on `.toc-wrap` — independent of the new section's content, can be built and
   tested in parallel.
4. Section content, written against real sources only (the proof scripts, the sandbox README, today's
   release commits) — problem, big picture, two mechanism diagrams, the dynamic stepper, "what this does
   not solve."
5. Full guide test suite, links, privacy.

## 8. Open for the owner to confirm or change

- **Section title** — "How the agent is kept honest" undersells it per the owner's own reframing (it's
  not about honesty, it's about capability). Candidates: "Keeping the agent inside the lines",
  "What the agent can and can't touch", "Safeguarding: the big picture". Pick one or suggest another.
- **Placement** — after Components, before Key flows, as above. Say if a different spot is wanted.
