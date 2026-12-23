import {
  FixtureType,
  STAGE_BACK_ROOM,
  STAGE_FRONT_ROOM,
  STAGE_SIDE_ROOM,
  StageLight,
  StagePlan,
} from '../../desk/desk-types';
import { panTiltOf, positionOf, shutterClosed, typeOf, wheelColorOf } from '../../fixtures/fixtures';
import { beamWayOf } from '../../stage/stage-beam';
import { lookOf } from '../../stage/stage-lights';
import { EffectLightsPreview } from '../effects';

/**
 * The drawing of the preview on the plan (EffectPlan): a round of an effect as the desk program gives its
 * channels (PreviewEffectLights) is turned once into how each light looks at each moment, and drawn between
 * two moments as the stage plan draws its lights, smoothly; the heads where they point on a map of pan and
 * tilt beside it.
 */

/** How a light looks at a moment. */
export interface LightMoment {
  /** For each cell: its lens and its glow, red, green and blue (0 to 255), and how bright it is (0 to 1). */
  readonly cells: readonly CellMoment[];
  /** A head: where its beam goes on the plan (stage-beam.ts); null for a light without pan and tilt. */
  readonly beam: { readonly turn: number; readonly length: number } | null;
  /** A head: where it points, pan across and tilt down, 0 to 1; null for a light without pan and tilt. */
  readonly aim: { readonly x: number; readonly y: number } | null;
}

export interface CellMoment {
  readonly lens: readonly [number, number, number];
  readonly glow: readonly [number, number, number];
  readonly brightness: number;
}

/** A light of the plan in the preview: at each moment of the round, how it looks. */
export interface PreviewLight {
  readonly light: StageLight;
  /** True for a light the effect works on. */
  readonly inEffect: boolean;
  /** One for each moment of the round; one only for a light the effect leaves dark. */
  readonly moments: readonly LightMoment[];
}

/** A round of an effect, ready to draw. */
export interface PreviewRound {
  readonly frames: number;
  readonly cycles: number;
  readonly lights: readonly PreviewLight[];
}

/** The moment between two samples of the round: the one before, the one after, and how far it is from the first. */
export interface Between {
  readonly at: number;
  readonly next: number;
  readonly part: number;
}

/** What the preview's clock goes by: the playback while the effect runs, or the effect's speed. */
export interface PreviewClock {
  readonly now: number;
  /** When the preview started, for an effect that does not run. */
  readonly startedAt: number;
  /** The effect's playback, and when it came. */
  readonly playback: { readonly running: boolean; readonly phase: number; readonly bpm: number } | undefined;
  readonly playbackAt: number;
  /** The effect's cycles a minute, and how many times it runs (0: for ever). */
  readonly bpm: number;
  readonly times: number;
  /** How fast what is shown runs against the effect (a layer alone at its share), and how much slower it is shown. */
  readonly factor: number;
  readonly slowedBy: number;
  /** Reduced motion: it stands still. */
  readonly still: boolean;
}

/**
 * The cycles of what the preview shows at a moment: while the effect runs (and is not shown slower), from its
 * playback on, held at the end of its last cycle once it has run its times, as its lights are; else at its speed
 * since the preview started. A layer alone at its share of them; nothing with reduced motion.
 */
export function cyclesAt(clock: PreviewClock): number {
  if (clock.still) return 0;
  const playback = clock.playback;
  if (playback?.running && clock.slowedBy === 1) {
    const ran = playback.phase + ((clock.now - clock.playbackAt) * playback.bpm) / 60000;
    return (clock.times > 0 ? Math.min(ran, clock.times - 1e-6) : ran) * clock.factor;
  }
  return ((clock.now - clock.startedAt) * clock.bpm * clock.factor * clock.slowedBy) / 60000;
}

/** The moment of a round so many cycles in: the sample before it, the one after, and how far between them. */
export function momentOfRound(round: Pick<PreviewRound, 'frames' | 'cycles'>, cycles: number): Between {
  const share = cycles / round.cycles;
  const exact = (share - Math.floor(share)) * round.frames;
  const at = Math.floor(exact) % round.frames;
  return { at, next: (at + 1) % round.frames, part: exact - Math.floor(exact) };
}

/** True when two moments look the same: the same samples, as far between them (which is nothing for one sample). */
export function sameMoment(a: Between, b: Between): boolean {
  return a.at === b.at && a.next === b.next && (a.at === a.next || a.part === b.part);
}

/** The round as the lights of the plan look in it. */
export function roundOf(preview: EffectLightsPreview, plan: StagePlan): PreviewRound {
  const frames = Math.max(1, preview.frames);
  const used = new Set(preview.channels);
  const last = Math.max(0, ...preview.channels, ...plan.lights.map((light) => light.address + light.channels.length));
  // what goes out at each moment, every channel from 1 at its place (0 where the effect gives nothing)
  const outputs = Array.from({ length: frames }, (_, frame) => {
    const output = new Array<number>(last).fill(0);
    const values = preview.values[frame] ?? [];
    preview.channels.forEach((channel, index) => (output[channel - 1] = values[index] ?? 0));
    return output;
  });
  const dark = new Array<number>(last).fill(0);
  const heads = preview.heads ?? [];
  const lights = plan.lights.map((light): PreviewLight => {
    const type = typeOf(plan, light);
    const inEffect = used.has(light.address);
    const head = heads.indexOf(light.id);
    const moments = inEffect
      ? outputs.map((output, frame) => {
          const moment = momentOf(light, type, output);
          // where it points to 16 bits, as the desk program works it out: the map draws the shape, not 8-bit steps
          const aim = head >= 0 ? preview.aims?.[frame] : undefined;
          return aim && moment.aim ? { ...moment, aim: { x: (aim[2 * head] ?? 0) / 65535, y: (aim[2 * head + 1] ?? 0) / 65535 } } : moment;
        })
      : [momentOf(light, type, dark)];
    return { light, inEffect, moments };
  });
  return { frames, cycles: Math.max(1, preview.cycles || 1), lights };
}

function momentOf(light: StageLight, type: FixtureType | undefined, output: readonly number[]): LightMoment {
  const look = lookOf(
    light,
    output,
    type ? { color: wheelColorOf(light, type, output), dark: shutterClosed(light, type, output) } : {},
  );
  const axes = panTiltOf(light, type);
  return {
    cells: look.cells.map((cell) => ({
      lens: triple(cell.lens),
      glow: triple(cell.glow),
      brightness: cell.brightness,
    })),
    beam: beamWayOf(light, type, output),
    aim: axes ? positionOf(axes, output) : null,
  };
}

// "255 128 0" as three numbers.
function triple(rgb: string): [number, number, number] {
  const [red = 0, green = 0, blue = 0] = rgb.split(' ').map(Number);
  return [red, green, blue];
}

/** A light at the moment: between its two samples. */
export function momentAt(light: PreviewLight, when: Between): LightMoment {
  const from = light.moments[when.at] ?? light.moments[0];
  const to = light.moments[when.next] ?? from;
  if (!from || from === to || when.part === 0) return from;
  const mix = (a: number, b: number) => a + (b - a) * when.part;
  const mix3 = (a: readonly number[], b: readonly number[]): [number, number, number] => [
    mix(a[0], b[0]),
    mix(a[1], b[1]),
    mix(a[2], b[2]),
  ];
  return {
    cells: from.cells.map((cell, index) => {
      const other = to.cells[index] ?? cell;
      return {
        lens: mix3(cell.lens, other.lens),
        glow: mix3(cell.glow, other.glow),
        brightness: mix(cell.brightness, other.brightness),
      };
    }),
    beam:
      from.beam && to.beam
        ? { turn: mix(from.beam.turn, to.beam.turn), length: mix(from.beam.length, to.beam.length) }
        : from.beam,
    aim: from.aim && to.aim ? { x: mix(from.aim.x, to.aim.x), y: mix(from.aim.y, to.aim.y) } : from.aim,
  };
}

/** The colors of the drawing: the stage plan's. */
const PLAN = '#08090b';
const STAGE = '#13161b';
const STAGE_EDGE = '#3a414c';
const FRONT_EDGE = '#6b7482';
const BODY = '#1e2228';
const BODY_EDGE = '#5d6571';
const NAME = '#d3d8df';
const NAME_DIM = '#8b93a1';

/** Room around the lights in the preview, in squares: more for heads, whose beams reach 3 squares out. */
const ROOM = 1.5;
const BEAM_ROOM = 3.2;
/** The least of the plan the preview shows, in squares: two lights side by side are not drawn huge. */
const LEAST_WIDTH = 8;
const LEAST_DEPTH = 5;

/**
 * The part of the plan the preview shows, in squares from the left and the back edge of the stage: the lights on
 * the plan and the room around them (the whole stage and its room while no light has a place), at least 8 squares
 * by 5, and never more than the plan.
 */
export function shownPart(round: PreviewRound, plan: StagePlan): { left: number; top: number; width: number; depth: number } {
  const whole = {
    left: -STAGE_SIDE_ROOM,
    top: -STAGE_BACK_ROOM,
    width: plan.width + 2 * STAGE_SIDE_ROOM,
    depth: plan.depth + STAGE_BACK_ROOM + STAGE_FRONT_ROOM,
  };
  const places = round.lights.flatMap((light) => {
    const room = light.moments[0]?.beam ? BEAM_ROOM : ROOM;
    return light.light.places.map((place) => ({ place, room: room + Math.max(place.width, place.depth) / 2 }));
  });
  if (places.length === 0) return whole;
  let left = Math.min(...places.map(({ place, room }) => place.x - room));
  let right = Math.max(...places.map(({ place, room }) => place.x + room));
  let top = Math.min(...places.map(({ place, room }) => place.y - room));
  let bottom = Math.max(...places.map(({ place, room }) => place.y + room + 0.6)); // the names under the lights
  // at least a little of the plan, around the middle of the lights
  const grow = (low: number, high: number, least: number): [number, number] => {
    const more = Math.max(0, least - (high - low)) / 2;
    return [low - more, high + more];
  };
  [left, right] = grow(left, right, LEAST_WIDTH);
  [top, bottom] = grow(top, bottom, LEAST_DEPTH);
  // never past the plan
  left = Math.max(whole.left, left);
  top = Math.max(whole.top, top);
  right = Math.min(whole.left + whole.width, right);
  bottom = Math.min(whole.top + whole.depth, bottom);
  return { left, top, width: Math.max(1, right - left), depth: Math.max(1, bottom - top) };
}

/**
 * The plan with its lights at the moment, as the Stage view draws it: the stage and the room around it, each
 * place of each light with its glow, its lenses and, for a head, its beam (dashed while it gives no light). It
 * shows the part of the plan where the lights are (shownPart). The lights of the effect have an edge in the effect
 * color; the rest stay dark.
 */
export function drawPlan(
  paint: CanvasRenderingContext2D,
  round: PreviewRound,
  plan: StagePlan,
  when: Between,
  width: number,
  height: number,
  ratio: number,
  effectColor: string,
): void {
  paint.fillStyle = PLAN;
  paint.fillRect(0, 0, width, height);
  const part = shownPart(round, plan);
  const square = Math.min(width / part.width, height / part.depth);
  const left = (width - part.width * square) / 2;
  const top = (height - part.depth * square) / 2;
  const x = (squares: number) => left + (squares - part.left) * square;
  const y = (squares: number) => top + (squares - part.top) * square;

  // the stage, its front edge brighter
  paint.fillStyle = STAGE;
  paint.fillRect(x(0), y(0), plan.width * square, plan.depth * square);
  paint.strokeStyle = STAGE_EDGE;
  paint.lineWidth = ratio;
  paint.strokeRect(x(0), y(0), plan.width * square, plan.depth * square);
  paint.strokeStyle = FRONT_EDGE;
  paint.lineWidth = 2 * ratio;
  paint.beginPath();
  paint.moveTo(x(0), y(plan.depth));
  paint.lineTo(x(plan.width), y(plan.depth));
  paint.stroke();

  const moments = round.lights.map((light) => momentAt(light, when));
  // the beams under everything, then the glows (added up where they meet, as light is), then the bodies
  round.lights.forEach((light, index) => {
    const beam = moments[index].beam;
    if (!beam) return;
    const lit = moments[index].cells.some((cell) => cell.brightness > 0.01);
    for (const place of light.light.places)
      drawBeam(paint, x(place.x), y(place.y), beam, square, ratio, lit ? brightest(moments[index]) : null);
  });
  paint.globalCompositeOperation = 'screen';
  round.lights.forEach((light, index) => {
    for (const place of light.light.places) drawGlows(paint, x(place.x), y(place.y), place, moments[index], square);
  });
  paint.globalCompositeOperation = 'source-over';
  round.lights.forEach((light, index) => {
    for (const place of light.light.places)
      drawBody(paint, x(place.x), y(place.y), place, moments[index], square, ratio, light.inEffect ? effectColor : null);
  });

  // the names under the lights, where the plan is big enough to read them
  if (square >= 14 * ratio) {
    paint.font = `${Math.round(Math.min(12, square / ratio / 2.6)) * ratio}px system-ui, sans-serif`;
    paint.textAlign = 'center';
    paint.textBaseline = 'top';
    round.lights.forEach((light) => {
      if (!light.light.name) return;
      paint.fillStyle = light.inEffect ? NAME : NAME_DIM;
      for (const place of light.light.places) {
        const turn = (place.angle * Math.PI) / 180;
        const half = (Math.abs(Math.sin(turn)) * place.width + Math.abs(Math.cos(turn)) * place.depth) / 2;
        paint.fillText(light.light.name, x(place.x), y(place.y) + (half + 0.12) * square, 3 * square);
      }
    });
  }
}

// The glow color of the brightest cell, for a beam.
function brightest(moment: LightMoment): readonly [number, number, number] {
  return moment.cells.reduce((best, cell) => (cell.brightness > best.brightness ? cell : best), moment.cells[0])?.glow ?? [160, 168, 180];
}

function drawBeam(
  paint: CanvasRenderingContext2D,
  x: number,
  y: number,
  beam: { turn: number; length: number },
  square: number,
  ratio: number,
  color: readonly [number, number, number] | null,
): void {
  const [red, green, blue] = color ?? [160, 168, 180];
  const length = beam.length * square;
  paint.save();
  paint.translate(x, y);
  paint.rotate((beam.turn * Math.PI) / 180);
  paint.lineWidth = Math.max(2 * ratio, square * 0.06);
  paint.lineCap = 'round';
  if (color) {
    const fade = paint.createLinearGradient(0, 0, length, 0);
    fade.addColorStop(0, `rgb(${red} ${green} ${blue} / 0.9)`);
    fade.addColorStop(1, `rgb(${red} ${green} ${blue} / 0.15)`);
    paint.strokeStyle = fade;
  } else {
    // dashed while it gives no light, so that a movement shows also then
    paint.strokeStyle = `rgb(${red} ${green} ${blue} / 0.75)`;
    paint.setLineDash([4 * ratio, 4 * ratio]);
  }
  paint.beginPath();
  paint.moveTo(0, 0);
  paint.lineTo(length, 0);
  paint.stroke();
  paint.restore();
}

// Where each cell of a place is, along its longer side, in squares from its middle before it is turned.
function cellsOf(place: { width: number; depth: number }, count: number): { x: number; y: number; width: number; depth: number }[] {
  const vertical = place.depth > place.width;
  const long = vertical ? place.depth : place.width;
  return Array.from({ length: count }, (_, index) => {
    const along = ((index + 0.5) / count - 0.5) * long;
    return vertical
      ? { x: 0, y: along, width: place.width, depth: long / count }
      : { x: along, y: 0, width: long / count, depth: place.depth };
  });
}

function drawGlows(
  paint: CanvasRenderingContext2D,
  x: number,
  y: number,
  place: { width: number; depth: number; angle: number },
  moment: LightMoment,
  square: number,
): void {
  const cells = cellsOf(place, moment.cells.length);
  paint.save();
  paint.translate(x, y);
  paint.rotate((place.angle * Math.PI) / 180);
  moment.cells.forEach((cell, index) => {
    if (cell.brightness <= 0.01) return;
    const at = cells[index];
    const [red, green, blue] = cell.glow;
    paint.save();
    paint.translate(at.x * square, at.y * square);
    paint.scale(((at.width + 2) * square) / 2, ((at.depth + 2) * square) / 2);
    const glow = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, `rgb(${red} ${green} ${blue} / ${0.5 * cell.brightness})`);
    glow.addColorStop(0.55, `rgb(${red} ${green} ${blue} / ${0.16 * cell.brightness})`);
    glow.addColorStop(1, `rgb(${red} ${green} ${blue} / 0)`);
    paint.fillStyle = glow;
    paint.beginPath();
    paint.arc(0, 0, 1, 0, Math.PI * 2);
    paint.fill();
    paint.restore();
  });
  paint.restore();
}

function drawBody(
  paint: CanvasRenderingContext2D,
  x: number,
  y: number,
  place: { width: number; depth: number; angle: number; shape: string },
  moment: LightMoment,
  square: number,
  ratio: number,
  edge: string | null,
): void {
  const round = place.shape !== 'square';
  const inset = round ? 0.12 : 0.08;
  const width = Math.max(0.3, place.width - inset) * square;
  const depth = Math.max(0.3, place.depth - inset) * square;
  paint.save();
  paint.translate(x, y);
  paint.rotate((place.angle * Math.PI) / 180);
  shape(paint, width, depth, round, square * 0.08);
  paint.fillStyle = BODY;
  paint.fill();

  // the lenses, side by side along the longer side, inside the body
  const pad = square * (round ? 0.1 : 0.05);
  const cells = cellsOf({ width: width / square, depth: depth / square }, Math.max(1, moment.cells.length));
  moment.cells.forEach((cell, index) => {
    const at = cells[index];
    const [red, green, blue] = cell.lens;
    paint.save();
    paint.translate(at.x * square, at.y * square);
    shape(paint, Math.max(1, at.width * square - 2 * pad), Math.max(1, at.depth * square - 2 * pad), round, square * 0.04);
    paint.fillStyle = `rgb(${red} ${green} ${blue})`;
    paint.fill();
    paint.restore();
  });

  shape(paint, width, depth, round, square * 0.08);
  paint.strokeStyle = edge ?? BODY_EDGE;
  paint.lineWidth = (edge ? 1.6 : 1) * ratio;
  paint.stroke();
  paint.restore();
}

// An ellipse or a rounded oblong around the middle.
function shape(paint: CanvasRenderingContext2D, width: number, depth: number, round: boolean, corner: number): void {
  paint.beginPath();
  if (round) paint.ellipse(0, 0, width / 2, depth / 2, 0, 0, Math.PI * 2);
  else if (paint.roundRect) paint.roundRect(-width / 2, -depth / 2, width, depth, corner);
  else paint.rect(-width / 2, -depth / 2, width, depth);
}

/** Where the square of the map is in its canvas: as big as fits, with a margin all round for the dots. */
export function mapSquare(width: number, height: number, margin: number): { left: number; top: number; side: number } {
  const side = Math.max(0, Math.min(width, height) - 2 * margin);
  return { left: (width - side) / 2, top: (height - side) / 2, side };
}

/**
 * The heads where they point, pan across and tilt down: the middle lines of the range, the path of each head
 * over the round, a dot where it is now, and the center of the movement chosen as a cross.
 */
export function drawMap(
  paint: CanvasRenderingContext2D,
  round: PreviewRound,
  when: Between,
  width: number,
  height: number,
  ratio: number,
  effectColor: string,
  center: { pan: number; tilt: number } | null,
): void {
  paint.fillStyle = '#0e1013';
  paint.fillRect(0, 0, width, height);
  const { left, top, side } = mapSquare(width, height, 8 * ratio);
  if (side <= 0) return;
  paint.fillStyle = '#15171b';
  paint.fillRect(left, top, side, side);
  paint.strokeStyle = '#363c46';
  paint.lineWidth = ratio;
  paint.strokeRect(left, top, side, side);
  // the middle of the range, across and down
  paint.strokeStyle = '#262b33';
  paint.beginPath();
  paint.moveTo(left + side / 2, top);
  paint.lineTo(left + side / 2, top + side);
  paint.moveTo(left, top + side / 2);
  paint.lineTo(left + side, top + side / 2);
  paint.stroke();
  paint.fillStyle = '#8b93a1';
  paint.font = `${11 * ratio}px system-ui, sans-serif`;
  paint.textBaseline = 'bottom';
  paint.textAlign = 'right';
  paint.fillText('PAN', left + side - 4 * ratio, top + side - 3 * ratio);
  paint.textBaseline = 'top';
  paint.textAlign = 'left';
  paint.fillText('TILT', left + 4 * ratio, top + 3 * ratio);

  if (center) {
    const cx = left + center.pan * side;
    const cy = top + center.tilt * side;
    const arm = 9 * ratio;
    paint.strokeStyle = '#d9dde3';
    paint.lineWidth = 1.5 * ratio;
    paint.beginPath();
    paint.moveTo(cx - arm, cy);
    paint.lineTo(cx + arm, cy);
    paint.moveTo(cx, cy - arm);
    paint.lineTo(cx, cy + arm);
    paint.stroke();
  }

  const heads = round.lights.filter((light) => light.inEffect && light.moments[0]?.aim);
  paint.lineWidth = ratio;
  paint.strokeStyle = `${effectColor}66`;
  for (const head of heads) {
    paint.beginPath();
    head.moments.forEach((moment, frame) => {
      const aim = moment.aim!;
      if (frame === 0) paint.moveTo(left + aim.x * side, top + aim.y * side);
      else paint.lineTo(left + aim.x * side, top + aim.y * side);
    });
    paint.closePath();
    paint.stroke();
  }
  paint.fillStyle = effectColor;
  for (const head of heads) {
    const aim = momentAt(head, when).aim!;
    paint.beginPath();
    paint.arc(left + aim.x * side, top + aim.y * side, 5 * ratio, 0, Math.PI * 2);
    paint.fill();
  }
}
