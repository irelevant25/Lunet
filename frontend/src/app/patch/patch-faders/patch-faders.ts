import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DeskSettings } from '../../desk/desk-settings';
import { DeskStore } from '../../desk/desk-store';
import { MAX_LEVEL, StageLight, UNIVERSE_SIZE } from '../../desk/desk-types';
import { channelKeysArmed } from '../../desk/function-mode';
import { LampLevel, channelLamp } from '../../desk/lamps';
import { joinNote } from '../../desk/notes';
import { channelLabel, channelNumber, channelSpan, universeOf, universeStart } from '../../desk/universes';
import { MixCell, cellColor, cellLevel, hexOf, mixCells } from '../../fixtures/fixtures';
import { FaderStrip } from '../../shared/fader-strip/fader-strip';
import { ChannelChoices, ChoicesOf } from '../channel-choices/channel-choices';
import { ChannelRole, channelRoles } from '../channel-roles';
import { ChannelMark, channelOwners, lastChannel, markColor } from '../patch';
import { PatchState } from '../patch-state';

/** Strips drawn beyond each side of what is in sight, so that a quick scroll finds them there. */
const BEYOND = 8;

/** How far apart two strips stand before they are measured, and the width of the strip before it is: a window of 1600 pixels. */
const FIRST_PITCH = 64;
const FIRST_WIDTH = 1600;

/**
 * A fader of the strip: one channel, or with "Colors as one" the red, green, blue, white and amber of a cell of a light
 * on one fader (standing where its first channel stands), with the light, the cell, and which cell it is of how many.
 */
type StripItem =
  | { readonly kind: 'channel'; readonly key: string; readonly channel: number }
  | {
      readonly kind: 'colors';
      readonly key: string;
      readonly channel: number;
      readonly last: number;
      readonly light: StageLight;
      readonly cell: MixCell;
      readonly index: number;
      readonly count: number;
    };

/**
 * The faders of the universe the Patch view shows, as wide as the view and scrolling sideways: the channel
 * faders of Main, each with its level, its key and its note (where none was typed, the light and what the
 * channel does there), the band in the color of its light over it, and under the band a mark of what the
 * channel does (a circle in its color of light, a square with a picture): a press on it opens the channel's choices
 * (ChannelChoices). They are as high as the room the view leaves them. Only the strips in sight are drawn (and a few
 * beside them), so that the view opens as fast as the others: room as wide as the rest stands in for them. When a
 * light is chosen on the map, its faders come into sight, in its color.
 *
 * Three keys over them, kept by the device: Only the chosen light (its faders alone), Colors as one (the red, green,
 * blue, white and amber of each cell of a light on one fader, which moves them keeping their mix, under a mark of its
 * color that opens the color picker), and Numbers in the light (the keys numbered 1 to the light's last channel). While
 * a sequence is recorded the colors stand apart again, so that each channel's key can go into it.
 */
@Component({
  imports: [ChannelChoices, FaderStrip],
  selector: 'lm-patch-faders',
  styleUrl: './patch-faders.css',
  templateUrl: './patch-faders.html',
})
export class PatchFaders {
  protected readonly state = inject(PatchState);
  protected readonly store = inject(DeskStore);
  protected readonly settings = inject(DeskSettings);
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private readonly choices = viewChild.required(ChannelChoices);
  private readonly destroyRef = inject(DestroyRef);

  /** From one strip to the next, in pixels: a strip and the gap after it. */
  private readonly pitch = signal(FIRST_PITCH);
  /** The gap between two strips, in pixels. */
  private readonly gap = signal(4);
  /** Where the strip is scrolled to, and how wide it is, in pixels. */
  private readonly view = signal({ left: 0, width: FIRST_WIDTH });

  /**
   * True while a sequence is recorded: then the channel keys blink and can be pressed, and each press
   * puts that channel into the sequence as a step, as on Main.
   */
  protected readonly armed = computed(() => channelKeysArmed(this.store.mode()));

  /** Each channel's light and its place in it (channel 1 at 0); null for a free channel. */
  private readonly owners = computed(() => channelOwners(this.store.stage()));

  /** For each channel (channel 1 at 0): what it does in its light, for the mark over its fader; null for none. */
  protected readonly roles = computed(() => channelRoles(this.store.stage()));

  /**
   * With "Colors as one" (and no sequence being recorded): the faders of the cells' colors by the channel of their
   * first color, and the other channels of those cells, which have no fader of their own then. A cell whose colors do
   * not stand side by side (a UV or a strobe between them) keeps them apart, so that a fader's numbers are its
   * channels; so does a cell whose channels another light covers first (a project from before the patch).
   */
  private readonly merged = computed(() => {
    const at = new Map<number, StripItem>();
    const inside = new Set<number>();
    if (!this.settings.patchColorsAsOne() || this.armed()) return { at, inside };
    const owners = this.owners();
    for (const light of this.store.stage().lights) {
      const cells = mixCells(light);
      cells.forEach((cell, index) => {
        if (!cell.every((part) => owners[part.channel - 1]?.light.id === light.id)) return;
        const first = cell[0].channel;
        const last = cell[cell.length - 1].channel;
        if (last - first + 1 !== cell.length) return;
        at.set(first, { kind: 'colors', key: `colors-${first}`, channel: first, last, light, cell, index, count: cells.length });
        for (const part of cell.slice(1)) inside.add(part.channel);
      });
    }
    return { at, inside };
  });

  /** The faders of the strip, in their order: those of the universe, or of the light chosen alone. */
  protected readonly items = computed<readonly StripItem[]>(() => {
    const universe = this.state.universe();
    let from = universeStart(universe);
    let to = universeStart(universe) + UNIVERSE_SIZE - 1;
    if (this.settings.patchChosenOnly()) {
      const light = this.state.chosen();
      if (!light || universeOf(light.address) !== universe) return [];
      from = Math.max(from, light.address);
      to = Math.min(to, lastChannel(light));
    }
    const { at, inside } = this.merged();
    const items: StripItem[] = [];
    for (let channel = from; channel <= to; channel++) {
      if (inside.has(channel)) continue;
      items.push(at.get(channel) ?? { kind: 'channel', key: `channel-${channel}`, channel });
    }
    return items;
  });

  /**
   * The faders drawn now, and the room that stands in for those before and after them, in pixels (0 for
   * none).
   */
  protected readonly drawn = computed(() => {
    const items = this.items();
    const pitch = this.pitch();
    const { left, width } = this.view();
    const count = items.length;
    if (count === 0) return { items, before: 0, after: 0 };
    // (scrolled past the end of fewer faders than a moment ago: the last ones, until the strip is scrolled back)
    const first = Math.min(count - 1, Math.max(0, Math.floor(left / pitch) - BEYOND));
    const last = Math.max(first, Math.min(count - 1, Math.ceil((left + width) / pitch) + BEYOND));
    const room = (number: number) => (number > 0 ? number * pitch - this.gap() : 0);
    return { items: items.slice(first, last + 1), before: room(first), after: room(count - 1 - last) };
  });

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

  /** What an empty strip says (Only the chosen light): none is chosen, or the one chosen is in another universe. */
  protected readonly emptySaid = computed(() => {
    const light = this.state.chosen();
    return light
      ? `Only the chosen light shows here, and ${light.name || 'it'} is in U${universeOf(light.address)}.`
      : 'Only the chosen light shows here: a click on one in the map chooses it.';
  });

  /** True while the strip has faders: the first ones that come are measured. */
  private readonly hasFaders = computed(() => this.items().length > 0);

  /** Where the fader of the chosen light's first channel stands in the strip; -1 for none. */
  private readonly chosenIndex = computed(() => {
    const light = this.state.chosen();
    return light ? this.items().findIndex((item) => item.channel === light.address) : -1;
  });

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

    // A view opened with no fader drawn (Only the chosen light, none chosen) has none to measure: the first ones
    // that come are measured (once each time faders come, so that a strip that cannot be measured asks no more).
    afterRenderEffect(() => {
      if (this.hasFaders() && !this.measured) untracked(() => this.measure());
    });

    // A light chosen on the map: its first fader comes into sight, near the left of the strip (the fader before it
    // still in sight).
    afterRenderEffect(() => {
      const index = this.chosenIndex();
      if (index < 0) return;
      const strip = this.strip().nativeElement;
      if (typeof strip.scrollTo === 'function')
        strip.scrollTo({ left: Math.max(0, (index - 1) * this.pitch()), behavior: 'smooth' });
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
  /** True once a drawn strip was measured. */
  private measured = false;

  // The width of a drawn strip and of the gap, and the strip's own width and scroll position.
  private measure(): void {
    const strip = this.strip().nativeElement;
    const one = strip.querySelector<HTMLElement>('lm-fader-strip');
    const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
    const width = one?.getBoundingClientRect().width ?? 0;
    if (width > 0) {
      this.measured = true;
      this.gap.set(gap);
      this.pitch.set(width + gap);
    }
    this.view.set({ left: strip.scrollLeft, width: strip.clientWidth || FIRST_WIDTH });
  }

  /** The three keys over the faders: each turns its way on or off, for this device. */
  protected toggleChosenOnly(): void {
    this.settings.setPatchChosenOnly(!this.settings.patchChosenOnly());
  }

  protected toggleColorsAsOne(): void {
    this.settings.setPatchColorsAsOne(!this.settings.patchColorsAsOne());
  }

  protected toggleLightNumbers(): void {
    this.settings.setPatchLightNumbers(!this.settings.patchLightNumbers());
  }

  /** A marker was pressed: the choices of its channel, or of the cell's colors, open next to it. */
  protected openChoices(of: ChoicesOf, anchor: HTMLElement): void {
    this.choices().open(of, anchor);
  }

  protected isChosen(channel: number): boolean {
    const chosen = this.chosen();
    return chosen !== null && channel >= chosen.from && channel <= chosen.to;
  }

  /** Lit when the channel is above zero, whether by its own fader or by a memory. */
  protected lamp(channel: number): LampLevel {
    return channelLamp(this.store.shownChannels()[channel - 1]);
  }

  /**
   * The number on the key under a fader: its number in its universe, 1 to 512; with "Numbers in the light", its
   * number in its light, 1 to the light's last channel (a free channel keeps its number in the universe).
   */
  protected caption(channel: number): number {
    const owner = this.settings.patchLightNumbers() ? this.owners()[channel - 1] : null;
    return owner ? owner.offset + 1 : channelNumber(channel);
  }

  /**
   * What a screen reader calls the fader and its key: "Channel 113 (U2)"; with "Numbers in the light", the number its
   * key shows first: "5 of Par 1, channel 14 (U1)".
   */
  protected called(channel: number): string {
    const owner = this.settings.patchLightNumbers() ? this.owners()[channel - 1] : null;
    return owner
      ? `${owner.offset + 1} of ${owner.light.name || 'a light'}, channel ${channelLabel(channel)}`
      : `Channel ${channelLabel(channel)}`;
  }

  /** The steps of the sequence being recorded that use this channel. */
  protected steps(channel: number): readonly number[] | undefined {
    return this.store.recordedSteps()?.channels.get(channel);
  }

  // ------------------------------------------------ the colors of a cell on one fader ("Colors as one")

  /** The level of the cell's colors as the faders show them: its strongest. */
  protected cellLevel(cell: MixCell): number {
    return cellLevel(cell, this.store.shownChannels());
  }

  /** The level the cell's own faders give, where a memory holds it higher. */
  protected cellOwnLevel(cell: MixCell): number {
    return cellLevel(cell, this.store.channels());
  }

  /** Lit when the cell gives light. */
  protected cellLamp(cell: MixCell): LampLevel {
    return channelLamp(this.cellLevel(cell));
  }

  /**
   * The key: the cell's colors to full, keeping their mix (from dark: in the color they had last), or to zero, by the
   * level of their own faders, as a channel's key (one a memory holds at full still goes to full). While a solo is lit
   * a press does nothing: the key is held instead.
   */
  protected toggleCell(cell: MixCell): void {
    if (this.store.soloMode()) return;
    this.store.setCellLevel(cell, this.cellOwnLevel(cell) === MAX_LEVEL ? 0 : MAX_LEVEL);
  }

  /** The key held while a solo is lit: each channel of the cell as if its own key were held. */
  protected holdCell(cell: MixCell, down: boolean): void {
    for (const part of cell) this.store.holdKey('channel', part.channel, down);
  }

  /** "Color", or "Color 2" for the second cell of a light of several. */
  protected colorsName(item: Extract<StripItem, { kind: 'colors' }>): string {
    return item.count > 1 ? `Color ${item.index + 1}` : 'Color';
  }

  /** The marker of the cell's fader: a circle in the color it mixes now, empty while it is dark. */
  protected colorsRole(item: Extract<StripItem, { kind: 'colors' }>): ChannelRole {
    const color = cellColor(item.cell, this.store.shownChannels());
    return { shape: 'circle', fill: color ? hexOf(color) : 'transparent', glyph: null, fine: false, title: this.colorsName(item) };
  }

  /** The band over the cell's fader: its light's, from the band of its first channel to that of its last. */
  protected colorsMark(item: Extract<StripItem, { kind: 'colors' }>): ChannelMark | null {
    const marks = this.store.channelMarks();
    const first = marks[item.channel - 1];
    const last = marks[item.last - 1];
    return first ? { ...first, last: last?.last ?? false } : null;
  }

  /** Under the key, as the note of a channel says it: the light, and "Color". */
  protected colorsNote(item: Extract<StripItem, { kind: 'colors' }>): string {
    return joinNote(item.light.name || 'Light', this.colorsName(item));
  }

  /**
   * What a screen reader calls the cell's fader and its key, with the numbers the key shows: "Color of Par 1 23-27,
   * channels 23 to 27 (U1)"; "Color of Par 1 3-7, ..." with "Numbers in the light".
   */
  protected colorsCalled(item: Extract<StripItem, { kind: 'colors' }>): string {
    const shown = `${this.colorsCaption(item, 'first')}-${this.colorsCaption(item, 'last')}`;
    return `${this.colorsName(item)} of ${item.light.name || 'a light'} ${shown}, channels ${channelSpan(item.channel, item.last)}`;
  }

  /** The numbers on the cell's key: the first channel's and the last's, in the universe or in the light. */
  protected colorsCaption(item: Extract<StripItem, { kind: 'colors' }>, end: 'first' | 'last'): number {
    const channel = end === 'first' ? item.channel : item.last;
    return this.settings.patchLightNumbers() ? channel - item.light.address + 1 : channelNumber(channel);
  }
}
