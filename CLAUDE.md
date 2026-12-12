# Lunet

A DMX lighting desk: the desk program (.NET, `backend/`) with its page (Angular, `frontend/`) for the PC, phones
and tablets, and the dmxbox, a small USB box that turns it into DMX (`boxes/`, `firmware/`). It has one owner, who
designs it; the repo is **public** on GitHub.

## Read first

| For | Read |
|---|---|
| anything | `docs/knowledge-base/architecture.md`, then DEV.md where it points |
| "why is it like this?", the owner's choices | `docs/knowledge-base/decisions.md` |
| running, tests, checks in a browser | `docs/knowledge-base/testing-and-checking.md` |
| commits, versions, releases | `docs/knowledge-base/git-and-releases.md` |
| README, MANUAL, DEV, guides, pictures | `docs/knowledge-base/docs-and-pictures.md` |
| the example shows | `docs/knowledge-base/examples.md` |
| the boxes and their firmware | `docs/knowledge-base/hardware.md` |
| the page's Angular rules | `frontend/CLAUDE.md` |
| what users see and do | `MANUAL.md` |

Skills in `.claude/skills/`: `test-desk`, `preflight`, `release`, `guide-pictures`, `update-knowledge-base`.
Agents in `.claude/agents/`: `privacy-reviewer`, `desk-reviewer`, `ui-checker`. Scripts they use:
`.claude/scripts/`.

## Hard rules

1. **Never script, click or call the owner's desk** (port 5080, or 4200 under `ng serve`): it may be driving real
   lights and holds their unsaved project. Every check runs on the test desk (skill `test-desk`). Never build into
   `frontend/dist/lunet`, which their desk serves. Never restart their desk unless they say "restart".
2. **Commit and push only at the owner's word**, each commit its own word, straight on `main`: no branch, no pull
   request. Whether they said "new version" decides the skip mark (skill `release`).
3. **The repo is public.** No names, e-mail addresses or accounts of people, no addresses of the owner's network,
   no paths of their PC, nothing of their purchases or business: in code, docs, pictures and binaries alike. Run
   the privacy scan and look at every changed picture before every commit (skill `preflight`). Private notes about
   the owner's PC and plans stay in Claude's own memory on their PC.
4. **The design is the owner's.** A change to what they described or chose goes to them first, as a question;
   so does a request that reads two ways. What their description leaves open, decide, and list those decisions for
   them plainly.
5. **"color"**, never the British spelling. Plain, short words in everything users read.
6. Never touch `FUTURE_PLANS.md` (the owner's own, git-ignored). Never rename the hidden `lumenet-` markers (file
   formats, localStorage keys): old files and devices depend on them.
7. Never press **Allow** (Settings, LAN) or **Open file** (Load) in a script: both show on the owner's screen.
8. PC-side code in C#/.NET, written to be read; firmware in C, commented generously. The page in Angular, every
   component with its own `.html`, `.css` and `.ts`.
9. Ask before every test on real hardware, and warn before anything that brings up a Windows dialog.
10. The owner edits files by hand too: read a file again before changing it.

## Commands

- Desk program: `dotnet build backend/DmxBox.sln`, `dotnet test backend/DmxBox.sln`
- The page's copy of the hub: `LUNET_WRITE_CONTRACT=1 dotnet test backend/DmxBox.sln --filter "FullyQualifiedName~TypeScriptContract"`
- Page, in `frontend/`: `npx ng test --watch=false`, `npx ng lint`, `npx ng build --output-path <scratch>/pagebuild`
- Test desk: `powershell -File .claude/scripts/testdesk.ps1` (and `... stop`)
- Privacy scan: `node .claude/scripts/scan-staged.mjs <message file> [--no-release]`
- Contents lists: `node .github/contents.mjs`; next version: `node publish.mjs --print-version`; release notes:
  `node .github/release-notes.mjs v0.1.<N>`
- `run.cmd` starts the owner's own desk: not for checks.

## Done means

1. Tests for the new behaviour; every test and lint pass.
2. Where the page changed: seen on the test desk in a browser at 1366, 1600 and 1920 wide and on a phone.
3. MANUAL.md, DEV.md, README.md (At a glance too), the view's guide and its picture, and the knowledge base say so
   (skill `update-knowledge-base`).
4. The owner is told what was built, what was checked, and every decision their description left open. Nothing
   is committed until they say so.
