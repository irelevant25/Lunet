import { Component, computed, inject, model, output } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  MAX_HEIGHT,
  MAX_STAGE_HEIGHT,
  MAX_TRUSSES,
  MIN_HEIGHT,
  TRUSS_MAX_LENGTH,
  TRUSS_MIN_LENGTH,
  Truss,
  TrussSupport,
} from '../../desk/desk-types';
import { TRUSS_SUPPORTS, keptHeight, newTruss, trussName, withStageHeight, withTruss, withTrussAdded, withoutTruss } from '../three-d/rig-edit';
import { floorUnder } from '../three-d/rig3d';
import { NumberField } from '../../shared/number-field';

/**
 * The stage's height and the trusses of the rig, in the panel of Edit while no light is chosen: a key for each truss and
 * + Truss; the chosen truss's name, length, height, what holds it (chains, towers, the floor, or upright on its own),
 * its turn and where it is. The lights fixed to a truss move with it. For the 3D view; the plan shows trusses too.
 */
@Component({
  imports: [NumberField],
  selector: 'lm-stage-trusses',
  styleUrls: ['../stage-form.css', './stage-trusses.css'],
  templateUrl: './stage-trusses.html',
})
export class StageTrusses {
  protected readonly store = inject(DeskStore);
  /** The truss chosen, by its id; null for none. */
  readonly chosen = model<number | null>(null);
  /** What a change did, for the sentence under the title. */
  readonly told = output<string>();

  protected readonly supports = TRUSS_SUPPORTS;
  protected readonly maxStageHeight = MAX_STAGE_HEIGHT;
  protected readonly minHeight = MIN_HEIGHT;
  protected readonly maxHeight = MAX_HEIGHT;
  protected readonly minLength = TRUSS_MIN_LENGTH;
  protected readonly maxLength = TRUSS_MAX_LENGTH;
  protected readonly maxTrusses = MAX_TRUSSES;

  protected readonly trusses = computed(() => this.store.stage().trusses ?? []);
  protected readonly truss = computed(() => this.trusses().find((each) => each.id === this.chosen()) ?? null);
  /** How many places of lights are fixed to the chosen truss. */
  protected readonly held = computed(() => {
    const id = this.chosen();
    return this.store.stage().lights.reduce((sum, light) => sum + light.places.filter((place) => place.truss === id).length, 0);
  });

  protected nameOf(truss: Truss): string {
    return trussName(truss);
  }

  protected supportOf(truss: Truss): string {
    return TRUSS_SUPPORTS.find((one) => one.support === truss.support)?.label ?? truss.support;
  }

  protected setStageHeight(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.store.setStage(withStageHeight(this.store.stage(), Math.round(Math.min(MAX_STAGE_HEIGHT, Math.max(0, value)) * 100) / 100));
  }

  protected add(): void {
    const plan = this.store.stage();
    if (this.trusses().length >= MAX_TRUSSES) return;
    const truss = newTruss(plan);
    this.store.setStage(withTrussAdded(plan, truss));
    this.chosen.set(truss.id);
    this.told.emit(`${trussName(truss)} is over the stage. Drag it, or set it here; lights go onto it with their Truss field.`);
  }

  protected remove(truss: Truss): void {
    this.store.setStage(withoutTruss(this.store.stage(), truss.id));
    this.chosen.set(null);
    this.told.emit(`${trussName(truss)} is taken away; the lights on it stay where they were.`);
  }

  private change(truss: Truss, changes: Partial<Omit<Truss, 'id'>>): void {
    const plan = this.store.stage();
    const next = withTruss(plan, truss.id, changes);
    // a change that would take a light on it off the plan is not made
    if (next === plan) this.told.emit(`That would take a light on ${trussName(truss)} off the plan: it stays where it is.`);
    else this.store.setStage(next);
  }

  protected setName(truss: Truss, event: Event): void {
    this.change(truss, { name: (event.target as HTMLInputElement).value.trim().slice(0, 24) });
  }

  protected setNumber(truss: Truss, field: 'length' | 'height' | 'x' | 'y', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.change(truss, { [field]: field === 'height' ? keptHeight(value) : value });
  }

  /** What holds it: an upright truss stands on the floor under it, one taken up from the floor goes to 4.5 m. */
  protected setSupport(truss: Truss, support: TrussSupport): void {
    const plan = this.store.stage();
    const onFloor = (one: TrussSupport) => one === 'floor' || one === 'upright';
    const height =
      support === 'upright' ? floorUnder(plan, truss.x, truss.y) : onFloor(truss.support) && !onFloor(support) ? 4.5 : truss.height;
    this.change(truss, { support, height });
  }

  protected turn(truss: Truss, by: number): void {
    this.change(truss, { angle: truss.angle + by });
  }
}
