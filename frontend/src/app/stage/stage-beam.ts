import type { FixtureType, StageLight, StagePlace } from '../desk/desk-types';
import { panTiltOf, positionOf } from '../fixtures/fixtures';

/**
 * The beam of a moving head on a plan, a sketch: its pan turns it the way the 3D view turns the head, as it hangs and
 * faces at its place (with the pan in the middle it points where the light faces, the audience at angle 0), through
 * the head's pan range (540 degrees until set), and the tilt makes it longer, from 0.6 squares to 3. A head standing
 * turns the other way round, seen from above, than one hanging under a truss, as real heads do. The Stage view, the
 * console's Stage and the preview of the Effects view draw it. Kept apart from the 3D code, which loads only when 3D
 * is first shown; a test holds the two to the same way.
 */
const PAN_RANGE = 540;
const TILT_RANGE = 270;
const BEAM_SHORTEST = 0.6;
const BEAM_LONGEST = 3;
const DEG = Math.PI / 180;

/** Where a head's beam goes on the plan: its turn in degrees (0 to the right, clockwise) and its length in squares. */
export interface BeamWay {
  readonly turn: number;
  readonly length: number;
}

/**
 * The way of the beam of a light with pan and tilt, from what goes out, at one of its places (its first unless
 * given); null for a light without pan and tilt.
 */
export function beamWayOf(
  light: StageLight,
  type: FixtureType | undefined,
  output: readonly number[],
  place: StagePlace | undefined = light.places[0],
): BeamWay | null {
  const axes = panTiltOf(light, type);
  if (!axes) return null;
  const { x: pan, y: tilt } = positionOf(axes, output);
  return {
    turn: turnOf(light, place, pan, tilt),
    length: BEAM_SHORTEST + tilt * (BEAM_LONGEST - BEAM_SHORTEST),
  };
}

// The turn of the beam seen from above, as the 3D view has it (rig3d.ts frameOf and headBeamOf): the pan turns the
// head about its base's up axis, which points up for a head standing, down for one hanging, and to the front for one
// fixed on its side, whose beam (at the middle of its pan and tilt along that axis) is turned by the tilt and the pan.
function turnOf(light: StageLight, place: StagePlace | undefined, pan: number, tilt: number): number {
  const angle = place?.angle ?? 0;
  const panRange = light.panRange && light.panRange > 0 ? light.panRange : PAN_RANGE;
  const panned = (pan - 0.5) * panRange;
  switch (place?.hang ?? 'upright') {
    case 'upright':
      return 90 + angle - panned;
    case 'hanging':
      return 90 + angle + panned;
    case 'sideways': {
      const tiltRange = light.tiltRange && light.tiltRange > 0 ? light.tiltRange : TILT_RANGE;
      const tilted = (tilt - 0.5) * tiltRange * DEG;
      const across = Math.sin(panned * DEG) * Math.sin(tilted);
      const ahead = Math.cos(tilted);
      // pointing straight down or up, it goes nowhere on the plan: the sketch points where the light faces
      return Math.hypot(across, ahead) < 0.05 ? 90 + angle : Math.atan2(ahead, across) / DEG + angle;
    }
  }
}
