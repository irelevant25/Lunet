import { Component, computed, inject, input, signal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { StageLight } from '../../desk/desk-types';
import { channelKeysArmed } from '../../desk/function-mode';
import { LampLevel, channelLamp } from '../../desk/lamps';
import { rangeAt, rangeText, typeOf, valuesOf } from '../fixtures';
import { LETTER_NAMES } from '../../stage/stage-lights';
import { channelLabel, channelNumber } from '../../desk/universes';
import { FaderStrip } from '../../shared/fader-strip/fader-strip';

/**
 * The faders of a light: the channel faders of the main view, one for each of its channels, in their order,
 * each with its level, its key and its note (where none was typed, the light and what the channel does), and
 * the band in the light's color over them. The pointer on a fader shows what the channel is and, for a light of
 * the library, what it does at its values. Under the faders a line says what the fader moved last does at its
 * value ("S (8) at 32: Open (32 to 63)"), so the manual of the light is seldom needed. What one does here,
 * Main shows at once; a memory that holds a channel up holds its fader up here too.
 */
@Component({
  imports: [FaderStrip],
  selector: 'lm-light-faders',
  styleUrl: './light-faders.css',
  templateUrl: './light-faders.html',
})
export class LightFaders {
  protected readonly store = inject(DeskStore);

  readonly light = input.required<StageLight>();

  /** The channel whose fader was moved last, or reached with the keyboard; null for none yet. */
  private readonly touched = signal<number | null>(null);

  /** True while a sequence is recorded: then the keys blink, and a press puts the channel in as a step, as on Main. */
  protected readonly armed = computed(() => channelKeysArmed(this.store.mode()));

  protected readonly faders = computed(() => {
    const light = this.light();
    const shown = this.store.shownChannels();
    const type = typeOf(this.store.stage(), light);
    return [...light.channels].map((letter, offset) => {
      const channel = light.address + offset;
      const kind = type?.channels[offset];
      const name = kind?.name ?? LETTER_NAMES[letter] ?? 'no light';
      const ranges = kind?.ranges ?? [];
      const level = shown[channel - 1] ?? 0;
      const band = rangeAt(ranges, level);
      return {
        channel,
        // on its key: its number in its universe (the light says its universe above)
        number: channelNumber(channel),
        letter,
        level,
        label: `Channel ${channelLabel(channel)}, ${name}`,
        name,
        band,
        // the pointer on the fader: what the channel is, and what it does at its values
        about: [name, ...ranges.map((range) => `${valuesOf(range)}: ${range.label}`)].join('\n'),
        // what a screen reader says for its value: the number, and what it does there
        valueText: band ? `${level}, ${band.label}` : null,
      };
    });
  });

  /** True for a light with a channel that does several things at its values. */
  protected readonly hasBands = computed(
    () => typeOf(this.store.stage(), this.light())?.channels.some((channel) => channel.ranges?.length) ?? false,
  );

  /** What the fader moved last does at its value: "S (8) at 32: Open (32 to 63)"; null before one was moved. */
  protected readonly said = computed(() => {
    const fader = this.faders().find((candidate) => candidate.channel === this.touched());
    if (!fader) return null;
    return `${fader.letter} (${fader.number}) at ${fader.level}: ${fader.band ? rangeText(fader.band) : fader.name}`;
  });

  /** Lit when the channel is above zero, whether by its own fader or by a memory. */
  protected lamp(channel: number): LampLevel {
    return channelLamp(this.store.shownChannels()[channel - 1]);
  }

  /** The steps of the sequence being recorded that use this channel. */
  protected steps(channel: number): readonly number[] | undefined {
    return this.store.recordedSteps()?.channels.get(channel);
  }

  protected move(channel: number, level: number): void {
    this.touched.set(channel);
    this.store.setChannel(channel, level);
  }

  protected touch(channel: number): void {
    this.touched.set(channel);
  }
}
