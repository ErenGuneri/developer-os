# Developer OS — Project Context & Handoff

Handoff from ChatGPT to Codex, 10 December 2026. This is a distilled record of project-relevant decisions from the design and implementation conversations, not a verbatim transcript. Actual repository code and newer user instructions take precedence.

## Project goal
Create a personal game developer portfolio for Eren Güneri as an interactive fictional desktop environment. The website is itself a programming showcase. Build a standalone Dot Matrix Engine playground first and integrate it into the portfolio desktop. The visual language may later inspire SnakeOS in Two Man Job. Developer OS is a working title. Planned hosting is GitHub Pages with HTTPS on the purchased domain `erenguneri.com`.

## Long-term desktop design

- Each application has at most one open window. Users can work with multiple independent app windows and drag, resize, minimize, maximize, restore or close them. The window manager will track focus and z-order.
- Use minimalist white desktop icons. Dynamic connection lines link each icon to its associated window.
- During dragging, the HTML window follows the pointer directly. Its particle border follows with a subtle spring delay.
- A simplified single-window layout is an option for mobile devices.
- Keep all planned applications, including Recycle Bin for abandoned and unfinished projects. Leave virtual desktops, complex file systems and process management outside the desktop scope.

## Art direction: Dot Matrix Design System
- Minimalist black-and-white, geometric, futuristic, technical. Use accent colors selectively. The experience should feel fluid, mechanical and polished.
- References: Watch Dogs 1 ctOS; Diabolical Studios' dot background; yigitdoruk.com and diabolical.studio as quality/inspiration references, never direct copies. The earlier SnakeOS prototype was a simple Kali-inspired blue-gradient snake logo concept, not the new visual identity.
- Avoid depending on CRT, scanlines, fisheye, generic hacker-terminal aesthetics or glitch effects for identity.
- Core visual signature is a continuous living, responsive dot grid. Individual dots can leave their home positions, gather and form window boundaries, then dissolve and return to the grid when a window closes. This is the signature animation the owner especially liked in the earlier interactive prototype (Idle, Mouse repulsion, Wave, Open App).
- Dots can form ASCII-like icons, symbols, logos, typography and image silhouettes; use procedural icons, dynamic wallpapers and pulses where appropriate.
- Dynamic connection lines between app icons and open windows; per-particle color, brightness and opacity; spring-based geometric motion. Real UI remains HTML/CSS.
- Earlier exploratory concepts included cinematic project media, large typography, smooth transitions and hover previews; these are optional ideas, not fixed implementation requirements. Keep mobile usability, performance, and quick access to projects/CV in mind. Avoid visual gimmicks that obstruct portfolio content.

## Technical stack and repository
HTML, CSS, vanilla JavaScript, ES modules, Canvas 2D, VS Code, Git and GitHub Desktop. Local HTTP development via Microsoft Live Preview. GSAP optional if needed later. No React, Three.js, backend or build system initially. Existing local Git repository created by owner. Source layout:

```
developer-os/
  index.html
  playground.html
  assets/
    icons/
  css/
    desktop.css
    style.css
  js/
    main.js
    workspace.js
    desktop/
      applications.js
    engine/
      DotMatrixEngine.js
      DotMatrixMask.js
      DotMatrixPerimeter.js
      DynamicParticleRecruitment.js
      Particle.js
      RealTimeParticleRecruitment.js
    playground/
      main.js
    windows/
      ParticleWindow.js
      WindowManager.js
      createWindowElement.js
```

Stage 05 was confirmed in the local repository at commit `d45f606` (`spring functionality`).

## Roadmap & current state
1. [x] Responsive dot grid — tested by owner.
2. [x] Particle data structure — completed; subsequent stages built on it.
3. [x] Particle state/behavior system, game loop and delta time.
4. [x] Mouse attraction & repulsion — owner explicitly confirmed working.
5. [x] Spring-based movement — verified in the local source.
6. [x] Dot matrix image & symbol generation — owner verified image generation, including a snake silhouette, particle gathering and release.
7. [x] Window materialization & dissolve — initial single-window result visually tested and approved by the owner.
8. [x] Stage 08A — Multi-Shape Particle Ownership and two independent test windows. Both windows were manually tested and approved by the owner.
   - [x] Stage 08B — Window Dragging & Resizing. Manually tested and approved by the owner.
   - [x] Stage 08C — Window Management (focus, z-order, minimize, maximize, restore and close). Manually tested and approved by the owner.
   - [x] Stage 08D — Desktop Environment & Application Icons.
   - [ ] Stage 08E — Dynamic Connection Lines.
9. [ ] Per-particle color & brightness (basic color/opacity already exist).
10. [ ] Virtual Camera & Radial Wave System.
11. [ ] Boot Sequence.
12. [ ] Window manager integration with live application content.
13. [ ] Performance optimization.

## Existing implementation
- `index.html` and `js/main.js` launch the portfolio desktop. `playground.html` and `js/playground/main.js` retain the two test windows, image and symbol controls, `1`/`2` mouse modes and recruitment selector.
- `style.css` supplies the base dot grid, window layers and chrome. `desktop.css` supplies the desktop composition and icon states.
- `workspace.js` binds the shared engine, window manager, canvas-local mouse input, resize and frame loop with a 0.05-second delta cap. The desktop and playground provide their own placement and resize policies.
- `DotMatrixEngine`: constructor accepts canvas and gets 2D context; initial spacing 20 CSS px, radius 1.2, color `#484848`; CSS dimensions and DPR-scaled backing store via resize/setTransform. `generateGrid` centers points, creates Particle instances into `particles`. `render` clears and calls `drawParticles`, which currently draws individual particles with their own color and opacity (reset globalAlpha to 1 afterwards). Resize regenerates all particles.
- `Particle`: `homeX/homeY`, `x/y`, `targetX/targetY`, `velocityX/velocityY`, `radius`, `color`, `opacity`, `state`. Home position retained during animation. `ParticleState` frozen enum-like object: IDLE, SEEK, RETURNING, REACTIVE. Methods `setTarget(x,y)`, `setReactiveTarget(x,y)`, `returnHome()`, `update(deltaTime, stiffness, damping)`.
- IDLE can mean settled at home or at an assigned target. REACTIVE stays reactive while the pointer affects it. Pointer interaction skips owned particles, SEEK particles and non-reactive particles with non-home targets. It computes influence from home coordinates, uses linear falloff and caps attraction displacement at the distance to the cursor. Leaving the interaction area calls `returnHome` on reactive particles.
- Spring update uses damped acceleration `(target - position) * stiffness - velocity * damping`, semi-implicit integration and substeps of at most 1/120s. Particles snap to the target and zero their velocity when distance is below 0.05 and speed is below 0.1. The engine uses normal or reactive spring parameters based on state.

## Tuning
Current values are `interactionRadius = 80`, `interactionStrength = 25` and stiffness/damping `300/25` for both normal and reactive springs. The previous mouse spring was `300/15`. Default mode is repulsion.

Spring presets discussed (normal stiffness/damping, reactive stiffness/damping):
- Balanced: 120/16, 180/22 (initial suggested implementation).
- Soft & Fluid: 80/10, 120/15.
- Mechanical: 200/29, 300/36 (selected in prior UI, not independently verified in local code).
- Elastic: 150/8, 200/12.

## Stage 06 handoff
- `DotMatrixMask.js` converts `#`/ `.` bitmap rows to centered CSS-pixel targets. It samples local images with Canvas 2D, preserving aspect ratio and using up to 41 cells per axis, within the current grid capacity. Images with transparent samples use alpha for their silhouette. Opaque images use dark pixels as foreground.
- Symbol and image previews share the `playground-mask` shape ID. Each preview updates that group within the available particle budget. Release sends its dots back using the existing spring.
- The playground has Symbol, Open image and Release controls. File decoding stays in the browser. Resize resets the active shape and invalidates pending image loads. Release and Symbol also invalidate pending loads.
- Node checks exercised target placement, deterministic assignment, settling and release, exact-home ownership, pointer modes, DPR scaling, resize and mask sampling. The owner subsequently confirmed the image, symbol, gathering and release flows in the playground.

## Stage 07 handoff
- `DotMatrixPerimeter.js` produces exactly spaced rectangle targets with one dot at each corner. The shared window class, now `ParticleWindow.js`, aligns HTML bounds and Canvas targets in CSS pixels. Panel dimensions, dot spacing and reveal timing are tunable in its `settings` object.
- The window uses nearest-home assignment. Its dots stay protected from the pointer through formation and until they reach home on release. The return glow fades over `shapeReturnFadeSeconds` in `DotMatrixEngine.js`. Each particle keeps its original home, color and opacity.
- The HTML panel fades in as the border dots approach their targets. Closing fades the panel out and immediately sends the dots home. The owner visually confirmed the initial single-window implementation.

## Stage 08A handoff

- `formShape(id, targets, { dissolve })` creates or updates one group. It reuses owned dots by target index and seeks the nearest available home position for additional slots. Invalid or oversized requests leave existing groups intact. `getAvailableParticleCount(id)` includes free dots and those already reserved for that ID.
- `releaseShape(id)` sends only that group's particles home. Each dot stays reserved for its group until it settles at home. Reopening with the same ID can reclaim those still returning and retarget them with their current positions and velocities.
- The playground panel IDs `window-a` and `window-b` each follow the Stage 07 reveal and dissolve logic. The layout uses separate slots side by side on wide screens and stacks them where space permits on narrower screens. The mask preview coexists with both groups. Viewport resize rebuilds the pool and resets both panels, all shape controls and pending image loads.
- Local checks covered exclusive ownership across mixed operations, pool exhaustion, stable updates, interrupted dissolves, CSS-pixel border alignment, DPR, both mouse modes, symbol and image coexistence and viewport reset. These used Canvas and DOM doubles. The owner subsequently confirmed both windows worked correctly in manual testing.

## Stage 08B handoff

- Dragging a title bar translates the HTML panel immediately. `translateShape(id, dx, dy)` offsets the existing spring targets while preserving membership, current positions and velocities. Gesture coordinates are clamped to the area above the playground controls. Pointer up, cancellation, capture loss, blur, close and viewport resize end the interaction.
- The bottom-right handle snaps the panel dimensions to the current dot spacing, normally 10 CSS pixels. Rectangle targets have stable slots for the four corners and for edge dots measured from their nearest corner. Forming with the same ID retains matching slots, recruits nearby dots for new slots and dissolves excess dots home. Resize is capped by the available particle count, viewport and the tunable window size limits in `ParticleWindow.js`.
- Closing and reopening retains a window's last geometry within the current viewport. Viewport resize resets both panels and their gestures along with the particle pool, as in Stage 08A. Spring and mouse interaction tuning is unchanged.
- Local checks covered translation without reassignment, resizing while preserving corners, pool exhaustion, pointer capture and cancellation, viewport clamps, independent windows and symbol/image and mouse regressions. The owner subsequently approved the Stage 08B browser behavior.

## Dynamic Particle Recruitment experiment

- The owner visually approved Real-Time Recruitment and selected it as the default for both windows. The Window particles selector also offers Persistent and Dynamic Recruitment for comparison. The owner liked the Dynamic variant's local deformation concept and found its particle replacement noticeably delayed.
- `DynamicParticleRecruitment.js` uses the row-major home grid for radius-limited lookup. The settings object exposes the scan interval, movement and home-distance thresholds, minimum distance improvement, search radius, work and handoff budgets, join distance and fade time. The current scan interval is 45 ms, with a 7 CSS-pixel movement threshold and a 12 CSS-pixel minimum improvement.
- In Dynamic mode, the outgoing dot keeps its slot until a nearby incoming dot has approached and faded in. The outgoing dot then returns home with the existing dissolve. Both remain exclusively owned during their transitions. If no suitable spare particle is available, the current dot keeps its slot. Translation remains immediate. Resize retains compatible handoffs, and mode changes and close unwind incoming dots without resetting spring positions or velocities.

### Real-Time Recruitment variant

- `RealTimeParticleRecruitment.js` evaluates geometry changes before physics on each animation frame. It shares the row-major neighborhood lookup and compares squared home distances. The owner-tuned hysteresis is now 32 CSS pixels squared. Work is capped per window at 256 evaluated targets and 48 replacements per frame. If a scan hits a cap, subsequent frames continue from the next slot.
- The new dot takes the border slot immediately and the previous dot begins returning in the same physics step. Both keep their current positions and velocities. A returning dot is eligible for immediate reuse by its own window if its physical position is still within the configured reclaim distance. Other shapes keep exclusive ownership. When no suitable candidate exists, the current dot stays assigned.
- Current handoff spring stiffness/damping is `1100/62` for incoming dots and `600/45` for returning dots. The 45 ms incoming and 60 ms outgoing glow transitions are visual only. Stage 08C preserves these settings and the global springs and mouse tuning.
- Regression checks covered sub-7-pixel handoffs, position and velocity continuity, immediate reclaim, hysteresis, an exhausted pool, overlapping windows, repeated resize and mode switches, close/reopen, and image and symbol coexistence.

### Three-mode benchmark

The Stage 08B headless Chrome benchmark replayed the same two-window path at 1920 × 1080 CSS pixels, DPR 1, 5,184 grid dots and a fixed 60 Hz simulation step. Each mode had 1,440 sampled frames with warmup and rotated run order. Times are median / p95 milliseconds. Update includes target translation and render uses software Canvas 2D with a synchronous one-pixel readback. This benchmark predates the owner tuning and Stage 08C window layers. Real-Time ran with hysteresis 64 and incoming springs `900/55`.

| Mode | Update (ms) | Render (ms) |
| --- | ---: | ---: |
| Persistent | 0.100 / 0.135 | 5.665 / 6.280 |
| Dynamic Recruitment | 0.145 / 0.190 | 5.820 / 6.535 |
| Real-Time Recruitment | 0.210 / 0.265 | 5.785 / 6.100 |

## Stage 08C handoff

- `WindowManager.js` tracks the active window and stacks each HTML panel with its own transparent particle Canvas. Opening, clicking, dragging and resizing focus the window. Hiding the active window promotes the next visible one. The focus fade takes about 180 ms and moves border color between gray levels 158 and 232.
- The engine still updates one particle pool and draws it in one traversal. Optional render layers route window-owned dots to their matching Canvas context. The desktop Canvas draws the grid, image and symbol shapes, and dissolving dots after a window is hidden. Each window layer shares the desktop's CSS coordinates and backing-store pixel ratio.
- Title-bar controls minimize, maximize or restore, and close. Minimize fades the panel out and releases its border, while keeping the DOM and geometry. The corresponding playground button restores it through the existing reveal. Maximize fits above the playground controls and can coarsen border spacing under particle pressure. If the requested geometry exceeds the budget, the window stays as it is and the playground shows a message. Title controls keep their own pointer handling and the maximized title bar and resize grip suspend geometry gestures.
- Viewport resize cancels gestures and resets both windows and the particle pool, as in Stage 08B. Headless Chrome at DPR 2 verified overlap hit testing and Canvas routing, title control drag protection, focus transfer, minimize and geometry restoration, maximize and restore, close, default recruitment and real PNG decoding. Local regression checks covered focus fade, scarce particles, resize cleanup and mode switching.

## Stage 08D handoff

- The nine application definitions in `js/desktop/applications.js` supply stable IDs, names, SVG URLs, initial window sizes and a shared placeholder component. The SVGs are editable individual files under `assets/icons/`. Native launcher buttons open, focus or restore the same registered window. Real-Time Recruitment remains the desktop default.
- Both entry points reuse the engine, `ParticleWindow`, `WindowManager` and the same window markup factory. Border backing stores are sized when visible and released on minimize or close.
- The desktop reserves a left rail on wide screens and moves the launcher above the work area on narrow screens. Drag, resize and maximize stay inside that work area. A desktop viewport resize rebuilds the grid, then reforms and clamps open windows in front-to-back priority. Windows that cannot fit remain reachable from their launcher as minimized. The playground keeps its viewport reset behavior.
- Headless Chrome at DPR 2 verified all nine SVGs and accessible launcher buttons, single-instance focus, minimize/restore, maximize/restore, workspace bounds, narrow layout and reflow. The separate playground passed the window focus, layering, recruitment-mode and real PNG preview checks.

## Future boot sequence
- The screen opens completely white. A virtual camera is zoomed in on a single white particle until it fills the viewport.
- Over approximately 2–3 seconds, a smooth logarithmic zoom-out returns the camera to the default grid scale and reveals the surrounding white particles.
- As the camera approaches its default scale, a radial brightness wave travels from the center toward the viewport corners, changing particles from white to their default gray. Desktop UI and application icons may fade in as the wave passes.
- Aim for a continuous transition from white to the desktop. Account for skipping the intro and honoring `prefers-reduced-motion`.
- Apply camera transforms at render time and preserve each particle's simulation position and home position.

## Future audio design

- Use a modular `AudioManager` with HTML Audio and the Web Audio API.
- Create original UI sound effects and a boot sequence sound. Ambient background music can be optional.
- Use Media Player to showcase original music and sound design work.
- Provide master, music and SFX volume controls, mute and persistent audio preferences.
- Respect browser autoplay restrictions and user consent. Start audio only after an appropriate user action.
- Explore an optional audio-reactive dot matrix wallpaper using frequency analysis.

## Future OS features (not yet implemented)
Application content and behavior for Projects, About Me, Resume, Terminal, Contact, Media Player, Certificates, Settings and Recycle Bin for abandoned and unfinished projects. Final desktop composition, icon artwork, audio, boot sequence and Easter eggs remain future work. OS name TBD.

## Known limitations / technical debt
- Viewport resize rebuilds particles. The desktop retains accessible window geometry and DOM state, then reforms borders with the regenerated pool. Preserving individual particle state across viewport changes remains future work.
- Pointer attraction and repulsion are mouse-only. Touch effects and reduced motion are future work.
- All particles update/render each frame and drawing uses per-particle paths. Initial same-style batching was removed to support individual visual properties. Spatial lookup, squared-distance checks, style batching and actual performance profiling planned later.
- Initial and resize assignment scan the grid for each new target that needs a particle. Persistent dragging only updates targets. Both recruitment modes add bounded local lookup using the regular grid.
- Window border layers currently use full-viewport transparent backing stores. Revisit layer bounds if the desktop needs many concurrent windows or larger viewports.
- At full 2560x1440 CSS viewport and spacing 20, grid has 9,216 dots. Real viewport, DPR and hardware can differ from the headless benchmark.

## Development workflow preference
Owner originally wanted to understand each system but later explicitly requested much faster progress because shop work interrupts him. Prefer direct implementation, short summaries, concise tests and suggested commits over lengthy tutorials. Continue one stage at a time and let owner test visually and tune settings. Do not introduce major design changes without discussion. Relevant prior suggested commit messages:
- `feat: initialize dot matrix engine with responsive grid`
- `feat: implement particle data structure`
- `feat: implement game loop and particle behavior system`
- `feat: implement pointer attraction and repulsion`
- `feat: implement spring-based particle movement`
These are suggestions from prior conversations, not verified Git history.
