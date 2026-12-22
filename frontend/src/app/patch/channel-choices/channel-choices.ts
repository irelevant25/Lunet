import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  FixtureRange,
  MAX_LEVEL,
  NO_LIMIT,
  StageLight,
  ChannelCurve,
  MAX_FLOOR,
} from '../../desk/desk-types';
import { channelLabel, channelSpan } from '../../desk/universes';
import {
  MixCell,
  cellColor,
  cellLevel,
  channelName,
  hasAxisLimits,
  hexOf,
  mixCells,
  panTiltOf,
  positionOf,
  rangeAt,
  typeOf,
  valuesOf,
  wheelColors,
} from '../../fixtures/fixtures';
import { PadPosition, PositionPad } from '../../fixtures/position-pad/position-pad';
import { ColorPick, ColorPicker, WheelSlot } from '../../shared/color-picker/color-picker';
import { DialogDismiss } from '../../shared/dialog-dismiss';
import { pageZoom } from '../../shared/zoom';
import { channelOwners } from '../patch';
import { NumberField } from '../../shared/number-field';
import { levelFrom } from '../../shared/levels';

/**
 * What a press on a marker of the Patch view's faders opens the choices of: one channel, or the colors of a cell of a
 * light on one fader ("Colors as one"), by the light and the channels of the cell.
 */
export type ChoicesOf =
  | { readonly kind: 'channel'; readonly channel: number }
  | { readonly kind: 'colors'; readonly lightId: number; readonly cell: MixCell };

/** What the window shows, worked out from the plan and the levels as they are now. */
interface ChoicesView {
  readonly title: string;
  readonly facts: string;
  /** The level of the channel, or of the cell's colors, 0 to 255. */
  readonly level: number;
  /** The light's cell whose color the picker sets (the one the channel is a color of); null for none. */
  readonly cell: MixCell | null;
  /** That cell's color now, for the marker in the picker's field; null while it is dark. */
  readonly cellHex: string | null;
  /** Over the picker: "Color of the light", "Color of cell 2"; null where the title says it (the colors on one fader). */
  readonly cellTitle: string | null;
  /** The colors of the channel's wheel, and the one it shows now. */
  readonly slots: readonly WheelSlot[];
  readonly slotHex: string | null;
  /** Where a moving head points, for a channel of its pan or tilt; null for any other. */
  readonly pad: PadPosition | null;
  readonly bounds: { panLow: number; panHigh: number; tiltLow: number; tiltHigh: number } | null;
  /** What the channel does at its values, from the light's list, with the one it stands in now (-1 for none). */
  readonly ranges: readonly FixtureRange[];
  readonly current: number;
  /** The light, for the picker and the pad. */
  readonly light: StageLight;
  /** How the channel gives its level on the way out (its channel of the light, from 1); null for the colors of a cell. */
  readonly curve: {
    readonly channel: number;
    readonly kind: 'none' | 'switch' | 'floor';
    readonly percent: number;
  } | null;
}

/** Room left between the window and the marker, and the edge of the window of the browser, in pixels. */
const GAP = 8;

/** The parts of a view a set of colors has none of. */
const NOTHING = {
  slots: [] as readonly WheelSlot[],
  slotHex: null,
  pad: null,
  bounds: null,
  ranges: [] as readonly FixtureRange[],
  current: -1,
} as const;

/** The limits of a head's pan and tilt, for the frame on the pad. */
function boundsOf(light: StageLight): ChoicesView['bounds'] {
  return {
    panLow: light.panLow ?? 0,
    panHigh: light.panHigh ?? NO_LIMIT,
    tiltLow: light.tiltLow ?? 0,
    tiltHigh: light.tiltHigh ?? NO_LIMIT,
  };
}

/**
 * The choices of a channel of the Patch view's faders, in a small window next to its marker: what the channel can be
 * set to, as the Fixtures view offers it for a whole light. A color of light (red, green, blue, white, amber) has the
 * color picker of its cell, which mixes the cell's colors (the fader of "Colors as one" the same); a color wheel the
 * colors of the wheel; pan and tilt the pad of where the head points; a channel that does several things the list of
 * them from the light's list, each a key that puts the channel at the first value of it; and every one a field of
 * its level with Zero, Half and Full. Every choice moves the faders at once, as a fader does; Esc, ✕ or a press
 * outside closes the window.
 */
@Component({
  host: { '(window:resize)': 'onResize()' },
  imports: [NumberField, ColorPicker, DialogDismiss, PositionPad],
  selector: 'lm-channel-choices',
  styleUrl: './channel-choices.css',
  templateUrl: './channel-choices.html',
})
export class ChannelChoices {
  private readonly store = inject(DeskStore);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly levelField = viewChild<ElementRef<HTMLInputElement>>('levelField');

  /** What the window is open for; null while it is closed. */
  protected readonly of = signal<ChoicesOf | null>(null);
  /** Each channel's light (channel 1 at 0), once for each plan: the levels change far more often. */
  private readonly owners = computed(() => channelOwners(this.store.stage()));
  /** The marker that opened it: the window stands next to it, and the focus goes back to it. */
  private anchor: HTMLElement | null = null;

  protected readonly view = computed<ChoicesView | null>(() => {
    const of = this.of();
    if (!of) return null;
    const plan = this.store.stage();
    const shown = this.store.shownChannels();

    if (of.kind === 'colors') {
      const light = plan.lights.find((candidate) => candidate.id === of.lightId);
      if (!light || of.cell.length === 0) return null;
      const cells = mixCells(light);
      const index = cells.findIndex((cell) => cell[0].channel === of.cell[0].channel);
      const color = cellColor(of.cell, shown);
      const first = of.cell[0].channel;
      const last = of.cell[of.cell.length - 1].channel;
      return {
        ...NOTHING,
        title: cells.length > 1 ? `Color ${index + 1}` : 'Color',
        facts: `${light.name || 'A light'}, channels ${channelSpan(first, last)}`,
        level: cellLevel(of.cell, shown),
        cell: of.cell,
        cellHex: color ? hexOf(color) : null,
        cellTitle: null,
        light,
        curve: null,
      };
    }

    const owner = this.owners()[of.channel - 1];
    if (!owner) return null;
    const { light, offset } = owner;
    const type = typeOf(plan, light);
    const level = shown[of.channel - 1] ?? 0;

    const cells = mixCells(light);
    const cellIndex = cells.findIndex((cell) => cell.some((part) => part.channel === of.channel));
    const cell = cellIndex >= 0 ? cells[cellIndex] : null;
    const color = cell ? cellColor(cell, shown) : null;

    const slots = wheelColors(light, type).filter((slot) => slot.channel === of.channel);
    const ranges = type?.channels[offset]?.ranges ?? [];
    const range = rangeAt(ranges, level);

    const axes = panTiltOf(light, type);
    const moves =
      axes !== null && [axes.pan, axes.panFine, axes.tilt, axes.tiltFine].includes(of.channel);

    return {
      title: channelName(light, offset, type),
      facts: `${light.name || 'A light'}, channel ${channelLabel(of.channel)}`,
      level,
      cell,
      cellHex: color ? hexOf(color) : null,
      cellTitle: cell
        ? cells.length > 1
          ? `Color of cell ${cellIndex + 1}`
          : 'Color of the light'
        : null,
      slots,
      slotHex: range?.color ?? null,
      pad: moves && axes ? positionOf(axes, shown) : null,
      bounds: moves && hasAxisLimits(light) ? boundsOf(light) : null,
      ranges: ranges.length > 1 ? ranges : [],
      current: range ? ranges.indexOf(range) : -1,
      light,
      curve: curveOf(light, offset + 1),
    };
  });

  protected readonly valuesOf = valuesOf;
  protected readonly maxLevel = MAX_LEVEL;
  protected readonly maxFloor = MAX_FLOOR;
  /** While the stack is live nothing of the plan changes. */
  protected readonly locked = this.store.live;

  /** The curve chosen for the channel: as it is, a switch, or a floor (5 % at first). */
  protected setCurve(event: Event): void {
    const view = this.view();
    if (!view?.curve) return;
    const kind = (event.target as HTMLSelectElement).value;
    const curve: ChannelCurve | null =
      kind === 'switch'
        ? { channel: view.curve.channel, kind: 'switch' }
        : kind === 'floor'
          ? {
              channel: view.curve.channel,
              kind: 'floor',
              percent: view.curve.percent || FIRST_FLOOR,
            }
          : null;
    this.putCurve(view.light, view.curve.channel, curve);
  }

  /** The floor typed, 1 to MAX_FLOOR per cent; text that is no number puts the field back. */
  protected setFloor(event: Event): void {
    const view = this.view();
    const field = event.target as HTMLInputElement;
    if (!view?.curve) return;
    const typed = Math.round(Number(field.value));
    if (!Number.isFinite(typed) || field.value.trim() === '') {
      field.value = String(view.curve.percent);
      return;
    }
    const percent = Math.min(MAX_FLOOR, Math.max(1, typed));
    field.value = String(percent);
    this.putCurve(view.light, view.curve.channel, {
      channel: view.curve.channel,
      kind: 'floor',
      percent,
    });
  }

  // The light with the channel's curve in place of the one it had (none: as it is).
  private putCurve(light: StageLight, channel: number, curve: ChannelCurve | null): void {
    if (this.store.live()) return;
    const curves = [
      ...(light.curves ?? []).filter((other) => other.channel !== channel),
      ...(curve ? [curve] : []),
    ].sort((a, b) => a.channel - b.channel);
    const plan = this.store.stage();
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((other) => (other.id === light.id ? { ...other, curves } : other)),
    });
  }

  constructor() {
    // The light it was open for is gone (taken out, another project): the window closes rather than stand empty.
    effect(() => {
      if (this.of() !== null && this.view() === null) untracked(() => this.close());
    });

    // The field of the level shows the level as it moves (an effect, a sequence), but never while it is typed in.
    effect(() => {
      const field = this.levelField()?.nativeElement;
      const level = this.view()?.level;
      if (field && level !== undefined && document.activeElement !== field)
        field.value = String(level);
    });
  }

  /** Opens the window for a channel, or the colors of a cell, next to the marker that was pressed. */
  open(of: ChoicesOf, anchor: HTMLElement): void {
    this.of.set(of);
    this.anchor = anchor;
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
    // once it shows what it is open for: its size is known then
    afterNextRender(() => this.place(), { injector: this.injector });
  }

  /** A color pressed or dragged to: the cell mixes it; a slot of a wheel puts the channel there. */
  protected pick(pick: ColorPick): void {
    const view = this.view();
    if (!view) return;
    if (pick.kind === 'slot') this.store.setChannel(pick.channel, pick.value);
    else if (view.cell) this.store.setCellColor(view.light, view.cell, pick.rgb);
  }

  /** The pad: the head points there. */
  protected point(position: PadPosition): void {
    const view = this.view();
    if (view) this.store.setFixturePosition(view.light, position.x, position.y);
  }

  /** The channel, or the cell's colors keeping their mix, to a level. */
  protected setLevel(level: number): void {
    const of = this.of();
    const clamped = Math.max(0, Math.min(MAX_LEVEL, Math.round(level)));
    if (of?.kind === 'channel') this.store.setChannel(of.channel, clamped);
    else if (of?.kind === 'colors') this.store.setCellLevel(of.cell, clamped);
  }

  /** True while the field of the level holds what was typed and its change has not taken it yet. */
  private typed = false;

  protected onLevelInput(): void {
    this.typed = true;
  }

  /** Esc in the field of the level: what was typed goes as the window closes, where its change took a level typed halfway. */
  protected dropTyped(event: Event): void {
    this.typed = false;
    (event.target as HTMLInputElement).value = String(this.view()?.level ?? 0);
  }

  /** The field of the level left without a change: it shows the level as it is now (it may have moved meanwhile). */
  protected showLevel(event: Event): void {
    if (this.typed) return; // its change takes what was typed
    (event.target as HTMLInputElement).value = String(this.view()?.level ?? 0);
  }

  /** The field of the level, when it is left or Enter is pressed: a number from 0 to 255, else it shows the level again. */
  protected typeLevel(event: Event): void {
    this.typed = false;
    const field = event.target as HTMLInputElement;
    // a per cent too ("50%"); a number past full is held at full
    const typed = levelFrom(field.value) ?? Number(field.value);
    if (field.value.trim() === '' || !Number.isFinite(typed)) {
      field.value = String(this.view()?.level ?? 0);
      return;
    }
    this.setLevel(typed);
    field.value = String(this.view()?.level ?? 0);
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  /** The window closed (✕, Esc, a press outside): the focus goes back to the marker that opened it. */
  protected onClosed(): void {
    this.of.set(null);
    const anchor = this.anchor;
    this.anchor = null;
    if (anchor?.isConnected) anchor.focus();
  }

  /** The browser's window changed its size: the window stands next to its marker again. */
  protected onResize(): void {
    if (this.dialog().nativeElement.open) this.place();
  }

  // The window above the marker, where the faders below stay in sight, or under it when there is no room above; kept
  // inside the browser's window. Rectangles are in the window's pixels, the window's place in the page's (the zoom of
  // Settings taken out).
  private place(): void {
    const dialog = this.dialog().nativeElement;
    const anchor = this.anchor;
    if (!anchor || typeof window === 'undefined') return;
    const mark = anchor.getBoundingClientRect();
    const box = dialog.getBoundingClientRect();
    let top = mark.top - box.height - GAP;
    if (top < GAP) top = mark.bottom + GAP;
    top = Math.max(GAP, Math.min(top, window.innerHeight - box.height - GAP));
    const left = Math.max(
      GAP,
      Math.min(mark.left + mark.width / 2 - box.width / 2, window.innerWidth - box.width - GAP),
    );
    const zoom = pageZoom();
    dialog.style.top = `${top / zoom}px`;
    dialog.style.left = `${left / zoom}px`;
  }
}

/** The floor a channel gets when Floor is chosen, in per cent: a filament lamp kept warm, not lit. */
const FIRST_FLOOR = 5;

// The curve of a channel of a light, from 1, as the choices show it.
function curveOf(light: StageLight, channel: number): NonNullable<ChoicesView['curve']> {
  const curve = (light.curves ?? []).find((item) => item.channel === channel);
  const kind = curve?.kind === 'switch' ? 'switch' : curve?.kind === 'floor' ? 'floor' : 'none';
  return { channel, kind, percent: kind === 'floor' ? (curve?.percent ?? FIRST_FLOOR) : 0 };
}
