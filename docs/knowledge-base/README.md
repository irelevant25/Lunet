# The knowledge base

What whoever works on Lunet (a person or Claude) should know before changing it, and what is not obvious from the
code: how the parts fit, what the owner decided and why, how to test and check safely, how releases work. The
details of how each part is built stay in [DEV.md](../../DEV.md), and what users see in [MANUAL.md](../../MANUAL.md);
these pages point there instead of repeating them.

| Page | About |
|---|---|
| [architecture.md](architecture.md) | the parts, the desk's rules of mixing, effects and presets, file versions, the page's store |
| [decisions.md](decisions.md) | the owner's choices and requests, by date |
| [testing-and-checking.md](testing-and-checking.md) | the tests, the test desk, checks in a browser, traps met before |
| [git-and-releases.md](git-and-releases.md) | commits, versions, the release run, lessons |
| [docs-and-pictures.md](docs-and-pictures.md) | the README, the manual, DEV.md, the guides, pictures and privacy |
| [examples.md](examples.md) | the nine example shows and how they are made |
| [hardware.md](hardware.md) | the dmxboxes (box 0 and box 5; boxes 1 to 4 archived), their files, firmware and the decisions behind them |

Keep it current with the update-knowledge-base skill (`.claude/skills/update-knowledge-base/`): English, plain
words, nothing private (the repo is public), old decisions left as they were and new ones added at the end.
