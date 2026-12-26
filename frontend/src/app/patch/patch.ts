import {
  ChannelCurve,
  FixtureType,
  MAX_CHANNELS,
  StageLight,
  StagePlan,
  UNIVERSE_SIZE,
} from '../desk/desk-types';
import { universeOf, universeStart } from '../desk/universes';
import { channelName, typeOf } from '../fixtures/fixtures';
import { LIGHT_TYPES, formOf, hasCells } from '../stage/stage-lights';

/**
 * The patch: the lights of the rig on their channels, as the Patch view shows them. A light covers
 * its address and the channels after it, one for each letter of its channels, all in one
 * universe, and no other light may cover them: the Patch view never puts one there. A project
 * from before may have lights that share channels; the view shows them in red.
 */

/**
 * The colors a light can have on the Patch view, on its faders there and in its frame on Memories
 * and Main, so that it can be told from its neighbours: light enough on the dark panels for text
 * in them, and as far apart from each other as eight can be.
 */
export const MARK_COLORS: readonly { readonly color: string; readonly name: string }[] = [
  { color: '#4aa3ff', name: 'Blue' },
  { color: '#ffb020', name: 'Amber' },
  { color: '#3ddc84', name: 'Green' },
  { color: '#c39bff', name: 'Violet' },
  { color: '#ff8a65', name: 'Coral' },
  { color: '#2ad4c8', name: 'Cyan' },
  { color: '#ffd84a', name: 'Yellow' },
  { color: '#ff7eb6', name: 'Pink' },
];

/** The color of a light, 1 to 8: its own, or the one its number gives. */
export function markOf(light: Pick<StageLight, 'id' | 'mark'>): number {
  const own = light.mark ?? 0;
  return own >= 1 && own <= MARK_COLORS.length
    ? own
    : ((Math.max(1, light.id) - 1) % MARK_COLORS.length) + 1;
}

/** The color of a light as CSS, like "#4aa3ff". */
export function markColor(light: Pick<StageLight, 'id' | 'mark'>): string {
  return MARK_COLORS[markOf(light) - 1].color;
}

/** The color for a new light: the one after that of the light added last, so that neighbours differ. */
export function nextMark(lights: readonly Pick<StageLight, 'id' | 'mark'>[]): number {
  const last = lights.reduce<Pick<StageLight, 'id' | 'mark'> | null>(
    (latest, light) => (!latest || light.id > latest.id ? light : latest),
    null,
  );
  return last ? (markOf(last) % MARK_COLORS.length) + 1 : 1;
}

/** What a light is, in words: "American DJ Inno Pocket Spot, 9-channel", or "RGB in 4 cells, dimmer first". */
export function kindSaid(plan: StagePlan, light: StageLight): string {
  const type = typeOf(plan, light);
  if (type) return `${type.maker} ${type.model}, ${type.mode}`;
  const form = formOf(light.channels);
  if (form.type === 'letters') return `Channels ${light.channels}`;
  const label = LIGHT_TYPES.find((kind) => kind.type === form.type)?.label ?? '';
  if (!hasCells(form.type)) return label;
  const cells = form.cells === 1 ? '' : ` in ${form.cells} cells`;
  const dimmer = form.dimmer === 'none' ? '' : `, dimmer ${form.dimmer}`;
  return `${label}${cells}${dimmer}`;
}

/** The last channel a light covers. */
export function lastChannel(light: Pick<StageLight, 'address' | 'channels'>): number {
  return light.address + light.channels.length - 1;
}

/**
 * Why a light of `count` channels cannot be at `address`: past the end of its universe or of the
 * project's channels ("end"), or the first other light that covers one of those channels; null
 * when it fits there. `except` is the light that moves, which does not stand in its own way.
 */
export function blockerAt(
  lights: readonly StageLight[],
  address: number,
  count: number,
  channels: number,
  except: number | null = null,
): StageLight | 'end' | null {
  const last = address + count - 1;
  if (address < 1 || last > channels || universeOf(address) !== universeOf(last)) return 'end';
  return (
    lights.find(
      (light) => light.id !== except && address <= lastChannel(light) && light.address <= last,
    ) ?? null
  );
}

/**
 * The first address from `from` on (within the universe of `from`, and the universes after it) where
 * a light of `count` channels fits; null when none is free up to the end of the project's channels.
 */
export function freeAddress(
  lights: readonly StageLight[],
  count: number,
  channels: number,
  from = 1,
  except: number | null = null,
): number | null {
  let address = Math.max(1, from);
  while (address + count - 1 <= channels) {
    // all of a light's channels in one universe: one that would run past the end starts the next
    if (universeOf(address) !== universeOf(address + count - 1)) {
      address = universeStart(universeOf(address) + 1);
      continue;
    }
    const blocker = blockerAt(lights, address, count, channels, except);
    if (blocker === null) return address;
    address = blocker === 'end' ? universeStart(universeOf(address) + 1) : lastChannel(blocker) + 1;
  }
  return null;
}

/**
 * The curves of a light that gets other channels (another mode, kind or number of cells), each on the channel that does
 * the same thing there: the one of the same name in two modes of a library's light, else the one of the same letter,
 * and of several alike the one in the same place among them (the second green stays the second green). `gone` are those
 * no channel is left for: at its old number a switch of a fan would sit on the pan, and throw the head about.
 */
export function curvesKept(
  light: Pick<StageLight, 'channels' | 'curves'>,
  type: FixtureType | undefined,
  channels: string,
  newType: FixtureType | undefined,
): { curves: ChannelCurve[]; gone: ChannelCurve[] } {
  const byName = type !== undefined && newType !== undefined;
  const before = byName ? type.channels.map((channel) => channel.name) : [...light.channels];
  const after = byName ? newType.channels.map((channel) => channel.name) : [...channels];
  const curves: ChannelCurve[] = [];
  const gone: ChannelCurve[] = [];
  for (const curve of light.curves ?? []) {
    const index = curve.channel - 1;
    const place = before.slice(0, index).filter((does) => does === before[index]).length;
    const alike = after.flatMap((does, at) => (does === before[index] ? [at + 1] : []));
    if (place < alike.length) curves.push({ ...curve, channel: alike[place] });
    else gone.push(curve);
  }
  return { curves: curves.sort((a, b) => a.channel - b.channel), gone };
}

/** The curves a light lost with its old channels, as a sentence: "The curve of channel 6, Fan, is gone."; empty for none. */
export function goneCurvesSaid(
  light: StageLight,
  type: FixtureType | undefined,
  gone: readonly ChannelCurve[],
): string {
  const named = gone.map((curve) => {
    const name = channelName(light, curve.channel - 1, type);
    return { channel: curve.channel, name: name === `Channel ${curve.channel}` ? '' : name };
  });
  if (named.length === 0) return '';
  if (named.length === 1)
    return `The curve of channel ${named[0].channel}${named[0].name ? `, ${named[0].name},` : ''} is gone.`;
  const said = named.map(({ channel, name }) => (name ? `${channel} (${name})` : `${channel}`));
  return `The curves of channels ${said.slice(0, -1).join(', ')} and ${said.at(-1)} are gone.`;
}

/** Lights that share a channel with another light: those the Patch view shows in red. */
export function overlapping(lights: readonly StageLight[]): Set<number> {
  const sorted = [...lights].sort((a, b) => a.address - b.address || a.id - b.id);
  const found = new Set<number>();
  let reach: StageLight | null = null; // the light that reaches furthest so far
  for (const light of sorted) {
    if (reach && light.address <= lastChannel(reach)) {
      found.add(light.id);
      found.add(reach.id);
    }
    if (!reach || lastChannel(light) > lastChannel(reach)) reach = light;
  }
  return found;
}

/**
 * The next name in a row of lights: "Spot" with "Spot 1" and "Spot 2" there gives "Spot 3", and
 * "Spot 1" while there is none. At most 24 characters.
 */
export function nextName(lights: readonly Pick<StageLight, 'name'>[], base: string): string {
  const stem = base.replace(/\s+\d+$/, '').trim() || 'Light';
  let highest = 0;
  for (const light of lights) {
    if (light.name === stem) highest = Math.max(highest, 1);
    const rest = light.name.startsWith(`${stem} `) ? light.name.slice(stem.length + 1) : '';
    if (/^\d+$/.test(rest)) highest = Math.max(highest, Number(rest));
  }
  const number = ` ${highest + 1}`;
  return stem.slice(0, 24 - number.length) + number;
}

/** The address within its universe, 1 to 512, as the map shows it. */
export function inUniverse(address: number): number {
  return ((address - 1) % UNIVERSE_SIZE) + 1;
}

/** A channel of a light, as the faders of Main and the boxes of Memories show it: in the light's color, from its first channel to its last. */
export interface ChannelMark {
  readonly color: string;
  /** True for the light's first channel, and for its last. */
  readonly first: boolean;
  readonly last: boolean;
  /** True where another light covers the channel too (a project from before the patch). */
  readonly shared: boolean;
}

/** For each channel of the most universes (channel 1 at 0): the light that covers it, as a mark; null for a free channel. */
export function channelMarks(plan: StagePlan): (ChannelMark | null)[] {
  const marks = new Array<ChannelMark | null>(MAX_CHANNELS).fill(null);
  const shared = overlapping(plan.lights);
  for (const light of plan.lights) {
    const color = markColor(light);
    for (let offset = 0; offset < light.channels.length; offset++) {
      const index = light.address - 1 + offset;
      if (index < 0 || index >= MAX_CHANNELS || marks[index] !== null) continue;
      marks[index] = {
        color,
        first: offset === 0,
        last: offset === light.channels.length - 1,
        shared: shared.has(light.id),
      };
    }
  }
  return marks;
}

/** A channel's light: the light of the plan that covers it, and the channel's place in it (0 for its address). */
export interface ChannelOwner {
  readonly light: StageLight;
  readonly offset: number;
}

/**
 * For each channel of the most universes (channel 1 at 0): its light and its place in it; null for a free channel.
 * The first light on a channel wins, as for its mark and its note.
 */
export function channelOwners(plan: StagePlan): (ChannelOwner | null)[] {
  const owners = new Array<ChannelOwner | null>(MAX_CHANNELS).fill(null);
  for (const light of plan.lights) {
    for (let offset = 0; offset < light.channels.length; offset++) {
      const index = light.address - 1 + offset;
      if (index >= 0 && index < MAX_CHANNELS && owners[index] === null) owners[index] = { light, offset };
    }
  }
  return owners;
}
