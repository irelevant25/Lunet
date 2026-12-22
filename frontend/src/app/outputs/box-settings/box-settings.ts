import { Component, computed, inject, input } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { BoxSettingsView, BoxView, MAX_QUIET_SECONDS } from '../../desk/desk-types';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { NumberField } from '../../shared/number-field';

let next = 0;

/**
 * Under a dmxbox's lines on the Outputs tab (firmware 3.3 and later): its settings of its own, kept in the box. What
 * it does when Lunet is quiet for so many seconds (a PC that hangs, Lunet stopped): hold the look (a stage stays lit
 * while Lunet restarts), fade to dark (a strobe or a hazer stops), or go to the look stored in it, which "Store the
 * look now" puts there; and whether it looks for the lights with RDM at power-up. Each change goes to the box at once.
 */
@Component({
  imports: [LampButton, NumberField],
  selector: 'lm-box-settings',
  styleUrl: './box-settings.css',
  templateUrl: './box-settings.html',
})
export class BoxSettings {
  private readonly store = inject(DeskStore);
  readonly box = input.required<BoxView>();

  protected readonly id = `box-settings-${++next}`;
  protected readonly settings = computed(() => this.box().settings ?? null);
  protected readonly maxSeconds = MAX_QUIET_SECONDS;

  protected onQuiet(event: Event): void {
    this.change({ quiet: (event.target as HTMLSelectElement).value, preset: 1 });
  }

  protected onSeconds(event: Event): void {
    const field = event.target as HTMLInputElement;
    const seconds = Math.round(Number(field.value));
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > MAX_QUIET_SECONDS) {
      field.value = String(this.settings()?.seconds ?? 10);
      return;
    }
    this.change({ seconds });
  }

  protected onRdm(event: Event): void {
    this.change({ rdmAtStart: (event.target as HTMLInputElement).checked });
  }

  protected storeLook(): void {
    this.store.storeBoxLook(this.box().address);
  }

  private change(part: Partial<BoxSettingsView>): void {
    const now = this.settings();
    if (now) this.store.setBoxSettings(this.box().address, { ...now, ...part });
  }
}
