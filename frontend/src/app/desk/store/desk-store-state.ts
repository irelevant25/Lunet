import { computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { DeskConnection, HubArgs, HubMethod } from '../desk-connection';
import { DeskSettings } from '../desk-settings';
import {
  DEFAULT_PULSE_LEVEL,
  NO_SOUND_TO_LIGHT,
  SoundToLightView,
} from '../../sounds/sound-to-light';
import { DEFAULT_BPM } from '../tempo';
import type { LanDeviceView, LightsInfo } from '../hub-contract';
import { channelMarks } from '../../patch/patch';
import {
  AutosaveOptions,
  RecoveryView,
  StartOptions,
  BoxView,
  EMPTY_STAGE,
  HistoryState,
  CHANNEL_INDEPENDENT_COUNT,
  LanAccess,
  MAX_LEVEL,
  MEDIUM_BELOW_PX,
  MEMORY_COUNT,
  MEMORY_INDEPENDENT_COUNT,
  MemoryLooks,
  MOBILE_BELOW_HEIGHT_PX,
  MOBILE_BELOW_WIDTH_PX,
  NARROW_BELOW_PX,
  NEW_PROJECT_NAME,
  NO_HISTORY,
  NO_SOLO,
  OutputView,
  pageStart,
  PHONE_BELOW_PX,
  Playback,
  ProjectInfo,
  Sequences,
  SoloState,
  StackState,
  StackStep,
  StagePlan,
  STRIPS_PER_LINE_PHONE,
  STRIPS_PER_ROW_MEDIUM,
  STRIPS_PER_ROW_WIDE,
  TimedStep,
  UNIVERSE_SIZE,
} from '../desk-types';
import { FunctionMode, IDLE } from '../function-mode';
import {
  applyAxisHomes,
  applyAxisLimits,
  applyAxisTurns,
  applyCurves,
  applyLimits,
  AttributePart,
  ColorMix,
  fixtureLabels,
  lookHolds,
  rolesOf,
  stepLights,
} from '../../fixtures/fixtures';
import { universeOf } from '../universes';
import {
  Effect,
  EFFECT_INDEPENDENT_COUNT,
  EffectPlayback,
  withEffectLevels,
} from '../../effects/effects';
import {
  DEFAULT_SOUND_DECIBELS,
  ListenView,
  NO_LISTEN,
  Sound,
  SOUND_INDEPENDENT_COUNT,
  SoundOutput,
  SoundPlayback,
} from '../../sounds/sounds';
import {
  allFalse,
  levelsOf,
  lookChannels,
  NO_PLAYBACK,
  noNotes,
  FADER_QUIET_MS,
  NOTICE_MS,
  oneToCount,
  RecordedSteps,
  sameNumbers,
  SEND_DELAY_MS,
  StackPosition,
  withoutChannels,
  zeros,
} from './desk-store-helpers';

/** How long after its own move of an attribute's fader a page shows its own working out, not the desk's message. */
const OWN_MOVE_MS = 400;

/**
 * The first layer of DeskStore: the state of the desk as this page sees it (what the backend holds
 * and what only this page knows), and the way changes go out to the backend: fader moves collected
 * for a moment, calls, and the notices of the top bar. See desk-store.ts.
 */
export abstract class DeskStoreState {
  protected readonly connection = inject(DeskConnection);

  // ---- what the backend holds
  /** How many universes the project has, 1 to 8 (Settings). */
  readonly universes = signal(1);
  /** Which project is open, as a number: another one with every project that is opened. */
  readonly projectNumber = signal(0);
  /** How many channels the project has: 512 for each universe. The lists of the channels are that long. */
  readonly channelCount = computed(() => this.universes() * UNIVERSE_SIZE);
  readonly channels = signal<readonly number[]>(zeros(UNIVERSE_SIZE));
  readonly memoryLevels = signal<readonly number[]>(zeros(MEMORY_COUNT));
  readonly memoryStored = signal<readonly boolean[]>(allFalse(MEMORY_COUNT));
  /** What every stored memory holds. Fetched again whenever the backend sends the whole desk. */
  readonly memoryLooks = signal<MemoryLooks>({});
  /** False while the looks could not be fetched: a desk program from before the page knew them. */
  readonly memoryLooksKnown = signal(false);
  /** Whether what each memory holds is a sequence (and not a look). */
  readonly memorySequence = signal<readonly boolean[]>(allFalse(MEMORY_COUNT));
  /** The sequences, by the number of the memory that holds each. */
  readonly sequences = signal<Sequences>({});
  /** The one stack of the project. */
  readonly stack = signal<StackState>({ steps: [] });
  /** What changes with time: what the running sequences give, and where the stack stands. */
  readonly playback = signal<Playback>(NO_PLAYBACK);
  /** False while the desk program is one from before sequences and the stack. */
  readonly playbackKnown = signal(false);
  /** The notes under the faders, like tape labels on a desk. An empty text means no note. */
  readonly channelNotes = signal<readonly string[]>(noNotes(UNIVERSE_SIZE));
  readonly memoryNotes = signal<readonly string[]>(noNotes(MEMORY_COUNT));
  /** The channel each of the 10 channel keys of the independents switches: 1 to 10 until the owner changes them. */
  readonly independents = signal<readonly number[]>(oneToCount(CHANNEL_INDEPENDENT_COUNT));
  /** The memory each of the 10 memory keys of the independents switches: 1 to 10 until the owner changes them. */
  readonly memoryIndependents = signal<readonly number[]>(oneToCount(MEMORY_INDEPENDENT_COUNT));
  /** The effect each of the 32 effect keys of the independents starts and stops: 1 to 32 until the owner changes them. */
  readonly effectIndependents = signal<readonly number[]>(oneToCount(EFFECT_INDEPENDENT_COUNT));
  /** The sound each sound key of the independents starts and stops. */
  readonly soundIndependents = signal<readonly number[]>(oneToCount(SOUND_INDEPENDENT_COUNT));
  /** The effects of the project, in the order of their numbers. */
  readonly effects = signal<readonly Effect[]>([]);
  /** False while the effects could not be fetched: a desk program from before effects. */
  readonly effectsKnown = signal(false);
  /** The effects by their numbers. */
  readonly effectsByNumber = computed(
    () => new Map(this.effects().map((effect) => [effect.number, effect])),
  );
  /** The playbacks of the effects by their numbers: whether each runs, its fader and its live values. */
  readonly effectPlaybacks = signal<ReadonlyMap<number, EffectPlayback>>(new Map());
  /** The sounds of the project, in the order of their numbers. */
  readonly sounds = signal<readonly Sound[]>([]);
  /** False while the sounds could not be fetched: a desk program from before sounds. */
  readonly soundsKnown = signal(false);
  /** The sounds by their numbers. */
  readonly soundsByNumber = computed(
    () => new Map(this.sounds().map((sound) => [sound.number, sound])),
  );
  /** The playbacks of the sounds by their numbers: whether each plays, its fader, where it is. */
  readonly soundPlaybacks = signal<ReadonlyMap<number, SoundPlayback>>(new Map());
  /** For each sound that played on this page, when it last started: the higher, the later. */
  protected readonly soundStarts = signal<ReadonlyMap<number, number>>(new Map());
  protected soundStartCount = 0;
  /**
   * The sound whose wave the Stack and Stage views show: of the sounds that play, the one that started
   * last; while none plays, the one that played last. Undefined before any played.
   */
  readonly shownSound = computed(() => {
    const starts = this.soundStarts();
    const playbacks = this.soundPlaybacks();
    const sounds = this.soundsByNumber();
    const ranked = [...starts.entries()]
      .filter(([number]) => sounds.has(number))
      .sort((a, b) => b[1] - a[1])
      .map(([number]) => number);
    const playing = ranked.filter((number) => playbacks.get(number)?.playing);
    return playing[0] ?? ranked[0];
  });
  /**
   * The volume of all sounds, -100 dB to 0 dB (every sound at its own level), -20 dB at first; like
   * the master fader it belongs to the evening.
   */
  readonly soundDecibels = signal(DEFAULT_SOUND_DECIBELS);
  /** MUTE: no sound goes out while it is on. */
  readonly soundMute = signal(false);
  /** The device of the sound as the desk program last told this page (only a page on the PC hears of it). */
  readonly soundOutputNews = signal<SoundOutput | null>(null);
  /** LISTEN ON: what goes out plays on the device to listen on as well. Every page hears of it. */
  readonly listen = signal<ListenView>(NO_LISTEN);
  /** Sound to light: on or off, and what each open sound input hears. Every page hears of it. */
  readonly soundToLight = signal<SoundToLightView>(NO_SOUND_TO_LIGHT);
  /**
   * PULSE: on (the desk program hears the music for it) or off, and its level, 0 to 100 per cent: its
   * lamp flashes whenever the music rises above it. Like the rate, no part of the project.
   */
  readonly pulseOn = signal(false);
  readonly pulseLevel = signal(DEFAULT_PULSE_LEVEL);
  /** What PULSE hears, as a Sound to light names it: '' the PC's default recording device (Settings, Sound). */
  readonly pulseInput = signal('');
  /** True for a moment after each pulse (see takeSoundToLight): PULSE and the console's keys of it flash. */
  readonly pulseLit = signal(false);
  readonly master = signal(MAX_LEVEL);
  readonly blackout = signal(false);
  /**
   * The boxes, as the Boxes window shows them: which answer, and the universe each of their
   * outputs plays. Empty while none answers and the project lists none.
   */
  readonly boxes = signal<readonly BoxView[]>([]);
  /**
   * The project's outputs besides its boxes, as the Outputs window shows them: Art-Net nodes, sACN
   * and DMX USB interfaces, each with its state. Empty while the project lists none.
   */
  readonly outputs = signal<readonly OutputView[]>([]);
  readonly project = signal<ProjectInfo>({ name: NEW_PROJECT_NAME, path: null, unsaved: false });
  readonly version = signal('');
  /**
   * Whether other devices in the network may use the desk, and the address and password they
   * need. Null while it is not known: before the first answer, or with a desk program from
   * before LAN.
   */
  readonly lan = signal<LanAccess | null>(null);
  /** The devices of the network that gave the LAN password (on the PC only; asked when the LAN tab opens). */
  readonly lanDevices = signal<readonly LanDeviceView[]>([]);
  /** What undo and redo would do now. */
  readonly history = signal<HistoryState>(NO_HISTORY);

  /** What the running sequences give each channel right now, channel 1 first; 0 where they give nothing. */
  protected readonly sequenceLevels = computed(
    () => levelsOf(this.playback().sequenceLevels, this.channelCount()),
    { equal: sameNumbers },
  );

  /**
   * What each channel fader shows, with the running effects mixed in as the desk program reports
   * them (Desk.Effects.cs): see shownWithoutEffects for the rest.
   */
  readonly shownChannels = computed<readonly number[]>(
    () => {
      const effects = this.playback().effectLevels;
      const shown = this.shownWithoutEffects();
      return effects ? withEffectLevels(shown.slice(), effects) : shown;
    },
    { equal: sameNumbers },
  );

  /**
   * What each channel fader shows but for the effects: its own level, or what the memories whose
   * faders are up give the channel, whichever is higher. A look gives a fixed level; a running
   * sequence gives what the backend reports from moment to moment. While the stack goes from one
   * look to the next, the faders taking part give their light through its crossfade instead, as
   * the backend reports it: so a channel both looks hold shows no dip. The backend works out the
   * output the same way, before the master. An attribute of a light (a pan, a tilt) shows what
   * the fader that took it last gives it, as stored (see attributesTaken).
   */
  readonly shownWithoutEffects = computed<readonly number[]>(
    () => this.workShownWithoutEffects(),
    { equal: sameNumbers },
  );

  private workShownWithoutEffects(): readonly number[] {
    const cross = this.crossfade();
    const own = cross ? withoutChannels(this.channels(), cross.channels) : this.channels();
    const levels = this.memoryLevels();
    let shown: number[] | null = null;
    for (const [memory, look] of Object.entries(this.memoryLooks())) {
      const level = levels[Number(memory) - 1];
      if (!level || cross?.memories.includes(Number(memory))) continue;

      shown ??= own.slice();
      for (let index = 0; index < look.length; index++) {
        const part = Math.floor((look[index] * level + 127) / MAX_LEVEL); // rounded like the backend does
        if (part > shown[index]) shown[index] = part;
      }
    }

    if (cross) {
      shown ??= own.slice();
      cross.levels.forEach((level, index) => {
        if (shown && index < shown.length && level > shown[index]) shown[index] = level;
      });
    }

    const running = this.sequenceLevels();
    for (let index = 0; index < running.length; index++) {
      if (running[index] > (shown ?? own)[index]) {
        shown ??= own.slice();
        shown[index] = running[index];
      }
    }

    if (this.roles().attributeParts.length === 0) return shown ?? own;

    shown ??= own.slice();
    this.attributesTaken(shown);
    return shown;
  }

  /**
   * The stack's crossfade as the desk program counts it: none while a key held with SOLO DOWN is
   * on one of its faders (then every fader gives its light on its own again).
   */
  protected readonly crossfade = computed<{
    readonly channels: readonly number[];
    readonly memories: readonly number[];
    readonly levels: readonly number[];
  } | null>(
    () => {
      const cross = this.playback().crossfade;
      if (!cross) return null;
      const held = this.solo().down.some((key) =>
        (key.target === 'channel' ? cross.channels : cross.memories).includes(key.number),
      );
      if (held) return null;
      // what it lights, a level for every channel, worked out once for each message that brings it
      return { channels: cross.channels, memories: cross.memories, levels: levelsOf(cross.lit, this.channelCount()) };
    },
    {
      equal: (a, b) =>
        a === b ||
        (a !== null &&
          b !== null &&
          sameNumbers(a.channels, b.channels) &&
          sameNumbers(a.memories, b.memories) &&
          sameNumbers(a.levels, b.levels)),
    },
  );

  /** The ids of the steps of the stack that are on: the current one and those it came on top of (Add). */
  readonly stackOn = computed<ReadonlySet<number>>(() => new Set(this.playback().stack.on ?? []));

  /**
   * Latest takes precedence, as in the desk program: each part of a light's attributes (where it
   * points, its color wheel, the rest) comes from the fader that took it last, at the level it
   * holds, not scaled by any fader. A channel fader takes its channel when it moves; a memory fader
   * takes the parts its memory holds when it leaves zero (a look holds a part it gives any level, a
   * sequence one its steps give something).
   */
  protected attributesTaken(shown: number[]): void {
    const own = this.channels();
    // the desk's word, what it gives each attribute a memory holds (the review's PG13): only right after a move of this
    // page's own, which the desk may not have had yet, the page works it out by its own copy of the rule
    const sent = this.playback().attributes;
    if (sent && this.attributesCurrent()) {
      for (const part of this.roles().attributeParts) for (const channel of part) shown[channel] = own[channel];
      sent.channels.forEach((channel, index) => {
        if (channel - 1 < shown.length) shown[channel - 1] = sent.levels[index] ?? 0;
      });
      applyAxisHomes(shown, this.roles().axisHomes);
      return;
    }
    const looks = this.memoryLooks();
    const memoryClaims = this.memoryClaims();
    const channelClaims = this.channelClaims();
    const running = this.sequenceLevels();
    // what the running sequences really give, of the parts they hold: the rest of such a part goes out at its own
    // fader's level, as the desk program sends it (a gobo a chase holds but does not step)
    const given = new Set((this.playback().sequenceAttributes ?? []).map((channel) => channel - 1));
    const holders = this.holders();
    for (const [at, part] of this.roles().attributeParts.entries()) {
      const latest = holders[at];
      for (const channel of part) {
        const taken = latest >= 0 && memoryClaims[latest] > channelClaims[channel];
        const look = looks[latest + 1];
        shown[channel] = !taken
          ? own[channel]
          : look
            ? (look[channel] ?? 0)
            : given.has(channel)
              ? (running[channel] ?? 0)
              : own[channel];
      }
    }
    // a pan or a tilt that gets nothing rests at the home of its head
    applyAxisHomes(shown, this.roles().axisHomes);
  }

  /**
   * True while the channel fader of an attribute gives it to the rig: no memory fader that took its
   * part after the channel fader moved holds it. A channel that is no attribute always gives itself.
   */
  protected channelGives(channel: number): boolean {
    const index = channel - 1;
    const at = this.roles().attributeParts.findIndex((item) => item.includes(index));
    if (at < 0) return true;
    const sent = this.playback().attributes;
    if (sent && this.attributesCurrent()) return !sent.channels.includes(channel);
    const latest = this.holders()[at];
    return !(latest >= 0 && this.memoryClaims()[latest] > this.channelClaims()[index]);
  }

  /** The desk's word on the held attributes came with a playback message: what the page knew then. */
  protected noteAttributesSeen(): void {
    this.attributesSeen = {
      channelClaims: this.channelClaims(),
      memoryClaims: this.memoryClaims(),
      up: this.memoriesUp(),
      looks: this.memoryLooks(),
      sequences: this.sequences(),
      roles: this.roles(),
    };
  }

  /**
   * True while the desk's last word on the held attributes is as new as what the page knows: no fader took a part, no
   * memory went up or down, no look, sequence or plan changed since it came (from this page or another; the desk
   * sends no playback while nothing moves), and this page moved no attribute's fader in the last moments, which the
   * word may not have had yet. Else the page works them out by its own copy of the rule, as it did before.
   */
  private attributesCurrent(): boolean {
    const seen = this.attributesSeen;
    return (
      !!seen &&
      performance.now() - this.ownClaimAt >= OWN_MOVE_MS &&
      seen.channelClaims === this.channelClaims() &&
      seen.memoryClaims === this.memoryClaims() &&
      seen.up === this.memoriesUp() &&
      seen.looks === this.memoryLooks() &&
      seen.sequences === this.sequences() &&
      seen.roles === this.roles()
    );
  }

  /**
   * For each part of the lights' attributes (roles().attributeParts): the memory (its index from 0) that took it last
   * of those that are up and hold it; -1 for none. Worked out when the faders, the looks, the sequences or the plan
   * change, not on each of the 30 playback messages a second, which change none of them.
   */
  private readonly holders = computed<readonly number[]>(
    () => this.roles().attributeParts.map((part) => this.latestHolding(part)),
    { equal: sameNumbers },
  );

  /** Which memory faders are up: what latestHolding asks of their levels, so that a fader moving up there asks again nothing. */
  private readonly memoriesUp = computed<readonly number[]>(
    () => this.memoryLevels().map((level) => (level > 0 ? 1 : 0)),
    { equal: sameNumbers },
  );

  // The memory (its index from 0) that took the part last of those that are up and hold it; -1 for none.
  private latestHolding(part: AttributePart): number {
    const levels = this.memoriesUp();
    const looks = this.memoryLooks();
    const sequences = this.sequences();
    const memoryClaims = this.memoryClaims();
    const plan = this.stage();
    const given = this.roles().stepAttributes;
    const inPart = (channel: number) => part.includes(channel);
    const stepHolds = (step: TimedStep): boolean => {
      if (step.target === 'channel') return inPart(step.number - 1);
      if (step.target === 'memory')
        return !!looks[step.number] && lookHolds(looks[step.number], part);
      if (step.value <= 0) return false;
      return stepLights(plan, step).some((light) => {
        const gives = given.get(light.id);
        return !!gives && (gives.shutters.some(inPart) || (!!step.color && gives.wheels.some(inPart)));
      });
    };
    let latest = -1;
    for (let index = 0; index < MEMORY_COUNT; index++) {
      if (!levels[index] || (latest >= 0 && memoryClaims[index] <= memoryClaims[latest])) continue;
      const look = looks[index + 1];
      const sequence = sequences[index + 1];
      const holds = look ? lookHolds(look, part) : (sequence?.steps ?? []).some(stepHolds);
      if (holds) latest = index;
    }
    return latest;
  }

  /**
   * What goes out to the rig for each channel: what the fader shows, as a solo leaves it, each
   * light held to its limit, scaled by the master and rounded as the desk program does, and dark
   * during blackout. The attributes of the lights (a pan, a tilt) are left as they are by all of
   * that, but for the limits of a pan or a tilt. The stage plan draws its lights from it.
   */
  readonly output = computed<readonly number[]>(
    () => this.workOutput(),
    { equal: sameNumbers },
  );

  private workOutput(): readonly number[] {
    const roles = this.roles();
    const shown = this.shownChannels();
    const levels = this.soloLevels().slice();
    applyLimits(levels, roles.limits);
    const master = this.blackout() ? 0 : this.master();
    for (let index = 0; index < levels.length; index++) {
      levels[index] = roles.attribute[index]
        ? shown[index]
        : Math.floor((levels[index] * master + 127) / MAX_LEVEL);
    }
    // last of all, as the desk program does: a pan or a tilt stays between the limits of its light
    applyAxisLimits(levels, roles.axisLimits);
    // then a head's pan and tilt as its own channels take them, and the curves of channels: the page's own levels
    // (the pads, where a movement starts) stay those of the desk
    applyAxisTurns(levels, roles.axisTurns);
    applyCurves(levels, roles.curves);
    return levels;
  }

  /**
   * What the faders give, as a solo leaves it, the same way as the desk program: with keys held
   * with SOLO UP only those shine (a channel at full, a memory's look at full, a sequence as it
   * plays); with keys held with SOLO DOWN their channels and memories give nothing.
   */
  protected readonly soloLevels = computed<readonly number[]>(() => {
    const solo = this.solo();
    const shown = this.shownChannels();
    if (solo.up.length > 0) {
      const levels = zeros(shown.length);
      const raise = (index: number, level: number) =>
        (levels[index] = Math.max(levels[index], level));
      for (const key of solo.up) {
        if (key.target === 'channel') {
          raise(key.number - 1, MAX_LEVEL);
          continue;
        }
        const look = this.memoryLooks()[key.number];
        if (look) look.forEach((level, index) => raise(index, level));
        // a sequence: what it gives now, on the channels its steps use (its fader is at full)
        for (const step of this.sequences()[key.number]?.steps ?? []) {
          const channels =
            step.target === 'channel'
              ? [step.number - 1]
              : step.target === 'memory'
                ? lookChannels(this.memoryLooks()[step.number])
                : stepLights(this.stage(), step).flatMap((light) =>
                    [...light.channels].map((_, offset) => light.address - 1 + offset),
                  );
          for (const index of channels) raise(index, shown[index]);
        }
      }
      return levels;
    }
    if (solo.down.length === 0) return shown;

    const levels = shown.slice();
    for (const key of solo.down) {
      if (key.target === 'channel') levels[key.number - 1] = 0; // a memory: its fader is down already
    }
    return levels;
  });

  /** What the stage plan says about every channel: which are attributes of lights, and the lights' limits. */
  readonly roles = computed(() => rolesOf(this.stage()));
  /** For each channel: the light it belongs to and what it does there, as a note of two lines; empty for none. */
  readonly fixtureLabels = computed(() => fixtureLabels(this.stage()));
  /** For each channel: the light that covers it, in the light's color (see patch.ts); null for a free one. */
  readonly channelMarks = computed(() => channelMarks(this.stage()));
  /** How the lists of lights the desk program carries stand, once another page or this one looked for newer ones; null before. */
  readonly lightsInfo = signal<LightsInfo | null>(null);
  /** For each channel: its note, or else what the plan says it is. The lists of steps name channels so. */
  readonly channelNames = computed(() => {
    const labels = this.fixtureLabels();
    return this.channelNotes().map((note, index) => (note.trim() !== '' ? note : labels[index]));
  });
  /** When each channel fader and each memory fader last took what it gives an attribute (a count that grows). */
  readonly channelClaims = signal<readonly number[]>(zeros(UNIVERSE_SIZE));
  readonly memoryClaims = signal<readonly number[]>(zeros(MEMORY_COUNT));
  protected claimCount = 0;
  /** When this page itself last moved a fader that takes an attribute (performance.now()): see ownMoveFresh. */
  protected ownClaimAt = Number.NEGATIVE_INFINITY;
  /**
   * What the page knew of the faders, the looks, the sequences and the plan when the desk's last word on the held
   * attributes came: the word counts while all of it is as it was then (see attributesCurrent).
   */
  private attributesSeen: {
    readonly channelClaims: readonly number[];
    readonly memoryClaims: readonly number[];
    readonly up: readonly number[];
    readonly looks: unknown;
    readonly sequences: unknown;
    readonly roles: unknown;
  } | null = null;
  // The color each fixture that mixes its color had last: brought up from dark, it comes back in it.
  protected readonly lastColors = new Map<number, [number, number, number]>();
  // The same for one cell of a fixture, the fader of "Colors as one" on the Patch view: by the channel of its first color.
  protected readonly lastCellColors = new Map<number, [number, number, number]>();
  // The mix of the colors of each fixture without a dimmer ("light 5") and of each cell ("cell 23"), at full scale: the
  // fader works every level out from it, so a mix taken down slowly and up again comes back as it was (mixToScale).
  protected readonly colorMixes = new Map<string, ColorMix>();

  /**
   * True while the stack is live. Then the desk plays a show and nothing that is stored can be
   * changed: no memory, sequence, step of the stack, note or independent key. The faders, the
   * master, Clear and Blackout work as always.
   */
  readonly live = computed(() => this.playback().stack.live === true);

  /**
   * Where the stack stands: the step that is on, the one before it in the stack (where Previous
   * goes; before the first comes the last), and the one Play goes to. Null where there is none:
   * no step is on, or the stack has no other step.
   */
  readonly stackPosition = computed<StackPosition>(() => {
    const steps = this.stack().steps;
    const { currentId, nextId } = this.playback().stack;
    const index = currentId === null ? -1 : steps.findIndex((step) => step.id === currentId);
    // the step Prev goes to: the one before, past the steps that are skipped, going round
    let previous: StackStep | null = null;
    for (let back = 1; index >= 0 && back < steps.length && previous === null; back++) {
      const step = steps[(((index - back) % steps.length) + steps.length) % steps.length];
      if (!step.disabled) previous = step;
    }
    return {
      previous,
      current: index >= 0 ? steps[index] : null,
      next: nextId === null ? null : (steps.find((step) => step.id === nextId) ?? null),
    };
  });

  /** True while the stack moves by itself: a fade or a countdown that is not paused. */
  readonly stackRunning = computed(() => {
    const { state, paused } = this.playback().stack;
    return !paused && (state === 'fading' || state === 'waiting');
  });

  /** True while the stack is paused. */
  readonly stackPaused = computed(() => this.playback().stack.paused);

  // ---- what only this page knows
  /** The settings of this browser: the channel size among them. */
  protected readonly settings = inject(DeskSettings);
  /**
   * Faders in one row as the window size has it: 32 on a wide window, 16 on a narrower one (the
   * limit is in desk-types.ts). The store follows the window; the tests set it themselves.
   */
  readonly windowStripsPerRow = signal(STRIPS_PER_ROW_WIDE);
  /**
   * Faders in one row of the main view: as the window size has it, or the channel size chosen in
   * Settings spread over the rows of channels (over one, when Main shows none). A row that is then
   * too wide for the window scrolls sideways.
   */
  readonly stripsPerRow = computed(() => {
    const size = this.settings.channelSize();
    return size === 'auto' ? this.windowStripsPerRow() : size / Math.max(1, this.settings.channelRows());
  });
  /** True in the mobile layout, where the sections stand under each other and the page scrolls. */
  readonly mobile = signal(false);
  /** True on a phone held upright, where a row of faders is shown as lines of 8. */
  readonly phone = signal(false);
  /** The memory the Memories view shows the content of. */
  readonly inspectedMemory = signal(1);
  /**
   * A page of channels on the main view is its rows of channel faders (two at first), a page of
   * memories its rows of memory faders (one), of effects and of sounds their rows likewise. Where Main
   * shows no row of a kind (Settings: None), a page is still a row, for the keys and the controllers
   * that turn pages.
   */
  readonly channelsPerPage = computed(() => Math.max(1, this.settings.channelRows()) * this.stripsPerRow());
  readonly memoriesPerPage = computed(() => Math.max(1, this.settings.memoryRows()) * this.stripsPerRow());
  readonly effectsPerPage = computed(() => Math.max(1, this.settings.effectRows()) * this.stripsPerRow());
  readonly soundsPerPage = computed(() => Math.max(1, this.settings.soundRows()) * this.stripsPerRow());
  /**
   * How many memories, effects and sounds this device shows on every view (Settings): 128, 64 and 64 at
   * first. The desk has 512 of each and keeps those beyond as they are.
   */
  readonly shownMemories = computed(() => this.settings.memoryCount());
  readonly shownEffects = computed(() => this.settings.effectCount());
  readonly shownSounds = computed(() => this.settings.soundCount());
  /**
   * A page of memories on the Memories and Sequences views: one row, as the window has it, whatever
   * Settings says for the main view; on a phone one line of 8, over the 8 columns of their tables.
   */
  readonly viewMemoriesPerPage = computed(() =>
    this.phone() ? STRIPS_PER_LINE_PHONE : this.windowStripsPerRow(),
  );
  /** A page of effects on the Effects view, and of sounds on the Sounds view: one row, as the window has it (on a phone two lines of 8). */
  readonly viewStripsPerPage = computed(() => this.windowStripsPerRow());

  /** A channel and a memory that must be on the pages shown. The pages follow the window size. */
  protected readonly wantedChannel = signal(1);
  protected readonly wantedMemory = signal(1);
  /** The first channel of the page that is shown; in the last universe when the project has fewer than it had. */
  readonly firstChannel = computed(() =>
    pageStart(Math.min(this.wantedChannel(), this.channelCount()), this.channelsPerPage()),
  );
  /**
   * The universe the desk shows: the channel faders of Main, the table of Memories and the map of Patch.
   * Its U key is lit on each of them, and its pages are offered on Main.
   */
  readonly shownUniverse = computed(() => universeOf(this.firstChannel()));
  /** The first memory of the page that is shown on the main view. */
  readonly firstMemory = computed(() =>
    pageStart(Math.min(this.wantedMemory(), this.shownMemories()), this.memoriesPerPage()),
  );
  /** The first memory of the page that is shown on the Memories and Sequences views. */
  readonly viewFirstMemory = computed(() =>
    pageStart(Math.min(this.wantedMemory(), this.shownMemories()), this.viewMemoriesPerPage()),
  );
  /** An effect that must be on the page of effects shown: on the main view its rows (each as long as the memories'), on the Effects view the window's row. */
  protected readonly wantedEffect = signal(1);
  readonly firstEffect = computed(() =>
    pageStart(Math.min(this.wantedEffect(), this.shownEffects()), this.effectsPerPage()),
  );
  readonly viewFirstEffect = computed(() =>
    pageStart(Math.min(this.wantedEffect(), this.shownEffects()), this.viewStripsPerPage()),
  );
  /** The effect the editor of the Effects view works on. */
  readonly chosenEffect = signal(1);
  /** A sound that must be on the page of sounds shown: on the main view its rows (each as long as the memories'), on the Sounds view the window's row. */
  protected readonly wantedSound = signal(1);
  readonly firstSound = computed(() =>
    pageStart(Math.min(this.wantedSound(), this.shownSounds()), this.soundsPerPage()),
  );
  readonly viewFirstSound = computed(() =>
    pageStart(Math.min(this.wantedSound(), this.shownSounds()), this.viewStripsPerPage()),
  );
  /** The sound the Sounds view works on. */
  readonly chosenSound = signal(1);
  /** Where a record key (save or edit a memory, record a sequence, copy, delete) stands. */
  readonly mode = signal<FunctionMode>(IDLE);
  /** The steps of the sequence that is being recorded, by what they use; null while none is recorded. */
  readonly recordedSteps = computed<RecordedSteps | null>(() => {
    const mode = this.mode();
    if (mode.kind !== 'recording') return null;

    const used = {
      channel: new Map<number, number[]>(),
      memory: new Map<number, number[]>(),
      fixture: new Map<number, number[]>(),
      group: new Map<number, number[]>(),
    };
    (this.sequences()[mode.memory]?.steps ?? []).forEach((step, index) => {
      if (step.target === 'release' || step.target === 'effect' || step.target === 'sound') return; // no key records these
      const users = used[step.target];
      const numbers = users.get(step.number);
      if (numbers) numbers.push(index + 1);
      else users.set(step.number, [index + 1]);
    });
    return {
      channels: used.channel,
      memories: used.memory,
      fixtures: used.fixture,
      groups: used.group,
    };
  });
  /** A short message for the top bar, for example an error from the backend. */
  readonly notice = signal('');
  /**
   * Which solo is lit, if any. SOLO UP: a key under a fader or of the independents puts its fader
   * to full while it is held, and every other light goes dark. SOLO DOWN: it takes only its own
   * fader down while it is held, and the rest stays. Let go, everything is as before. Dark: the
   * keys switch their faders on and off.
   */
  readonly soloMode = signal<'up' | 'down' | null>(null);
  /** The keys held for a solo now, on every page: the desk program lets only those (or all but those) out. */
  readonly solo = signal<SoloState>(NO_SOLO);
  // The faders a held key holds now, by "channel 5" or "memory 3": the level each had before, and which solo holds it.
  protected readonly held = new Map<string, { level: number; up: boolean }>();
  /**
   * The rate (RATE, its fader and TEMPO): a tempo for all sequences, in beats per minute, and
   * whether it counts. While it does, every sequence takes one step per beat.
   */
  readonly bpm = signal(DEFAULT_BPM);
  readonly rateOn = signal(false);
  // The taps of TEMPO that count, in milliseconds of the page (see desk/tempo.ts).
  protected taps: number[] = [];
  /** The autosave of the desk program: on or off, and how often; null while it is not known. */
  readonly autosave = signal<AutosaveOptions | null>(null);
  /** What the desk program does as it starts (on the PC only); null while it is not known. */
  readonly startOptions = signal<StartOptions | null>(null);
  /** The show the desk program kept when it stopped in the middle of it, while it waits for a choice; null otherwise. */
  readonly recovery = signal<RecoveryView | null>(null);
  /** The stage plan of the project: the lights of the rig and where they hang. */
  readonly stage = signal<StagePlan>(EMPTY_STAGE);
  /** False while the plan could not be fetched: a desk program from before stage plans. */
  readonly stageKnown = signal(false);
  /** The picture under the plan, as a data URL; null without one (or until it has come). */
  readonly stagePicture = signal<string | null>(null);
  /** The notes of the project, instructions for the show, as the Notes view wrote them (a little HTML); empty for none. */
  readonly notes = signal('');
  /** False while the notes could not be fetched: a desk program from before notes. */
  readonly notesKnown = signal(false);
  // The name of the picture that stagePicture holds or is being fetched.
  protected stagePictureId: string | null = null;
  // True once this page said that unsaved work was brought back.
  protected recoveryTold = false;

  /** True once the desk program answered Hello on the connection the page has now: one that goes takes it back. */
  protected readonly loaded = linkedSignal({ source: this.connection.online, computation: () => false });

  /**
   * True when the page is connected to the desk program and has received its state. After a connection that was away
   * only once the desk has answered again: until then the page shows the desk of before, and no key may go by that.
   */
  readonly online = computed(() => this.connection.online() && this.loaded());

  /** Fader moves waiting to be sent: one entry per fader, so only its newest value goes out. */
  protected readonly outbox = new Map<string, { method: HubMethod; args: unknown[] }>();
  // Effects: by number, the one that went to the desk program a moment ago (until EFFECT_SEND_MS is over) with the
  // change that waits for its turn; how many of this page's sends of each the desk program has not answered yet
  // (while any is out, the page's own copy counts over what the desk program tells, which may be an older one); and
  // when this page last moved a fader or live value of an effect, by "3 level", "3 speed" and so on.
  protected readonly effectSends = new Map<
    number,
    { waiting: Effect | null; timer: ReturnType<typeof setTimeout> }
  >();
  protected readonly effectsUnanswered = new Map<number, number>();
  protected readonly effectTouched = new Map<string, number>();
  /** Counts the asks for the window of Go to cue (a shortcut, the key Go to… of the Stack view): it opens on each. */
  readonly goToCueAsked = signal(0);
  // Sounds: by number, the one that went to the desk program a moment ago (until SOUND_SEND_MS is
  // over) with the change that waits for its turn; how many times this page changed each; and when
  // this page last moved a fader of one.
  protected readonly soundSends = new Map<
    number,
    { timer: ReturnType<typeof setTimeout>; waiting: Sound | null }
  >();
  protected readonly soundChanges = new Map<number, number>();
  protected readonly soundTouched = new Map<number, number>();
  protected outboxTimer: ReturnType<typeof setTimeout> | null = null;
  protected noticeTimer: ReturnType<typeof setTimeout> | null = null;

  /** Asks the backend to do something and shows its message if it refuses. */
  protected run<Method extends HubMethod>(method: Method, ...args: HubArgs<Method>): void {
    this.connection.invoke(method, ...args).catch((error: Error) => this.say(error.message));
  }

  // Moves of faders by hand on their way to the desk program (a channel, a memory, the master), by fader ("channel 3"):
  // the newest move that waits while one is on its way; and until when news of that fader from elsewhere is old.
  private readonly faderCalls = new Map<string, { next: (() => Promise<number | null | undefined>) | null }>();
  private readonly faderQuietUntil = new Map<string, number>();

  /**
   * Sends a move of a fader by hand: one call on its way for each fader, the newest move waiting for its answer, which
   * is the level the desk holds; the page takes it. While a call is on its way, and for a moment after it (the desk's
   * clock may have worked out a fade's level just before the hand won, and send it after the answer), what other
   * messages say of that fader is old news: a key pressed while a cue faded its fader once left the page at 52 to 70
   * where the desk held 255, and the next press sent full again. A call that is refused says why.
   */
  protected sendFader(key: string, call: () => Promise<number | null | undefined>, take: (level: number) => void): void {
    const busy = this.faderCalls.get(key);
    if (busy) {
      busy.next = call;
      return;
    }
    const entry: { next: (() => Promise<number | null | undefined>) | null } = { next: null };
    this.faderCalls.set(key, entry);
    const go = (send: () => Promise<number | null | undefined>): void => {
      send().then(
        (held) => {
          const after = entry.next;
          entry.next = null;
          if (after) {
            go(after);
            return;
          }
          this.faderCalls.delete(key);
          this.faderQuietUntil.set(key, Date.now() + FADER_QUIET_MS);
          if (typeof held === 'number') take(held);
        },
        (error: Error) => {
          this.faderCalls.delete(key);
          if (this.connection.online()) this.say(error.message);
        },
      );
    };
    go(call);
  }

  /** True while news of this fader from elsewhere is older than this page's own move of it (see sendFader). */
  protected faderNewsOld(key: string): boolean {
    return this.faderCalls.has(key) || Date.now() < (this.faderQuietUntil.get(key) ?? 0);
  }

  protected sendSoon<Method extends HubMethod>(
    key: string,
    method: Method,
    ...args: HubArgs<Method>
  ): void {
    this.outbox.set(key, { method, args });
    // A hidden page (another tab in front, the window covered or made small) has its timers run about once a second
    // by the browser: what it sends goes out at once instead, a controller's key or a beat on the PC's page too.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.flushOutbox();
      return;
    }
    this.outboxTimer ??= setTimeout(() => this.flushOutbox(), SEND_DELAY_MS);
  }

  protected flushOutbox(): void {
    const waiting = [...this.outbox.values()];
    this.dropOutbox();
    // each entry was typed when it went in (sendSoon)
    for (const { method, args } of waiting)
      this.connection.send(method, ...(args as HubArgs<typeof method>));
  }

  protected dropOutbox(): void {
    if (this.outboxTimer !== null) clearTimeout(this.outboxTimer);
    this.outboxTimer = null;
    this.outbox.clear();
    // a fader move waiting behind one on its way would come after Clear, or after the stack went live
    for (const call of this.faderCalls.values()) call.next = null;
  }

  /** Shows a few words for the owner, as the desk's own notices are shown. */
  tell(text: string, ms = NOTICE_MS): void {
    this.say(text, ms);
  }

  protected say(text: string, ms = NOTICE_MS): void {
    this.notice.set(text);
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.notice.set(''), ms);
  }

  /**
   * Keeps the layout in step with the size of the window: the number of faders in a row, and
   * the classes on <html> ("medium", "narrow", "mobile", "phone") that the style sheets go by. The
   * limits are the page's pixels: a page zoomed to 120 % (Settings) has fewer of them in the
   * window, and the browser's media queries count the window's, so they are zoomed with it.
   */
  protected followWindowSize(): void {
    if (typeof matchMedia !== 'function') return; // not in a browser, for example in the tests

    const classes = document.documentElement.classList;
    let forget = (): void => undefined;
    const follow = (zoom: number): void => {
      const below = (pixels: number): number => pixels * zoom - 0.02; // "narrower than", also for half pixels
      const medium = matchMedia(`(max-width: ${below(MEDIUM_BELOW_PX)}px)`);
      const narrow = matchMedia(`(max-width: ${below(NARROW_BELOW_PX)}px)`);
      const mobile = matchMedia(
        `(max-width: ${below(MOBILE_BELOW_WIDTH_PX)}px), (max-height: ${below(MOBILE_BELOW_HEIGHT_PX)}px)`,
      );
      const phone = matchMedia(`(max-width: ${below(PHONE_BELOW_PX)}px)`);
      const queries = [medium, narrow, mobile, phone];

      const update = (): void => {
        this.windowStripsPerRow.set(medium.matches ? STRIPS_PER_ROW_MEDIUM : STRIPS_PER_ROW_WIDE);
        this.mobile.set(mobile.matches);
        this.phone.set(phone.matches);
        classes.toggle('medium', medium.matches);
        classes.toggle('narrow', narrow.matches);
        classes.toggle('mobile', mobile.matches);
        classes.toggle('phone', phone.matches);
      };

      forget();
      update();
      for (const query of queries) query.addEventListener('change', update);
      forget = () => {
        for (const query of queries) query.removeEventListener('change', update);
      };
    };

    // At once for the page as it starts, and again whenever the zoom changes.
    let followed = this.settings.zoom();
    follow(followed);
    effect(() => {
      const zoom = this.settings.zoom();
      if (zoom === followed) return;
      followed = zoom;
      follow(zoom);
    });
  }
}
