import { Component, computed, inject, linkedSignal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { EFFECT_KINDS, effectLights, effectSummary, newEffect } from '../effect-shapes';
import { EffectKind } from '../effects';
import { EffectEditor } from '../effect-editor/effect-editor';
import { EffectLive } from '../effect-live/effect-live';
import { EffectPlan } from '../effect-plan/effect-plan';
import { EffectSection } from '../effect-section/effect-section';
import { RecordSection } from '../../shared/record-section/record-section';
import { GeneralSection } from '../../main/general-section/general-section';
import { PulseSection } from '../../main/pulse-section/pulse-section';

/**
 * The Effects view: the effects with their faders and keys at the top, as on the main view, with Record,
 * General (Clear, Rate and its tempo) and PULSE beside them; under them the effect chosen by its name, in the
 * editor's three columns: the effect and its layers, the preview on the plan with the live speed, size and
 * spread under it, and the fields of the layer chosen. An empty number offers the four kinds to make one.
 */
@Component({
  imports: [
    EffectEditor,
    EffectLive,
    EffectPlan,
    EffectSection,
    GeneralSection,
    PulseSection,
    RecordSection,
  ],
  selector: 'lm-effects-view',
  styleUrl: './effects-view.css',
  templateUrl: './effects-view.html',
})
export class EffectsView {
  protected readonly store = inject(DeskStore);
  protected readonly kinds = EFFECT_KINDS;

  protected readonly chosen = this.store.chosenEffect;
  protected readonly effect = computed(() => this.store.effectsByNumber().get(this.chosen()));
  protected readonly playback = computed(() => this.store.effectPlaybacks().get(this.chosen()));
  /** The layer the editor and the preview show: the effect itself (0) again when another is chosen. */
  protected readonly layer = linkedSignal(() => {
    this.chosen();
    return 0;
  });
  /** One sentence about the effect that is chosen. */
  protected readonly summary = computed(() => {
    if (!this.store.effectsKnown())
      return 'The desk program does not know effects yet: start the newest Lunet.';
    const effect = this.effect();
    if (!effect)
      return `Effect ${this.chosen()} is empty. Choose a kind to make it, or another effect by its name.`;
    const playback = this.playback();
    const lights = effectLights(effect, this.store.stage()).length;
    const state = !playback?.running
      ? 'out'
      : playback.fading
        ? 'fading'
        : playback.level === 0 && (playback.played ?? 0) > 0
          ? 'played by a sequence'
          : 'running';
    const said = effectSummary(effect, lights, playback?.bpm ?? effect.speed);
    return `Effect ${effect.number}, ${effect.name || 'without a name'}: ${said.charAt(0).toLowerCase()}${said.slice(1)}, ${state}.`;
  });

  /** Makes an effect of a kind under the chosen number, on every light that can do it. */
  protected make(kind: EffectKind): void {
    this.store.setEffect(newEffect(this.chosen(), kind, this.store.stage()));
  }
}
