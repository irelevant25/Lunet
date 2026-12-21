import { Component, computed, inject, input } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  DECIBEL_MARKS,
  DEFAULT_SOUND_DECIBELS,
  MIN_DECIBELS,
  decibelText,
  decibelsAt,
  listenLamp,
  placeOf,
} from '../sounds';
import { Fader } from '../../shared/fader/fader';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * Sound: MUTE and LISTEN over the master volume of the sound. A column beside the general section on
 * the main view, on the Sounds view, and beside the cards of the stack on the Stage view; a line lying
 * down on the Stack view ("lying") and in the mobile layout. MUTE blinks while it is on, as Blackout
 * does: no sound goes out, the sounds play on unheard. LISTEN plays what goes out on the device to
 * listen on as well (Settings, Sound): lit while it does, half lit while that device is not there. The
 * fader goes from -100 dB (nothing) at the bottom to 0 dB at the top (every sound at its own level), the
 * gain as its place squared (half way is -12 dB), -20 dB at first; the volume stands above it, and a
 * double click puts it back at -20 dB.
 */
@Component({
  host: { '[class.lying]': 'lying()' },
  imports: [Fader, LampButton],
  selector: 'lm-sound-master',
  styleUrl: './sound-master.css',
  templateUrl: './sound-master.html',
})
export class SoundMaster {
  protected readonly store = inject(DeskStore);
  /** True: a line, the fader lying (the Stack view). */
  readonly lying = input(false);
  protected readonly listenLevel = computed(() => listenLamp(this.store.listen()));

  /** Where the fader stands, 0 to 255. */
  protected readonly place = computed(() => placeOf(this.store.soundDecibels()));
  /** The scale of its fader, in decibels. */
  protected readonly marks = DECIBEL_MARKS;
  /** The volume over its fader, without its unit: "-20", "-12.5", "0", and "-∞" for nothing at all. */
  protected readonly volumeNumber = computed(() => {
    const decibels = this.store.soundDecibels();
    return decibels <= MIN_DECIBELS ? '-∞' : decibelText(decibels).replace(/ dB$/, '');
  });
  protected readonly volumeSaid = computed(() => `${this.store.soundDecibels()} decibels`);

  /**
   * What goes out, while a sound plays: how far the meter reaches, in per cent of its length from -60 dB to full scale,
   * and whether CLIP is lit (the sum went over full scale in the last second; Settings, Sound can round it off instead).
   */
  protected readonly meter = computed(() => {
    const peak = this.store.playback().soundMeter?.peak ?? 0;
    return peak <= 0.001 ? 0 : Math.round(Math.min(100, Math.max(0, ((20 * Math.log10(peak)) + 60) / 60 * 100)));
  });
  protected readonly clipping = computed(() => this.store.playback().soundMeter?.clipping === true);
  /** The meter as a screen reader says it: the peak in whole decibels, and CLIP. */
  protected readonly meterSaid = computed(() => {
    const peak = this.store.playback().soundMeter?.peak ?? 0;
    const said = peak <= 0.001 ? 'nothing' : `${Math.round(20 * Math.log10(peak))} decibels`;
    return this.clipping() ? `${said}, over full scale` : said;
  });

  protected onFader(place: number): void {
    this.store.setSoundVolume(decibelsAt(place));
  }

  protected resetVolume(): void {
    this.store.setSoundVolume(DEFAULT_SOUND_DECIBELS);
  }
}
