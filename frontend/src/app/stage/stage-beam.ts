import type { FixtureType, StageLight } from '../desk/desk-types';
import { panTiltOf, positionOf } from '../fixtures/fixtures';

/**
 * The beam of a moving head on a plan, a sketch: the plan does not know the head's real angles, so the pan turns
 * it through a usual 540 degrees, the middle of the pan pointing at the audience, and the tilt makes it longer,
 * from 0.6 squares to 3. The Stage view and the console's Stage draw it.
 */
const BEAM_PAN_DEGREES = 540;
const BEAM_SHORTEST = 0.6;
const BEAM_LONGEST = 3;

/** Where a head's beam goes on the plan: its turn in degrees (0 to the right) and its length in squares. */
export interface BeamWay {
  readonly turn: number;
  readonly length: number;
}

/** The way of the beam of a light with pan and tilt, from what goes out; null for a light without them. */
export function beamWayOf(
  light: StageLight,
  type: FixtureType | undefined,
  output: readonly number[],
): BeamWay | null {
  const axes = panTiltOf(light, type);
  if (!axes) return null;
  const { x: pan, y: tilt } = positionOf(axes, output);
  return {
    turn: 90 + (pan - 0.5) * BEAM_PAN_DEGREES,
    length: BEAM_SHORTEST + tilt * (BEAM_LONGEST - BEAM_SHORTEST),
  };
}
