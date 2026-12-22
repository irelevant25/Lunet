# The README, the manual, the guides and the pictures

## Who reads what

- **README.md**: people who meet Lunet on GitHub. Its sections, in the owner's order (2026-12-03): What it does,
  At a glance, Download, Installation, A look at the desk, What it runs on, More.
  - **At a glance**: two short lists, "The desk" and "dmxbox", with bold labels, then "System requirements". Only
    measured or documented facts (no memory or processor figures until measured); short, plain points, no
    explanations. Keep them current when a feature, a platform, an output or a box changes.
  - A placeholder like `<address>` stands in backticks: GitHub drops it as an HTML tag otherwise.
  - Under the opening sentence stands `docs/screenshots/overview.png` (Main, Stack, Console and Stage, two by two);
    "A look at the desk" has every view but Settings, each from the richest example, at 1600×900; the phone's
    picture at 390×844 with twice the pixels.
- **MANUAL.md**: the users of the desk: what each view does and how. Every change a user can see goes here.
- **DEV.md**: how it is built, for whoever works on it: the folders, the desk's inner workings, the formats, the
  protocols, the tests and their counts, and "Verification status" (what was checked on real hardware).
- `node .github/contents.mjs` writes the contents lists at the top of all three from their headings; run it after
  a heading is added, renamed or taken out (`--check` only tells).

## Words

- English, plain words, short sentences; what a user sees, not how it is built.
- "color" everywhere, never the British spelling (the owner's word, 2026-11-21). Two readers of files written
  before that keep the old key on purpose: `EarlierColor` in `backend/DmxBox.Server/Projects/ProjectFile.cs`
  and `kept['colours']` in `frontend/src/app/desk/desk-settings.ts`.
- Settings, General shows fields only, without lines of explanation (a test guards it); an explanation there
  goes into a tooltip. Elsewhere too, explanations go into tooltips (`effect-tips.ts`, `sound-tips.ts`) rather
  than sentences on the page.
- The stack's words are GO, Back and cue; a sequence's, step. Keys carry capitals. A long word splits over two
  lines, with the whole word as the key's `aria-label`; the visible label is part of the accessible name.
- A channel is "113 (U2)" everywhere.
- Numbers on keys carry `translate="no"`, so a browser's translator leaves them alone.

## Layout

- Keys keep their size. A view shrinks to a minimum, then scrolls; never sideways; nothing moves or changes size
  suddenly.
- Windows close by a press outside them (`shared/dialog-dismiss.ts`) or their X; a delete X is red; the value
  stands above every fader; page keys stay in sight (`shared/pressed-in-sight.ts`).
- No size container around anything that changes every frame (`shared/measured-width.ts` instead, with
  `lmMeasuredHeight` for a height too): one around the rows of faders restyled every strip about ten times a
  frame, and the faders lagged. A canvas draws when what it shows changed, not at every frame of the screen.
- A number is typed in a text field with `lmNumberField` (`shared/number-field.ts`; `="whole"` for whole
  numbers): never `type="number"`, whose comma went by the browser's language and where the wheel changed a field that
  had the focus. A level typed by a person goes through `levelFrom` (`shared/levels.ts`): 0 to 255, or a per cent.
- At most three flashes a second (WCAG 2.3.1), and less motion when the system asks for it; angular-eslint's
  template rules for accessibility run in CI.
- A component's styles have a budget of 4 kB: shared rules go to `styles.css` or `shared/*.css`. Before rewriting
  a component's CSS, search for other components that use it (`styleUrls`). Raising the bundle budget
  (`angular.json`) is told to the owner; `@defer` comes first.
- The owner edits files by hand too: read a file again before changing it.

## The guides

- Every view has a guide, and every tab of Settings its own: a picture with numbered arrows and a list beside it,
  and a second tab "Top bar" with the bar alone. The owner's design (2026-12-09): the ? in the bottom-right corner,
  H opens and closes it (a shortcut that can be changed), and the ? can be hidden in Settings, General.
- The ? key is 20 px in the very corner (32 px on phones, where the page gets room at its end): at that size it
  covers no control at 1366, 1600 or 1920 wide. Do not pad Main's column of independents for it: that put their
  keys into two columns and narrowed every fader.
- The pictures (`frontend/public/guide/*.webp`) are made by `frontend/scripts/guide-pictures.mjs` on the test desk:
  the guide-pictures skill.

## Pictures and privacy

The repo is public, and pictures are not read by the privacy scan. The test desk shows real details of the PC it
runs on: the LAN tab the PC's address, adapter and network name, the Backup tab a folder with the Windows user name,
the top bar a project's path. Mask them (the guides use 192.168.1.20, adapter "R4T8W", network "Home"), and look at
every picture before it is committed.
