import { Component, computed, input } from '@angular/core';
import type { ChannelGlyph, ChannelRole } from '../../patch/channel-roles';

/** A picture: the lines it draws, and what it fills (both in a box of 20 by 20). */
interface Glyph {
  readonly lines?: string;
  readonly filled?: string;
}

/** A round dot of radius r at x, y, as a path. */
const dot = (x: number, y: number, r: number) => `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}z`;

/** The ring round a picture of the beam (a gobo, the focus, the iris). */
const RING = dot(10, 10, 7.2);

/** The small star of a gobo. */
const STAR = 'M10 6.1l1.1 2.4 2.6.3-1.9 1.8.5 2.6L10 11.9l-2.3 1.3.5-2.6-1.9-1.8 2.6-.3z';

const GLYPHS: Readonly<Record<ChannelGlyph, Glyph>> = {
  // a sun: the brightness
  dimmer: {
    lines: 'M10 1.8v2.2M10 16v2.2M1.8 10H4M16 10h2.2M4.2 4.2l1.6 1.6M14.2 14.2l1.6 1.6M15.8 4.2l-1.6 1.6M5.8 14.2l-1.6 1.6',
    filled: dot(10, 10, 3.6),
  },
  // where it points: from side to side, and up and down
  pan: { lines: 'M2.5 10h15M5.8 6.7 2.5 10l3.3 3.3M14.2 6.7l3.3 3.3-3.3 3.3' },
  tilt: { lines: 'M10 2.5v15M6.7 5.8 10 2.5l3.3 3.3M6.7 14.2l3.3 3.3 3.3-3.3' },
  // a flash
  strobe: { filled: 'M11.6 1.8 4.6 11h4.6l-1.2 7.2 7-9.2h-4.6z' },
  // the beam: a gobo, a gobo that turns, a prism, the focus, the zoom, the iris and the frost
  gobo: { lines: RING, filled: STAR },
  'gobo-rotation': { lines: 'M15.4 5.5A7 7 0 1 0 17 10M14.8 8.6 17 10.3l1.9-2.1', filled: STAR },
  prism: { lines: 'M10 3 17.6 16.4H2.4z' },
  focus: { lines: `${RING}${dot(10, 10, 3.4)}`, filled: dot(10, 10, 1.1) },
  zoom: { lines: `${dot(8.6, 8.6, 5.2)}M12.4 12.4l4.8 4.8M6.2 8.6h4.8M8.6 6.2v4.8` },
  iris: { lines: `${RING}M10 6.4l3.1 1.8v3.6L10 13.6l-3.1-1.8V8.2z` },
  frost: { lines: 'M10 2.6v14.8M3.6 6.3l12.8 7.4M3.6 13.7l12.8-7.4' },
  // how fast: a gauge
  speed: { lines: 'M3.2 14.2a7.2 7.2 0 1 1 13.6 0M10 12l3.6-4.4', filled: dot(10, 12, 1.4) },
  // the haze of a hazer, the fog of a fog machine: a cloud
  haze: { lines: 'M6.2 15.4h8.3a3.1 3.1 0 0 0 .5-6.2 4.5 4.5 0 0 0-8.7-1 3.6 3.6 0 0 0-.1 7.2z' },
  // a mode, a program, a reset: sliders of settings
  control: { lines: 'M3.5 5.5h13M3.5 10h13M3.5 14.5h13', filled: `${dot(7, 5.5, 1.8)}${dot(13, 10, 1.8)}${dot(9, 14.5, 1.8)}` },
  // anything else
  other: { filled: `${dot(5, 10, 1.4)}${dot(10, 10, 1.4)}${dot(15, 10, 1.4)}` },
};

/** The color of a picture, by what it is about: the brightness, where it points, the beam, the rest. */
const TONES: Readonly<Record<ChannelGlyph, string>> = {
  dimmer: '#ffd23f',
  strobe: '#ffffff',
  pan: '#6cb8ff',
  tilt: '#6cb8ff',
  speed: '#6cb8ff',
  gobo: '#4fd1c5',
  'gobo-rotation': '#4fd1c5',
  prism: '#4fd1c5',
  focus: '#4fd1c5',
  zoom: '#4fd1c5',
  iris: '#4fd1c5',
  frost: '#4fd1c5',
  haze: '#d6dce6',
  control: '#b8c0cc',
  other: '#b8c0cc',
};

/**
 * The marker of what a channel does, over its fader on the Patch view (see channel-roles.ts): a circle in
 * the color of light it gives, or a square with a picture. The strip puts it in a button that opens the channel's choices;
 * the marker itself is hidden from screen readers: the button and the fader's note say it in words.
 */
@Component({
  host: {
    'aria-hidden': 'true',
    '[class.circle]': "role().shape === 'circle'",
    '[class.fine]': 'role().fine',
    '[style.--fill]': 'role().fill',
    '[style.--tone]': 'tone()',
    '[attr.title]': 'role().title',
  },
  selector: 'lm-role-badge',
  styleUrl: './role-badge.css',
  templateUrl: './role-badge.html',
})
export class RoleBadge {
  readonly role = input.required<ChannelRole>();

  protected readonly glyph = computed(() => {
    const glyph = this.role().glyph;
    return glyph ? GLYPHS[glyph] : null;
  });

  protected readonly tone = computed(() => {
    const glyph = this.role().glyph;
    return glyph ? TONES[glyph] : null;
  });
}
