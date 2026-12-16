# Developer OS deployment

The **ErenGuneri/developer-os** repository uses `main` for development and `gh-pages` at `/ (root)` for the reviewed GitHub Pages production tree. Publishing uses an explicit push to `gh-pages`.

## Release history

### Stage 15 — Mobile startup

The owner approved production deployment on 16 December 2026. Source `596ab77429d319442463f29f6c9be5dd9b7ef751` was pushed to `main` and published as `e7ba695e4f1f89ec52c50aefc7e87bd3ed157464`, a direct child of the M03 publishing commit. GitHub Pages completed successfully at 13:20 TRT. The HTTPS root and manifest returned 200, the manifest matched the reviewed artifact byte for byte and all 91 manifest-listed files matched SHA-256. Chrome verified the live mobile intro, Projects and Lumiraptor, plus desktop launchers and Projects. [Pages run](https://github.com/ErenGuneri/developer-os/actions/runs/49773638399)

The development source uses mobile-only resource hints at the canonical root and loads the mobile engine alongside the shell and styles. Space Odyssey requests its showcase adapter when selected. The Stage 15 release build uses the pinned esbuild dev dependency to minify the mobile engine's static module graph into its existing URL. The build reads the reviewed Git blobs, preserves relative dynamic imports and records the bundle transform in the manifest. Live Preview can serve the modular source directly. Benchmark measurements and test results are in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md#stage-15--mobile-startup-performance).

When reviewing a future authorized artifact, check mobile and desktop at the root and at `/developer-os/`. In Chrome DevTools, use a first navigation with an empty HTTP cache and a second normal navigation with caching enabled. Check the boot dot and intro, then compare shell, CSS and engine requests in the Network panel. Mobile may request the same icon for the favicon and launcher through separate Resource Timing entries. Verify transferred bytes as well as request entries. Selecting Space Odyssey should trigger the first requests for the 3D pipeline. The strict release preview uses `Cache-Control: no-store`. Use a cache-enabled, compressed loopback preview for warm-cache benchmarking.

### M03 — Mobile boot

The shared mobile entry starts Network Genesis + Signal Ignition at the canonical root and in the standalone playground. Check the centered opening dot, live Constellation handoff, tap/Escape skip, reduced motion, and `?boot=off` on the exact artifact. Only the playground exposes replay and tuning. The owner authorized direct production delivery for phone evaluation. Timing and validation are recorded in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

Source `b38340bff66f4a85a950c9dd05283e88a0dd1652` is live from publishing commit `143d2f0dedb3c1db6751d7750815183064643101`. Pages succeeded, the canonical root and exact manifest matched the reviewed artifact, and all 91 listed file hashes verified. Physical phone verification is pending. [Pages run](https://github.com/ErenGuneri/developer-os/actions/runs/49377234195)

## M01.3 — Public mobile preview, 14 December 2026

The owner visually approved M01.2 at `9c1c82946521f1ac6515faafc5f97fbe59291326` and authorized this device-testing preview. [Mobile preview](https://erenguneri.com/mobile-playground.html) is direct-only with noindex and all 42 lab controls. Keep desktop at the root without routing or promotion. The explicit allowlist exception covers only mobile-playground.html, css/mobile-playground.css and seven named js/mobile modules. Preserve existing shared dependencies and desktop defaults. Wait for owner phone testing before further development. No physical device was tested.

Source `d6428153bec7fc7f1d05bfb5ab74956d264373a5` published as `af80a52c75c118a3d640409dbb946d134d36f3d8`, directly after a275018. [Pages run](https://github.com/ErenGuneri/developer-os/actions/runs/49268844372) succeeded and Pages reported built. Both entry points and RELEASE.json returned HTTPS 200. The live manifest matched exactly and all 81 checked public files matched SHA-256. Chrome touch emulation and desktop Projects passed live. Strict artifact tests passed at root and under /developer-os/ with mobile 82 regular, 73 reduced, 82 Canvas and desktop release 38 regular, 35 reduced.

The owner recovered the third release using `gh api --method POST repos/ErenGuneri/developer-os/pages/builds`. For an authorized deployment, inspect the workflow, latest Pages build and live manifest first. Only for a confirmed stale deployment request one rebuild, then recheck `gh api repos/ErenGuneri/developer-os/pages/builds/latest` and the canonical manifest. No recovery was needed for M01.3.

### Earlier releases

The first public release published source `4f05be6221463fd1d90887b4240d7e653069c978` as publishing root `3c0ffaf439b236c10f7b0eeec41f941482b5ffe1` (74 files). On 13 December 2026, GitHub repository metadata showed that the repository is public and Pages is enabled. The HTTPS home page and live `RELEASE.json` returned HTTP 200 with the first source, and both plain HTTP and HTTPS `www` returned 301 to the HTTPS apex. The publishing branch includes `RELEASE.json` with the exact source SHA and each file's SHA-256 and size. Release records and validation are in `PROJECT_CONTEXT.md`.

The second public release introduces the owner-approved Settled Sequential + Fast preset and launcher toggle. Source `628f590d2d5633bb33484dcf3f79a7941b5f188d` was pushed to `gh-pages` as `1e74948d6824877ed41f48d0bad6c1f839b30b7d`, a direct child of the first publishing commit. The reviewed production tree contains 75 files. [Second GitHub Pages run](https://github.com/ErenGuneri/developer-os/actions/runs/49152789497)

The second release went live on 13 December 2026. The canonical live manifest identified the new source and matched the reviewed bytes. The HTTPS home page and certificate validated, and both redirects still point to the HTTPS apex. [Live release manifest](https://erenguneri.com/RELEASE.json)

The third public release includes the desktop polish, Diagonal/Solid connections and the closer, denser Space Odyssey showcase. Source `437afca19f29affd17aec4f0b9ea5a14cba59d36` was pushed to `gh-pages` as `a275018fc8c5079bada186723e4b4ecc93f479d2`, a direct child of the second release. The reviewed production tree contains 75 files. [Third GitHub Pages run](https://github.com/ErenGuneri/developer-os/actions/runs/49159016977)

On 13 December 2026 at 23:35 TRT, the Pages build had succeeded, its first deploy had failed at GitHub's deployment service, and the retry remained queued. The canonical live manifest still identified the second release. [Live release manifest](https://erenguneri.com/RELEASE.json)

## Explicit release procedure (Windows, macOS, Linux)

Building and verifying a Stage 15 artifact requires Git, Node.js 22 or newer and `npm ci` in the source checkout. Keep `main` checked out. An agent must receive an **explicit deployment request** before pushing a future production release. A normal development commit/push never requests a deployment.

1. Fetch and inspect before choosing a release:

   ```text
   git status --short
   git branch --show-current
   git fetch origin
   git rev-list --left-right --count HEAD...origin/main
   npm ci
   node scripts/audit-public.mjs
   node --test tests/release.test.mjs
   ```

   Preserve owner changes. Review behind/diverged branches and public-history findings; never auto-resolve conflicts or rewrite history. Run relevant browser regression suites against `main` and the candidate output. Select the reviewed **full 40-character source commit SHA**, including approved attribution/metadata changes.

2. Build into a **new, nonexistent directory outside the repository**, preferably in the OS temporary directory. Replace the placeholders with the reviewed SHA and a task-owned path. Quote paths with spaces in the shell used:

   ```text
   node scripts/release.mjs build FULL_SOURCE_COMMIT_SHA NEW_EXTERNAL_RELEASE_DIRECTORY
   ```

   The committed `scripts/production-files.json` is the explicit allowlist. Build reads only those committed Git blobs, preserves their exact case/relative paths, GLB checksums and license notices, and removes loopback development preview entry imports from generated `js/main.js`. For sources with the Stage 15 bundle step, the mobile engine is bundled at `js/mobile/main.js` using the version pinned by the reviewed source. The release check validates the inline router, preload references and lazy module paths. Missing dependencies, case mismatches, modified models, symlinks, unsafe paths and development files fail validation. `.nojekyll`, `CNAME` (`erenguneri.com`), attribution and applicable licenses are mandatory. The Stage 15 allowlist has 91 files plus generated `RELEASE.json`.

3. Serve that output locally (opening `file://` is unsuitable for ES modules/GLBs):

   ```text
   node scripts/serve-release.mjs REVIEWED_RELEASE_DIRECTORY
   ```

   The read-only server binds to loopback on a free port, prints its URLs and enforces exact manifest path/case. Ctrl+C stops it. Test `/` and a nested `/developer-os/` mount to check relative paths. Inspect boot, all nine launchers, Network/Explorer, the Space Odyssey cycle in both directions, drag/inspection/recovery, responsive layouts, reduced motion and disabled-WebGL fallback. Check the browser console/network panel for errors. Development query flags must not add preview applications. Credits/source/license links must be present in Development. This helper and validation fixtures stay on `main`, outside the published tree.

4. After reviewing the exact output, prepare the publishing branch:

   ```text
   git fetch origin
   node scripts/release.mjs prepare REVIEWED_RELEASE_DIRECTORY
   git log -1 --format=fuller gh-pages
   git ls-tree -r --name-only gh-pages
   git show gh-pages:RELEASE.json
   git status --short
   ```

   `prepare` rebuilds the expected byte set from the manifest's source commit and rejects added/tampered/missing files. It uses an isolated temporary Git index, never switches `main` or replaces its working tree. The first `gh-pages` commit has no source-history parent; later releases have the previous publishing commit as parent. Stale/diverged publishing refs fail; inspect and fast-forward them explicitly after fetching. Ref updates use an expected-old-SHA lease. There is no force-push or history replacement.

5. Only with the owner's explicit release request and after any publication blockers are resolved:

   ```text
   git push origin main
   git push origin gh-pages:gh-pages
   git ls-remote --heads origin main gh-pages
   ```

   GitHub Pages publishes the reviewed `gh-pages` commit. Confirm the remote hashes and poll the live `RELEASE.json` until it identifies the reviewed source. To roll back, explicitly release a previously reviewed source SHA as a new publishing commit, preserving the existing publishing history.

## Owner-only GitHub and DNS reference

The public site is active. These initial-setup steps are retained for reference. Before a future administrative change, review the relevant audit notes in `PUBLIC_REPOSITORY_AUDIT.md`.

1. Repository → **Settings → General → Danger Zone → Change repository visibility → Public**. Confirm the correct repository and GitHub's consequences. Original work does not gain an open-source license through visibility alone. [GitHub visibility guide](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility).
2. Repository → **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: gh-pages → /(root) → Save**. Keep `main` as default/development. [Publishing source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
3. Prefer verifying ownership of `erenguneri.com` in account Pages settings using GitHub's generated TXT challenge. In repository Pages settings set **Custom domain: erenguneri.com**, then Save. The prepared `CNAME` contains the same name. Fetch any GitHub-created publishing commit before the next release; preserve it as a parent.
4. At the DNS provider, configure the apex `@` with GitHub Pages' current four A records: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`. For optional IPv6 add the documented AAAA values. For `www`, add CNAME → `ErenGuneri.github.io` (no repository suffix). Reconcile conflicting web records intentionally and preserve unrelated mail/TXT records. Do not add wildcard records. Add the GitHub custom domain before pointing DNS. [Official domain/DNS guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
5. Wait for GitHub's DNS check and certificate provisioning, then enable **Enforce HTTPS** in Pages settings. DNS/certificate propagation can take time. Check the Pages deployment run and verify the custom domain/certificate rather than assuming the prepared CNAME makes it live.

## Post-release verification

Verify `https://erenguneri.com/`, HTTP and `www` redirects, valid HTTPS, and the live `RELEASE.json` source SHA. Check released runtime files against the manifest and record browser checks for the local release artifact separately from live HTTP checks. Production enhancements and physical-device testing follow their own scope.
