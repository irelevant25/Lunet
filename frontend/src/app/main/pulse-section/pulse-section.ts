import { Component, computed, inject } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import type { LampLevel } from '../../desk/lamps';
import { DEFAULT_PULSE_LEVEL } from '../../sounds/sound-to-light';
import { Fader } from '../../shared/fader/fader';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * PULSE, beside the general section: a lamp that flashes whenever the music rises above a level, with no
 * tempo involved (the tempo of RATE is another thing). Its key switches it on, and the desk program then
 * hears the music (the input of the console's first Sound to light, or the PC's default recording
 * device), or off. The fader sets the level, with the level over it as the tempo has its BPM; its slot
 * shows how loud the music is now, so that the cap goes just under its hits. A double click sets 50 %.
 * The key is half lit while it is on, and full for a moment on each pulse.
 */
@Component({
  imports: [Fader, LampButton],
  selector: 'lm-pulse-section',
  styleUrl: './pulse-section.css',
  templateUrl: './pulse-section.html',
})
export class PulseSection {
  protected readonly store = inject(DeskStore);

  protected readonly lamp = computed<LampLevel>(() =>
    this.store.pulseLit() ? 3 : this.store.pulseOn() ? 2 : 1,
  );
  /** How loud the music PULSE hears is now, 0 to 1; 0 while it is off or hears nothing. */
  protected readonly meter = computed(() => this.store.soundToLight().pulse?.level ?? 0);
  /** What the key says it does, and what PULSE hears while it is on (or why it hears nothing). */
  protected readonly keyTitle = computed(() => {
    const does =
      'Press: the desk hears the music (Settings, Sound chooses what), and the key flashes whenever it rises above the level of the fader';
    if (!this.store.pulseOn()) return does;
    const heard = this.store.soundToLight().pulse;
    if (!heard) return `${does}. Starting to hear the music…`;
    return heard.state === 'listening'
      ? `${does}. It hears ${heard.name}.`
      : `${does}. ${heard.problem ?? 'It hears nothing now.'}`;
  });
  protected readonly levelSaid = computed(() => `${this.store.pulseLevel()} per cent`);

  protected reset(): void {
    this.store.setPulseLevel(DEFAULT_PULSE_LEVEL);
  }
}
