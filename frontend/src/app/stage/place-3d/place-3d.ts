import { Component, computed, inject, input } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { LightHang, MAX_BEAM, MAX_HEIGHT, MAX_PAN_RANGE, MAX_TILT_RANGE, MIN_HEIGHT, StageLight, StagePlace } from '../../desk/desk-types';
import { typeOf } from '../../fixtures/fixtures';
import { withLight, withPlace } from '../stage-lights';
import { keptHeight, placedOnFloor, placedOnTruss, shownHeight, trussName } from '../three-d/rig-edit';
import { DEFAULT_PAN_RANGE, DEFAULT_TILT_RANGE, beamOf, floorUnder, formIn3d, tiltOf } from '../three-d/rig3d';
import { NumberField } from '../../shared/number-field';

const HANGS: readonly { readonly hang: LightHang; readonly label: string; readonly title: string }[] = [
  { hang: 'upright', label: 'Upright', title: 'It stands on its base, as on the floor' },
  { hang: 'hanging', label: 'Hanging', title: 'It hangs from its base, upside down, as under a truss' },
  { hang: 'sideways', label: 'Sideways', title: 'It is fixed by its base to something beside it, as to an upright truss; a bar stands on its end' },
];

/**
 * The 3D of a place of a light, in the panel of Edit under its shape and size: how high it is (or on the floor), how it
 * hangs, how far up or down a fixed light points (a slider), the truss it is fixed to (a key for each), whether it stands
 * on a stand; and of the light, how wide its beam opens (a slider) and how far a moving head turns. Every field shows
 * the value the 3D view draws, its kind's usual one too; a slider shows its change at once and keeps it when it is let
 * go, and a double click on it puts it back to the usual one. The 3D view draws all of it; the plan does not.
 */
@Component({
  imports: [NumberField],
  selector: 'lm-place-3d',
  styleUrls: ['../stage-form.css', './place-3d.css'],
  templateUrl: './place-3d.html',
})
export class Place3d {
  protected readonly store = inject(DeskStore);
  readonly light = input.required<StageLight>();
  readonly index = input.required<number>();

  protected readonly hangs = HANGS;
  protected readonly minHeight = MIN_HEIGHT;
  protected readonly maxHeight = MAX_HEIGHT;
  protected readonly maxBeam = MAX_BEAM;
  protected readonly maxPanRange = MAX_PAN_RANGE;
  protected readonly maxTiltRange = MAX_TILT_RANGE;

  protected readonly place = computed<StagePlace | null>(() => this.light().places[this.index()] ?? null);
  /** What the light is in 3D: a head, a fixed light, a bar or a device. */
  protected readonly form = computed(() => formIn3d(this.light(), typeOf(this.store.stage(), this.light()), this.place() ?? undefined));
  /** A fixed light points up or down; a bar standing on its end (sideways) only turns. */
  protected readonly fixed = computed(() => this.form() === 'par' || (this.form() === 'bar' && this.place()?.hang !== 'sideways'));
  /** A stand needs a light in the air, on no truss. */
  protected readonly standable = computed(() => {
    const place = this.place();
    return !!place && place.truss == null && place.height != null && place.height > floorUnder(this.store.stage(), place.x, place.y) + 0.1;
  });
  /** How wide its beam opens, as the 3D view draws it: its own, or as its kind usually is. */
  protected readonly beam = computed(() => beamOf(this.light(), this.form()));
  /** How far a head's pan and tilt turn, as the 3D view draws them: its own, or as most heads do. */
  protected readonly panRange = computed(() => this.light().panRange || DEFAULT_PAN_RANGE);
  protected readonly tiltRange = computed(() => this.light().tiltRange || DEFAULT_TILT_RANGE);
  protected readonly height = computed(() => {
    const place = this.place();
    return place ? shownHeight(this.store.stage(), place) : 0;
  });
  protected readonly tilt = computed(() => {
    const place = this.place();
    return place ? tiltOf(place) : 0;
  });
  protected readonly trusses = computed(() => (this.store.stage().trusses ?? []).map((truss) => ({ id: truss.id, name: trussName(truss) })));

  private change(changes: Partial<StagePlace>): void {
    this.store.setStage(withPlace(this.store.stage(), { id: this.light().id, index: this.index() }, changes));
  }

  protected setHeight(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    this.change({ height: keptHeight(value) });
  }

  protected onFloor(): void {
    const place = this.place();
    if (place) this.change(placedOnFloor(place));
  }

  protected setHang(hang: LightHang): void {
    this.change({ hang: hang === 'upright' ? null : hang });
  }

  /** The up or down while its slider is dragged: shown at once, sent to the desk when it is let go. */
  protected previewTilt(event: Event): void {
    const tilt = degreesOf(event, -90, 90);
    if (tilt !== null) this.store.stage.set(withPlace(this.store.stage(), { id: this.light().id, index: this.index() }, { tilt }));
  }

  protected setTilt(event: Event): void {
    const tilt = degreesOf(event, -90, 90);
    if (tilt !== null) this.change({ tilt });
  }

  /** A double click on the slider: as a light hung so points at first. */
  protected tiltAsUsual(): void {
    this.change({ tilt: null });
  }

  protected setStand(event: Event): void {
    this.change({ stand: (event.target as HTMLInputElement).checked });
  }

  /**
   * A truss's key: the place goes onto it (under it, on top of it, at its side); None: it stays where it is, fixed to
   * nothing. The key of the truss it is on already changes nothing: an arrow may have put it beside the truss.
   */
  protected setTruss(id: number | null): void {
    const place = this.place();
    if (!place || place.truss === id || (id === null && place.truss == null)) return;
    const truss = (this.store.stage().trusses ?? []).find((each) => each.id === id);
    this.change(truss ? placedOnTruss(this.store.stage(), place, truss) : { truss: null });
  }

  /** The beam while its slider is dragged: shown at once, sent to the desk when it is let go. */
  protected previewBeam(event: Event): void {
    const beam = degreesOf(event, 1, MAX_BEAM);
    if (beam !== null) this.store.stage.set(withLight(this.store.stage(), this.light().id, { beam }));
  }

  /** The beam or a head's reach: a number of degrees (empty: as its kind usually is). */
  protected setLight(field: 'beam' | 'panRange' | 'tiltRange', event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    const most = field === 'beam' ? MAX_BEAM : field === 'panRange' ? MAX_PAN_RANGE : MAX_TILT_RANGE;
    const value = text === '' ? 0 : Math.round(Number(text));
    if (!Number.isFinite(value)) return;
    this.store.setStage(withLight(this.store.stage(), this.light().id, { [field]: Math.min(most, Math.max(0, value)) }));
  }

  /** A double click on the slider of the beam: as wide as a light of its kind usually is. */
  protected beamAsUsual(): void {
    this.store.setStage(withLight(this.store.stage(), this.light().id, { beam: 0 }));
  }
}

// A field's whole degrees, kept within the range; null for no number.
function degreesOf(event: Event, low: number, high: number): number | null {
  const value = Number((event.target as HTMLInputElement).value);
  return Number.isFinite(value) ? Math.round(Math.min(high, Math.max(low, value))) : null;
}
