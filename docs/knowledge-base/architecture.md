# Architecture

The map of Lunet and the ideas a change has to respect. The details are in [DEV.md](../../DEV.md): "What is
where" for every folder, section 4 for the desk, sections 1 to 3 for the boxes, their firmware and the .NET
library.

## The parts

- **The desk program**, `backend/DmxBox.Server` (ASP.NET Core, .NET 10): it owns the whole state of the desk,
  sends DMX, plays sounds, and serves the page. The page talks to it over a SignalR hub (`/hub/desk`) and a few
  REST routes (`/api/...`). One state for every device: a phone, a tablet and the PC see the same desk.
- **The page**, `frontend/` (Angular, zoneless, signals): every view in a folder of `src/app/` (main, console,
  memories, sequences, stack, patch, stage, fixtures, effects, sounds, notes, settings, ...). The rules for its code
  are in [frontend/CLAUDE.md](../../frontend/CLAUDE.md); every component has its own `.html`, `.css` and `.ts`
  files, even a small one.
- **Lunet.exe**, `backend/Lunet`: the desk program and the page in one file, with a tray icon that opens the page.
  The same file started with `--guard` watches the desk and restarts it after a crash (`Guard/`). On Linux and the
  Raspberry Pi a systemd service runs it (`linux/`).
- **The dmxbox**: a USB box that turns the desk's frames into DMX; see [hardware.md](hardware.md). The desk also
  sends Art-Net, sACN and to Enttec DMX USB Pro and Open DMX interfaces (`Outputs/`), and takes Art-Net and sACN
  in from other consoles (the inputs).
- `run.cmd` / `run.mjs` start the owner's development desk: the desk program (Release, port 5080) and the page
  (served from `frontend/dist/lunet/browser`, or `ng serve` on 4200). Checks never use it: see
  [testing-and-checking.md](testing-and-checking.md).

## The desk program

- `Core/Desk.cs` and its partial files (`Desk.Faders.cs`, `Desk.Attributes.cs`, `Desk.Effects.cs`,
  `Desk.EffectFrames.cs`, `Desk.LiveEffects.cs`, `Desk.Fades.cs`, `Desk.Stack*.cs`, `Desk.Sequences.cs`,
  `Desk.Sounds.cs`, `Desk.Pulse.cs`, `Desk.ShowState.cs`, ...). Everything that changes state runs under one lock.
- **The clock** (`Core/DeskClock.cs`) ticks about 30 times a second, on Windows' 1 ms timer while something moves
  (`Core/FineTimer.cs`; Windows 11 honors it for a program in the tray only when told): `Desk.Tick()` moves what moves (the stack,
  sequences, fades) and returns the faders that moved; the clock sends them to every page, and while anything
  moves (`Desk.Animating`) it sends the playback, with the levels the effects give, so the pages show effects as
  they run.
- **The outputs** (box links, network outputs, USB interfaces) read `Desk.OutputFrame()` when `Desk.OutputChanges`
  moved: `GetOutput` worked out once and handed to every output that reads within `Desk.FrameLife` (20 ms) with no
  change between, so every universe shows the same moment and the work under the lock is done once.
  `Tick` counts a change on every tick something moves and on the first tick after (the last change of a fade
  lands between two ticks), and every output reads the desk anew after `Desk.OutputReadAgain` (1 s) whatever the
  count says: until 2026-12-21 the last frame of a once-sequence often stayed at DMX 1-5 where 0 was due. Tests
  at the socket (`NetworkOutputsTests`, "the frame at rest") check the frame after a cue, a preset, a sequence
  and an effect.
- **One Art-Net socket** (`Outputs/ArtNetShared.cs`): the outputs (frames, polls, the nodes' answers) and the
  Art-Net timecode share it (`ArtNetSocket.Heard`); with two sockets on port 6454 Windows handed what is sent to
  the PC's own address to one of them only. A test desk whose timecode port differs keeps a socket of its own.
- **Inputs** (`Outputs/InputNetwork.cs`, the review's O17): ArtDmx through that one socket, sACN on a socket of its
  own at 5568, only while the project lists inputs. `Desk.PutInputs` mixes what they give into `GetOutput`, highest
  wins, after the desk's own output (`OwnOutput`), its turns and its curves and before the parked channels; their light
  goes through the master, Black out, the come-back and the exit fade as the desk's own does. Glides and timed presets
  start from `OwnOutput`. The desk's own sACN (its CID) and its own Art-Net from this PC are passed over, or its light
  would hold itself up.
- **When Lunet ends** (`StartOptions.ExitFade`, Settings > Outputs, PC only): 0 holds (no sACN terminate, no
  Art-Net zeros: `NetworkOutputs.HoldAtExit`), 1-5 s fades the light out first (`Outputs/ExitFade.cs`, the hosted
  service added last so the host stops it first, while the clock and outputs still run; `Desk.FadeOutForExit`).
  The tray waits up to 15 s for the stop. An Art-Net port that stops in a show is sent three dark frames.
- **USB interfaces by serial number** (`Outputs/SerialPortIds.cs`): Windows' drivers' lists in the registry
  (`Services\*\Enum`, an instance whose last part has no `&`), Linux's `/dev/serial/by-id`. A link learns the
  identity at the port the project names and opens wherever it went (`SerialPortFinder`); without one (a CH340)
  the port name counts. Outputs and boxes are not locked while the stack is live (wiring, not the show).
- **Open DMX timing:** a frame never begins sooner than `OpenDmxLink.MinFrameGap` (24 ms) after the one before
  (Windows wakes the thread on its 15.6 ms clock).
- **MIDI devices** are opened again whenever the list changed in any way or the system said a device came or
  went (`IMidiPorts.Changes`, DryWetMIDI's `DevicesWatcher` on Windows and macOS): a cable that blipped between
  two looks left a dead connection open. Closed before they are opened again (Windows opens a device once).
- **Nothing in the background ends the program** (since 2026-12-21): `HostOptions` ignores a background service
  that fails, every loop and thread catches its own rounds and logs each new fault once, the mixer drops one
  voice that fails. Errors the desk program logs about its own work go to every page (`Fault`, top bar) and
  into the log files (`Logging/`, `logs/` beside the autosave, a week).
- **The output** (`Desk.GetOutput`), in this order: the faders (channels, memories, the stack's crossfade,
  sequences; highest wins), the effects' light, each light held to its limit, the master and blackout, a channel
  that gives light only up to a value spread over it (`FixtureChannel.Top`: a dimmer with programs above 136),
  then the attributes of the lights (latest takes precedence), the effects' attributes, the way back into a show
  after a restart, and last the pan and tilt limits of each light.
- **Two ways of mixing.** Channels that give light mix highest-wins. The attributes of a light (where it points,
  its color wheel, the rest, each part on its own: `PlanRoles.AttributePartsOf`) go to the fader that took them
  last (`Desk.Attributes.cs`): a channel fader when it moves, a memory fader when it leaves zero.
- **The home of a head** (`StageLight.HomePan/HomeTilt`, `PlanRoles.AxisHomes`): where a pan or tilt that gets 0
  from the faders, memories and sequences rests, put in at the end of `PutAttributes`, before the effects and the
  limits; the page mirrors it in the store's `attributesTaken`.
- **Effects** (`Effects/`, `Desk.Effects.cs`, `Desk.EffectFrames.cs`): movements, intensity waves, colors and
  pixel patterns, up to four layers each, on top of the faders; the one started last has the last word. A run
  gets a number when it starts (`EffectRun.Claim`). The Effects view's preview asks `PreviewEffectLights`: the
  effect played away from the output through the same `EffectFrame` code, the channels of its lights at each
  moment of a round, which the page draws as the Stage view does (`effect-plan`).
- **Presets of the console** (`VirtualConsole/ConsolePreset.cs`) go to the lights chosen on a Stage control of the
  console, live: an effect runs a copy on them (`Desk.LiveEffects.cs`); a color or a position takes them out of the
  effects of that part that ran before, copies and effects started by their keys alike, until such an effect
  starts again (`Desk.GiveLights`, `EffectRun.ColorGiven` / `PositionGiven`), and moves their faders in its time
  (`Desk.Fades.cs`: a pan or a tilt with its fine channel as one 16-bit value, wheels and shutters at once).
  What a preset gave is kept as a layer of its own (`Desk.Gifts.cs`, since 2026-12-21): per light and part the
  faders under it with the claim stamp of the fader that held each attribute, and the copies the light left; a
  Release preset (`ReleaseLights`) puts them back (unless moved by hand since), clears the Given marks, gives the
  light back to its copies, and glides in its time (`GlideBack` near the end of `GetOutput`). A copy of a layered
  effect keeps its lights for its other layers (`TakeOut(..., whole: true)`); copies fade in and out in the
  effect's times (`FadeLive`) and end when their effect or lights are gone. A position preset may keep a 16-bit
  place for each head (`PresetHead`), stored on the page from where the chosen heads point.
- **Projects** (`Projects/`): `ProjectFile` and `ProjectFormat*.cs` read and write the project file. Save writes it
  as one ZIP (`ProjectZip.cs`), the same kind of file as Export and a backup (`Sounds/SoundPack.cs`, version 3): a
  JSON per part, each a project file of that part alone (`ProjectParts.cs`: split, joined, and taken one by one
  into the open project by Import, lights and groups translated by their places), and the sound files. A "Show.json" of before (sounds in "Show sounds" beside it)
  still loads, and so do the examples, which stay JSON. A file is written in the lowest version that holds it; an
  older desk refuses a newer file. What raises it: 9 sounds, 10 cues at
  moments of sounds, 11 muted cues, 12 a console, 13 a console's Sound to light, a beat button, Open DMX,
  14 more than 8 universes or numbers beyond 128 memories, 64 effects, 64 sounds, 15 Effects 2, 16 a layer switched
  off, 17 a sound louder than its file, 18 an effect on the beat, 19 a light at no place or at several, 20 a console
  page of its own size, 21 pan and tilt limits, presets, a Stage control, a button of a preset, 22 a kind of light
  with a channel that gives light only up to a value of its own, 23 a muted step of a sequence, 24 a head with a
  home, 25 the rig in 3D (trusses, a stage of another height, a light set in 3D), 26 an effect that begins on the
  next beat or cycle, a Release preset, a position preset with a place for each head.
- **Effects, since 2026-12-21:** wings are spread over the blocks of the longest wing (`EffectRig.PlaceInRun`); a
  wandering shape there and back swings between two points (`EffectEngine.LayerRunAt`); a cell the rest lit
  without a color takes an effect's color at the effect's level (`CellState.Tint`); an effect's times count from
  where it started (`EffectRun.StartPhase`) and one started by its key or fader ends itself after them
  (`EndAfterItsTimes`); `Effect.Begin` (now, beat, cycle) holds an effect on the beat back until then
  (`EffectRun.BeginsAtBeat`); live values end at a stop (`EndOfRun`); colors and drawn ways are read once per
  effect (`ConditionalWeakTable`s in `EffectEngine`; `EffectCostTests` holds a 612-cell frame under 25 ms).
- **The plan and the console carry a revision** for the pages (`Desk.StageForPages`, `ConsoleForPages`; kept
  beside them, not in the file): a page's change made from an older one is refused when another connection changed
  it since (`RequireFresh`), its own quick changes in a row go through. A page's plan may not put a light on
  another's channels unless they shared them before (`RequireNoNewOverlap`); files load as they are.
- **Pan and tilt of a head with a home** (0 means home): a stack move from 0 sets off from the home, one to 0 goes
  to the home and stands at 0 (`HomedMove`, `FaderMove.Final`); the page never sends an exact 0 for a position.
- **Hidden `lumenet-` markers** (the file formats `lumenet-project` and `lumenet-export`, localStorage
  `lumenet-settings`, the LAN cookie, the simulators' pipes) keep their old name on purpose, so that files and
  devices from before the rename keep working.
- **The hub** (`Api/DeskHub*.cs`, the events in `Api/IDeskClient.cs`): the page's copy of every method, event
  and type is `frontend/src/app/desk/hub-contract.ts`, written by a test (see the preflight skill).
  `Api/DeskHubLifetimeManager.cs` sends without waiting and lets a page go that stops reading for 10 seconds, so
  one slow tablet never holds up the others. `DeskChanged` says with `DeskParts` what else of the project changed, and a
  page fetches only that again. A page that said nothing for 15 s is gone for the desk, which then lets go what it held
  (a solo, a flash: `Core/Desk.Flashes.cs`); a page counts the desk as gone after 10 s of silence.
  `DeskState.ProjectNumber` is another one with every project opened: what was written for one never goes into the next.
- **The light lists** of the Patch view are built in (`Library/`: the Open Fixture Library and the lights of
  QLC+, `lights.json.gz`, which a key on Patch brings up to date; and Jahoda, Lunet's own list of lights neither
  has, `jahoda.json`, written by hand from the lights' manuals and never touched by an update).
- **Sounds** (`Sounds/`): the PC's player and inputs (its setup per PC in `sound.json`), Sound to light
  (`SoundToLight.cs`, `BeatTracker.cs`: bands, beats, and the pulses of PULSE). The audio thread only mixes
  (`SoundMixer`); each sound that plays has its file read and decoded about 0.3 s ahead on a thread of its own
  (`SoundVoice.FileSource`), and a file that fails stops that sound alone. Waves and loudness are kept beside
  the files (`<hash>.wave`). Files only: the tracks of a
  Soundcraft Ui mixer's own player were taken out on 2026-12-20 (see decisions.md).
- **The rest:** MIDI controllers (`Midi/`), OSC (`/lunet/...`), timecode (MIDI and Art-Net), RDM through the
  boxes (`Rdm/`), who may use the desk over the LAN (`Lan/`: a password is the gate), the way back into a show
  after a crash (`Recovery/`, `Desk.ShowState.cs`), importing shows of theatre consoles and QLC+ (`Import/`).

## The page

- `src/app/desk/desk-store.ts` holds the desk as the page knows it, in layers that build on each other:
  `DeskStoreState` → `Faders` → `Effects` → `Sounds` → `Solo` → `Stack` → `Project` → `Console` → `DeskStore`
  (`src/app/desk/store/`). It mirrors the desk's rules where the page shows levels (`shownChannels`, `output`),
  and takes what the desk program sends.
- A device's own settings (which views show, shortcuts, MIDI keys, colors of keys, how many memories it shows)
  are kept in its browser (`lumenet-settings`); the project and the desk's settings are the desk program's.
- The guides (`src/app/guide/`): a guide per view and per tab of Settings, opened by the ? in the corner or H.
- The Stage view draws the plan from above (2D) or in 3D (`src/app/stage/three-d/`, its own WebGL, and
  `stage-3d/`): the plan keeps the rig in 3D (heights, trusses), file version 25; see DEV.md, "The stage in 3D".

## Rules that are easy to miss

- SignalR runs one call of a connection at a time, so slow calls (the search for Art-Net nodes, the update's check
  and install) are streams. Leave `MaximumParallelInvocationsPerClient` as it is: a fader's messages keep their order.
- A memory stores the faders' own levels; a project never stores where faders stand.
- While the stack is live, everything stored is locked (memories, sequences, notes, independents, cues, New and
  Load); the faders, Clear, Blackout, the master and Save stay free.
- Undo covers stored changes only: 100 steps, cleared by New, Load and Import. While the stack is live it takes back only
  what was changed while it was live (`HistoryState.UndoLive`, `Desk.PutBackLive`).
- A press of the keyboard that a shortcut took has `defaultPrevented` when an element with the focus hears it: whatever
  listens to keys itself looks at it first, or the space bar as GO also presses the key clicked last.
- A light or a group gets a number that nothing in the project names, not only one the patch does not have
  (`numbersNamed` in the store): a cue or an effect that still names a light taken out must not come to mean the new one.
- Sequences are worked out from the clock (`SequenceTimeline.At`): a change of speed rebases them and nothing
  jumps. RATE: one step per beat, 30 to 300 BPM, 120 at first, not saved. Their steps are numbered as the stack's
  cues (`SequenceNumbers`, kept rising); Learn holds the clock at a step until GO, Pause holds it, and Back and Next
  go at once by a cut that drops what was on its way down (`Desk.SequenceSteps.cs`, `SequenceTimeline.At`).
- A memory's note is its name: one line of up to 24 characters (`Note.OneLine`); a channel's note has two lines.
- `UpdateStackStep` replaces the whole cue: the page sends every field of it.
- Numbers are rounded half away from zero (`MidpointRounding.AwayFromZero`), as the page's JavaScript does.
- Where things are kept: a device's settings in its browser (`lumenet-settings`; `keep()` stores the whole object,
  so a new default never reaches a browser that saved its settings before); the stage, notes, universes, boxes and
  outputs in the project; the PC's own in `%LOCALAPPDATA%\Lunet` (Linux `~/.local/share/Lunet`), and projects in a
  Lunet folder in Documents.
- LAN: while it is off, a connection filter drops other devices unread. "This PC" is one rule for every way in:
  what came in at the PC's own loopback (`ThisPc.CameFromHere`, `LanAccess.IsThisPc`), never a comparison of the
  sender's address. Each device gets a cookie of its own (a 256-bit key, never the password), listed on the LAN tab
  and cut off alone (`lan-devices.json`, hashes only; the shared key of before still counts as "Devices from
  before"); wrong passwords: 5 a minute per device, 20 overall. Only the PC itself switches LAN on. Phones always get
  the page the desk program serves; `index.html` is not cached. Allow on the LAN tab gives Windows Firewall rules for
  private networks only, at the page's port (TCP) and Art-Net's and OSC's (UDP), through one elevated cmd with the
  netsh commands as arguments; Take back deletes them. OSC from the network needs a switch of its own and LAN (the
  socket listens on 127.0.0.1 otherwise), with allowed senders; Art-Net timecode keeps to its first sender.
- A page's hub calls run one at a time: what may take long (Save, Load, Open file, Allow, the update, the search for
  Art-Net nodes) is a stream of one item (`connection.ask`), which runs beside them. The project store does its file
  work under a lock of its own (`_work`), not under the one every change of every page takes for a moment. A
  refusal inside a stream is turned into a `HubException` by the stream itself (`SayingRefusalsAsync`):
  `UserErrorFilter` sees only a stream's start.
- MIDI and OSC: the keys of the show (GO, Back, Pause, Next, Black out, the keys of channels, memories, effects
  and sounds, slots too) the desk presses itself (`MidiControl.PressKey` → `IMidiDesk.PressKey`, as a page in its
  idle state: a fader key toggles its own level 0 ↔ full), page or not, since 2026-12-21; unless the PC's page reports
  `MidiPages.KeysOwn` (a solo lit, a record key waiting), then that page. Every other key acts through the PC's page
  used last (`ClaimMidi`); phones never take them. That page sends at once while hidden (no 15 ms outbox: a hidden
  page's timers run about once a second), sends a flash's on and off at once, and holds a shared Web Lock
  (`lunet-page-awake`) so the browser does not freeze it. OSC: `/lunet/<target>`, port 8000, off at first. A solo
  is held per connection and dropped when it goes.
- The desk's partial files sit in `Core/`: a `Desk/` folder would make a namespace that clashes with the class.
  `GlobalUsings.cs` lists every folder's namespace.
- `backend/Lunet` compiles the desk program's files in as linked files (a reference to an exe project breaks the
  single-file publish), and checks its port before `StartAsync` (in the system's list of who listens,
  `PageEndpoints.Taken`), because hosted services start before Kestrel binds.
- Simulated devices register in a folder (`backend/DmxBox/SimulatorRegistry.cs`) and are found even with
  `Box:Discover=false`; they use loopback addresses and named pipes.
- The page's window classes (desk, tablet, phone) are set in one place, `desk/desk-types.ts` (1850, 1366,
  1200 × 600 and 800 px, times the zoom); components use `:host-context(.mobile)`.
- Shortcuts go by the physical key (`event.code`), left and right Ctrl and Alt apart; the ids of actions never
  change, so saved shortcuts survive a rename.
- The Stage view is HTML, not SVG: `url(#id)` breaks under `<base href>`.
