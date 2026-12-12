---
name: update-knowledge-base
description: Keep docs/knowledge-base, CLAUDE.md, README.md, MANUAL.md and DEV.md in step with Lunet after a change of behaviour, of the project file, of a rule, or after a decision of the owner. Use at the end of any non-trivial task, or when something written turned out to be wrong.
---

# Keep the knowledge base current

Later sessions read these files first; a stale line makes wrong code. Short and factual.

| What changed | Where it goes |
|---|---|
| what a user sees or does | `MANUAL.md` (and the view's guide in `frontend/src/app/guide/guides.ts`) |
| how something is built, file versions, test counts | `DEV.md` (section 4 for the desk) |
| a feature, a platform, an output, a box | `README.md`: the long text and the **At a glance** points |
| a choice the owner made, or a design they accepted | `docs/knowledge-base/decisions.md`: add a dated entry at the end, never rewrite an old one |
| the map of the code, the concepts | `docs/knowledge-base/architecture.md` |
| how to run, test and check | `docs/knowledge-base/testing-and-checking.md` and the test-desk skill |
| commits, versions, releases | `docs/knowledge-base/git-and-releases.md` and the release skill |
| the README, the manual, the guides, pictures | `docs/knowledge-base/docs-and-pictures.md` |
| the examples | `docs/knowledge-base/examples.md` |
| the boxes and their firmware | `docs/knowledge-base/hardware.md` (and DEV.md sections 1 to 3) |
| a hard rule, a skill or an agent | `CLAUDE.md` |

## Rules

- English, plain words, short sentences; "color", never the British spelling.
- Nothing private: the repo is public. No names, e-mail or accounts of people, no addresses of the owner's network,
  no paths of their PC, nothing they bought, no plans of their business. Those stay in Claude's own memory on the
  owner's PC.
- Point to code paths and DEV.md sections instead of pasting code or repeating them.
- Take a statement out when it is no longer true, rather than adding one that contradicts it (old decisions stay
  as they were: a later entry says what changed).
- The privacy scan (preflight skill) runs over these files like over any other.
