import { EffectKind } from './effects';

/**
 * A small picture of each shape, for its key in the editor and the list of layers: a movement as its path
 * (an SVG path in a square of 28), the others as a strip of what they do to the light (a CSS background).
 * They only show; the key says the shape's name in words.
 */
export interface EffectGlyph {
  /** A movement: the path of its shape, in a square of 28 by 28. */
  readonly path?: string;
  /** The others: a CSS background. */
  readonly background?: string;
}

const HUES = 'linear-gradient(90deg, #f43, #fc3, #4d6, #3cf, #64f, #f4c)';
const DARK = '#221a12';
const WARM = '#ffe2ad';

const GLYPHS: Readonly<Record<EffectKind, Readonly<Record<string, EffectGlyph>>>> = {
  movement: {
    circle: { path: 'M14 4a10 10 0 1 0 .01 0z' },
    eight: { path: 'M14 14c-4-8-10-8-10 0s6 8 10 0 10-8 10 0-6 8-10 0z' },
    pan: { path: 'M4 14h20M8 10l-4 4 4 4M20 10l4 4-4 4' },
    tilt: { path: 'M14 4v20M10 8l4-4 4 4M10 20l4 4 4-4' },
    line: { path: 'M5 22L23 6' },
    random: { path: 'M4 18l5-9 4 12 5-14 6 8' },
    square: { path: 'M6 6h16v16H6z' },
    triangle: { path: 'M14 5l9 17H5z' },
    lissajous: { path: 'M4 14c2-13 4-13 6 0s4 13 6 0 4-13 8 0' },
    drawn: { path: 'M14 4l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z' },
  },
  intensity: {
    sine: { background: `linear-gradient(90deg, ${DARK}, ${WARM}, ${DARK})` },
    rampup: { background: `linear-gradient(90deg, ${DARK}, ${WARM})` },
    rampdown: { background: `linear-gradient(90deg, ${WARM}, ${DARK})` },
    pulse: { background: `linear-gradient(90deg, ${WARM} 0 33%, ${DARK} 33%)` },
    random: {
      background: `linear-gradient(90deg, #8a7a5c 0 20%, ${WARM} 20% 40%, #3a3020 40% 60%, #c9b185 60% 80%, #5a4d36 80%)`,
    },
    triangle: { background: `linear-gradient(90deg, ${DARK}, ${WARM} 50%, ${DARK})` },
    steps: {
      background: `linear-gradient(90deg, ${DARK} 0 25%, #6b5c40 25% 50%, #b59c6e 50% 75%, ${WARM} 75%)`,
    },
    smooth: {
      background: `linear-gradient(90deg, #6b5c40, ${WARM} 30%, #3a3020 55%, #c9b185 80%, #6b5c40)`,
    },
  },
  color: {
    rainbow: { background: HUES },
    chase: { background: 'linear-gradient(90deg, #f43 0 50%, #24f 50%)' },
    fade: { background: 'linear-gradient(90deg, #f43, #24f)' },
  },
  pixel: {
    gradient: { background: 'linear-gradient(90deg, #f2357f, #2a66ff)' },
    ripple: { background: 'repeating-radial-gradient(circle, #3aa0ff 0 2px, #07101c 2px 6px)' },
    plasma: { background: 'radial-gradient(circle at 30% 30%, #f4c, #64f 45%, #3cf)' },
    rainbow: { background: HUES },
    bars: { background: 'repeating-linear-gradient(90deg, #fff 0 5px, #111 5px 10px)' },
    sparkle: {
      background:
        'radial-gradient(circle at 25% 30%, #fff 0 2px, transparent 3px), radial-gradient(circle at 70% 65%, #fff 0 2px, transparent 3px), #111',
    },
    wipe: { background: 'linear-gradient(90deg, #ffa01a 0 55%, #111 55%)' },
    checker: { background: 'repeating-conic-gradient(#f43 0 25%, #24f 0 50%) 0 0 / 10px 10px' },
    spiral: { background: 'conic-gradient(#b06bff, #1a1030, #b06bff, #1a1030, #b06bff)' },
    fire: { background: 'linear-gradient(0deg, #ffd23a, #ff5a1a 40%, #7a0c0c 75%, #150505)' },
    rain: {
      background:
        'repeating-linear-gradient(90deg, transparent 0 5px, #111 5px 8px), linear-gradient(180deg, #07101c, #4d9bff)',
    },
  },
};

/** The picture of a shape of a kind; an empty one for a shape it does not know. */
export function glyphOf(kind: EffectKind, shape: string): EffectGlyph {
  return GLYPHS[kind]?.[shape] ?? {};
}
