import { EFFECT_LOOK_MS, HeldLooks, copyBpm } from './flash-hold';

describe('copyBpm', () => {
  it('runs a copy of an effect as the desk program does: its own speed, the beat, or its speed with the rate', () => {
    expect(copyBpm({ speed: 30, beats: null }, 158, false)).toBe(30);   // Party at its own speed, whatever the tempo
    expect(copyBpm({ speed: 120, beats: 1 }, 158, false)).toBe(158);    // Beat flash: once a beat
    expect(copyBpm({ speed: 120, beats: 2 }, 158, true)).toBe(79);
    expect(copyBpm({ speed: 30, beats: null }, 240, true)).toBe(60);   // RATE lit at twice 120: twice as fast
  });
});

describe('HeldLooks', () => {
  it('shows a new look at once and holds it, the time starting when the look changes', () => {
    const looks = new HeldLooks<string>((a, b) => a === b);
    let now = 'dark';
    const at = (time: number) => looks.look(1, time, EFFECT_LOOK_MS, () => now);

    expect(at(0)).toBe('dark');
    now = 'red';
    expect(at(1000)).toBe('red');                     // a long dark spell: the flash shows at once
    now = 'dark';
    expect(at(1100)).toBe('red');                     // held while EFFECT_LOOK_MS has not passed
    expect(looks.nextChange(1100)).toBe(1000 + EFFECT_LOOK_MS);
    expect(at(1000 + EFFECT_LOOK_MS)).toBe('dark');   // on time, not at a later message
    now = 'red';
    expect(at(1000 + EFFECT_LOOK_MS + 100)).toBe('dark');
    expect(at(1000 + 2 * EFFECT_LOOK_MS)).toBe('red');
  });

  it('forgets the lights it is not told to keep, and holds nothing once all stands', () => {
    const looks = new HeldLooks<string>((a, b) => a === b);
    looks.look(1, 0, EFFECT_LOOK_MS, () => 'red');
    looks.look(2, 0, EFFECT_LOOK_MS, () => 'blue');
    looks.keepOnly(new Set([2]));
    expect(looks.look(1, 10, EFFECT_LOOK_MS, () => 'dark')).toBe('dark');   // no longer held
    expect(looks.look(2, 10, EFFECT_LOOK_MS, () => 'dark')).toBe('blue');
    expect(looks.nextChange(EFFECT_LOOK_MS + 20)).toBeNull();
  });
});
