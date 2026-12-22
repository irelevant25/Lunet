import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { BlinkClock } from '../../shared/blink-clock';
import { DeskSettings } from '../../desk/desk-settings';
import { DeskStore } from '../../desk/desk-store';
import { allLayers, speedFactorOf, withLayerChange } from '../effect-layering';
import { effectSummary, flashesPerSecond, layerAsEffect, scaledByLive, speedText } from '../effect-shapes';
import { EFFECT_TIPS } from '../effect-tips';
import { Effect, EffectPlayback } from '../effects';
import {
  Between,
  PreviewRound,
  cyclesAt,
  drawMap,
  drawPlan,
  mapSquare,
  momentOfRound,
  roundOf,
  sameMoment,
} from './effect-plan-drawing';
import { NumberField } from '../../shared/number-field';

/** While the effect keeps changing, the preview asks the desk program for a new round at most this often. */
const PREVIEW_ASK_MS = 100;

/** The most flashes a second the preview shows (WCAG 2.3.1 allows 3); a faster effect is shown slower. */
const MOST_FLASHES = 2.5;

/**
 * The preview of an effect on the stage plan, as the desk program plays it (PreviewEffectLights): its lights
 * where they are on the plan, lit as the effect lights them, a head with its beam where it points, and beside
 * the plan a map of where the heads point, pan across and tilt down. It shows all the layers mixed, or the
 * layer chosen alone. It goes smoothly, with the effect while it runs (at its live speed, size and spread),
 * else at the effect's speed; it never flashes faster than 3 times a second (an effect that would is shown
 * slower, and says so), and with reduced motion it stands still.
 *
 * Over the map the pan and tilt under the pointer show; for the movement chosen, a press or a drag there puts
 * its center there, and under the preview its center can be typed, or put back in the middle. Pan and tilt
 * are written from the edge of their range (0 to 100 %) or from its middle (-50 to +50 %), as this device
 * keeps it.
 */
@Component({
  imports: [NumberField],
  selector: 'lm-effect-plan',
  styleUrl: './effect-plan.css',
  templateUrl: './effect-plan.html',
})
export class EffectPlan {
  private readonly store = inject(DeskStore);
  private readonly settings = inject(DeskSettings);
  private readonly still = inject(BlinkClock).reducedMotion;
  /** The whole effect. */
  readonly effect = input.required<Effect>();
  /** The layer chosen in the list: 0 the effect itself. */
  readonly layer = input(0);
  readonly playback = input<EffectPlayback | undefined>(undefined);

  private readonly planCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('plan');
  private readonly mapCanvas = viewChild<ElementRef<HTMLCanvasElement>>('map');

  protected readonly tips = EFFECT_TIPS;
  protected readonly locked = this.store.live;
  protected readonly fromMiddle = this.settings.panTiltFromMiddle;

  /** The number of the effect: it changes only when another effect is shown. */
  private readonly number = computed(() => this.effect().number);
  /** The layers of the effect, besides itself: only then is there a choice of all or one. */
  protected readonly hasLayers = computed(() => (this.effect().layers ?? []).length > 0);
  /** True to show the layer chosen alone; all of them again when another effect is chosen. */
  protected readonly alone = linkedSignal({
    source: this.number,
    computation: () => false,
  });
  protected readonly shownAlone = computed(() => this.alone() && this.hasLayers());
  /** The layer chosen, kept within those the effect has. */
  private readonly at = computed(() => Math.min(this.layer(), (this.effect().layers ?? []).length));
  /** The layer chosen, as the fields show it. */
  private readonly current = computed(() => allLayers(this.effect())[this.at()]);

  /**
   * What the desk program is asked to play: the effect with all its layers, or the layer chosen alone (a layer
   * at its share of the effect's speed; a disabled one as it would play). While the effect runs, with the live
   * size and spread of its run, which scale those of its layers. A new one only when something in it changes.
   */
  private readonly shown = computed(
    () => {
      const effect = this.effect();
      const playback = this.playback();
      const at = this.at();
      const live = (one: Effect, own: boolean): Effect =>
        !playback
          ? one
          : {
              ...one,
              size: own ? playback.size : scaledByLive(one.size, playback.size, effect.size),
              spread: own ? playback.spread : scaledByLive(one.spread, playback.spread, effect.spread),
            };
      if (this.shownAlone())
        return at === 0
          ? live({ ...effect, layers: [], disabled: false }, true)
          : live({ ...layerAsEffect(effect, at), disabled: false }, false);
      return { ...live(effect, true), layers: (effect.layers ?? []).map((layer) => live(layer, false)) };
    },
    { equal: (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b) },
  );
  /** How fast what is shown runs against the effect: a layer alone at its share. */
  private readonly factor = computed(() => (this.shownAlone() ? speedFactorOf(this.effect(), this.at()) : 1));

  /** The effect's cycles a minute: as it runs, or at its speed (on the beat, at the tempo). */
  private readonly bpm = computed(() => {
    const playback = this.playback();
    if (playback) return playback.bpm;
    const effect = this.effect();
    return effect.beats != null ? this.store.bpm() / effect.beats : effect.speed;
  });

  /** Shown slower than it runs: it would flash more than 3 times a second. */
  private readonly slowedBy = computed(() => {
    const flashes = flashesPerSecond(this.shown(), this.bpm() * this.factor());
    return flashes > MOST_FLASHES ? MOST_FLASHES / flashes : 1;
  });

  private readonly round = signal<PreviewRound | null>(null);

  /** True when a head of the effect moves, or the layer chosen is a movement: the map shows. */
  protected readonly mapShown = computed(
    () =>
      this.current().kind === 'movement' ||
      (this.round()?.lights.some((light) => light.inEffect && light.moments[0]?.aim) ?? false),
  );
  /** A movement chosen that goes around a center (not one that adds): a press on the map moves it. */
  protected readonly centerShown = computed(() => {
    const current = this.current();
    return current.kind === 'movement' && (current.blend ?? '') === '';
  });
  protected readonly movable = computed(() => this.centerShown() && !this.locked());
  /** The center of the movement chosen, in per cent; null around where each head points. */
  protected readonly center = computed(() => {
    const current = this.current();
    return this.centerShown() && current.centerPan != null && current.centerTilt != null
      ? { pan: current.centerPan, tilt: current.centerTilt }
      : null;
  });
  /** The number of the layer chosen, as the list counts. */
  protected readonly layerNumber = computed(() => this.at() + 1);

  /** The pan and tilt under the pointer over the map, and where to write them; null while it is elsewhere. */
  protected readonly aim = signal<{ x: number; y: number; flip: boolean; text: string } | null>(null);
  private dragging = false;
  /**
   * How many rounds were asked of the desk program, the latest whose answer is shown, and when the last was asked:
   * an answer counts when no later one is shown yet and it is of the effect shown now.
   */
  private asked = 0;
  private answered = 0;
  private askedAt = -Infinity;
  // When the playback came, to go on from its phase between two of them; and when the preview started.
  private playbackAt = 0;
  private readonly startedAt = performance.now();

  /** What the preview shows, in words: for screen readers. */
  protected readonly description = computed(() => {
    const effect = this.effect();
    const what = this.shownAlone()
      ? `layer ${this.layerNumber()} alone`
      : this.hasLayers()
        ? 'all its layers'
        : '';
    const lights = this.round()?.lights.filter((light) => light.inEffect).length ?? 0;
    const said = effectSummary(this.current(), lights, this.bpm() * speedFactorOf(effect, this.at()));
    return `Preview of effect ${effect.number} on the stage plan${what ? `, ${what}` : ''}: ${said.charAt(0).toLowerCase()}${said.slice(1)}.`;
  });

  /** A line under the preview when it does not show the effect as it runs, or shows nothing. */
  protected readonly note = computed(() => {
    const round = this.round();
    if (round && !round.lights.some((light) => light.inEffect))
      return 'No light of the stage plan is in this effect yet.';
    if (round && !round.lights.some((light) => light.inEffect && light.light.places.length > 0) && !this.mapShown())
      return 'Its lights have no place on the stage plan yet: the Stage view puts them there.';
    if (this.still) return 'Still, as this device asks for less motion.';
    if (this.slowedBy() < 1) {
      const bpm = this.bpm() * this.factor();
      const flashes = flashesPerSecond(this.shown(), bpm);
      return `Shown slower: at ${speedText(Math.round(bpm * 10) / 10)} it flashes ${flashes.toFixed(1)} times a second.`;
    }
    return '';
  });

  constructor() {
    // A new round from the desk program when the effect, its live values or the plan change: at once, and while the
    // editor or a live fader keeps changing it, the newest at most every PREVIEW_ASK_MS, so that the preview follows
    // the hand. An answer that comes after a later one, or of another effect, is too late.
    effect((onCleanup) => {
      const shown = this.shown();
      const plan = this.store.stage();
      const ask = () => {
        const asked = ++this.asked;
        this.askedAt = performance.now();
        void this.store.previewEffectLights(shown).then((preview) => {
          if (asked <= this.answered || shown.number !== this.number()) return;
          this.answered = asked;
          this.round.set(preview ? roundOf(preview, plan) : null);
        });
      };
      const wait = this.askedAt + PREVIEW_ASK_MS - performance.now();
      if (wait <= 0) {
        ask();
        return;
      }
      const timer = setTimeout(ask, wait);
      onCleanup(() => clearTimeout(timer));
    });
    // another effect: nothing of the one before while its round comes (an edit of the same one keeps it)
    effect(() => {
      this.number();
      this.round.set(null);
    });
    effect(() => {
      this.playback();
      this.playbackAt = performance.now();
    });

    // Drawn when its moment, what it shows or its size changed, not on every frame: a round that stands still (none
    // yet, its times run, a speed of 0, one moment only, or with reduced motion) costs nothing while it stands.
    effect(() => {
      this.round();
      this.center();
      this.mapShown();
      this.store.stage();
      this.settings.colors();
      this.changed = true;
    });
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => (this.changed = true)) : null;
    effect((onCleanup) => {
      const map = this.mapCanvas()?.nativeElement;
      if (!map || !sizes) return;
      sizes.observe(map);
      onCleanup(() => sizes.unobserve(map));
    });
    let frame = 0;
    afterNextRender(() => {
      sizes?.observe(this.planCanvas().nativeElement);
      const loop = (now: number) => {
        this.drawIfMoved(now);
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      sizes?.disconnect();
    });
  }

  protected showAll(alone: boolean): void {
    this.alone.set(alone);
  }

  protected setFromMiddle(fromMiddle: boolean): void {
    this.settings.setPanTiltFromMiddle(fromMiddle);
  }

  // ---------------------------------------------------------------- the center of the movement chosen

  /** A pan or a tilt of the center as written: from the edge as it is, or from the middle. */
  protected shownValue(value: number): number {
    return this.fromMiddle() ? Math.round((value - 50) * 10) / 10 : value;
  }

  /** Its own center (the middle of the range at first), or around where each head points. */
  protected onOwn(event: Event): void {
    const own = (event.target as HTMLInputElement).checked;
    this.change(own ? { centerPan: 50, centerTilt: 50 } : { centerPan: null, centerTilt: null });
  }

  /** A pan or a tilt typed: taken when it is a number in the range written, else the field shows the center again. */
  protected onCenterField(key: 'centerPan' | 'centerTilt', event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = Number(field.value.trim().replace(',', '.').replace('−', '-'));
    const middle = this.fromMiddle();
    const [min, max] = middle ? [-50, 50] : [0, 100];
    const center = this.center();
    if (field.value.trim() === '' || !Number.isFinite(typed) || typed < min || typed > max || !center) {
      if (center) field.value = String(this.shownValue(key === 'centerPan' ? center.pan : center.tilt));
      return;
    }
    this.change({ [key]: Math.round((middle ? typed + 50 : typed) * 10) / 10 });
  }

  /** ↺: the center back in the middle of the range. */
  protected toMiddle(): void {
    this.change({ centerPan: 50, centerTilt: 50 });
  }

  protected onDown(event: PointerEvent): void {
    if (!this.movable() || event.button !== 0) return;
    this.dragging = true;
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // a pointer the browser does not know (a test's event): the press works without the capture
    }
    this.moveCenter(event);
  }

  protected onMove(event: PointerEvent): void {
    if (this.dragging) this.moveCenter(event);
    this.showAim(event);
  }

  protected onUp(event: PointerEvent): void {
    this.dragging = false;
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // not captured
    }
  }

  protected onLeave(): void {
    this.aim.set(null);
  }

  // The pan and tilt under the pointer, by it over the map: in the square of the range only (while a drag goes
  // on, at its edge too).
  private showAim(event: PointerEvent): void {
    const place = this.placeOf(event);
    const canvas = this.mapCanvas()?.nativeElement;
    if (!place || !canvas || (!place.inside && !this.dragging)) {
      this.aim.set(null);
      return;
    }
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const written = (value: number) => {
      const shown = this.shownValue(value);
      if (!this.fromMiddle() || shown === 0) return `${shown}`;
      return shown > 0 ? `+${shown}` : `−${-shown}`;
    };
    this.aim.set({
      x,
      y: event.clientY - box.top,
      flip: x > box.width * 0.6,
      text: `Pan ${written(place.pan)} %, Tilt ${written(place.tilt)} %`,
    });
  }

  // The pan and tilt where the pointer is, in the square of the map: in per cent with one decimal, from the edge;
  // and whether the pointer is inside that square. Null where the map has no room for the square.
  private placeOf(event: PointerEvent): { pan: number; tilt: number; inside: boolean } | null {
    const canvas = this.mapCanvas()?.nativeElement;
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    const { left, top, side } = mapSquare(box.width, box.height, 8);
    if (side <= 0) return null;
    const across = (event.clientX - box.left - left) / side;
    const down = (event.clientY - box.top - top) / side;
    const share = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1000) / 10;
    const inside = across >= 0 && across <= 1 && down >= 0 && down <= 1;
    return { pan: share(across), tilt: share(down), inside };
  }

  private moveCenter(event: PointerEvent): void {
    const place = this.placeOf(event);
    if (!place) return;
    const center = this.center();
    if (center?.pan === place.pan && center.tilt === place.tilt) return;
    this.change({ centerPan: place.pan, centerTilt: place.tilt });
  }

  // A change of the center of the layer chosen; nothing while the stack is live.
  private change(change: Partial<Effect>): void {
    if (this.locked()) return;
    this.store.setEffect(withLayerChange(this.effect(), this.at(), change));
  }

  // ---------------------------------------------------------------- the drawing

  /** Where the effect is in its round now: with its playback while it runs, by its speed otherwise. */
  private between(round: PreviewRound, now: number): Between {
    const cycles = cyclesAt({
      now,
      startedAt: this.startedAt,
      playback: this.playback(),
      playbackAt: this.playbackAt,
      bpm: this.bpm(),
      times: this.effect().times ?? 0,
      factor: this.factor(),
      slowedBy: this.slowedBy(),
      still: this.still,
    });
    return momentOfRound(round, cycles);
  }

  /** The moment last drawn, and whether what is shown changed otherwise since (the round, the plan, a size, a color). */
  private drawn: Between | null = null;
  private changed = true;
  private effectColor = '';

  /** Draws the preview at this moment, if it is not the one drawn and nothing else changed. */
  private drawIfMoved(now: number): void {
    const round = this.round();
    const when = round ? this.between(round, now) : STANDING;
    if (!this.changed && this.drawn && sameMoment(this.drawn, when)) return;
    if (this.changed || !this.effectColor)
      this.effectColor = getComputedStyle(document.documentElement).getPropertyValue('--effect').trim() || '#b388ff';
    this.changed = false;
    this.drawn = when;
    this.draw(round, when, this.effectColor);
  }

  private draw(round: PreviewRound | null, when: Between, effectColor: string): void {
    const plan = this.planCanvas().nativeElement;
    const map = this.mapCanvas()?.nativeElement;
    paintOn(plan, (paint, width, height, ratio) => {
      if (round) drawPlan(paint, round, this.store.stage(), when, width, height, ratio, effectColor);
      else {
        paint.fillStyle = '#08090b';
        paint.fillRect(0, 0, width, height);
      }
    });
    if (map) {
      const center = this.center();
      paintOn(map, (paint, width, height, ratio) => {
        const empty: PreviewRound = { frames: 1, cycles: 1, lights: [] };
        drawMap(
          paint,
          round ?? empty,
          when,
          width,
          height,
          ratio,
          effectColor,
          center && { pan: center.pan / 100, tilt: center.tilt / 100 },
        );
      });
    }
  }
}

/** The moment of a preview without a round. */
const STANDING: Between = { at: 0, next: 0, part: 0 };

// A canvas as big as it shows, in pixels of the screen, and its drawing.
function paintOn(
  canvas: HTMLCanvasElement,
  draw: (paint: CanvasRenderingContext2D, width: number, height: number, ratio: number) => void,
): void {
  const box = canvas.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return; // not laid out, or hidden: nothing to show
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(box.width * ratio));
  const height = Math.max(1, Math.round(box.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const paint = canvas.getContext('2d');
  if (paint) draw(paint, width, height, ratio);
}
