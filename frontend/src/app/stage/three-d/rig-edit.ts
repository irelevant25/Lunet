import {
  MAX_HEIGHT,
  MIN_HEIGHT,
  SQUARE_METERS,
  STAGE_BACK_ROOM,
  STAGE_FRONT_ROOM,
  STAGE_SIDE_ROOM,
  StagePlace,
  StagePlan,
  TRUSS_MAX_LENGTH,
  TRUSS_MIN_LENGTH,
  Truss,
  TrussSupport,
} from '../../desk/desk-types';
import { TRUSS_HALF } from './geometry3d';
import { DEG, Vec3, clamp, vAdd, vDot, vMul, vSub } from './math3d';
import { floorUnder, heightOf } from './rig3d';

/**
 * Changes of the rig in 3D, as the Stage view's Edit makes them: trusses added, changed (their lights going with
 * them) and taken away, and a place of a light put on a truss or back on the floor. All in the plan's squares (50 cm)
 * across and from the back, heights in meters from the deck.
 *
 * A light put on a truss goes onto it (under it, on top of it, at its side); after that it may be anywhere beside it, as
 * on an arm, a clamp or a drop pipe: it stays fixed to the truss and moves with it. An arrow moves it any way; a drag
 * slides it along the truss, as far beside it as it was.
 */

/** A height kept to the plan's range and to whole centimeters. */
export function keptHeight(height: number): number {
  return Math.round(clamp(height, MIN_HEIGHT, MAX_HEIGHT) * 100) / 100;
}

/** A point kept on the plan: on the stage or in the room around it, to hundredths of a square. */
export function keptOnPlan(plan: Pick<StagePlan, 'width' | 'depth'>, x: number, y: number): { x: number; y: number } {
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    x: round(clamp(x, -STAGE_SIDE_ROOM, plan.width + STAGE_SIDE_ROOM)),
    y: round(clamp(y, -STAGE_BACK_ROOM, plan.depth + STAGE_FRONT_ROOM)),
  };
}

/** A new truss: over the back half of the stage, as wide as the stage (6 m at most), its bottom at 4.5 m, on chains. */
export function newTruss(plan: StagePlan): Truss {
  const trusses = plan.trusses ?? [];
  const id = trusses.reduce((most, truss) => Math.max(most, truss.id), 0) + 1;
  return {
    id,
    name: '',
    x: plan.width / 2,
    y: Math.min(plan.depth / 3, 2 + trusses.length),
    angle: 0,
    length: clamp(Math.round(plan.width * SQUARE_METERS), 1, 6),
    height: 4.5,
    support: 'chains',
  };
}

/** The plan with a truss added. */
export function withTrussAdded(plan: StagePlan, truss: Truss): StagePlan {
  return { ...plan, trusses: [...(plan.trusses ?? []), truss] };
}

/**
 * The plan with a truss changed, and the places fixed to it moved with it: along it, beside it and up or down as they
 * were, and turned by as much as it turned; with another support they are seated on it afresh (under it, on it, at its
 * side). A truss laid on the floor lies on the floor under it, and an upright one whose foot stood on the floor stays
 * on the floor. A change that would take a place of a light off the plan is not made: the plan comes back as it was.
 */
export function withTruss(plan: StagePlan, id: number, changes: Partial<Omit<Truss, 'id'>>): StagePlan {
  const old = (plan.trusses ?? []).find((truss) => truss.id === id);
  if (!old) return plan;
  let next: Truss = { ...old, ...changes };
  const spot = keptOnPlan(plan, next.x, next.y);
  const onFloor = old.support === 'upright' && next.support === 'upright' && changes.height === undefined && old.height === floorUnder(plan, old.x, old.y);
  next = {
    ...next,
    ...spot,
    angle: (((Math.round(next.angle) % 360) + 360) % 360),
    length: Math.round(clamp(next.length, TRUSS_MIN_LENGTH, TRUSS_MAX_LENGTH) * 100) / 100,
    height: next.support === 'floor' || onFloor ? floorUnder(plan, spot.x, spot.y) : keptHeight(next.height),
  };
  const turn = next.angle - old.angle;
  const rise = next.height - old.height;
  const trusses = (plan.trusses ?? []).map((truss) => (truss.id === id ? next : truss));
  const moved = { ...plan, trusses };
  let off = false;
  const lights = plan.lights.map((light) => {
    if (!light.places.some((place) => place.truss === id)) return light;
    const places = light.places.map((place) => {
      if (place.truss !== id) return place;
      const seated =
        next.support === old.support ? movedWith(place, old, next, turn, rise) : placedOnTruss(moved, place, next);
      if (!onThePlan(plan, seated.x, seated.y)) off = true;
      return seated;
    });
    return { ...light, places };
  });
  return off ? plan : { ...moved, lights };
}

/** True for a point (in squares) on the plan: on the stage or in the room around it. */
export function onThePlan(plan: Pick<StagePlan, 'width' | 'depth'>, x: number, y: number): boolean {
  return x >= -STAGE_SIDE_ROOM && x <= plan.width + STAGE_SIDE_ROOM && y >= -STAGE_BACK_ROOM && y <= plan.depth + STAGE_FRONT_ROOM;
}

// A place fixed to a truss, where it is after the truss moved: the same along it, beside it and over it.
function movedWith(place: StagePlace, from: Truss, to: Truss, turn: number, rise: number): StagePlace {
  const a = from.angle * DEG;
  const b = to.angle * DEG;
  const dx = place.x - from.x;
  const dy = place.y - from.y;
  const along = dx * Math.cos(a) + dy * Math.sin(a);
  const across = -dx * Math.sin(a) + dy * Math.cos(a);
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    ...place,
    x: round(to.x + along * Math.cos(b) - across * Math.sin(b)),
    y: round(to.y + along * Math.sin(b) + across * Math.cos(b)),
    angle: (((place.angle + turn) % 360) + 360) % 360,
    height: place.height == null ? place.height : keptHeight(place.height + rise),
  };
}

/** The plan without a truss: the places that were fixed to it stay where they are, fixed to nothing. */
export function withoutTruss(plan: StagePlan, id: number): StagePlan {
  return {
    ...plan,
    trusses: (plan.trusses ?? []).filter((truss) => truss.id !== id),
    lights: plan.lights.map((light) =>
      light.places.some((place) => place.truss === id)
        ? { ...light, places: light.places.map((place) => (place.truss === id ? { ...place, truss: null } : place)) }
        : light,
    ),
  };
}

/**
 * A place put on a truss: on the line of a truss that lies, where the place is nearest to it, hanging under it (standing on
 * it when it lies on the floor); in front of an upright one, fixed to its side, in its middle.
 */
export function placedOnTruss(plan: StagePlan, place: StagePlace, truss: Truss): StagePlace {
  if (truss.support === 'upright') {
    // its facing on the plan: toward the audience at angle 0, turned clockwise
    const facing = { x: -Math.sin(place.angle * DEG), y: Math.cos(place.angle * DEG) };
    const out = (TRUSS_HALF + 0.12) / SQUARE_METERS;
    const spot = keptOnPlan(plan, truss.x + facing.x * out, truss.y + facing.y * out);
    return { ...slidUpTruss(place, truss, truss.height + truss.length / 2), ...spot, hang: 'sideways', stand: false, truss: truss.id };
  }
  const a = truss.angle * DEG;
  const half = truss.length / 2 / SQUARE_METERS;
  const along = clamp((place.x - truss.x) * Math.cos(a) + (place.y - truss.y) * Math.sin(a), -half, half);
  const spot = keptOnPlan(plan, truss.x + along * Math.cos(a), truss.y + along * Math.sin(a));
  // on a truss that lies on the floor a light stands on top of it; under any other it hangs
  if (truss.support === 'floor') return { ...place, ...spot, height: keptHeight(truss.height + 2 * TRUSS_HALF), hang: null, stand: false, truss: truss.id };
  return { ...place, ...spot, height: truss.height, hang: 'hanging', stand: false, truss: truss.id };
}

/** A place put back on the floor under it: standing there, pointing as at first, on no truss and no stand, as a place not set in 3D. */
export function placedOnFloor(place: StagePlace): StagePlace {
  return { ...place, height: null, hang: null, tilt: null, stand: false, truss: null };
}

/** The truss a place is fixed to; undefined for none. */
export function trussOfPlace(plan: StagePlan, place: StagePlace): Truss | undefined {
  return place.truss == null ? undefined : (plan.trusses ?? []).find((each) => each.id === place.truss);
}

/**
 * A place moved on the plan to a point (in squares) by a drag: one on a truss that lies slides along it only, as far as
 * the point is along it, as far beside it as it was and as high (on a clamp, an arm), held between its ends; one on an
 * upright truss stays where it is on the plan (it slides up and down the truss in 3D). A place on no truss goes to the point.
 */
export function slidAlong(plan: StagePlan, place: StagePlace, x: number, y: number): StagePlace {
  const truss = trussOfPlace(plan, place);
  if (!truss) return { ...place, x, y };
  if (truss.support === 'upright') return place;
  const a = truss.angle * DEG;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const half = truss.length / 2 / SQUARE_METERS;
  const across = -(place.x - truss.x) * sin + (place.y - truss.y) * cos;
  const along = clamp((x - truss.x) * cos + (y - truss.y) * sin, -half, half);
  return { ...place, ...keptOnPlan(plan, truss.x + along * cos - across * sin, truss.y + along * sin + across * cos) };
}

/** A place at the side of an upright truss slid up or down it to a height, held between 30 cm over its foot and its top. */
export function slidUpTruss(place: StagePlace, truss: Truss, height: number): StagePlace {
  return { ...place, height: keptHeight(clamp(height, truss.height + 0.3, truss.height + truss.length)) };
}

/**
 * A place moved by an arrow of the 3D view, by meters: across the stage (x, to the right as the audience sees it), up
 * (y) or toward the audience (z), kept on the plan. On a truss it stays fixed to it, wherever beside it it goes.
 */
export function movedAlong(plan: StagePlan, place: StagePlace, axis: 'x' | 'y' | 'z', meters: number): StagePlace {
  if (axis === 'y') return { ...place, height: keptHeight(heightOf(plan, place) + meters) };
  const spot = keptOnPlan(plan, place.x + (axis === 'x' ? meters / SQUARE_METERS : 0), place.y + (axis === 'z' ? meters / SQUARE_METERS : 0));
  return { ...place, ...spot };
}

/**
 * A plan whose stage was made bigger or smaller (`resized`, from the plan it `was`): its trusses kept on it, and the
 * places on a truss where they were beside it, gone along with it when it had to move to stay on the plan (resizing put
 * every place on the grid, which would take them off their truss).
 */
export function fitTrusses(plan: StagePlan, was: StagePlan): StagePlan {
  const shifts = new Map<number, { x: number; y: number }>();
  const trusses = (plan.trusses ?? []).map((truss) => {
    const spot = keptOnPlan(plan, truss.x, truss.y);
    shifts.set(truss.id, { x: spot.x - truss.x, y: spot.y - truss.y });
    return { ...truss, ...spot };
  });
  return {
    ...plan,
    trusses,
    lights: plan.lights.map((light) => {
      const before = was.lights.find((each) => each.id === light.id);
      if (!before || !light.places.some((place) => place.truss != null)) return light;
      return {
        ...light,
        places: light.places.map((place, index) => {
          const shift = place.truss == null ? undefined : shifts.get(place.truss);
          const old = before.places[index];
          return shift && old ? { ...place, ...keptOnPlan(plan, old.x + shift.x, old.y + shift.y) } : place;
        }),
      };
    }),
  };
}

/**
 * The plan with its stage at another height over the floor of the hall: a truss on the floor, and an upright one whose
 * foot stood on the floor, stay on the floor under them, their lights with them.
 */
export function withStageHeight(plan: StagePlan, height: number): StagePlan {
  let next: StagePlan = { ...plan, stageHeight: height };
  for (const truss of plan.trusses ?? []) {
    const stood = truss.support === 'floor' || (truss.support === 'upright' && truss.height === floorUnder(plan, truss.x, truss.y));
    if (stood) next = withTruss(next, truss.id, { height: floorUnder(next, truss.x, truss.y) });
  }
  return next;
}

/** The height a place stands at, for its field: its own, or the floor under it. */
export function shownHeight(plan: StagePlan, place: StagePlace): number {
  return Math.round(heightOf(plan, place) * 100) / 100;
}

/** What holds a truss, in words for the panel. */
export const TRUSS_SUPPORTS: readonly { readonly support: TrussSupport; readonly label: string; readonly title: string }[] = [
  { support: 'chains', label: 'Chains', title: 'It hangs from above on chains (a motor, a hoist)' },
  { support: 'towers', label: 'Towers', title: 'It stands on a tower at each end, down to the floor' },
  { support: 'floor', label: 'Floor', title: 'It lies on the floor: of the stage, or of the hall in front of it' },
  { support: 'upright', label: 'Upright', title: 'It stands upright on a base plate, as a totem; its length is how tall it is' },
];

/** What a truss is called: its name, or "Truss" and its number. */
export function trussName(truss: Truss): string {
  return truss.name || `Truss ${truss.id}`;
}

// ---------------------------------------------------------------- dragging in the 3D view

/** Where a ray meets a level plane at height y (in 3D); null when it runs along it or away from it. */
export function onLevel(o: Vec3, d: Vec3, y: number): Vec3 | null {
  if (Math.abs(d[1]) < 1e-6) return null;
  const t = (y - o[1]) / d[1];
  return t > 0 ? vAdd(o, vMul(d, t)) : null;
}

/** Where a ray meets the plane through c with normal n; null when it runs along it or away from it. */
export function onPlane(o: Vec3, d: Vec3, c: Vec3, n: Vec3): Vec3 | null {
  const den = vDot(d, n);
  if (Math.abs(den) < 1e-6) return null;
  const t = vDot(vSub(c, o), n) / den;
  return t > 0 ? vAdd(o, vMul(d, t)) : null;
}

/** The angle of a place on the plan that faces from c toward p (level), in whole degrees, 0 to 359: 0 toward the audience. */
export function angleToward(c: Vec3, p: Vec3, step = 5): number {
  const degrees = Math.atan2(-(p[0] - c[0]), p[2] - c[2]) / DEG;
  return (((Math.round(degrees / step) * step) % 360) + 360) % 360;
}

/** How far up (+) or down (-) the way from c to p goes along a level facing f, in whole degrees, -90 to 90. */
export function tiltToward(c: Vec3, f: Vec3, p: Vec3, step = 5): number {
  const v = vSub(p, c);
  const level = v[0] * f[0] + v[2] * f[2];
  const degrees = Math.atan2(v[1], level) / DEG;
  return clamp(Math.round(degrees / step) * step, -90, 90);
}

/** The points of a level ring of radius r about c, and of an upright one in the plane of the level facing f, for the handles. */
export function ringPoints(c: Vec3, r: number, f: Vec3 | null, count = 48): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i <= count; i++) {
    const a = (i / count) * Math.PI * 2;
    points.push(
      f === null
        ? [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]
        : [c[0] + f[0] * Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + f[2] * Math.cos(a) * r],
    );
  }
  return points;
}

/** A place moved by a drag in 3D from one point to another, on the plan (in squares), kept on it. */
export function movedBy(plan: StagePlan, place: StagePlace, from: Vec3, to: Vec3): StagePlace {
  const spot = keptOnPlan(plan, place.x + (to[0] - from[0]) / SQUARE_METERS, place.y + (to[2] - from[2]) / SQUARE_METERS);
  return { ...place, ...spot };
}

/**
 * How far along an axis (through c, in the direction u of length 1) the point of it nearest to a ray is; null when the
 * ray runs along the axis. A drag of an arrow moves by the difference of two of these.
 */
export function alongAxis(o: Vec3, d: Vec3, c: Vec3, u: Vec3): number | null {
  const w = vSub(o, c);
  const a = vDot(d, d);
  const b = vDot(d, u);
  const e = vDot(u, w);
  const den = a * vDot(u, u) - b * b;
  if (Math.abs(den) < 1e-9) return null;
  return (a * e - b * vDot(d, w)) / den;
}

/** An angle turned by a drag across the view, half a degree a pixel (to the right clockwise as seen from above), in steps, 0 to 359. */
export function turnedBy(angle: number, pixels: number, step = 5): number {
  return (((Math.round((angle + pixels * 0.5) / step) * step) % 360) + 360) % 360;
}

/** A light's up or down turned by a drag up or down the view, half a degree a pixel (up for up), in steps, -90 to 90. */
export function tiltedBy(tilt: number, pixels: number, step = 5): number {
  return clamp(Math.round((tilt + pixels * 0.5) / step) * step, -90, 90);
}
