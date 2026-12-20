import { Vec3, vAdd, vCross, vLen, vMul, vNorm, vSub } from './math3d';

/**
 * The shapes of the 3D view as lists of corners (P), their normals (N; none for shapes drawn without light) and the
 * triangles between them (I): a box, a cylinder, a cone of a beam, a square for glows, and the trusses and stands
 * built of thin tubes.
 */
export interface Geometry {
  readonly P: number[];
  readonly N: number[] | null;
  readonly I: number[];
}

/** A box of side 1 about its middle. */
export function geoBox(): Geometry {
  const P: number[] = [];
  const N: number[] = [];
  const I: number[] = [];
  const faces: readonly (readonly [Vec3, Vec3, Vec3])[] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const base = P.length / 3;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      P.push((n[0] + a * u[0] + c * v[0]) / 2, (n[1] + a * u[1] + c * v[1]) / 2, (n[2] + a * u[2] + c * v[2]) / 2);
      N.push(n[0], n[1], n[2]);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { P, N, I };
}

/** A cylinder of radius 1 along z, from -0.5 to 0.5, with its ends closed. */
export function geoCyl(segments: number): Geometry {
  const P: number[] = [];
  const N: number[] = [];
  const I: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    P.push(c, s, -0.5, c, s, 0.5);
    N.push(c, s, 0, c, s, 0);
  }
  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    I.push(b, b + 2, b + 3, b, b + 3, b + 1);
  }
  for (const z of [0.5, -0.5]) {
    const middle = P.length / 3;
    P.push(0, 0, z);
    N.push(0, 0, Math.sign(z));
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      P.push(Math.cos(a), Math.sin(a), z);
      N.push(0, 0, Math.sign(z));
    }
    for (let i = 0; i < segments; i++) {
      if (z > 0) I.push(middle, middle + 1 + i, middle + 2 + i);
      else I.push(middle, middle + 2 + i, middle + 1 + i);
    }
  }
  return { P, N, I };
}

/** The open side of a cone along z from 0 to 1, of radius 1 at both ends (the beam's shader widens it). */
export function geoCone(segments: number): Geometry {
  const P: number[] = [];
  const I: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    P.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1);
  }
  for (let i = 0; i < segments; i++) {
    const b = i * 2;
    I.push(b, b + 2, b + 3, b, b + 3, b + 1);
  }
  return { P, N: null, I };
}

/** A square from -1 to 1, for the glows. */
export const geoQuad = (): Geometry => ({ P: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], N: null, I: [0, 1, 2, 0, 2, 3] });

interface Building {
  readonly P: number[];
  readonly N: number[];
  readonly I: number[];
}

/** A tube of a few flat sides from a to b, added to what is being built. */
function prism(G: Building, a: Vec3, b: Vec3, r: number, sides: number): void {
  const axis = vSub(b, a);
  const length = vLen(axis);
  if (length < 1e-6) return;
  const d = vMul(axis, 1 / length);
  const u = vNorm(vCross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = vCross(d, u);
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    const o0 = vAdd(vMul(u, Math.cos(a0) * r), vMul(v, Math.sin(a0) * r));
    const o1 = vAdd(vMul(u, Math.cos(a1) * r), vMul(v, Math.sin(a1) * r));
    const n = vAdd(vMul(u, Math.cos(am)), vMul(v, Math.sin(am)));
    const k = G.P.length / 3;
    for (const p of [vAdd(a, o0), vAdd(a, o1), vAdd(b, o1), vAdd(b, o0)]) {
      G.P.push(p[0], p[1], p[2]);
      G.N.push(n[0], n[1], n[2]);
    }
    G.I.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
}

/** A box about c of size s, added to what is being built. */
function boxInto(G: Building, c: Vec3, s: Vec3): void {
  const box = geoBox();
  const k = G.P.length / 3;
  for (let i = 0; i < box.P.length; i += 3) G.P.push(c[0] + box.P[i] * s[0], c[1] + box.P[i + 1] * s[1], c[2] + box.P[i + 2] * s[2]);
  G.N.push(...(box.N ?? []));
  for (const i of box.I) G.I.push(k + i);
}

/** Half the side of a box truss of 29 cm. */
export const TRUSS_HALF = 0.145;

// The four chords of a box truss along x from x0 to x1, with the lacing between them and the ends.
function trussRun(G: Building, x0: number, x1: number): void {
  const h = TRUSS_HALF;
  const corners: readonly [number, number][] = [[h, h], [h, -h], [-h, -h], [-h, h]];
  for (const [y, z] of corners) prism(G, [x0, y, z], [x1, y, z], 0.024, 6);
  const count = Math.max(1, Math.round((x1 - x0) / 0.5));
  const step = (x1 - x0) / count;
  for (let i = 0; i < count; i++) {
    const xa = x0 + i * step;
    const xb = xa + step;
    for (let f = 0; f < 4; f++) {
      const a = corners[f];
      const b = corners[(f + 1) % 4];
      if (i % 2) prism(G, [xa, a[0], a[1]], [xb, b[0], b[1]], 0.011, 4);
      else prism(G, [xa, b[0], b[1]], [xb, a[0], a[1]], 0.011, 4);
    }
  }
  for (const x of [x0, x1]) {
    for (let f = 0; f < 4; f++) {
      const a = corners[f];
      const b = corners[(f + 1) % 4];
      prism(G, [x, a[0], a[1]], [x, b[0], b[1]], 0.014, 4);
    }
  }
}

/** Where a truss lying along x ends, and how far down the floor under that end is (negative: below the truss). */
export interface TrussEnd {
  readonly x: number;
  readonly floor: number;
}

/**
 * A box truss of this length lying along x about its middle: on chains up toward the roof (`roof`: how far up it is),
 * on a tower at each end down to the floor under it, or lying on the floor as it is.
 */
export function trussGeometry(length: number, support: 'chains' | 'towers' | 'floor', ends: readonly TrussEnd[], roof: number): Geometry {
  const G: Building = { P: [], N: [], I: [] };
  const h = TRUSS_HALF;
  trussRun(G, -length / 2, length / 2);
  if (support === 'towers') {
    const corners: readonly [number, number][] = [[h, h], [h, -h], [-h, -h], [-h, h]];
    for (const end of ends) {
      const cx = end.x;
      const y0 = end.floor;
      const y1 = -h;
      if (y1 - y0 < 0.05) continue;
      const count = Math.max(1, Math.round((y1 - y0) / 0.5));
      const step = (y1 - y0) / count;
      for (const [dx, dz] of corners) prism(G, [cx + dx, y0, dz], [cx + dx, y1, dz], 0.024, 6);
      for (let i = 0; i < count; i++) {
        const ya = y0 + i * step;
        const yb = ya + step;
        for (let f = 0; f < 4; f++) {
          const a = corners[f];
          const b = corners[(f + 1) % 4];
          prism(G, [cx + a[0], i % 2 ? ya : yb, a[1]], [cx + b[0], i % 2 ? yb : ya, b[1]], 0.011, 4);
        }
      }
      boxInto(G, [cx, y0 + 0.01, 0], [0.7, 0.02, 0.7]);
    }
  } else if (support === 'chains') {
    for (const end of ends) {
      const x = end.x * 0.9;
      prism(G, [x, h, 0], [x, roof, 0], 0.012, 4);
      boxInto(G, [x, roof, 0], [0.3, 0.4, 0.3]);
    }
  }
  return { P: G.P, N: G.N, I: G.I };
}

/** A box truss standing upright from its foot to this height, on a base plate. */
export function uprightTrussGeometry(height: number): Geometry {
  const G: Building = { P: [], N: [], I: [] };
  const run: Building = { P: [], N: [], I: [] };
  trussRun(run, 0, height);
  // the run lies along x: stand it up along y (x becomes y, y becomes -x)
  for (let i = 0; i < run.P.length; i += 3) {
    G.P.push(-run.P[i + 1], run.P[i], run.P[i + 2]);
    G.N.push(-run.N[i + 1], run.N[i], run.N[i + 2]);
  }
  G.I.push(...run.I);
  boxInto(G, [0, 0.008, 0], [0.6, 0.016, 0.6]);
  return { P: G.P, N: G.N, I: G.I };
}

/** A stand from the floor up to this height: a pole on three legs. */
export function standGeometry(height: number): Geometry {
  const G: Building = { P: [], N: [], I: [] };
  const legs = Math.min(0.45, Math.max(0.2, height * 0.3));
  prism(G, [0, 0, 0], [0, height, 0], 0.018, 6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    prism(G, [0, legs, 0], [Math.cos(a) * legs, 0, Math.sin(a) * legs], 0.012, 4);
  }
  return { P: G.P, N: G.N, I: G.I };
}
