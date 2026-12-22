---
name: release
description: Commit and push Lunet to main at the owner's word, as a new version (a release with Lunet.exe and the Linux packages) or without one, then follow the release run to its end and report. Use when the owner says "commit and push", "(new version)" or "(no new version)".
---

# Commit, push and release

## The rules

- Only at the owner's word, and each commit needs its own: "commit and push" covers the changes of that moment,
  not further work later in the same turn.
- Straight on `main`: no branch, no pull request (the owner's choice for this one-person project).
- "(new version)": a push without a skip mark makes a release. "(no new version)": `[skip ci]` in the message.
  When they did not say which, ask.
- GitHub skips the workflow when a skip mark (`[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]`,
  `[actions skip]`) stands ANYWHERE in the head commit's message, the body too: never quote one in a release.
- A commit users need not read about (a plan document such as RIVALS.html) carries the trailer line
  `Release-Notes: none` before the attribution; `.github/release-notes.mjs` leaves it out of every release's
  notes. It may share a push with a program commit.

## Steps

1. Run the preflight skill: tests, lint, docs, explicit staging, privacy scan, pictures looked at.
2. The message, to a file in the scratch folder: a subject line that names the areas
   ("Console: ...; Patch: ...; Sounds: ..."), then bullets written for users, which become the release notes,
   then the attribution line. `git commit -F <file>`. Take git's output into a variable before cutting it
   (a pipe that ends early turns a made commit into a failure), and check the exit code before pushing.
3. `git fetch --tags origin`, then `node publish.mjs --print-version` (the version is 0.1.<number of commits>; two
   commits in one push skip a number) and `node .github/release-notes.mjs v0.1.<N>` to read the notes.
4. `git push origin main`. The local remote still has the repo's old name; GitHub redirects it.
5. Follow the run in the background:
   - `gh run list --commit <full 40-character id> --json databaseId,name,status,conclusion`
   - `gh run watch <run id> --exit-status`
   - Three jobs: `windows` (tests, Lunet.exe, the notes) and `linux` beside it (the box simulator, the tests on
     Linux, `lunet-linux-arm64.tar.gz` and `lunet-linux-x64.tar.gz`), both read only; then `publish`, the only one
     that may write, puts them all out at once with `SHA256SUMS.txt`.
   - `gh release view v0.1.<N> --json assets --jq '.assets[].name'`: Lunet.exe, the two packages and
     SHA256SUMS.txt. A failed Linux job leaves Lunet.exe alone (with its checksum); `gh run rerun <id> --failed`
     adds the packages later and never replaces Lunet.exe.
6. A failure: `gh run view <id> --log-failed`. A known flaky test (a timing test of the box link failed once on
   GitHub's slower runners) or a one-off hang of the Linux tests (once, 2026-12-09) is cured by
   `gh run rerun <id> --failed`; say so to the owner. Anything else: fix it, which needs their word for a new commit.
7. Report: the commit, the version, both jobs, the release's files. Desks on 0.1.71 or newer offer the update by
   themselves; a desk on Lumenet 0.1.67 or older is updated by hand (it looks for an asset of the old name).

Without `gh`: `curl --ssl-no-revoke -A release-check https://api.github.com/repos/<owner>/<repo>/actions/runs?head_sha=<full id>`
(Windows' curl needs `--ssl-no-revoke`; 60 calls an hour without a login).
