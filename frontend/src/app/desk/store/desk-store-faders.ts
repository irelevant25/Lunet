import { LightGroup, MAX_LEVEL, MEMORY_COUNT, StageLight } from '../desk-types';
import { IDLE, MemoryContent } from '../function-mode';
import {
  cellColor,
  cellColorChanges,
  cellDimmers,
  cellLevel,
  cellLevelChanges,
  colorChanges,
  colorChannelsOf,
  ColorMix,
  hasDimmer,
  intensityChanges,
  intensityOf,
  LevelChanges,
  MixCell,
  mixedColor,
  mixesColor,
  mixOfChanges,
  mixToScale,
  panTiltOf,
  positionChanges,
  shutterClosing,
  shutterOpening,
  typeOf,
  wheelSlotFor,
} from '../../fixtures/fixtures';
import { universeStart } from '../universes';
import { withItem, zeros } from './desk-store-helpers';
import { DeskStoreState } from './desk-store-state';
import { signal } from '@angular/core';

/** How long the page offers Put it back after its Clear: the desk keeps what Clear cleared for 10 seconds. */
export const PUT_BACK_MS = 10_000;

/**
 * A layer of DeskStore: the pages of channels and memories, the faders and the master, fixtures and
 * groups, the notes under the faders, a level of a look on the Memories view, the independent keys
 * of channels and memories, Black out and Clear.
 */
export abstract class DeskStoreFaders extends DeskStoreState {
  /** True for the seconds after this page's Clear: Put it back is offered at the bottom of the page. */
  readonly putBackOffered = signal(false);
  private putBackTimer: ReturnType<typeof setTimeout> | undefined;

  /** Shows the page of channels that starts at `first`. */
  showChannelPage(first: number): void {
    this.wantedChannel.set(first);
  }

  /** Shows the first page of a universe's channels (its U key on Main). */
  showUniverse(universe: number): void {
    if (universe >= 1 && universe <= this.universes())
      this.wantedChannel.set(universeStart(universe));
  }

  /**
   * Chooses the universe the desk shows, for every view that shows one universe at a time (Main, Memories,
   * Patch): one choice for all of them, which stays as the views change. Main keeps its page of channels
   * when it shows that universe already, and shows its first page otherwise.
   */
  chooseUniverse(universe: number): void {
    if (universe !== this.shownUniverse()) this.showUniverse(universe);
  }

  /** Shows the page of memories that starts at `first`. */
  showMemoryPage(first: number): void {
    this.wantedMemory.set(first);
  }

  setChannel(channel: number, level: number): void {
    if (this.channels()[channel - 1] === level) return;
    this.channels.update((levels) => withItem(levels, channel - 1, level));
    this.claimChannel(channel);
    if (this.roles().attribute[channel - 1]) this.ownClaimAt = performance.now();
    this.sendFader(`channel ${channel}`, () => this.connection.invoke('SetChannel', channel, level), (held) =>
      this.channels.update((levels) => (levels[channel - 1] === held ? levels : withItem(levels, channel - 1, held))),
    );
  }

  setMemoryLevel(memory: number, level: number): void {
    if (this.memoryLevels()[memory - 1] === level) return;
    if (level > 0 && this.memoryLevels()[memory - 1] === 0) this.ownClaimAt = performance.now();
    this.claimMemory(memory, level);
    this.memoryLevels.update((levels) => withItem(levels, memory - 1, level));
    this.sendFader(`memory ${memory}`, () => this.connection.invoke('SetMemoryLevel', memory, level), (held) =>
      this.memoryLevels.update((levels) => (levels[memory - 1] === held ? levels : withItem(levels, memory - 1, held))),
    );
  }

  // A channel fader that moves takes its channel, if that is an attribute of a light.
  protected claimChannel(channel: number): void {
    if (!this.roles().attribute[channel - 1]) return;
    this.channelClaims.update((claims) => withItem(claims, channel - 1, ++this.claimCount));
  }

  // A memory fader that leaves zero takes the lights its memory holds. Call before the level changes.
  protected claimMemory(memory: number, level: number): void {
    if (level === 0 || this.memoryLevels()[memory - 1] !== 0) return;
    this.memoryClaims.update((claims) => withItem(claims, memory - 1, ++this.claimCount));
  }

  /** Sets many channel faders at once, each as if it was moved. */
  setChannels(changes: LevelChanges): void {
    for (const [channel, level] of changes) this.setChannel(channel, level);
  }

  /** The intensity of a fixture as the faders show it, 0 to 255: its dimmer, or its strongest color. */
  fixtureIntensity(light: StageLight): number {
    return intensityOf(light, this.shownChannels());
  }

  /**
   * A fixture to another intensity: its dimmers, or its colors keeping their mix (from dark:
   * the color it had last, or white); a moving head's shutter opens with it, and closes again with
   * it at zero, unless a look gives the shutter now.
   */
  setFixtureIntensity(light: StageLight, level: number): void {
    const shown = this.shownChannels();
    const type = typeOf(this.stage(), light);
    const color = mixedColor(light, shown);
    if (color) this.lastColors.set(light.id, color);
    const mix = hasDimmer(light) ? undefined : this.keepMix(`light ${light.id}`, colorChannelsOf(light), shown);
    const changes = new Map(
      intensityChanges(light, type, level, shown, this.lastColors.get(light.id) ?? null, mix),
    );
    if (level === 0)
      for (const [channel, value] of shutterClosing(light, type, shown))
        if (this.channelGives(channel)) changes.set(channel, value);
    this.setChannels(changes);
  }

  /** The intensity of a fixture by its own faders, 0 to 255, whatever a memory or an effect gives it. */
  fixtureOwnIntensity(light: StageLight): number {
    return intensityOf(light, this.channels());
  }

  /**
   * The key of a fixture: to full, and to zero when its own faders give it light, as a channel's key on Main goes by
   * the channel's own fader. By the level shown, a memory that held the light up made the key ask for zero, which the
   * light's own faders had already.
   */
  toggleFixture(light: StageLight): void {
    this.setFixtureIntensity(light, this.fixtureOwnIntensity(light) > 0 ? 0 : MAX_LEVEL);
  }

  /**
   * A number for a new light (or group) that no light (or group) has, and nothing else of the project names: a step of
   * the sequences or the stack, an effect, a control of the console or a place of a preset that was made for a light
   * that is gone must not come to play a new one.
   */
  nextLightId(): number {
    return this.nextId('fixture', this.stage().lights);
  }

  nextGroupId(): number {
    return this.nextId('group', this.stage().groups);
  }

  protected nextId(target: 'fixture' | 'group', items: readonly { id: number }[]): number {
    return Math.max(0, ...items.map((item) => item.id), ...this.numbersNamed(target)) + 1;
  }

  /** The lights (or groups) that the project names somewhere, those that are gone from the stage too. */
  protected numbersNamed(target: 'fixture' | 'group'): number[] {
    const steps = [
      ...Object.values(this.sequences()).flatMap((sequence) => sequence.steps),
      ...this.stack().steps,
    ];
    const effects = this.effects().flatMap((effect) => [effect, ...(effect.layers ?? [])]);
    return [
      ...steps.filter((step) => step.target === target).map((step) => step.number),
      ...(target === 'group'
        ? effects.map((effect) => effect.group ?? 0)
        : effects.flatMap((effect) => effect.lights)),
    ];
  }

  /**
   * A fixture in a color (red, green and blue, 0 to 255): its color channels mix it; one that mixes
   * none and has a color wheel turns it to the slot nearest the color. A fixture that is dark comes
   * up to full with it, so that the color shows.
   */
  setFixtureColor(light: StageLight, color: [number, number, number]): void {
    this.setChannels(this.fixtureColorChanges(light, color));
  }

  /**
   * The channel levels that put a fixture in a color, as setFixtureColor does, without moving them yet; `shown`, the
   * levels that tell whether it is dark (what the faders show, by default).
   */
  fixtureColorChanges(
    light: StageLight,
    color: [number, number, number],
    shown: readonly number[] = this.shownChannels(),
  ): Map<number, number> {
    this.lastColors.set(light.id, color);
    // the picked color is the mix from now on, at full scale, whatever level it is picked at
    this.colorMixes.set(`light ${light.id}`, mixOfChanges(colorChanges(light, color, MAX_LEVEL)));
    const intensity = intensityOf(light, shown);
    const type = typeOf(this.stage(), light);
    const changes = new Map<number, number>();
    const slot = mixesColor(light) ? null : wheelSlotFor(light, type, color);
    if (slot) changes.set(slot.channel, slot.value);
    if (hasDimmer(light)) {
      for (const [channel, level] of colorChanges(light, color, MAX_LEVEL))
        changes.set(channel, level);
      if (intensity === 0)
        for (const [channel, level] of intensityChanges(light, type, MAX_LEVEL, shown, color))
          changes.set(channel, level);
    } else {
      for (const [channel, level] of colorChanges(light, color, intensity || MAX_LEVEL))
        changes.set(channel, level);
      for (const [channel, level] of shutterOpening(light, type, shown))
        changes.set(channel, level);
    }
    return changes;
  }

  /** Points a moving head: pan `x` and tilt `y`, each from 0 to 1. */
  setFixturePosition(light: StageLight, x: number, y: number): void {
    this.setChannels(this.fixturePositionChanges(light, x, y));
  }

  /** The channel levels that point a moving head there, without moving them yet; none for a light that does not move. */
  fixturePositionChanges(light: StageLight, x: number, y: number): Map<number, number> {
    const axes = panTiltOf(light, typeOf(this.stage(), light));
    return axes ? new Map(positionChanges(axes, x, y)) : new Map();
  }

  /**
   * One cell of a fixture in a color (the Patch view's "Colors as one" and the choices of a color channel): its red,
   * green, blue, white and amber mix it at the level the cell has, full when it is dark; its UV stays as it is. The
   * dimmer that dims the cell (the light's, or the cell's own on a bar of a dimmer for each) comes up to full when it is
   * at zero, so that the color shows, and a closed shutter opens, as with setFixtureColor; other cells stay as they are.
   */
  setCellColor(light: StageLight, cell: MixCell, color: [number, number, number]): void {
    if (cell.length === 0) return;
    const shown = this.shownChannels();
    const type = typeOf(this.stage(), light);
    this.lastCellColors.set(cell[0].channel, color);
    this.colorMixes.set(`cell ${cell[0].channel}`, mixOfChanges(cellColorChanges(cell, color, MAX_LEVEL)));
    const changes = new Map(cellColorChanges(cell, color, cellLevel(cell, shown) || MAX_LEVEL));
    const dimmers = cellDimmers(light, cell);
    const dark = dimmers.length > 0 && dimmers.every((channel) => (shown[channel - 1] ?? 0) === 0);
    if (dark) for (const channel of dimmers) changes.set(channel, MAX_LEVEL);
    if (dimmers.length === 0 || dark) {
      for (const [channel, level] of shutterOpening(light, type, shown)) changes.set(channel, level);
    }
    this.setChannels(changes);
  }

  /**
   * One cell's colors to a level (the fader of "Colors as one" on the Patch view): they keep their mix, and from dark
   * come up in the color the cell had last, or white. Its UV, its dimmer and its shutter stay as they are, as with
   * the faders of its channels.
   */
  setCellLevel(cell: MixCell, level: number): void {
    if (cell.length === 0) return;
    const shown = this.shownChannels();
    const now = cellColor(cell, shown);
    if (now) this.lastCellColors.set(cell[0].channel, now);
    const mix = this.keepMix(`cell ${cell[0].channel}`, cell.map((part) => part.channel), shown);
    this.setChannels(cellLevelChanges(cell, level, shown, this.lastCellColors.get(cell[0].channel) ?? null, mix));
  }

  // The mix a fader of colors works its levels out from, kept at full scale (see mixToScale): taken down slowly and up
  // again, a mix comes back as it was.
  private keepMix(key: string, channels: readonly number[], shown: readonly number[]): ColorMix | undefined {
    const mix = mixToScale(channels, shown, this.colorMixes.get(key));
    if (mix) this.colorMixes.set(key, mix);
    return mix;
  }

  /** The lights of a group, as the plan has them now. */
  groupLights(group: LightGroup): StageLight[] {
    const lights = this.stage().lights;
    return group.lights.flatMap((id) => lights.filter((light) => light.id === id));
  }

  /** The intensity of a group: that of its brightest light. */
  groupIntensity(group: LightGroup): number {
    return Math.max(0, ...this.groupLights(group).map((light) => this.fixtureIntensity(light)));
  }

  /** The fader of a group: every light of it to this intensity, each in its own color. */
  setGroupIntensity(group: LightGroup, level: number): void {
    for (const light of this.groupLights(group)) this.setFixtureIntensity(light, level);
  }

  /** The key of a group: all its lights to full, and to zero when the own faders of any give light. */
  toggleGroup(group: LightGroup): void {
    const own = Math.max(0, ...this.groupLights(group).map((light) => this.fixtureOwnIntensity(light)));
    this.setGroupIntensity(group, own > 0 ? 0 : MAX_LEVEL);
  }

  setMaster(level: number): void {
    if (this.master() === level) return;
    this.master.set(level);
    this.sendFader('master', () => this.connection.invoke('SetMaster', level), (held) => this.master.set(held));
  }

  // A note arrives here as joinNote made it. It is not trimmed again: a note with text only in
  // its second line starts with the line separator, and trimming would take that away.
  setChannelNote(channel: number, note: string): void {
    if (this.channelNotes()[channel - 1] === note) return;
    this.channelNotes.update((notes) => withItem(notes, channel - 1, note));
    this.run('SetChannelNote', channel, note);
  }

  setMemoryNote(memory: number, note: string): void {
    if (this.memoryNotes()[memory - 1] === note) return;
    this.memoryNotes.update((notes) => withItem(notes, memory - 1, note));
    this.run('SetMemoryNote', memory, note);
  }

  /**
   * Changes the level one channel has in the look of a memory, from the table of the Memories
   * view: shown at once, and the desk program tells every page that one level (MemoryChannelChanged).
   * An empty memory gets a look with only that channel (a 0 leaves it empty); a memory that holds a
   * sequence is changed on the Sequences view instead.
   */
  setMemoryChannel(memory: number, channel: number, level: number): void {
    if (this.live() || this.memorySequence()[memory - 1]) return;
    const look = this.memoryLooks()[memory];
    if (look ? look[channel - 1] === level : level === 0) return;

    this.takeMemoryChannel(memory, channel, level);
    this.run('SetMemoryChannel', memory, channel, level);
  }

  /**
   * Gives several channels of the look of a memory one level, from a range chosen in the table of the Memories view:
   * shown at once, one step of Undo, and the desk program tells every page the channels that changed
   * (MemoryChannelsChanged). An empty memory gets a look with those channels (a 0 leaves it empty).
   */
  setMemoryChannels(memory: number, channels: readonly number[], level: number): void {
    if (this.live() || this.memorySequence()[memory - 1] || channels.length === 0) return;
    const look = this.memoryLooks()[memory];
    if (channels.every((channel) => (look ? look[channel - 1] === level : level === 0))) return;

    this.takeMemoryChannels(memory, channels, level);
    this.run('SetMemoryChannels', memory, [...channels], level);
  }

  /** Several channels of the look of a memory at one level, from the desk program or this page. */
  protected takeMemoryChannels(memory: number, channels: readonly number[], level: number): void {
    const looks = this.memoryLooks();
    const look = looks[memory];
    if (channels.every((channel) => (look ? look[channel - 1] === level : level === 0))) return;

    const changed = (look ?? zeros(this.channelCount())).slice();
    for (const channel of channels) changed[channel - 1] = level;
    this.memoryLooks.set({ ...looks, [memory]: changed });
    if (!look) this.markStored(memory, 'look');
  }

  /** One level of the look of a memory, from the desk program or this page: the copy of the look follows. */
  protected takeMemoryChannel(memory: number, channel: number, level: number): void {
    const looks = this.memoryLooks();
    const look = looks[memory];
    if (look ? look[channel - 1] === level : level === 0) return;

    const changed = (look ?? zeros(this.channelCount())).slice();
    changed[channel - 1] = level;
    this.memoryLooks.set({ ...looks, [memory]: changed });
    if (!look) this.markStored(memory, 'look');
  }

  /**
   * Channel faders the desk program moved at once (a cue of many lights): each as one ChannelChanged would, but the
   * levels change in one go. A fader this page moved just now keeps the level it was given.
   */
  protected takeChannels(channels: readonly number[], levels: readonly number[]): void {
    const fresh = channels
      .map((channel, at) => ({ channel, level: levels[at] }))
      .filter(({ channel, level }) => level !== undefined && !this.faderNewsOld(`channel ${channel}`));
    if (fresh.length === 0) return;

    this.channels.update((all) => {
      const changed = all.slice();
      for (const { channel, level } of fresh) changed[channel - 1] = level;
      return changed;
    });
    for (const { channel } of fresh) this.claimChannel(channel);
  }

  /**
   * A channel key of the independents switches its channel: to zero when it is up, to full when
   * it is at zero. While a solo is lit the key holds its fader instead, while it is held (holdIndependent).
   */
  toggleIndependent(key: number): void {
    if (this.soloMode()) return;
    const channel = this.independents()[key - 1];
    this.setChannel(channel, this.channels()[channel - 1] > 0 ? 0 : MAX_LEVEL);
  }

  /** A memory key of the independents switches the fader of its memory, the same way. */
  toggleMemoryIndependent(key: number): void {
    if (this.soloMode()) return;
    const memory = this.memoryIndependents()[key - 1];
    this.setMemoryLevel(memory, this.memoryLevels()[memory - 1] > 0 ? 0 : MAX_LEVEL);
  }

  /** Binds a channel key of the independents to another channel. */
  setIndependent(key: number, channel: number): void {
    if (this.independents()[key - 1] === channel) return;
    this.independents.update((channels) => withItem(channels, key - 1, channel));
    this.run('SetIndependent', key, channel);
  }

  /** Binds a memory key of the independents to another memory. */
  setMemoryIndependent(key: number, memory: number): void {
    if (this.memoryIndependents()[key - 1] === memory) return;
    this.memoryIndependents.update((memories) => withItem(memories, key - 1, memory));
    this.run('SetMemoryIndependent', key, memory);
  }

  /** Blackout sends zero to every address but leaves the desk as it is. */
  toggleBlackout(): void {
    const on = !this.blackout();
    this.blackout.set(on);
    this.connection.send('SetBlackout', on);
  }

  /** Cancels an unfinished function and brings every channel fader and memory fader to zero. */
  clear(): void {
    this.mode.set(IDLE);
    this.dropOutbox(); // fader moves that are still waiting must not arrive after the clear
    this.channels.set(zeros(this.channelCount()));
    this.memoryLevels.set(zeros(MEMORY_COUNT));
    this.run('Clear');

    // a wrong press in a show has its way back for a few seconds
    this.putBackOffered.set(true);
    clearTimeout(this.putBackTimer);
    this.putBackTimer = setTimeout(() => this.putBackOffered.set(false), PUT_BACK_MS);
  }

  /** Puts back what Clear cleared: the faders, the stack where it stood, the sequences, effects and sounds. */
  async putBackCleared(): Promise<void> {
    this.putBackOffered.set(false);
    clearTimeout(this.putBackTimer);
    try {
      if (!(await this.connection.invoke('PutBackCleared'))) this.say('Too late: Clear is put back within 10 seconds only.');
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * Gives the memory's key its look right away: lit or not, red or running into yellow. The
   * backend confirms with the full state a moment later.
   */
  protected markStored(memory: number, holds: MemoryContent): void {
    this.memoryStored.update((flags) => withItem(flags, memory - 1, holds !== 'nothing'));
    this.memorySequence.update((flags) => withItem(flags, memory - 1, holds === 'sequence'));
  }

  /** The looks of some memories again, which were stored, copied or emptied; the others stay as the page has them. */
  protected async fetchLooksOf(memories: readonly number[]): Promise<void> {
    if (!this.memoryLooksKnown()) return this.fetchMemoryLooks();
    try {
      const looks = (await this.connection.invoke('GetMemoriesOf', memories)) ?? {};
      this.memoryLooks.update((all) => {
        const next = { ...all };
        for (const memory of memories) {
          if (looks[memory]) next[memory] = looks[memory];
          else delete next[memory];
        }
        return next;
      });
    } catch {
      return this.fetchMemoryLooks();
    }
  }

  protected async fetchMemoryLooks(): Promise<void> {
    try {
      this.memoryLooks.set((await this.connection.invoke('GetMemories')) ?? {});
      this.memoryLooksKnown.set(true);
    } catch {
      // An older desk program does not know the question. Then no fader follows a memory.
      this.memoryLooks.set({});
      this.memoryLooksKnown.set(false);
    }
  }
}
