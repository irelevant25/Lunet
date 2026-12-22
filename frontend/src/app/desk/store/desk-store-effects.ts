import { MAX_LEVEL } from '../desk-types';
import {
  Effect,
  EFFECT_INDEPENDENT_COUNT,
  EffectControl,
  EffectLightsPreview,
  EffectPlayback,
  MAX_EFFECTS,
} from '../../effects/effects';
import {
  EFFECT_SEND_MS,
  EFFECT_TOUCH_MS,
  emptyPlayback,
  withItem,
} from './desk-store-helpers';
import { DeskStoreFaders } from './desk-store-faders';

/**
 * A layer of DeskStore: the effects, their pages, keys, faders and live values, and their independent keys.
 */
export abstract class DeskStoreEffects extends DeskStoreFaders {
  /** An effect key of the independents starts or stops its effect, as the key of the effect does. Solo leaves it alone. */
  toggleEffectIndependent(key: number): void {
    this.toggleEffect(this.effectIndependents()[key - 1]);
  }

  /** Binds an effect key of the independents to another effect. */
  setEffectIndependent(key: number, effect: number): void {
    if (key < 1 || key > EFFECT_INDEPENDENT_COUNT || effect < 1 || effect > MAX_EFFECTS) return;
    this.effectIndependents.update((effects) => withItem(effects, key - 1, effect));
    this.run('SetEffectIndependent', key, effect);
  }

  /** Shows the page of effects that starts at `first`, on the main view and the Effects view. */
  showEffectPage(first: number): void {
    this.wantedEffect.set(first);
  }

  /**
   * Stores an effect, new or changed. The page shows it at once; it goes to the desk program at once too, and
   * changes that follow quickly (a knob dragged) at most every EFFECT_SEND_MS, the newest each time, so that a
   * running effect follows the hand instead of jumping when it stops.
   */
  setEffect(effect: Effect): void {
    this.putEffect(effect);
    const sending = this.effectSends.get(effect.number);
    if (sending) sending.waiting = effect;
    else this.sendEffect(effect);
  }

  /** Takes an effect out of the project; it stops. A change of it that waits goes with it. */
  deleteEffect(number: number): void {
    const sending = this.effectSends.get(number);
    if (sending) clearTimeout(sending.timer);
    this.effectSends.delete(number);
    this.effects.update((all) => all.filter((item) => item.number !== number));
    this.run('DeleteEffect', number);
  }

  /**
   * The effects the desk program tells. One this page is still sending, or whose sending the desk program has not
   * answered yet, stays as the page has it: what comes may be a step behind the hand.
   */
  protected takeEffects(told: readonly Effect[]): void {
    const own = new Set(
      [...this.effectSends.keys(), ...this.effectsUnanswered.keys()].filter((number) =>
        this.effectsByNumber().has(number),
      ),
    );
    if (own.size === 0) {
      this.effects.set([...told]);
      return;
    }
    this.effects.set(
      [
        ...told.filter((effect) => !own.has(effect.number)),
        ...this.effects().filter((effect) => own.has(effect.number)),
      ].sort((a, b) => a.number - b.number),
    );
  }

  // Sends an effect, and holds the next change of it back for EFFECT_SEND_MS. The answer is the effect as the desk
  // program keeps it: the page takes it once every send of it is answered and none waits.
  private sendEffect(effect: Effect): void {
    const entry = {
      waiting: null as Effect | null,
      timer: setTimeout(() => {
        this.effectSends.delete(effect.number);
        if (entry.waiting) this.sendEffect(entry.waiting);
      }, EFFECT_SEND_MS),
    };
    this.effectSends.set(effect.number, entry);
    const unanswered = (change: number) => {
      const left = (this.effectsUnanswered.get(effect.number) ?? 0) + change;
      if (left > 0) this.effectsUnanswered.set(effect.number, left);
      else this.effectsUnanswered.delete(effect.number);
      return left;
    };
    unanswered(1);
    this.connection
      .invoke('SetEffect', effect)
      .then((kept) => {
        if (unanswered(-1) === 0 && !this.effectSends.has(effect.number) && kept) this.putEffect(kept);
      })
      .catch((error: Error) => {
        // refused: what waits goes too, and the page shows the effect as the desk program has it
        unanswered(-1);
        const sending = this.effectSends.get(effect.number);
        if (sending) clearTimeout(sending.timer);
        this.effectSends.delete(effect.number);
        this.say(error.message);
        void this.fetchEffects();
      });
  }

  // One effect in the page's list, in place of the one under its number.
  private putEffect(effect: Effect): void {
    this.effects.update((all) =>
      [...all.filter((item) => item.number !== effect.number), effect].sort(
        (a, b) => a.number - b.number,
      ),
    );
  }

  /** Stores a copy of an effect under another number. */
  copyEffect(from: number, to: number): void {
    this.run('CopyEffect', from, to);
  }

  /** Stores the live speed, size and spread of an effect's playback in the effect (Keep). */
  keepEffect(number: number): void {
    this.run('KeepEffect', number);
  }

  /**
   * The key of an effect: moves its fader up to full in the effect's fade-in time, which starts it,
   * or down to zero in its fade-out time, which stops it.
   */
  toggleEffect(number: number): void {
    if (!this.effectsByNumber().has(number)) {
      this.say(
        `There is no effect ${number} yet. On the Effects view, its key offers the kinds to make it.`,
      );
      return;
    }
    this.effectControl(number, 'toggle');
  }

  /** The fader of an effect, 0 to 255: from zero it starts the effect, at zero it stops it. */
  setEffectLevel(number: number, level: number): void {
    this.effectControl(number, 'level', (level / MAX_LEVEL) * 100);
  }

  /**
   * Works the playback of an effect (SetEffectControl in the desk program): "go", "toggle" and
   * "reset" are answered with the playback; "level" (per cent), "speed" (BPM), "size" and "spread"
   * (per cent) move like faders: the page shows them at once and sends the newest only. "beats" is
   * shown at once too, and answered with the playback (how fast the effect runs then).
   */
  effectControl(number: number, control: EffectControl, value = 0): void {
    if (control === 'level' || control === 'speed' || control === 'size' || control === 'spread') {
      this.touchEffect(number, control, value);
      this.sendSoon(`effect ${number} ${control}`, 'SetEffectControl', number, control, value);
      return;
    }
    if (control === 'beats') this.touchEffect(number, control, value);
    this.connection
      .invoke('SetEffectControl', number, control, value)
      .then((playback) => {
        if (playback) this.takeEffectPlaybacks([playback], false);
      })
      .catch((error: Error) => this.say(error.message));
  }

  /**
   * A round of a whole effect, its layers mixed, as the channels of its lights would get it, for the preview on
   * the plan; null if it cannot be had (an older desk program).
   */
  async previewEffectLights(effect: Effect): Promise<EffectLightsPreview | null> {
    try {
      return (await this.connection.invoke('PreviewEffectLights', effect)) ?? null;
    } catch {
      return null;
    }
  }

  // The playback shows a moved fader or live value at once; a fader that leaves zero starts the
  // effect and one that comes to zero stops it, as the desk program does.
  protected touchEffect(
    number: number,
    control: 'level' | 'speed' | 'beats' | 'size' | 'spread',
    value: number,
  ): void {
    this.effectTouched.set(`${number} ${control}`, Date.now());
    const old = this.effectPlaybacks().get(number) ?? emptyPlayback(number);
    const exists = this.effectsByNumber().has(number);
    let changed: EffectPlayback;
    if (control === 'level') {
      const level = Math.round((value * MAX_LEVEL) / 100);
      const running = exists && level > 0;
      changed = { ...old, level, running, fading: false };
    } else {
      changed = {
        ...old,
        [control]: control === 'speed' || control === 'beats' ? value : Math.round(value),
      };
    }
    this.effectPlaybacks.update((all) => new Map(all).set(number, changed));
  }

  // Playbacks from the desk program. A fader or live value this page moved a moment ago keeps the
  // page's value: the desk program's may still be the one from before. "whole": the list of every
  // playback (Playback, DeskChanged); else only these change.
  protected takeEffectPlaybacks(playbacks: readonly EffectPlayback[], whole: boolean): void {
    const now = Date.now();
    const old = this.effectPlaybacks();
    const kept = whole ? new Map<number, EffectPlayback>() : new Map(old);
    for (const playback of playbacks) {
      const mine = old.get(playback.number);
      const recent = (control: string) =>
        now - (this.effectTouched.get(`${playback.number} ${control}`) ?? 0) < EFFECT_TOUCH_MS;
      kept.set(
        playback.number,
        mine
          ? {
              ...playback,
              level: recent('level') ? mine.level : playback.level,
              speed: recent('speed') ? mine.speed : playback.speed,
              beats: recent('beats') ? mine.beats : playback.beats,
              size: recent('size') ? mine.size : playback.size,
              spread: recent('spread') ? mine.spread : playback.spread,
            }
          : playback,
      );
    }
    this.effectPlaybacks.set(kept);
  }

  protected async fetchEffects(): Promise<void> {
    try {
      this.effects.set((await this.connection.invoke('GetEffects')) ?? []);
      this.effectsKnown.set(true);
    } catch {
      // A desk program from before effects. The Effects view says so.
      this.effects.set([]);
      this.effectsKnown.set(false);
    }
  }
}
