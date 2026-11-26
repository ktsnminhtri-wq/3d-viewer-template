# Project workflow rules

- Treat every lighting adjustment as preview-only.
- Lighting requests may edit viewer files and run `npm run preview`, but must never commit, push, or deploy.
- Only after the user explicitly says `APPROVED` may lighting changes be committed and deployed.
- Keep `model.glb`, its materials, and its textures unchanged for lighting-only requests.
- Treat any path passed to `npm run publish -- <source.glb>` as immutable input: never modify, rename, overwrite, or delete it.
- Preview must only serve the validated artifact in `dist/current`; it must not optimize or select another source model.
- GitHub deployment is an optional adapter that consumes `dist/current` and must remain separate from the publisher core.

## Branches and parallel agents

- Never work directly on `main`. Each task or agent uses its own branch, and a separate `git worktree` when another agent is active in this folder at the same time.
- Commit finished, verified work on that branch. Do not leave work only in an uncommitted working tree, and do not stage files that belong to another task.
- `chore/production-baseline` commit `6d806c6` is the production frontend as served on 2026-10-26. Changes are reviewed against it, not against the working tree.

## Deploying

- The frontend is deployed only with `npm run cloud:deploy-frontend -- --ref <commit>`: dry run first, then `--yes` after the user approves that commit. Never upload `dist/cloud-pages` or a hand-assembled site directly.
- After a deploy, commit the updated `deploy/frontend-live.json`.
- Do not deploy the Cloud API (`npm run cloud:deploy-api`) until the migrations it needs are applied to the production D1 database.
- The Windows cloud worker runs the publisher from this checkout. Its startup log prints the publisher `codeSha256`; every artifact's `metadata.json` records the same value under `publisher`.
