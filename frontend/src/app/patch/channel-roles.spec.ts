import { EMPTY_STAGE, FixtureChannel, StageLight, StagePlan } from '../desk/desk-types';
import { WARMTH_FILL, WHEEL_FILL, channelRoles } from './channel-roles';

const light = (id: number, address: number, channels: string, more: Partial<StageLight> = {}): StageLight => ({
  id,
  name: `Light ${id}`,
  address,
  channels,
  color: null,
  places: [],
  ...more,
});

const channel = (name: string, code: string, more: Partial<FixtureChannel> = {}): FixtureChannel =>
  ({ name, code, fine: null, ranges: [], top: null, ...more }) as FixtureChannel;

/** What the marks of the channels from..to say: a circle's fill, or a square's picture; "-" for none, "fine" after a fine one. */
function marks(plan: StagePlan, from: number, to: number): string[] {
  return channelRoles(plan)
    .slice(from - 1, to)
    .map((role) => (role ? `${role.shape === 'circle' ? role.fill : role.glyph}${role.fine ? ' fine' : ''}` : '-'));
}

describe('the marks of what a channel does, over the faders of the Patch view', () => {
  it('a light of letters: a square with a picture for a dimmer, a pan, a tilt and a strobe, a circle in its color for a color', () => {
    const plan: StagePlan = { ...EMPTY_STAGE, lights: [light(1, 1, 'DRGBWAUS'), light(2, 12, 'PTD')] };
    expect(marks(plan, 1, 15)).toEqual([
      'dimmer',
      '#ff3b30',
      '#30d158',
      '#3a7bff',
      '#f4f4f4',
      '#ffb020',
      '#9b5cff',
      'strobe',
      '-', // channels of no light
      '-',
      '-',
      'pan',
      'tilt',
      'dimmer',
      '-',
    ]);
    const roles = channelRoles(plan);
    expect(roles[1]?.title).toBe('Red'); // what the pointer shows: what the fader's note says
    expect(roles[11]?.title).toBe('Pan');
  });

  it('a light of the library: by its letters, and by the names of the channels the library gives no letter', () => {
    const plan: StagePlan = {
      ...EMPTY_STAGE,
      lights: [light(1, 1, 'PFTFXXXSDXXXWWXXXXXX', { type: 7 })],
      types: [
        {
          id: 7,
          maker: 'Maker',
          model: 'Spot',
          mode: '20-channel',
          source: 'maker/spot',
          channels: [
            channel('Pan', 'P'),
            channel('Pan fine', 'F', { fine: 0 }),
            channel('Tilt', 'T'),
            channel('Tilt fine', 'F'), // no channel named: the one before it that is not fine
            channel('Color Wheel', 'X', { ranges: [{ from: 0, to: 9, label: 'Red', color: '#ff0000' }] }),
            channel('Gobo Wheel', 'X'),
            channel('Gobo Rotation', 'X'),
            channel('Shutter', 'S'),
            channel('Dimmer', 'D'),
            channel('Pan/Tilt Speed', 'X'),
            channel('Dimmer Curve', 'X'), // a mode of the dimmer, no dimmer
            channel('Prism', 'X'),
            channel('Warm White', 'W'),
            channel('Cold White', 'W'),
            channel('Cyan', 'X'),
            channel('CTO', 'X'),
            channel('Zoom', 'X'),
            channel('Focus', 'X'),
            channel('Frost', 'X'),
            channel('Fan', 'X'),
          ],
        },
      ],
    };
    expect(marks(plan, 1, 20)).toEqual([
      'pan',
      'pan fine',
      'tilt',
      'tilt fine',
      WHEEL_FILL,
      'gobo',
      'gobo-rotation',
      'strobe',
      'dimmer',
      'speed',
      'control',
      'prism',
      '#ffd9a8',
      '#dcebff',
      '#22d3ee',
      WARMTH_FILL,
      'zoom',
      'focus',
      'frost',
      'other',
    ]);
    expect(channelRoles(plan)[4]?.title).toBe('Color Wheel');
  });

  it('the haze of a hazer is a cloud, macros of a rainbow a wheel; a channel the marks know nothing of has three dots', () => {
    const plan: StagePlan = {
      ...EMPTY_STAGE,
      lights: [light(1, 1, 'XXX', { type: 3 })],
      types: [
        {
          id: 3,
          maker: 'Maker',
          model: 'Hazer',
          mode: '2-channel',
          source: 'maker/hazer',
          channels: [channel('Haze', 'X'), channel('Fan', 'X'), channel('Rainbow', 'X')],
        },
      ],
    };
    expect(marks(plan, 1, 3)).toEqual(['haze', 'other', WHEEL_FILL]);
  });

  it('a channel two lights share (a project from before the patch) shows the first light that has it, as its note does', () => {
    const plan: StagePlan = { ...EMPTY_STAGE, lights: [light(1, 1, 'RGB'), light(2, 3, 'DS')] };
    expect(marks(plan, 1, 4)).toEqual(['#ff3b30', '#30d158', '#3a7bff', 'strobe']);
  });
});
