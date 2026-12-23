import { EMPTY_STAGE, StageLight, StagePlan } from '../../desk/desk-types';
import {
  PreviewClock,
  PreviewLight,
  PreviewRound,
  cyclesAt,
  momentAt,
  momentOfRound,
  roundOf,
  sameMoment,
  shownPart,
} from './effect-plan-drawing';

describe('the drawing of the preview on the plan', () => {
  /** A light of letters at a place of the plan. */
  function light(id: number, address: number, channels: string, x: number, y: number): StageLight {
    return { id, name: `Light ${id}`, address, channels, color: null, places: [{ x, y, angle: 0, shape: 'round', width: 1, depth: 1 }] };
  }
  const plan = (...lights: StageLight[]): StagePlan => ({ ...EMPTY_STAGE, width: 16, depth: 10, lights });

  it('turns the channels of a round into how each light looks, and goes smoothly between two moments', () => {
    const par = light(1, 1, 'RGB', 5, 3);
    const other = light(2, 10, 'D', 11, 3);
    const round = roundOf({ frames: 2, channels: [1, 2, 3], values: [[255, 0, 0], [0, 0, 255]], cycles: 1 }, plan(par, other));
    const [red, dark] = round.lights;
    expect([red.inEffect, dark.inEffect]).toEqual([true, false]);
    expect(red.moments.length).toBe(2);
    expect(dark.moments.length).toBe(1); // the effect leaves it dark
    expect(red.moments[0].cells[0].lens).toEqual([255, 0, 0]);
    // half way: half of each, as linear light shown on the screen
    const half = momentAt(red, { at: 0, next: 1, part: 0.5 });
    expect(half.cells[0].lens[0]).toBeCloseTo(127.5, 5);
    expect(half.cells[0].lens[2]).toBeCloseTo(127.5, 5);
    expect(half.beam).toBeNull();
  });

  it('a head: its beam and where it points go smoothly too', () => {
    const head = light(1, 1, 'PTD', 8, 4);
    const round = roundOf({ frames: 2, channels: [1, 2, 3], values: [[0, 0, 255], [255, 255, 255]], cycles: 2 }, plan(head));
    expect(round.cycles).toBe(2);
    const [moving] = round.lights as PreviewLight[];
    const between = momentAt(moving, { at: 0, next: 1, part: 0.25 });
    expect(between.aim?.x).toBeCloseTo(0.25, 5);
    expect(between.aim?.y).toBeCloseTo(0.25, 5);
    expect(between.beam).not.toBeNull();
  });

  it('a head goes where the desk program says it points to 16 bits, not by the steps of its 8-bit levels', () => {
    const head = light(1, 1, 'PTD', 8, 4);
    const round = roundOf(
      { frames: 2, channels: [1, 2, 3], values: [[128, 64, 255], [129, 64, 255]], cycles: 1, heads: [1], aims: [[32896, 16448], [33024, 16480]] },
      plan(head),
    );
    const [moving] = round.lights as PreviewLight[];
    expect(moving.moments[0].aim?.x).toBeCloseTo(32896 / 65535, 6);
    expect(moving.moments[1].aim?.y).toBeCloseTo(16480 / 65535, 6);
    // the levels still give its beam and its look, as the light gets them
    expect(moving.moments[0].beam).not.toBeNull();
  });

  it('shows the part of the plan where the lights are, with room for their beams, never less than 8 by 5 squares', () => {
    const empty: PreviewRound = { frames: 1, cycles: 1, lights: [] };
    // no light on the plan: the whole stage and the room around it
    expect(shownPart(empty, plan())).toEqual({ left: -2, top: -2, width: 20, depth: 16 });

    const two = roundOf({ frames: 1, channels: [], values: [[]], cycles: 1 }, plan(light(1, 1, 'D', 5, 3), light(2, 2, 'D', 11, 3)));
    const part = shownPart(two, plan());
    expect(part.left).toBeCloseTo(3); // 1.5 squares and half the light beside the first
    expect(part.width).toBeCloseTo(10);
    expect(part.depth).toBeCloseTo(5); // grown to 5 around the lights
    expect(part.top + part.depth / 2).toBeCloseTo(3.3); // around the lights and their names

    // a head has room for its beam
    const head = roundOf({ frames: 1, channels: [], values: [[]], cycles: 1 }, plan(light(1, 1, 'PT', 8, 5)));
    const around = shownPart(head, plan());
    expect(around.left).toBeCloseTo(4); // 3.7 squares each side, grown to 8 in all
    expect(around.width).toBeCloseTo(8);
    expect(around.top).toBeCloseTo(5 - 3.7);
  });
  it('goes with the playback while the effect runs, stops at the end of its times, and else goes at its speed', () => {
    const clock: PreviewClock = {
      now: 10_500,
      startedAt: 0,
      playback: { running: true, phase: 2.5, bpm: 60 },
      playbackAt: 10_000,
      bpm: 60,
      times: 0,
      factor: 1,
      slowedBy: 1,
      still: false,
    };
    expect(cyclesAt(clock)).toBeCloseTo(3); // half a second at a cycle a second, on from 2.5
    expect(cyclesAt({ ...clock, factor: 0.5 })).toBeCloseTo(1.5); // a layer alone at half the speed
    expect(cyclesAt({ ...clock, times: 3 })).toBeLessThan(3); // at the end of its last cycle, as the lights
    expect(cyclesAt({ ...clock, times: 3, now: 60_000 })).toBeCloseTo(3);
    // not running, or shown slower: at its speed since the preview started
    expect(cyclesAt({ ...clock, playback: undefined })).toBeCloseTo(10.5);
    expect(cyclesAt({ ...clock, slowedBy: 0.5 })).toBeCloseTo(5.25);
    expect(cyclesAt({ ...clock, still: true })).toBe(0);
  });

  it('finds the moment of a round, between two of its samples, round after round', () => {
    const round = { frames: 48, cycles: 2 };
    expect(momentOfRound(round, 1)).toEqual({ at: 24, next: 25, part: 0 });
    expect(momentOfRound(round, 2.25)).toEqual({ at: 6, next: 7, part: 0 });
    const between = momentOfRound(round, 2 - 1 / 48); // half a sample (a 24th of a cycle) before the end
    expect([between.at, between.next]).toEqual([47, 0]); // the last sample goes on to the first
    expect(between.part).toBeCloseTo(0.5);
  });

  it('draws again only when the moment looks other: a round of one sample, or one that stands, does not', () => {
    expect(sameMoment({ at: 3, next: 4, part: 0.25 }, { at: 3, next: 4, part: 0.25 })).toBe(true);
    expect(sameMoment({ at: 3, next: 4, part: 0.25 }, { at: 3, next: 4, part: 0.5 })).toBe(false);
    expect(sameMoment({ at: 3, next: 4, part: 0.25 }, { at: 4, next: 5, part: 0.25 })).toBe(false);
    // one sample only: however far "between" it is, it is the same picture
    const one = { frames: 1, cycles: 1 };
    expect(sameMoment(momentOfRound(one, 0.2), momentOfRound(one, 0.7))).toBe(true);
    // its times run: the clock stands at the end of its last cycle
    const held: PreviewClock = {
      now: 60_000,
      startedAt: 0,
      playback: { running: true, phase: 0, bpm: 60 },
      playbackAt: 0,
      bpm: 60,
      times: 3,
      factor: 1,
      slowedBy: 1,
      still: false,
    };
    const round = { frames: 48, cycles: 1 };
    expect(sameMoment(momentOfRound(round, cyclesAt(held)), momentOfRound(round, cyclesAt({ ...held, now: 61_000 })))).toBe(true);
  });
});
