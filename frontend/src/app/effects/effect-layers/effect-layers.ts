import { Component, computed, inject, input, output } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { EffectGlyph } from '../effect-glyph/effect-glyph';
import { allLayers, layerOff, speedFactorOf, withLayerMoved } from '../effect-layering';
import { effectLights, kindLabel, shapeLabel } from '../effect-shapes';
import { EFFECT_TIPS } from '../effect-tips';
import { Effect, EffectBlend, EffectKind, MAX_EFFECT_LAYERS } from '../effects';

/** A row of the list: a layer, in words. */
interface LayerRow {
  readonly index: number;
  readonly kind: EffectKind;
  readonly shape: string;
  /** "Bars". */
  readonly name: string;
  /** "Pixel on 4 lights", "Movement on Heads" (a group). */
  readonly said: string;
  /** How fast it runs against the effect, "2×"; null for layer 1, which runs at the effect's speed. */
  readonly factor: string | null;
  /** How it mixes when not as usual: "Masks". */
  readonly mix: string | null;
  readonly off: boolean;
  readonly canUp: boolean;
  readonly canDown: boolean;
}

const MIXES: Readonly<Record<EffectBlend, string | null>> = {
  '': null,
  add: 'Adds',
  mask: 'Masks',
  subtract: 'Subtracts',
};

/**
 * The layers of an effect as a list, in the order they mix, layer 1 (the effect's own shape) first: each with its
 * shape's picture and name, its kind and lights, how fast it runs against the effect and how it mixes. A press on
 * a row chooses the layer the fields and the preview show. On each row an eye lets the layer play or disables it
 * (an effect alone is never disabled), ▲ and ▼ move it up and down (where every layer can keep its speed), and ✕
 * takes it out. + Layer adds one, up to four in all. Nothing changes while the stack is live.
 */
@Component({
  imports: [EffectGlyph],
  selector: 'lm-effect-layers',
  styleUrl: './effect-layers.css',
  templateUrl: './effect-layers.html',
})
export class EffectLayers {
  private readonly store = inject(DeskStore);
  readonly effect = input.required<Effect>();
  /** The layer chosen: 0 the effect itself. */
  readonly at = input(0);
  readonly locked = input(false);

  readonly chosen = output<number>();
  readonly toggled = output<number>();
  readonly moved = output<{ from: number; to: number }>();
  readonly removed = output<number>();
  readonly added = output<void>();

  protected readonly tips = EFFECT_TIPS;
  protected readonly canAdd = computed(() => (this.effect().layers ?? []).length < MAX_EFFECT_LAYERS);
  /** Only with other layers can one be disabled. */
  protected readonly canToggle = computed(() => (this.effect().layers ?? []).length > 0);

  protected readonly rows = computed<readonly LayerRow[]>(() => {
    const effect = this.effect();
    const plan = this.store.stage();
    const all = allLayers(effect);
    return all.map((layer, index): LayerRow => {
      const group = layer.group != null ? plan.groups.find((one) => one.id === layer.group) : undefined;
      const count = effectLights(layer, plan).length;
      const on = group ? group.name || `group ${group.id}` : count === 1 ? '1 light' : `${count} lights`;
      return {
        index,
        kind: layer.kind,
        shape: layer.shape,
        name: shapeLabel(layer.kind, layer.shape),
        said: `${kindLabel(layer.kind)} on ${on}`,
        factor: index === 0 ? null : factorText(speedFactorOf(effect, index)),
        mix: MIXES[layer.blend ?? ''] ?? null,
        off: layerOff(effect, index),
        canUp: index > 0 && withLayerMoved(effect, index, index - 1) !== null,
        canDown: index < all.length - 1 && withLayerMoved(effect, index, index + 1) !== null,
      };
    });
  });
}

/** How fast a layer runs against its effect, in short: "¼×", "2×", "1.5×". */
export function factorText(factor: number): string {
  const fractions: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  return `${fractions[factor] ?? String(Math.round(factor * 100) / 100)}×`;
}
