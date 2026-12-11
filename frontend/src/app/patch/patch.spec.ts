import { EMPTY_STAGE, StageLight } from '../desk/desk-types';
import {
  blockerAt,
  channelMarks,
  freeAddress,
  markColor,
  markOf,
  nextMark,
  nextName,
  overlapping,
} from './patch';
import { rowsOf, shortName } from './patch-map/patch-map';
import { withType } from './patch-state';

/** A light of these channels at an address, not on the plan. */
function light(id: number, name: string, address: number, channels: string, mark = 0): StageLight {
  return { id, name, address, channels, color: null, places: [], mark };
}

describe('the patch', () => {
  const lights = [
    light(1, 'Spot 1', 1, 'PTXSD'),
    light(2, 'Par', 10, 'RGB'),
    light(3, 'Hazer', 512, 'X'),
  ];

  it('finds what stands in the way of a light, and the first free channels for one', () => {
    expect(blockerAt(lights, 6, 4, 1024)).toBeNull(); // 6 to 9: free
    expect(blockerAt(lights, 7, 4, 1024)).toMatchObject({ name: 'Par' }); // 7 to 10: the par's first channel
    expect(blockerAt(lights, 510, 4, 1024)).toBe('end'); // past the end of U1
    expect(blockerAt(lights, 1, 5, 1024, 1)).toBeNull(); // the spot does not stand in its own way

    expect(freeAddress(lights, 4, 1024)).toBe(6);
    expect(freeAddress(lights, 5, 1024)).toBe(13); // after the par
    expect(freeAddress(lights, 4, 1024, 509)).toBe(513); // U1 ends at the hazer: the next universe
    expect(freeAddress(lights, 4, 512, 509)).toBeNull(); // a project of one universe has no room there
  });

  it('knows lights that share channels, as a project from before the patch may have them', () => {
    expect(overlapping(lights).size).toBe(0);
    const old = [...lights, light(4, 'Wash', 3, 'RGBW')];
    expect([...overlapping(old)].sort()).toEqual([1, 4]);
  });

  it('numbers new lights, and gives each the next of eight colors', () => {
    expect(nextName(lights, 'Spot')).toBe('Spot 2');
    expect(nextName(lights, 'Par')).toBe('Par 2'); // \"Par\" counts as the first
    expect(nextName(lights, 'Dimmer')).toBe('Dimmer 1');
    expect(nextName([], 'An extraordinarily long name of a light')).toHaveLength(24);

    expect(markOf(light(3, 'A', 1, 'D'))).toBe(3); // without its own: by its number
    expect(markOf(light(11, 'A', 1, 'D'))).toBe(3);
    expect(markOf(light(1, 'A', 1, 'D', 5))).toBe(5);
    expect(markColor(light(1, 'A', 1, 'D', 2))).toBe('#ffb020');
    expect(nextMark([light(1, 'A', 1, 'D', 8)])).toBe(1);
    expect(nextMark([])).toBe(1);
  });

  it('marks the channels of each light for the faders of Main and the boxes of Memories', () => {
    const marks = channelMarks({
      ...EMPTY_STAGE,
      lights: [light(2, 'Par', 10, 'RGB', 4), light(5, 'Wash', 12, 'RGBW', 6)],
    });
    expect(marks[8]).toBeNull();
    expect(
      marks
        .slice(9, 15)
        .map(
          (mark) =>
            mark &&
            `${mark.color}${mark.first ? '[' : ''}${mark.last ? ']' : ''}${mark.shared ? '!' : ''}`,
        ),
    ).toEqual([
      '#c39bff[!',
      '#c39bff!',
      '#c39bff]!', // the wash shares channel 12: it stays the par's, both are marked
      '#2ad4c8!',
      '#2ad4c8!',
      '#2ad4c8]!',
    ]);
  });

  it('lays a light over the rows of the map, and says what each channel does in a word', () => {
    expect(rowsOf(30, 5)).toEqual([
      { row: 1, column: 30, span: 3, offset: 0 },
      { row: 2, column: 1, span: 2, offset: 3 },
    ]);
    expect(rowsOf(510, 9)).toEqual([{ row: 16, column: 30, span: 3, offset: 0 }]); // never past 512
    expect(
      ['Pan', 'Pan fine', 'Red 2', 'Dimmer', 'Color Wheel', 'Shutter/Strobe', 'UV'].map(shortName),
    ).toEqual(['Pan', 'Pan·f', 'R2', 'Dim', 'Col', 'Shut', 'UV']);
  });

  it('gives the plan the kind of a light of a library once, for every light of that mode', () => {
    const fixture = {
      library: 'ofl' as const,
      source: 'maker/head',
      maker: 'Maker',
      model: 'Head',
      categories: [],
      modes: [
        {
          name: '3-channel',
          channels: [
            { name: 'Pan', code: 'P' },
            { name: 'Tilt', code: 'T' },
            { name: 'Dimmer', code: 'D' },
          ],
        },
      ],
    };
    const first = withType(EMPTY_STAGE, fixture, fixture.modes[0]);
    expect(first.typeId).toBe(1);
    expect(first.plan.types).toHaveLength(1);
    const again = withType(first.plan, fixture, fixture.modes[0]);
    expect(again).toEqual({ plan: first.plan, typeId: 1 });
  });
});
