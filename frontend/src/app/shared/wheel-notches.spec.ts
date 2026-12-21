import { describe, expect, it } from 'vitest';
import { WheelNotches } from './wheel-notches';

/** A turn of the wheel or a touchpad, in pixels (or in lines), at a moment. */
function turn(deltaY: number, timeStamp: number, deltaMode = 0): WheelEvent {
  return { deltaY, deltaX: 0, deltaMode, timeStamp } as unknown as WheelEvent;
}

describe('the notches of the wheel', () => {
  it('a notch of a mouse wheel is a step, up raises and down lowers, whatever the lines per notch', () => {
    const notches = new WheelNotches();
    expect(notches.take(turn(-100, 0))).toBe(1);
    expect(notches.take(turn(100, 50))).toBe(-1);
    expect(notches.take(turn(-33, 100))).toBe(1); // one line per notch in Windows
    expect(notches.take(turn(3, 150, 1))).toBe(-1); // Firefox counts in lines
  });

  it('the small turns of a touchpad add up: a two-finger scroll over a fader is a few steps, not its whole way', () => {
    const notches = new WheelNotches();
    let steps = 0;
    for (let event = 0; event < 40; event++) steps += notches.take(turn(-8, event * 10)); // 320 px in one gesture
    expect(steps).toBe(3);

    // after a pause, what was left over counts no more; a turn the other way starts anew too
    expect(notches.take(turn(-90, 2000))).toBe(1);
    expect(notches.take(turn(-20, 3000))).toBe(0);
    expect(notches.take(turn(20, 3010))).toBe(0);
  });
});
