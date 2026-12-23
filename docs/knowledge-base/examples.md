# The examples

The example shows in `examples/` are listed in the Load window's Examples tab, each with a line under its name,
and are built into Lunet.exe. Nine since 2026-12-12 (there were fifteen; the owner found it hard to tell them apart),
from the simplest to a whole concert:

| Example | File version | What it shows |
|---|---|---|
| 1 Looks and cues | 5 | Looks stored in memories, and the stack that plays them one after the other as the cues of a play. |
| 2 Chases and sequences | 5 | Chases: memories that hold sequences, steps that run by themselves while the memory fader is up. |
| 3 Patch and stage | 19 | Lights on their channels on the Patch view, and where they stand on the Stage. |
| 4 Moving heads | 5 | Moving heads: where they point, with their color and gobo, stored in memories. |
| 5 Effects | 15 | Effects worked out live: movements, chases and patterns, most of them in layers. |
| 6 Sounds and cues | 9 | Sounds, and a stack that plays them with the lights, cue by cue. |
| 7 Cues on the music | 10 | Cues that come by themselves at moments of the music. |
| 8 A theatre show | 5 | A whole theatre show on the stack, from the house lights to the bows. |
| 9 A concert | 26 | A concert played live from the Console view, without a stack: presets for the lights chosen on its Stage, moods, songs and sound to light; its rig in 3D, its positions aimed at it. |

Also there: `Example theatre show.asc`, a show file of a theatre console to import, and
`shortcuts/9 A concert.json`, keyboard shortcuts for example 9's console (an Export file with the Keyboard part
only, made from the example so that its keys name the example's buttons).

## How they work

- The line in the Load window is the first sentence of the second `<div>` of the example's notes
  (`ProjectStore.FirstSentence`). Each example's notes open with what it is for.
- Sounds stand in a folder beside their example, `<name> sounds/`. They are made from nothing by
  `backend/ExampleSounds` (`dotnet run --project backend/ExampleSounds -- <folder>`): noise, filters and sine
  waves, no recordings. Another Windows' MP3 encoder may give other bytes, and so other hashes than the examples
  name: then open each example with its folder of sounds and save it again.
- Lunet.exe carries the examples and their sounds, and writes its examples folder anew at every start, taking out
  examples that are no longer there; an updated desk lists exactly these.
- `backend/DmxBox.Tests/Projects/ExampleProjectTests.cs` opens every example, checks the names and lines of the
  Load window, and checks what each one is for (example 9: its console pages, presets and Stage, all kinds of
  controls, the pan and tilt limits of its heads).

## Making or changing one

Build it on the test desk (the test-desk skill), not by hand in the JSON: a script loads a project or an example,
sets it up through the hub (stage, memories, console, presets...), then saves it, so the desk writes the file in
its own form and version. Notes are HTML (`<div>` per paragraph). An example carries no layout settings or
colors of keys: take the page's settings out of a file saved through the test desk. After a change of the file
format, ExampleProjectTests fail until every example is saved again. Then run the example tests, look at it in the
Load window and in each view it is about, and update its guide pictures if a guide uses it.
