# Testing and checking

## The tests

- **The desk program:** `dotnet test backend/DmxBox.sln` (xUnit, about 2.5 minutes in one go, 1,490 tests on 2026-12-24;
  built once and run in parts side by side, `dotnet test DmxBox.Tests --no-build --filter "FullyQualifiedName~DmxBox.Tests.Core"`
  and so on by the folders, it takes 40 seconds).
  Tests set the time by hand (`ManualTime`) and call `Desk.Tick()` to let the clock move fades, the stack and
  sequences. `Support/` has the test server, a client of the hub and a recording client. The counts are kept in
  DEV.md, "Tests".
- **The page:** in `frontend/`, `npx ng test --watch=false` (vitest in jsdom, 63 files, 594 tests on 2026-12-24, about
  25 seconds). Specs drive the real
  views against a fake connection (`src/app/testing/desk-page.testing.ts`): `connection.emit(event, ...)` plays the
  desk program, `connection.last(method)` shows what the page asked it. One file:
  `--include src/app/console/console-page.spec.ts`. Then `npx ng lint`.
- **The contract:** the test `TypeScriptContract` compares `frontend/src/app/desk/hub-contract.ts` with the hub;
  `LUNET_WRITE_CONTRACT=1` makes it write the file anew.
- The end-to-end tests need the box simulator, which git ignores: build it with `firmware/sim/build.cmd` (the
  release workflow builds it first). Never run `npm ci` while `ng serve` runs.
- Expected values come from the design, worked out before the run; a test changed to match what the code did
  proves nothing.
- No real addresses, show files or songs in the repo: tests make their own (`Import/SmartFadeFile.cs`,
  `Sounds/MadeUpSong.cs`). Numbers above 9 where a number matters (faders 10 and up once could not be picked),
  a hand's timing of 200 to 450 ms, loopback addresses.

## The test desk

Every check by hand or by script runs on a copy of the desk of its own (the test-desk skill,
`.claude/scripts/testdesk.ps1`): port 5081, folders of its own, no box, outputs on loopback, and its Art-Net and
sACN sent to ports of their own (6457, 5571; its simulated node and receiver take `--port` with them), since the
owner's desk takes other consoles' light in at 6454 and 5568 (its inputs, 2026-12-22). Why:

- 2026-11-18 a check script ran against the desk the owner had open, with a real box and light connected and
  their project unsaved: it pressed Clear, set levels and overwrote memories and notes. A check that is harmless
  on an empty desk is destructive on a live one.
- 2026-12-07 a build into `frontend/dist/lunet` swapped the page under the owner's running desk, which serves it
  from there. Builds for checks go to the scratch folder.
- The owner's desk is never restarted unless they say "restart".

Before anything scripted, look at the state first: a connected box, a project name other than "Untitled", stored
memories or levels above zero mean someone is using that desk.

## Checks in a browser

- `.claude/scripts/cdp.mjs` drives a headless Edge or Chrome and talks to the test desk's hub (the ui-checker
  agent uses it). Measure rather than guess: places and sizes from `getBoundingClientRect`, values from the hub. It opens
  the browser without the PC's extensions (`--disable-extensions`): they come into every new profile, and one that opens
  a page of its own hid the page under test. A check of what a device keeps (shortcuts, the first start) needs a profile
  folder that is new, or it finds what the last run left.
- **axe** (`frontend/CLAUDE.md`: no AXE violation): `node .claude/scripts/axe-views.mjs` runs all of axe on every
  view at the four sizes on the test desk, and on the Console view laid out (`/console#edit`: Edit lit, two controls
  chosen), exit code 1 while anything fails; `SIZES`, `VIEWS`, `EXAMPLE`. In Edit a control's frame is no key: a key
  over it (`.handle`) says what it is, and what it drives is `inert` (axe found both faults there in December). The
  page's own test `src/app/accessibility.spec.ts` runs axe on every view in jsdom, which cannot judge colors nor
  whether a key's name holds what it prints: those only the script sees. A key's name holds what it prints, in its
  order ("Channels 1-32 (U1)" for a key that prints 1-32, "Del: delete memory"); two printed lines need a space
  between them in the markup (`&ngsp;`), or axe reads them as one word. Since 2026-12-22 (the review's P1) it
  finds nothing.
- The usual sizes are 1366×768, 1600×900 and 1920×1080 (1280×720 too), and a phone at 390×844 with touch:
  `Emulation.setTouchEmulationEnabled`, as the owner's DevTools device mode has it; a finger's drag is
  `Input.dispatchTouchEvent`.
- Comparing with an older release: a git worktree in the scratch folder with a junction to
  `frontend/node_modules`, its desk on port 5082. Remove the junction (`rmdir`) before `git worktree remove`, or
  node_modules goes with it.
- Never press **Allow** (Settings, LAN runs Windows' admin prompt) or **Open file** (Windows' Open window) in a
  script: both show on the owner's screen. The Open window can only be tried in a child process started on a hidden
  desktop, and whether it takes the keys only the owner's screen can show.
- Simulated devices (`sim.cmd`: a dmxbox with RDM lights, an Art-Net node, an sACN receiver, an Enttec, MIDI
  controllers, music with a kick on every beat) pair with the test desk through `--folder <its folder>/Simulators`.
  What has been tried on real hardware, and what only on simulators, is in DEV.md, "Verification status".

## Traps met before

- The test desk locks `bin/Debug`: stop it before a backend build or test run. Started before the page build
  exists, it answers 404 for the page: start it again after building.
- A few page tests can run out of time while the machine is busy (pictures made at the same time); run them again
  alone before suspecting the code.
- Full backend runs hung twice with the test host idle, the second time (2026-12-21) after 25 tests, with one test
  server and one hub connection to it open: a hub test waited. `HubClient`'s calls wait for their answer with no
  end while other messages keep coming; a deadline there would turn such a hang into a failure with a name. Both
  times a run with `--blame-hang --blame-hang-timeout 90s --blame-hang-dump-type none` passed and named nothing.
  `OutputHubTests.SearchFindsTheNodesThatAnswerAndTellsADmxbox` is known to be flaky; a thread that throws after
  shutdown crashes the test host. Later on 2026-12-21 it hung every time in
  `HubTests.BlackoutButtonOnTheBoxReachesTheUis` (on the commit before too): the press could come between the
  box's report and the link giving it the desk's state, which undid it, and `HubClient.NextMessageAsync` waited for
  ever because its patience started anew with every keep-alive. Found with a hang dump read by `dotnet-dump`
  (installed with `--tool-path` into the scratch folder): `dumpasync` named the waiting test, the pretend box's
  `_calls` the order of what it got. The test waits for that state now, and the patience counts in all, so a
  message that never comes fails its test. Hang dumps are about 240 MB each in `TestResults` (git-ignored): delete
  them afterwards.
- Browsers of check scripts can outlive them (a script that exits right after `close()`, the guide pictures' cleanup
  failing on a busy file): on 2026-12-21 over 200 Edge processes of `lunet-guide-*` profiles were found. After a round
  of checks, close those whose command line names the script's profile (`edge-profile-*`, `lunet-guide-*`) and
  remove the `lunet-guide-*` folders in the temp folder; never any other Edge.
- On Linux the runners are slower: tests wait for a condition, never a fixed time.
- Windows drops the first datagrams of a new UDP flow: tests warm up for three rounds, use `SendAsync`, and keep
  one sender each.
- The test desk keeps settings, live effect values and the BPM between runs: start from a known state.
- A JSON file with a byte order mark (PowerShell 5.1's `Out-File` writes one) is refused by `ng serve`.
- A page opened right at Settings asked the hub before it was connected: wait for `store.online()`.
- With touch emulation (pointer: coarse) a fader cap's finger area (`::before`) overflowed: measure
  pseudo-elements too. `scrollIntoView` scrolled the body, which hides its overflow: use `shared/scroll.ts`.
- Imports have limits against hostile files (`UsittAscii.MaxKept`, an XML depth of 256): keep them and their
  tests.
- `Math.Round` rounds halves to even (1.25 to 1.2): use `MidpointRounding.AwayFromZero` where a person reads the
  number.
- Files come out of git with CRLF line endings: a script that edits by exact text must read them as LF.
- Text with backticks or `$` inside a double-quoted shell string runs as commands: once that built the page into
  a stray folder at a drive's root. Write such text into a file first.
- A page that stops reading its socket used to stall every broadcast for about 8 seconds; the hub now sends
  without waiting and lets such a page go after 10 seconds (`Api/DeskHubLifetimeManager.cs`).
- A background agent given a big, precise job can sit in one long first turn and produce nothing: look after
  about 15 minutes (an empty log after 5 means stop it). For placement, routing and similar puzzles, write a solver
  and a checker and let the computer search.
