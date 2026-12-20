/**
 * The math of the 3D view of the stage: points and directions of three numbers, turns as 3 by 3 matrices (rows
 * first), the 4 by 4 matrices WebGL takes (columns first), and the camera that circles the stage. Meters, y up, the
 * audience toward +z. Drawn after the 3D sketch of the stage (an artifact made for the owner, 2026-12-20).
 */

/** A point or a direction. */
export type Vec3 = readonly [number, number, number];

/** A turn: a 3 by 3 matrix, rows first. */
export type Mat3 = readonly number[];

export const DEG = Math.PI / 180;

export const clamp = (value: number, low: number, high: number): number => (value < low ? low : value > high ? high : value);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

export const vAdd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vSub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vMul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const vDot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vCross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vLen = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const vNorm = (a: Vec3): Vec3 => {
  const length = vLen(a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

export const ID3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A turn about y (up): at a quarter turn +z goes to +x. */
export const rY = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};
/** A turn about x: at a quarter turn +y goes to +z. */
export const rX = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
};
/** A turn about z: at a quarter turn +x goes to +y. */
export const rZ = (a: number): Mat3 => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};

export function mMul(a: Mat3, b: Mat3): Mat3 {
  const out = new Array<number>(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return out;
}
/** The turn applied to a direction. */
export const mVec = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
/** The turn taken back from a direction (the transposed matrix, which undoes a turn). */
export const mTVec = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

/** A turn whose third column is d: for a beam along d. */
export function basisZ(d: Vec3): Mat3 {
  const up: Vec3 = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const x = vNorm(vCross(up, d));
  const y = vCross(d, x);
  return [x[0], y[0], d[0], x[1], y[1], d[1], x[2], y[2], d[2]];
}

/** The model matrix of a turn R, a place t and a size s, into out. */
export function m4Model(R: Mat3, t: Vec3, s: Vec3, out: Float32Array): Float32Array {
  out[0] = R[0] * s[0];
  out[1] = R[3] * s[0];
  out[2] = R[6] * s[0];
  out[3] = 0;
  out[4] = R[1] * s[1];
  out[5] = R[4] * s[1];
  out[6] = R[7] * s[1];
  out[7] = 0;
  out[8] = R[2] * s[2];
  out[9] = R[5] * s[2];
  out[10] = R[8] * s[2];
  out[11] = 0;
  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

/** The matrix that turns the normals of a model of turn R and size s, into out. */
export function m3Normal(R: Mat3, s: Vec3, out: Float32Array): Float32Array {
  out[0] = R[0] / s[0];
  out[1] = R[3] / s[0];
  out[2] = R[6] / s[0];
  out[3] = R[1] / s[1];
  out[4] = R[4] / s[1];
  out[5] = R[7] / s[1];
  out[6] = R[2] / s[2];
  out[7] = R[5] / s[2];
  out[8] = R[8] / s[2];
  return out;
}

export function m4Mul(a: ArrayLike<number>, b: ArrayLike<number>): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

export function m4Inv(a: ArrayLike<number>): Float32Array {
  const out = new Float32Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = Array.from(a);
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return out;
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

/** A point through a 4 by 4 matrix, divided by its w. */
export function m4Point(m: ArrayLike<number>, p: Vec3): Vec3 {
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [
    (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
    (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
    (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w,
  ];
}

/** Where the camera is: it looks at its target from dist away, turned by yaw about the stage and raised by pitch. */
export interface Orbit {
  target: Vec3;
  dist: number;
  /** Radians about the target: 0 from the audience. */
  yaw: number;
  /** Radians above level. */
  pitch: number;
  /** The camera's field of view, in degrees. */
  fov: number;
}

/** What a camera sees: where its eye is, its forward, right and up, and the matrix of the view with its inverse. */
export interface CameraView {
  readonly eye: Vec3;
  readonly f: Vec3;
  readonly r: Vec3;
  readonly u: Vec3;
  readonly vp: Float32Array;
  readonly inv: Float32Array;
}

/** The view of an orbiting camera for a window of this aspect (width over height). */
export function cameraOf(cam: Orbit, aspect: number): CameraView {
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const d: Vec3 = [cp * sy, sp, cp * cy];
  const eye = vAdd(cam.target, vMul(d, cam.dist));
  const f = vMul(d, -1);
  const r: Vec3 = [cy, 0, -sy];
  const u = vCross(r, f);
  const near = cam.dist > 60 ? cam.dist - 45 : 0.05;
  const far = cam.dist + 70;
  const view = [
    r[0], u[0], -f[0], 0,
    r[1], u[1], -f[1], 0,
    r[2], u[2], -f[2], 0,
    -vDot(r, eye), -vDot(u, eye), vDot(f, eye), 1,
  ];
  const ff = 1 / Math.tan((cam.fov * DEG) / 2);
  const proj = [ff / aspect, 0, 0, 0, 0, ff, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  const vp = m4Mul(proj, view);
  return { eye, f, r, u, vp, inv: m4Inv(vp) };
}

/** How far along the ray from o in direction d it meets the ball of radius r about c; null for never. */
export function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number | null {
  const oc = vSub(o, c);
  const b = vDot(oc, d);
  const h = b * b - (vDot(oc, oc) - r * r);
  if (h < 0) return null;
  const s = Math.sqrt(h);
  const t = -b - s >= 0 ? -b - s : -b + s;
  return t >= 0 ? t : null;
}

/** The nearest points of a ray and a segment a to b: t along the ray, s (0 to 1) along the segment, and their distance. */
export function rayVsSegment(o: Vec3, d: Vec3, a: Vec3, b: Vec3): { t: number; s: number; dist: number } {
  const u = vSub(b, a);
  const w = vSub(o, a);
  const A = vDot(d, d);
  const B = vDot(d, u);
  const C = vDot(u, u);
  const D = vDot(d, w);
  const E = vDot(u, w);
  const den = A * C - B * B;
  const s = den < 1e-9 ? clamp(E / C, 0, 1) : clamp((A * E - B * D) / den, 0, 1);
  const q = vAdd(a, vMul(u, s));
  const t = Math.max(0, vDot(vSub(q, o), d) / A);
  return { t, s, dist: vLen(vSub(vAdd(o, vMul(d, t)), q)) };
}
