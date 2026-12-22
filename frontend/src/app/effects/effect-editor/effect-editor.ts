import { Component, computed, inject, input, model } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { EffectLayerFields } from '../effect-layer-fields/effect-layer-fields';
import { EffectLayers } from '../effect-layers/effect-layers';
import { layerOff, withLayerChange, withLayerMoved, withoutLayer } from '../effect-layering';
import {
  BEAT_CHOICES,
  EFFECT_BEGINS,
  EFFECT_RUNS,
  beatsAt,
  beatsPlace,
  beatsShort,
  beatsText,
  newEffect,
} from '../effect-shapes';
import { EFFECT_TIPS } from '../effect-tips';
import { EFFECT_NAME_LENGTH, Effect, EffectBegin, EffectRun, MAX_EFFECT_LAYERS, MAX_EFFECT_TIMES } from '../effects';
import { NumberField } from '../../shared/number-field';

/** The fields of the effect itself that are typed as numbers. */
type NumberKey = 'speed' | 'fadeIn' | 'fadeOut' | 'times';

/**
 * The editor of an effect, in three columns. At the left the effect itself (its name, speed, fades, how it runs
 * and how many times), and under it the list of its layers: layer 1 is the effect's own shape, up to three more
 * play with it; the list chooses the layer the fields and the preview show, and disables, moves and takes out
 * layers. In the middle what it holds (the Effects view gives it the preview and the live values). At the right
 * the fields of the layer chosen. Every change is stored at once (the store sends quick changes together);
 * nothing while the stack is live.
 */
@Component({
  imports: [NumberField, EffectLayerFields, EffectLayers],
  selector: 'lm-effect-editor',
  // the inputs and keys it shares with the other editors, and its columns
  styleUrls: ['../../shared/editor-form.css', './effect-editor.css'],
  templateUrl: './effect-editor.html',
})
export class EffectEditor {
  protected readonly store = inject(DeskStore);
  readonly effect = input.required<Effect>();
  /** The layer the fields and the preview show: 0 the effect itself, 1 to 3 its layers. */
  readonly layer = model(0);

  protected readonly tips = EFFECT_TIPS;
  protected readonly runs = EFFECT_RUNS;
  protected readonly begins = EFFECT_BEGINS;
  protected readonly maxTimes = MAX_EFFECT_TIMES;
  protected readonly nameLength = EFFECT_NAME_LENGTH;
  protected readonly locked = this.store.live;

  protected readonly layers = computed(() => this.effect().layers ?? []);
  /** The layer shown, kept within those the effect has. */
  protected readonly at = computed(() => Math.min(this.layer(), this.layers().length));
  protected readonly run = computed<EffectRun>(() => this.effect().run ?? 'loop');
  protected readonly times = computed(() => this.effect().times ?? 0);
  /** On the beat: the beats a cycle lasts; null at a speed of its own. */
  protected readonly beats = computed(() => this.effect().beats ?? null);
  /** The beats an effect on the beat can take, and the ones it has besides them (after a layer moved). */
  protected readonly beatChoices = computed(() => {
    const beats = this.beats();
    const all = beats === null || BEAT_CHOICES.includes(beats) ? BEAT_CHOICES : [...BEAT_CHOICES, beats];
    return [...all]
      .sort((a, b) => a - b)
      .map((choice) => ({ beats: choice, label: beatsShort(choice).split(' ')[0], said: beatsText(choice) }));
  });

  // ---------------------------------------------------------------- the effect

  protected onName(event: Event): void {
    const field = event.target as HTMLInputElement;
    const name = field.value.trim().slice(0, EFFECT_NAME_LENGTH);
    field.value = name;
    this.updateEffect({ name });
  }

  /**
   * Its speed of its own (BPM), or on the beat of the tempo: it takes the beats nearest to how fast it ran (at
   * its speed, times the tempo over 120 while RATE is lit), and its speed stays kept for when it goes back.
   */
  protected onTheBeat(onTheBeat: boolean): void {
    const effect = this.effect();
    if (onTheBeat === (effect.beats != null)) return;
    const tempo = this.store.rateOn() ? 120 : this.store.bpm();
    this.updateEffect({
      beats: onTheBeat ? (effect.beats ?? beatsAt(beatsPlace(tempo / effect.speed))) : null,
    });
  }

  protected chooseBeats(beats: number): void {
    this.updateEffect({ beats });
  }

  protected chooseRun(run: EffectRun): void {
    this.updateEffect({ run });
  }

  /** When an effect on the beat begins once started. */
  protected readonly begin = computed(() => this.effect().begin ?? 'now');

  protected chooseBegin(begin: EffectBegin): void {
    this.updateEffect({ begin });
  }

  /**
   * A number typed into a field: taken over when it is a number within the range, rounded to `digits` places
   * after the point; otherwise the field shows what the effect has again.
   */
  protected onNumber(key: NumberKey, event: Event, min: number, max: number, digits = 0): void {
    const field = event.target as HTMLInputElement;
    const typed = Number(field.value.trim().replace(',', '.'));
    if (field.value.trim() === '' || !Number.isFinite(typed) || typed < min || typed > max) {
      field.value = String(this.effect()[key] ?? 0);
      return;
    }
    const factor = 10 ** digits;
    this.updateEffect({ [key]: Math.round(typed * factor) / factor } as Partial<Effect>);
  }

  protected leave(event: Event): void {
    (event.target as HTMLElement).blur();
  }

  // ---------------------------------------------------------------- the layers

  protected chooseLayer(at: number): void {
    this.layer.set(at);
  }

  /** A new layer of the kind of the effect, on every light that can do it, chosen. */
  protected addLayer(): void {
    const effect = this.effect();
    if (this.locked() || this.layers().length >= MAX_EFFECT_LAYERS) return;
    const made = { ...newEffect(effect.number, effect.kind, this.store.stage()), name: '' };
    this.updateEffect({ layers: [...this.layers(), made] });
    this.layer.set(this.layers().length + 1);
  }

  /** The eye of a layer: it plays, or it is disabled (an effect alone is never). */
  protected toggleLayer(at: number): void {
    const effect = this.effect();
    if (this.locked() || this.layers().length === 0) return;
    this.store.setEffect(withLayerChange(effect, at, { disabled: !layerOff(effect, at) }));
  }

  /** ▲ or ▼: the layer goes one place up or down, and stays chosen if it was. */
  protected moveLayer(move: { from: number; to: number }): void {
    if (this.locked()) return;
    const moved = withLayerMoved(this.effect(), move.from, move.to);
    if (!moved) return;
    this.store.setEffect(moved);
    const at = this.at();
    if (at === move.from) this.layer.set(move.to);
    else if (at === move.to) this.layer.set(move.from);
  }

  /** ✕: the layer goes (layer 1: the next takes its place); the only layer takes the effect with it. */
  protected removeLayer(index: number): void {
    if (this.locked()) return;
    const effect = this.effect();
    const left = withoutLayer(effect, index);
    if (left === null) {
      this.store.deleteEffect(effect.number);
      return;
    }
    this.store.setEffect(left);
    const at = this.at();
    if (at > index) this.layer.set(at - 1);
    else if (at === index) this.layer.set(Math.max(0, index - 1));
  }

  // A change of the layer shown; what belongs to the effect (its name, speed, fades, how it runs) goes to the effect.
  protected update(change: Partial<Effect>): void {
    if (this.locked()) return;
    this.store.setEffect(withLayerChange(this.effect(), this.at(), change));
  }

  private updateEffect(change: Partial<Effect>): void {
    if (this.locked()) return;
    this.store.setEffect({ ...this.effect(), ...change });
  }
}
