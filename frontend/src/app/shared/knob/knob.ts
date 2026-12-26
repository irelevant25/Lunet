import { Component, ElementRef, computed, inject, input, linkedSignal, output } from '@angular/core';
import { WheelNotches } from '../wheel-notches';

/** The arc of a knob: from down left (135°) round over the top to down right, 270° in all, as the console's. */
const START = 135;
const SWEEP = 270;
/** How far a drag up or down goes for the whole arc, in pixels. */
const DRAG_RANGE = 200;
/** Page Up and Page Down move this many steps. */
const PAGE_STEPS = 10;

/**
 * A knob for a value of an editor, turned with the pointer, the wheel or the keys. Two kinds:
 *
 * - An arc (as the console's knobs): from `min` down left over the top to `max` down right; a drag up turns it
 *   up, a drag down turns it down.
 * - A dial (`dial`), for an angle or a place in a cycle, which go round: the whole circle, `min` where
 *   `zero` points (degrees clockwise from the right), and a press or a drag points it where the pointer is.
 *   The keys and the wheel go on round past the end.
 *
 * A finger turns a dial from where it stands, by how far it goes round, and does not make it jump to where it
 * touches. The wheel turns it a step at a time, except in the mobile layout, where the wheel scrolls the page
 * (and, with `wheelWhenFocused`, while it has no focus). The arrows turn it a step, Page Up and Page Down ten,
 * Home and End to the ends; a double click puts back `reset` when it has one. Like the fader it does not keep
 * its value: it shows `value` and asks for another with `valueChange`.
 */
@Component({
  host: {
    role: 'slider',
    '[attr.tabindex]': 'disabled() ? -1 : 0',
    '[attr.aria-valuemin]': 'min()',
    '[attr.aria-valuemax]': 'max()',
    '[attr.aria-valuenow]': 'value()',
    '[attr.aria-valuetext]': 'valueText() ?? shown()',
    '[attr.aria-label]': 'label()',
    '[attr.aria-disabled]': 'disabled() || null',
    '[class.dial]': 'dial()',
    '[class.disabled]': 'disabled()',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'onUp($event)',
    '(dblclick)': 'onReset()',
    '(keydown)': 'onKey($event)',
    '(wheel)': 'onWheel($event)',
  },
  selector: 'lm-knob',
  styleUrl: './knob.css',
  templateUrl: './knob.html',
})
export class Knob {
  readonly value = input(0);
  readonly valueChange = output<number>();
  readonly min = input(0);
  readonly max = input(100);
  /** How far a key or a notch of the wheel turns it. */
  readonly step = input(1);
  /** What a screen reader calls it, for example "Angle". */
  readonly label = input.required<string>();
  /** What the knob shows in its middle after the number: "°", " %". */
  readonly unit = input('');
  /** What a screen reader says for the value, where the number and its unit say too little. */
  readonly valueText = input<string | null>(null);
  /** A dial for what goes round: the whole circle, the keys and the wheel go on past the end. */
  readonly dial = input(false);
  /** A dial: where `min` points, in degrees clockwise from the right (an angle 0 to the right, a cycle -90 up). */
  readonly zero = input(0);
  /** The value a double click puts back; null for none. */
  readonly reset = input<number | null>(null);
  readonly disabled = input(false);
  /**
   * True where the room around the knob scrolls (the fields of an editor): the wheel turns it only while it has the
   * focus (after a press on it, or Tab), and scrolls the room otherwise.
   */
  readonly wheelWhenFocused = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly notches = new WheelNotches();

  /** What the knob shows in its middle: the number and its unit. */
  protected readonly shown = computed(() => `${this.value()}${this.unit()}`);

  /** The share of the way round, 0 to 1: of the arc, or of the circle of a dial (whose end is its start again). */
  private readonly share = computed(() => {
    const span = this.max() - this.min() + (this.dial() ? this.step() : 0);
    return span > 0 ? Math.min(1, Math.max(0, (this.value() - this.min()) / span)) : 0;
  });

  /** Where the needle points, degrees clockwise from the right. */
  private readonly angle = computed(() =>
    this.dial() ? this.zero() + 360 * this.share() : START + SWEEP * this.share(),
  );

  protected readonly track = arcPath(START, START + SWEEP);
  /** The arc lit as far as it is turned; none for a dial, which has no start or end. */
  protected readonly arc = computed(() =>
    this.dial() || this.share() === 0 ? null : arcPath(START, START + SWEEP * this.share()),
  );
  protected readonly needle = computed(() => {
    const [x1, y1] = polar(this.angle(), this.dial() ? 0 : 15);
    const [x2, y2] = polar(this.angle(), 30);
    return { x1, y1, x2, y2 };
  });
  /** A dial: a mark where `min` is. */
  protected readonly mark = computed(() => {
    const [x1, y1] = polar(this.zero(), 40);
    const [x2, y2] = polar(this.zero(), 46);
    return { x1, y1, x2, y2 };
  });

  /**
   * The value it asked for last: steps count from it, so that two quick turns of the wheel are two steps
   * also before the new value has come back.
   */
  private readonly own = linkedSignal(() => this.value());
  // A drag: its pointer, where it started (down the screen, and round the middle for a finger on a dial), and the
  // value then.
  private drag: { pointer: number; y: number; angle: number | null; from: number } | null = null;

  protected onDown(event: PointerEvent): void {
    if (this.disabled() || event.button !== 0 || this.drag) return;
    event.preventDefault();
    const host = this.host.nativeElement;
    host.focus();
    try {
      host.setPointerCapture(event.pointerId);
    } catch {
      // a pointer the browser does not know (a test's event): the drag works without the capture
    }
    const finger = event.pointerType === 'touch';
    this.drag = {
      pointer: event.pointerId,
      y: event.clientY,
      angle: this.dial() && finger ? this.angleOf(event) : null,
      from: this.own(),
    };
    if (this.dial() && !finger) this.pointAt(event);
  }

  protected onMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    if (this.dial() && drag.angle !== null) this.turnBy(drag, event);
    else if (this.dial()) this.pointAt(event);
    else this.setValue(drag.from + ((drag.y - event.clientY) / DRAG_RANGE) * (this.max() - this.min()));
  }

  protected onUp(event: PointerEvent): void {
    if (this.drag?.pointer === event.pointerId) this.drag = null;
  }

  protected onReset(): void {
    const reset = this.reset();
    if (!this.disabled() && reset !== null) this.setValue(reset);
  }

  protected onKey(event: KeyboardEvent): void {
    if (this.disabled() || event.defaultPrevented) return; // a shortcut's press turns nothing
    const steps: Record<string, number> = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: PAGE_STEPS,
      PageDown: -PAGE_STEPS,
    };
    if (event.key in steps) this.turn(steps[event.key]);
    else if (event.key === 'Home') this.setValue(this.min());
    else if (event.key === 'End') this.setValue(this.max());
    else return;
    event.preventDefault();
  }

  protected onWheel(event: WheelEvent): void {
    // in the mobile layout the page scrolls, and the wheel belongs to the page; so it does to a room that scrolls
    const host = this.host.nativeElement;
    if (this.disabled() || host.ownerDocument.documentElement.classList.contains('mobile')) return;
    if (this.wheelWhenFocused() && host.ownerDocument.activeElement !== host) return;
    if (event.deltaY === 0 && event.deltaX === 0) return;
    event.preventDefault();
    // a step for each notch of a wheel; the small turns of a touchpad add up to one
    const notches = this.notches.take(event);
    if (notches !== 0) this.turn(notches);
  }

  // Some steps on: a dial goes round past its end, an arc stops there.
  private turn(steps: number): void {
    const next = this.own() + steps * this.step();
    if (!this.dial()) {
      this.setValue(next);
      return;
    }
    const span = this.max() - this.min() + this.step();
    this.setValue(this.min() + ((((next - this.min()) % span) + span) % span));
  }

  // Where the pointer is round the middle of the knob, degrees clockwise from the right; null right in the middle.
  private angleOf(event: PointerEvent): number | null {
    const box = this.host.nativeElement.querySelector('svg')?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    return x === 0 && y === 0 ? null : (Math.atan2(y, x) * 180) / Math.PI;
  }

  // A dial points where the pointer is, round its middle.
  private pointAt(event: PointerEvent): void {
    const angle = this.angleOf(event);
    if (angle === null) return;
    const degrees = (((angle - this.zero()) % 360) + 360) % 360;
    const span = this.max() - this.min() + this.step();
    const value = this.min() + (degrees / 360) * span;
    // the end of the circle is its start again
    this.setValue(value >= this.max() + this.step() / 2 ? this.min() : value);
  }

  // A finger on a dial turns it by how far it has gone round since it touched, past the end too.
  private turnBy(drag: { angle: number | null; from: number }, event: PointerEvent): void {
    const angle = this.angleOf(event);
    if (angle === null || drag.angle === null) return;
    const turned = ((((angle - drag.angle) % 360) + 540) % 360) - 180; // the short way round, -180 to 180
    const span = this.max() - this.min() + this.step();
    const value = drag.from + (turned / 360) * span;
    const wrapped = this.min() + ((((value - this.min()) % span) + span) % span);
    // the end of the circle is its start again
    this.setValue(wrapped >= this.max() + this.step() / 2 ? this.min() : wrapped);
    // go on from here, unrounded, so that more than half a turn and a slow finger both add up
    drag.angle = angle;
    drag.from = wrapped;
  }

  private setValue(value: number): void {
    const step = this.step();
    const stepped = Math.round((value - this.min()) / step) * step + this.min();
    const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    const wanted = Number(Math.min(this.max(), Math.max(this.min(), stepped)).toFixed(digits));
    if (wanted === this.own()) return;
    this.own.set(wanted);
    this.valueChange.emit(wanted);
  }
}

// A point at an angle (degrees, clockwise from the right) and a distance from the middle of the knob.
function polar(angle: number, radius: number): [number, number] {
  const turn = (angle * Math.PI) / 180;
  return [50 + radius * Math.cos(turn), 50 + radius * Math.sin(turn)];
}

function arcPath(from: number, to: number): string {
  const radius = 42;
  const [x0, y0] = polar(from, radius);
  const [x1, y1] = polar(Math.max(from + 0.01, to), radius);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
