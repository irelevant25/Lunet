import { FixtureChannel, MAX_CHANNELS, StagePlan } from '../desk/desk-types';
import { channelName, coarseOf, typeOf } from '../fixtures/fixtures';

/**
 * What a channel of a light does, as the marker over its fader on the Patch view shows it (as myDMX
 * marks its faders): a circle in the color of light it gives, a square with a picture of anything else.
 */

/** The picture in a square: what a channel does that is no color of light. */
export type ChannelGlyph =
  | 'dimmer'
  | 'pan'
  | 'tilt'
  | 'strobe'
  | 'gobo'
  | 'gobo-rotation'
  | 'prism'
  | 'focus'
  | 'zoom'
  | 'iris'
  | 'frost'
  | 'speed'
  | 'haze'
  | 'control'
  | 'other';

export interface ChannelRole {
  /** A circle for a color of light (a color, a wheel of colors, the warmth of a white), a square for the rest. */
  readonly shape: 'circle' | 'square';
  /** What fills a circle: a CSS color, or a gradient for a wheel and for warmth; null for a square. */
  readonly fill: string | null;
  /** The picture in a square; null for a circle. */
  readonly glyph: ChannelGlyph | null;
  /** The fine part of another channel: that channel's marker, smaller. */
  readonly fine: boolean;
  /** What it says when the pointer rests on it: what the channel does, "Pan" or "Color Wheel". */
  readonly title: string;
}

/** The colors of light by the letters of a light's channels. */
const LETTER_COLORS: Readonly<Record<string, string>> = {
  R: '#ff3b30',
  G: '#30d158',
  B: '#3a7bff',
  W: '#f4f4f4',
  A: '#ffb020',
  U: '#9b5cff',
};

/** Colors of light by a word of a channel's name, for those the library has no letter for; whites first. */
const NAMED_COLORS: readonly (readonly [RegExp, string])[] = [
  [/warm\s*white/, '#ffd9a8'],
  [/c(?:old|ool)\s*white/, '#dcebff'],
  [/\bwhite\b/, LETTER_COLORS['W']],
  [/\bred\b/, LETTER_COLORS['R']],
  [/\bgreen\b/, LETTER_COLORS['G']],
  [/\bblue\b/, LETTER_COLORS['B']],
  [/\bamber\b/, LETTER_COLORS['A']],
  [/\buv\b|ultra\s*violet/, LETTER_COLORS['U']],
  [/\bcyan\b/, '#22d3ee'],
  [/\bmagenta\b/, '#ff4fd8'],
  [/\byellow\b/, '#ffe14d'],
  [/\blime\b/, '#a3e635'],
  [/\bindigo\b/, '#6366f1'],
  [/\borange\b/, '#ff8a1f'],
];

/** A wheel of colors, and the warmth of a white, from warm to cold. */
export const WHEEL_FILL = 'conic-gradient(#ff3b30, #ffe14d, #30d158, #22d3ee, #3a7bff, #ff4fd8, #ff3b30)';
export const WARMTH_FILL = 'linear-gradient(90deg, #ffb35c, #fff6e8 50%, #a9cfff)';

/**
 * For each channel (channel 1 at 0): what it does in the light that covers it; null for a channel of no light.
 * The first light on a channel wins, as for the notes (fixtureLabels).
 */
export function channelRoles(plan: StagePlan): (ChannelRole | null)[] {
  const roles = new Array<ChannelRole | null>(MAX_CHANNELS).fill(null);
  for (const light of plan.lights) {
    const type = typeOf(plan, light);
    const letters = light.channels;
    for (let offset = 0; offset < letters.length; offset++) {
      const index = light.address - 1 + offset;
      if (index < 0 || index >= MAX_CHANNELS || roles[index] !== null) continue;
      const title = channelName(light, offset, type);
      if (letters[offset] === 'F') {
        // the fine part of another channel: that channel's marker, smaller
        const coarse = coarseOf(letters, offset, type?.channels[offset]);
        const of = coarse >= 0 ? roleOf(letters[coarse], type?.channels[coarse]) : OTHER;
        roles[index] = { ...of, fine: true, title };
      } else {
        roles[index] = { ...roleOf(letters[offset], type?.channels[offset]), fine: false, title };
      }
    }
  }
  return roles;
}

type Role = Pick<ChannelRole, 'shape' | 'fill' | 'glyph'>;

const OTHER: Role = square('other');

function circle(fill: string): Role {
  return { shape: 'circle', fill, glyph: null };
}

function square(glyph: ChannelGlyph): Role {
  return { shape: 'square', fill: null, glyph };
}

/** What a channel does, by its letter and, for a light of the library, by its name and its ranges. */
export function roleOf(letter: string, kind: FixtureChannel | undefined): Role {
  const name = (kind?.name ?? '').toLowerCase();
  switch (letter) {
    case 'D':
      return square('dimmer');
    case 'P':
      return square('pan');
    case 'T':
      return square('tilt');
    case 'S':
      return square('strobe');
    case 'R':
    case 'G':
    case 'B':
    case 'W':
    case 'A':
    case 'U':
      // a white of the library may be a warm or a cold one
      return circle(namedColor(name) ?? LETTER_COLORS[letter]);
    default:
      return kind ? roleByName(name, kind) : OTHER;
  }
}

/** A channel the library gives no letter of its own, by its name: the first that fits. */
function roleByName(name: string, kind: FixtureChannel): Role {
  if (kind.ranges?.some((range) => range.color)) return circle(WHEEL_FILL);
  if (/\bct[obc]\b|temperature|\btemp\b/.test(name)) return circle(WARMTH_FILL);
  const color = namedColor(name);
  if (color) return circle(color);
  if (/colou?r|rainbow/.test(name)) return circle(WHEEL_FILL); // a wheel or macros of colors the library gives no colors of
  if (name.includes('gobo')) return square(/rot|spin|index/.test(name) ? 'gobo-rotation' : 'gobo');
  if (name.includes('prism')) return square('prism');
  if (name.includes('focus')) return square('focus');
  if (name.includes('zoom')) return square('zoom');
  if (name.includes('iris')) return square('iris');
  if (name.includes('frost')) return square('frost');
  if (/strobe|shutter/.test(name)) return square('strobe');
  if (/haze|\bfog\b|smoke/.test(name)) return square('haze');
  if (/speed|\btime\b/.test(name)) return square('speed');
  if (/macro|program|mode|function|control|reset|auto|sound|special|setting|curve|blackout|chase|effect|lamp/.test(name))
    return square('control');
  if (/dimmer|intensity|master|brightness/.test(name)) return square('dimmer');
  if (/\bpan\b/.test(name)) return square('pan');
  if (/\btilt\b/.test(name)) return square('tilt');
  return OTHER;
}

function namedColor(name: string): string | null {
  return NAMED_COLORS.find(([words]) => words.test(name))?.[1] ?? null;
}
