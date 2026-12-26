import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  LightGroup,
  STAGE_BACK_ROOM,
  STAGE_FRONT_ROOM,
  STAGE_SIDE_ROOM,
  StageLight,
  StagePlan,
} from '../../desk/desk-types';
import { MAX_SHOWN_FLASHES, shutterClosed, typeOf, wheelColorOf } from '../../fixtures/fixtures';
import { EFFECT_LOOK_MS, HeldLooks, SLOW_LOOK_MS, flashingLights } from '../../stage/flash-hold';
import { lookOf } from '../../stage/stage-lights';
import { BeamWay, beamWayOf } from '../../stage/stage-beam';
import type { ConsoleControl } from '../console';

/** How far a press beside the lights must move before it draws a frame, in pixels. */
const DRAG_PIXELS = 4;

/** A place of a light on the plan, in per cent of the plan and in squares. */
interface ShownPlace {
  readonly key: string;
  readonly light: StageLight;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly depth: number;
  readonly angle: number;
  readonly square: boolean;
  /** How far under its middle its name stands, in squares. */
  readonly below: number;
}

/** A frame drawn over the plan, in per cent of it. */
interface Frame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Stage on the console: the plan of the stage with every light at its places, to choose lights on for the
 * buttons of presets (they give the chosen ones a color, a position or an effect). A click on a light adds it to
 * those chosen, or takes it out when it is chosen; a frame drawn from beside the lights adds those whose middle is
 * in it; a click beside them chooses none (the owner's word, 2026-12-22: the same on a PC, a phone and a tablet,
 * where Ctrl, the only way to choose several, was not to be had). A light at several places is one light. Under
 * the plan a key for every group of the patch adds its lights (or takes them out when all are chosen), and All
 * chooses every light.
 * Enter or Space on a light adds it or takes it out. The lights show their colors twice a second, and a moving
 * head where it points as the Stage view draws it, as it moves (dashed while it gives no light). What is
 * chosen is this device's own (DeskStore.consoleChosen). While the console is laid out it is only moved.
 */
@Component({
  host: { class: 'console-control', '[class.editing]': 'editing()' },
  selector: 'lm-console-stage',
  styleUrl: './console-stage.css',
  templateUrl: './console-stage.html',
})
export class ConsoleStage {
  readonly control = input.required<ConsoleControl>();
  /** True while the console is laid out. */
  readonly editing = input(false);

  protected readonly store = inject(DeskStore);
  private readonly planBox = viewChild<ElementRef<HTMLElement>>('plan');

  protected readonly title = computed(() => this.control().label || 'Stage');
  /** The whole plan in squares: the stage and the room around it, as the Stage view has it. */
  protected readonly totalWidth = computed(() => this.store.stage().width + 2 * STAGE_SIDE_ROOM);
  protected readonly totalDepth = computed(
    () => this.store.stage().depth + STAGE_BACK_ROOM + STAGE_FRONT_ROOM,
  );
  /** Where the stage itself is on the plan, in per cent. */
  protected readonly stageBox = computed(() => ({
    left: (STAGE_SIDE_ROOM / this.totalWidth()) * 100,
    top: (STAGE_BACK_ROOM / this.totalDepth()) * 100,
    width: (this.store.stage().width / this.totalWidth()) * 100,
    height: (this.store.stage().depth / this.totalDepth()) * 100,
  }));

  /** Every place of every light, in the order of the lights. */
  protected readonly places = computed<readonly ShownPlace[]>(() =>
    this.store.stage().lights.flatMap((light) =>
      light.places.map((at, index): ShownPlace => {
        const turn = (at.angle * Math.PI) / 180;
        const half = (Math.abs(Math.sin(turn)) * at.width + Math.abs(Math.cos(turn)) * at.depth) / 2;
        return {
          key: `${light.id}.${index}`,
          light,
          left: ((at.x + STAGE_SIDE_ROOM) / this.totalWidth()) * 100,
          top: ((at.y + STAGE_BACK_ROOM) / this.totalDepth()) * 100,
          width: Math.max(0.4, at.width - 0.12),
          depth: Math.max(0.4, at.depth - 0.12),
          angle: at.angle,
          square: at.shape === 'square',
          below: half + 0.1,
        };
      }),
    ),
  );

  /** The groups of the patch that have lights, for their keys under the plan. */
  protected readonly groups = computed(() =>
    this.store.stage().groups.filter((group) => group.lights.length > 0),
  );
  protected readonly chosen = computed(() => new Set(this.store.consoleChosen()));
  /** What is chosen, in words, for the line over the plan and a screen reader. */
  protected readonly said = computed(() => {
    const count = this.chosen().size;
    return count === 0 ? 'None chosen' : count === 1 ? '1 light chosen' : `${count} lights chosen`;
  });

  /**
   * The color each light shows, as "r g b", by its number; empty for one that is dark. A new color shows at once and
   * stays at least EFFECT_LOOK_MS, a second in an effect that flashes faster than the screen may: never more than 3
   * flashes a second, and every flash of a beat at the usual tempos shows (the owner found most of them missing while
   * the colors came twice a second, 2026-12-23).
   */
  protected readonly colors = computed<ReadonlyMap<number, string>>(() => {
    this.recheck();
    this.store.playback();   // every message while something moves: a held color ends on time
    const plan = this.store.stage();
    const output = this.store.output();
    const flashing = this.flashing();
    const now = performance.now();
    const colors = new Map<number, string>();
    for (const light of plan.lights) {
      const hertz = flashing.get(light.id) ?? 0;
      const hold = hertz > MAX_SHOWN_FLASHES ? SLOW_LOOK_MS : EFFECT_LOOK_MS;
      colors.set(light.id, this.held.look(light.id, now, hold, () => colorOf(plan, light, output)));
    }
    return colors;
  });
  /**
   * Where each moving head points, as the Stage view draws it, by its number: anew with every change of what goes
   * out, so that a movement shows as it runs. Its color is that of the light, anew twice a second.
   */
  protected readonly beams = computed<ReadonlyMap<number, BeamWay>>(() => {
    const plan = this.store.stage();
    const output = this.store.output();
    const ways = new Map<number, BeamWay>();
    for (const light of plan.lights) {
      const way = light.places.length > 0 ? beamWayOf(light, typeOf(plan, light), output) : null;
      if (way) ways.set(light.id, way);
    }
    return ways;
  });
  /** The frame being drawn; null while none is. */
  protected readonly frame = signal<Frame | null>(null);

  // A press on the plan: where it began, whether it adds (always now), the light pressed (null beside the lights).
  private press: {
    pointer: number;
    x: number;
    y: number;
    add: boolean;
    light: number | null;
  } | null = null;

  // The colors held on the screen, and a look again when the first of them may change: the desk sends nothing more
  // once all stands still.
  private readonly flashing = computed(() => flashingLights(this.store));
  private readonly held = new HeldLooks<string>((a, b) => a === b);
  private readonly recheck = signal(0);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.colors();
      const next = this.held.nextChange(performance.now());
      clearTimeout(this.timer);
      if (next !== null) this.timer = setTimeout(() => this.recheck.update((count) => count + 1), next - performance.now() + 5);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** True when every light of the group is chosen. */
  protected groupChosen(group: LightGroup): boolean {
    const chosen = this.chosen();
    return group.lights.length > 0 && group.lights.every((id) => chosen.has(id));
  }

  protected onDown(event: PointerEvent): void {
    if (this.editing() || event.button !== 0 || this.press) return;
    const light = (event.target as HTMLElement).closest<HTMLElement>('[data-light]');
    this.press = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      add: true, // a click adds, on every device alike: Ctrl is not needed
      light: light ? Number(light.dataset['light']) : null,
    };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  protected onMove(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointer || press.light !== null) return;
    if (!this.frame() && Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_PIXELS) return;
    const box = this.planBox()?.nativeElement.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    const share = (value: number, from: number, size: number) =>
      Math.max(0, Math.min(100, ((value - from) / size) * 100));
    const left = share(Math.min(press.x, event.clientX), box.left, box.width);
    const right = share(Math.max(press.x, event.clientX), box.left, box.width);
    const top = share(Math.min(press.y, event.clientY), box.top, box.height);
    const bottom = share(Math.max(press.y, event.clientY), box.top, box.height);
    this.frame.set({ left, top, width: right - left, height: bottom - top });
  }

  protected onUp(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointer) return;
    this.press = null;
    const frame = this.frame();
    this.frame.set(null);
    if (event.type === 'pointercancel') return;
    if (press.light !== null) {
      this.choose(press.light, press.add);
      return;
    }
    if (frame) {
      const inside = this.places()
        .filter(
          (place) =>
            place.left >= frame.left &&
            place.left <= frame.left + frame.width &&
            place.top >= frame.top &&
            place.top <= frame.top + frame.height,
        )
        .map((place) => place.light.id);
      this.store.chooseConsoleLights([...new Set([...this.store.consoleChosen(), ...inside])]);
      return;
    }
    this.store.chooseConsoleLights([]); // a click beside the lights: none is chosen
  }

  /** Enter or Space on a light: it is added, or taken out; not by a press that a shortcut took (the space bar as GO). */
  protected onKey(event: Event, light: number): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (!this.editing()) this.choose(light, true);
  }

  /** A group's key: its lights join those chosen; when all of them are chosen already, they are taken out. */
  protected chooseGroup(group: LightGroup): void {
    if (this.editing()) return;
    const chosen = this.store.consoleChosen();
    this.store.chooseConsoleLights(
      this.groupChosen(group)
        ? chosen.filter((id) => !group.lights.includes(id))
        : [...new Set([...chosen, ...group.lights])],
    );
  }

  /** All: every light on the plan. */
  protected chooseAll(): void {
    if (this.editing()) return;
    this.store.chooseConsoleLights(
      this.store
        .stage()
        .lights.filter((light) => light.places.length > 0)
        .map((light) => light.id),
    );
  }

  // A light alone; with "add", it joins the chosen, or leaves them when it is chosen already.
  private choose(light: number, add: boolean): void {
    const chosen = this.store.consoleChosen();
    if (!add) this.store.chooseConsoleLights([light]);
    else if (chosen.includes(light)) this.store.chooseConsoleLights(chosen.filter((id) => id !== light));
    else this.store.chooseConsoleLights([...chosen, light]);
  }

}

// The color of a light from what goes out now: its brightest cell; empty for a dark one or a device.
function colorOf(plan: StagePlan, light: StageLight, output: readonly number[]): string {
  const type = typeOf(plan, light);
  const look = lookOf(
    light,
    output,
    type ? { color: wheelColorOf(light, type, output), dark: shutterClosed(light, type, output) } : {},
  );
  const brightest = look.cells.reduce<(typeof look.cells)[number] | null>(
    (best, cell) => (best === null || cell.brightness > best.brightness ? cell : best),
    null,
  );
  return brightest && brightest.brightness > 0.02 ? brightest.lens : '';
}
