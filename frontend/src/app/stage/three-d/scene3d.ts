import { FixtureType, STAGE_BACK_ROOM, STAGE_FRONT_ROOM, STAGE_SIDE_ROOM, SQUARE_METERS, StageLight, StagePlan } from '../../desk/desk-types';
import { typeOf } from '../../fixtures/fixtures';
import { PlaceRef } from '../stage-lights';
import { TRUSS_HALF } from './geometry3d';
import { DEG, ID3, Mat3, Vec3, basisZ, clamp, mMul, mTVec, mVec, rX, rY, vAdd, vDot, vLen, vMul, vNorm, vSub } from './math3d';
import {
  Frame,
  LightForm3d,
  LiveLight,
  TrussFrame,
  barLength,
  beamOf,
  deckOf,
  fixedBeamOf,
  floorUnder,
  formIn3d,
  frameOf,
  heightOf,
  makesHaze,
  planOf,
  reachOf,
  trussFrameOf,
} from './rig3d';

/**
 * What the 3D view draws at a moment, built from the plan, the light that goes out and the lights chosen: the room
 * (the floor of the hall, the deck of the stage with its grid, the wall behind it), the trusses, the lights with their
 * bodies, the spot lights that light the surfaces, their beams in the haze and the glows of their lenses, and where a
 * pointer finds each place of a light.
 */

export type Material = 'body' | 'dark' | 'metal' | 'lens' | 'deck' | 'floor' | 'wall';

/** A box or a cylinder of the scene: turned by R, moved to t, sized by s; a part of a light carries its key. */
export interface Part {
  readonly mesh: 'box' | 'cyl';
  readonly R: Mat3;
  readonly t: Vec3;
  readonly s: Vec3;
  readonly mat: Material;
  /** The light it gives off itself (a lens that is lit), linear; null for none. */
  readonly emit: Vec3 | null;
  /** The place of a light it belongs to, as "id.index"; null for the room. */
  readonly key: string | null;
  /** True for the deck, which shows the grid of squares. */
  readonly grid?: boolean;
}

/** A spot light that lights the surfaces: where it is, where it points, its color and strength, and its cone. */
export interface SpotLight {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly rgb: Vec3;
  readonly intensity: number;
  readonly cosOuter: number;
  readonly cosInner: number;
}

/** A beam in the haze: from o along d, opening from r0 to r1 over its length, in its color. */
export interface Beam {
  readonly o: Vec3;
  readonly d: Vec3;
  readonly r0: number;
  readonly r1: number;
  readonly length: number;
  readonly rgb: Vec3;
}

/** The glow of a lens: brighter as the light looks at the camera. */
export interface Glow {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly rgb: Vec3;
  readonly k: number;
  readonly cosOuter: number;
  readonly size: number;
}

/** Where a pointer finds a place of a light: a ball, or a segment for a bar, and where its name stands. */
export interface LightPick {
  readonly key: string;
  readonly ref: PlaceRef;
  readonly light: StageLight;
  readonly center: Vec3;
  readonly radius: number;
  readonly a?: Vec3;
  readonly b?: Vec3;
  /** Over its top: where its name is written. */
  readonly top: Vec3;
}

/** A truss as the scene draws it, and a stand under a light. */
export interface SceneTruss {
  readonly frame: TrussFrame;
}
export interface SceneStand {
  readonly at: Vec3;
  readonly height: number;
}

/** A device that makes haze: where its nozzle is, where it blows, and its level. */
export interface Hazer {
  readonly nozzle: Vec3;
  readonly d: Vec3;
  readonly level: number;
}

export interface Scene {
  readonly parts: Part[];
  readonly trusses: readonly SceneTruss[];
  readonly stands: readonly SceneStand[];
  readonly lights: SpotLight[];
  readonly beams: Beam[];
  readonly glows: Glow[];
  readonly picks: LightPick[];
  readonly hazers: Hazer[];
  /** How thick the air is, 0 to 1: the strongest hazer, or a little haze when the rig has none. */
  readonly haze: number;
  /** The deck of the stage, for the grid: its left, back, right and front edge in meters, and its height. */
  readonly deck: { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number; readonly y: number };
  /** The wall behind the stage, along x at this z. */
  readonly wallZ: number;
}

/** How thick the air is in a rig without a hazer: enough that a beam shows a little, as in a room with some dust. */
const BASE_HAZE = 0.35;

/** The key of a place of a light, as the scene and the outlines name it. */
export const keyOf = (ref: PlaceRef): string => `${ref.id}.${ref.index}`;

/** A place of a light in the scene, as it stands while only its light changes. */
export interface ScenePlace {
  readonly light: StageLight;
  readonly type: FixtureType | undefined;
  readonly form: LightForm3d;
  readonly frame: Frame;
  readonly place: StageLight['places'][number];
  readonly ref: PlaceRef;
}

/**
 * What of the scene stays while only the light changes, kept from frame to frame: the room, the trusses, the stands
 * and the arms, where each place of a light stands, and which lights make haze.
 */
export interface SceneBase {
  readonly parts: readonly Part[];
  readonly trusses: readonly SceneTruss[];
  readonly stands: readonly SceneStand[];
  readonly places: readonly ScenePlace[];
  readonly hazers: readonly number[];
  readonly deck: Scene['deck'];
  readonly wallZ: number;
}

/** The scene of the plan with the light that goes out now (by light id); the part that stays can be given, kept. */
export function sceneOf(plan: StagePlan, live: ReadonlyMap<number, LiveLight>, base = sceneBaseOf(plan)): Scene {
  const scene: Scene = {
    parts: [...base.parts],
    trusses: base.trusses,
    stands: base.stands,
    lights: [],
    beams: [],
    glows: [],
    picks: [],
    hazers: [],
    haze: BASE_HAZE,
    deck: base.deck,
    wallZ: base.wallZ,
  };
  for (const { light, type, form, frame, place, ref } of base.places) {
    addLight(scene, plan, light, type, form, frame, place, ref, live.get(light.id));
  }
  // a hazer adds to the little haze every room has
  if (base.hazers.length === 0) return scene;
  const haze = Math.max(0, ...base.hazers.map((id) => live.get(id)?.level ?? 0));
  return { ...scene, haze: BASE_HAZE + (1 - BASE_HAZE) * haze };
}

/** What of the scene of the plan stays while only the light changes. */
export function sceneBaseOf(plan: StagePlan): SceneBase {
  const deck = deckOf(plan);
  const halfWidth = (plan.width / 2) * SQUARE_METERS;
  const halfDepth = (plan.depth / 2) * SQUARE_METERS;
  const wallZ = -(plan.depth / 2 + STAGE_BACK_ROOM) * SQUARE_METERS;
  const roomWidth = (plan.width + 2 * STAGE_SIDE_ROOM) * SQUARE_METERS;
  const front = (plan.depth / 2 + STAGE_FRONT_ROOM) * SQUARE_METERS;
  const parts: Part[] = [];
  const trusses: SceneTruss[] = [];
  const stands: SceneStand[] = [];
  const places: ScenePlace[] = [];
  const hazers: number[] = [];

  // the room: the floor of the hall, the deck of the stage, the wall behind it
  const room = (t: Vec3, s: Vec3, mat: Material, grid = false): void => {
    parts.push({ mesh: 'box', R: ID3, t, s, mat, emit: null, key: null, grid });
  };
  room([0, -0.01, (front + wallZ) / 2], [Math.max(48, roomWidth + 24), 0.02, Math.max(48, front - wallZ + 24)], 'floor');
  if (deck > 0.001) room([0, deck / 2, 0], [halfWidth * 2, deck, halfDepth * 2], 'deck', true);
  else room([0, 0.002, 0], [halfWidth * 2, 0.004, halfDepth * 2], 'deck', true);
  room([0, 4, wallZ - 0.1], [Math.max(18, roomWidth + 4), 8, 0.2], 'wall');

  const trussFrames = new Map<number, TrussFrame>();
  for (const truss of plan.trusses ?? []) {
    const frame = trussFrameOf(plan, truss);
    trussFrames.set(truss.id, frame);
    trusses.push({ frame });
  }

  for (const light of plan.lights) {
    const type = typeOf(plan, light);
    light.places.forEach((place, index) => {
      const form = formIn3d(light, type, place);
      const frame = frameOf(plan, place, form);
      places.push({ light, type, form, frame, place, ref: { id: light.id, index } });
      const floor = deck + floorUnder(plan, place.x, place.y);
      if (place.stand && frame.origin[1] - floor > 0.12) stands.push({ at: [frame.origin[0], floor, frame.origin[2]], height: frame.origin[1] - floor });
      const arm = place.truss == null ? null : armOf(trussFrames.get(place.truss), frame.origin);
      if (arm) parts.push(arm);
    });
    if (formIn3d(light, type) === 'device' && makesHaze(light, type) && light.places.length > 0) hazers.push(light.id);
  }
  return { parts, trusses, stands, places, hazers, deck: { x0: -halfWidth, z0: -halfDepth, x1: halfWidth, z1: halfDepth, y: deck }, wallZ };
}

/** How far from its truss's side a light fixed to it must be before a pipe holds it there, in meters. */
const ARM_GAP = 0.15;

/**
 * The pipe that holds a light fixed to a truss away from it (on an arm, a clamp, a drop pipe): from the truss, where it is
 * nearest, to the light's base; null for a light at the truss's side, and for a truss that is gone.
 */
export function armOf(truss: TrussFrame | undefined, base: Vec3): Part | null {
  if (!truss) return null;
  const run = vSub(truss.b, truss.a);
  const length = vDot(run, run);
  const s = length > 0 ? clamp(vDot(vSub(base, truss.a), run) / length, 0, 1) : 0;
  const axis = vAdd(truss.a, vMul(run, s));
  const reach = vSub(base, axis);
  const distance = vLen(reach);
  if (distance - TRUSS_HALF < ARM_GAP) return null;
  const d = vMul(reach, 1 / distance);
  // from just inside the truss's side to the base
  const from = vAdd(axis, vMul(d, TRUSS_HALF * 0.8));
  const long = vLen(vSub(base, from));
  return { mesh: 'cyl', R: basisZ(d), t: vAdd(from, vMul(d, long / 2)), s: [0.024, 0.024, long], mat: 'metal', emit: null, key: null };
}

// The body of a light at a place, and its light: spot, beam and glow while it gives light.
function addLight(
  scene: Scene,
  plan: StagePlan,
  light: StageLight,
  type: FixtureType | undefined,
  form: LightForm3d,
  frame: Frame,
  place: StageLight['places'][number],
  ref: PlaceRef,
  now: LiveLight | undefined,
): void {
  const key = keyOf(ref);
  const { origin, M } = frame;
  const part = (mesh: Part['mesh'], R: Mat3, t: Vec3, s: Vec3, mat: Material, emit: Vec3 | null = null): void => {
    scene.parts.push({ mesh, R: mMul(M, R), t: vAdd(origin, mVec(M, t)), s, mat, emit, key });
  };
  const world = (v: Vec3): Vec3 => vAdd(origin, mVec(M, v));
  const cells = now?.cells ?? [];
  const strongest = (c: Vec3): number => Math.max(c[0], c[1], c[2]);
  const average: Vec3 = cells.length
    ? vMul(cells.reduce<Vec3>((sum, c) => vAdd(sum, c), [0, 0, 0]), 1 / cells.length)
    : [0, 0, 0];
  const lit = cells.length ? Math.max(...cells.map(strongest)) : 0;
  // the color at full, and how bright: a cell at half red is red at half
  const hue: Vec3 = lit > 0 ? vMul(average, 1 / Math.max(strongest(average), 1e-6)) : [0, 0, 0];
  const beam = beamOf(light, form);

  if (place.truss != null || place.hang === 'hanging') part('box', ID3, [0, -0.03, 0], [0.05, 0.06, 0.05], 'dark');

  if (form === 'head' || form === 'par') {
    const head = form === 'head';
    // the yoke turns about the mount's up axis by the pan, the can in it by the tilt: a head as its channels send it,
    // a fixed light to where its beam goes
    const reach = reachOf(light);
    const { pan, tilt } = head
      ? { pan: ((now?.pan ?? 0.5) - 0.5) * reach.pan * DEG, tilt: ((now?.tilt ?? 0.5) - 0.5) * reach.tilt * DEG }
      : aimInMount(M, fixedBeamOf(place));
    const Ry = rY(pan);
    const Rh = mMul(Ry, rX(tilt));
    const Rc = mMul(Rh, rX(-Math.PI / 2));
    const pivot: Vec3 = head ? [0, 0.36, 0] : [0, 0.2, 0];
    const along = mVec(Rh, [0, 1, 0]);
    if (head) {
      part('box', ID3, [0, 0.065, 0], [0.36, 0.13, 0.28], 'body');
      part('box', Ry, [0, 0.15, 0], [0.34, 0.035, 0.1], 'body');
      part('box', Ry, mVec(Ry, [-0.155, 0.29, 0]), [0.035, 0.28, 0.1], 'body');
      part('box', Ry, mVec(Ry, [0.155, 0.29, 0]), [0.035, 0.28, 0.1], 'body');
      part('cyl', Rc, pivot, [0.115, 0.115, 0.3], 'body');
      part('cyl', Rc, vAdd(pivot, vMul(along, 0.152)), [0.09, 0.09, 0.012], 'lens', lit > 0.003 ? vMul(hue, 2.8 * lit) : null);
    } else {
      part('box', Ry, [0, 0.0125, 0], [0.3, 0.025, 0.05], 'body');
      part('box', Ry, mVec(Ry, [-0.14, 0.12, 0]), [0.025, 0.22, 0.05], 'body');
      part('box', Ry, mVec(Ry, [0.14, 0.12, 0]), [0.025, 0.22, 0.05], 'body');
      part('cyl', Rc, pivot, [0.105, 0.105, 0.26], 'body');
      part('cyl', Rc, vAdd(pivot, vMul(along, 0.131)), [0.088, 0.088, 0.01], 'lens', lit > 0.003 ? vMul(hue, 2.8 * lit) : null);
    }
    const d = vNorm(mVec(M, along));
    const lens = world(vAdd(pivot, vMul(along, head ? 0.17 : 0.145)));
    if (lit > 0.003) shine(scene, plan, lens, d, hue, lit, beam, head ? 0.085 : 0.088, head ? 1 : 0.4);
    scene.picks.push({
      key,
      ref,
      light,
      center: world(head ? [0, 0.3, 0] : [0, 0.18, 0]),
      radius: head ? 0.33 : 0.25,
      top: highest(world([0, 0, 0]), world(head ? [0, 0.62, 0] : [0, 0.42, 0])),
    });
    return;
  }

  if (form === 'bar') {
    // a bar lies along its mount's x, turned about it so that its cells face where its beam goes
    const length = Math.max(0.3, barLength(place));
    const local = mTVec(M, fixedBeamOf(place));
    const Rf = rX(Math.atan2(-local[1], local[2]));
    part('box', ID3, [0, 0.04, 0], [length, 0.03, 0.06], 'body');
    part('box', Rf, [0, 0.1, 0], [length, 0.075, 0.085], 'body');
    const count = Math.max(1, cells.length);
    const out = vNorm(mVec(M, mVec(Rf, [0, 0, 1])));
    for (let c = 0; c < count; c++) {
      const color = cells[c] ?? [0, 0, 0];
      const x = -length / 2 + ((c + 0.5) / count) * length;
      const bright = strongest(color);
      const tint: Vec3 = bright > 0 ? vMul(color, 1 / bright) : [0, 0, 0];
      part('box', Rf, vAdd([0, 0.1, 0], mVec(Rf, [x, 0, 0.043])), [(length / count) * 0.8, 0.056, 0.012], 'lens', bright > 0.003 ? vMul(tint, 2.6 * bright) : null);
      if (bright > 0.01) scene.glows.push({ p: world(vAdd([0, 0.1, 0], mVec(Rf, [x, 0, 0.06]))), d: out, rgb: tint, k: bright * 0.45, cosOuter: Math.cos(75 * DEG), size: 0.3 });
    }
    if (lit > 0.003) {
      const middle = world(vAdd([0, 0.1, 0], mVec(Rf, [0, 0, 0.08])));
      scene.lights.push({ p: middle, d: out, rgb: hue, intensity: 2.6 * lit * Math.max(1, length), cosOuter: Math.cos((beam / 2 + 15) * DEG), cosInner: Math.cos(10 * DEG) });
      const hit = hitSurfaces(scene, plan, middle, out);
      const reach = hit === null ? 12 : Math.min(12, hit + 0.4);
      scene.beams.push({ o: middle, d: out, r0: length / 2, r1: length / 2 + reach * Math.tan((beam / 2) * DEG), length: reach, rgb: vMul(hue, lit * 0.12) });
    }
    scene.picks.push({
      key,
      ref,
      light,
      center: world([0, 0.1, 0]),
      radius: 0.14,
      a: world([-length / 2, 0.1, 0]),
      b: world([length / 2, 0.1, 0]),
      top: highest(world([0, 0, 0]), world([0, 0.2, 0])),
    });
    return;
  }

  // a device (a hazer, a fan): a box with a nozzle, and its level on a small lamp
  const level = clamp(now?.level ?? 0, 0, 1);
  part('box', ID3, [0, 0.13, 0], [0.44, 0.26, 0.3], 'body');
  part('cyl', ID3, [0, 0.16, 0.18], [0.045, 0.045, 0.07], 'dark');
  part('box', ID3, [0.13, 0.262, 0.08], [0.12, 0.008, 0.035], 'lens', vMul([1, 0.6, 0.1], 0.2 + 1.4 * level));
  scene.picks.push({ key, ref, light, center: world([0, 0.13, 0]), radius: 0.3, top: highest(world([0, 0, 0]), world([0, 0.3, 0])) });
  if (makesHaze(light, type)) scene.hazers.push({ nozzle: world([0, 0.16, 0.22]), d: vNorm(mVec(M, [0, 0, 1])), level });
}

// The light of a lens: a spot on the surfaces, a beam in the haze, a glow.
function shine(scene: Scene, plan: StagePlan, lens: Vec3, d: Vec3, hue: Vec3, lit: number, beam: number, r0: number, strength: number): void {
  const half = beam / 2;
  const cosOuter = Math.cos(half * DEG);
  scene.lights.push({ p: lens, d, rgb: hue, intensity: 20 * strength * lit, cosOuter, cosInner: Math.cos(half * 0.7 * DEG) });
  const hit = hitSurfaces(scene, plan, lens, d);
  const length = hit === null ? 32 : Math.min(32, hit + 0.6);
  scene.beams.push({ o: lens, d, r0, r1: r0 + length * Math.tan(half * DEG), length, rgb: vMul(hue, lit * 0.5 * strength) });
  scene.glows.push({ p: lens, d, rgb: hue, k: lit, cosOuter, size: 0.3 });
}

/** How far along a beam from o in direction d it meets the floor, the deck or the wall; null for none within 40 m. */
export function hitSurfaces(scene: Pick<Scene, 'deck' | 'wallZ'>, plan: StagePlan, o: Vec3, d: Vec3): number | null {
  let best: number | null = null;
  const take = (t: number): void => {
    if (t > 0.05 && t < 40 && (best === null || t < best)) best = t;
  };
  const { deck } = scene;
  if (Math.abs(d[1]) > 1e-6) {
    // the deck, where it is
    const t = (deck.y - o[1]) / d[1];
    const p = vAdd(o, vMul(d, t));
    if (p[0] >= deck.x0 && p[0] <= deck.x1 && p[2] >= deck.z0 && p[2] <= deck.z1) take(t);
    // the floor of the hall, around the deck
    const tf = -o[1] / d[1];
    const q = vAdd(o, vMul(d, tf));
    const under = planOf(plan, q);
    if (floorUnder(plan, under.x, under.y) < 0 || deckOf(plan) === 0) take(tf);
  }
  if (Math.abs(d[2]) > 1e-6) {
    const t = (scene.wallZ - o[2]) / d[2];
    const p = vAdd(o, vMul(d, t));
    if (p[1] >= 0 && p[1] <= 8) take(t);
  }
  return best;
}

/**
 * The pan (about the mount's up axis) and the tilt (from up toward the front), in radians, that point a can in its yoke
 * along a direction in 3D: the direction taken into the mount's own axes.
 */
export function aimInMount(M: Mat3, direction: Vec3): { pan: number; tilt: number } {
  const l = mTVec(M, direction);
  const tilt = Math.acos(clamp(l[1], -1, 1));
  const pan = Math.abs(l[0]) + Math.abs(l[2]) < 1e-9 ? 0 : Math.atan2(l[0], l[2]);
  return { pan, tilt };
}

// The higher of two points, for a name over a light that may hang upside down.
function highest(a: Vec3, b: Vec3): Vec3 {
  return a[1] > b[1] ? a : b;
}

/**
 * What a camera looks at to see all of the plan: a point over the middle of the stage, and how wide (with the room
 * beside it), how deep (with the room behind and in front of it) and how tall (to the highest truss or light, from the
 * floor of the hall) the rig is, in meters.
 */
export function framingOf(plan: StagePlan): { target: Vec3; width: number; depth: number; tall: number } {
  const width = (plan.width + 2 * STAGE_SIDE_ROOM) * SQUARE_METERS;
  const depth = (plan.depth + STAGE_BACK_ROOM + STAGE_FRONT_ROOM) * SQUARE_METERS;
  const tallest = Math.max(
    3,
    ...(plan.trusses ?? []).map((truss) => truss.height + (truss.support === 'upright' ? truss.length : 0.3)),
    ...plan.lights.flatMap((light) => light.places.map((place) => heightOf(plan, place) + 0.6)),
  );
  const tall = deckOf(plan) + Math.min(tallest, 12);
  return { target: [0, tall * 0.42, 0.4], width, depth, tall };
}
