import { Component, computed, inject, input, model, output } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  LIGHT_MAX_PLACES,
  LIGHT_MAX_SIZE,
  LightShape,
  STAGE_BACK_ROOM,
  STAGE_FRONT_ROOM,
  StageLight,
  StagePlace,
} from '../../desk/desk-types';
import { mixesColor, typeOf, wheelColors } from '../../fixtures/fixtures';
import { ColorPick, ColorPicker } from '../../shared/color-picker/color-picker';
import { PlaceRef, halfDepthOf, hasPlace, keptOn, withoutPlaces } from '../stage-lights';
import { slidAlong } from '../three-d/rig-edit';
import { NumberField } from '../../shared/number-field';

/** A place chosen, with its light and where it stands. */
interface Chosen {
  readonly ref: PlaceRef;
  readonly light: StageLight;
  readonly place: StagePlace;
}

/**
 * The part of the Stage view's panel for several places chosen together (Ctrl and a click, or a frame
 * drawn over the plan). Out of Edit: their lights, and a color for all of them (a light with a color
 * wheel turns it to the slot nearest the color). While Edit is lit: the shape, the size and the turn of
 * all of them at once, one more place of each light beside them (those new places are chosen then), and
 * all of them off the plan. Every change is one change of the plan, one step of Undo.
 */
@Component({
  host: { '[class.editing]': 'editing()' },
  imports: [NumberField, ColorPicker],
  selector: 'lm-stage-many',
  styleUrl: './stage-many.css',
  templateUrl: './stage-many.html',
})
export class StageMany {
  protected readonly store = inject(DeskStore);

  /** The places chosen; the panel lets them go by its ✕, or takes the new ones after Put one more of each. */
  readonly places = model<readonly PlaceRef[]>([]);
  /** True while Edit is lit: their places can be changed. */
  readonly editing = input(false);
  /** What a change of the plan did, for the sentence under the Stage view's title. */
  readonly told = output<string>();

  protected readonly maxLightSize = LIGHT_MAX_SIZE;

  /** The places chosen that the plan still has, with their lights, in the order of the plan. */
  protected readonly chosen = computed<readonly Chosen[]>(() => {
    const wanted = this.places();
    return this.store
      .stage()
      .lights.flatMap((light) =>
        light.places.flatMap((place, index) =>
          hasPlace(wanted, { id: light.id, index })
            ? [{ ref: { id: light.id, index }, light, place }]
            : [],
        ),
      );
  });

  /** Their lights, each once: a light chosen at two of its places is one light. */
  protected readonly lights = computed(() => {
    const seen = new Map<number, StageLight>();
    for (const item of this.chosen()) seen.set(item.light.id, item.light);
    return [...seen.values()];
  });

  /** "3 lights chosen", or "4 places of 3 lights chosen" when a light is chosen at more than one place. */
  protected readonly title = computed(() => {
    const places = this.chosen().length;
    const lights = this.lights().length;
    return places === lights
      ? `${lights} lights chosen`
      : `${places} places of ${lights} lights chosen`;
  });

  /** Their names, one after the other. */
  protected readonly names = computed(() =>
    this.lights()
      .map((light) => light.name || 'A light')
      .join(', '),
  );

  /** True when some of them have a color to set: they mix it, or have a color wheel. */
  protected readonly canColor = computed(() => {
    const plan = this.store.stage();
    return this.lights().some(
      (light) => mixesColor(light) || wheelColors(light, typeOf(plan, light)).length > 0,
    );
  });

  /** Their shape, size and turn, where all of them have the same; null where they differ. */
  protected readonly shape = computed(() => same(this.chosen().map((item) => item.place.shape)));
  protected readonly width = computed(() => same(this.chosen().map((item) => item.place.width)));
  protected readonly depth = computed(() => same(this.chosen().map((item) => item.place.depth)));
  protected readonly angle = computed(() => same(this.chosen().map((item) => item.place.angle)));

  /** A color for all of them: the lights that mix their color take it, a color wheel turns to its slot nearest it. */
  protected onPick(pick: ColorPick): void {
    if (pick.kind !== 'mix') return;
    const plan = this.store.stage();
    for (const light of this.lights()) {
      if (mixesColor(light) || wheelColors(light, typeOf(plan, light)).length > 0)
        this.store.setFixtureColor(light, pick.rgb);
    }
  }

  protected setShape(shape: LightShape): void {
    this.change(() => ({ shape }));
  }

  /** A size typed for all of them, from 1 square to the most a light can have. */
  protected setSize(side: 'width' | 'depth', event: Event): void {
    const field = event.target as HTMLInputElement;
    if (field.value.trim() === '') return;
    const size = Math.min(LIGHT_MAX_SIZE, Math.max(1, Math.round(Number(field.value)) || 1));
    field.value = String(size);
    this.change(() => ({ [side]: size }));
  }

  /** Each of them turned by so many degrees from where it stands. */
  protected turn(degrees: number): void {
    this.change((place) => ({ angle: (((place.angle + degrees) % 360) + 360) % 360 }));
  }

  /**
   * One more place of each light chosen, as big and turned as the place it comes from, all of them beside
   * the places chosen in the same order: under them, toward the audience, while the room around the stage
   * has space for that, else over them. The new places are chosen then, to be dragged where they belong.
   */
  protected putOneMore(): void {
    const plan = this.store.stage();
    const chosen = this.chosen();
    if (chosen.length === 0) return;
    const top = Math.min(...chosen.map((item) => item.place.y - halfDepthOf(item.place)));
    const bottom = Math.max(...chosen.map((item) => item.place.y + halfDepthOf(item.place)));
    const step = bottom - top + 1;
    const lowest = Math.max(...chosen.map((item) => item.place.y)) + step;
    const highest = Math.min(...chosen.map((item) => item.place.y)) - step;
    const by =
      lowest <= plan.depth + STAGE_FRONT_ROOM ? step : highest >= -STAGE_BACK_ROOM ? -step : 1;

    const added = new Map<number, StagePlace[]>();
    const refs: PlaceRef[] = [];
    let full = 0;
    for (const item of chosen) {
      const more = added.get(item.light.id) ?? [];
      if (item.light.places.length + more.length >= LIGHT_MAX_PLACES) {
        full++;
        continue;
      }
      refs.push({ id: item.light.id, index: item.light.places.length + more.length });
      // a copy of a place on a truss goes along the truss, as far beside it as the place is, and stays on it
      const truss = (plan.trusses ?? []).find((each) => each.id === item.place.truss);
      more.push(
        truss
          ? slidAlong(plan, item.place, item.place.x + Math.cos((truss.angle * Math.PI) / 180) * by, item.place.y + Math.sin((truss.angle * Math.PI) / 180) * by)
          : { ...item.place, ...keptOn(plan, item.place.x, item.place.y + by, item.place) },
      );
      added.set(item.light.id, more);
    }
    const left =
      full === 0
        ? ''
        : ` ${full === 1 ? 'One light stands' : `${full} lights stand`} at ${LIGHT_MAX_PLACES} places already: a light can stand at no more.`;
    if (refs.length === 0) {
      this.told.emit(left.trim());
      return;
    }
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((light) => {
        const more = added.get(light.id);
        return more ? { ...light, places: [...light.places, ...more] } : light;
      }),
    });
    this.places.set(refs);
    this.told.emit(
      `${refs.length === 1 ? 'One more place is' : `${refs.length} more places are`} on the plan, beside the ones chosen, and chosen now: drag one of them to move them all.${left}`,
    );
  }

  /** All of them off the plan: their lights stay in the patch, at their other places or at none. */
  protected takeOff(): void {
    const refs = this.chosen().map((item) => item.ref);
    if (refs.length === 0) return;
    this.store.setStage(withoutPlaces(this.store.stage(), refs));
    this.places.set([]);
    this.told.emit(
      `${refs.length === 1 ? 'One place is' : `${refs.length} places are`} off the plan; their lights stay in the patch.`,
    );
  }

  // Every place chosen changed, kept on the grid of its new shape (a square one on the lines of the grid).
  private change(changes: (place: StagePlace) => Partial<StagePlace>): void {
    const plan = this.store.stage();
    const refs = this.chosen().map((item) => item.ref);
    if (refs.length === 0) return;
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((light) =>
        refs.some((ref) => ref.id === light.id)
          ? {
              ...light,
              places: light.places.map((place, index) => {
                if (!hasPlace(refs, { id: light.id, index })) return place;
                const shaped = { ...place, ...changes(place) };
                // a place on a truss stays where it is on it; the others go onto the grid of their new shape
                return place.truss != null ? shaped : { ...shaped, ...keptOn(plan, shaped.x, shaped.y, shaped) };
              }),
            }
          : light,
      ),
    });
  }
}

/** The one value all of them have; null when they differ, or there are none. */
function same<T>(values: readonly T[]): T | null {
  return values.length > 0 && values.every((value) => value === values[0]) ? values[0] : null;
}
