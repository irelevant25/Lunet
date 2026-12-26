import { type EffectLevels, type EffectPlayback, MAX_EFFECTS } from '../effects/effects';
import { type ListenView, MAX_SOUNDS, type SoundPlayback } from '../sounds/sounds';
import type { SoundTime } from './hub-contract';

export type { SoundTime };

/**
 * Sizes of the desk. A universe is the 512 channels one DMX cable carries; a project has 1 to 16
 * of them (Settings). The desk has 512 memories; a device shows as many as its Settings say (128 at first). Inside, its channels are numbered on through all of them: universe 2 starts
 * at channel 513. The page writes every channel 1 to 512 in its universe, "113 (U2)" (universes.ts).
 */
export const UNIVERSE_SIZE = 512;
export const MAX_UNIVERSES = 16;
export const MAX_CHANNELS = UNIVERSE_SIZE * MAX_UNIVERSES;
export const MEMORY_COUNT = 512;
export const MAX_LEVEL = 255;
/**
 * The independent keys the desk keeps: 32 that each switch a channel, 32 that each switch a
 * memory's fader, between zero and full. Settings says how many of each the page shows.
 */
export const CHANNEL_INDEPENDENT_COUNT = 32;
export const MEMORY_INDEPENDENT_COUNT = 32;

/** How many faders stand in one row: 32 on a wide window, 16 on a narrower one. */
export const STRIPS_PER_ROW_WIDE = 32;
export const STRIPS_PER_ROW_MEDIUM = 16;
/** On a phone a row is shown as lines of this many. The same number is "--line" in styles.css. */
export const STRIPS_PER_LINE_PHONE = 8;

/*
 * The limits of the window sizes, in pixels of the page (at a zoom of 120 % a window of 1440
 * pixels holds 1200). They stand only here: the page marks <html> with the classes "medium",
 * "narrow", "mobile" and "phone" (see desk-store.ts), and the style sheets go by those classes.
 */
/** Narrower than this is "medium": 16 faders in a row instead of 32, and twice as many page keys. */
export const MEDIUM_BELOW_PX = 1850;
/**
 * Narrower than this is "narrow": the top bar takes two lines, the links to the views under the
 * name, the keys and the project, which no longer fit beside them. At 1366 pixels, a usual laptop,
 * the eleven links, in smaller letters there (top-bar.css), still leave the project's name its room
 * in one line.
 */
export const NARROW_BELOW_PX = 1366;
/**
 * Narrower or lower than this is "mobile": the sections stand under each other, the page keys
 * lie under the section titles, and the page scrolls.
 */
export const MOBILE_BELOW_WIDTH_PX = 1200;
export const MOBILE_BELOW_HEIGHT_PX = 600;
/** Narrower than this is "phone": a row of 16 faders breaks into two lines of 8, and the top bar into three lines. */
export const PHONE_BELOW_PX = 800;

/** The numbers of one row of faders, for example 33, 34, ... 64. */
export function stripNumbers(first: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => first + index);
}

/** The first number of the page that holds `number`, when a page holds `perPage` of them. */
export function pageStart(number: number, perPage: number): number {
  return Math.floor((number - 1) / perPage) * perPage + 1;
}

/** Everything the desk holds, as the backend sends it. Lists start at 0: index = number - 1. */
export interface DeskState {
  /** How many universes the project has, 1 to 8: the lists of the channels hold 512 for each. Missing from an older desk program: 1. */
  universes?: number;
  /** Which project is open, as a number: one more with every project that is opened. Notes go back with it. */
  projectNumber?: number;
  /** Level of each channel fader, 0 to 255. */
  channels: number[];
  /** Level of each memory fader, 0 to 255. */
  memoryLevels: number[];
  /** Whether each memory holds something: a look or a sequence. */
  memoryStored: boolean[];
  /** Whether what a memory holds is a sequence. Missing from a desk program that knows no sequences. */
  memorySequence?: boolean[];
  /** The note under each channel fader; an empty text means none. */
  channelNotes: string[];
  /** The note under each memory fader. */
  memoryNotes: string[];
  /** The channel each channel key of the independents switches. */
  independents: number[];
  /** The memory each memory key of the independents switches. Missing from a desk program from before those keys. */
  memoryIndependents?: number[];
  master: number;
  blackout: boolean;
  /**
   * The tempo of the rate, 30 to 300 beats per minute: while RATE is lit every sequence takes one
   * step per beat. Missing from an older desk program.
   */
  bpm?: number;
  /** True while the rate counts (RATE lit). */
  rateOn?: boolean;
  /** The keys held for a solo now, on any page. An older desk program leaves it out. */
  solo?: SoloState;
  /**
   * For each channel fader, when it last took its channel, on a count that grows (0: never): an
   * attribute of a light, such as a pan, comes from the fader that took it last. An older desk
   * program leaves it out.
   */
  channelClaims?: number[];
  /** For each memory fader, when it last left zero and took the lights its memory holds, on the same count. */
  memoryClaims?: number[];
  /** The effect each effect key of the independents starts and stops. Missing from a desk program from before effects. */
  effectIndependents?: number[];
  /** The sound each sound key of the independents starts and stops. Missing from an older desk program. */
  soundIndependents?: number[];
  /** The playbacks of the effects (of every effect the project has, and of any other whose fader is up). */
  effects?: EffectPlayback[];
  /** The playbacks of the sounds. Missing from a desk program from before sounds. */
  sounds?: SoundPlayback[];
  /** The volume of all sounds, -100 dB to 0 dB, and MUTE. */
  soundDecibels?: number;
  soundMute?: boolean;
  /** PULSE: on or off, and its level, 0 to 100 per cent (missing from an older desk program: off, 50). */
  pulseOn?: boolean;
  pulseLevel?: number;
  /** What PULSE hears: '' the PC's default recording device (missing from an older desk program: that). */
  pulseInput?: string;
  /** The effects given live to lights chosen on the console (missing from an older desk program: none). */
  liveEffects?: readonly { readonly effect: number; readonly lights: readonly number[] }[];
  /** The presets of colors and positions that hold lights (missing from an older desk program: none). */
  givenPresets?: readonly { readonly preset: number; readonly lights: readonly number[] }[];
}

/** A key of a channel or a memory held for a solo. */
export interface SoloKey {
  target: StepTarget;
  number: number;
}

/**
 * The keys held for a solo now, on any page: with SOLO UP only their faders shine, at full, and
 * every other light is dark; with SOLO DOWN their faders give nothing, and the rest stays.
 */
export interface SoloState {
  up: SoloKey[];
  down: SoloKey[];
}

export const NO_SOLO: SoloState = { up: [], down: [] };

/** The autosave of the desk program: whether it keeps the work that is not saved, and how often. */
export interface AutosaveOptions {
  on: boolean;
  /** 5, 30, 60 or 300 seconds. */
  seconds: number;
}

/** What the desk program does as it starts (Settings, on the PC only): StartOptions in the desk program. */
export interface StartOptions {
  /** The project that was open last opens at the start (when no autosave brings work back). */
  readonly openLastProject: boolean;
  /** After a crash in a show: "ask" (the pages ask, the lights keep their look meanwhile), "continue" by itself, or start "clean". */
  readonly afterCrash: 'ask' | 'continue' | 'clean';
  /** Seconds the sounds take to come back in when the show continues (0: at once), or -1: they stay off. */
  readonly soundFade: number;
  /**
   * What the lights do when Lunet ends as it should (Settings, Outputs): 0 holds the last look; 1, 2, 3 or 5 fades
   * the light out in so many seconds, and then the outputs end. Missing from a desk program older than the page.
   */
  readonly exitFade?: number;
  /** Seconds Black out takes to go dark and to come back (0: at once). Missing from a desk program older than the page. */
  readonly blackoutFade?: number;
  /** The channels parked at a level of their own, as "12=150, 13=255"; empty for none. */
  readonly parked?: string;
}

/** The show the desk program kept when it stopped in the middle of it, while it waits for a page to choose. */
export interface RecoveryView {
  readonly project: string;
  /** The cue the stack stood at, "22.0"; null while it was off. */
  readonly cue: string | null;
  /** When it was kept, "2026-11-30T21:43:12+01:00". */
  readonly kept: string;
  /** Why it cannot continue (its project cannot be opened); null while it can. */
  readonly problem: string | null;
}

/**
 * A light of the rig: a fixture on the channels from its address (the Patch view puts it there),
 * standing at its places on the stage plan. Its channels are one letter each, from its address on:
 * D dimmer, R red, G green, B blue, W white, A amber, U ultraviolet; any other letter is a channel
 * that gives no light (P pan, T tilt, S strobe, a mode). See stage-lights.ts.
 */
export interface StageLight {
  /** Its number while the plan is edited; no other light of the plan has it. */
  id: number;
  name: string;
  /** Its first channel, 1 to 4096; all its channels are in one universe. */
  address: number;
  /** One letter per channel, like "DRGB" or "RGBRGBRGBRGB" (four cells). */
  channels: string;
  /** The color of a light without color channels (a gel), like "#ff2000"; null: warm white. */
  color: string | null;
  /**
   * Where it stands on the plan: one place for most lights; none for a light that is patched but
   * not on the plan; several for lamps on its channels that always do the same, like two pars on
   * one dimmer. Effects that go across the stage take it to be at its first place.
   */
  places: StagePlace[];
  /** The kind of light from the fixture library it is, by its id in the plan's types; null (or missing) for one of letters. */
  type?: number | null;
  /** The most it gives, in per cent, 1 to 100 (missing: 100), like a hazer at most 60. */
  limit?: number;
  /**
   * Where its pan and its tilt may go, in per cent of their range (missing: 0 and 100): the desk program holds a
   * head between them, whatever moves it, so that its beam keeps away from where it must not shine.
   */
  panLow?: number;
  panHigh?: number;
  tiltLow?: number;
  tiltHigh?: number;
  /**
   * Where a moving head's pan and tilt rest, in per cent of their range (missing: 0, as every head did before
   * homes): while nothing gives them anything it points there, and a movement around where it points goes around
   * there. A head added on the Patch view rests in the middle, 50 and 50.
   */
  homePan?: number;
  homeTilt?: number;
  /**
   * The note under its key on the Fixtures page, two lines as the notes under the faders; empty
   * (or missing, from an older desk program) for none: then the page shows the name there, dimmed.
   */
  note?: string;
  /** Its color on the Patch view, its faders there and its frame on Memories and Main: 1 to 8 (see patch.ts); 0 or missing for the one its number gives. */
  mark?: number;
  /** How wide its beam opens in the 3D view, in degrees, 1 to 90; 0 or missing for as its kind usually is (see stage-3d). */
  beam?: number;
  /** How far a moving head's pan and tilt turn from end to end, in degrees; 0 or missing for 540 and 270, as most heads do. */
  panRange?: number;
  tiltRange?: number;
  /**
   * True for a moving head whose own pan channel turns the other way round on the way out, after the limits: heads
   * that hang facing each other, or one upside down, then move alike. The desk's own pan (the faders, effects, presets,
   * the pad, the home, the limits) stays as it is; the plan and 3D show the head as it really points. Missing: false.
   */
  panInvert?: boolean;
  /** True for a moving head whose own tilt channel turns the other way round, see panInvert. Missing: false. */
  tiltInvert?: boolean;
  /** True for a moving head whose pan gets the desk's tilt and the other way round, before the inversions. Missing: false. */
  swapPanTilt?: boolean;
  /** How some of its channels give their level: a switch, or a floor a filament lamp keeps; missing or empty for none. */
  curves?: ChannelCurve[];
}

/** The highest floor a channel can keep, in per cent (StageLight.MaxFloor of the desk program). */
export const MAX_FLOOR = 50;

/**
 * How a channel of a light gives its level on the way out: "switch" (0 below half, full from half on: a relay, a fan, a
 * motor), or "floor" (at least `percent`, also at 0 and in Black out: a filament lamp kept warm).
 */
export interface ChannelCurve {
  /** The channel of the light, from 1. */
  channel: number;
  /** "switch" or "floor". */
  kind: string;
  /** For a floor, 1 to MAX_FLOOR per cent; 0 or missing for a switch. */
  percent?: number;
}

/** A place of a light on the stage plan: where one of its lamps hangs, and how it is drawn there. */
export interface StagePlace {
  /** Where it hangs, in squares: across from the left edge of the stage, and from its back edge. */
  x: number;
  y: number;
  /** How it is turned, in degrees clockwise, 0 to 359. */
  angle: number;
  /** A circle (an ellipse when wider than deep) or a square (an oblong over several squares). */
  shape: LightShape;
  /** How big it is before it is turned, in whole squares, 1 to 32: across and from back to front. */
  width: number;
  depth: number;
  /**
   * How high its base is in the 3D view, in meters from the floor of the stage (-3 to 20: the floor of the hall in
   * front of a raised stage is lower); null or missing for a place not placed in 3D yet, which stands on the floor.
   */
  height?: number | null;
  /** How it hangs: under a truss (its top down), on its side, or upright (null or missing), as on the floor. */
  hang?: LightHang | null;
  /**
   * For a light whose beam does not move by itself (a PAR, a bar): how far up (+) or down (-) its beam points, in
   * degrees from level, toward where its angle turns it; null or missing for as the 3D view points it at first.
   */
  tilt?: number | null;
  /** True when it stands on a stand from the floor up to it, as the 3D view draws it. */
  stand?: boolean;
  /** The truss it is fixed to, by its id; null or missing for none. Moving the truss moves it too. */
  truss?: number | null;
}

export type LightShape = 'round' | 'square';

/** How a light hangs: upright on its base, hanging from it, or fixed by it to something at its side. */
export type LightHang = 'upright' | 'hanging' | 'sideways';

/** What holds a truss: chains from above, a tower at each end, the floor it lies on, or its own base as it stands upright. */
export type TrussSupport = 'chains' | 'towers' | 'floor' | 'upright';

/**
 * A truss of the rig, for the 3D view: a straight piece of box truss, its middle (the foot of an upright one) at x and
 * y squares from the stage's left and back edges, turned by its angle (0: across the stage).
 */
export interface Truss {
  id: number;
  name: string;
  x: number;
  y: number;
  angle: number;
  /** How long it is, in meters, 0.5 to 32 (how tall, for an upright one). */
  length: number;
  /** How high it is, in meters from the floor of the stage: its bottom (where lights hang under it), or the foot of an upright one. */
  height: number;
  support: TrussSupport;
}

/** How long the side of a square of the grid is, in meters: the 3D view draws the plan at this scale. */
export const SQUARE_METERS = 0.5;

/** How high a stage stands over the floor of the hall at first, and at most, in meters. */
export const DEFAULT_STAGE_HEIGHT = 0.6;
export const MAX_STAGE_HEIGHT = 3;

/** The lowest and the highest a light or a truss can be, in meters from the floor of the stage. */
export const MIN_HEIGHT = -MAX_STAGE_HEIGHT;
export const MAX_HEIGHT = 20;

/** The most trusses a plan can have, and the shortest and longest a truss can be, in meters. */
export const MAX_TRUSSES = 64;
export const TRUSS_MIN_LENGTH = 0.5;
export const TRUSS_MAX_LENGTH = 32;

/** The widest beam, in degrees, and the farthest a head's pan and tilt can turn from end to end. */
export const MAX_BEAM = 90;
export const MAX_PAN_RANGE = 720;
export const MAX_TILT_RANGE = 360;

/** The most places a light can have on the plan. */
export const LIGHT_MAX_PLACES = 64;

/** The biggest a light can be, across and from back to front, in squares. */
export const LIGHT_MAX_SIZE = 32;

/** A light without a limit goes to 100 per cent. */
export const NO_LIMIT = 100;

/**
 * A kind of light from the fixture library (the Open Fixture Library): a maker's model in one of
 * its modes, with what each channel does. The lights of this kind have its channels' codes as
 * their letters.
 */
export interface FixtureType {
  id: number;
  maker: string;
  model: string;
  mode: string;
  /**
   * Where it is in its library: "american-dj/inno-pocket-spot" in the Open Fixture Library,
   * "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf" in that of QLC+.
   */
  source: string;
  channels: FixtureChannel[];
}

/** A channel of a kind of light from the library. */
export interface FixtureChannel {
  /** What the library calls it, like "Pan" or "Color Wheel". */
  name: string;
  /** Its letter: D dimmer, R G B W A U colors, P pan, T tilt, F the fine part of another channel, S shutter or strobe, X anything else. */
  code: string;
  /** For the fine part of another channel (16 bits): that channel's index, 0 for the first; null otherwise. */
  fine?: number | null;
  /** What it does at its values, for a channel that does several things: wheel slots, a shutter, modes. */
  ranges?: FixtureRange[];
  /**
   * For a channel that gives light only up to a value and does other things above it (a dimmer whose brightness ends
   * at 136): that value. The desk program spreads the channel's whole way over 0 to it in what goes out.
   */
  top?: number | null;
}

/** What a channel does from one value to another, like "Red" on a color wheel. */
export interface FixtureRange {
  from: number;
  to: number;
  label: string;
  /** For a color of a wheel: its color, like "#ff0000". */
  color?: string | null;
}

/** A group of lights, with one fader on the Fixtures page that moves all of them. */
export interface LightGroup {
  id: number;
  name: string;
  /** The ids of its lights. */
  lights: number[];
  /** The note under its key on the Fixtures page, as a light has it; empty or missing for none. */
  note?: string;
}

/** The most groups and the most kinds of lights from the library a plan can have, and the longest group name. */
export const MAX_GROUPS = 64;
export const MAX_TYPES = 64;
export const GROUP_NAME_LENGTH = 24;

/** The stage plan of the project: the stage in squares of its grid, and the lights on it. */
export interface StagePlan {
  width: number;
  depth: number;
  lights: StageLight[];
  /** The picture under the plan, by a short name of its content; null without one. GetStagePicture gives it. */
  pictureId: string | null;
  /** How brightly the picture shows through, 0.1 to 1. */
  pictureOpacity: number;
  /** What the picture lies under: the stage, or the whole plan with the room around the stage. */
  pictureOver: 'stage' | 'plan';
  /** The kinds of lights from the library that lights of the plan are. Missing from an older desk program. */
  types: FixtureType[];
  /** The groups of lights. Missing from an older desk program. */
  groups: LightGroup[];
  /** How high the stage stands over the floor of the hall, in meters, 0 to 3, for the 3D view. Missing from an older desk program. */
  stageHeight: number;
  /** The trusses of the rig, for the 3D view. Missing from an older desk program. */
  trusses: Truss[];
}

/** The plan of a desk without one: a stage of 16 by 10 squares, no lights, no picture. */
export const EMPTY_STAGE: StagePlan = {
  width: 16,
  depth: 10,
  lights: [],
  pictureId: null,
  pictureOpacity: 0.6,
  pictureOver: 'stage',
  types: [],
  groups: [],
  stageHeight: DEFAULT_STAGE_HEIGHT,
  trusses: [],
};

/** The smallest and biggest stage, across and from back to front, in squares. */
export const STAGE_MIN_SIZE = 4;
export const STAGE_MAX_SIZE = 64;

/** Squares around the stage where lights can hang too: beside it, behind it, and in front of it over the audience. */
export const STAGE_SIDE_ROOM = 2;
export const STAGE_BACK_ROOM = 2;
export const STAGE_FRONT_ROOM = 4;

/** What the stored memories hold: for each stored memory, by its number, the level of every channel. */
export type MemoryLooks = Readonly<Record<number, readonly number[]>>;

/** A fader of the desk: of a channel or of a memory (solo keys, the independents). */
export type StepTarget = 'channel' | 'memory';

/**
 * What a step of a sequence or of the stack stands for: a fader, or a fixture or a group of
 * fixtures of the stage plan; "effect": a step that plays an effect (its number is the effect's;
 * in the stack it brings the effect's fader up); "sound": a step that plays a sound, likewise;
 * "release": a step that takes another step of the same stack or sequence down (its number names
 * that step: in the stack its id, in a sequence its number in the list).
 */
export type StepKind = StepTarget | 'fixture' | 'group' | 'release' | 'effect' | 'sound';

/** The longest time a step can have, in seconds. */
export const MAX_STEP_SECONDS = 999.9;
/** The most steps a sequence can have. */
export const MAX_SEQUENCE_STEPS = 99;

/**
 * One step of a sequence or of the stack: a channel, a memory, a fixture or a group, the value
 * it is brought to, and three times in seconds. `up` is its way from zero to the value, `wait`
 * how long it then stays, `down` its way back to zero when the next step takes over.
 */
export interface TimedStep {
  target: StepKind;
  /**
   * The channel (1 to 512 for each universe) or the memory (1 to 128); a fixture or a group by its
   * id in the stage plan; the effect or the sound (1 to 64); for a release the step it takes down, 0 for none:
   * in the stack that step's id, in a sequence its number in the list, from 1.
   */
  number: number;
  /** 0 to 255: for a fixture or a group, the intensity of its lights. A release has none. */
  value: number;
  up: number;
  wait: number;
  down: number;
  /** For a fixture or a group: the color its lights shine in, like "#ff2000"; missing or null for white. */
  color?: string | null;
  /**
   * Only for a step of a sequence: its number, like "2.1", as the stack numbers its cues; the steps stand in the
   * order of their numbers. Missing from a desk program of before: its place numbers it.
   */
  cue?: string | null;
  /** True for a step that comes up on top of what is on and takes nothing down. Missing means false. */
  add?: boolean;
  /**
   * Only for a step of a sound: true for one that plays on through the steps after it, with Add or
   * without, until the sound ends by itself or a release names the step (Stack off, Clear and the
   * fader of its sequence's memory at zero stop it too). Missing means false.
   */
  continue?: boolean;
  /**
   * True for a step that is skipped: the stack and the sequence pass over it, and it stays in the
   * list. It can be switched while the stack is live too; not the step that is on just then. Missing
   * means false.
   */
  disabled?: boolean;
  /**
   * Only for a cue of the stack or a step of a sequence that plays a sound: true for one whose sound plays
   * unheard, as ever but for what goes out. A cue of the stack can be switched while the stack is live too.
   * Missing means false.
   */
  muted?: boolean;
  /**
   * Only for a cue of the stack: the moment of a sound it comes at instead of GO. While the stack is
   * live, it goes to this cue when that sound plays and reaches the moment; GO still goes earlier, and
   * a jump in the sound takes the stack to the cue of that moment. Missing or null for none.
   */
  at?: SoundTime | null;
  /**
   * Only for a cue of the stack that gives light or releases a step: seconds for where its lights point (a pan, a tilt) to
   * glide there from where they point at GO, under the effects. Missing or null: they jump at GO, as every other
   * attribute does. A step of a sequence has none.
   */
  move?: number | null;
  /**
   * Only for a cue of the stack: a text of its own, what it is called on ("On Good night"), in one line of at most
   * CUE_TEXT_MAX characters. The stack shows it in place of the note of what the cue plays, and the cue sheet writes
   * it under Called on; it can be changed while the stack is live. Missing or null for none; a step of a sequence has
   * none.
   */
  text?: string | null;
  /**
   * Only for a cue of the stack: true for one that goes with the cue before it, on the same GO, on top of what is on
   * (as Add); Back goes to before the cue it goes with. Missing means false. A step of a sequence has none.
   */
  with?: boolean;
}

/** The most characters the text of a cue can have. */
export const CUE_TEXT_MAX = 200;

/** A sequence, stored in a memory: its steps run one after the other while the memory's fader is up. */
export interface Sequence {
  /** True: after the last step it starts again. False: it runs once and stays on the last step. */
  loop: boolean;
  steps: TimedStep[];
  /** True: in a loop, but every round plays the steps in a new random order. Missing means false. */
  random?: boolean;
  /** How fast it is played, 0.1 to 10: every time is divided by it. Missing means 1. */
  speed?: number;
}

/** How a new sequence is played until its owner says otherwise: in a loop. The backend starts one the same way. */
export const DEFAULT_LOOP = true;

/** The speed of a sequence: from a tenth to ten times, in steps of 0.05. */
export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;
export const SPEED_STEP = 0.05;

/** The sequences, by the number of the memory that holds each. */
export type Sequences = Readonly<Record<number, Sequence>>;

/** A step of the stack: it also has a name of its own and its number in the order, like "2.1". */
export interface StackStep extends TimedStep {
  id: number;
  cue: string;
}

/** The one stack of the project: its steps, in the order of their numbers. */
export interface StackState {
  steps: StackStep[];
}

/**
 * Where the stack stands. idle: no step is on. fading: the current step is on its way up.
 * waiting: it is up and the stack goes on by itself when its wait is over. holding: it is up
 * and the stack waits for Play.
 */
export type StackPhase = 'idle' | 'fading' | 'waiting' | 'holding';

export interface StackPlayback {
  currentId: number | null;
  /** The step Play goes to. After the last step that is the first one; null if there is no other step. */
  nextId: number | null;
  state: StackPhase;
  paused: boolean;
  /** Seconds left of the fade or of the wait; 0 otherwise. */
  remaining: number;
  /**
   * True while the stack is live: it runs, and nothing that is stored can be changed. Missing
   * from a desk program that knows no live switch.
   */
  live?: boolean;
  /**
   * The ids of the steps that are on, in the order they came: the current one and the steps
   * it came on top of (Add). Missing from a desk program that knows no Add.
   */
  on?: number[];
  /** True while GO learns the moments of sounds (Learn on the Stack view). Missing means false. */
  learning?: boolean;
}

/**
 * While the stack goes from one look to the next, the faders that take part give their light
 * through its crossfade, channel by channel, instead of the higher one winning: so a channel
 * that both looks hold goes straight from the one level to the other, without a dip.
 */
export interface StackCrossfade {
  /** The channel faders that take part. */
  channels: number[];
  /** The memory faders that take part. */
  memories: number[];
  /** What the crossfade gives right now: only the channels it lights; missing while it lights none. */
  lit?: ChannelLevels | null;
}

/** The levels of some channels: those that something lights, counted from 1 through the universes. */
export interface ChannelLevels {
  channels: number[];
  levels: number[];
}

/** What changes with time, as the backend reports it about 30 times a second while something runs. */
/** Attribute channels memories hold, by number from 1, with their levels and the memory that holds each. */
export interface HeldAttributes {
  readonly channels: readonly number[];
  readonly levels: readonly number[];
  readonly memories: readonly number[];
}

export interface Playback {
  /**
   * What the running sequences give right now (already scaled by their memory faders): only the
   * channels they light; missing while they light none. The store's sequenceLevels has every channel.
   */
  sequenceLevels?: ChannelLevels | null;
  /** For each memory whose sequence is running: the number of the step it played last, counted from 1. */
  sequenceSteps: Record<number, number>;
  /**
   * For each memory whose sequence is running: the steps that are on, counted from 1 (several with
   * steps that add). Missing from a desk program from before sequences could add.
   */
  sequenceOn?: Record<number, number[]>;
  /**
   * For each memory whose sequence is running: how far into its round it is, in the seconds of its steps' times
   * (the timeline of the Sequences view). Played once, it stops at the end of the round; one that is being learned
   * counts on past the step Learn holds. Missing from a desk program of before.
   */
  sequenceTimes?: Record<number, number>;
  /**
   * The sequence that is being learned, with its step that stands until GO (from 1; 0 while Learn waits for the first
   * GO); missing while none is.
   */
  sequenceLearning?: { memory: number; step: number } | null;
  /** The memories whose sequences are paused; missing while none is. */
  sequencesPaused?: number[] | null;
  /**
   * The channels of attributes (from 1) a running sequence gives now, in a part of a light it holds; the rest of such
   * a part goes out at its own fader's level. Missing while none does.
   */
  sequenceAttributes?: number[] | null;
  /**
   * The attribute channels memories hold now, with what the desk gives them and the memory: the page shows those, not
   * what its own copy of the rule of the latest fader works out (but right after its own moves). Missing in a rig
   * without attributes; in a partial message, while they are as they were.
   */
  attributes?: HeldAttributes | null;
  stack: StackPlayback;
  /** The stack's crossfade while one runs; missing while none does. */
  crossfade?: StackCrossfade | null;
  /** The playbacks of the effects. Missing from a desk program from before effects. */
  effects?: EffectPlayback[];
  /** What the running effects give the channels they touch; missing while none runs. */
  effectLevels?: EffectLevels | null;
  /** The playbacks of the sounds. Missing from a desk program from before sounds. */
  sounds?: SoundPlayback[];
  /**
   * True when `effects` and `sounds` hold only the playbacks that changed since the message before, as the desk
   * program's clock sends them on most rounds: the page keeps the others. Missing for a whole playback.
   */
  partial?: boolean;
  /** The timecode from outside while it runs, with its rate: "01:02:03:04 (25)"; missing while none comes, and from older desk programs. */
  timecode?: string | null;
  /** What goes out of the sound while a sound plays: its peak (1 is full scale) and whether it clipped in the last second. */
  soundMeter?: { readonly peak: number; readonly clipping: boolean } | null;
}

/** The first step of a new list, and the pattern for the next ones. */
export function firstStep(wait: number): TimedStep {
  return { target: 'channel', number: 1, value: MAX_LEVEL, up: 1, wait, down: 1 };
}

/**
 * The step that recording a sequence puts in for a pressed key: that channel, memory, fixture or
 * group at full, a fixture or a group in `color`, with the times a new sequence starts with.
 */
export function recordedStep(target: StepKind, number: number, color: string | null = null): TimedStep {
  const step: TimedStep = { ...firstStep(1), target, number };
  return target === 'fixture' || target === 'group' ? { ...step, color } : step;
}

/**
 * The step that "Add step" puts in after `last`: the same kind, value, color and times, on the
 * next channel or memory, or the next fixture (by address) or group of `plan`. That is what
 * building a run of lights needs most often. `channels` is how many the project has.
 */
export function stepAfter(
  last: TimedStep,
  plan: Pick<StagePlan, 'lights' | 'groups'> = EMPTY_STAGE,
  channels = UNIVERSE_SIZE,
): TimedStep {
  const nextOf = (ids: readonly number[]) => {
    const at = ids.indexOf(last.number);
    return at >= 0 && at + 1 < ids.length ? ids[at + 1] : last.number;
  };
  const number =
    last.target === 'fixture' ? nextOf([...plan.lights].sort((a, b) => a.address - b.address).map((light) => light.id))
    : last.target === 'group' ? nextOf(plan.groups.map((group) => group.id))
    : Math.min(
        last.number + 1,
        last.target === 'channel' ? channels
        : last.target === 'effect' ? MAX_EFFECTS
        : last.target === 'sound' ? MAX_SOUNDS
        : MEMORY_COUNT,
      );
  const { target, value, up, wait, down, color, move } = last;
  const next: TimedStep = color === undefined ? { target, number, value, up, wait, down } : { target, number, value, up, wait, down, color };
  return move ? { ...next, move } : next; // the same times: its time for pan and tilt too
}

/**
 * LAN: whether other devices in the same network (a phone, a tablet) may use the desk. Off
 * whenever the desk program starts; switched on and off at the PC only.
 */
export interface LanAccess {
  /** True for a page on the PC itself. Only such a page can switch LAN and learns the password. */
  local: boolean;
  /** True while other devices may connect, with the password. */
  on: boolean;
  /** Where another device reaches the desk, for example "192.168.1.20:5080", the best one first. Empty on another device. */
  addresses: string[];
  /** The password other devices have to give; null while LAN is off, and on another device. */
  password: string | null;
  /**
   * The address of this PC chosen for LAN, like "192.168.1.20": devices come in there only.
   * Null (or missing, from an older desk program) while the desk chooses by itself: then the
   * first of `addresses` is the one to give them. Not among `addresses` while the network has
   * given the PC another address: then the desk chooses by itself until it is back.
   */
  chosen?: string | null;
}

/**
 * Where devices reach the desk now, like "192.168.1.20:5080": the chosen address while this PC
 * has it, otherwise the first, the best one. Null without a network.
 */
export function lanAddressInUse(lan: LanAccess): string | null {
  const chosen = lan.chosen ? lan.addresses.find((address) => address.split(':')[0] === lan.chosen) : undefined;
  return chosen ?? lan.addresses[0] ?? null;
}

/**
 * What undo and redo would do now, as the desk program says: "storing memory 5", or null when
 * there is nothing to undo or redo. Undo covers what the project holds: memories, sequences,
 * the stack, notes and the independent keys.
 */
export interface HistoryState {
  undo: string | null;
  redo: string | null;
  /** True when undo works while the stack is live too: the change was made while it was. */
  undoLive?: boolean;
  /** True when redo works while the stack is live too. */
  redoLive?: boolean;
}

/** Nothing to undo, nothing to redo. */
export const NO_HISTORY: HistoryState = { undo: null, redo: null };

/**
 * A box as the Boxes window shows it. A box has an output for each universe it sends (a DMX
 * socket), and each output plays one universe of the project, or none.
 */
export interface BoxView {
  /**
   * Where it answers: "10.1.3.1" for the box with the number 3 on its switch, "192.168.7.1" for
   * the box with the Pico and its first firmware.
   */
  address: string;
  connected: boolean;
  /** Its firmware version while it answers; null otherwise. */
  firmware: string | null;
  /** How many outputs it has: as it said, or as the project plans them while it does not answer. */
  outputs: number;
  /** For each output, output 1 first: the universe it plays, 1 to 8, or 0 for none. */
  universes: number[];
  /**
   * "automatic" while the project lists no boxes: every box that answers plays universes in the
   * order of the boxes. "listed": a box of the project's list. "new": a box that answers but is
   * not on the list, and so plays nothing.
   */
  kind: 'automatic' | 'listed' | 'new';
  /** Which dmxbox it is, 0 to 4, as it said, also while it is gone; null if it never said (firmware before 3.1). */
  model: number | null;
  /** Its settings of its own while it answers and has them (firmware 3.3 and later); missing or null otherwise. */
  settings?: BoxSettingsView | null;
  /** Why it does not answer, as the last try said; missing or null while it answers. */
  failure?: string | null;
}

/**
 * A box's settings of its own, kept in the box: what it does when the desk is quiet for so many seconds (a PC that
 * hangs, Lunet stopped): "hold" the look (as ever), "dark", or its "preset" (1: the look stored in it from the Outputs
 * tab); and whether it looks for RDM lights at power-up.
 */
export interface BoxSettingsView {
  readonly quiet: 'hold' | 'dark' | 'preset' | string;
  readonly seconds: number;
  readonly preset: number;
  readonly rdmAtStart: boolean;
}

/** The longest a box waits for the desk before its quiet setting acts, in seconds. */
export const MAX_QUIET_SECONDS = 3600;

/** A box of the project's list and what its outputs play, as SetBoxes takes it. */
export interface BoxPlan {
  address: string;
  /** For each output: the universe it plays, 1 to 8, or 0 for none. */
  universes: number[];
}

/** The most outputs a box can have, and the most boxes a project can list. */
export const MAX_BOX_OUTPUTS = 8;
export const MAX_BOXES = 64;

/**
 * An output of the project besides its boxes, as the desk program keeps it (OutputPlan there): an
 * Art-Net node, sACN (E1.31), or a DMX USB interface of the kind of the Enttec DMX USB Pro or of the
 * Open DMX USB. Each of its ports plays a universe of the project.
 */
export interface OutputPlan {
  kind: OutputKind;
  /**
   * Art-Net: the node's address, or "broadcast". sACN: "multicast", or a receiver's address.
   * USB and Open DMX: the serial port, "COM3" or "/dev/ttyUSB0".
   */
  target: string;
  ports: OutputPort[];
  /** For a broadcast or a multicast: the network it goes out on, "192.168.1.0/24"; empty for automatic. */
  network: string;
  /** For sACN: 0 to 200, 100 unless changed. */
  priority: number;
}

export type OutputKind = 'artnet' | 'sacn' | 'usb' | 'opendmx';

/** True for an interface at a serial port of the PC, a DMX USB Pro or an Open DMX USB: one port, no address. */
export function atSerialPort(kind: OutputKind | 'dmxbox' | string): boolean {
  return kind === 'usb' || kind === 'opendmx';
}

/** A port of an output: the universe of the project it plays (0: none), and where it goes. */
export interface OutputPort {
  universe: number;
  /** Art-Net: the 15-bit Port-Address (Net, Sub-Net, Universe). sACN: the universe, 1 to 63999. USB: 0. */
  address: number;
}

/**
 * An output as the Outputs window shows it. "connected": it answers. "missing": it does not
 * answer, or cannot be reached. "sending": it goes out and cannot answer (sACN, an Art-Net
 * broadcast). "conflict": it would reach a dmxbox, so nothing goes out.
 */
export interface OutputView {
  plan: OutputPlan;
  state: 'connected' | 'missing' | 'sending' | 'conflict';
  /** What the state means here: the node's name, or why it is missing. */
  detail: string;
}

/**
 * An input of the project (InputPlan there): what another console, a house desk or a guest's, sends by Art-Net or sACN
 * into a universe of the project, where it mixes with the desk's own light, the higher level wins.
 */
export interface InputPlan {
  kind: InputKind;
  /** Art-Net: the 15-bit Port-Address (Net, Sub-Net, Universe). sACN: the universe, 1 to 63999. */
  address: number;
  /** The universe of the project it goes into. */
  universe: number;
}

export type InputKind = 'artnet' | 'sacn';

/** The most inputs a project can have. */
export const MAX_INPUTS = 16;

/** An input as the Outputs tab shows it: whether levels come, and from whom. */
export interface InputView {
  plan: InputPlan;
  /** True while levels come (a sender quiet for 2.5 s, sACN, or 4 s, Art-Net, is gone). */
  receiving: boolean;
  /** Who sends, or sent last: an address, for sACN with the sender's name ("House (192.0.2.5)"); null before any came. */
  from: string | null;
  /** Why nothing can come, "UDP port 5568 of sACN cannot be used: ..."; null while it can. */
  problem: string | null;
}

/** An Art-Net node that answered the search of the Outputs window. */
export interface FoundNode {
  ip: string;
  shortName: string;
  longName: string;
  firmware: string;
  /** The Port-Address of each port that puts out DMX. */
  ports: number[];
  /** True for a dmxbox, which plays in the dmxbox section and cannot be added as a node. */
  dmxbox: boolean;
}

/** A network of the PC a broadcast or a multicast can go out on. */
export interface NetworkChoice {
  /** As a project keeps it: "192.168.1.0/24". */
  network: string;
  /** The PC's address in it. */
  address: string;
  /** The adapter's name: "Wi-Fi", "Ethernet". */
  adapter: string;
  /** True for the network that leads to a router: the automatic choice. */
  router: boolean;
}

/** The most outputs besides the boxes, and the most ports of one. */
export const MAX_OUTPUTS = 64;
export const MAX_OUTPUT_PORTS = 32;

/** The priority of sACN unless it is changed, and the highest. */
export const DEFAULT_PRIORITY = 100;
export const MAX_PRIORITY = 200;

/** The highest sACN universe; the lowest is 1. */
export const MAX_SACN_UNIVERSE = 63999;

/** The project that is open. `path` is null until it has been saved to a file. */
export interface ProjectInfo {
  name: string;
  path: string | null;
  unsaved: boolean;
}

/** The name the backend gives a project that has none yet: a new one. */
export const NEW_PROJECT_NAME = 'Untitled';

/** What the backend answers to an import: the project, now open, and what became of the show file, sentence by sentence. */
export interface ImportAnswer {
  project: ProjectInfo;
  report: string[];
}

/**
 * The most text of a project (or of another console's show) the page sends to import. It goes to the desk program in
 * one message, which may have 32 MB (Program.MaxMessageBytes): room for the text in JSON, where each of its quotes
 * takes two characters. A project of 512 full looks on 16 universes has about 13 MB, written without spaces.
 */
export const IMPORT_LIMIT_BYTES = 16 * 1024 * 1024;

/** The largest project file the page reads: with the spaces and line ends of a saved file it is several times its text. */
export const PROJECT_FILE_LIMIT_BYTES = 96 * 1024 * 1024;

/** What the backend answers when the page connects. */
export interface Welcome {
  version: string;
  desk: DeskState;
  /** The boxes, which of them answer, and what they play. Missing from an older desk program. */
  boxes?: BoxView[];
  project: ProjectInfo;
  /** The outputs besides the boxes, with their states. Missing from an older desk program. */
  outputs?: OutputView[];
  /** LISTEN ON. Missing from an older desk program. */
  listen?: ListenView;
}

/** One project file in the projects folder. */
export interface ProjectFile {
  name: string;
  path: string;
  /** When the file was last changed, as an ISO 8601 text. */
  modified: string;
}

export interface ProjectList {
  folder: string;
  projects: ProjectFile[];
  /** The names of the example projects that come with the desk program; missing with an older one. */
  examples?: string[];
  /** The project files opened or saved last, wherever they are, the last one first; missing with an older desk program. */
  recent?: ProjectFile[];
  /** True when this page can open a file from anywhere on the PC (Windows' Open window): on the PC, with Windows. */
  canOpenFile?: boolean;
  /** What each example shows, in a line, in the order of the examples; missing with an older desk program. */
  about?: string[];
  /** The earlier versions Save kept beside the projects, the newest first, each by its project's name; missing with an older desk program. */
  earlier?: ProjectFile[];
}