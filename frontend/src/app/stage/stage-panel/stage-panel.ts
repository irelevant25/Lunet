import { Component, computed, inject, input, model, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DeskStore } from '../../desk/desk-store';
import { LIGHT_MAX_PLACES, LIGHT_MAX_SIZE, LightShape, STAGE_MAX_SIZE, STAGE_MIN_SIZE, StageLight, StagePlace } from '../../desk/desk-types';
import { kindSaid, markColor } from '../../patch/patch';
import { PlaceRef, channelRange, freeSpot, hasPlace, keptOn, newPlace, offSentence, placedSentence, resized, withPlace, withPlaceAdded, withoutPlace } from '../stage-lights';
import { StageMany } from '../stage-many/stage-many';
import { StagePictureForm } from '../stage-picture-form/stage-picture-form';
import { Place3d } from '../place-3d/place-3d';
import { StageTrusses } from '../stage-trusses/stage-trusses';
import { fitTrusses } from '../three-d/rig-edit';
import { NumberField } from '../../shared/number-field';

/** The light chosen on the Stage view: its id, and which of its places (null: the light, no place of it). */
export interface StageChoice {
  readonly id: number;
  readonly index: number | null;
}

/**
 * What a light dragged from the panel carries: a kind of data that names it, as
 * "application/x-lunet-light.12". The plan reads it while the light is dragged over it, when the
 * browser tells only the kinds of what a drag carries.
 */
const LIGHT_DRAG_PREFIX = 'application/x-lunet-light.';

/** The kind of data a drag of a light from the panel carries. */
export function lightDragType(id: number): string {
  return `${LIGHT_DRAG_PREFIX}${id}`;
}

/** The light a kind of data of a drag names; null for any other kind. */
export function lightOfDragType(type: string): number | null {
  if (!type.startsWith(LIGHT_DRAG_PREFIX)) return null;
  const id = Number(type.slice(LIGHT_DRAG_PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** A light of the patch as the panel lists it in Edit. */
interface PatchRow {
  readonly light: StageLight;
  readonly color: string;
  readonly line: string;
  readonly count: string;
  readonly placed: number;
}

/**
 * The panel at the right of the Stage view. Without Edit: the light chosen on the plan, its kind and
 * channels, and the faders of its channels (they work as those of the main view do). While Edit is
 * lit: the lights of the patch, to drag onto the plan as often as there are of them (lights come
 * from the Patch view, where their names, kinds and channels are set); the place chosen on the
 * plan, with its shape, size and turn; with no light chosen, the stage itself (its size) and the
 * picture under it. With several places chosen together (`many`), what they can do together, see
 * StageMany. Every change goes to the plan at once, see DeskStore.setStage.
 */
@Component({
  host: { role: 'complementary', '[attr.aria-label]': 'title()' },
  imports: [NumberField, Place3d, RouterLink, StageMany, StagePictureForm, StageTrusses],
  selector: 'lm-stage-panel',
  styleUrls: ['../stage-form.css', './stage-panel.css'],
  templateUrl: './stage-panel.html',
})
export class StagePanel {
  protected readonly store = inject(DeskStore);

  /** The light chosen on the plan, and the place of it; null: none, the panel shows the stage. */
  readonly chosen = model<StageChoice | null>(null);
  /** The places chosen together (two or more), by Ctrl and a click or a frame over the plan; empty otherwise. */
  readonly many = model<readonly PlaceRef[]>([]);
  /** The truss chosen in Edit, by its id; null for none. */
  readonly truss = model<number | null>(null);
  /** True while Edit is lit: lights come onto the plan, and places and the stage can be changed. */
  readonly editing = input(false);
  /** What a change of the plan did, for the sentence under the Stage view's title. */
  readonly told = output<string>();

  protected readonly minSize = STAGE_MIN_SIZE;
  protected readonly maxSize = STAGE_MAX_SIZE;
  protected readonly maxLightSize = LIGHT_MAX_SIZE;
  protected readonly maxPlaces = LIGHT_MAX_PLACES;

  /** How many of the places chosen together the plan still has. */
  protected readonly manyCount = computed(() => {
    const many = this.many();
    return this.store.stage().lights.reduce(
      (count, light) => count + light.places.filter((_, index) => hasPlace(many, { id: light.id, index })).length,
      0,
    );
  });

  protected readonly light = computed(() => this.store.stage().lights.find((light) => light.id === this.chosen()?.id) ?? null);

  /** The chosen place of the chosen light; null while none is. */
  protected readonly place = computed<StagePlace | null>(() => {
    const index = this.chosen()?.index;
    return index === null || index === undefined ? null : (this.light()?.places[index] ?? null);
  });

  /** What screen readers call the panel. */
  protected readonly title = computed(() => {
    const light = this.light();
    if (light) return `The light ${light.name || channelRange(light)}`;
    return this.editing() ? 'The lights of the patch and the stage' : 'The stage';
  });

  /** The chosen light in words: its kind and its channels. */
  protected readonly facts = computed(() => {
    const light = this.light();
    if (!light) return '';
    return `${kindSaid(this.store.stage(), light)}, on ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(light)}`;
  });

  /** "2 of 3" for a place of a light at several places; empty otherwise. */
  protected readonly which = computed(() => {
    const light = this.light();
    const index = this.chosen()?.index;
    if (!light || index === null || index === undefined || light.places.length < 2) return '';
    return `${index + 1} of ${light.places.length} on the plan`;
  });

  /** The place before or after the one chosen, of a light at several places: round from the last to the first. */
  protected stepPlace(light: StageLight, by: number): void {
    const count = light.places.length;
    if (count === 0) return;
    const index = this.chosen()?.index;
    const from = index === null || index === undefined ? (by > 0 ? -1 : 0) : index;
    this.chosen.set({ id: light.id, index: (((from + by) % count) + count) % count });
  }

  /** The lights of the patch, as Edit lists them: by their channels. */
  protected readonly rows = computed<readonly PatchRow[]>(() => {
    const plan = this.store.stage();
    return [...plan.lights]
      .sort((a, b) => a.address - b.address || a.id - b.id)
      .map((light) => ({
        light,
        color: markColor(light),
        line: `${channelRange(light)} · ${kindSaid(plan, light)}`,
        count: light.places.length === 0 ? 'not on the plan' : light.places.length === 1 ? 'on the plan' : `on the plan ${light.places.length}×`,
        placed: light.places.length,
      }));
  });

  protected colorOf(light: StageLight): string {
    return markColor(light);
  }

  /** A row of the list chosen: the light, at its first place when it has one. */
  protected choose(light: StageLight): void {
    if (this.many().length > 0) this.many.set([]);
    this.chosen.set({ id: light.id, index: light.places.length > 0 ? 0 : null });
  }

  /** A row dragged: it carries the light, for the plan to put it where it is dropped. */
  protected onRowDrag(event: DragEvent, light: StageLight): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(lightDragType(light.id), String(light.id));
    event.dataTransfer.setData('text/plain', light.name);
    event.dataTransfer.effectAllowed = 'copy';
  }

  /** Puts the chosen light on the plan once more, at the first free spot, and chooses that place: what a drag does, for the keys. */
  protected putOn(light: StageLight): void {
    if (light.places.length >= LIGHT_MAX_PLACES) return;
    const plan = this.store.stage();
    const spot = freeSpot(plan);
    const place = newPlace(light, spot.x, spot.y);
    this.store.setStage(withPlaceAdded(plan, light.id, { ...place, ...keptOn(plan, spot.x, spot.y, place) }));
    this.chosen.set({ id: light.id, index: light.places.length });
    this.told.emit(placedSentence(light, light.places.length + 1));
  }

  protected setShape(light: StageLight, index: number, shape: LightShape): void {
    this.reshape(light, index, { shape });
  }

  protected setSize(light: StageLight, index: number, side: 'width' | 'depth', event: Event): void {
    const field = event.target as HTMLInputElement;
    const size = Math.min(LIGHT_MAX_SIZE, Math.max(1, Math.round(Number(field.value)) || 1));
    field.value = String(size);
    this.reshape(light, index, { [side]: size });
  }

  protected turn(light: StageLight, index: number, degrees: number): void {
    const place = light.places[index];
    if (place) this.reshape(light, index, { angle: (((place.angle + degrees) % 360) + 360) % 360 });
  }

  /** Takes the chosen place off the plan: the light stays in the patch, at its other places or at none. */
  protected takeOff(light: StageLight, index: number): void {
    this.store.setStage(withoutPlace(this.store.stage(), { id: light.id, index }));
    this.chosen.set({ id: light.id, index: light.places.length > 1 ? 0 : null });
    this.told.emit(offSentence(light, light.places.length - 1));
  }

  protected setStageSize(side: 'width' | 'depth', event: Event): void {
    const field = event.target as HTMLInputElement;
    const was = this.store.stage();
    const plan = fitTrusses(resized(was, side, Number(field.value)), was);
    field.value = String(plan[side]);
    this.store.setStage(plan);
  }

  /** Takes every light off the plan: they all stay in the patch. */
  protected clearPlan(): void {
    const plan = this.store.stage();
    this.store.setStage({ ...plan, lights: plan.lights.map((light) => ({ ...light, places: [] })) });
    this.told.emit('Every light is off the plan; they all stay in the patch.');
  }

  /** True while some light stands on the plan. */
  protected readonly anyPlaced = computed(() => this.store.stage().lights.some((light) => light.places.length > 0));

  // Another shape, size or angle: a square light comes to lie on the lines of the grid again.
  private reshape(light: StageLight, index: number, changes: Partial<StagePlace>): void {
    const place = light.places[index];
    if (!place) return;
    const shaped = { ...place, ...changes };
    this.store.setStage(withPlace(this.store.stage(), { id: light.id, index }, { ...changes, ...keptOn(this.store.stage(), shaped.x, shaped.y, shaped) }));
  }
}
