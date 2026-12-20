import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { UNIVERSE_SIZE } from '../../desk/desk-types';
import { channelKeysArmed } from '../../desk/function-mode';
import { LampLevel, channelLamp } from '../../desk/lamps';
import { channelLabel, channelNumber, universeOf, universeStart } from '../../desk/universes';
import { FaderStrip } from '../../shared/fader-strip/fader-strip';
import { channelRoles } from '../channel-roles';
import { markColor } from '../patch';
import { PatchState } from '../patch-state';

/** Strips drawn beyond each side of what is in sight, so that a quick scroll finds them there. */
const BEYOND = 8;

/** How far apart two strips stand before they are measured, and the width of the strip before it is: a window of 1600 pixels. */
const FIRST_PITCH = 64;
const FIRST_WIDTH = 1600;

/**
 * The faders of the universe the Patch view shows, as wide as the view and scrolling sideways: the channel
 * faders of Main, each with its level, its key and its note (where none was typed, the light and what the
 * channel does there), the band in the color of its light over it, and under the band a mark of what the
 * channel does (a circle in its color of light, a square with a picture). They are as high as the room the view
 * leaves them. Only the strips in sight are drawn (and a few beside them), so that the view opens as fast as
 * the others: room as wide as the rest stands in for them. When a light is chosen on the map, its faders come
 * into sight, in its color.
 */
@Component({
  imports: [FaderStrip],
  selector: 'lm-patch-faders',
  styleUrl: './patch-faders.css',
  templateUrl: './patch-faders.html',
})
export class PatchFaders {
  protected readonly state = inject(PatchState);
  protected readonly store = inject(DeskStore);
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private readonly destroyRef = inject(DestroyRef);

  /** From one strip to the next, in pixels: a strip and the gap after it. */
  private readonly pitch = signal(FIRST_PITCH);
  /** The gap between two strips, in pixels. */
  private readonly gap = signal(4);
  /** Where the strip is scrolled to, and how wide it is, in pixels. */
  private readonly view = signal({ left: 0, width: FIRST_WIDTH });

  /**
   * The channels drawn now (by their numbers in the project), and the room that stands in for those
   * before and after them, in pixels (0 for none).
   */
  protected readonly drawn = computed(() => {
    const start = universeStart(this.state.universe());
    const pitch = this.pitch();
    const { left, width } = this.view();
    const first = Math.max(0, Math.floor(left / pitch) - BEYOND);
    const last = Math.min(UNIVERSE_SIZE - 1, Math.ceil((left + width) / pitch) + BEYOND);
    const room = (count: number) => (count > 0 ? count * pitch - this.gap() : 0);
    return {
      channels: Array.from({ length: last - first + 1 }, (_, index) => start + first + index),
      before: room(first),
      after: room(UNIVERSE_SIZE - 1 - last),
    };
  });

  /** For each channel (channel 1 at 0): what it does in its light, for the mark over its fader; null for none. */
  protected readonly roles = computed(() => channelRoles(this.store.stage()));

  /** The channels of the light chosen, and its color; null while none is chosen. */
  protected readonly chosen = computed(() => {
    const light = this.state.chosen();
    return light
      ? {
          from: light.address,
          to: light.address + light.channels.length - 1,
          color: markColor(light),
        }
      : null;
  });

  /**
   * True while a sequence is recorded: then the channel keys blink and can be pressed, and each press
   * puts that channel into the sequence as a step, as on Main.
   */
  protected readonly armed = computed(() => channelKeysArmed(this.store.mode()));

  constructor() {
    // The strips' width follows the window's: measured again whenever the strip changes its size.
    afterNextRender(() => {
      const strip = this.strip().nativeElement;
      this.measure();
      if (typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => this.measure());
      watch.observe(strip);
      this.destroyRef.onDestroy(() => watch.disconnect());
    });

    this.destroyRef.onDestroy(() => {
      if (this.scrollFrame !== null) cancelAnimationFrame(this.scrollFrame);
    });

    // A light chosen on the map: its first fader comes into sight, near the left of the strip.
    afterRenderEffect(() => {
      const light = this.state.chosen();
      if (!light || universeOf(light.address) !== this.state.universe()) return;
      const strip = this.strip().nativeElement;
      const left = (light.address - universeStart(this.state.universe()) - 1) * this.pitch();
      if (typeof strip.scrollTo === 'function')
        strip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    });
  }

  /** The strip scrolled: the strips now in sight are drawn (once a frame). */
  protected onScroll(): void {
    if (this.scrollFrame !== null) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = null;
      const strip = this.strip().nativeElement;
      this.view.set({ left: strip.scrollLeft, width: strip.clientWidth || FIRST_WIDTH });
    });
  }

  private scrollFrame: number | null = null;

  // The width of a drawn strip and of the gap, and the strip's own width and scroll position.
  private measure(): void {
    const strip = this.strip().nativeElement;
    const one = strip.querySelector<HTMLElement>('lm-fader-strip');
    const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
    const width = one?.getBoundingClientRect().width ?? 0;
    if (width > 0) {
      this.gap.set(gap);
      this.pitch.set(width + gap);
    }
    this.view.set({ left: strip.scrollLeft, width: strip.clientWidth || FIRST_WIDTH });
  }

  protected isChosen(channel: number): boolean {
    const chosen = this.chosen();
    return chosen !== null && channel >= chosen.from && channel <= chosen.to;
  }

  /** Lit when the channel is above zero, whether by its own fader or by a memory. */
  protected lamp(channel: number): LampLevel {
    return channelLamp(this.store.shownChannels()[channel - 1]);
  }

  /** The number on the key under a fader: its number in its universe, 1 to 512. */
  protected caption(channel: number): number {
    return channelNumber(channel);
  }

  /** What a screen reader calls the fader: "Channel 113 (U2)". */
  protected called(channel: number): string {
    return `Channel ${channelLabel(channel)}`;
  }

  /** The steps of the sequence being recorded that use this channel. */
  protected steps(channel: number): readonly number[] | undefined {
    return this.store.recordedSteps()?.channels.get(channel);
  }
}
