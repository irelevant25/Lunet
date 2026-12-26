import { BEAT_CHOICES, shapeLabel } from './effect-shapes';
import {
  Effect,
  MAX_EFFECT_BEATS,
  MAX_EFFECT_SPEED,
  MAX_EFFECT_TIMES,
  MIN_EFFECT_BEATS,
  MIN_EFFECT_SPEED,
} from './effects';

/**
 * The layers of an effect, as the editor changes them. The effect itself is its layer 1; its `layers` are
 * layers 2 to 4. What the effect has as a whole (its name, speed, fades, how it runs) is the effect's only; the
 * rest each layer has of its own.
 */

/** The fields that belong to the effect, not to a layer: a change of them on a layer goes to the effect. */
export const EFFECT_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'speed',
  'beats',
  'fadeIn',
  'fadeOut',
  'run',
  'times',
  'begin',
  'layers',
]);

/** How fast a layer can run against its effect, as the desk program takes it. */
export const MIN_SPEED_FACTOR = 0.25;
export const MAX_SPEED_FACTOR = 4;

/** The effect and its layers in their order: layer 1 (the effect itself) first. */
export function allLayers(effect: Effect): Effect[] {
  return [effect, ...(effect.layers ?? [])];
}

/** The effect after a change of its layer `at` (0: the effect itself); what belongs to the effect goes to the effect. */
export function withLayerChange(effect: Effect, at: number, change: Partial<Effect>): Effect {
  const layers = effect.layers ?? [];
  if (at === 0 || at > layers.length) return { ...effect, ...change };
  const own: Partial<Effect> = {};
  const layer: Partial<Effect> = {};
  for (const [key, value] of Object.entries(change))
    (EFFECT_FIELDS.has(key) ? own : layer)[key as keyof Effect] = value as never;
  return {
    ...effect,
    ...own,
    layers: layers.map((one, index) => (index === at - 1 ? { ...one, ...layer } : one)),
  };
}

/** True when layer `at` (0: the effect itself) is switched off; an effect alone never is. */
export function layerOff(effect: Effect, at: number): boolean {
  const layers = effect.layers ?? [];
  if (layers.length === 0) return false;
  return (at === 0 ? effect.disabled : layers[at - 1]?.disabled) === true;
}

/** How fast layer `at` runs against the effect: 1 for the effect itself. */
export function speedFactorOf(effect: Effect, at: number): number {
  return at === 0 ? 1 : (effect.layers?.[at - 1]?.speedFactor ?? 1);
}

/**
 * The effect with layer `from` moved to place `to` (0 the first, the effect's own), or null where that cannot
 * be. The order only says how the layers mix: every layer keeps how it looks and how fast it really runs. A
 * layer that comes first takes the effect's speed: the effect then runs at the speed that layer ran at, and
 * every other layer at its share of that (a layer at 2 times coming first makes the effect twice as fast, and
 * the old layer 1 a layer at half of it); its times count the cycles of the new first layer, so that it runs as
 * long as before. A share written with two decimals counts as the plain fraction it stands for (0.33 a third),
 * so that a layer moved up and back again is as it was; a speed is written to a tenth of a BPM (a third of
 * 10 BPM is 3.3). A move is not possible when a speed would leave what the desk program takes: the effect 0.5
 * to 600 BPM (¼ to 64 beats a cycle; on the beat its kept speed is only held within them), a layer ¼ to 4 times
 * its effect. The effect keeps its number, name (one after its shape follows the new first layer), fades, runs
 * and when it begins.
 */
export function withLayerMoved(effect: Effect, from: number, to: number): Effect | null {
  const all = allLayers(effect);
  if (from === to || from < 0 || to < 0 || from >= all.length || to >= all.length) return null;
  const order = all.map((_, index) => index);
  order.splice(to, 0, ...order.splice(from, 1));

  const factors = all.map((_, index) => plainShare(speedFactorOf(effect, index)));
  const top = factors[order[0]];
  const onTheBeat = effect.beats != null;
  const exact = Math.round(effect.speed * top * 10) / 10;
  if (!onTheBeat && (exact < MIN_EFFECT_SPEED || exact > MAX_EFFECT_SPEED)) return null;
  // on the beat the speed is only kept for when it goes back to BPM
  const speed = Math.min(MAX_EFFECT_SPEED, Math.max(MIN_EFFECT_SPEED, exact));
  const beats = onTheBeat ? beatsWritten(effect.beats! / top) : null;
  if (beats !== null && (beats < MIN_EFFECT_BEATS || beats > MAX_EFFECT_BEATS)) return null;
  const shares = order.map((index) => Math.round((factors[index] / top) * 100) / 100);
  if (shares.some((share) => share < MIN_SPEED_FACTOR || share > MAX_SPEED_FACTOR)) return null;
  const times = effect.times ?? 0;

  const [first, ...rest] = order.map((index, place) => ({
    ...contentOf(all[index]),
    speedFactor: shares[place],
  }));
  const named = effect.name === shapeLabel(effect.kind, effect.shape) || effect.name === '';
  return {
    ...first,
    number: effect.number,
    name: named ? shapeLabel(first.kind, first.shape) : effect.name,
    speed,
    beats,
    fadeIn: effect.fadeIn,
    fadeOut: effect.fadeOut,
    run: effect.run ?? 'loop',
    times: times > 0 ? Math.min(MAX_EFFECT_TIMES, Math.max(1, Math.round(times * top))) : 0,
    begin: effect.begin ?? 'now',
    speedFactor: 1,
    layers: rest.map((layer) => ({
      ...layer,
      number: effect.number,
      name: '',
      speed,
      beats,
      fadeIn: 0,
      fadeOut: 0,
      run: 'loop',
      times: 0,
      begin: 'now',
      layers: [],
    })),
  };
}

/**
 * The effect with layer `at` taken out, or null when it is the only one: the effect itself goes then, as Del
 * takes it out. Layer 1 out: its next layer takes its place, with everything it has, and the effect keeps its
 * number, name (one after its shape follows the new shape), speed, fades, runs, times and when it begins; the new
 * layer 1 runs at the effect's speed. An effect left alone is on again.
 */
export function withoutLayer(effect: Effect, at: number): Effect | null {
  const layers = effect.layers ?? [];
  if (at > 0) {
    const rest = layers.filter((_, index) => index !== at - 1);
    return rest.length === 0 ? { ...effect, layers: rest, disabled: false } : { ...effect, layers: rest };
  }
  if (layers.length === 0) return null;
  const [next, ...rest] = layers;
  const named = effect.name === shapeLabel(effect.kind, effect.shape) || effect.name === '';
  return {
    ...next,
    number: effect.number,
    name: named ? shapeLabel(next.kind, next.shape) : effect.name,
    speed: effect.speed,
    beats: effect.beats,
    fadeIn: effect.fadeIn,
    fadeOut: effect.fadeOut,
    run: effect.run,
    times: effect.times,
    begin: effect.begin,
    speedFactor: 1,
    layers: rest,
    disabled: rest.length > 0 && next.disabled === true,
  };
}

/** The fractions a share of a speed can stand for: halves to twelfths. */
const DENOMINATORS = [1, 2, 3, 4, 6, 8, 12];

/**
 * A share of a speed as the plain fraction it stands for, written as the desk program keeps it, with two decimals:
 * 0.33 is a third, 2.67 eight thirds; a share that stands for none stays as it is.
 */
export function plainShare(share: number): number {
  for (const denominator of DENOMINATORS) {
    const numerator = Math.round(share * denominator);
    if (numerator > 0 && Math.abs(numerator / denominator - share) <= 0.0051) return numerator / denominator;
  }
  return share;
}

// Beats as written: the count of beats the editor offers that they stand for (3.99 is 4), else to two decimals.
function beatsWritten(beats: number): number {
  return BEAT_CHOICES.find((choice) => Math.abs(choice - beats) <= 0.011) ?? Math.round(beats * 100) / 100;
}

// A layer without what belongs to the effect: what it is and how it runs.
function contentOf(layer: Effect): Effect {
  const content = { ...layer } as Partial<Effect>;
  for (const key of EFFECT_FIELDS) delete content[key as keyof Effect];
  return content as Effect;
}
