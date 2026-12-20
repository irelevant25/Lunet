import { Geometry } from './geometry3d';

/**
 * The WebGL of the 3D view: four small programs (surfaces lit by the lights, flat outlines, beams in the haze, soft
 * glows), and the meshes they draw. WebGL 1, so that every browser that draws 3D at all draws this.
 */

const LIT_VS = `attribute vec3 aPos; attribute vec3 aNor;
uniform mat4 uVP; uniform mat4 uModel; uniform mat3 uNM;
varying vec3 vW; varying vec3 vN;
void main() { vec4 w = uModel * vec4(aPos, 1.0); vW = w.xyz; vN = uNM * aNor; gl_Position = uVP * w; }`;

// Surfaces under up to maxLights spot lights, with the grid of 50 cm squares on the deck of the stage.
function litFs(maxLights: number, derivatives: boolean): string {
  return (
    (derivatives ? '#extension GL_OES_standard_derivatives : enable\n#define DERIV 1\n' : '') +
    `#define MAXL ${maxLights}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uAlbedo; uniform vec3 uEmit; uniform float uSpec; uniform vec3 uCam; uniform int uCount;
uniform vec4 uLP[MAXL]; uniform vec4 uLD[MAXL]; uniform vec4 uLC[MAXL];
uniform float uAmb; uniform float uGrid; uniform vec4 uDeck; uniform float uDeckY;
varying vec3 vW; varying vec3 vN;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  vec3 dif = vec3(uAmb * (0.55 + 0.45 * N.y));
  vec3 spe = vec3(0.0);
  for (int i = 0; i < MAXL; i++) {
    if (i >= uCount) break;
    vec3 L = uLP[i].xyz - vW; float d = length(L); L /= d;
    float s = smoothstep(uLP[i].w, uLD[i].w, dot(-L, uLD[i].xyz));
    if (s <= 0.0) continue;
    vec3 c = uLC[i].rgb * s / (1.0 + uLC[i].w * d * d);
    float nl = max(dot(N, L), 0.0);
    dif += c * nl;
    spe += c * pow(max(dot(N, normalize(L + V)), 0.0), 32.0) * nl;
  }
  vec3 col = uAlbedo * dif + spe * uSpec + uEmit;
  if (uGrid > 0.0 && N.y > 0.9 && abs(vW.y - uDeckY) < 0.02 && vW.x > uDeck.x && vW.x < uDeck.z && vW.z > uDeck.y && vW.z < uDeck.w) {
    vec2 q = vW.xz / 0.5;
#ifdef DERIV
    vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
    float line = 1.0 - min(min(g.x, g.y), 1.0);
#else
    vec2 g = abs(fract(q - 0.5) - 0.5);
    float line = 1.0 - smoothstep(0.0, 0.04, min(g.x, g.y));
#endif
    float edge = 1.0 - smoothstep(0.0, 0.05, uDeck.w - vW.z);
    col += vec3(0.016, 0.018, 0.021) * line * uGrid + vec3(0.06, 0.065, 0.075) * edge * uGrid;
  }
  float r = length(vW.xz);
  col *= 1.0 - 0.94 * smoothstep(9.0, 24.0, r);
  col = vec3(1.0) - exp(-col * 1.3);
  gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}`
  );
}

const FLAT_VS = `attribute vec3 aPos; uniform mat4 uVP; uniform mat4 uModel; void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
const FLAT_FS = `precision mediump float; uniform vec4 uColor; void main() { gl_FragColor = uColor; }`;

// A beam: the side of a cone that opens from uR0 to uR1 over uLen, brightest where it is seen edge on, fading with distance.
const BEAM_VS = `attribute vec3 aPos;
uniform mat4 uVP; uniform mat4 uModel; uniform float uR0; uniform float uR1; uniform float uLen;
varying vec3 vW; varying vec3 vN; varying float vD;
void main() {
  float r = mix(uR0, uR1, aPos.z);
  vec4 w = uModel * vec4(aPos.xy * r, aPos.z * uLen, 1.0);
  vec3 n = normalize(vec3(aPos.xy, -(uR1 - uR0) / uLen));
  vW = w.xyz; vD = aPos.z * uLen;
  vN = uModel[0].xyz * n.x + uModel[1].xyz * n.y + uModel[2].xyz * n.z;
  gl_Position = uVP * w;
}`;
const BEAM_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uColor; uniform vec3 uCam;
varying vec3 vW; varying vec3 vN; varying float vD;
void main() {
  vec3 V = normalize(uCam - vW);
  float e = abs(dot(normalize(vN), V));
  float a = pow(e, 1.6) * exp(-vD * 0.11) * smoothstep(0.0, 0.35, vD);
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

const SPRITE_VS = `attribute vec3 aPos;
uniform mat4 uVP; uniform vec3 uCenter; uniform vec3 uRight; uniform vec3 uUp; uniform float uSize;
varying vec2 vUV;
void main() { vUV = aPos.xy; gl_Position = uVP * vec4(uCenter + (uRight * aPos.x + uUp * aPos.y) * uSize, 1.0); }`;
const SPRITE_FS = `precision mediump float;
uniform vec3 uColor; uniform float uSoft; varying vec2 vUV;
void main() { float r2 = dot(vUV, vUV); float a = exp(-r2 * uSoft) * (1.0 - smoothstep(0.7, 1.0, r2)); gl_FragColor = vec4(uColor * a, 1.0); }`;

/** A program with its uniforms by name. */
export interface Program {
  readonly program: WebGLProgram;
  readonly u: Readonly<Record<string, WebGLUniformLocation | null>>;
}

/** A mesh in the GPU: its corners, normals and triangles; wide when its triangles are numbered in 32 bits. */
export interface Mesh {
  readonly count: number;
  readonly positions: WebGLBuffer;
  readonly normals: WebGLBuffer | null;
  readonly indices: WebGLBuffer;
  readonly wide: boolean;
}

export function glProgram(gl: WebGLRenderingContext, vs: string, fs: string): Program {
  const make = (type: number, source: string): WebGLShader => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('no shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
  };
  const program = gl.createProgram();
  if (!program) throw new Error('no program');
  gl.attachShader(program, make(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, make(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(program, 0, 'aPos');
  gl.bindAttribLocation(program, 1, 'aNor');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link');
  const u: Record<string, WebGLUniformLocation | null> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, u };
}

export function glMesh(gl: WebGLRenderingContext, geometry: Geometry): Mesh {
  const positions = gl.createBuffer();
  const indices = gl.createBuffer();
  if (!positions || !indices) throw new Error('no buffer');
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.P), gl.STATIC_DRAW);
  let normals: WebGLBuffer | null = null;
  if (geometry.N) {
    normals = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normals);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geometry.N), gl.STATIC_DRAW);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  // a long truss has more corners than 16 bits number: then 32-bit indices, where the browser has them
  const wide = geometry.P.length / 3 > 65535 && !!gl.getExtension('OES_element_index_uint');
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wide ? new Uint32Array(geometry.I) : new Uint16Array(geometry.I), gl.STATIC_DRAW);
  return { count: geometry.I.length, positions, normals, indices, wide };
}

export function glFree(gl: WebGLRenderingContext, mesh: Mesh): void {
  gl.deleteBuffer(mesh.positions);
  if (mesh.normals) gl.deleteBuffer(mesh.normals);
  gl.deleteBuffer(mesh.indices);
}

export function bindMesh(gl: WebGLRenderingContext, mesh: Mesh, normals: boolean): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positions);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  if (normals && mesh.normals) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normals);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  } else gl.disableVertexAttribArray(1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
}

/** Draws a bound mesh's triangles, with the index size it was made with. */
export function drawMesh(gl: WebGLRenderingContext, mesh: Mesh): void {
  gl.drawElements(gl.TRIANGLES, mesh.count, mesh.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
}

/** The four programs, the shared meshes, and the room for the lights of the lit program. */
export interface Programs {
  readonly maxLights: number;
  readonly lit: Program;
  readonly flat: Program;
  readonly beam: Program;
  readonly sprite: Program;
}

/** The programs for this GL: as many lights for the surfaces as its fragment uniforms allow (6 to 24). */
export function glPrograms(gl: WebGLRenderingContext): Programs {
  const derivatives = !!gl.getExtension('OES_standard_derivatives');
  const vectors = (gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) as number) || 64;
  const maxLights = Math.max(6, Math.min(24, Math.floor((vectors - 12) / 3)));
  return {
    maxLights,
    lit: glProgram(gl, LIT_VS, litFs(maxLights, derivatives)),
    flat: glProgram(gl, FLAT_VS, FLAT_FS),
    beam: glProgram(gl, BEAM_VS, BEAM_FS),
    sprite: glProgram(gl, SPRITE_VS, SPRITE_FS),
  };
}
