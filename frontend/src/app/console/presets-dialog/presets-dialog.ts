import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import type { PresetHead } from '../../desk/hub-contract';
import { mixedColor, panTiltOf, positionOf, typeOf } from '../../fixtures/fixtures';
import { DialogDismiss } from '../../shared/dialog-dismiss';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import {
  ConsolePreset,
  MAX_LABEL,
  MAX_PRESETS,
  PRESET_KINDS,
  newPreset,
  nextPresetNumber,
  withPreset,
  withoutPreset,
} from '../console';
import { NumberField } from '../../shared/number-field';

/**
 * The window of Presets in the Console view: the colors, positions and effects that buttons give the lights
 * chosen on the console's Stage, each in a row of its own: its number, its name (empty: named after what it
 * gives), its kind, and what it gives. A color by its color, a position by its pan and tilt in per cent (Take
 * from the chosen takes them from the first chosen head as it points now, a color from the first chosen
 * light), an effect by the effect of the project. ✕ takes a preset away (its buttons give nothing then);
 * + Preset makes a color with the next free number. Each change goes to the console at once, and Undo
 * takes it back.
 */
@Component({
  imports: [NumberField, DialogDismiss, LampButton],
  selector: 'lm-presets-dialog',
  styleUrl: './presets-dialog.css',
  templateUrl: './presets-dialog.html',
})
export class PresetsDialog {
  protected readonly store = inject(DeskStore);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly maxLabel = MAX_LABEL;
  protected readonly maxPresets = MAX_PRESETS;
  protected readonly kinds = PRESET_KINDS;
  protected readonly presets = computed(() => this.store.consolePlan().presets);
  /** The effects of the project, for a preset of an effect. */
  protected readonly effects = computed(() => this.store.effects());
  /** The first light chosen on the console's Stage, to take a color or a position from; null for none. */
  protected readonly firstChosen = computed(() => {
    const id = this.store.consoleChosen()[0];
    return this.store.stage().lights.find((light) => light.id === id) ?? null;
  });

  open(): void {
    this.dialog().nativeElement.showModal();
  }

  protected set(preset: ConsolePreset, changes: Partial<ConsolePreset>): void {
    this.store.setConsole(withPreset(this.store.consolePlan(), { ...preset, ...changes }));
  }

  protected onName(preset: ConsolePreset, event: Event): void {
    this.set(preset, { name: (event.target as HTMLInputElement).value.trim() });
  }

  /** Another kind: what it gives starts afresh (red, the middle, the first effect). */
  protected onKind(preset: ConsolePreset, event: Event): void {
    const kind = (event.target as HTMLSelectElement).value;
    const fresh = newPreset(preset.number, kind);
    this.set(preset, {
      kind,
      color: fresh.color,
      pan: fresh.pan,
      tilt: fresh.tilt,
      effect: kind === 'effect' ? (this.effects()[0]?.number ?? 1) : 0,
      time: fresh.time,
    });
  }

  /** How long the lights take to get there, in seconds, to a tenth: 0 (at once) to 60. */
  protected onTime(preset: ConsolePreset, event: Event): void {
    const value = Math.round(Number((event.target as HTMLInputElement).value) * 10) / 10;
    if (Number.isFinite(value) && value >= 0 && value <= 60) this.set(preset, { time: value });
  }

  protected onColor(preset: ConsolePreset, event: Event): void {
    this.set(preset, { color: (event.target as HTMLInputElement).value.toLowerCase() });
  }

  protected onAxis(preset: ConsolePreset, axis: 'pan' | 'tilt', event: Event): void {
    const value = Math.round(Number((event.target as HTMLInputElement).value));
    if (Number.isFinite(value) && value >= 0 && value <= 100) this.set(preset, { [axis]: value });
  }

  protected onEffect(preset: ConsolePreset, event: Event): void {
    this.set(preset, { effect: Number((event.target as HTMLSelectElement).value) });
  }

  /**
   * Take from the chosen: the color of the first chosen light; for a position, where each chosen head points now, a
   * place of its own for each in 16 bits (heads hung at different places then all meet one spot), and the first one's in
   * per cent for the heads it keeps no place for.
   */
  protected take(preset: ConsolePreset): void {
    const light = this.firstChosen();
    if (!light) return;
    const levels = this.store.shownChannels();
    if (preset.kind === 'color') {
      const mix = mixedColor(light, levels);
      if (mix) this.set(preset, { color: hexOf(mix) });
      return;
    }
    const plan = this.store.stage();
    const heads: PresetHead[] = [];
    for (const id of this.store.consoleChosen()) {
      const head = plan.lights.find((each) => each.id === id);
      const axes = head ? panTiltOf(head, typeOf(plan, head)) : null;
      if (!head || !axes) continue;
      const at = positionOf(axes, levels);
      heads.push({ light: head.id, pan: Math.round(at.x * 65535), tilt: Math.round(at.y * 65535) });
    }
    const axes = panTiltOf(light, typeOf(plan, light));
    if (!axes) return;
    const at = positionOf(axes, levels);
    this.set(preset, { pan: Math.round(at.x * 100), tilt: Math.round(at.y * 100), heads });
  }

  protected remove(preset: ConsolePreset): void {
    this.store.setConsole(withoutPreset(this.store.consolePlan(), preset.number));
  }

  /** + Preset: a red color with the next free number, its name field chosen. */
  protected add(): void {
    const plan = this.store.consolePlan();
    const number = nextPresetNumber(plan);
    if (number === null) return;
    this.store.setConsole(withPreset(plan, newPreset(number, 'color')));
    afterNextRender(
      () =>
        this.dialog()
          .nativeElement.querySelector<HTMLInputElement>(`[data-preset="${number}"] input.name`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}

function hexOf([red, green, blue]: readonly [number, number, number]): string {
  return `#${[red, green, blue].map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
}
