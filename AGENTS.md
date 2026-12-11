# Developer OS — agent instructions

This repository is Eren Güneri's personal game developer portfolio, built as a fictional operating system. Read `PROJECT_CONTEXT.md` before implementing changes; it records the design direction, architecture, roadmap and handoff status. Inspect the actual repository to confirm the current state and settings before editing.

## Workflow
- Work directly in the existing repository, incrementally, one roadmap stage at a time. Do not rebuild the project from scratch.
- The owner prefers concise Turkish communication, informal tone, English technical terminology, and fast implementation over long explanations. He has experience with Unity, Unreal Engine, C#, C++ and Verse, but is new to web development. Explain web-specific concepts briefly only when needed or asked.
- Make targeted, modular changes. Preserve existing working behavior and user-tuned values unless the task explicitly requires changing them. Check `git status` and avoid overwriting unrelated or uncommitted changes.
- After each stage: report files changed, what was implemented, how to manually test it, any unverified behavior, and a suggested Git commit message. Run appropriate checks available locally. Do not claim browser tests passed unless actually run. Do not commit, push, publish, or change DNS without explicit request.
- Keep the portfolio a programming showcase; prioritize original, polished, performant, reusable systems over adding many features quickly. Avoid unnecessary abstractions and dependencies.

## Technical constraints
- HTML, CSS, vanilla JavaScript ES modules, HTML Canvas 2D. GSAP may be considered when genuinely needed, not a requirement. No React, Three.js, backend, build framework or dependency-heavy tooling at this stage.
- Canvas is the rendering/effects layer. Real windows, text, controls and accessible UI remain HTML/CSS elements.
- Keep Dot Matrix Engine independent from the portfolio UI; app/input/bootstrap logic belongs outside particle simulation where practical. Maintain clear separation of update and render.
- Local development uses VS Code and an HTTP preview server; deployment planned via GitHub Pages with the custom domain `erenguneri.com`.
- Preserve responsive CSS pixel coordinates and devicePixelRatio-aware rendering. Preserve particles' home coordinates during effects. Resize currently regenerates the grid; state-preserving resize is future work.

## Current task
**Stage 09 — Per-Particle Visual Animation System** is implemented; owner visual review is pending. The next development stage is **Virtual Camera System**, only on a new request. Keep visual demos exclusive to the playground. Shape ownership/focus/dissolve takes priority and cancels new visual overlays; preserve original UI appearance. Stage 08E is owner-approved: Diagonal routing (Straight alternative), Hybrid rendering (Solid and Particle alternatives), Persistent window recruitment (Dynamic and Real-Time alternatives). Preserve approved desktop composition, visual/physics tuning, budgets, launcher outlines and separate playground. Do not implement radial waves, camera, fullscreen zoom, boot, Settings, audio or application content during Stage 09. Update PROJECT_CONTEXT.md after verified work.
