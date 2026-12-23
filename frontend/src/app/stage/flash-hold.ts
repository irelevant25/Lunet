import type { DeskStore } from '../desk/desk-store';
import { DEFAULT_BPM } from '../desk/tempo';
import { effectLights, flashesPerSecond } from '../effects/effect-shapes';

/*
 * How lights that flash show on the screen: never more than 3 flashes a second (WCAG 2.3.1), however fast the desk
 * flashes them. The Stage view (the plan and 3D) and the console's Stage keep to it alike.
 */

/** A light changes its look on the screen at most this often (6 times a second): at most 3 flashes a second. */
export const EFFECT_LOOK_MS = 167;

/** A light in an effect that flashes faster than the screen may show keeps each look this long: it is shown slower. */
export const SLOW_LOOK_MS = 1000;

/**
 * The lights in a running effect that can flash them, with how many times a second it can (see flashesPerSecond): the
 * effects of the project that run, and the copies the console's presets started, as fast as their effect.
 */
export function flashingLights(store: DeskStore): Map<number, number> {
  const flashing = new Map<number, number>();
  const plan = store.stage();
  const playbacks = store.effectPlaybacks();
  for (const effect of store.effects()) {
    const playback = playbacks.get(effect.number);
    if (!playback?.running) continue;
    const hertz = flashesPerSecond(effect, playback.bpm);
    if (hertz <= 0) continue;
    for (const light of effectLights(effect, plan)) flashing.set(light.id, Math.max(hertz, flashing.get(light.id) ?? 0));
  }
  for (const live of store.liveEffects()) {
    const effect = store.effects().find((each) => each.number === live.effect);
    const hertz = effect ? flashesPerSecond(effect, copyBpm(effect, store.bpm(), store.rateOn())) : 0;
    if (hertz <= 0) continue;
    for (const id of live.lights) flashing.set(id, Math.max(hertz, flashing.get(id) ?? 0));
  }
  return flashing;
}

/**
 * How many cycles a minute a copy of an effect that a preset started makes, as the desk program runs it: on the beat,
 * the tempo of RATE over its beats; else its own speed, with the tempo while RATE is lit (120 BPM leaves it as it is).
 * Before 2026-12-23 every copy was taken at the tempo of RATE: Party at 30 BPM counted as 158 at 158 BPM, more than 3
 * flashes a second, so its lights changed once a second in 3D and on the console's Stage (the owner saw it).
 */
export function copyBpm(effect: { readonly speed: number; readonly beats?: number | null }, bpm: number, rateOn: boolean): number {
  if (effect.beats) return bpm / effect.beats;
  return rateOn ? (effect.speed * bpm) / DEFAULT_BPM : effect.speed;
}

/**
 * The looks of lights as the screen holds them: a new look shows at once, and then for a while whatever comes in between.
 * The time starts when the look changes, not every so often: a short flash then always shows, as long as it comes that
 * long after the one before.
 */
export class HeldLooks<T> {
  private readonly held = new Map<number, { look: T; at: number; hold: number }>();

  /** @param same True when two looks show alike. */
  constructor(private readonly same: (a: T, b: T) => boolean) {}

  /** The look a light shows now (at `now`, of performance.now()): the one held, or the one it has now. */
  look(id: number, now: number, hold: number, lookNow: () => T): T {
    const held = this.held.get(id);
    if (held && now - held.at < held.hold) return held.look;
    const look = lookNow();
    if (!held || !this.same(held.look, look)) this.held.set(id, { look, at: now, hold });
    return look;
  }

  /** Forgets the lights not in `ids`: they show what they have at once again. */
  keepOnly(ids: { has(id: number): boolean }): void {
    for (const id of [...this.held.keys()]) if (!ids.has(id)) this.held.delete(id);
  }

  /** When the first look held now may change (of performance.now()); null while none is held. */
  nextChange(now: number): number | null {
    let first: number | null = null;
    for (const { at, hold } of this.held.values()) {
      const until = at + hold;
      if (until > now && (first === null || until < first)) first = until;
    }
    return first;
  }
}
