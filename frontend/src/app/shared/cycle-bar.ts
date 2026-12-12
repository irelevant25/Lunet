import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/** What the bar needs of an effect's playback: whether it runs, the cycles it has run and how many a minute it runs now. */
export interface CycleOf {
  readonly running: boolean;
  readonly phase: number;
  readonly bpm: number;
}

/** The most times a second the bar fills: a faster effect fills it once in so many of its cycles. */
const MOST_FILLS_A_SECOND = 2;

/**
 * Where a running effect is in its cycle: the element it stands on (a thin bar along the bottom of the effect's
 * key) fills from left to right in every cycle and starts again with the next, in step with the desk program
 * (the playback says how many cycles have run and how many a minute run now; the bar goes on from there). An
 * effect faster than two cycles a second fills it once in two, three or more of its cycles. Nothing while the
 * effect does not run; people who asked their system for less motion get no bar.
 */
@Directive({ host: { 'aria-hidden': 'true' }, selector: '[lmCycle]' })
export class CycleBar {
  /** The playback of the effect: null, or one that does not run, for no bar. */
  readonly playback = input<CycleOf | null | undefined>(null, { alias: 'lmCycle' });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const still =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    effect((onCleanup) => {
      const playback = this.playback();
      const shown =
        !!playback?.running && playback.bpm > 0 && !still && typeof element.animate === 'function';
      element.style.visibility = shown ? 'visible' : 'hidden';
      if (!shown || !playback) return;
      const per = Math.max(1, Math.ceil(playback.bpm / 60 / MOST_FILLS_A_SECOND));
      const duration = (60000 / playback.bpm) * per;
      const animation = element.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration,
        iterations: Infinity,
      });
      const fills = playback.phase / per;
      animation.currentTime = (fills - Math.floor(fills)) * duration;
      onCleanup(() => animation.cancel());
    });
  }
}
