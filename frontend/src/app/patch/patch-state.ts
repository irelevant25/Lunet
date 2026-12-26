import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DeskConnection } from '../desk/desk-connection';
import { DeskStore } from '../desk/desk-store';
import type { LightsInfo } from '../desk/hub-contract';
import { FixtureType, StageLight, StagePlan } from '../desk/desk-types';
import { channelSpan, universeOf, universeStart } from '../desk/universes';
import {
  LibraryEntry,
  LibraryFixture,
  LibraryMode,
  libraryFixture,
  libraryIndex,
} from '../fixtures/fixture-library';
import { NEW_HEAD_HOME, typeOf } from '../fixtures/fixtures';
import { LIGHT_TYPES, LightType, channelRange, lettersOf, formOf } from '../stage/stage-lights';
import {
  blockerAt,
  curvesKept,
  freeAddress,
  goneCurvesSaid,
  lastChannel,
  nextMark,
  nextName,
} from './patch';

/** A light of the list at the left of the Patch view: a generic one of letters, or one of a library. */
export type PatchItem =
  | {
      readonly kind: 'generic';
      readonly key: string;
      readonly name: string;
      readonly type: LightType;
      readonly letters: string;
    }
  | { readonly kind: 'library'; readonly key: string; readonly entry: LibraryEntry };

/** The generic lights: one of each kind the form of a light knows, as a light of one cell. */
export const GENERIC_ITEMS: readonly PatchItem[] = LIGHT_TYPES.filter(
  (type) => type.type !== 'letters',
).map((type) => ({
  kind: 'generic' as const,
  key: `generic:${type.type}`,
  name: type.type === 'device' ? 'Hazer, mirror ball' : type.label,
  type: type.type,
  letters: type.cell,
}));

/** What new generic lights are called, numbered: "Dimmer 1", "RGBW 2", "Hazer 1". */
const GENERIC_NAMES: Readonly<Partial<Record<LightType, string>>> = {
  dimmer: 'Dimmer',
  device: 'Hazer',
};

/** What is dragged over the map: a light of the list (several of it, one after another), or a light of the patch. */
export type PatchDrag =
  | {
      readonly kind: 'item';
      readonly item: PatchItem;
      readonly mode: string | null;
      readonly size: number;
    }
  | { readonly kind: 'light'; readonly id: number; readonly size: number; readonly offset: number };

/** A sentence of the view: what a change did, or why it was not done. */
export interface PatchMessage {
  readonly text: string;
  readonly bad: boolean;
}

/**
 * What the parts of the Patch view share: the universe shown, the light chosen, the light of the
 * list chosen for Add, what is being dragged, and the lists of lights the desk program carries.
 * Every change of the patch goes to the plan at once (DeskStore.setStage), as on the Stage view.
 */
@Injectable()
export class PatchState {
  private readonly store = inject(DeskStore);
  private readonly connection = inject(DeskConnection);

  /** The universe the map and the faders show: the desk's, which the U keys of Main and Memories choose too. */
  readonly universe = computed(() => this.store.shownUniverse());
  /** The light chosen on the map; null for none. */
  readonly chosenId = signal<number | null>(null);
  readonly message = signal<PatchMessage | null>(null);

  /** The light of the list that Add puts in the patch, and its mode (a light of a library). */
  readonly picked = signal<PatchItem>(GENERIC_ITEMS[0]);
  readonly pickedMode = signal<string | null>(null);

  /** What is dragged over the map, and the address under the pointer; null while nothing is. */
  readonly dragging = signal<PatchDrag | null>(null);
  readonly hover = signal<number | null>(null);

  /** Every light of both libraries the desk program carries; null until they have come. */
  readonly entries = signal<LibraryEntry[] | null>(null);
  /** When the lists were listed, and how many each has; null until they have come. */
  readonly info = signal<LightsInfo | null>(null);
  /** Why the lists could not be read; empty while they could. */
  readonly libraryError = signal('');
  /** While the desk program looks for newer lists: how far it is ("120 of 300 files"); null otherwise. */
  readonly updating = signal<string | null>(null);

  // The lights of the libraries read so far, by their source: read once each.
  private readonly fixtures = new Map<string, Promise<LibraryFixture>>();

  readonly lights = computed(() => this.store.stage().lights);
  /** True while the patch cannot be changed: the stack is live, or the desk program keeps no plan. */
  readonly locked = computed(() => !this.store.stageKnown() || this.store.live());
  readonly chosen = computed(
    () => this.lights().find((light) => light.id === this.chosenId()) ?? null,
  );

  constructor() {
    // Another page looked for newer lists, or this one did: they are read again.
    effect(() => {
      const news = this.store.lightsInfo();
      if (news) untracked(() => void this.loadLibrary());
    });
  }

  /** Shows a universe on the map and the faders, and on Main and Memories too. */
  showUniverse(universe: number): void {
    this.store.chooseUniverse(universe);
  }

  /** Reads the lists of lights the desk program carries. */
  async loadLibrary(): Promise<void> {
    try {
      const index = await libraryIndex();
      this.entries.set(index.entries);
      this.info.set(index.info);
      this.libraryError.set('');
    } catch (error) {
      this.libraryError.set(error instanceof Error ? error.message : String(error));
    }
  }

  /** A light of a library with all its modes and channels, read once. */
  fixture(source: string): Promise<LibraryFixture> {
    let read = this.fixtures.get(source);
    if (!read) {
      read = libraryFixture(source);
      this.fixtures.set(source, read);
      read.catch(() => this.fixtures.delete(source));
    }
    return read;
  }

  /** Asks the desk program to look for newer lists on the internet (on the PC it runs on). */
  async lookForNewerLists(): Promise<void> {
    if (this.updating() !== null) return;
    this.updating.set('Asking GitHub…');
    try {
      const last = await this.connection.follow('UpdateLights', (step) => {
        if (step.total > 0) this.updating.set(`${step.done} of ${step.total} files`);
      });
      this.say(last?.said ?? 'The lists are up to date.', false);
      await this.loadLibrary();
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error), true);
    } finally {
      this.updating.set(null);
    }
  }

  /** Back to the lists Lunet carries, as it came: the newer lists go (on the PC the desk program runs on). */
  async useBuiltInLists(): Promise<void> {
    try {
      await this.connection.invoke('UseBuiltInLights');
      this.say('The lists that came with Lunet are in use again.', false);
      await this.loadLibrary();
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error), true);
    }
  }

  say(text: string, bad: boolean): void {
    this.message.set({ text, bad });
  }

  /** How many channels a light of the list has in a mode (its first mode, without one). */
  sizeOf(item: PatchItem, mode: string | null): number {
    if (item.kind === 'generic') return item.letters.length;
    const modes = item.entry.modes ?? [];
    return (modes.find((each) => each.name === mode) ?? modes[0])?.channels ?? 1;
  }

  /** The mode of a light of the list: the one picked for it, or its first. */
  modeOf(item: PatchItem): string | null {
    if (item.kind === 'generic') return null;
    const picked = this.picked();
    if (picked.key === item.key && this.pickedMode()) return this.pickedMode();
    return item.entry.modes?.[0]?.name ?? null;
  }

  /**
   * Puts a light of the list in the patch: at `at`, where it must fit; without an address on the first
   * free channels of the universe shown. It is chosen. Says what it did, or why it could not.
   */
  async add(item: PatchItem, mode: string | null, at: number | null): Promise<void> {
    if (this.locked()) return;
    let kind: { channels: string; type?: { fixture: LibraryFixture; mode: LibraryMode } };
    try {
      kind = await this.kindOf(item, mode);
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error), true);
      return;
    }

    const size = kind.channels.length;
    const channels = this.store.channelCount();
    let plan = this.store.stage();
    if (at !== null) {
      const blocker = blockerAt(plan.lights, at, size, channels);
      if (blocker !== null) {
        this.say(`Not at ${channelSpan(at, at)}: ${whyNot(blocker, size, at)}.`, true);
        return;
      }
    }

    const address = at ?? freeAddress(plan.lights, size, channels, universeStart(this.universe()));
    if (address === null) {
      this.say(
        `There are no ${size} free channels after one another: take a light out, or add a universe in Settings.`,
        true,
      );
      return;
    }
    let typeId: number | null = null;
    if (kind.type) ({ plan, typeId } = withType(plan, kind.type.fixture, kind.type.mode));
    // a head rests in the middle of its pan and tilt, so that hung facing the audience it swings both ways
    const head = /[PT]/.test(kind.channels);
    const light: StageLight = {
      id: Math.max(this.store.nextLightId(), ...plan.lights.map((other) => other.id + 1)),
      name: nextName(plan.lights, baseName(item, kind.type?.fixture)),
      address,
      channels: kind.channels,
      color: null,
      places: [],
      type: typeId,
      mark: nextMark(plan.lights),
      ...(head ? { homePan: NEW_HEAD_HOME, homeTilt: NEW_HEAD_HOME } : {}),
    };
    this.store.setStage({ ...plan, lights: [...plan.lights, light] });
    this.chosenId.set(light.id);
    this.showUniverse(universeOf(address));
    this.say(
      `${light.name} is on ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(light)}.`,
      false,
    );
  }

  /** Moves a light to another address, if it fits there. True when it moved. */
  move(light: StageLight, address: number): boolean {
    // pushed before channel 1 it stays at channel 1: it was refused with a sentence of 510 (U0). One that would run past the
    // end of its universe is still refused, with why.
    address = Math.max(1, address);
    if (address === light.address) return true;
    if (this.locked()) return false;
    const blocker = blockerAt(
      this.lights(),
      address,
      light.channels.length,
      this.store.channelCount(),
      light.id,
    );
    if (blocker !== null) {
      this.say(
        `${light.name || 'The light'} cannot go to ${channelSpan(address, address)}: ${whyNot(blocker, light.channels.length, address)}.`,
        true,
      );
      return false;
    }
    this.change(light, { address });
    this.showUniverse(universeOf(address));
    this.say(
      `${light.name || 'The light'} is on ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange({ ...light, address })}.`,
      false,
    );
    return true;
  }

  /**
   * Gives a light other channels (another mode, kind or number of cells): where they do not fit, it moves to the first
   * free channels after it. The curves of its channels go with what the channels do; one that finds no such channel is
   * gone, and the page says so. False when it could not have them: the field that asked goes back.
   */
  rechannel(
    light: StageLight,
    channels: string,
    type: number | null,
    plan = this.store.stage(),
  ): boolean {
    if (this.locked()) return false;
    const count = this.store.channelCount();
    let address = light.address;
    if (blockerAt(plan.lights, address, channels.length, count, light.id) !== null) {
      const free =
        freeAddress(plan.lights, channels.length, count, light.address, light.id) ??
        freeAddress(plan.lights, channels.length, count, 1, light.id);
      if (free === null) {
        this.say(
          `There are no ${channels.length} free channels after one another for ${light.name || 'the light'}.`,
          true,
        );
        return false;
      }
      address = free;
    }
    const before = typeOf(plan, light);
    const { curves, gone } = curvesKept(
      light,
      before,
      channels,
      plan.types.find((each) => each.id === type),
    );
    const changed = {
      ...light,
      channels,
      type,
      address,
      color: type === null ? light.color : null,
      ...(light.curves ? { curves } : {}),
    };
    this.store.setStage(
      pruned({
        ...plan,
        lights: plan.lights.map((other) => (other.id === light.id ? changed : other)),
      }),
    );
    this.showUniverse(universeOf(address));
    const now =
      address === light.address
        ? `${light.name || 'The light'} has ${channels.length === 1 ? '1 channel' : `${channels.length} channels`} now: ${channelRange(changed)}.`
        : `${light.name || 'The light'} moved to channels ${channelRange(changed)}: its ${channels.length} channels did not fit at ${channelSpan(light.address, light.address)}.`;
    this.say([now, goneCurvesSaid(light, before, gone)].filter(Boolean).join(' '), false);
    return true;
  }

  /** A generic light becomes another kind, or gets another dimmer or number of cells. False when it could not. */
  regeneric(
    light: StageLight,
    type: LightType,
    dimmer?: 'none' | 'first' | 'last',
    cells?: number,
  ): boolean {
    const form = formOf(light.channels);
    const next = { ...form, type, ...(dimmer ? { dimmer } : {}), ...(cells ? { cells } : {}) };
    if (type !== form.type) next.cells = cells ?? 1;
    return this.rechannel(light, lettersOf(next, light.channels), null);
  }

  /** A light of a library in another of its modes. False when it could not. */
  async remode(light: StageLight, type: FixtureType, modeName: string): Promise<boolean> {
    try {
      const fixture = await this.fixture(type.source);
      const mode = fixture.modes.find((each) => each.name === modeName);
      if (!mode) return false;
      const { plan, typeId } = withType(this.store.stage(), fixture, mode);
      return this.rechannel(light, mode.channels.map((channel) => channel.code).join(''), typeId, plan);
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error), true);
      return false;
    }
  }

  /** A copy of a light, on the first free channels after it, not on the plan; it is chosen. */
  copyAfter(light: StageLight): void {
    if (this.locked()) return;
    const plan = this.store.stage();
    const address = freeAddress(
      plan.lights,
      light.channels.length,
      this.store.channelCount(),
      lastChannel(light) + 1,
    );
    if (address === null) {
      this.say(
        `There are no ${light.channels.length} free channels after ${light.name || 'the light'}: take a light out, or add a universe in Settings.`,
        true,
      );
      return;
    }
    const copy: StageLight = {
      ...light,
      id: Math.max(this.store.nextLightId(), ...plan.lights.map((other) => other.id + 1)),
      name: nextName(plan.lights, light.name || 'Light'),
      address,
      places: [],
      mark: nextMark(plan.lights),
    };
    this.store.setStage({ ...plan, lights: [...plan.lights, copy] });
    this.chosenId.set(copy.id);
    this.showUniverse(universeOf(address));
    this.say(
      `${copy.name} is on ${copy.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(copy)}; the Stage view puts it on the plan.`,
      false,
    );
  }

  /** Takes a light out of the patch: off the plan and out of its groups too. Undo brings it back. */
  takeOut(light: StageLight): void {
    if (this.locked()) return;
    const plan = this.store.stage();
    this.store.setStage(
      pruned({
        ...plan,
        lights: plan.lights.filter((other) => other.id !== light.id),
        groups: plan.groups.map((group) => ({
          ...group,
          lights: group.lights.filter((member) => member !== light.id),
        })),
      }),
    );
    this.chosenId.set(null);
    this.say(`${light.name || 'The light'} is out of the patch; Undo brings it back.`, false);
  }

  change(light: StageLight, changes: Partial<StageLight>): void {
    if (this.locked()) return;
    const plan = this.store.stage();
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((other) =>
        other.id === light.id ? { ...other, ...changes } : other,
      ),
    });
  }

  // The channels of a light of the list in a mode, and its kind from the library.
  private async kindOf(
    item: PatchItem,
    mode: string | null,
  ): Promise<{ channels: string; type?: { fixture: LibraryFixture; mode: LibraryMode } }> {
    if (item.kind === 'generic') return { channels: item.letters };
    const fixture = await this.fixture(item.entry.source);
    const chosen = fixture.modes.find((each) => each.name === mode) ?? fixture.modes[0];
    if (!chosen) throw new Error(`${item.entry.model} has no mode in the list.`);
    return {
      channels: chosen.channels.map((channel) => channel.code).join(''),
      type: { fixture, mode: chosen },
    };
  }
}

/** The plan with the kind of a light of a library in a mode: the one it has, or a new one. */
export function withType(
  plan: StagePlan,
  fixture: LibraryFixture,
  mode: LibraryMode,
): { plan: StagePlan; typeId: number } {
  const existing = plan.types.find(
    (type) => type.source === fixture.source && type.mode === mode.name,
  );
  if (existing) return { plan, typeId: existing.id };
  const typeId = Math.max(0, ...plan.types.map((type) => type.id)) + 1;
  const type: FixtureType = {
    id: typeId,
    maker: fixture.maker,
    model: fixture.model,
    mode: mode.name,
    source: fixture.source,
    channels: mode.channels,
  };
  return { plan: { ...plan, types: [...plan.types, type] }, typeId };
}

/** The plan without the kinds of lights that no light is any more, as the desk program keeps it. */
function pruned(plan: StagePlan): StagePlan {
  const used = new Set(plan.lights.map((light) => light.type));
  return { ...plan, types: plan.types.filter((type) => used.has(type.id)) };
}

/** Why a light of `size` channels cannot start at `address`. */
export function whyNot(blocker: StageLight | 'end', size: number, address: number): string {
  if (blocker !== 'end')
    return `${blocker.name || 'a light'} has ${blocker.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(blocker)}`;
  const universeEnd = universeStart(universeOf(address) + 1) - 1;
  return `it needs ${size === 1 ? '1 channel' : `${size} channels`}, and the universe ends at ${channelSpan(universeEnd, universeEnd)}`;
}

// The name new lights of a light of the list are numbered after: the model, or the generic kind.
function baseName(item: PatchItem, fixture: LibraryFixture | undefined): string {
  if (item.kind === 'generic') return GENERIC_NAMES[item.type] ?? item.name;
  return (fixture?.model ?? item.entry.model).slice(0, 20);
}
