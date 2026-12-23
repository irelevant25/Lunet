import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DEFAULT_SETTINGS, DeskSettings, MAX_STAGE_HANDLES, MIN_STAGE_HANDLES } from '../../desk/desk-settings';
import { SQUARE_METERS, StageLight, StagePlace, StagePlan, Truss } from '../../desk/desk-types';
import { typeOf } from '../../fixtures/fixtures';
import { PlaceRef, withPlace } from '../stage-lights';
import { CameraView, DEG, Orbit, Vec3, cameraOf, clamp, lerp, m4Point, raySphere, rayVsSegment, vAdd, vDot, vLen, vMul, vNorm, vSub } from '../three-d/math3d';
import { StageRenderer } from '../three-d/renderer3d';
import {
  alongAxis,
  keptHeight,
  movedAlong,
  movedBy,
  onLevel,
  onPlane,
  ringPoints,
  slidAlong,
  slidUpTruss,
  tiltedBy,
  trussName,
  turnedBy,
  withTruss,
} from '../three-d/rig-edit';
import { LiveLight, deckOf, facingOf, formIn3d, hangOf, heightOf, planOf, tiltOf } from '../three-d/rig3d';
import { lightOfDragType } from '../stage-panel/stage-panel';
import { LightPick, Scene, framingOf, keyOf, sceneBaseOf, sceneOf } from '../three-d/scene3d';

/** The ready views of the 3D view. */
export type View3d = 'three-quarter' | 'front' | 'top' | 'side';

/** A light chosen in the 3D view (none: a click beside the lights), alone or added to those chosen (Ctrl, ⌘). */
export interface Picked3d {
  readonly at: PlaceRef | null;
  readonly add: boolean;
}

const VIEWS: readonly { readonly name: View3d; readonly label: string; readonly title: string }[] = [
  { name: 'three-quarter', label: '3/4', title: 'From the front, a little from the side and from above' },
  { name: 'front', label: 'Front', title: 'From the audience' },
  { name: 'top', label: 'Top', title: 'From above, as the plan' },
  { name: 'side', label: 'Side', title: 'From the right of the stage' },
];

/** How far a pointer goes before a press turns the view (or draws a frame) instead of choosing, in pixels. */
const DRAG_PIXELS = 4;

/** How much light the room has with Ambient on: enough to see the rig, the deck and the walls, while the beams still show. */
const AMBIENT_ON = 0.3;

/** How near a handle the pointer must be to take it, in pixels. */
const HANDLE_PIXELS = 7;

/** How long the camera takes from one ready view to another, in milliseconds (at once when less motion is asked for). */
const VIEW_MS = 450;

/**
 * The handles of what Edit has chosen, a place of a light alone or a truss: a level ring that turns it (a drag across),
 * an upright ring that points a fixed light up or down (a drag up or down), arrows in red, green and blue that move it
 * only across the stage, up and down, or toward the audience, and a square in its middle that moves it freely.
 */
type Handle = 'angle' | 'tilt' | 'x' | 'y' | 'z' | 'free';

/** What a press does as it moves: turns or moves the view, draws a frame, or changes the rig in Edit. */
type PressKind = 'turn' | 'move' | 'frame' | 'light' | 'truss' | Handle;

/** A handle as it is drawn: its line in 3D (a ring, an arrow from near the middle to its tip), its color. */
interface HandleShape {
  readonly kind: Handle;
  readonly points: readonly Vec3[];
  /** For an arrow: its tip, where its head is drawn, and its direction. */
  readonly tip?: Vec3;
  readonly axis?: Vec3;
  readonly color: string;
}

/** The colors of the handles: the axes as most 3D programs have them, the rings in the plan's amber and the tilt's teal. */
const HANDLE_COLORS = { x: '#ff5a5a', y: '#5ee06a', z: '#5a9bff', angle: '#ffb020', tilt: '#4fd1c5', free: '#e6e9ee' } as const;

/** The axes the arrows move along: across the stage, up, toward the audience. */
const AXES: Readonly<Record<'x' | 'y' | 'z', Vec3>> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

interface Press {
  readonly id: number;
  readonly kind: PressKind;
  readonly x0: number;
  readonly y0: number;
  x: number;
  y: number;
  moved: boolean;
  readonly add: boolean;
  /** For a change of the rig: the plan as it was, the place or truss it changes, and the point in 3D it started at. */
  readonly plan?: StagePlan;
  readonly ref?: PlaceRef;
  readonly truss?: number;
  readonly from?: Vec3 | null;
  /** For a handle: whether it changes a place of a light or a truss; for an arrow its axis, and how far along it the press began. */
  readonly target?: 'light' | 'truss';
  readonly axis?: Vec3;
  readonly start?: number;
  /** The handle the press took, lit while it is dragged. */
  readonly lit?: Handle;
}

/**
 * The 3D view of the Stage view: the stage with its deck and the wall behind it, the trusses and the lights of the plan
 * at their heights, each in the light its channels give it now (after the master), their beams in the haze, their light
 * on the floor and the wall. A drag turns the view, a right drag (or Alt and a drag) moves it, the wheel zooms; a click
 * chooses a light, Ctrl (⌘) and a click adds it or takes it out, Shift and a drag draws a frame; a double click puts
 * its faders to full or back to zero, as on the plan. One finger turns the view on a touch screen, two move and zoom it.
 * Lights that flash in an effect show at most 3 flashes a second, as on the plan (the looks come from the Stage view).
 *
 * In Edit a chosen light is dragged to move it (along its truss, when it is on one), and has handles: a level ring that
 * turns it (a drag across), an upright ring that points a fixed light up or down (a drag up or down), arrows in red,
 * green and blue that move it only across, up and down, or toward the audience (off its truss too: it stays fixed to it,
 * as on an arm), and a square in its middle that moves it as a drag of it does. A truss is chosen by a click and has a
 * ring and the arrows too; a drag of it moves it, its lights with it. The handle under the pointer lights up, and the
 * pointer shows its way; the slider Handles makes them all bigger or smaller. What a drag changes shows at once and goes
 * to the desk when it is let go, as one step of Undo. A double click on a light puts its faders up or down in Edit too.
 */
@Component({
  host: { '[class.editing]': 'editing()' },
  selector: 'lm-stage-3d',
  styleUrl: './stage-3d.css',
  templateUrl: './stage-3d.html',
})
export class Stage3d {
  readonly plan = input.required<StagePlan>();
  /** The light that goes out of each light now, by its id. */
  readonly live = input.required<ReadonlyMap<number, LiveLight>>();
  /** The places chosen now, outlined in amber. */
  readonly chosen = input<readonly PlaceRef[]>([]);
  readonly editing = input(false);
  /** The truss chosen in Edit, by its id; null for none. */
  readonly truss = input<number | null>(null);

  readonly picked = output<Picked3d>();
  readonly framed = output<{ readonly places: readonly PlaceRef[]; readonly add: boolean }>();
  readonly doubled = output<StageLight>();
  /** A truss chosen by a click in Edit (null: none). */
  readonly trussPicked = output<number | null>();
  /** The plan as a drag in Edit left it: the desk keeps it. */
  readonly edited = output<StagePlan>();
  /** A light of the panel's list dropped in Edit: where on the plan (squares), and the truss it was dropped on. */
  readonly dropped = output<{ readonly id: number; readonly x: number; readonly y: number; readonly truss: number | null }>();

  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly glCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('gl');
  private readonly overlayCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');

  private readonly settings = inject(DeskSettings);
  protected readonly views = VIEWS;
  /** How big the handles of Edit are: 1 as they were at first, more for bigger; this device keeps it. */
  protected readonly handleSize = this.settings.stageHandles;
  protected readonly minHandles = MIN_STAGE_HANDLES;
  protected readonly maxHandles = MAX_STAGE_HANDLES;
  /** The ready view the camera stands at; null once it was turned by hand. */
  protected readonly view = signal<View3d | null>('three-quarter');
  /** True to draw the beams in the haze. */
  protected readonly beams = signal(true);
  /** A soft light over the whole room, to see the rig in the dark: this device keeps it (the owner's wish, 2026-12-23). */
  protected readonly ambient = this.settings.stageAmbient;
  /** True when this browser cannot draw 3D (no WebGL); `lost` when the drawing stopped (the graphics card was reset). */
  protected readonly failed = signal(false);
  protected readonly lost = signal(false);

  /** The plan as a drag in Edit has it, until it is let go; null while nothing is dragged. */
  private readonly draft = signal<StagePlan | null>(null);
  private readonly shown = computed(() => this.draft() ?? this.plan());
  // the room, the trusses and the stands are kept while only the light changes, 30 times a second
  private readonly sceneBase = computed(() => sceneBaseOf(this.shown()));
  private readonly scene = computed(() => sceneOf(this.shown(), this.live(), this.sceneBase()));
  private readonly chosenKeys = computed(() => new Set(this.chosen().map(keyOf)));

  /** What screen readers hear of the view. */
  protected readonly label = computed(() => {
    const count = this.plan().lights.reduce((sum, light) => sum + light.places.length, 0);
    const chosen = this.chosen().length;
    return (
      `3D view of the stage with ${count === 1 ? '1 light' : `${count} lights`}` +
      (chosen > 0 ? `, ${chosen} chosen` : '') +
      ': drag to turn it, right drag to move it, the wheel or + and − to zoom; click a light to choose it, double click it for all its faders up or down.' +
      (this.editing() ? ' In Edit a chosen light is dragged to move it; the panel has its height and the rest.' : '') +
      ' The arrow keys turn the view too. The 2D plan chooses lights with the keyboard.'
    );
  });

  private renderer: StageRenderer | null = null;
  private cam: Orbit = { target: [0, 1.5, 0], dist: 14, yaw: 0.62, pitch: 0.42, fov: 45 };
  private camera: CameraView | null = null;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private frameRequest = 0;
  private readonly hover = signal<string | null>(null);
  /** The handle under the pointer in Edit, lit; null for none. */
  private readonly hoverHandle = signal<Handle | null>(null);
  private flight: { from: Orbit; to: Orbit; start: number } | null = null;
  private readonly reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly started = performance.now();

  private press: Press | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; x: number; y: number } | null = null;
  private frameBox: { left: number; top: number; right: number; bottom: number } | null = null;

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      this.start();
      if (typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => this.resize());
      watch.observe(this.surface().nativeElement);
      destroy.onDestroy(() => watch.disconnect());
    });
    destroy.onDestroy(() => {
      if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
      if (this.puffs) clearTimeout(this.puffs);
      this.renderer?.dispose();
      this.renderer = null;
    });
    // anything new on the stage, in the light, in the choice: drawn again
    effect(() => {
      this.scene();
      this.chosenKeys();
      this.editing();
      this.truss();
      this.beams();
      this.ambient();
      this.hover();
      this.hoverHandle();
      this.handleSize();
      this.draw();
    });
  }

  // The GL and its renderer, the camera at the first view.
  private start(): void {
    const canvas = this.glCanvas().nativeElement;
    let gl: WebGLRenderingContext | null;
    try {
      gl = (canvas.getContext('webgl', { antialias: true, alpha: false }) ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) {
      this.failed.set(true);
      return;
    }
    try {
      this.renderer = new StageRenderer(gl);
    } catch (error) {
      console.error('stage 3D:', error);
      this.failed.set(true);
      return;
    }
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.renderer = null;
      this.lost.set(true);
    });
    // the browser gives the drawing back (the graphics card is ready again): the view is built anew on it, where it
    // only said to press 2D and then 3D
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        this.renderer = new StageRenderer(gl);
        this.lost.set(false);
        this.draw();
      } catch (error) {
        console.error('stage 3D:', error);
      }
    });
    // the view's size first, so that the first camera fits it
    this.resize();
    this.cam = this.orbitOf('three-quarter');
    this.draw();
  }

  private resize(): void {
    const box = this.surface().nativeElement.getBoundingClientRect();
    // one pixel for one on a phone or a tablet (the mobile layout): each pixel is lit by up to 24 lights, and two or three
    // pixels of the screen for one cost four to nine times the work, for little more to see on a small screen
    const mobile = document.documentElement.classList.contains('mobile');
    this.ratio = mobile ? 1 : Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(1, box.width);
    this.height = Math.max(1, box.height);
    const w = Math.round(this.width * this.ratio);
    const h = Math.round(this.height * this.ratio);
    for (const canvas of [this.glCanvas().nativeElement, this.overlayCanvas().nativeElement]) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }
    this.draw();
  }

  /** Asks for the view to be drawn at the next frame. */
  private draw(): void {
    if (this.frameRequest || !this.renderer) return;
    this.frameRequest = requestAnimationFrame((now) => this.paint(now));
  }

  private paint(now: number): void {
    this.frameRequest = 0;
    const renderer = this.renderer;
    if (!renderer || !this.width) return;
    let again = false;
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / VIEW_MS);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.cam = blend(this.flight.from, this.flight.to, ease);
      if (t >= 1) this.flight = null;
      else again = true;
    }
    const scene = this.scene();
    this.camera = cameraOf(this.cam, this.width / this.height);
    const moving = !this.reduced && this.beams() && scene.hazers.some((hazer) => hazer.level > 0.01);
    renderer.draw(scene, this.camera, Math.round(this.width * this.ratio), Math.round(this.height * this.ratio), {
      chosen: this.chosenKeys(),
      hover: this.hover(),
      truss: this.editing() ? this.truss() : null,
      ambient: this.ambient() ? AMBIENT_ON : this.editing() ? 0.11 : 0.04,
      grid: this.editing() || this.view() === 'top' ? 1 : 0.45,
      beams: this.beams(),
      time: moving ? (now - this.started) / 1000 : 0,
    });
    this.paintOverlay(scene, this.camera);
    if (again) this.draw();
    else if (moving && !this.puffs) {
      // a hazer that blows: drawn again 30 times a second, not as often as the screen can
      this.puffs = setTimeout(() => {
        this.puffs = 0;
        this.draw();
      }, 33);
    }
  }

  private puffs: ReturnType<typeof setTimeout> | 0 = 0;

  // The names of the lights chosen and of the one under the pointer, the handles of Edit, and the frame being drawn.
  private paintOverlay(scene: Scene, camera: CameraView): void {
    const canvas = this.overlayCanvas().nativeElement;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, this.width, this.height);
    const chosen = this.chosenKeys();
    const hover = this.hover();
    g.font = '600 12px "Roboto Condensed", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.lineJoin = 'round';
    const label = (text: string, at: Vec3, color: string): void => {
      const point = this.project(camera, at);
      if (!point) return;
      g.lineWidth = 3;
      g.strokeStyle = 'rgb(8 9 11 / 85%)';
      g.strokeText(text, point.x, point.y - 6);
      g.fillStyle = color;
      g.fillText(text, point.x, point.y - 6);
    };
    const named = new Set<number>();
    for (const pick of scene.picks) {
      const on = chosen.has(pick.key) || hover === pick.key;
      // a light at several places is named once, at the first of them that is chosen
      if (!on || !pick.light.name || named.has(pick.light.id)) continue;
      named.add(pick.light.id);
      label(pick.light.name, pick.top, chosen.has(pick.key) ? '#ffb020' : '#e6e9ee');
    }
    if (this.editing()) {
      const truss = scene.trusses.find((each) => each.frame.truss.id === this.truss());
      if (truss) label(trussName(truss.frame.truss), vAdd(truss.frame.b, [0, 0.35, 0]), '#ffb020');
      // the handle being dragged, else the one under the pointer: thicker, brighter, glowing
      const lit = this.press?.lit ?? this.hoverHandle();
      const size = this.handleSize();
      // lines no thinner than at the first size
      const weight = Math.max(1, size);
      for (const handle of this.handles(scene)) {
        const on = handle.kind === lit;
        g.strokeStyle = handle.color;
        g.fillStyle = handle.color;
        g.globalAlpha = on ? 1 : 0.75;
        g.shadowColor = handle.color;
        g.shadowBlur = on ? 10 : 0;
        g.lineWidth = (on ? 4 : 2) * weight;
        if (handle.kind === 'free') {
          const at = this.project(camera, handle.points[0]);
          const half = (on ? 7 : 5) * size;
          if (at) g.strokeRect(at.x - half, at.y - half, half * 2, half * 2);
          continue;
        }
        g.beginPath();
        let open = false;
        for (const point of handle.points) {
          const at = this.project(camera, point);
          if (!at) {
            open = false;
            continue;
          }
          if (open) g.lineTo(at.x, at.y);
          else g.moveTo(at.x, at.y);
          open = true;
        }
        g.stroke();
        if (handle.tip && handle.axis) {
          // the head of an arrow, along it as the view shows it
          const tip = this.project(camera, handle.tip);
          const back = this.project(camera, vSub(handle.tip, vMul(handle.axis, vLen(vSub(handle.tip, handle.points[0])) * 0.15)));
          if (tip && back) {
            const length = Math.hypot(tip.x - back.x, tip.y - back.y) || 1;
            const ux = (tip.x - back.x) / length;
            const uy = (tip.y - back.y) / length;
            const head = (on ? 12 : 9) * size;
            g.beginPath();
            g.moveTo(tip.x + ux * head * 0.6, tip.y + uy * head * 0.6);
            g.lineTo(tip.x - ux * head * 0.5 - uy * head * 0.45, tip.y - uy * head * 0.5 + ux * head * 0.45);
            g.lineTo(tip.x - ux * head * 0.5 + uy * head * 0.45, tip.y - uy * head * 0.5 - ux * head * 0.45);
            g.closePath();
            g.fill();
          }
        }
      }
      g.globalAlpha = 1;
      g.shadowBlur = 0;
    }
    const box = this.frameBox;
    if (box) {
      g.strokeStyle = '#ffb020';
      g.lineWidth = 1;
      g.setLineDash([4, 3]);
      g.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      g.setLineDash([]);
    }
  }

  // ---------------------------------------------------------------- the handles of a place chosen in Edit

  /** The place chosen alone in Edit, with its light and where the scene finds it; null for none. */
  private single(scene: Scene): { light: StageLight; place: StagePlace; ref: PlaceRef; pick: LightPick } | null {
    if (!this.editing()) return null;
    const chosen = this.chosen();
    if (chosen.length !== 1) return null;
    const ref = chosen[0];
    const light = this.shown().lights.find((each) => each.id === ref.id);
    const place = light?.places[ref.index];
    const pick = scene.picks.find((each) => each.key === keyOf(ref));
    return light && place && pick ? { light, place, ref, pick } : null;
  }

  /** The truss chosen in Edit while no light is chosen, with where its middle is in 3D; null for none. */
  private chosenTruss(scene: Scene): { truss: Truss; center: Vec3 } | null {
    if (!this.editing() || this.chosen().length > 0) return null;
    const frame = scene.trusses.find((each) => each.frame.truss.id === this.truss())?.frame;
    if (!frame) return null;
    // an upright truss turns and moves about the middle of its height
    const center = frame.truss.support === 'upright' ? vMul(vAdd(frame.a, frame.b), 0.5) : frame.center;
    return { truss: frame.truss, center };
  }

  /**
   * The handles of what Edit has chosen: a place of a light alone (its rings, the upright one only for a fixed light,
   * its arrows, its middle) or else the truss chosen (its ring, its arrows, the green one not for a truss on the floor,
   * its middle).
   */
  private handles(scene: Scene): HandleShape[] {
    const one = this.single(scene);
    const truss = one ? null : this.chosenTruss(scene);
    if (!one && !truss) return [];
    const center = one ? one.pick.center : truss!.center;
    // the same size on the screen however far it is: pixels at the distance of its middle, times the size of Handles
    const camera = this.camera;
    const pixel =
      ((camera ? (2 * vLen(vSub(center, camera.eye)) * Math.tan((this.cam.fov * DEG) / 2)) / Math.max(1, this.height) : 0.012) * this.handleSize());
    const ring = (one ? 46 : 58) * pixel;
    // the arrows start just outside the level ring, so that no handle lies over another
    const from = ring + 8 * pixel;
    const reach = ring + 52 * pixel;
    const shapes: HandleShape[] = [{ kind: 'angle', points: ringPoints(center, ring, null), color: HANDLE_COLORS.angle }];
    if (one) {
      const form = formIn3d(one.light, typeOf(this.shown(), one.light), one.place);
      if (form === 'par' || (form === 'bar' && hangOf(one.place) !== 'sideways')) {
        shapes.push({ kind: 'tilt', points: ringPoints(center, ring * 0.75, facingOf(one.place.angle)), color: HANDLE_COLORS.tilt });
      }
    }
    // an arrow that points at the viewer, or away (the height seen from above): a stub of a few pixels under the middle
    // square, which took its press and raised the light where the view does not show it; neither drawn nor taken
    const toward = camera ? vNorm(vSub(center, camera.eye)) : null;
    for (const kind of ['x', 'y', 'z'] as const) {
      if (kind === 'y' && truss?.truss.support === 'floor') continue;
      const axis = AXES[kind];
      if (toward && Math.abs(vDot(axis, toward)) > 0.94) continue;
      const tip = vAdd(center, vMul(axis, reach));
      shapes.push({ kind, points: [vAdd(center, vMul(axis, from)), tip], tip, axis, color: HANDLE_COLORS[kind] });
    }
    shapes.push({ kind: 'free', points: [center], color: HANDLE_COLORS.free });
    return shapes;
  }

  /** The handle under a point of the view, and the way the pointer goes along it there; null for none. */
  private handleAt(x: number, y: number): { kind: Handle; cursor: string } | null {
    const camera = this.camera;
    if (!camera) return null;
    let best: { kind: Handle; cursor: string } | null = null;
    // bigger handles are easier to take, never harder than at the first size
    const reach = Math.max(1, this.handleSize());
    let nearest = HANDLE_PIXELS * reach;
    const shapes = this.handles(this.scene());

    // the middle square wins inside its own area, whatever passes under it
    const middle = shapes.find((handle) => handle.kind === 'free');
    const atMiddle = middle ? this.project(camera, middle.points[0]) : null;
    if (atMiddle && Math.max(Math.abs(x - atMiddle.x), Math.abs(y - atMiddle.y)) <= 9 * reach) return { kind: 'free', cursor: 'move' };

    for (const handle of shapes) {
      if (handle.kind === 'free') {
        const at = this.project(camera, handle.points[0]);
        const distance = at ? Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) : Infinity;
        if (distance <= 9 * reach && distance <= nearest) {
          nearest = distance;
          best = { kind: 'free', cursor: 'move' };
        }
        continue;
      }
      let before: { x: number; y: number } | null = null;
      for (const point of handle.points) {
        const at = this.project(camera, point);
        if (at && before) {
          const distance = toSegment(x, y, before, at);
          if (distance < nearest) {
            nearest = distance;
            // the rings: a drag across turns, a drag up or down points; an arrow: the pointer's arrows along it
            const cursor = handle.kind === 'angle' ? 'ew-resize' : handle.kind === 'tilt' ? 'ns-resize' : resizeCursor(at.x - before.x, at.y - before.y);
            best = { kind: handle.kind, cursor };
          }
        }
        before = at;
      }
    }
    return best;
  }

  /** Where a point in 3D is in the view, in pixels from its top left corner; null when it is behind the camera. */
  private project(camera: CameraView, p: Vec3): { x: number; y: number } | null {
    const m = camera.vp;
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.01) return null;
    const ndc = m4Point(m, p);
    return { x: ((ndc[0] + 1) / 2) * this.width, y: ((1 - ndc[1]) / 2) * this.height };
  }

  /** The ray through a point of the view (pixels): where it starts and where it goes. */
  private rayAt(x: number, y: number): { o: Vec3; d: Vec3 } | null {
    const camera = this.camera;
    if (!camera) return null;
    const nx = (x / this.width) * 2 - 1;
    const ny = 1 - (y / this.height) * 2;
    const near = m4Point(camera.inv, [nx, ny, -1]);
    const far = m4Point(camera.inv, [nx, ny, 1]);
    return { o: near, d: vNorm(vSub(far, near)) };
  }

  /** The place of a light under a point of the view; null for none. */
  private pickAt(x: number, y: number): { pick: LightPick; t: number } | null {
    const ray = this.rayAt(x, y);
    if (!ray) return null;
    let best: { pick: LightPick; t: number } | null = null;
    for (const pick of this.scene().picks) {
      let t: number | null;
      if (pick.a && pick.b) {
        const hit = rayVsSegment(ray.o, ray.d, pick.a, pick.b);
        t = hit.dist <= pick.radius ? hit.t : null;
      } else t = raySphere(ray.o, ray.d, pick.center, pick.radius);
      if (t !== null && (!best || t < best.t)) best = { pick, t };
    }
    return best;
  }

  /** The truss under a point of the view, and how far along the ray; null for none. */
  private trussAt(x: number, y: number): { id: number; t: number } | null {
    const ray = this.rayAt(x, y);
    if (!ray) return null;
    let best: { id: number; t: number } | null = null;
    for (const { frame } of this.scene().trusses) {
      const hit = rayVsSegment(ray.o, ray.d, frame.a, frame.b);
      if (hit.dist <= 0.25 && (!best || hit.t < best.t)) best = { id: frame.truss.id, t: hit.t };
    }
    return best;
  }

  // ---------------------------------------------------------------- the camera

  /** The camera of a ready view, standing back far enough to see the whole plan. */
  private orbitOf(view: View3d): Orbit {
    const plan = this.plan();
    const { target, width, depth, tall } = framingOf(plan);
    const fov = 45;
    const aspect = this.width > 0 && this.height > 0 ? this.width / this.height : 16 / 9;
    // far enough back that what it sees fits across the view and up and down it
    const half = Math.tan((fov * DEG) / 2);
    const fit = (across: number, up: number) => Math.max(across / 2 / (half * aspect), up / 2 / half) * 1.1;
    switch (view) {
      case 'front':
        return { target, dist: fit(width, tall), yaw: 0, pitch: 0.16, fov };
      case 'top':
        return { target: [0, deckOf(plan), 0.5], dist: fit(width, depth), yaw: 0, pitch: 1.53, fov };
      case 'side':
        return { target, dist: fit(depth, tall), yaw: Math.PI / 2, pitch: 0.16, fov };
      default:
        return { target, dist: fit(Math.hypot(width, depth) * 0.8, tall + depth * 0.3), yaw: 0.62, pitch: 0.42, fov };
    }
  }

  protected setView(view: View3d): void {
    this.view.set(view);
    this.fly(this.orbitOf(view));
  }

  private fly(to: Orbit): void {
    if (this.reduced) {
      this.cam = to;
      this.flight = null;
    } else this.flight = { from: { ...this.cam }, to, start: performance.now() };
    this.draw();
  }

  /** The slider Handles: how big the handles of Edit are. */
  protected setHandleSize(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) this.settings.setStageHandles(value);
  }

  /** A double click on Handles: their usual size. */
  /** Ambient on or off: a soft light over the whole room, kept for this device. */
  protected switchAmbient(): void {
    this.settings.setStageAmbient(!this.ambient());
  }

  protected resetHandleSize(): void {
    this.settings.setStageHandles(DEFAULT_SETTINGS.stageHandles);
  }

  protected zoomBy(factor: number): void {
    this.flight = null;
    this.cam = { ...this.cam, dist: clamp(this.cam.dist * factor, 1.5, 80) };
    this.draw();
  }

  private turnView(dx: number, dy: number): void {
    this.flight = null;
    this.view.set(null);
    this.cam = { ...this.cam, yaw: this.cam.yaw - dx * 0.008, pitch: clamp(this.cam.pitch + dy * 0.006, -0.05, 1.55) };
    this.draw();
  }

  private moveView(dx: number, dy: number): void {
    const camera = this.camera;
    if (!camera) return;
    this.flight = null;
    this.view.set(null);
    const scale = (2 * this.cam.dist * Math.tan((this.cam.fov * DEG) / 2)) / Math.max(1, this.height);
    const shift = vAdd(vMul(camera.r, -dx * scale), vMul(camera.u, dy * scale));
    this.cam = { ...this.cam, target: vAdd(this.cam.target, shift) };
    this.draw();
  }

  // ---------------------------------------------------------------- the pointer, the wheel and the keys

  protected onDown(event: PointerEvent): void {
    const canvas = event.currentTarget as HTMLCanvasElement;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(event.pointerId);
    const { x, y } = this.local(event);
    if (event.pointerType === 'touch') {
      this.touches.set(event.pointerId, { x, y });
      if (this.touches.size === 2) {
        const [a, b] = [...this.touches.values()];
        this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        // two fingers move and zoom the view: what the first one dragged in Edit is taken back
        this.press = null;
        this.frameBox = null;
        this.draft.set(null);
        return;
      }
    }
    const add = event.ctrlKey || event.metaKey;
    const start = { id: event.pointerId, x0: x, y0: y, x, y, moved: false, add };
    if (this.editing() && event.button === 0 && !event.shiftKey && !event.altKey && !add && this.startEdit(start)) {
      event.preventDefault();
      return;
    }
    const kind: PressKind = event.button === 1 || event.button === 2 || event.altKey ? 'move' : event.shiftKey ? 'frame' : 'turn';
    this.press = { ...start, kind };
    if (kind !== 'turn' || event.button !== 0) event.preventDefault();
  }

  // A press in Edit on a handle, on a light (chosen at once, and dragged) or on the chosen truss: a change of the rig.
  private startEdit(start: Omit<Press, 'kind'>): boolean {
    const plan = this.shown();
    const handle = this.handleAt(start.x0, start.y0)?.kind ?? null;
    const scene = this.scene();
    const one = this.single(scene);
    const chosenTruss = one ? null : this.chosenTruss(scene);
    if (handle && (one || chosenTruss)) {
      const target = one ? 'light' : 'truss';
      const center = one ? one.pick.center : chosenTruss!.center;
      const which = { plan, ref: one?.ref, truss: chosenTruss?.truss.id, lit: handle } as const;
      const ray = this.rayAt(start.x0, start.y0);
      if (handle === 'free') {
        // the middle: as a drag of the light or the truss itself, free on the level it is at (up and down an upright truss)
        this.press = { ...start, ...which, kind: target === 'light' ? 'light' : 'truss', from: ray ? this.grabbed(ray, center, one?.place) : null };
      } else if (handle === 'x' || handle === 'y' || handle === 'z') {
        const axis = AXES[handle];
        const at = ray ? alongAxis(ray.o, ray.d, center, axis) : null;
        this.press = { ...start, ...which, target, kind: handle, axis, from: center, start: at ?? 0 };
      } else this.press = { ...start, ...which, target, kind: handle, from: center };
      return true;
    }
    const light = this.pickAt(start.x0, start.y0);
    const truss = this.trussAt(start.x0, start.y0);
    if (light && (!truss || light.t <= truss.t)) {
      const ref = light.pick.ref;
      if (!this.chosenKeys().has(light.pick.key)) this.picked.emit({ at: ref, add: false });
      this.trussPicked.emit(null);
      const ray = this.rayAt(start.x0, start.y0);
      const place = plan.lights.find((each) => each.id === ref.id)?.places[ref.index];
      this.press = { ...start, kind: 'light', plan, ref, from: ray ? this.grabbed(ray, light.pick.center, place) : null };
      return true;
    }
    if (truss) {
      this.trussPicked.emit(truss.id);
      this.picked.emit({ at: null, add: false });
      const frame = scene.trusses.find((each) => each.frame.truss.id === truss.id)?.frame;
      const ray = this.rayAt(start.x0, start.y0);
      this.press = { ...start, kind: 'truss', plan, truss: truss.id, from: ray && frame ? onLevel(ray.o, ray.d, frame.center[1]) : null };
      return true;
    }
    return false;
  }

  protected onMove(event: PointerEvent): void {
    const { x, y } = this.local(event);
    if (event.pointerType === 'touch' && this.touches.has(event.pointerId)) {
      this.touches.set(event.pointerId, { x, y });
      if (this.pinch && this.touches.size === 2) {
        const [a, b] = [...this.touches.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        if (distance > 0 && this.pinch.distance > 0) this.zoomBy(this.pinch.distance / distance);
        this.moveView(mx - this.pinch.x, my - this.pinch.y);
        this.pinch = { distance, x: mx, y: my };
        return;
      }
    }
    const press = this.press;
    if (!press || press.id !== event.pointerId) {
      if (event.pointerType === 'mouse' && !event.buttons) {
        const handle = this.editing() ? this.handleAt(x, y) : null;
        if ((handle?.kind ?? null) !== this.hoverHandle()) this.hoverHandle.set(handle?.kind ?? null);
        const key = handle ? null : (this.pickAt(x, y)?.pick.key ?? null);
        if (key !== this.hover()) this.hover.set(key);
        const surface = this.glCanvas().nativeElement;
        surface.style.cursor = handle ? handle.cursor : this.editing() && (key || this.trussAt(x, y)) ? 'move' : '';
      }
      return;
    }
    if (!press.moved && Math.hypot(x - press.x0, y - press.y0) < DRAG_PIXELS) return;
    press.moved = true;
    const dx = x - press.x;
    const dy = y - press.y;
    press.x = x;
    press.y = y;
    switch (press.kind) {
      case 'turn':
        this.turnView(dx, dy);
        break;
      case 'move':
        this.moveView(dx, dy);
        break;
      case 'frame':
        this.frameBox = { left: Math.min(press.x0, x), top: Math.min(press.y0, y), right: Math.max(press.x0, x), bottom: Math.max(press.y0, y) };
        this.draw();
        break;
      default:
        this.dragEdit(press, x, y, event.shiftKey);
    }
  }

  // A drag in Edit: the light moved, turned, pointed or raised, or the truss moved, drawn as the draft of the plan.
  private dragEdit(press: Press, x: number, y: number, fine: boolean): void {
    const plan = press.plan;
    const ray = this.rayAt(x, y);
    if (!plan || !ray) return;
    const step = fine ? 1 : 5;
    if (press.target === 'truss' && press.truss !== undefined) {
      const truss = (plan.trusses ?? []).find((each) => each.id === press.truss);
      if (!truss) return;
      if (press.kind === 'angle') {
        this.draft.set(withTruss(plan, truss.id, { angle: turnedBy(truss.angle, x - press.x0, step) }));
        return;
      }
      const moved = this.alongArrow(press, ray);
      if (moved === null) return;
      if (press.kind === 'x') this.draft.set(withTruss(plan, truss.id, { x: truss.x + moved / SQUARE_METERS }));
      else if (press.kind === 'z') this.draft.set(withTruss(plan, truss.id, { y: truss.y + moved / SQUARE_METERS }));
      else if (press.kind === 'y') this.draft.set(withTruss(plan, truss.id, { height: keptHeight(truss.height + moved) }));
      return;
    }
    if (press.kind === 'truss' && press.truss !== undefined && press.from) {
      const to = onLevel(ray.o, ray.d, press.from[1]);
      const truss = (plan.trusses ?? []).find((each) => each.id === press.truss);
      if (!to || !truss) return;
      const moved = movedBy(plan, { x: truss.x, y: truss.y, angle: 0, shape: 'round', width: 1, depth: 1 }, press.from, to);
      this.draft.set(withTruss(plan, truss.id, { x: moved.x, y: moved.y }));
      return;
    }
    const ref = press.ref;
    const light = ref && plan.lights.find((each) => each.id === ref.id);
    const place = ref && light?.places[ref.index];
    if (!ref || !place) return;
    let changed: StagePlace | null = null;
    const truss = (plan.trusses ?? []).find((each) => each.id === place.truss);
    if (press.kind === 'angle') {
      // across the view: to the right clockwise, as seen from above
      changed = { ...place, angle: turnedBy(place.angle, x - press.x0, step) };
    } else if (press.kind === 'tilt') {
      // up the view: up
      changed = { ...place, tilt: tiltedBy(tiltOf(place), press.y0 - y, step) };
    } else if (press.kind === 'x' || press.kind === 'y' || press.kind === 'z') {
      // that way only, on a truss too: off its line it stays fixed to it, as on an arm or a clamp
      const moved = this.alongArrow(press, ray);
      if (moved === null) return;
      changed = movedAlong(plan, place, press.kind, moved);
    } else if (press.kind === 'light' && press.from) {
      if (truss?.support === 'upright') {
        // up and down its side, on the upright plane that faces the camera
        const to = this.camera ? onPlane(ray.o, ray.d, press.from, uprightFacing(this.camera)) : null;
        if (to) changed = slidUpTruss(place, truss, heightOf(plan, place) + Math.round((to[1] - press.from[1]) / 0.05) * 0.05);
      } else {
        // on the level it is at; on a truss along it only, as far beside it as it was
        const to = onLevel(ray.o, ray.d, press.from[1]);
        const moved = to ? movedBy(plan, place, press.from, to) : null;
        if (moved) changed = truss ? slidAlong(plan, place, moved.x, moved.y) : moved;
      }
    }
    if (changed) this.draft.set(withPlace(plan, ref, changed));
  }

  // Where a drag of a light starts: on the level it is at, or on the upright plane facing the camera for a light at the
  // side of an upright truss, which moves only up and down it.
  private grabbed(ray: { o: Vec3; d: Vec3 }, center: Vec3, place: StagePlace | undefined): Vec3 | null {
    const truss = place && (this.shown().trusses ?? []).find((each) => each.id === place.truss);
    if (truss?.support === 'upright' && this.camera) return onPlane(ray.o, ray.d, center, uprightFacing(this.camera));
    return onLevel(ray.o, ray.d, center[1]);
  }

  // How far a drag of an arrow went along its axis, in meters, in steps of 5 cm; null when the pointer looks along it.
  private alongArrow(press: Press, ray: { o: Vec3; d: Vec3 }): number | null {
    if (!press.axis || !press.from || press.start === undefined) return null;
    const at = alongAxis(ray.o, ray.d, press.from, press.axis);
    return at === null ? null : Math.round((at - press.start) / 0.05) * 0.05;
  }

  protected onUp(event: PointerEvent): void {
    this.touches.delete(event.pointerId);
    if (this.touches.size < 2) this.pinch = null;
    const press = this.press;
    if (!press || press.id !== event.pointerId) return;
    this.press = null;
    const draft = this.draft();
    if (event.type === 'pointercancel') {
      this.frameBox = null;
      this.draft.set(null);
      this.draw();
      return;
    }
    if (draft) {
      // a change of the rig goes to the desk; the draft shows until the plan comes back with it
      if (press.plan) this.edited.emit(draft);
      queueMicrotask(() => this.draft.set(null));
      return;
    }
    if (press.kind === 'frame' && press.moved) {
      const box = this.frameBox;
      this.frameBox = null;
      this.draw();
      if (box) this.framed.emit({ places: this.placesIn(box), add: press.add });
      return;
    }
    if (press.moved || press.kind === 'move' || press.kind === 'light' || press.kind === 'truss') return;
    if (press.kind !== 'turn' && press.kind !== 'frame') return;
    const pick = this.pickAt(press.x0, press.y0);
    if (!pick && this.editing()) this.trussPicked.emit(null);
    this.picked.emit({ at: pick?.pick.ref ?? null, add: press.add });
  }

  /** A light of the panel's list dragged over the view in Edit: it may be dropped (onto the floor or a truss). */
  protected onDragOver(event: DragEvent): void {
    if (!this.editing() || draggedLight(event) === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  /** A light of the panel's list dropped: on the truss under the pointer, else on the floor (or the deck) there. */
  protected onDrop(event: DragEvent): void {
    const id = draggedLight(event);
    if (!this.editing() || id === null) return;
    event.preventDefault();
    const { x, y } = this.local(event);
    const ray = this.rayAt(x, y);
    if (!ray) return;
    const truss = this.trussAt(x, y);
    const plan = this.shown();
    const frame = truss ? this.scene().trusses.find((each) => each.frame.truss.id === truss.id)?.frame : undefined;
    // on the deck where it is, else on the floor of the hall
    const deck = this.scene().deck;
    const onDeck = onLevel(ray.o, ray.d, deck.y);
    const ground = onDeck && onDeck[0] >= deck.x0 && onDeck[0] <= deck.x1 && onDeck[2] >= deck.z0 && onDeck[2] <= deck.z1 ? onDeck : onLevel(ray.o, ray.d, 0);
    // on a truss: where along it the pointer was
    const point = frame ? vAdd(frame.a, vMul(vSub(frame.b, frame.a), rayVsSegment(ray.o, ray.d, frame.a, frame.b).s)) : ground;
    if (!point) return;
    const at = planOfPoint(plan, point);
    this.dropped.emit({ id, x: at.x, y: at.y, truss: truss?.id ?? null });
  }

  protected onLeave(): void {
    if (this.hover() !== null) this.hover.set(null);
  }

  /**
   * A double click on a light: its faders to full, or back to zero (in Edit too, to see where it shines). In Edit the
   * middle of the handles stands for the light they belong to, even with another light in front of it.
   */
  protected onDouble(event: MouseEvent): void {
    const { x, y } = this.local(event);
    const one = this.handleAt(x, y)?.kind === 'free' ? this.single(this.scene()) : null;
    if (one) {
      this.doubled.emit(one.light);
      return;
    }
    const pick = this.pickAt(x, y);
    if (pick) this.doubled.emit(pick.pick.light);
  }

  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    this.zoomBy(Math.exp(clamp(event.deltaY * lines, -300, 300) * 0.0012));
  }

  protected onKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 4 : 1;
    switch (event.key) {
      case 'ArrowLeft':
        this.turnView(-12 * step, 0);
        break;
      case 'ArrowRight':
        this.turnView(12 * step, 0);
        break;
      case 'ArrowUp':
        this.turnView(0, -12 * step);
        break;
      case 'ArrowDown':
        this.turnView(0, 12 * step);
        break;
      case '+':
      case '=':
        this.zoomBy(0.85);
        break;
      case '-':
        this.zoomBy(1 / 0.85);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  // The places whose middle is in the frame, in the view's pixels.
  private placesIn(box: { left: number; top: number; right: number; bottom: number }): PlaceRef[] {
    const camera = this.camera;
    if (!camera) return [];
    return this.scene()
      .picks.filter((pick) => {
        const at = this.project(camera, pick.center);
        return at !== null && at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom;
      })
      .map((pick) => pick.ref);
  }

  // A pointer's place in the view, in pixels from its top left corner.
  private local(event: MouseEvent): { x: number; y: number } {
    const box = this.surface().nativeElement.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
}

// A camera part way from one view to another.
function blend(a: Orbit, b: Orbit, t: number): Orbit {
  let yaw = b.yaw;
  // the shorter way round
  while (yaw - a.yaw > Math.PI) yaw -= 2 * Math.PI;
  while (yaw - a.yaw < -Math.PI) yaw += 2 * Math.PI;
  return {
    target: [lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t)],
    dist: lerp(a.dist, b.dist, t),
    yaw: lerp(a.yaw, yaw, t),
    pitch: lerp(a.pitch, b.pitch, t),
    fov: lerp(a.fov, b.fov, t),
  };
}

// The light a drag from the panel carries (see lightDragType); null for any other drag.
function draggedLight(event: DragEvent): number | null {
  for (const type of Array.from(event.dataTransfer?.types ?? [])) {
    const id = lightOfDragType(type);
    if (id !== null) return id;
  }
  return null;
}

// The point of the plan, in squares, under a point in 3D.
function planOfPoint(plan: StagePlan, point: Vec3): { x: number; y: number } {
  const at = planOf(plan, point);
  return { x: at.x, y: at.y };
}

// The upright plane through a point that faces the camera: for drags up and down.
function uprightFacing(camera: CameraView): Vec3 {
  return vNorm([camera.f[0], 0, camera.f[2]]);
}

// The pointer that shows the way of an arrow as the view shows it: across, up and down, or one of the slants.
function resizeCursor(dx: number, dy: number): string {
  const degrees = ((Math.atan2(dy, dx) * 180) / Math.PI + 180) % 180;
  if (degrees < 22.5 || degrees >= 157.5) return 'ew-resize';
  if (degrees < 67.5) return 'nwse-resize';
  if (degrees < 112.5) return 'ns-resize';
  return 'nesw-resize';
}

// How far a point is from a segment, in pixels.
function toSegment(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / length, 0, 1) : 0;
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}
