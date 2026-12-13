# Developer OS deployment

One repository: **ErenGuneri/developer-os**. `main` stays the active development branch. `gh-pages` holds the reviewed stable production tree. GitHub Pages publishes only `gh-pages` at `/ (root)` after the owner enables it. There is no push-to-main deployment workflow, paid hosting or backend.

## First release status

Stage 14D.2D was visually owner-approved at `60ee31a`. Stage 14D.2E prepares the first public release; it does **not** change visibility, enable Pages or modify DNS. Review `PUBLIC_REPOSITORY_AUDIT.md` before administrative changes, especially the existing personal commit email. Prepared source is `4f05be6221463fd1d90887b4240d7e653069c978`; publishing root is `3c0ffaf439b236c10f7b0eeec41f941482b5ffe1` (74 files). Final validation and administration status are recorded in `PROJECT_CONTEXT.md`; the publishing branch also includes `RELEASE.json` with the exact source SHA and each file's SHA-256/size.

## Explicit release procedure (Windows, macOS, Linux)

Prerequisites: Git and Node.js 22 or newer on PATH, and the existing repository checkout. Commands use Node/Git standard libraries only. Keep `main` checked out. An agent must receive an **explicit deployment request** before pushing a future production release. A normal development commit/push never requests a deployment.

1. Fetch and inspect before choosing a release:

   ```text
   git status --short
   git branch --show-current
   git fetch origin
   git rev-list --left-right --count HEAD...origin/main
   node scripts/audit-public.mjs
   node --test tests/release.test.mjs
   ```

   Preserve owner changes. Review behind/diverged branches and public-history findings; never auto-resolve conflicts or rewrite history. Run relevant browser regression suites against `main` and the candidate output. Select the reviewed **full 40-character source commit SHA**, including approved attribution/metadata changes.

2. Build into a **new, nonexistent directory outside the repository**, preferably in the OS temporary directory. Replace the placeholders with the reviewed SHA and a task-owned path. Quote paths with spaces in the shell used:

   ```text
   node scripts/release.mjs build FULL_SOURCE_COMMIT_SHA NEW_EXTERNAL_RELEASE_DIRECTORY
   ```

   The committed `scripts/production-files.json` is the explicit allowlist. Build reads only those committed Git blobs, preserves their exact case/relative paths, GLB checksums and license notices, and disables loopback development preview entry imports only in the generated `js/main.js`. `main` and all its playgrounds/tests remain intact. No runtime files are fetched from a CDN. Missing/case-mismatched dependencies, modified models, symlinks, unsafe paths and development files fail validation. `.nojekyll`, `CNAME` (`erenguneri.com`), attribution and applicable licenses are mandatory. There are 73 allowlisted files plus generated `RELEASE.json` in the initial release.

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

   Once Pages is enabled, pushing `gh-pages` publishes. Before that first enablement, pushing the prepared branch merely stores it in the still-private repository; confirm `has_pages=false` before doing so. Review hashes after every push. Do not create a second repository or change the default branch. To roll back, explicitly release a previously reviewed source SHA as a new publishing commit; preserve the existing publishing history.

## Owner-only GitHub and DNS administration

These steps are intentionally **not automated**. First review/accept the commit-email exposure (or separately decide a remediation plan) in the audit.

1. Repository → **Settings → General → Danger Zone → Change repository visibility → Public**. Confirm the correct repository and GitHub's consequences. Original work does not gain an open-source license through visibility alone. [GitHub visibility guide](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility).
2. Repository → **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: gh-pages → /(root) → Save**. Keep `main` as default/development. [Publishing source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
3. Prefer verifying ownership of `erenguneri.com` in account Pages settings using GitHub's generated TXT challenge. In repository Pages settings set **Custom domain: erenguneri.com**, then Save. The prepared `CNAME` contains the same name. Fetch any GitHub-created publishing commit before the next release; preserve it as a parent.
4. At the DNS provider, configure the apex `@` with GitHub Pages' current four A records: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`. For optional IPv6 add the documented AAAA values. For `www`, add CNAME → `ErenGuneri.github.io` (no repository suffix). Reconcile conflicting web records intentionally and preserve unrelated mail/TXT records. Do not add wildcard records. Add the GitHub custom domain before pointing DNS. [Official domain/DNS guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
5. Wait for GitHub's DNS check and certificate provisioning, then enable **Enforce HTTPS** in Pages settings. DNS/certificate propagation can take time. Check the Pages deployment run and verify the custom domain/certificate rather than assuming the prepared CNAME makes it live.

## Post-enable verification still required

Verify `https://erenguneri.com/`, `www` redirection if configured, valid HTTPS/certificate, correct `RELEASE.json` source SHA, no mixed content/missing assets/console errors, lazy GLB/Three loading, full boot, both morph directions/inspection, keyboard navigation and mobile-sized layouts. Confirm production remains unchanged after an ordinary `main` development push. Physical mobile devices, other browsers and secondary-laptop performance require separate actual tests. Until DNS, Pages and HTTPS checks pass, do not claim that the custom domain is live. Stop before Stage 14D.3.
