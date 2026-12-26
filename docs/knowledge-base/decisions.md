# The owner's decisions

What the owner chose, asked for or accepted, by date, with the release that brought it where there was one. The
newest is last. Old entries stay as they were; a later entry says what changed. A decision here is theirs: change it
only after asking them.

The boxes' own decisions are in [hardware.md](hardware.md#decisions-and-their-dates).

## 2026-11-18: a fader desk

- "Old school with faders": two rows of 32 channel faders with 8 page keys (512 channels), 32 memory faders with
  4 page keys. Channel keys green, memory keys red, Clear white, Blackout blue and blinking; keys lit at three
  levels.
- Keys all one size and nearly square; the desk spans the whole width and only the gaps grow. A note under every
  key, two one-line fields. A NEW key; capitals on keys; INDEPENDENTS with RECORD under them; 16 keys a row below
  1850 px; each group of keys in one column.
- An Angular page and a .NET desk program, two projects in `frontend/` and `backend/`, started together by
  `run.cmd`; every component with its own `.html`, `.css` and `.ts`. Their words on changes to their design:
  "whatever change you want to my idea, please, consult it with me".

## 2026-11-19

- A long word splits over two lines rather than widening a key ("temp late"). Phones and tablets work too.
- A raised memory moves the channel faders. CLEAR, BLACK OUT and the master in a column at the far right; the value
  above every fader, "like every other fader". A MEMORIES view.
- SEQUENCES and the STACK: steps are channels or memories, a wait of 0 goes on once up, the stack moves the real
  faders; cues numbered 1.0, 2.0, and a drag between them gives 2.1. Going live locks everything stored (their pick
  over locking the stack alone).
- LAN with a password of 5 characters, off at first, shown only while lit.
- Templates for sequences, RANDOM, a speed per sequence; shows of theatre consoles imported (USITT ASCII, then
  the SmartFade dialect).
- Commit and push straight to main, without branches.

## 2026-11-20

- Settings with a shortcut for every key (LISTEN learns one), and the LAN address picked from the PC's own.
- Autosave; Undo of stored changes only; SOLO; RATE; colors of keys; a Stage of two dimensions.

## 2026-11-21

- A GENERAL section. On the Stage a light's size apart from its cells, and a click on a light shows its faders.
- SOLO UP and SOLO DOWN. With no stage plan, the Stage is empty.
- The Stage's panel always stays ("the sudden move or size change is not good"); lights resized by their edges.
- Fixtures as a layer over the channels: attributes by latest takes precedence, the Open Fixture Library, steps
  of fixtures and groups with a color.
- Listen picks a key on a double press (250 ms); the top bar's views can be hidden and ordered; "color", never the
  British spelling; a red X deletes.
- "Settings and keyboard per device and stage per project"; EXPORT; NOTES; the examples in Load, which never touch
  a device's colors or the autosave.

## 2026-11-22

- The QLC+ light list; what a channel's range means, shown where it is used; strobe on the Stage; left and right
  Ctrl and Alt apart.
- One Lunet.exe with a tray icon; the workflow makes a release on every commit, at first with the exe as its only
  file (the first release, v0.1.28).
- The README general only, a MANUAL.md of its own with a picture per section.

## 2026-11-23

- Universes: a channel is "112 (U1)" everywhere; a Boxes window; then every universe always 1 to 512.
- Clear on the Stage view as on Main; crossfades without a dip; steps that Add and Release (their PUSH idea)
  (v0.1.31).

## 2026-11-24

- Memories edited cell by cell; full screen while live (v0.1.32).
- RATE as a BPM: one step per beat, with a tap key. The keyboard is set in Settings only.
- Art-Net, sACN and the Enttec DMX USB Pro; the box's button is the desk's blackout; simulated devices, "like if I
  connected that device" (v0.1.33).
- EFFECTS: they mix highest-wins; their live values last for that run only; color effects: "Light it by its
  fader".
- Narrow windows: a tablet layout below 1200 px, a phone's below 800; zoom; Outputs in Settings; windows close by
  a press outside them or their X; no sideways scrolling (v0.1.34).

## 2026-11-25

- MIDI controllers, with simulators, on Windows and macOS (v0.1.37).
- "Sequences as a stack which play itself" (v0.1.38). Every text can be selected, but not the keys.
- SOUNDS: MUTE, a volume, Continue ("Its end or a release"). "Use dB everywhere": the sounds at -20 dB together,
  each at 0 dB. No categories. No player mode: the mixer's tracks are offered while it is connected (v0.1.39;
  taken out on 2026-12-20).

## 2026-11-26

- Folders by feature; a linter, files split, the hub's types generated, the usual shortcuts (Space is GO); Play is
  GO and Prev is Back; a first-run setup; a cue sheet; cues at moments of sounds; OSC. Not now: translation
  (v0.1.42).
- Backups into a folder a cloud drive syncs, always one ZIP; Settings as centred tabs; Pause holds the stack's
  sounds; a MUTE column (v0.1.43, v0.1.44).

## 2026-11-27

- RDM as a tab of Settings.

## 2026-11-28: the Console view

- A view for concerts: pages of controls laid out on a grid by the owner (button, button matrix, slider, slider
  matrix, knob, XY pad, clock, label), 16 by 10 at first, not scrolled except on phones.
- Second round: a matrix on moving heads turns the color wheel to the nearest slot; a lit matrix key pressed again
  takes its row down; the groups of buttons are a list of the plan; Clear and Groups beside Edit; MIDI Learn and a
  shortcut for each control. MIDI moved into Settings as a tab (no view of its own in the top bar).
- Third round: clock units; latest takes precedence part by part ("Parts apart": where a light points, its color
  wheel and the rest each on their own); shortcuts are kept per device, with an importable file for an example's
  console.

## 2026-11-29

- Open DMX interfaces and SOUND TO LIGHT now; then clocks, an input per control, outputs heard too, 3 to 32 bars
  (v0.1.53). Linux files, and an install on the Raspberry Pi with one command, as a service (v0.1.54).
- A page that stops reading must not hold up the others (fixed: sends without waiting, a silent page let go
  after 10 seconds).
- **The LAN password is the gate.** Any device with it may make Sound to light listen and see the PC's sound
  devices; a review that flags this is answered with this decision, not a new switch ("Leave it as it is").
  Something that widens it (sending sound itself, listening without a Sound to light) goes to the owner first.

## 2026-11-30

- Workspaces of QLC+ imported, not exported. Views shrink to a minimum, then scroll (v0.1.57).
- "0.1.54 was the last smooth version": the lag found and fixed (v0.1.62).
- After comparing other desks: 16 universes; memories, effects and sounds are always 512 in the desk program, and
  how many each device shows is a setting of that device ("only show/hide, at background it will still have
  512"); memory rows can be None; MIDI timecode and Art-Net timecode (LTC later). For later, not to build now:
  LTC, plugins and scripts (an outside API, then sandboxed scripts in the desk), a 3D stage.
- **A crash during a show**, all five of the owner's choices, built the same day (v0.1.60):
  1. Continue the show: the live state is kept every second; after a restart every page asks "Continue at cue N" or
     "Start clean", and the look holds until someone answers (a setting: ask, continue by itself, start clean).
  2. Sounds on Continue pick up where they stopped with a 1 second fade-in (a setting).
  3. Reopen the last project at start when there is no autosave (a setting, on at first).
  4. Go to cue (a Go key per row of the stack, a double click on the wheel). Sounds of earlier cues that would
     still play: one playing goes on; one not playing starts where it was the last time the show reached that cue,
     or at the cue's own moment, from its beginning only when neither is known.
  5. Restart by itself: a guard restarts a crashed desk. A desk that hangs: after about 3 seconds the page shows
     that it is not answering, counts down 7 seconds and restarts it; Keep waiting adds 10 seconds, Restart now
     does it at once.

## 2026-12-02: Effects 2

- Steps 1.0 to 4.0 approved ("I like 1.0, 2.0, 3.0 and 4.0") and built (v0.1.65): more pixel patterns with any
  number of colors and add, mask and subtract; movements with their own width, height and turn, square, triangle,
  Lissajous and a shape drawn point by point, there and back, backwards, a set number of times; waves on any
  attribute (zoom, focus, iris, gobo rotation, prism, strobe, color temperature); up to four layers, and following
  the bass, the beat, a MIDI fader or a console slider.
- Step 5.0, the tempo from a MIDI clock as an option of Sound to light: approved, waits for the owner's word.
- Ruled out: pictures, GIFs and video, own patterns as scripts, text and sound bars ("not needed at all").
- 2026-12-02 and 03: a layer can be switched off; the editors of effects and sounds redesigned ("you are free to
  redesign it completely"); a sound up to +10 dB; GENERAL on the Effects view, without SOLO (v0.1.67).

## 2026-12-03: the README

- The order of its sections: What it does, At a glance, Download, Installation, A look at the desk, What it runs
  on, More. At a glance holds only short, measured or documented facts; an overview picture of four views under the
  opening sentence; every view's screenshot from its richest example.

## 2026-12-07

- **Renamed from Lumenet to Lunet**: every visible name. The hidden `lumenet-` markers stay, so old files and
  devices keep working. The boxes keep the name dmxbox (0 to 4) and are black, with white labels.
- **Effects on the beat** (the owner's idea, on trial: "you can add it and I will try it"): an effect's speed can be
  set in beats of the tempo, and taps put its cycles in step (v0.1.71). Wait for their verdict before changing it.

## 2026-12-08: from the owner's testing (v0.1.72)

- Settings, LAN shows how phones reach the PC: the network and whether Windows Firewall lets them in, with Allow.
- The Fixtures view fills the window as Main does, without scrolling.
- The Load window has tabs Recent, Lunet folder and Examples, and opens a file through **Windows' Open window**
  (their pick over a browser of files in the page). 2026-12-09: no line of explanation while it is open ("Just open
  the popup window"); Check again on the LAN tab says what it does. Whether the Open window takes the keys only
  their screen can show: waits for their verdict.

## 2026-12-09: guides (v0.1.73)

- A guide for every view: "a screenshot of it on one side with numbers and arrows pointing to the features and
  then on side explaining the numbers", opened by a ? in the bottom-right corner and bound to H. Then: H closes it
  again, each tab of Settings has its own guide, and the ? can be hidden (H still works).
- Add step at the bottom of a sequence's steps; contents lists at the top of README, MANUAL and DEV.
- Releases carry Lunet.exe alone ("just stop releasing Lumenet.exe").

## 2026-12-10 and 11: Sounds and the Patch view

- Sounds: several files at once, into empty sounds only, never replacing one; a sound takes the name of its new file
  (v0.1.74). 2026-12-11: the separate Add files… key is gone; Choose files… of an empty sound does it.
- **The Patch view** (their idea): lights put on DMX addresses, each covering its channels, none on another's;
  Stage lists only patched lights and puts copies of them on the plan; Memories and Main show where each light
  starts and ends; the light lists need no internet. Their answers: the name Patch; no Add light on Stage; the key
  that looks for newer lists sits on Patch; both lists (Open Fixture Library and QLC+) built in; the faders across
  the whole width; an example for it (v0.1.75).
- Then: Clear on Patch; "On the plan" opens Stage with that light chosen; ‹ › go through a light's places
  (v0.1.76). Their changes: no "How many"; the U keys look like Main's; Main's own fader strips; the parts share the
  window's height; one universe chosen for Main, Memories and Patch alike; Stage shows the Fixtures panel for a
  light; Clear on Fixtures.
- Stage: several lights chosen at once by a frame or Ctrl and a click; each console page a grid of its own size;
  on Patch the map as high as the list (v0.1.77).

## 2026-12-12: after a concert the owner saw (v0.1.78)

- **PULSE** as in myDMX: a lamp that flashes on the peaks of the music above the level of its slider, not on the
  tempo ("Pulse only": TEMPO does not blink). What it hears is a setting of the PC ("the pulse should be
  configurable, I meant the source").
- **Presets** of colors, positions and effects, saved with the project, given live to the lights chosen on a
  Stage control of the console ("maybe a new component to console as a stage?"); Clear takes them away and the
  project stays as it was. A color or a position takes its time (positions 1 second at first).
- The latest given counts: a color takes the chosen lights out of the color effects running on them, a position
  out of the movements, without pressing Stop first ("I do not like this one" about having to).
- From the same talk: a bar that fills once per cycle on a running effect's key; pan and tilt limits for each
  moving head (a movement that would go past them is cut at the edge).
- The examples cut from fifteen to nine, each with a line in the Load window; the LED bar example taken out.
- Patch: the title, the U keys and Clear on one line; an empty patch says only "No lights yet."

## 2026-12-13

- The keys of sounds get the bar of the effects: how far a playing sound has come, up to its end, again in every
  round of a sound that goes round; on the keys under the sound faders (the Sounds view, Main) and on console
  buttons of a sound ("in the same way and on the same places as you did for effects").
- A wide CYCLE row in the live controls of the Effects view was offered and turned down ("no, its okay"): the bar
  on the keys is enough.

## 2026-12-15

- **Jahoda, Lunet's own list of lights** ("our own library"): lights the Open Fixture Library and QLC+ do not have,
  written from their manuals and built into Lunet beside them. The first is the Stairville novaLED xBrick RGBW.
- A dimmer that gives light only up to a value (the xBrick: 0 to 136, then color change, programs and sound
  control) is spread over that part, so the whole fader dims it; the owner preferred that to a limit of 53 %,
  which would have left the fader's upper half doing nothing.
- A second dmxbox should be found by itself, as the first is; adding one by its address stays the second way
  ("I would like to avoid adding it manually if possible, only as a second way not the primary way").
- Both Pico prototypes run the same, normal firmware: it reads a number from wires on GP4 to GP11, as the later
  boxes read their switch. The soldered perfboard keeps no wires (192.168.7.1); the breadboard gets them (the
  owner's idea: "I can just wire pins on breadboard to change address only on it").
- "Channels as letters" on Patch shows its field for every generic light (it fell back to RGBW before).
- The stack's Add cue sits in the last row of its table, as "+ Add step" on the Sequences view (the owner: "it should
  be in the table on bottom as it is in sequences page"); the stack's rows keep the word cue.
- The Add box stays on every step and cue, the first and the last too (the owner: "add on first and last step make
  sense, so you can keep it that way"). On the stack's first cue and on a sequence's first step (unless it plays
  at random) it changes nothing; on the last it decides whether that step comes alone or on top.

## 2026-12-16

- **A project is one ZIP** (the owner: "the zip being the official format for this software where everything will
  have its own json"; "I think it is not good to have a project files splitted to a single json and sounds"). Save
  writes the same file as Export and a backup: a JSON per part of the project, each a project file of that part
  alone, and the sound files. Decided here, as open: the ending is .zip, the same as Export's; the memories and
  their sequences are one part of two files (a memory holds a look or a sequence, its name either way); a
  "Show.json" of before still loads, and once saved its ZIP stands for it while the old files stay; the examples
  stay JSON; backups in the projects folder are no projects of its list.
- **Import of single parts** (offered with it, and taken): the console, the effects, the patch and stage ... of a
  file go into the open project in place of its own, as one step of undo; the project keeps its name, its file
  and its faders, and gets the universes a part reaches into.
- **Sequences:** no 1x key; a double click on the speed fader puts it back to 1x, as on Main (the owner), and
  Template stands where the 1x key stood (the owner).
- **Sequences like the stack**, talked through and then decided by the owner: "add only couple of features so it
  is not so different": the grip to drag a step, + to insert after a step, Mute, Go to cue ("it should start it
  from there by rising the memory and going to that step"), and the stack's numbers ("I would change it to the same
  as stack has so it is more consistent"). No At: a sequence keeps its own time (the owner: "You are probably
  right"). Decided here, as open: ▶ works while the stack is live, Mute is locked then (as the rest of a sequence);
  a file writes the numbers only when they are not 1.0, 2.0 …; a muted step makes it version 23.
- **A timeline and Learn on the Sequences view** (the owner: "so I can see the lifespan/timeline of a sequence";
  "the learn should behave similar how it works on stack so users do not have to learn in twice"): a block a step,
  the line where it is, and Learn blinking with GO: each GO gives the step the time it stood as its wait. Decided
  here: Learn goes through one round and puts the fader up when it is down; refused at random and while the stack
  is live; Rate does not time a sequence while it learns; waits to 0.1 s. Then the owner: "I do not see the
  current time in sequence track only the total time": "1.3 / 4.5 s", both in the seconds the round really takes
  (its speed, and Rate's beat).
- **The Sequences view's memories have faders and are run there** (the owner: "effects and sounds can be enabled
  on their own page but sequences cannot"), and then **its top is the Effects view's** (the owner: "the whole top
  design with faders, records, general should be there as well, similar how effects has it. Only the design under
  the faders can stay"): Main's memory section, Record, General (Clear, Rate, the tempo). No PULSE there (asked:
  "No Pulse"). Decided here: the title over the rest is "Memory N".
- **The stack's keys on the Sequences view, and Learn from the first GO** (the owner: "Learn si pressable whenever
  in stack. It should be like that in sequences as well"; "the first step can be fast and there is no way for me to
  catch it with learn"; "you can add similar buttons to the sequences as well ... back, go (already there), pause,
  next, ideally similar or same design as stack has"): Back, GO, Pause and Next in the stack's sizes, Learn after
  them. Learn moves nothing; the first GO starts step 1, each GO after it times a step. Decided here: GO starts a
  sequence whose fader is down and goes round after the last step of one played once; Next and Back go at once (as
  the stack's), a paused sequence stays paused at the new step; Back, Pause and Next wait while Learn blinks; Pause
  holds the light, its sounds play on. And the Name field is the editors' (the owner: "The name input has label NAME
  and different design of an input compare to effects or sounds pages"). Then GO as Stop (the owner: "the go can
  change to stop when light up and change color to red"; "it can light down when the sequences is defined as once"):
  Stop, red and lit, while the sequence goes on by itself, takes its fader to zero; GO is dark while nothing moves.
  Decided here: while Learn blinks GO stays GO; Stop is a color of its own in Settings (Sequences view). Then the
  track: the time where the pointer is (the owner: "Similar to waveform on sounds page"), and its place (the owner:
  "Put the track above the step table and under the buttons with a width of a table").
- **A memory has one name** (the owner: "with a name as a single input, I know that the memories has two, but now
  they will have only one"; asked, "One name everywhere"): up to 24 characters, as an effect's or a sound's, shown
  in two lines under its key; Main opens one field on a press, Memories on a double click as before. Channels keep
  their notes of two lines. A project of before gets its memories' two lines joined with a space; the examples
  were saved again so.
- **The Effects view's editor redesigned, 2026-12-19** (the owner: "The WHOLE effect page needs redesign ... on left
  side there were a general stuff with layers, in middle the preview and on right side the layer setup. Under the
  preview options for live preview only. Using icons where it make sense instead of dropdowns. Using knobs instead of
  inputs where it makes sense and using faders instead of inputs where it make sense", after a concept of theirs;
  "I should be able to move the layers up and down"; "the delete button should be in the layers lists"). Asked: the
  preview shows **the whole effect on the plan, all layers mixed** ("The concept's, all layers"), with a switch to
  one layer alone and the map of pan and tilt beside it; "change where the movement ... should be drawn" is **the
  center** of a movement ("Where it is: its center"): a press or a drag on the map, Pan and Tilt to type, a key back
  to the middle. Then "a default position in middle on 50% which would be the 0% and left 50% and right 50%": pan
  and tilt written from the edge (0–100 %) or from the middle (±50 %), a switch over the map. Decided here: the
  desk plays the preview through the same code as the lights (`PreviewEffectLights`), and the old preview of one
  layer by light left the hub; the part of the plan where the lights are shows, the lights of the effect edged in
  its color, the others dark, at full and without the sound a layer follows, a round at most 8 cycles; all layers show as they play (a disabled one not), a layer alone also when disabled; the center's fields
  sit under the preview, not with the layer's fields; ±50 % is a setting of each device, shown on the Effects view
  only so far; a knob for what goes round (angle, rotation, starts at), a fader for an amount, a typed number for
  the speed, fades, times, blocks, wings, swings and a point; the beats as a key each; a layer moved keeps its real
  speed (the first takes the effect's, the others a share of it; a move past a speed's range is not possible, on
  the beat the unused speed is only held within its range) and the times follow so that it runs as long, while a
  running effect's layers jump once; ✕ on layer 1 keeps the rule of before (the next layer runs at the effect's
  speed); the eye replaces Disabled; the wheel turns a fader or a knob of the layer's fields only after a press on
  it (their column scrolls); a finger turns a dial from where it is. Then the right column in **two tabs** (the
  owner: "Order should be as dropdown. Same goes for follows. Or keep them as they are but the right side needs
  some kind of nav bar or tabs"; asked, "Tabs"): Shape and Timing, the keys kept; decided here: the tab stays while
  other layers are chosen, only its fields in the page.
- **A home for each head** (the owner: "the whole point of 50% as default is not for the user experience only ...
  when on stage the lights base position are face to audience and I want to make a circle, they need to do 360 at
  first ... if default, 0 pan, are face to audience, then the light can go only one side"; asked, "A home for each
  head"): a home pan and tilt in per cent beside the limits on Patch, 50 and 50 for a head added there. Decided
  here: a head of an older project keeps resting at 0 (its home 0) until it is set; an axis at 0, coarse and fine,
  from the faders, a memory or a sequence is the home (a recorded position plays back as it was seen); effects
  come after it, the limits last; file version 24 only with a home; the examples keep their heads at 0.

## 2026-12-20

- **No Soundcraft Ui mixer** (the owner: "Its time to get rid of support for soundcraft mixpult for sounds"): the
  tracks of its USB player as sounds, PLAYER L/R as the sound section both ways, and the Mixer, Find and Playlist
  of Settings are gone; Lunet plays files only, out of a device of the PC. Decided here: a project that had tracks
  opens without them, with no notice (their numbers empty, their cues play nothing, a cue at a moment of one
  waits for GO); the law of its fader stays for the level of a sound.
- **A mark of what each channel does on the Patch view's faders** (the owner: "the faders of the assigned light
  should have on top the circle or square representing what the faders does with an icon maybe and the color,
  similar how mydmx does it"). Decided here: only on the Patch view (Main's faders stay as they are); under the
  band of the light, a circle filled with its color of light (a rainbow for a color wheel, warm to cold for CTO and
  the like) or a square with a picture in the color of its kind (yellow for the dimmer, blue for pan, tilt and speed,
  teal for the beam, white for the strobe, grey for modes and the rest); a fine channel has its coarse channel's
  mark, smaller; a free channel has none; the pointer on a mark shows the channel's name.
- **The stage in 3D** (the owner, after a 3D sketch made for them as an artifact: "lets try to implement it ... put it
  on the stage page but put 2D/3D switch on top (not top menu bar but top above the stage between top left title
  with a text and top right buttons)"; on the sketch: "hazer has colors which is weird"; "changing haze value on
  hazer does change the intensity of other lights as well"; "the truss cannot be places on stage... we have a small
  truss which are almost always put on the stage"; "the par 6 for example, do not have a ring for changing the
  vertical angle"; "maybe there can be a checkbox to adding a support for a par in the air"). Built: the keys 2D and
  3D in the title of the Stage view, kept per device; the 3D view in the plan's place, the stack and the panel
  beside it as before; trusses on chains, on towers, on the floor or upright (a totem), on the stage or anywhere on
  the plan; a ring for the vertical angle of a fixed light; On a stand. Decided here: a square of the plan is 50 cm;
  heights in meters from the deck, the deck 0.6 m over the floor of the hall at first; a place not set in 3D stands
  on the floor under it (no guess of heights for older projects); a truss's height is its bottom; lights hang under
  a truss on chains or towers, stand on one on the floor, are fixed to the side of an upright one, and move with it;
  a hazer is a device whose name, model or a channel says haze, fog or smoke, and has no color of its own; the haze
  shows only in how strongly the beams in the air show (and a little without a hazer), never in the light on
  surfaces or in the lights themselves; Beams can be switched off; a drag turns the view, Shift and a drag frames
  (as the sketch had it), the arrow keys turn the view; in Edit a light is chosen and dragged in one press, a truss
  chosen by a click; a fixed light points up 45° standing and down 45° hanging until set, a head's pan and tilt turn
  540° and 270° until set, beams 15°, 25° and 40° for a head, a PAR and a bar; the drawing is the sketch's own
  WebGL (no library), its code loaded only when 3D is first shown; file version 25; example 3 got its rig in 3D;
  the plan (2D) shows the trusses under the lights. Not built of the sketch: its own stack and effect keys (the Stage
  view has the stack), the keys 1 Patch, 2 Place, 3 Play, 4 Show, the small plan in a corner (the 2D key is there),
  the view from a light, and Aim (a click where the heads point): asked of the owner.
- **Handles in 3D** (the owner: "the horizontal circle shoud have the pointer arrows horizontal and the vertical circle
  should have the pointer arrows vertical... also the circles, light or vertical arrow should have hover effect ... so
  I know which one I am changing... maybe adding an x/y/z collored arrows ... so I can move it only in a specific
  direction and if in middle then free move ... the stands and trusses should have these arrows for moovement as
  well... maybe even the circles"). Built: the pointer shows ↔ over the level ring and ↕ over the upright one, and the
  way of an arrow over it; the handle under the pointer (and the one dragged) lit; red, green and blue arrows for
  across, up and toward the audience; a white square in the middle for a free move; a chosen truss has the ring and
  the arrows. Decided here: "pointer arrows" read as the mouse pointer; the rings answer a drag across (turn) and up or
  down (tilt), half a degree a pixel in steps of 5° (1° with Shift), no longer the angle toward the pointer; the
  handles keep one size on the screen; the arrows start outside the ring so that no handle lies over another; the
  axes' colors as in most 3D programs; arrows move in steps of 5 cm; a stand has no handles of its own (it is a light's,
  and moves with it); no green arrow for a truss on the floor; a light on a truss moves along it, one at the side of an
  upright truss up and down it.
- **Trusses kept whole** (after a review): with another support a truss's lights are seated on it afresh; a change
  that would take a light off the plan is not made and the panel says so; a smaller stage keeps its trusses on the
  plan; trusses on the floor and upright ones standing on it follow the floor; moves on the plan keep a light on its
  truss; a light dropped on a truss lands where it was dropped along it. The air: a hazer adds to the little haze
  every room has (no longer less with a hazer that is off than with none); On a stand only for a light in the air.
- **Every arrow on a truss, sliders, truss keys, a double click in Edit, Handles** (the owner: "When the light is on
  truss I cannot use all 3 move arrows ... I should be able to use every single one, sometimes the lights can be on a
  special something which will move them in some direction"; "The Beam angle looks like disabled input or predefined
  input, it should look normal like other inputs. Also, the slider would be maybe better than input for this stuff";
  "I am not able to turn on/off the lights when I am in edit mode of 3D stage"; "Truss option can be a toggle radio
  buttons or something like they are in effects you know instead of dropdown"; "Gismo should be bigger I think ...
  some kind of settings where I can make it bigger ... Maybe on top left in the view where are other buttons as well
  like Top and Side"). Built: all three arrows move a light on a truss; Beam and Up or down as sliders beside their
  numbers, every field showing its value as any other (no grey hint); a key for each truss and None; a double click
  lights a light in 3D Edit; the slider Handles over the view's top left. Decided here (this replaces "a light on a
  truss moves along it" of the handles above): a light an arrow takes off the truss's line stays fixed to the truss and
  moves with it, and the view draws a pipe from the truss to it once it is more than 15 cm from its side; the plan's
  arrow keys move a light on a truss any way too, as the arrows in 3D; a drag (on the plan, in 3D, of the middle
  square) slides it along the truss as far beside it as it was, between the truss's ends, and copies go along it the
  same way; only putting it on a truss (its key, a drop, another support) seats it on the truss itself, so the key of
  the truss it is on changes nothing (None and the key again do); the pan and tilt of a head stay numbers (from a
  datasheet), now showing 540 and 270; a slider shows its change at once and sends it when let go, and a double click
  on it puts the usual value back; the truss keys look as the panel's other keys (Hangs, Holds it); a double click on
  the handles' middle lights the light chosen, even with another light in front of it; Handles is a slider from 0.75
  to 2.5 times the first size, 1.5 at first, only in Edit, kept per device, a double click back to 1.5, and the
  handles keep one size on the screen at any distance.

## 2026-12-21

- **A press on a mark of the Patch view's faders gives its choices** (the owner: "the icons above the assigned
  faders are not usable, they are just there. If clicked something should popup with options or something").
  Decided here: a small window next to the mark (above it, else under it), with what the channel can be set to, as
  the Fixtures view offers it for a whole light (and as myDMX's marks do): the color picker of the light's cell for
  a red, green, blue, white or amber (it mixes the cell, its UV stays, a dark light comes up with it), the colors of
  a wheel, the pad for pan and tilt (and their fine channels), the list of what a library's channel does at its
  values as keys (the first value of each, the one it stands in lit), and for every channel its Level, typed or
  Zero, Half and Full; each choice moves the faders at once; Esc, ✕ or a press outside closes it, the focus back on
  the mark.
- **Three keys over the Patch view's faders** (the owner: "on top right above the strip big-scrollbar, I would like
  to put 3 settings buttons or checkboxes or something where user can turn on/off these 3 options: show/display
  only addresses/faders of a selected lights/fixtures/devices; merge colors (like red, green and blue into a single
  one similar to fader on Fixtures page where user can select color directly from a color picker); renumbering the
  fader's buttons to a lights channels (if a light has 13 channels then there will be 13 faders numbers from 1 to
  13)"). Built: Only the chosen light, Colors as one, Numbers in the light, at the right of the strip's title line.
  Decided here: keys that light while on (as Beams in 3D), kept per device; the strip's hint shorter, so that title,
  hint and keys stay one line at 1366; only the faders change, never the map; with none chosen, none and a line
  saying to choose one; the colors of each cell of a light on one fader (a bar of four cells: four), its red, green,
  blue, white and amber, UV apart (no picked color gives it); its fader moves them keeping their mix, from dark in
  the color they had last or white (as a fixture's fader without a dimmer), its key to full and back, its mark a
  circle of their color that opens the picker, its key's numbers first-last; a cell another light covers first
  stays apart; while a sequence is recorded the colors stand apart again, so that each channel's key can go into
  it; a free channel keeps its number in the universe; no shortcut or MIDI control finds a fader of colors as its
  first channel.
- **After a review of the above** (2026-12-21): the key of a fader of colors goes by the level of the colors' own
  faders, as a channel's key (a memory holding them at full, it still brings them to full), and with SOLO lit a press
  does nothing and a hold holds each of its channels, as their own keys held together (SOLO UP: all at full, white);
  only colors that stand side by side go on one fader (a strobe or UV between them keeps them apart); a color picked
  keeps the cell's level (full from dark), where the Fixtures view puts the colors at full under the dimmer; it raises
  only the dimmer of that cell (the light's master, or the cell's own on a bar of a dimmer each) and only from zero;
  the names of a fader and its key say the numbers the key shows; the window is modal (the faders wait while it is
  open) and closes when its light is gone; "a selected lights" was read as the one light the Patch view chooses.
- **The deep review's findings, picked to be fixed** (144 of 151; left out: S10, T2, T4, X4, V11, W13, H2). Their
  words: "you can split it to smaller batches if you want and commit and push by batch". Answers to the questions
  around it: only the last batch makes a new version (the others `[skip ci]`); each finding marked "your call"
  is asked about before its batch; an effect's live speed, size and spread end at a stop, as the entry of
  2026-11-24 says (the code follows the sentence). Built as the picked findings say, where that changes what
  was described: a key held for a solo no longer moves a channel's fader (only what goes out changes; a memory's
  fader still moves, and the desk puts it back when its page goes away); a part imported alone names the lights by
  their places, also when the patch comes alone (before: by their numbers); backups are kept for each project.
- **Their answers for the outputs, 2026-12-21** (each the recommended choice of a question): O15 "Free, found by
  serial": outputs and boxes stay changeable while the stack is live (wiring, not the show), and a USB interface
  is known by its serial number, found again at another port by itself. O19 "Setting: hold or fade": Settings,
  Outputs, "When Lunet ends", hold (at first) or fade out in 1, 2, 3 or 5 s, the same for every output; a crash
  still holds where the output can. O14 "Desk presses show keys": GO, Back, Pause, Next, Black out and the keys of
  memories, channels, effects and sounds pressed by the desk itself, page or not; a page's own keys (views, page
  keys, Edit) stay with the page. E15 "Start from where it points": a fade of pan or tilt starts from and ends at
  where the head really points; the console's pad never writes 0 by passing its edge. Decided here: the exit
  choice is kept with the start options (it belongs to the PC), shown on the Outputs tab; an Open DMX USB goes
  silent at the end either way (Lunet makes its DMX); the serial number is learned while a run lasts (not kept
  in the project, which another PC would not match) at the port the project names; a CH340 has none and is
  known by its port; while the desk holds its output after a crash, sACN and Art-Net still send nothing. For O14:
  the keys of the faders go to the PC's page while it gives them a meaning of its own (a solo lit, a record key
  waiting), as SOLO and Save mem from a controller worked before; GO, Back, Pause, Next and Black out never do; a key
  the desk presses acts as it goes down (a channel's or a memory's fader to full and back, as the page's key).
- **Their answers for effects, sound and the network, 2026-12-21** (each the recommended choice): E16 "Layer +
  Release": what a preset gives is kept in a layer of its own per light and part, and a Release preset hands the
  chosen lights back to the effects that ran on them. E17 "Per head, stored": a position preset keeps a fine pan and
  tilt for each head, stored from where the heads point now. A7 "Curve + smooth": a sound's fader gets the curve of
  the volume, and the fades are worked out in the mix sample by sample. S2 "Allowed senders": OSC listens on the PC
  only unless a switch of its own lets the network in, with the addresses that may send; the timecode keeps to the
  first sender it hears, and shows it.
- **Built for the effects batch, decided here** (2026-12-21): an effect with a set number of times that its key or
  fader started ends itself in its fade-out (E18, as the finding said); one a sequence plays still stands at its end.
  Release puts a fader back only if nothing moved it by hand since; Clear and a project loaded forget what presets
  gave; a copy of an effect that ended meanwhile starts anew for the released light. Take from the chosen keeps the
  places of all chosen heads (in place of those kept before) and the first one's in per cent for the others. A
  head's home (E15) counts for the stack's moves and for the page's positions; a fader raised by hand still goes
  from 0, as the fader is the head. A page may not put a light on another's channels (E11); a file loads as it is.
  The concert example got a Release preset (version 26).
- **License: all rights kept.** Their words: "The repository will be private for sure. And I prefer licence where
  no one can copy it or make change to it or sell it etc." Built: `LICENSE` (no license granted; the parts of
  others keep theirs) and its line on the About tab. Decided here: no name in it while the repo is public (rule 3
  of CLAUDE.md); the owner may add theirs once it is private. A private repo also means an update cannot find
  the releases without a login: where the releases go is theirs to decide before the repo turns private.

## 2026-12-22

- **On a phone every section's title stands on top** (the owner, looking at the Sounds view on a phone: "the RECORD
  title is above the buttons but the SOUND is not. The title should be always on top so there is more space to the
  fader on phone", then "Same goes for MASTER, GENERAL etc...", and "In GENERAL the buttons are up and the fader
  down, do the same for sound please", "do the same for master and pulse as well"). Built: on a phone Master,
  General, Pulse and Sound each have three lines, on every view that has them: the title over the whole width, the
  keys, and under them the fader over the width with its level at the end. Decided here: Pulse shows its title
  there too (it had none on a phone, its key saying PULSE); lying on the PC's Stack and Stage views the title stays
  the fader's caption, as the owner spoke of phones.
- **Built for the sound batch, decided here** (the review's A3 to A12): a sound's file is read about 0.3 s ahead
  by a thread of its own while it plays (A11); when nothing is ready the sound's thread still reads it itself, as
  before, so that nothing is ever left out, and a seek or a change of the start, end or loop reads there too (a
  seek fades out and in again, no cross-fade). A sound's fader has the volume's curve and moves in the mix in
  40 ms, sample by sample (A7). The meter goes from -60 dB to full scale, its peak falling 20 dB a second; CLIP
  stays lit a second; "Over full scale" is Cut at first, kept per PC (sound.json), and rounds off from -2 dB
  (A10). Match aims at the mean loudness of the other sounds with their levels (a sound at -100 dB left out),
  -18 dB of full scale for a sound alone, at most +10 dB; a silent file is refused (A12). Waves and loudness are
  kept beside the files; a project loaded on a PC that cannot play some of its sounds gets a notice naming them.
  A seek fades out over one read of the device; a trimmed end without a loop fades in its last 10 ms; 5.1 and
  the like fold into two (the centre and the surrounds at -3 dB, the LFE left out) (A9). LISTEN on a second
  device keeps its ring of a second, which jumps or waits when the two clocks drift apart: following the drift
  with a resampler would be the next step, not built. The speed uses WDL's sinc resampler (A6); a device of
  another rate in place of the one before keeps the sounds playing (A5); the sound's thread asks for "Pro Audio"
  priority on Windows, and ALSA gets 60 ms of buffer, 120 ms on ARM (A4).
- **Built for the first half of the security batch, decided here** (the review's S2, S3, S4, S6, S7, S8): OSC's
  "From the network" also needs LAN on, as a phone does; its "Only from" left empty lets any device of the network
  send. The Art-Net timecode keeps to its first sender until that one has been quiet for 10 seconds, and is still
  taken while LAN is off (choosing it on the PC is the permission, as before). The release run: two read-only
  jobs and one that only publishes, SHA256SUMS.txt in every release; a run again adds what a release lacks and
  never replaces a file that is out. An update takes Lunet.exe only with GitHub's SHA-256 and from GitHub's hosts.
  Save, Load, Load example, Load recent, Open file, Allow and Take back answer as streams, beside the page's other
  calls; the Load window still says nothing while Windows' Open window is open (the owner's word of 2026-12-09).
  Load takes a sound the desk has with the same length and CRC-32 as it is. The phone's password field takes 40
  characters (20 with a space or dash between each). Linux: the data folder 0700, UMask 0077, a temporary folder
  on the disk, systemd's hardening without the options that close /dev; --remove takes the two users away too;
  none of it could be tried on a Linux here. Allow gives rules on private networks only (on a public one it is not
  offered: make the network private first), at the page's port and Art-Net's and OSC's; after a new OSC port,
  Allow again; Take back removes them. Also (the automatic review of the sound batch): a sound file that says it
  has fewer than 1000 or more than 384,000 samples a second, or more than 32 channels, is refused; samples that
  are no number play as silence, huge ones as 64 times full scale; the read-ahead keeps at most 0.3 s in pieces.
- **Built for the second half of the security batch, decided here** (S13, S14, S15): "this PC" is what came in at
  its own loopback; the PC's page opened at its network address is a device and gives the password. An update
  that does not say it runs within two minutes (or ends before) is taken away and the version before is started
  again; the pages that connect in its first ten minutes hear it; a new version that runs and stops later is the
  guard's, as before. Each device gets a cookie of its own, named by its system and browser, at most 100 kept;
  a phone of before is one of "Devices from before", cut off together. Any page hears whether a newer Lunet is
  out (installing stays on the PC); install.sh has --password and --new-password for a desk without a screen.
  Not built: listening on the network only while LAN is lit, asked first (testing it may bring up Windows'
  firewall question on the owner's screen).
- **Their answers for the core batch, 2026-12-22** (each the recommended choice): C3 "Close its shutter": a light
  without dimmer and colors goes dark by its shutter at Black out and at the master at zero (letters: S at 0; a
  light of the library: the start of its range "Closed"; one without such a range keeps it open); the master in
  between cannot dim it. C5 "GO goes on": GO during a fade or a wait goes to the next cue with its times; a press
  within a quarter of a second of the GO before is a double press. S15's listening only while LAN is lit: build
  it and test it on the test desk (Windows may ask its firewall question once).
- **Built for the core batch, decided here:** Put it back after Clear for ten seconds, the whole show as the way back
  after a crash keeps it, the sounds coming in over half a second, offered only on the page that pressed Clear
  (C14). Black out's time and the parked channels belong to the PC, in its start options, on Settings' General
  tab (C16): 0, 1, 2, 3 or 5 s, the same both ways, at one pace (a turn half way takes half the time); parked as
  "channel=level" in Lunet's numbers 1 to 8192, set last on the output, the level above the fader yellow on the
  PC's page. A skipped or restored step keeps the playing step in place (C6); a change of tempo leaves the
  sequence that learns alone (C7); a cue number takes 0 to 9 only (C10); a run of fine channels pairs with the
  channels right before it in order, PTFF pan then tilt, PTF still the tilt (C11).
- **A time for pan and tilt in a cue (C15), decided here:** a column Pan/tilt (s) after Down on the Stack view;
  empty, the heads jump at GO as before. It moves the pans and tilts the cue gives (a release: those of the cue it
  takes down), from where they point at GO, in 16 bits, under the effects; the light keeps the up time, and the
  wait still counts from the end of the up time. Pause holds the heads; Next, Back and a jump of a sound glide
  nothing. Not on a cue of an effect or a sound, nor on a step of a sequence. A new cue made after one copies its
  time, as it copies the others. Moving heads while their light is out ("move in black") is not built.
- **The way back into a show and the files (F4, F6, F7, F8, F12), decided here:** Continue keeps what presets gave
  live, fades on their way, paused, cut and learned sequences; it leaves out heads gliding, Black out on its way, a
  begin on the next beat (it begins at once), the held keys and Learn of the stack (a rehearsal). An unchanged kept
  show is written once a minute while nothing moves, not never: the time it was kept tells a restarted box. What the
  start could not bring back is said in a notice at the foot of every page that comes in, for the whole run. Save names the
  sound files it went without in a longer notice.
- **Listening in the network (S15's last part, the owner's "Build, test on test desk"), decided here:** only while LAN
  is lit, at the address chosen for LAN or at all of the PC's; this PC's own always. The setting is now "Listen" in
  appsettings.json; "Urls" of before still works.
- **F14, decided here:** the Load list opens a ZIP again only when it changed. The backups keep one ZIP each, with its
  sound files, as the owner chose: keeping each sound once beside them would make a backup depend on that folder
  (Import needs the files in the ZIP). The owner's word (batch 9): "Keep as they are but display all the zip
  project/files with the size and size in total. Maybe like accordion with information about total size and number
  of backups and when open the accordion, display all backups with file size... and the datetimes as well... maybe
  with a simple delete button and simple modal for confirmation."
- **The console's Stage by touch (W8), the owner's word:** "simple click will add it and clicking outside of the light
  but still in that view will unlick it and like this it will work on pc, mobile and tablet". Built: a click adds a
  light, a click beside the lights clears them all. Decided here: a click on a chosen light takes it out (as a group
  key takes its lights out when all are chosen), a frame adds, and Ctrl is no longer needed.
- **The console's keys on a phone (X2), the owner's word:** "Keep the top menu as it is now. I have a different
  solution in the future for that. About the top buttons on the CONSOLE page. Well, the title should be on top left
  and the buttons should be under it in a row, the left ones and under that from right side, the right ones." The top
  bar stays; on a phone the console's title is on top, its page keys under it, Clear, Groups, Presets and Edit under
  those at the right.
- **Keyboard letters (PG12), the owner's word:** "Keep US letters". The Keyboard tab says the letters are those of a US
  keyboard, so on a Slovak or German one Ctrl + Z is the key printed Y.
- **The plan's beam (W12), decided here:** the sketch turns as the 3D view turns the head: by how it hangs, its angle
  on the plan and its pan range, so a head standing turns the other way round than one hanging, as real heads do. It
  still gets longer the more the head tilts (the sketch's own rule), and points where the light faces with the pan in
  the middle. A sound file on its way can be stopped (Stop), and the view names it with its size; a bar of how far it
  is was not built, as the browser's fetch tells nothing of it.
- **The views fetched ahead (PG11), decided here:** every view is fetched once the page has started (a phone on weak
  Wi-Fi waited at the first press of a view in a show), and one that cannot be fetched says so at the foot.
- **Budgets of the build (P4), decided here:** the first download may be 800 kB before a warning and 1.2 MB before an
  error, a component's style 6 kB and 10 kB (the build was past the old ones).
- **The text of a cue (V8), decided here:** the Notes cell of a cue on the Stack view is the field for it (no new
  column: the table is full at 1366), with the note of what the cue plays in it while it is empty; a text shows in
  the note's place on Main's stack and the Stage view's stack, and on the cue sheet under Called on (the Note
  column keeps the note). It can be changed while the stack is live, as Disabled and At can. At most 200
  characters, one line. A step of a sequence has none. File version 28.
- **A slow link (PG14), decided here:** the top bar says "Slow 340 ms" in the place of the version once the middle of
  the desk's last three answers takes 200 ms or more, and goes under 150 ms: in the version's place, so that nothing
  on the page moves under a finger when it comes and goes. The page can be put on a tablet's home screen (a
  manifest, the icon's 256-pixel picture); on Android a page without https still opens in the browser.
- **Two windows of one browser (PG7), decided here:** each takes what the other writes, and the browser keeps only
  what differs from the usual settings: a device whose choice equals the usual one now follows a later change of it.
- **The effect editor (W7), decided here:** an effect goes out as a sound does, at once and then the newest every
  60 ms; the preview asks at once and then every 100 ms while it changes.
- **A step of a sequence (V7), decided here:** named by its number ("2.1"), which stays with it while others come and
  go, in place of an id of its own (the file and the releases go by places and numbers already); a field or ✕ sends
  that step alone, and a running sequence goes on with the step that plays in its place; taking out the step that
  plays starts the sequence again. Changing how it is played (once, round, random) still stores it whole.
- **The page's work per message (PG9), decided here:** who holds what is worked out when the faders, looks,
  sequences or the plan change; a list that comes out the same is kept; a crossfade sends its lit channels only.
- **Accessibility (P1), decided here:** a key's name holds what it prints, first where it can ("Channels 1-32 (U1)",
  "Black out", "Add cue", "Del: delete memory", "00:45:00 Countdown, ..."); the half-lit lettering is 55 % of the
  key's color (was 62 %: a blue key read at 4.17 to 1), a full cell of the Memories table at most 52 % green (was
  60 %), CLIP and "Audience" without their dimming; the Memories table can be reached by the keyboard. axe-core is a
  package for development only (MPL-2.0, not in Lunet.exe); the page's test runs it in jsdom, the script on the test
  desk runs all of it.
- **The backups list (F14, the owner's word above), decided here:** under Back up now, "In the folder: N backups of
  M projects, size"; a line per project (count, size), the newest project first, opening to each backup's date,
  time and size with Delete, which asks in the confirm window and deletes only a backup's file. On the PC only.
- **The monitor of an output (X3), decided here:** Monitor under the state of an output on the Outputs tab, one open
  at a time, under its lines: for each port the universe, how often it sent (or how long ago) and a grid of its 512
  levels; for a dmxbox, what the desk sent it (the box frames the DMX itself). The page asks four times a second
  while it is open.
- **Invert and Swap of a head (X5), decided here:** three ticks under the Home on Patch; applied on the way out, after
  the limits, so the faders, effects, presets, pad, Home and limits keep the desk's own pan and tilt; Swap comes
  before the inversions, which are of the head's own channels. The plan and 3D show the head as it really points.
- **A curve for a channel (X6), decided here:** in a channel's choices on Patch, "On the way out": As it is, Switch
  (off below half, full from half), or Floor (5 % at first, 1 to 50 %), which stays at 0 and in Black out (a filament
  lamp kept warm). After the turns, before parked channels. Both are file version 29.
- **A programmer's comforts (V9), decided here:** With (a box after Go) acts as Add and brings the cue on the GO of
  the cue before; Back goes to before the group; no At with it. Update works while the stack is live (an exception
  to the lock, as Disabled, At and the cue text are: it is a tool of the run-through) and takes the channel faders
  above zero into the memory of the latest memory cue on, then puts them at zero. ⧉ copies a cue right after it.
  A press on a cue's grip chooses it: a time typed in a chosen cue goes to all chosen. Go to cue… is a window with
  its own shortcut, on any view. Del of a memory empties it as ever and then says which cues and sequences play it
  (a notice with Undo, not a question first); the independent keys are left out of it.
- **Numbers, the console on a phone, the cost of drawing (V10, W9, W11), decided here:** every number of the page
  is typed in a text field (a comma is a point; ↑ and ↓ step it by its step within its limits); a level a person
  types takes 0 to 255 or a per cent with % (50% is 128), in a cell of the Memories table, a step's value and a
  channel's Level, and a value that is no number is put back as before. On a phone the console has a dotted strip
  28 pixels wide at the right edge of its controls, drawn over the controls that pass under it while the grid
  scrolls sideways (the grid keeps a column for it at its end); a sideways drag past the first or the last column
  stays in the grid, so the browser does not go back a page. The 3D view draws one pixel for one in the
  small-screen layout (a tablet too, a little softer), up to 2 on a PC; the room, trusses and stands are kept while
  only the light changes; the effect preview draws when its moment looks other; the Stage view's plan is sized by a
  watcher of sizes. The console's Stage keeps its size container: it changes its look twice a second only.
- **A programmer's tools of the tables (V12), decided here:** the Memories table chooses a range of channels in their
  order (as text is chosen), not a rectangle of cells, as the rows change with the window; Enter in the fields gives
  the keyboard back to the same cell (it does not move on); Delete and Backspace put the cell or the range at 0; a
  drag chooses cells, so it selects no text (Ctrl + C copies the levels, a line a row). While the stack is live the
  table keeps only the keys that move, so Backspace stays Back. On Main, Ctrl and a click choose channel faders and a
  chosen one moved puts them all at its level (not each by as much: "set together"); a touch screen without a
  keyboard has no way to choose them yet. A sequence's block edge drags the wait in tenths, at the scale the drag
  began with.
- **The console's Edit and a button from the stage (W14, as the owner picked it: "Edit: move and copy", "Button from
  the stage"; not the master of all effects, colors by name, nor the sound comforts), decided here:** Ctrl or Shift
  and a click choose several controls; they move, copy, go to another page and are deleted together, as they lie to
  each other, where all have room (on another page where they stood first); a moved control takes its page along to be
  shown, a copied one leaves the page as it is. A copied page comes right after it, named "… copy". Button from stage
  keeps the look on stage (faders, memories, stack, sequences, attributes and presets; no effects, no master or Black
  out, no SOLO) in the first free memory as "Stage look N", and adds a button (toggle) that plays it, one step of
  Undo for both.
- **The desk's word on the attributes (PG13), decided here:** the playback carries the attribute channels memories hold
  with their levels; the page shows them, and keeps its own copy of the rule only for what the desk cannot have told
  yet (its own move in the last 400 ms, or any fader, look, sequence or plan change since the last word, as the desk
  sends no playback while nothing moves). The rest of the page's copy of the desk's rules (solo, the output, limits,
  curves) stays as it is: they change nothing a memory holds.
- **The boxes' own settings and their firmware 3.3 (H6 and batch 10, the owner's word: "Setting + watchdog"),
  decided here:** the settings live in the box (Outputs tab, Box under a box's state), not in the project: hold
  (at first), dark or the box's preset 1 after 10 s at first; the preset is filled by Store the look now; a box
  without a PC at power-up plays it after those seconds. A word from the desk is any DX message or Art-Net levels, not
  an ArtPoll. The watchdog: 4 s. The box's USB serial number and Ethernet addresses come from its chip; the PIC32 box
  keeps them from its switch, as its chip has no number of its own. The first box 0 keeps its old firmware on the
  box: its fixes are built, flashing them is the owner's.
- **Being seen and found out (O12, O18, H8), decided here:** the desk answers ArtPoll only while its Art-Net socket is
  open (it has Art-Net to send or listens to timecode), as "Lunet", a controller without ports; sACN universe
  discovery only for the universes it multicasts. A box's answer time is in its Monitor, not on its line (it changes on
  every ping); its last failure is on its line. The notes of the adapters (two boxes at one number, a box's cable
  without an address) are asked every few seconds while the Outputs tab is open. The RDM tab gives a silent box about a
  second; a light's "wait" is followed by its queued message, and a change it never confirms is an error.
- **Earlier versions (F13), decided here:** the last three versions of each project, in "Earlier versions" beside its
  file (the review's own suggestion), set aside as the new file takes their place; the Earlier tab of Load brings one
  back as its project, not saved, so that Save makes it the project again.
- **The stores of the PC (F9, F10), decided here:** a new sound file must leave 1 GB of the disk free; Clear unused
  (Settings, Sound, on the PC) keeps what the open project and its undo steps name, nothing else, as saved projects
  carry their own files. Newer light lists that lost a tenth or more of a library's lights are refused; Built-in
  lists on the Patch view goes back to those Lunet carries.
- **Costs that grow with the show (C8), decided here:** the clock's playback carries only the effects and sounds
  that changed, whole once a second (every 30th round) so a page that missed one has it then; the channel faders
  of a round go in one message when more than one moved; a level from the Memories table goes alone, not as the
  whole desk; undo shares the looks that did not change.
- **Inputs from other consoles (O17, the review's own way: "an input per universe from Art-Net or sACN, highest wins
  with the desk's own output"); the owner's word 2026-12-22: Black out takes them down too, and any sender counts:**
  an input comes as a Port-Address or an sACN universe and goes into a universe of the project; 16 at most. Highest
  wins on every channel, attributes too; the light of an input goes through the master, Black out (and the box's
  button), the light coming back after a restart and the fade as Lunet ends, as the desk's own does, so Black out
  always makes the stage dark; attributes come as they are; a shutter Black out closes stays closed; a parked channel
  stays parked; the desk's rules of its own lights (limits, tops, turns, curves) do not apply to another console's
  light. Any device that sends to an input's address counts, LAN lit or not, as at a node; the line shows who; Allow
  on the LAN tab lets sACN's 5568 in too. A sender quiet for 2.5 s (sACN, E1.31's own time) or 4 s (Art-Net) is let go
  and its light with it, not held; of several sACN senders the highest priority counts. Record, Update, a button from
  the stage and the pages' views (Main, Stage, 3D) show and take the desk's own light only; a glide and a timed preset
  start from the desk's own output (before turns, curves and inputs); the Monitor of an output shows the mix. The
  desk's own sACN (by its CID) and Art-Net from this PC to a Port-Address the project sends are not taken in. They are
  the rig's, as the outputs: New keeps them, they change while live, Export and Import carry them in the outputs part;
  the file says version 30. A new input takes the first free address of its kind and the first universe no input goes
  into; its address and universe change on its line; on a phone each input is a block of four lines.

- **The page's tools (T3; the owner's word 2026-12-23: "You may update angular to 22.3 and fix the security warnings and
  critical concerns"):** Angular 22.3.4 (`ng update @angular/core`, its build tool 22.3.2 with Vite 8.3.8),
  angular-eslint 22.9.0 and typescript-eslint 8.77.0 (still an exact pin); `npm audit` finds nothing. Before, `npm
  audit fix` had taken 14 advisories to 10: the 2 critical ones of Vite's development server needed Angular 22.3 for
  every `@angular` package together, the 8 of minimatch the newer typescript-eslint.
- **A guide of the Stage in 3D (the owner's word, 2026-12-22: "Guide gets a 3D picture too"):** the guide window shows it
  while the Stage shows 3D (a light chosen on the plan first, its name over it in 3D, its faders at the right); the
  plan's guide stays as it was. The README's screenshots made again in this round: the Stage in 3D, the Stack, Main on
  a phone (its titles on top) and the Outputs tab.
- **H1 and the last part of H9 (the owner's word, 2026-12-22):** a soft start on the OUT of boxes 3 and 4 and a 1 MΩ
  resistor between the two grounds are not drawn into boxes 0 to 4; they belong to the next design of a box. The
  clock (T5): a 1 ms timer of Windows while something moves, still 30 ticks a second.

- **Example 9, the presets and the beat (the owner's words, 2026-12-23):** presets stay ("okay then, keep presets and
  add light up the buttons", after asking whether effects alone would do; a box "on the chosen lights" for the
  buttons of effects was offered and not taken), and the buttons of colors and positions light as those of effects.
  "Music sets the beat too": while RATE is lit, the beats of the music put the effects on the beat as the taps of
  TEMPO do. Example 9 got Beat flash (a masking pulse on the beat, given as a preset), its rig in 3D ("create a 3D
  scene for that example as well"), and the 3D view an Ambient key ("ambient light on top right as an option").
  Their reports fixed: Circle drawn in the corner of the map (the heads' Home was 0 and 0, from before homes: they
  rest at pan 50 and tilt 78 now); beats skipped on the plan at 158 BPM (a held look ends on time now, not at the
  next message); the console's Stage flashing only by chance (it showed colors twice a second; now as the plan does).
  "Draw the shape smooth": the map of the Effects view draws a head's path as the effect makes it, to 16 bits, also
  for 8-bit heads, whose whole steps rippled every shape; what the lights get stays as it was.
- **Decided here for that (2026-12-23):** a hand that changes what a color or a position gave a light lets go of
  that preset's lamp, but its dimmer and shutter (D, S) do not count, so dimming keeps it; Stop and Release never
  light. Ambient raises the room's light to 0.3 and each device keeps it. Example 9's rig: a stage 1 m high, the back
  truss on towers and the front truss on chains over the hall, both at 4.5 m; the heads standing on the deck, the
  bars on it tilted 25° up, the blinders on upright trusses beside the stage, the house light at 5 m over the hall.
  Its positions aimed at spots of that rig, a place for each head (Singer, Drums, Audience high over the hall,
  Stage left and right; the memories Crossed and Wide; Floor 60 cm in front of each head, as steep as the 95 % limit
  lets it, since a beam that grazes the deck lit the hall beyond it); Center stays straight up; the parts of songs
  that point as a position does aimed with it. Its notes no longer say the tilt limits keep beams out of the eyes,
  which in 3D they do not. Beat flash is a quarter of the beat. The console's Stage holds every light's color, not
  only those in effects, so a fast sequence flashes no more than 3 times a second there either.

## 2026-12-23: box 5

- **Box 5, boxes 1 to 4 archived (the owner's words):** "Put boxes 1, 2, 3 and 4 into the archive and create the box 5
  as we were talked about earlier", after their plan of 2026-12-22: "Box 5 will be the next idea and most likely the
  final candidate with Waveshare RP2040-Plus instead of pico and I will not have midi in and out support on the
  dmxbox only dmx in, dmx out, usb-c for power supply, usb-c for connecting with pc and usb-c for connecting with
  other dmxbox so no more two versions of firmware but only one". Their answers for it: the module's USB by a "Short
  cable inside", with a "Plug pigtail to a header"; "All by hand"; the case "Printed only"; the USB-C sockets panel
  sockets on cables with 6-pin JST PH plugs, wired to the board, and so a hub chip of its own: "the fe1.1s with
  ssop-28 could be a good alternative"; "THVD2410, SOIC-8"; OUT a "Panel socket without resistors"; H9's 1 MΩ on
  "box 5".
- **Decided here for that (2026-12-23):** the board 130 × 90 mm: the JST headers of the panel sockets and the module's
  cable along the front edge, the module in socket strips along one side, the box-number switch at the other, the DMX
  side right of the gap with DMX OUT and DMX IN at the back edge. The hub's port 1 to OUT, port 2 to the module, 3 and
  4 free; it watches IN's 5 V and says it is self-powered while a charger is on POWER. H1 as a gate resistor and
  capacitor (22 kΩ, 100 nF: OUT rises in about 3 ms), not a load switch with a limit. Through-hole where there is a
  part: a 1N5822 for POWER, a 2N7000, axial resistors, ceramic and electrolytic capacitors with leads, an HC-49/S
  crystal; the three P-channel transistors stay AO3401A in SOT-23, as box 4's (no small through-hole one passes the 1 to 2 A of
  a chain with only 5 V on its gate). The
  module's 3.3 V feeds the board; the supply is read on GPIO 29 through the module's own divider. The cables' pins:
  1 5 V, 2 GND, 3 D−, 4 D+, 5 CC1, 6 CC2, by the wires' usual colors (checked by hand, BOM.md says how to move a
  contact). The case 95 × 194 × 36 mm: the board 24 mm behind the front wall for a straight plug in the module;
  three 12.4 mm round holes in the front wall (IN, POWER, OUT from the left, each before its header; IN's label "IN/PC"
  at the owner's word), the XLRs in the
  back wall behind J4 and J8. The firmware takes the SDK's board file of the 4 MB RP2040-Plus; a box is put into its
  boot loader by the module's BOOT button. The router gets 0.01 mm more clearance than the rules (a track passed a
  pad of the module 0.002 mm too near). Box 1's archived firmware had its paths put right, so it still builds and its
  line test passes. MANUAL no longer speaks of a dmxbox with MIDI sockets; the simulator and the tool's help say
  dmxbox 5. Box 5's part names that lay over other parts' outlines (23) are moved beside their parts by the board
  script; box 0's 10 stay as they are until it is placed again.
- **The drawings (the owner's report, 2026-12-23: "the schematics are over the bottom right panel and somewhere the
  text go behind the screen"):** the board drawings of box 5 at 1.2 : 1 (at 1.5 the board covered the title block),
  with the board's title block filled in; the title sheet's title shortened to fit; the note "Made by ..." in two
  lines on every sheet; the schematic's own check made stricter (see hardware.md), and box 5's sheets laid out
  again until it passed: J1 to J3's names beside them, J5 drawn as a 2 x 2 connector with 5 V and GND on one side,
  longer wires before five boxed labels, the LED, C30, C35, R25, R27 and R29 moved a little. Box 0's schematic had
  the same LED and C30 flaws and was made again with the same moves; its board drawings were not.

## 2026-12-24: the second review's fixes

The owner asked for what "should be done as soon as possible" to be picked from the second review and fixed: 60 findings.
What the fixes left open was decided here:

- **Cues:** in a crossfade each light goes in the time of what brings it up or held it, not all in one. Cues that go With
  one another are one change of the light. A second GO within a quarter of a second is a double press also after a cue
  without times; while Learn blinks every press counts. Update takes only faders the hand put up. Undo and Redo work while
  the stack is live for what was changed while it was; other steps wait until it is off, and the keys say so; undoing
  Update brings its faders back up. A cue with a moment of a sound takes no With, and its box goes back.
- **Put it back** brings back what Clear took and nothing else: the master, Black out, the volume, the rate, PULSE and the
  clocks stay, a stack switched off meanwhile stays off; after a second Clear still what the first one took.
- **Heads:** a release with a time for pan and tilt lets go of where they point at once, so that they glide; Next, Back and
  a cue without that time end a glide; Stack off lets a paused one go on. Another console points a head that only rests
  at its home here. A Release preset in a time goes through the master and Black out, wheels and shutters at once; a color
  in a time starts from the color an effect shows.
- **Files and the disk:** Save, a backup and an export leave 100 MB free (1 GB stays for what comes in). A failure of the
  autosave or of the kept show is said on every page, once for each reason. A damaged sound in a ZIP is left out and
  named. Import takes a project of up to 16 MB of text (8 before). The log takes ten refused requests a minute and 50 MB
  a day. A number over 9,999,999 in another console's file makes a line that is not read.
- **Boxes and inputs:** a spare box takes the universes of a missing one until it is back. An Art-Net sender counts as gone
  after 10 s (4 before). A box's cable is told by the boxes' range, the PC at .2 and no router.
- **Pages:** a page notices a lost desk after 10 s; another device than the PC then says that it does not reach the desk,
  and nothing of a restart. A flash or a solo held by a device that drops out is let go within about 15 s, unless another
  hand moved that fader since. A press that is a shortcut works nothing else, but for Backspace in Edit of the Stage
  view. Edit of the console and of the Stage stays off after a scene. Curves go with what a channel does when a light gets
  other channels; those without such a channel are gone and named. A solo of a channel on the console moves no fader, as
  on Main. A sound file goes to the sound it was chosen for, or is left out. The cue sheet names the cue a cue goes with
  and has – for a wait that does not count.
- **Box 5's board** (not built yet): R51, 1 kΩ from POWER's 5 V to ground, takes D1's leak, 5 mA more from a charger.
  The hub always says it has a supply of its own (R48 to 3.3 V, R49 gone), also when it lives off the PC: only so
  Windows takes a second box behind the first; each box then says 100 mA for itself, and nothing in USB knows what a
  chain draws, so POWER is for chains, as before. Static: USBLC6-2SC6 at IN and OUT (SOT-23-6, by hand), SA5.0A at
  POWER. The hub is turned by 90° and J1 to J3 stand with pin 1 at the bottom, so that D+ and D− run side by side
  without crossing; both pairs are laid by hand, and so is the main way of the 5 V, 1 to 1.5 mm wide.
- **Firmware 3.4** (not tried on a real box yet): a break on DMX IN counts from 81 µs, a frame with a broken byte is
  dropped and logged; the look a box goes to when Lunet is quiet lets go of Art-Net as well; the DMX direction pin drives
  12 mA.

## Waiting for the owner

Offered or half done, each waiting for their word; ask before building.

- Effects 2, step 5.0: the tempo from a MIDI clock as an option of Sound to light (approved, not started).
- Effects on the beat are on trial: their verdict.
- Whether the Line shape of a movement goes, now that Pan swing and Line were told apart (Line at 0° is a pan
  swing, at 90° a tilt swing; any angle between): no word yet, so it stays.
- Pan and tilt from the middle (±50 %) also on the console's pad and the Fixtures view, or only on the Effects view.
- Whether Windows' Open window of the Load window takes the keys at once (only their screen can show it).
- The Patch view's last step: lights found over RDM added with one press, and a new address sent to a light over RDM.
- A hang timeout for the release workflow's tests (the Linux tests hung once).
- Sound to light setting the beat count of effects on the beat (offered as an option).
- A hint for memories hidden above the number a device shows (after the import of a big show).
- Renaming the SETTINGS heading of a light's panel (it is not the Settings view), for example "Modes and presets".
- Each device remembering its chosen universe across a reload of the page.
- Open on 2026-12-03 and not looked at since: whether SAVE stores what the faders show; a crossfade that holds;
  black in color effects; names of lights cut at the edge of the plan.
