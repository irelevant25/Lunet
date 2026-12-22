import { Component, computed, inject, signal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { UNIVERSE_SIZE, stripNumbers } from '../../desk/desk-types';
import { channelKeysArmed } from '../../desk/function-mode';
import { LampLevel, channelLamp, channelPageLamp } from '../../desk/lamps';
import { DragScroll } from '../../shared/drag-scroll';
import { PressedInSight } from '../../shared/pressed-in-sight';
import { MeasuredWidth } from '../../shared/measured-width';
import { channelLabel, channelNumber, universeStart } from '../../desk/universes';
import { FaderStrip } from '../../shared/fader-strip/fader-strip';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * The channels: two rows of faders at first (or 1 or 4, as Settings says), and the keys that choose which
 * channels the rows show. In a project of several universes a key for each (U1, U2 ...) stands
 * above the faders, and the page keys are those of the universe shown. The page keys stand in one
 * column, which scrolls when they are too many for its height and keeps the lit one in sight; the
 * rows scroll sideways only when a channel size chosen in Settings makes them wider than the
 * window. The key under a fader puts it to full, and back to zero.
 *
 * Ctrl (⌘) and a click on keys choose their faders, Shift and a click the run from the one chosen last:
 * a fader of one of them moved puts them all at its level. Esc lets them go.
 */
@Component({
  imports: [DragScroll, FaderStrip, LampButton, PressedInSight, MeasuredWidth],
  host: { '(document:keydown.escape)': 'letGo()' },
  selector: 'lm-channel-section',
  styleUrl: './channel-section.css',
  templateUrl: './channel-section.html',
})
export class ChannelSection {
  protected readonly store = inject(DeskStore);

  /** The channels whose faders move together, chosen with Ctrl and a click on their keys; and the one chosen last. */
  protected readonly picked = signal<ReadonlySet<number>>(new Set());
  private lastPicked: number | null = null;

  /** Ctrl and a click: the channel is chosen, or no more; Shift and a click: the run from the one chosen last to it. */
  protected pick(channel: number, run: boolean): void {
    const picked = new Set(this.picked());
    if (run && this.lastPicked !== null) {
      const [from, to] = [Math.min(this.lastPicked, channel), Math.max(this.lastPicked, channel)];
      for (let each = from; each <= to; each++) picked.add(each);
    } else if (picked.has(channel)) picked.delete(channel);
    else picked.add(channel);
    this.lastPicked = picked.has(channel) ? channel : null;
    this.picked.set(picked);
  }

  /** A fader moved: with the others chosen, when it is one of them. */
  protected move(channel: number, level: number): void {
    const picked = this.picked();
    if (picked.size > 1 && picked.has(channel)) this.store.setChannels(new Map([...picked].map((each): [number, number] => [each, level])));
    else this.store.setChannel(channel, level);
  }

  protected letGo(): void {
    if (this.picked().size === 0) return;
    this.picked.set(new Set());
    this.lastPicked = null;
  }

  /** The channel numbers of the rows on the page that is shown. */
  protected readonly rows = computed(() => {
    const first = this.store.firstChannel();
    const perRow = this.store.stripsPerRow();
    const count = this.store.channelsPerPage() / perRow;
    return Array.from({ length: count }, (_, row) => stripNumbers(first + row * perRow, perRow));
  });

  /**
   * The U keys, in a project of more than one universe: full for the universe shown, half for
   * one with a channel above zero.
   */
  protected readonly universeKeys = computed(() => {
    const universes = this.store.universes();
    if (universes < 2) return [];
    const levels = this.store.shownChannels();
    const shown = this.store.shownUniverse();
    return Array.from({ length: universes }, (_, index) => ({
      universe: index + 1,
      shown: index + 1 === shown,
      lamp: channelPageLamp(levels, universeStart(index + 1), UNIVERSE_SIZE, index + 1 === shown),
    }));
  });

  /** The page keys of the universe shown: full for the page that is shown, half for a page with a channel above zero. */
  protected readonly pages = computed(() => {
    const levels = this.store.shownChannels();
    const perPage = this.store.channelsPerPage();
    const shown = this.store.firstChannel();
    const start = universeStart(this.store.shownUniverse());
    return Array.from({ length: UNIVERSE_SIZE / perPage }, (_, page) => {
      const first = start + page * perPage;
      const last = first + perPage - 1;
      return {
        first,
        from: channelNumber(first),
        to: channelNumber(last),
        // the name holds what the key prints, "1-32", for speech control
        name: `Channels ${channelNumber(first)}-${channelLabel(last)}`,
        shown: first === shown,
        lamp: channelPageLamp(levels, first, perPage, first === shown),
      };
    });
  });

  /**
   * True while a sequence is recorded: then the channel keys blink and can be pressed, and
   * each press puts that channel into the sequence as a step.
   */
  protected readonly armed = computed(() => channelKeysArmed(this.store.mode()));

  /** Lit when the channel is above zero, whether by its own fader or by a memory. */
  protected lamp(channel: number): LampLevel {
    return channelLamp(this.store.shownChannels()[channel - 1]);
  }

  /** The number on the key under a fader: its number in its universe, 1 to 512. */
  protected caption(channel: number): number {
    return channelNumber(channel);
  }

  /** The channels parked at a level of their own (Settings, General, on the PC): channel to level. */
  private readonly parked = computed(() => {
    const parked = new Map<number, number>();
    for (const part of (this.store.startOptions()?.parked ?? '').split(',')) {
      const [channel, level] = part.split('=').map((side) => Number(side.trim()));
      if (Number.isInteger(channel) && Number.isInteger(level)) parked.set(channel, level);
    }
    return parked;
  });

  /** The level a channel is parked at; null for one that is not. */
  protected parkedLevel(channel: number): number | null {
    return this.parked().get(channel) ?? null;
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
