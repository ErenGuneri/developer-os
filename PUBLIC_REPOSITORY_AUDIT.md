# Public repository review — Stage 14D.2E

Initial reviewed baseline: `60ee31a7ff9c15335fba8e8a68644c1f5cb7489e`, 31 reachable commits and 340 unique blobs (about 10.6 MB of uncompressed blob data), all local reachable refs after a successful origin fetch. Repository metadata was checked read-only: private, Pages disabled, no Actions runs. No visibility, hosting, DNS, account setting or history rewrite was performed.

## Findings requiring owner review before making the repository public

- **Commit identity privacy:** one non-GitHub-noreply email appears in author/committer metadata across 30 baseline commits. Its value is intentionally omitted here. Making the existing repository public also exposes this history; excluding development files from the website does not hide it. The owner must accept that exposure or separately authorize a remediation plan before changing visibility. No identity/configuration or historical commit was silently changed.
- **Historical test artifact:** `.browser-stage10.png` remains reachable in older history, added in `704e43d` and removed in `3aea968`. It was visually inspected: a portfolio grid/window experiment, with no browser chrome, credentials or personal documents visible. It is absent from current tracked files and the production allowlist. No destructive cleanup was attempted.

These are repository-publication review items. Served production files exclude development history, commit-identity records, tests, playgrounds and private handoff documents. Its separate root commit starts a publishing-only history, but publishing commits also carry the configured Git author/committer identity. Every public branch's Git metadata therefore requires the same privacy decision. The owner still controls the repository's visibility.

## Credentials, paths and artifacts

All reachable blob bytes were read using Git's batch interface and verified against their Git object hashes. Text, GLB JSON metadata and commit messages were checked for private keys, common provider credentials, literal secret assignments, credential-bearing URLs, emails and local user paths. No likely credential was found. Local-path warnings in the initial broad scan were manually identified as prose about particle `position/home/target/velocity`, not filesystem paths. Current runtime files do not contain machine-specific dependencies. No tracked environment files, browser profiles/cookies, credential files, archives or executable tools were found; the intended GLBs and vendored JavaScript are the substantive binaries/dependencies. The historical screenshot was reviewed separately.

The read-only repeatable scanner is `node scripts/audit-public.mjs`. It prints counts and locations, never matched values. This is a heuristic scan plus manual source/artifact review, not proof that every possible secret has been detected. It covers reachable refs available locally, not inaccessible/deleted server refs, unrelated accounts or local untracked personal files. Rerun after release preparation; evaluate any new findings before publication.

At preparation checkpoint `5d8bf07`, the repeated audit covered 32 commits / 357 blobs. Three embedded-email findings are the intentionally synthetic GitHub-noreply identity in the isolated release fixture, not credentials or a person's contact address. The existing personal commit-email finding remains; no likely credential was identified.

## Licensing

The original Sketchfab API record confirms **CC BY 4.0** for “whale 3d model” by **JUDE_ARTZZ_STUDIO**, checked on 13 December 2026. Required credit, source/license links and the known adaptation/presentation are recorded in `THIRD_PARTY_ASSETS.md`, the asset README and Space Odyssey's Development tab. Lumiraptor is Eren Güneri's original model. Both supplied GLB hashes remain unchanged. Three.js r187 and its official addons retain their full MIT license/notices and vendor README. No additional external library, font download or icon package was found in the runtime tree. No blanket open-source license was assigned to the owner's original work.

No unresolved licensing blocker was identified for this reviewed file set. Commit-email privacy requires the owner's decision before public repository administration. See `DEPLOYMENT.md` for the separate, explicit deployment procedure and manual administration steps.

After preparing the publishing root, the repeated audit covered 34 reachable commits / 363 blobs, with the same three synthetic fixture-email matches and no likely credentials. The real non-noreply email remained in 33 author/committer records at that snapshot, including the new publishing history. Later preparation-only commits use the existing configured identity too; rerun the redacted audit if counts are needed after subsequent commits. Owner privacy review is still pending.
