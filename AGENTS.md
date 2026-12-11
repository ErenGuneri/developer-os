# Developer OS — agent instructions

This repository is Eren Güneri's personal game developer portfolio, built as a fictional operating system. Read `PROJECT_CONTEXT.md` before implementing changes; it records the design direction, architecture, roadmap and handoff status. Inspect the actual repository to confirm the current state and settings before editing.

## Workflow
- Work directly in the existing repository, incrementally, one roadmap stage at a time. Do not rebuild the project from scratch.
- The owner prefers concise Turkish communication, informal tone, English technical terminology, and fast implementation over long explanations. He has experience with Unity, Unreal Engine, C#, C++ and Verse, but is new to web development. Explain web-specific concepts briefly only when needed or asked.
- Make targeted, modular changes. Preserve existing working behavior and user-tuned values unless the task explicitly requires changing them.
- Before starting a development task: check Git status and the current branch, fetch the current remote tracking information when permissions allow, and determine whether the local branch is ahead of, behind or diverged from its upstream. Preserve all existing uncommitted owner changes. Read the latest `PROJECT_CONTEXT.md`; if the remote has newer context, inspect it before implementation. Do not silently assume local tracking information is current when fetching fails.
- If the branch is behind or diverged, inspect the differences before editing. Do not overwrite owner changes or automatically resolve conflicting changes; obtain owner approval for conflict resolution. If no upstream exists, report it rather than choosing a different push destination without authorization.
- After completing a development task: run relevant regression tests and required checks; update `PROJECT_CONTEXT.md` with implementation details, design decisions, test results, known limitations and the next planned stage; update `AGENTS.md` when necessary; then review the Git diff, including the staged diff.
- When the task is complete and checks pass, create a descriptive Conventional Commits commit containing only the intended task changes and push it to the current remote branch, subject to available permissions. Stage specific files or hunks; do not include unrelated owner changes, credentials, secrets or temporary files. This standing authorization replaces the previous suggested-commit-only workflow; do not request separate owner confirmation for each routine commit and push.
- Do not force-push, perform destructive Git operations or automatically resolve conflicting changes without owner approval. Do not publish the site or change DNS without an explicit request.
- If tests fail, report the failure clearly and resolve it within the task where possible before committing. If pushing fails, report the error and whether a local commit was created; do not claim the remote was updated. Respect permission failures and report any remaining blockers.
- After each task, report changed files, implementation, checks actually run, manual test instructions where relevant, unverified behavior, the commit hash and push status. Do not claim browser tests passed unless actually run.
- Record implementation completion and owner visual approval separately. Never infer visual approval from automated checks or advance to another development stage without the owner's request.
- Keep the portfolio a programming showcase; prioritize original, polished, performant, reusable systems over adding many features quickly. Avoid unnecessary abstractions and dependencies.

## Technical constraints
- HTML, CSS, vanilla JavaScript ES modules, HTML Canvas 2D. GSAP may be considered when genuinely needed, not a requirement. No React, Three.js, backend, build framework or dependency-heavy tooling at this stage.
- Canvas is the rendering/effects layer. Real windows, text, controls and accessible UI remain HTML/CSS elements.
- Keep Dot Matrix Engine independent from the portfolio UI; app/input/bootstrap logic belongs outside particle simulation where practical. Maintain clear separation of update and render.
- Local development uses VS Code and an HTTP preview server; deployment planned via GitHub Pages with the custom domain `erenguneri.com`.
- Preserve responsive CSS pixel coordinates and devicePixelRatio-aware rendering. Preserve particles' home coordinates during effects. Resize currently regenerates the grid; state-preserving resize is future work.

## Current task
**Stage 10 — Virtual Camera System** is implemented; owner visual review is pending. Stage 09 is manually tested and owner-approved. The next planned stage is **Camera-Based Fullscreen & Restore**, only after owner approval and a new development request. Keep camera previews exclusive to the playground and the actual desktop camera at identity. Non-identity camera previews suspend window drag/resize; Reset restores them. Preserve Diagonal routing (Straight alternative), Hybrid rendering (Solid/Particle alternatives), Persistent recruitment (Dynamic/Real-Time alternatives), approved desktop composition, all tuning, budgets and Stage 09 visual priority. Do not implement production fullscreen, boot, radial waves, Settings, audio or application content during Stage 10. Follow the permanent Git workflow above and update PROJECT_CONTEXT.md after verification.
