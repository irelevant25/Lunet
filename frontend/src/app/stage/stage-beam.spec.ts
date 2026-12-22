import { EMPTY_STAGE, StageLight, StagePlace, StagePlan } from '../desk/desk-types';
import { beamWayOf } from './stage-beam';
import { frameOf, headBeamOf, reachOf } from './three-d/rig3d';

const place = (more: Partial<StagePlace> = {}): StagePlace => ({
  x: 8,
  y: 5,
  angle: 0,
  shape: 'round',
  width: 1,
  depth: 1,
  height: 4,
  ...more,
});
const head = (at: StagePlace, more: Partial<StageLight> = {}): StageLight => ({
  id: 1,
  name: 'Head',
  address: 1,
  channels: 'PTD',
  color: null,
  places: [at],
  ...more,
});
const plan: StagePlan = { ...EMPTY_STAGE, stageHeight: 1, lights: [] };

// What goes out: the pan on channel 1, the tilt on channel 2, each 0 to 255.
const output = (pan: number, tilt: number): number[] => [pan, tilt, 255];

// Where the 3D view sends the beam, seen from above, in the plan's degrees (0 to the right, clockwise): the plan's
// x is the 3D's x, and its y (toward the audience) the 3D's z. Null for a beam almost straight up or down, which has
// hardly a way on the plan.
function seenFromAbove(light: StageLight, pan: number, tilt: number): number | null {
  const beam = headBeamOf(frameOf(plan, light.places[0], 'head'), pan / 255, tilt / 255, reachOf(light));
  return Math.hypot(beam[0], beam[2]) < 0.05 ? null : (Math.atan2(beam[2], beam[0]) * 180) / Math.PI;
}

// Two turns the same, whole turns apart or not.
function expectSameTurn(turn: number, other: number): void {
  const apart = ((((turn - other) % 360) + 540) % 360) - 180;
  expect(Math.abs(apart)).toBeLessThan(0.01);
}

describe('the beam of a head on the plan', () => {
  it('with the pan in the middle it points where the light faces: the audience at angle 0', () => {
    expect(beamWayOf(head(place()), undefined, output(128, 200))?.turn).toBeCloseTo(90 - (128 / 255 - 0.5) * 540, 5);
    expectSameTurn(beamWayOf(head(place({ angle: 90 })), undefined, output(127.5, 200))!.turn, 180);
    expectSameTurn(beamWayOf(head(place({ hang: 'hanging', angle: 270 })), undefined, output(127.5, 200))!.turn, 0);
  });

  it('a head standing turns the other way round, seen from above, than one hanging, as the 3D view turns them', () => {
    const standing = head(place());
    const hanging = head(place({ hang: 'hanging' }));
    const turn = (light: StageLight, pan: number) => beamWayOf(light, undefined, output(pan, 200))!.turn;
    // more pan: counter-clockwise standing, clockwise hanging
    expect(turn(standing, 150)).toBeLessThan(turn(standing, 130));
    expect(turn(hanging, 150)).toBeGreaterThan(turn(hanging, 130));
  });

  it('turns the way the 3D view points the head, for every hang, angle and pan range, while it tilts to its front', () => {
    const lights = [
      head(place()),
      head(place({ angle: 30 })),
      head(place({ hang: 'hanging' })),
      head(place({ hang: 'hanging', angle: 135 }), { panRange: 360 }),
      head(place({ angle: 300 }), { panRange: 630, tiltRange: 180 }),
      head(place({ hang: 'sideways' })),
      head(place({ hang: 'sideways', angle: 45 }), { tiltRange: 240 }),
    ];
    let compared = 0;
    for (const light of lights) {
      for (const pan of [20, 100, 128, 170, 240]) {
        for (const tilt of [160, 210, 250]) {
          const way = beamWayOf(light, undefined, output(pan, tilt))!;
          const inThreeD = seenFromAbove(light, pan, tilt);
          if (inThreeD === null) continue;
          expectSameTurn(way.turn, inThreeD);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it('is longer the more the head tilts, 0.6 to 3 squares; a light without pan and tilt has none', () => {
    expect(beamWayOf(head(place()), undefined, output(128, 0))?.length).toBeCloseTo(0.6, 5);
    expect(beamWayOf(head(place({ hang: 'hanging' })), undefined, output(128, 255))?.length).toBeCloseTo(3, 5);
    expect(beamWayOf(head(place(), { channels: 'DRGB' }), undefined, output(128, 255))).toBeNull();
  });

  it('a head fixed on its side pointing straight down points where it faces on the plan', () => {
    // its beam along the floor's normal: the 3D's beam has no way on the plan
    const light = head(place({ hang: 'sideways', angle: 60 }), { tiltRange: 180 });
    expectSameTurn(beamWayOf(light, undefined, output(127.5, 255))!.turn, 150);
  });
});
