import { Component, inject } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { SoundInputSelect } from '../sound-input-select/sound-input-select';

/**
 * The part of Settings, Sound for PULSE: what it hears, an input of the PC or what the PC plays on an output, as
 * a Sound to light names it (the PC's default recording device at first). The PC keeps it, and any page with the
 * LAN password may choose it, as it may a Sound to light's.
 */
@Component({
  imports: [SoundInputSelect],
  selector: 'lm-pulse-source',
  styleUrl: './pulse-source.css',
  templateUrl: './pulse-source.html',
})
export class PulseSource {
  protected readonly store = inject(DeskStore);
}
