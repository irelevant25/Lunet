---
name: preflight
description: Checks before a commit of Lunet - the hub contract, the desk program's and the page's tests, lint, the docs, explicit staging and the privacy scan of everything staged (pictures too). Use when a change is done and before every commit the owner asks for.
---

# Before a commit

The repo is public: whatever is pushed stays out there. Commit and push only when the owner says so (see the
release skill); this skill only gets a change ready.

1. **The hub contract.** When a hub method, a client event or a type the hub carries changed, rewrite the page's
   copy: `LUNET_WRITE_CONTRACT=1 dotnet test backend/DmxBox.sln --filter "FullyQualifiedName~TypeScriptContract"`
   (`frontend/src/app/desk/hub-contract.ts`). Without the variable that test fails while the file is behind.
2. **The desk program's tests.** Stop the test desk first (it locks `bin/Debug`), then `dotnet test backend/DmxBox.sln`
   (about 2.5 minutes). One class: `--filter "FullyQualifiedName~LiveEffectTests"`.
3. **The page's tests and lint**, in `frontend/`: `npx ng test --watch=false` (one file:
   `--include src/app/console/console-page.spec.ts`), then `npx ng lint`. While pictures are made at the same
   time, a few page tests can run out of time: run them again alone before suspecting the code.
4. **The docs, in the same change** (see the update-knowledge-base skill): MANUAL.md for users, DEV.md for how it
   is built (and its test counts), README.md (At a glance, the feature lists), the guide of a view that changed
   (`frontend/src/app/guide/guides.ts` and its picture: the guide-pictures skill), `docs/knowledge-base/`.
   After a heading was added, renamed or taken out: `node .github/contents.mjs`.
5. **Stage explicit paths.** Read `git status --short --untracked-files=all` first. Never a blind `git add -A`:
   build output, the owner's own `FUTURE_PLANS.md` and saved shop pages (`*.mhtml`) stay out (`.gitignore` has
   them), and so does anything you did not make on purpose.
6. **The privacy scan.** Write the commit message to a file in the scratch folder, then
   `node .claude/scripts/scan-staged.mjs <message file>` (with `--no-release` for a commit that must not make a
   release). It reads added lines, binaries whole and what they hold inside (.blend frames, ZIP, PDF, PNG text).
   Look at every hit and say why each remaining one is harmless (the word "mix" inside a longer one, Blender's own
   field names). The scan cannot read pixels: open every picture that changed and look for paths, addresses,
   names. For a large change, the privacy-reviewer agent does this.
7. Tell the owner what is ready and what was checked, with the test counts.
