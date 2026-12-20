import { Geometry, geoBox, geoCone, geoCyl, geoQuad, standGeometry, trussGeometry, uprightTrussGeometry } from './geometry3d';
import { Mesh, Programs, bindMesh, drawMesh, glFree, glMesh, glPrograms } from './gl3d';
import { CameraView, ID3, Vec3, basisZ, m3Normal, m4Model, smooth, vAdd, vDot, vMul, vNorm, vSub } from './math3d';
import { Material, Scene } from './scene3d';

/** How each material of the scene takes light: its color (linear) and how much it shines. */
const MATERIALS: Readonly<Record<Material, { readonly albedo: Vec3; readonly spec: number }>> = {
  body: { albedo: [0.05, 0.053, 0.058], spec: 0.35 },
  dark: { albedo: [0.02, 0.021, 0.023], spec: 0.2 },
  metal: { albedo: [0.36, 0.38, 0.42], spec: 0.8 },
  lens: { albedo: [0.03, 0.03, 0.032], spec: 0.7 },
  deck: { albedo: [0.06, 0.063, 0.07], spec: 0.06 },
  floor: { albedo: [0.032, 0.034, 0.038], spec: 0.12 },
  wall: { albedo: [0.09, 0.092, 0.1], spec: 0 },
};

/** The outline of the lights chosen (the amber of the plan), and of the one under the pointer. */
const CHOSEN_OUTLINE = new Float32Array([1, 0.69, 0.13, 1]);
const HOVER_OUTLINE = new Float32Array([0.85, 0.88, 0.92, 1]);
const ZERO: Vec3 = [0, 0, 0];

/** The glow of the truss chosen in Edit: the amber of the plan. */
const CHOSEN_TRUSS: Vec3 = [0.3, 0.19, 0.03];

/** A point or a color as the list WebGL takes. */
const f3 = (v: Vec3): number[] => [v[0], v[1], v[2]];

/** How the frame is drawn: the lights to outline, the one under the pointer, the room's light, beams, and the time. */
export interface DrawOptions {
  readonly chosen: ReadonlySet<string>;
  readonly hover: string | null;
  /** The truss chosen in Edit, by its id: drawn in amber; null for none. */
  readonly truss: number | null;
  /** How much light the room has without the rig: more while the plan is edited, so the rig shows in the dark. */
  readonly ambient: number;
  /** How strongly the grid of the deck shows, 0 to 1. */
  readonly grid: number;
  /** True to draw the beams in the haze. */
  readonly beams: boolean;
  /** Seconds that run while haze is blown, for its puffs; held still when less motion is asked for. */
  readonly time: number;
}

/**
 * Draws a scene of the 3D view with WebGL: the room, the trusses and stands, the lights' bodies lit by the spot lights
 * of the rig (the strongest that the GPU has room for), outlines round the lights chosen, the beams in the haze and the
 * glows of the lenses, added on top as light adds up.
 */
export class StageRenderer {
  private readonly programs: Programs;
  private readonly box: Mesh;
  private readonly cyl: Mesh;
  private readonly cone: Mesh;
  private readonly quad: Mesh;
  private readonly cache = new Map<string, Mesh>();
  private readonly lp: Float32Array;
  private readonly ld: Float32Array;
  private readonly lc: Float32Array;
  private readonly m4 = new Float32Array(16);
  private readonly m3 = new Float32Array(9);

  /** Throws when the GL cannot make the programs: the view then says it cannot draw 3D. */
  constructor(private readonly gl: WebGLRenderingContext) {
    this.programs = glPrograms(gl);
    this.box = glMesh(gl, geoBox());
    this.cyl = glMesh(gl, geoCyl(24));
    this.cone = glMesh(gl, geoCone(40));
    this.quad = glMesh(gl, geoQuad());
    const room = this.programs.maxLights * 4;
    this.lp = new Float32Array(room);
    this.ld = new Float32Array(room);
    this.lc = new Float32Array(room);
  }

  /** Frees what the GPU holds for the view, and lets the context go, so that the next 3D view gets a fresh one. */
  dispose(): void {
    for (const mesh of [this.box, this.cyl, this.cone, this.quad, ...this.cache.values()]) glFree(this.gl, mesh);
    this.cache.clear();
    for (const program of [this.programs.lit, this.programs.flat, this.programs.beam, this.programs.sprite]) this.gl.deleteProgram(program.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  // A mesh made once for its key (a truss of its length and support, a stand of its height) and kept while it is drawn.
  private meshFor(key: string, make: () => Geometry, used: Set<string>): Mesh {
    used.add(key);
    let mesh = this.cache.get(key);
    if (!mesh) {
      mesh = glMesh(this.gl, make());
      this.cache.set(key, mesh);
    }
    return mesh;
  }

  draw(scene: Scene, camera: CameraView, width: number, height: number, options: DrawOptions): void {
    const gl = this.gl;
    const P = this.programs;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.008, 0.009, 0.011, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // the strongest lights light the surfaces
    const lights = [...scene.lights].sort((a, b) => b.intensity * Math.max(...b.rgb) - a.intensity * Math.max(...a.rgb));
    const count = Math.min(lights.length, P.maxLights);
    for (let i = 0; i < count; i++) {
      const L = lights[i];
      this.lp.set([L.p[0], L.p[1], L.p[2], L.cosOuter], i * 4);
      this.ld.set([L.d[0], L.d[1], L.d[2], L.cosInner], i * 4);
      this.lc.set([L.rgb[0] * L.intensity, L.rgb[1] * L.intensity, L.rgb[2] * L.intensity, 0.045], i * 4);
    }
    const lit = P.lit;
    gl.useProgram(lit.program);
    gl.uniformMatrix4fv(lit.u['uVP'], false, camera.vp);
    gl.uniform3fv(lit.u['uCam'], f3(camera.eye));
    gl.uniform1i(lit.u['uCount'], count);
    gl.uniform4fv(lit.u['uLP'], this.lp);
    gl.uniform4fv(lit.u['uLD'], this.ld);
    gl.uniform4fv(lit.u['uLC'], this.lc);
    gl.uniform1f(lit.u['uAmb'], options.ambient);
    gl.uniform4f(lit.u['uDeck'], scene.deck.x0, scene.deck.z0, scene.deck.x1, scene.deck.z1);
    gl.uniform1f(lit.u['uDeckY'], scene.deck.y);
    const drawLit = (mesh: Mesh, R: readonly number[], t: Vec3, s: Vec3, mat: Material, emit: Vec3 | null, grid: boolean): void => {
      m4Model(R, t, s, this.m4);
      m3Normal(R, s, this.m3);
      gl.uniformMatrix4fv(lit.u['uModel'], false, this.m4);
      gl.uniformMatrix3fv(lit.u['uNM'], false, this.m3);
      gl.uniform3fv(lit.u['uAlbedo'], f3(MATERIALS[mat].albedo));
      gl.uniform1f(lit.u['uSpec'], MATERIALS[mat].spec);
      gl.uniform3fv(lit.u['uEmit'], f3(emit ?? ZERO));
      gl.uniform1f(lit.u['uGrid'], grid ? options.grid : 0);
      bindMesh(gl, mesh, true);
      drawMesh(gl, mesh);
    };

    const used = new Set<string>();
    for (const part of scene.parts) drawLit(part.mesh === 'box' ? this.box : this.cyl, part.R, part.t, part.s, part.mat, part.emit, part.grid === true);
    for (const { frame } of scene.trusses) {
      const truss = frame.truss;
      const upright = truss.support === 'upright';
      const key = upright
        ? `truss|upright|${truss.length}`
        : `truss|${truss.support}|${truss.length}|${frame.ends.map((end) => end.floor.toFixed(3)).join('|')}|${frame.roof.toFixed(2)}`;
      const support = truss.support === 'upright' ? 'floor' : truss.support;
      const mesh = this.meshFor(key, () => (upright ? uprightTrussGeometry(truss.length) : trussGeometry(truss.length, support, frame.ends, frame.roof)), used);
      drawLit(mesh, frame.R, frame.center, [1, 1, 1], 'metal', truss.id === options.truss ? CHOSEN_TRUSS : null, false);
    }
    for (const stand of scene.stands) {
      const mesh = this.meshFor(`stand|${stand.height.toFixed(2)}`, () => standGeometry(stand.height), used);
      drawLit(mesh, ID3, stand.at, [1, 1, 1], 'metal', null, false);
    }
    for (const [key, mesh] of this.cache) {
      if (used.has(key)) continue;
      glFree(gl, mesh);
      this.cache.delete(key);
    }

    // the lights chosen and the one under the pointer: an outline, their back faces a little bigger in one color
    const flat = P.flat;
    gl.useProgram(flat.program);
    gl.uniformMatrix4fv(flat.u['uVP'], false, camera.vp);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    for (const part of scene.parts) {
      if (part.key === null) continue;
      const chosen = options.chosen.has(part.key);
      const color = chosen ? CHOSEN_OUTLINE : options.hover === part.key ? HOVER_OUTLINE : null;
      if (!color) continue;
      const w = chosen ? 0.026 : 0.016;
      const s: Vec3 = part.mesh === 'cyl' ? [part.s[0] + w, part.s[1] + w, part.s[2] + 2 * w] : [part.s[0] + 2 * w, part.s[1] + 2 * w, part.s[2] + 2 * w];
      m4Model(part.R, part.t, s, this.m4);
      gl.uniformMatrix4fv(flat.u['uModel'], false, this.m4);
      gl.uniform4fv(flat.u['uColor'], color);
      const mesh = part.mesh === 'box' ? this.box : this.cyl;
      bindMesh(gl, mesh, false);
      drawMesh(gl, mesh);
    }
    gl.disable(gl.CULL_FACE);

    // light adds up: the beams in the haze, the glows of the lenses, the puffs of the hazers
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    if (options.beams && scene.beams.length > 0) {
      const beam = P.beam;
      gl.useProgram(beam.program);
      gl.uniformMatrix4fv(beam.u['uVP'], false, camera.vp);
      gl.uniform3fv(beam.u['uCam'], f3(camera.eye));
      bindMesh(gl, this.cone, false);
      for (const b of scene.beams) {
        m4Model(basisZ(b.d), b.o, [1, 1, 1], this.m4);
        gl.uniformMatrix4fv(beam.u['uModel'], false, this.m4);
        gl.uniform1f(beam.u['uR0'], b.r0);
        gl.uniform1f(beam.u['uR1'], b.r1);
        gl.uniform1f(beam.u['uLen'], b.length);
        gl.uniform3fv(beam.u['uColor'], f3(vMul(b.rgb, scene.haze)));
        drawMesh(gl, this.cone);
      }
    }
    const sprite = P.sprite;
    gl.useProgram(sprite.program);
    gl.uniformMatrix4fv(sprite.u['uVP'], false, camera.vp);
    gl.uniform3fv(sprite.u['uRight'], f3(camera.r));
    gl.uniform3fv(sprite.u['uUp'], f3(camera.u));
    bindMesh(gl, this.quad, false);
    gl.uniform1f(sprite.u['uSoft'], 4.5);
    for (const glow of scene.glows) {
      const toEye = vNorm(vSub(camera.eye, glow.p));
      const facing = smooth(glow.cosOuter - 0.35, 1, vDot(glow.d, toEye));
      gl.uniform3fv(sprite.u['uCenter'], f3(vAdd(glow.p, vMul(toEye, 0.14))));
      gl.uniform1f(sprite.u['uSize'], glow.size * (0.5 + 1.7 * facing));
      gl.uniform3fv(sprite.u['uColor'], f3(vMul(glow.rgb, glow.k * (0.12 + 1.5 * facing))));
      drawMesh(gl, this.quad);
    }
    if (options.beams) {
      gl.uniform1f(sprite.u['uSoft'], 2.2);
      for (const hazer of scene.hazers) {
        if (hazer.level <= 0.01) continue;
        for (let i = 0; i < 14; i++) {
          const age = (options.time * 0.11 + i / 14) % 1;
          const sway = Math.sin(i * 7.31 + options.time * 0.4) * 0.7 * age;
          const p: Vec3 = vAdd(hazer.nozzle, [hazer.d[0] * age * 3.4 + hazer.d[2] * sway, 0.1 + age * age * 1.8, hazer.d[2] * age * 3.4 - hazer.d[0] * sway]);
          const a = Math.sin(Math.PI * age) * 0.03 * hazer.level;
          gl.uniform3fv(sprite.u['uCenter'], f3(p));
          gl.uniform1f(sprite.u['uSize'], 0.25 + age * 1.9);
          gl.uniform3fv(sprite.u['uColor'], [a, a * 1.03, a * 1.1]);
          drawMesh(gl, this.quad);
        }
      }
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
