import { EMPTY_STAGE, FixtureType, StageLight, StagePlace, StagePlan, Truss } from '../../desk/desk-types';
import { Vec3, mVec } from './math3d';
import {
  LiveLight,
  beamOf,
  fixedBeamOf,
  floorUnder,
  formIn3d,
  frameOf,
  headBeamOf,
  heightOf,
  makesHaze,
  planOf,
  reachOf,
  trussFrameOf,
  worldOf,
} from './rig3d';
import { resized } from '../stage-lights';
import { armOf, hitSurfaces, sceneBaseOf, sceneOf } from './scene3d';
import {
  alongAxis,
  angleToward,
  fitTrusses,
  movedAlong,
  movedBy,
  newTruss,
  placedOnFloor,
  placedOnTruss,
  slidAlong,
  slidUpTruss,
  tiltToward,
  tiltedBy,
  turnedBy,
  withStageHeight,
  withTruss,
  withoutTruss,
} from './rig-edit';

const place = (more: Partial<StagePlace> = {}): StagePlace => ({ x: 8, y: 5, angle: 0, shape: 'round', width: 1, depth: 1, ...more });
const light = (id: number, channels: string, places: StagePlace[], more: Partial<StageLight> = {}): StageLight => ({
  id,
  name: `Light ${id}`,
  address: id * 20,
  channels,
  color: null,
  places,
  ...more,
});
// A stage of 16 by 10 squares (8 by 5 m), its deck 1 m over the floor of the hall.
const plan = (lights: StageLight[], more: Partial<StagePlan> = {}): StagePlan => ({ ...EMPTY_STAGE, stageHeight: 1, lights, ...more });

const near = (a: Vec3, b: Vec3): void => {
  for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 5);
};

describe('the rig of the plan in 3D', () => {
  it('a square of the plan is 50 cm, about the middle of the stage, its deck the stage height over the floor', () => {
    const p = plan([]);
    near(worldOf(p, 8, 5, 0), [0, 1, 0]); // the middle of the deck
    near(worldOf(p, 0, 0, 4), [-4, 5, -2.5]); // the back left corner, 4 m over the deck
    near(worldOf(p, 16, 14, 0), [4, 1, 4.5]); // in front of the stage, over the audience
    expect(planOf(p, [-4, 5, -2.5])).toEqual({ x: 0, y: 0, height: 4 });
    expect(floorUnder(p, 8, 5)).toBe(0);
    expect(floorUnder(p, 8, 12)).toBe(-1); // the floor of the hall in front of the stage
    expect(heightOf(p, place())).toBe(0); // not placed in 3D: on the floor under it
    expect(heightOf(p, place({ y: 12 }))).toBe(-1);
    expect(heightOf(p, place({ height: 4.5 }))).toBe(4.5);
  });

  it('a light is a head with pan and tilt, a bar of several cells (or long), a device without light, else a PAR', () => {
    expect(formIn3d(light(1, 'PTD', []), undefined)).toBe('head');
    expect(formIn3d(light(1, 'DRGB', []), undefined)).toBe('par');
    expect(formIn3d(light(1, 'RGBRGB', []), undefined)).toBe('bar');
    expect(formIn3d(light(1, 'D', []), undefined, place({ width: 4 }))).toBe('bar'); // a batten
    expect(formIn3d(light(1, 'XX', []), undefined)).toBe('device');
    expect(beamOf(light(1, 'PTD', []), 'head')).toBe(15);
    expect(beamOf(light(1, 'DRGB', [], { beam: 36 }), 'par')).toBe(36);
    expect(reachOf(light(1, 'PTD', []))).toEqual({ pan: 540, tilt: 270 });
    expect(reachOf(light(1, 'PTD', [], { panRange: 630, tiltRange: 250 }))).toEqual({ pan: 630, tilt: 250 });
  });

  it('a fixed light faces the audience at angle 0, turned clockwise as seen from above, up or down by its tilt', () => {
    near(fixedBeamOf(place({ tilt: 0 })), [0, 0, 1]);
    near(fixedBeamOf(place({ angle: 90, tilt: 0 })), [-1, 0, 0]); // a quarter turn clockwise: toward the stage's left edge
    near(fixedBeamOf(place({ angle: 180, tilt: 0 })), [0, 0, -1]); // toward the back
    near(fixedBeamOf(place({ tilt: -90 })), [0, -1, 0]); // straight down
    near(fixedBeamOf(place({ tilt: 30 })), [0, 0.5, Math.cos(Math.PI / 6)]);
    // not placed: up 45° when it stands, down 45° when it hangs
    near(fixedBeamOf(place()), [0, Math.SQRT1_2, Math.SQRT1_2]);
    near(fixedBeamOf(place({ hang: 'hanging' })), [0, -Math.SQRT1_2, Math.SQRT1_2]);
  });

  it('a head points along its mount at the middle of its pan and tilt: up as it stands, down as it hangs', () => {
    const p = plan([]);
    const reach = { pan: 540, tilt: 270 };
    near(headBeamOf(frameOf(p, place(), 'head'), 0.5, 0.5, reach), [0, 1, 0]);
    near(headBeamOf(frameOf(p, place({ hang: 'hanging', height: 5 }), 'head'), 0.5, 0.5, reach), [0, -1, 0]);
    // its tilt a third of its 270° toward the front (90°): level, toward the audience
    near(headBeamOf(frameOf(p, place(), 'head'), 0.5, 0.5 + 1 / 3, reach), [0, 0, 1]);
    // hanging, its mount upside down: base up, at its height
    const hung = frameOf(p, place({ hang: 'hanging', height: 5 }), 'head');
    near(hung.origin, [0, 6, 0]);
    near(mVec(hung.M, [0, 1, 0]), [0, -1, 0]);
  });

  it('a truss lies with its bottom at its height, its towers down to the floor under its ends; an upright one stands on its foot', () => {
    const p = plan([]);
    const lying = trussFrameOf(p, { id: 1, name: '', x: 8, y: 12, angle: 0, length: 9, height: 4, support: 'towers' });
    near(lying.center, [0, 5.145, 3.5]);
    near(lying.a, [-4.5, 5.145, 3.5]);
    near(lying.b, [4.5, 5.145, 3.5]);
    // its ends over the floor of the hall, in front of the stage: 5.145 m down to it
    expect(lying.ends.map((end) => end.floor)).toEqual([-5.145, -5.145]);
    const upright = trussFrameOf(p, { id: 2, name: '', x: 15, y: 3, angle: 0, length: 2.5, height: 0, support: 'upright' });
    near(upright.a, [3.5, 1, -1]);
    near(upright.b, [3.5, 3.5, -1]);
  });

  it('a device that makes haze is told by its name, its model or a channel', () => {
    expect(makesHaze(light(1, 'XX', [], { name: 'Hazer' }), undefined)).toBe(true);
    const type: FixtureType = { id: 1, maker: 'M', model: 'Mist 1', mode: '2-channel', source: 's', channels: [{ name: 'Fog', code: 'X', fine: null, ranges: [], top: null }, { name: 'Fan', code: 'X', fine: null, ranges: [], top: null }] };
    expect(makesHaze(light(1, 'XX', [], { name: 'Box' }), type)).toBe(true);
    expect(makesHaze(light(1, 'XX', [], { name: 'Mirror ball' }), undefined)).toBe(false);
  });
});

describe('the scene the 3D view draws', () => {
  const red: LiveLight = { cells: [[1, 0, 0]], level: 0, pan: null, tilt: null };

  it('a lit PAR hanging on a truss lights the deck: a spot, a beam down to the deck, a glow; a dark one gives none', () => {
    const par = light(1, 'DRGB', [place({ height: 4, hang: 'hanging', tilt: -90 })]);
    const p = plan([par, light(2, 'DRGB', [place({ x: 2 })])]);
    const scene = sceneOf(p, new Map([[1, red]]));
    expect(scene.lights.length).toBe(1);
    expect(scene.lights[0].rgb).toEqual([1, 0, 0]);
    expect(scene.beams.length).toBe(1);
    // from its lens, a little under 4 m over the deck, to the deck (and 0.6 m on, as a beam fades into it)
    expect(scene.beams[0].length).toBeGreaterThan(3.5);
    expect(scene.beams[0].length).toBeLessThan(4.6);
    expect(scene.glows.length).toBe(1);
    expect(scene.picks.map((pick) => pick.key)).toEqual(['1.0', '2.0']);
    // a light hanging gets a clamp at its base
    expect(scene.parts.filter((part) => part.key === '1.0' && part.mat === 'dark').length).toBe(1);
  });

  it('a light on a stand has its stand from the floor up to it; the air is as thick as the hazer makes it', () => {
    const p = plan([
      light(1, 'DRGB', [place({ height: 2, stand: true })]),
      light(2, 'XX', [place({ x: 2 })], { name: 'Hazer' }),
    ]);
    const thin = sceneOf(p, new Map([[2, { cells: [], level: 0, pan: null, tilt: null }]]));
    expect(thin.stands).toEqual([{ at: [0, 1, 0], height: 2 }]);
    expect(thin.haze).toBeCloseTo(0.35); // a hazer that is off: the little haze every room has
    const thick = sceneOf(p, new Map([[2, { cells: [], level: 1, pan: null, tilt: null }]]));
    expect(thick.haze).toBeCloseTo(1);
    expect(thick.hazers.length).toBe(1);
    // without a hazer the air shows beams a little
    expect(sceneOf(plan([]), new Map()).haze).toBeCloseTo(0.35);
  });

  it('keeps the room, the trusses and the stands from frame to frame: only the light is worked out anew', () => {
    const p = plan([
      light(1, 'DRGB', [place({ height: 4, hang: 'hanging', tilt: -90 })]),
      light(2, 'DRGB', [place({ x: 2, height: 2, stand: true })]),
      light(3, 'XX', [place({ x: 4 })], { name: 'Hazer' }),
    ]);
    const base = sceneBaseOf(p);
    const live = new Map([
      [1, red],
      [3, { cells: [], level: 0.5, pan: null, tilt: null }],
    ]);
    const kept = sceneOf(p, live, base);
    expect(kept).toEqual(sceneOf(p, live)); // the same scene as one built whole
    expect(kept.stands).toBe(base.stands);
    // the next frame: other light, the same room
    const next = sceneOf(p, new Map([[1, { ...red, cells: [[0, 0, 1]] }]]), base);
    expect(next.lights[0].rgb).toEqual([0, 0, 1]);
    expect(next.haze).toBeCloseTo(0.35);
    expect(base.parts.length).toBe(sceneBaseOf(p).parts.length); // a frame adds nothing to what is kept
  });

  it('a beam meets the deck, the floor of the hall beside it, or the wall behind it', () => {
    const p = plan([]);
    const scene = sceneOf(p, new Map());
    expect(hitSurfaces(scene, p, [0, 5, 0], [0, -1, 0])).toBeCloseTo(4); // the deck, 1 m over the floor
    expect(hitSurfaces(scene, p, [0, 5, 4], [0, -1, 0])).toBeCloseTo(5); // the floor in front of the stage
    expect(hitSurfaces(scene, p, [0, 3, 0], [0, 0, -1])).toBeCloseTo(3.5); // the wall, 1 m behind the stage
    expect(hitSurfaces(scene, p, [0, 3, 0], [0, 1, 0])).toBeNull(); // up into the dark
  });
});

describe('editing the rig in 3D', () => {
  const truss = (more: Partial<Truss> = {}): Truss => ({ id: 1, name: '', x: 8, y: 2, angle: 0, length: 6, height: 5, support: 'chains', ...more });

  it('a new truss hangs over the stage as wide as it, numbered after the others', () => {
    const p = plan([], { trusses: [truss({ id: 4 })] });
    expect(newTruss(p)).toEqual({ id: 5, name: '', x: 8, y: 3, angle: 0, length: 6, height: 4.5, support: 'chains' });
  });

  it('a truss moved or turned takes the lights on it along; one laid on the floor lies on the floor under it', () => {
    const p = plan([light(1, 'DRGB', [place({ x: 6, y: 2, height: 5, hang: 'hanging', truss: 1 }), place({ x: 2, y: 9 })])], { trusses: [truss()] });
    const moved = withTruss(p, 1, { x: 10, y: 4, height: 6 });
    expect(moved.trusses[0]).toMatchObject({ x: 10, y: 4, height: 6 });
    expect(moved.lights[0].places[0]).toMatchObject({ x: 8, y: 4, height: 6, truss: 1 }); // 2 squares left of its middle, as before
    expect(moved.lights[0].places[1]).toEqual(p.lights[0].places[1]); // a place on no truss stays
    const turned = withTruss(p, 1, { angle: 90 });
    expect(turned.lights[0].places[0]).toMatchObject({ x: 8, y: 0, angle: 90 }); // a quarter turn clockwise about its middle
    expect(withTruss(p, 1, { support: 'floor', y: 12 }).trusses[0].height).toBe(-1); // on the floor of the hall in front of the stage
    const gone = withoutTruss(p, 1);
    expect(gone.trusses).toEqual([]);
    expect(gone.lights[0].places[0]).toMatchObject({ x: 6, y: 2, height: 5, truss: null }); // where it was, on nothing
  });

  it('a light goes onto a truss: under one that lies, where it is nearest; in front of an upright one, at its middle', () => {
    const p = plan([], { trusses: [truss(), truss({ id: 2, x: 14, y: 6, length: 2, height: 0, support: 'upright' })] });
    expect(placedOnTruss(p, place({ x: 7, y: 5 }), p.trusses[0])).toMatchObject({ x: 7, y: 2, height: 5, hang: 'hanging', truss: 1 });
    expect(placedOnTruss(p, place({ x: 30, y: 5 }), p.trusses[0])).toMatchObject({ x: 14, y: 2 }); // held to its end, 3 m from its middle
    const onTotem = placedOnTruss(p, place({ x: 1, y: 1 }), p.trusses[1]);
    expect(onTotem).toMatchObject({ height: 1, hang: 'sideways', truss: 2, stand: false });
    expect(onTotem.x).toBeCloseTo(14);
    expect(onTotem.y).toBeCloseTo(6.53); // in front of it, toward the audience it faces
    expect(placedOnFloor(onTotem)).toMatchObject({ height: null, hang: null, stand: false, truss: null });
    // on a truss that lies on the floor of the stage it stands on top of it, 29 cm up
    const onFloor = placedOnTruss(p, place({ x: 7, y: 5 }), truss({ id: 3, support: 'floor', height: 0 }));
    expect(onFloor).toMatchObject({ height: 0.29, hang: null, truss: 3 });
  });

  it('a drag turns a light toward the pointer, points it up or down, moves it, or slides it along its truss', () => {
    expect(angleToward([0, 1, 0], [0, 1, 2])).toBe(0); // toward the audience
    expect(angleToward([0, 1, 0], [-2, 1, 0])).toBe(90); // toward the stage's left edge: a quarter turn clockwise
    expect(angleToward([0, 1, 0], [1, 1, -1.05])).toBe(225);
    expect(tiltToward([0, 1, 0], [0, 0, 1], [0, 2, 1])).toBe(45);
    expect(tiltToward([0, 1, 0], [0, 0, 1], [0, -5, 0.01])).toBe(-90);
    const p = plan([], { trusses: [truss()] });
    expect(movedBy(p, place(), [0, 1, 0], [1, 1, -0.5])).toMatchObject({ x: 10, y: 4 });
    expect(movedBy(p, place(), [0, 1, 0], [100, 1, 0]).x).toBe(18); // kept on the plan, its room beside the stage
    expect(slidAlong(p, place({ truss: 1, height: 5, hang: 'hanging', x: 8, y: 2 }), 10, 5)).toMatchObject({ x: 10, y: 2, truss: 1 });
  });
});

describe('the rig kept whole as it is edited', () => {
  const truss = (more: Partial<Truss> = {}): Truss => ({ id: 1, name: '', x: 8, y: 2, angle: 0, length: 6, height: 5, support: 'chains', ...more });
  const hung = place({ x: 6, y: 2, height: 5, hang: 'hanging', tilt: -60, truss: 1 });

  it('a truss given another support seats its lights afresh: on top of it on the floor, at the side of it upright', () => {
    const p = plan([light(1, 'DRGB', [hung])], { trusses: [truss()] });
    const onFloor = withTruss(p, 1, { support: 'floor' });
    expect(onFloor.trusses[0].height).toBe(0);
    expect(onFloor.lights[0].places[0]).toMatchObject({ x: 6, y: 2, height: 0.29, hang: null, truss: 1 });
    const upright = withTruss(p, 1, { support: 'upright', height: 0 });
    expect(upright.lights[0].places[0]).toMatchObject({ height: 3, hang: 'sideways', truss: 1 }); // in the middle of its 6 m
    expect(upright.lights[0].places[0].x).toBeCloseTo(8);
  });

  it('a move or a turn of a truss that would take a light on it off the plan is not made', () => {
    const p = plan([light(1, 'DRGB', [place({ x: 2, y: 0, height: 5, hang: 'hanging', truss: 1 })])], { trusses: [truss({ y: 0 })] });
    expect(withTruss(p, 1, { angle: 90 })).toBe(p); // its end would go 6 squares behind the stage, past the room there
    expect(withTruss(p, 1, { x: 9 })).not.toBe(p);
  });

  it('a stage made smaller keeps its trusses on the plan, and the lights on them where they were beside them', () => {
    const was = plan([light(1, 'DRGB', [place({ x: 8, y: 12, height: 4.5, hang: 'hanging', truss: 1 }), place({ x: 7.3, y: 11.3, height: 4, truss: 1 })])], {
      trusses: [truss({ y: 12 })],
    });
    const smaller = fitTrusses(resized(was, 'depth', 6), was);
    expect(smaller.trusses[0].y).toBe(10); // 4 squares of room in front of a stage 6 deep
    expect(smaller.lights[0].places[0]).toMatchObject({ y: 10, height: 4.5, truss: 1 });
    // one beside it, off the grid, goes along with it as it was, not onto the grid
    expect(smaller.lights[0].places[1]).toMatchObject({ x: 7.3, y: 9.3, height: 4, truss: 1 });
  });

  it('a light on a truss slides along it as far beside it as it was; an arrow moves it any way, fixed to the truss still', () => {
    const p = plan([], { trusses: [truss(), truss({ id: 2, x: 14, y: 6, length: 2, height: 0, support: 'upright' })] });
    // on an arm: half a meter in front of the truss and 80 cm under it
    const onArm = { ...hung, y: 3, height: 4.2 };
    expect(slidAlong(p, onArm, 10, 7)).toMatchObject({ x: 10, y: 3, height: 4.2, hang: 'hanging', truss: 1 }); // along it only
    expect(slidAlong(p, onArm, 30, 3)).toMatchObject({ x: 14, y: 3 }); // held to its end, 3 m from its middle
    expect(slidAlong(p, place({ x: 7, y: 3.5 }), 9, 4)).toMatchObject({ x: 9, y: 4 }); // on no truss: where it is dragged
    const onTotem = placedOnTruss(p, place(), p.trusses[1]);
    expect(slidAlong(p, onTotem, 1, 1)).toEqual(onTotem); // an upright truss: up and down it only, in 3D
    expect(slidUpTruss(onTotem, p.trusses[1], 5)).toMatchObject({ height: 2 }); // held to its top
    expect(slidUpTruss(onTotem, p.trusses[1], 0)).toMatchObject({ height: 0.3 }); // and 30 cm over its foot
    // the arrows: across, up and down, toward the audience, off the truss's line too
    expect(movedAlong(p, hung, 'z', 0.5)).toMatchObject({ x: 6, y: 3, height: 5, truss: 1 });
    expect(movedAlong(p, hung, 'x', -1)).toMatchObject({ x: 4, y: 2, truss: 1 });
    expect(movedAlong(p, hung, 'y', -0.8)).toMatchObject({ height: 4.2, truss: 1 });
    expect(movedAlong(p, onTotem, 'x', 1)).toMatchObject({ x: 16, truss: 2 });
    // and the truss takes it along as it is beside it
    const moved = withTruss(plan([light(1, 'DRGB', [onArm])], { trusses: [truss()] }), 1, { x: 9, height: 5.5 });
    expect(moved.lights[0].places[0]).toMatchObject({ x: 7, y: 3, height: 4.7, truss: 1 });
    expect(placedOnFloor(hung)).toMatchObject({ height: null, hang: null, tilt: null, truss: null });
  });

  it('a light fixed to a truss away from its side hangs on a pipe from it; one under it, or at its side, needs none', () => {
    const p = plan([], { trusses: [truss(), truss({ id: 2, x: 14, y: 6, length: 2, height: 0, support: 'upright' })] });
    const frames = p.trusses.map((each) => trussFrameOf(p, each));
    const baseOf = (at: StagePlace) => frameOf(p, at, 'par').origin;
    expect(armOf(frames[0], baseOf(hung))).toBeNull(); // under it
    expect(armOf(frames[1], baseOf(placedOnTruss(p, place(), p.trusses[1])))).toBeNull(); // at the side of the upright one
    // on a drop pipe a meter under it: from inside its bottom down to the light
    const dropped = armOf(frames[0], baseOf({ ...hung, height: 4 }));
    expect(dropped).toMatchObject({ mesh: 'cyl', mat: 'metal', key: null });
    expect(dropped!.s[2]).toBeCloseTo(1 + 0.145 * 0.2, 3);
    // the scene draws it
    const scene = sceneOf(plan([light(1, 'DRGB', [{ ...hung, height: 4 }])], { trusses: [truss()] }), new Map());
    expect(scene.parts.filter((part) => part.mesh === 'cyl' && part.key === null)).toHaveLength(1);
  });

  it('a stage that stands higher takes the trusses on the floor and on their foot beside it along', () => {
    const p = plan([], { trusses: [truss({ support: 'floor', y: 12, height: -1 }), truss({ id: 2, support: 'upright', y: 12, height: -1 })] });
    const higher = withStageHeight(p, 1.5);
    expect(higher.trusses.map((each) => each.height)).toEqual([-1.5, -1.5]);
    // an upright truss on the floor moved onto the stage stands on the stage
    expect(withTruss(higher, 2, { y: 5 }).trusses[1].height).toBe(0);
  });

  it('an arrow moves along its axis by where the pointer is nearest to it; the rings turn by a drag across or up', () => {
    // the pointer straight down onto the line of the x axis through (0, 1, 0), 2 m along
    expect(alongAxis([2, 10, 0], [0, -1, 0], [0, 1, 0], [1, 0, 0])).toBeCloseTo(2);
    expect(alongAxis([0, 10, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0])).toBeNull(); // along the axis: no answer
    expect(turnedBy(0, 40)).toBe(20);
    expect(turnedBy(350, 40)).toBe(10);
    expect(turnedBy(0, -12, 1)).toBe(354);
    expect(tiltedBy(-50, 30)).toBe(-35);
    expect(tiltedBy(80, 100)).toBe(90);
  });
});
