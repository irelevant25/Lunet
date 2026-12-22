import { Component, computed, inject, input, output, signal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { StageLight } from '../../desk/desk-types';
import { channelLabel } from '../../desk/universes';
import { Fader } from '../../shared/fader/fader';
import { Knob } from '../../shared/knob/knob';
import { SoundInputSelect } from '../../sounds/sound-input-select/sound-input-select';
import { EffectGlyph } from '../effect-glyph/effect-glyph';
import { factorText } from '../effect-layers/effect-layers';
import { allLayers } from '../effect-layering';
import { EffectPath } from '../effect-path/effect-path';
import {
  EFFECT_ATTRIBUTES,
  EFFECT_CHANGES,
  EFFECT_FOLLOWS,
  EFFECT_KINDS,
  EFFECT_ORDERS,
  EFFECT_SHAPES,
  FIRST_POINTS,
  SHAPE_ANGLES,
  SPEED_FACTORS,
  effectBlends,
  fitsKind,
  kindLabel,
  shapeLabel,
} from '../effect-shapes';
import { EFFECT_TIPS, blendTip, kindTip, sizeTip } from '../effect-tips';
import {
  Effect,
  EffectAttribute,
  EffectBlend,
  EffectChanges,
  EffectFollows,
  EffectKind,
  EffectOrder,
  MAX_EFFECT_COLORS,
  MAX_EFFECT_SWINGS,
  MIN_EFFECT_POINTS,
} from '../effects';
import { NumberField } from '../../shared/number-field';

/** The fields of a layer that are typed as numbers. */
type NumberKey = 'blocks' | 'wings' | 'pointX' | 'pointY' | 'panSwings' | 'tiltSwings';

/** The fields of a layer that a fader or a knob moves. */
type SlideKey =
  | 'size'
  | 'spread'
  | 'duty'
  | 'angle'
  | 'width'
  | 'height'
  | 'rotation'
  | 'offset'
  | 'low'
  | 'high'
  | 'depth';

/**
 * The fields of the layer chosen (0: the effect itself), in two tabs, so that not all of them show at once.
 * Shape: what it is (its kind and shape as keys with a picture of each shape, its lights, its size and what its
 * shape needs besides: a duty, colors, an angle, a point, the points of a drawn movement). Timing: how it runs
 * (its speed against the effect, its direction, spread, order, blocks and wings, how it mixes, where it starts,
 * what of the sound it follows). A choice of a few is a row of keys, an amount a fader, an angle or a place in
 * the cycle a knob that goes round. Every change goes out as `changed`; what belongs to the effect (a name that
 * follows the shape) the editor gives the effect. The tab chosen stays while other layers and effects are chosen.
 */
@Component({
  imports: [NumberField, EffectGlyph, EffectPath, Fader, Knob, SoundInputSelect],
  selector: 'lm-effect-layer-fields',
  // the inputs and keys it shares with the other editors, and its own rows
  styleUrls: ['../../shared/editor-form.css', './effect-layer-fields.css'],
  templateUrl: './effect-layer-fields.html',
})
export class EffectLayerFields {
  private readonly store = inject(DeskStore);
  /** The whole effect. */
  readonly effect = input.required<Effect>();
  /** The layer whose fields show: 0 the effect itself. */
  readonly at = input(0);
  readonly locked = input(false);
  /** A change of the layer. */
  readonly changed = output<Partial<Effect>>();

  /** The tab shown: what the layer is, or how it runs. */
  protected readonly tab = signal<'shape' | 'timing'>('shape');

  protected readonly kinds = EFFECT_KINDS;
  protected readonly orders = EFFECT_ORDERS;
  protected readonly attributes = EFFECT_ATTRIBUTES;
  protected readonly followsChoices = EFFECT_FOLLOWS;
  protected readonly maxSwings = MAX_EFFECT_SWINGS;
  protected readonly maxColors = MAX_EFFECT_COLORS;
  protected readonly tips = EFFECT_TIPS;

  /** The layer shown, as the fields show it. */
  protected readonly current = computed<Effect>(() => {
    const all = allLayers(this.effect());
    return all[Math.min(this.at(), all.length - 1)];
  });
  /** "Layer 2 · Pixel, bars". */
  protected readonly title = computed(() => {
    const current = this.current();
    return `Layer ${this.at() + 1} · ${kindLabel(current.kind)}, ${shapeLabel(current.kind, current.shape).toLowerCase()}`;
  });

  protected readonly kind = computed(() => this.current().kind);
  protected readonly shape = computed(() => this.current().shape);
  protected readonly shapes = computed(() => EFFECT_SHAPES[this.kind()]);
  protected readonly groups = computed(() => this.store.stage().groups);
  protected readonly group = computed(() => this.current().group ?? null);
  /** What an intensity moves: '' the brightness. */
  protected readonly attribute = computed<EffectAttribute>(() =>
    this.kind() === 'intensity' ? (this.current().attribute ?? '') : '',
  );
  /** The lights of the plan that can do what the layer does, by address. */
  protected readonly fitting = computed(() => {
    const plan = this.store.stage();
    return plan.lights
      .filter((light) => fitsKind(light, this.kind(), plan, this.attribute()))
      .sort((a, b) => a.address - b.address);
  });

  /** Spread, order, blocks and wings: for lights in a run, not for a pattern, which lies on the plan. */
  protected readonly inRun = computed(() => this.kind() !== 'pixel');
  protected readonly dutyShown = computed(() => this.shape() === 'pulse' || this.shape() === 'bars');
  protected readonly angleShown = computed(
    () =>
      (this.kind() === 'movement' && this.shape() === 'line') ||
      (this.kind() === 'pixel' &&
        ['gradient', 'bars', 'rainbow', 'wipe', 'fire', 'rain'].includes(this.shape())),
  );
  /** How it mixes: '' as its kind does. */
  protected readonly blend = computed(() => this.current().blend ?? '');
  protected readonly blends = computed(() => effectBlends(this.kind(), this.attribute()));
  protected readonly attributeShown = computed(() => this.kind() === 'intensity');
  /** An intensity on an attribute: between where its wave puts the channel. */
  protected readonly rangeShown = computed(() => this.attribute() !== '');
  protected readonly pointShown = computed(
    () => this.kind() === 'pixel' && (this.shape() === 'ripple' || this.shape() === 'spiral'),
  );
  protected readonly colorsShown = computed(
    () =>
      (this.kind() === 'color' && this.shape() !== 'rainbow') ||
      (this.kind() === 'pixel' && this.shape() !== 'rainbow'),
  );
  protected readonly randomShown = computed(
    () =>
      this.current().order === 'random' ||
      ['random', 'sparkle', 'fire', 'rain'].includes(this.shape()),
  );
  /** A movement: its shape can be wider than high, and turned (a line has its angle). */
  protected readonly movement = computed(() => this.kind() === 'movement');
  protected readonly rotationShown = computed(() => this.movement() && this.shape() !== 'line');
  protected readonly swingsShown = computed(() => this.movement() && this.shape() === 'lissajous');
  protected readonly drawn = computed(() => this.movement() && this.shape() === 'drawn');
  protected readonly points = computed(() => this.current().points ?? []);
  /** What the sound can change: not the spread of a pattern, which has none (unless it was chosen). */
  protected readonly changesChoices = computed(() =>
    EFFECT_CHANGES.filter(
      (item) => item.changes !== 'spread' || this.kind() !== 'pixel' || this.value().changes === 'spread',
    ),
  );
  /** The speeds a layer can run at against the effect, and one it has besides them (after a layer moved). */
  protected readonly factors = computed(() => {
    const own = this.value().speedFactor;
    const all = SPEED_FACTORS.map((item) => ({ factor: item.factor, label: factorText(item.factor), title: item.label }));
    return all.some((item) => item.factor === own)
      ? all
      : [...all, { factor: own, label: factorText(own), title: `${own} times the effect` }].sort(
          (a, b) => a.factor - b.factor,
        );
  });
  /** The values of the fields of Effects 2, from an older desk program that does not send them. */
  protected readonly value = computed(() => {
    const current = this.current();
    return {
      width: current.width ?? 100,
      height: current.height ?? 100,
      rotation: current.rotation ?? 0,
      panSwings: current.panSwings ?? 3,
      tiltSwings: current.tiltSwings ?? 2,
      offset: current.offset ?? 0,
      smooth: current.smooth ?? false,
      low: current.low ?? 0,
      high: current.high ?? 100,
      speedFactor: current.speedFactor ?? 1,
      follows: current.follows ?? '',
      input: current.input ?? '',
      changes: current.changes ?? 'level',
      depth: current.depth ?? 100,
    };
  });

  /** The tooltips: what each field is for, some of them by the kind and shape shown. */
  protected readonly kindTip = computed(() => kindTip(this.kind()));
  protected readonly sizeTip = computed(() => sizeTip(this.kind(), this.attribute()));
  protected readonly blendTip = computed(() => blendTip(this.kind(), this.attribute()));
  protected readonly dutyTip = computed(() =>
    this.shape() === 'bars' ? EFFECT_TIPS.bars : EFFECT_TIPS.pulse,
  );
  protected readonly angleTip = computed(() =>
    this.kind() === 'movement' ? EFFECT_TIPS.line : EFFECT_TIPS.angle,
  );
  protected readonly colorsTip = computed(() =>
    this.kind() === 'pixel' ? EFFECT_TIPS.pixelColors : EFFECT_TIPS.colors,
  );

  protected address(light: StageLight): string {
    return channelLabel(light.address);
  }

  /** The arrows, Home and End go from tab to tab, as on every row of tabs. */
  protected onTabKey(event: KeyboardEvent): void {
    const next =
      event.key === 'ArrowLeft' || event.key === 'Home'
        ? 'shape'
        : event.key === 'ArrowRight' || event.key === 'End'
          ? 'timing'
          : null;
    if (!next) return;
    event.preventDefault();
    this.tab.set(next);
    const tabs = (event.currentTarget as HTMLElement).parentElement;
    tabs?.querySelector<HTMLElement>(`#effect-tab-${next}`)?.focus();
  }

  // ---------------------------------------------------------------- what it is

  /** Another kind: its first shape; the lights stay (those that cannot do it are passed over). */
  protected chooseKind(kind: EffectKind): void {
    const current = this.current();
    if (kind === current.kind) return;
    // a movement goes around a center of its own at first, as a new one does
    const center =
      kind === 'movement' && current.centerPan == null ? { centerPan: 50, centerTilt: 50 } : {};
    // a way of mixing the new kind does not have goes back to the usual one; only an intensity moves an attribute
    const attribute = kind === 'intensity' ? this.attribute() : '';
    // a pattern has no spread for the sound to change: it changes the level
    const changes = kind === 'pixel' && current.changes === 'spread' ? { changes: 'level' as const } : {};
    const blend = effectBlends(kind, attribute).some((item) => item.blend === this.blend())
      ? {}
      : { blend: '' as const };
    const shape = EFFECT_SHAPES[kind][0].shape;
    this.change({ kind, shape, ...this.renamed(kind, shape), ...center, ...blend, ...changes, attribute });
  }

  /** What an intensity moves: the lights stay (those without the channel are passed over), a way of mixing it does not have goes back to the usual one. */
  protected chooseAttribute(attribute: EffectAttribute): void {
    const blend = effectBlends('intensity', attribute).some((item) => item.blend === this.blend())
      ? {}
      : { blend: '' as const };
    this.change({ attribute, ...blend });
  }

  protected chooseShape(shape: string): void {
    if (shape === this.shape()) return;
    // rain falls to the front, fire rises to the back, unless the angle was set already
    const angle =
      this.kind() === 'pixel' && this.current().angle === 0 && SHAPE_ANGLES[shape] != null
        ? { angle: SHAPE_ANGLES[shape] }
        : {};
    // a drawn movement starts as a diamond, unless it has points already
    const points =
      this.kind() === 'movement' && shape === 'drawn' && this.points().length < MIN_EFFECT_POINTS * 2
        ? { points: [...FIRST_POINTS] }
        : {};
    this.change({ shape, ...this.renamed(this.kind(), shape), ...angle, ...points });
  }

  // An effect still called by its shape ("Circle", as it was made) is called by its new shape; a layer has no name.
  private renamed(kind: EffectKind, shape: string): Partial<Effect> {
    if (this.at() > 0) return {};
    const effect = this.effect();
    return effect.name === shapeLabel(effect.kind, effect.shape) || effect.name === ''
      ? { name: shapeLabel(kind, shape) }
      : {};
  }

  /** The lights chosen in the list, or the lights of a group. */
  protected useLights(): void {
    this.change({ group: null });
  }

  protected useGroup(id: number): void {
    this.change({ group: id });
  }

  protected toggleLight(id: number, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    const others = this.current().lights.filter((light) => light !== id);
    this.change({ lights: on ? [...others, id] : others });
  }

  protected allLights(): void {
    this.change({ lights: this.fitting().map((light) => light.id) });
  }

  protected noLights(): void {
    this.change({ lights: [] });
  }

  protected onSmooth(event: Event): void {
    this.change({ smooth: (event.target as HTMLInputElement).checked });
  }

  protected onPoints(points: number[]): void {
    this.change({ points });
  }

  /** A ripple from a point of its own (the middle of the stage at first), or from the middle of its lights. */
  protected onPoint(event: Event): void {
    const own = (event.target as HTMLInputElement).checked;
    const plan = this.store.stage();
    this.change(own ? { pointX: plan.width / 2, pointY: plan.depth / 2 } : { pointX: null, pointY: null });
  }

  protected onColor(index: number, event: Event): void {
    const colors = [...this.current().colors];
    colors[index] = (event.target as HTMLInputElement).value.toLowerCase();
    this.change({ colors });
  }

  /** + Color: pure red, then pure blue, by turns, as the Red and Blue of the color window (a red gives no green). */
  protected addColor(): void {
    const colors = this.current().colors;
    if (colors.length < MAX_EFFECT_COLORS)
      this.change({ colors: [...colors, colors.length % 2 === 0 ? '#ff0000' : '#0000ff'] });
  }

  protected removeColor(index: number): void {
    this.change({ colors: this.current().colors.filter((_, other) => other !== index) });
  }

  /** Another random order and other random shapes. */
  protected newSeed(): void {
    this.change({ seed: Math.floor(Math.random() * 1_000_000) + 1 });
  }

  // ---------------------------------------------------------------- how it runs

  protected chooseFactor(speedFactor: number): void {
    this.change({ speedFactor });
  }

  protected chooseDirection(direction: 'forward' | 'back'): void {
    this.change({ direction });
  }

  protected chooseOrder(order: EffectOrder): void {
    this.change({ order });
  }

  protected chooseBlend(blend: EffectBlend): void {
    this.change({ blend });
  }

  protected chooseFollows(follows: EffectFollows): void {
    this.change({ follows });
  }

  protected chooseChanges(changes: EffectChanges): void {
    this.change({ changes });
  }

  protected onInput(input: string): void {
    this.change({ input });
  }

  /** A fader or a knob moved: its value, at least `min`. */
  protected slide(key: SlideKey, value: number, min = 0): void {
    this.change({ [key]: Math.max(min, value) } as Partial<Effect>);
  }

  /**
   * A number typed into a field: taken over when it is a number within the range, rounded to `digits` places
   * after the point; otherwise the field shows what the layer has again.
   */
  protected onNumber(key: NumberKey, event: Event, min: number, max: number, digits = 0): void {
    const field = event.target as HTMLInputElement;
    const typed = Number(field.value.trim().replace(',', '.'));
    if (field.value.trim() === '' || !Number.isFinite(typed) || typed < min || typed > max) {
      const shown = this.value() as Record<string, unknown>;
      field.value = String(this.current()[key] ?? shown[key] ?? '');
      return;
    }
    const factor = 10 ** digits;
    this.change({ [key]: Math.round(typed * factor) / factor } as Partial<Effect>);
  }

  private change(change: Partial<Effect>): void {
    if (!this.locked()) this.changed.emit(change);
  }
}
