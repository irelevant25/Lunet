import { Component, computed, inject, input } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  BEAT_CHOICES,
  SPEED_PLACES,
  beatsAt,
  beatsPlace,
  beatsShort,
  beatsText,
  speedAt,
  speedPlace,
  speedText,
} from '../effect-shapes';
import { EFFECT_TIPS } from '../effect-tips';
import { Effect, EffectPlayback } from '../effects';
import { Fader } from '../../shared/fader/fader';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * The live values of an effect's playback: its speed, size and spread, which can be moved while it
 * runs (and while the stack is live). They change this run only, not the effect: ↺ takes the
 * effect's own values again, Keep stores these in the effect. The speed fader goes evenly in
 * octaves: twice as fast is always the same way further. For an effect on the beat it goes through
 * the beats a cycle can last (BEAT_CHOICES), the longest at its start.
 */
@Component({
  imports: [Fader, LampButton],
  selector: 'lm-effect-live',
  styleUrl: './effect-live.css',
  templateUrl: './effect-live.html',
})
export class EffectLive {
  protected readonly store = inject(DeskStore);
  readonly effect = input.required<Effect>();
  readonly playback = input<EffectPlayback | undefined>(undefined);

  protected readonly speedPlaces = SPEED_PLACES;
  protected readonly beatPlaces = BEAT_CHOICES.length - 1;
  /** What each value and key is for, as its tooltip: they change this run only, not the effect. */
  protected readonly tips = EFFECT_TIPS;
  protected readonly number = computed(() => this.effect().number);
  protected readonly speed = computed(() => this.playback()?.speed ?? this.effect().speed);
  /** On the beat: the live beats of a cycle; null for an effect at a speed of its own. */
  protected readonly beats = computed(() => {
    const playback = this.playback();
    return playback ? (playback.beats ?? null) : (this.effect().beats ?? null);
  });
  protected readonly size = computed(() => this.playback()?.size ?? this.effect().size);
  protected readonly spread = computed(() => this.playback()?.spread ?? this.effect().spread);
  protected readonly changed = computed(() => this.playback()?.changed ?? false);
  protected readonly speedPlace = computed(() => {
    const beats = this.beats();
    return beats === null ? speedPlace(this.speed()) : beatsPlace(beats);
  });
  protected readonly speedText = computed(() => {
    const beats = this.beats();
    return beats === null ? speedText(this.speed()) : beatsText(beats);
  });
  /** The same beside the fader, where "every 32 beats" has no room: "32 beats". */
  protected readonly speedValue = computed(() => {
    const beats = this.beats();
    return beats === null ? speedText(this.speed()) : beatsShort(beats);
  });
  /** A pattern lies on the plan: the spread does not move it. */
  protected readonly spreadless = computed(() => this.effect().kind === 'pixel');

  /**
   * While RATE is lit an effect runs at its speed times the tempo over 120: said when that differs. On the beat
   * it always runs at the tempo over its beats: said with the tempo.
   */
  protected readonly runsAt = computed(() => {
    const bpm = this.playback()?.bpm;
    const beats = this.beats();
    if (beats !== null) {
      const cycles = bpm ?? this.store.bpm() / beats;
      return `On the beat of ${this.store.bpm()} BPM it runs at ${speedText(Math.round(cycles * 10) / 10)}.`;
    }
    return bpm !== undefined && Math.abs(bpm - this.speed()) > 0.05
      ? `With the tempo of Rate it runs at ${speedText(Math.round(bpm * 10) / 10)}.`
      : '';
  });

  protected onSpeed(place: number): void {
    if (this.beats() === null) this.store.effectControl(this.number(), 'speed', speedAt(place));
    else this.store.effectControl(this.number(), 'beats', beatsAt(place));
  }

  protected onSize(size: number): void {
    this.store.effectControl(this.number(), 'size', size);
  }

  protected onSpread(spread: number): void {
    this.store.effectControl(this.number(), 'spread', spread);
  }

  protected reset(): void {
    this.store.effectControl(this.number(), 'reset');
  }

  protected keep(): void {
    this.store.keepEffect(this.number());
  }
}
