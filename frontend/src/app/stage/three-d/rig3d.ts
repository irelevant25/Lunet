import {
  DEFAULT_STAGE_HEIGHT,
  FixtureType,
  LightHang,
  SQUARE_METERS,
  StageLight,
  StagePlace,
  StagePlan,
  Truss,
} from '../../desk/desk-types';
import { panTiltOf } from '../../fixtures/fixtures';
import { CellLook, partsOf } from '../stage-lights';
import { DEG, Mat3, Vec3, mMul, mVec, rX, rY, rZ, vAdd } from './math3d';
import { TRUSS_HALF, TrussEnd } from './geometry3d';

/**
 * The rig of the plan in 3D: the plan's squares of 50 cm become meters about the middle of the stage, x to the right as
 * the audience sees it, y up from the floor of the hall, z toward the audience; the deck of the stage stands its height
 * over the floor. Each place of a light stands at its height (on the floor under it while it has none), turned by its
 * angle, upright, hanging or fixed sideways; a fixed light points its beam up or down by its vertical angle, a moving
 * head where its pan and tilt send it. Trusses hang on chains, stand on towers, lie on the floor or stand upright.
 */

/** What a light is in 3D: a moving head, a fixed light (a PAR, a spot), a bar of cells, or a device that gives no light. */
export type LightForm3d = 'head' | 'par' | 'bar' | 'device';

/** How wide the beam of each form opens while its light has no beam of its own, in degrees. */
export const DEFAULT_BEAMS: Readonly<Record<LightForm3d, number>> = { head: 15, par: 25, bar: 40, device: 0 };

/** How far a moving head's pan and tilt turn while its light does not say, in degrees: as most heads do. */
export const DEFAULT_PAN_RANGE = 540;
export const DEFAULT_TILT_RANGE = 270;

/** How far a fixed light points up (+) or down (-) at first, in degrees from level, by how it hangs. */
export const DEFAULT_TILTS: Readonly<Record<LightHang, number>> = { upright: 45, hanging: -45, sideways: 0 };

/** How far the chains of a hanging truss reach up: to this height over the deck, or 2 m over the truss. */
const ROOF = 9;

/** What a light is in 3D, see LightForm3d: a long light of one cell (wider than a square) is a bar too, a batten. */
export function formIn3d(light: StageLight, type: FixtureType | undefined, place?: StagePlace): LightForm3d {
  if (panTiltOf(light, type)) return 'head';
  const parts = partsOf(light.channels);
  if (parts.device) return 'device';
  if (parts.cells.length > 1) return 'bar';
  return place && Math.max(place.width, place.depth) > 1 ? 'bar' : 'par';
}

/** How wide the light's beam opens, in degrees. */
export function beamOf(light: StageLight, form: LightForm3d): number {
  return light.beam && light.beam > 0 ? light.beam : DEFAULT_BEAMS[form];
}

/** How far a moving head's pan and tilt turn from end to end, in degrees. */
export function reachOf(light: StageLight): { pan: number; tilt: number } {
  return {
    pan: light.panRange && light.panRange > 0 ? light.panRange : DEFAULT_PAN_RANGE,
    tilt: light.tiltRange && light.tiltRange > 0 ? light.tiltRange : DEFAULT_TILT_RANGE,
  };
}

/** How high the deck of the plan's stage stands over the floor of the hall, in meters. */
export function deckOf(plan: Pick<StagePlan, 'stageHeight'>): number {
  return plan.stageHeight ?? DEFAULT_STAGE_HEIGHT;
}

/** True for a point of the plan (in squares) on the stage itself, not in the room around it. */
export function onDeck(plan: Pick<StagePlan, 'width' | 'depth'>, x: number, y: number): boolean {
  return x >= 0 && x <= plan.width && y >= 0 && y <= plan.depth;
}

/** How high the floor under a point of the plan is, in meters from the deck: 0 on the stage, the deck's height lower beside it. */
export function floorUnder(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, x: number, y: number): number {
  return onDeck(plan, x, y) ? 0 : -deckOf(plan);
}

/** Where a point of the plan (in squares from the stage's left and back edges) is in 3D, at a height in meters from the deck. */
export function worldOf(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, x: number, y: number, height: number): Vec3 {
  return [(x - plan.width / 2) * SQUARE_METERS, deckOf(plan) + height, (y - plan.depth / 2) * SQUARE_METERS];
}

/** The point of the plan, in squares, over (or under) a point in 3D, and its height from the deck. */
export function planOf(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, p: Vec3): { x: number; y: number; height: number } {
  return { x: p[0] / SQUARE_METERS + plan.width / 2, y: p[2] / SQUARE_METERS + plan.depth / 2, height: p[1] - deckOf(plan) };
}

/** How high a place of a light is, in meters from the deck: its own height, or the floor under it. */
export function heightOf(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, place: StagePlace): number {
  return place.height ?? floorUnder(plan, place.x, place.y);
}

/** How a place hangs: upright unless it says otherwise. */
export function hangOf(place: StagePlace): LightHang {
  return place.hang ?? 'upright';
}

/** How far a fixed light's beam points up (+) or down (-) at a place, in degrees from level. */
export function tiltOf(place: StagePlace): number {
  return place.tilt ?? DEFAULT_TILTS[hangOf(place)];
}

/** The turn of a place on the plan, in 3D: its angle clockwise from the audience, about the up axis. */
export function headingOf(angle: number): Mat3 {
  return rY(-angle * DEG);
}

/** Where the light faces at a place, level: toward the audience at angle 0, turned clockwise as seen from above. */
export function facingOf(angle: number): Vec3 {
  return [-Math.sin(angle * DEG), 0, Math.cos(angle * DEG)];
}

/** Where a place of a light is in 3D and how it is turned: the middle of its base, and the turn of its mount. */
export interface Frame {
  readonly origin: Vec3;
  readonly M: Mat3;
}

/**
 * The frame of a place: its base at its height, turned by its angle; hanging upside down; fixed sideways with its base
 * behind it (a bar stands on its end instead, its cells one over the other).
 */
export function frameOf(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, place: StagePlace, form: LightForm3d): Frame {
  const heading = headingOf(place.angle);
  const origin = worldOf(plan, place.x, place.y, heightOf(plan, place));
  const hang = hangOf(place);
  const M =
    hang === 'hanging'
      ? mMul(heading, rZ(Math.PI))
      : hang === 'sideways'
        ? mMul(heading, form === 'bar' ? rZ(Math.PI / 2) : rX(Math.PI / 2))
        : heading;
  return { origin, M };
}

/** Where a fixed light's beam goes: from its facing, up or down by its vertical angle. */
export function fixedBeamOf(place: StagePlace): Vec3 {
  const facing = facingOf(place.angle);
  const tilt = tiltOf(place) * DEG;
  return [facing[0] * Math.cos(tilt), Math.sin(tilt), facing[2] * Math.cos(tilt)];
}

/**
 * Where a moving head's beam goes in its mount, from its pan and tilt (0 to 1 each) and its reach: at the middle of both
 * along the mount's up axis, the tilt toward the head's front, the pan about the up axis.
 */
export function headTurnOf(pan: number, tilt: number, reach: { pan: number; tilt: number }): Mat3 {
  return mMul(rY((pan - 0.5) * reach.pan * DEG), rX((tilt - 0.5) * reach.tilt * DEG));
}

/** The direction of a moving head's beam in 3D. */
export function headBeamOf(frame: Frame, pan: number, tilt: number, reach: { pan: number; tilt: number }): Vec3 {
  return mVec(frame.M, mVec(headTurnOf(pan, tilt, reach), [0, 1, 0]));
}

/** How long a bar is, in meters: the longer side of its place. */
export function barLength(place: StagePlace): number {
  return Math.max(place.width, place.depth) * SQUARE_METERS;
}

// ---------------------------------------------------------------- trusses

/** Where a truss is in 3D: its middle (the foot of an upright one), its turn, and what holds it. */
export interface TrussFrame {
  readonly truss: Truss;
  readonly center: Vec3;
  readonly R: Mat3;
  /** For a truss that lies: its ends with how far down the floor under each is; for chains, how far up they reach. */
  readonly ends: readonly TrussEnd[];
  readonly roof: number;
  /** The line along its middle, from one end to the other (from its foot up, for an upright one). */
  readonly a: Vec3;
  readonly b: Vec3;
}

/** The frame of a truss: a lying one's middle half its side over its bottom (its height), an upright one's foot. */
export function trussFrameOf(plan: Pick<StagePlan, 'width' | 'depth' | 'stageHeight'>, truss: Truss): TrussFrame {
  const R = headingOf(truss.angle);
  if (truss.support === 'upright') {
    const center = worldOf(plan, truss.x, truss.y, truss.height);
    return { truss, center, R, ends: [], roof: 0, a: center, b: vAdd(center, [0, truss.length, 0]) };
  }
  const center = worldOf(plan, truss.x, truss.y, truss.height + TRUSS_HALF);
  const ends = [-1, 1].map((side) => {
    const x = side * (truss.length / 2 + TRUSS_HALF);
    const world = vAdd(center, mVec(R, [x, 0, 0]));
    const under = planOf(plan, world);
    return { x, floor: deckOf(plan) + floorUnder(plan, under.x, under.y) - center[1] };
  });
  const roof = Math.max(deckOf(plan) + ROOF, center[1] + 2) - center[1];
  return {
    truss,
    center,
    R,
    ends,
    roof,
    a: vAdd(center, mVec(R, [-truss.length / 2, 0, 0])),
    b: vAdd(center, mVec(R, [truss.length / 2, 0, 0])),
  };
}

// ---------------------------------------------------------------- the light that goes out

/** A light as the 3D view draws it now: the color of each cell (linear, 0 to 1), a device's level, a head's pan and tilt. */
export interface LiveLight {
  readonly cells: readonly Vec3[];
  /** For a device: the level of its first channel, 0 to 1. */
  readonly level: number;
  /** For a moving head: its pan and tilt, 0 to 1 each; null for others. */
  readonly pan: number | null;
  readonly tilt: number | null;
}

/** The color of a cell as linear light (0 to 1 each), from the lens the plan shows ("r g b", as the screen shows it). */
export function linearOf(cell: CellLook): Vec3 {
  const [r, g, b] = cell.lens.split(' ').map((part) => Math.pow(Number(part) / 255, 2.2));
  return [r || 0, g || 0, b || 0];
}

/** True for a device that makes haze or fog (by its name, its model or a channel's name): its level thickens the air. */
export function makesHaze(light: StageLight, type: FixtureType | undefined): boolean {
  const words = [light.name, type?.model ?? '', ...(type?.channels.map((channel) => channel.name) ?? [])].join(' ').toLowerCase();
  return /haze|hazer|fog|smoke/.test(words);
}
