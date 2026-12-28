// Core math, noise and 2D field utilities (all tileable) used by the asset generators.
import { createCanvas, ImageData } from '@napi-rs/canvas';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const fract = (x) => x - Math.floor(x);

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  return f;
}
export function hash1(n, seed = 0) {
  let h = (Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function hash2(x, y, seed = 0) { return hash1(Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663), seed); }

// ---------------------------------------------------------------- gradient noise
export function makeNoise(seed = 1) {
  const r = rng(seed);
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const a = (i / 256) * Math.PI * 2 + r() * 0.3; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // 2D, optionally periodic (px,py are integer lattice periods)
  function n2(x, y, px = 0, py = 0) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    let ix0 = px ? ((x0 % px) + px) % px : x0, ix1 = px ? (((x0 + 1) % px) + px) % px : x0 + 1;
    let iy0 = py ? ((y0 % py) + py) % py : y0, iy1 = py ? (((y0 + 1) % py) + py) % py : y0 + 1;
    ix0 &= 255; ix1 &= 255; iy0 &= 255; iy1 &= 255;
    const h00 = p[p[ix0] + iy0], h10 = p[p[ix1] + iy0], h01 = p[p[ix0] + iy1], h11 = p[p[ix1] + iy1];
    const d00 = gx[h00] * fx + gy[h00] * fy;
    const d10 = gx[h10] * (fx - 1) + gy[h10] * fy;
    const d01 = gx[h01] * fx + gy[h01] * (fy - 1);
    const d11 = gx[h11] * (fx - 1) + gy[h11] * (fy - 1);
    const u = fade(fx), v = fade(fy);
    return mix(mix(d00, d10, u), mix(d01, d11, u), v) * 1.41;
  }
  const g3 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
  function n3(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = x - X, fy = y - Y, fz = z - Z;
    const xi = X & 255, yi = Y & 255, zi = Z & 255;
    const u = fade(fx), v = fade(fy), w = fade(fz);
    const gr = (h, dx, dy, dz) => { const g = g3[h % 12]; return g[0] * dx + g[1] * dy + g[2] * dz; };
    const h = (a, b, c) => p[p[p[xi + a] + yi + b] + zi + c];
    return mix(
      mix(mix(gr(h(0,0,0), fx, fy, fz), gr(h(1,0,0), fx-1, fy, fz), u), mix(gr(h(0,1,0), fx, fy-1, fz), gr(h(1,1,0), fx-1, fy-1, fz), u), v),
      mix(mix(gr(h(0,0,1), fx, fy, fz-1), gr(h(1,0,1), fx-1, fy, fz-1), u), mix(gr(h(0,1,1), fx, fy-1, fz-1), gr(h(1,1,1), fx-1, fy-1, fz-1), u), v),
      w) * 0.9;
  }
  return { n2, n3 };
}

// non-tiling fbm helpers for geometry
export function fbm2(noise, x, y, oct = 5, gain = 0.5, lac = 2.0) {
  let a = 1, f = 1, s = 0, n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise.n2(x * f, y * f); n += a; a *= gain; f *= lac; }
  return s / n;
}
export function ridged2(noise, x, y, oct = 5, gain = 0.5, lac = 2.0) {
  let a = 1, f = 1, s = 0, n = 0, w = 1;
  for (let o = 0; o < oct; o++) {
    let v = 1 - Math.abs(noise.n2(x * f, y * f));
    v *= v; v *= w; w = clamp(v * 1.6);
    s += a * v; n += a; a *= gain; f *= lac;
  }
  return s / n;
}

// ---------------------------------------------------------------- Fields
export class Field {
  constructor(w, h, d) { this.w = w; this.h = h; this.d = d || new Float32Array(w * h); }
  at(x, y) { const w = this.w, h = this.h; return this.d[(((y % h) + h) % h) * w + (((x % w) + w) % w)]; }
  bil(u, v) { // u,v in pixel coords, wraps
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    return mix(mix(this.at(x0, y0), this.at(x0 + 1, y0), fx), mix(this.at(x0, y0 + 1), this.at(x0 + 1, y0 + 1), fx), fy);
  }
  map(fn) { const o = new Field(this.w, this.h); for (let i = 0; i < this.d.length; i++) o.d[i] = fn(this.d[i], i); return o; }
  normalize() {
    let lo = Infinity, hi = -Infinity;
    for (const v of this.d) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const s = 1 / (hi - lo || 1);
    for (let i = 0; i < this.d.length; i++) this.d[i] = (this.d[i] - lo) * s;
    return this;
  }
}
export function fbmField(w, h, { seed = 1, fx = 4, fy = 4, oct = 6, gain = 0.5, ridged = false, billow = false } = {}) {
  const noise = makeNoise(seed);
  const f = new Field(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 1, s = 0, n = 0, px = fx, py = fy, wt = 1;
    for (let o = 0; o < oct; o++) {
      let v = noise.n2((x / w) * px, (y / h) * py, px, py);
      if (ridged) { v = 1 - Math.abs(v); v *= v; v *= wt; wt = clamp(v * 1.5); v = v * 2 - 1; }
      else if (billow) v = Math.abs(v) * 2 - 1;
      s += a * v; n += a; a *= gain; px *= 2; py *= 2;
    }
    f.d[y * w + x] = s / n;
  }
  return f.normalize();
}
export function voronoi(w, h, cx, cy, seed = 1, jitter = 1) {
  const f1 = new Field(w, h), f2 = new Field(w, h), id = new Field(w, h);
  const pts = new Float32Array(cx * cy * 2);
  for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    pts[(j * cx + i) * 2] = 0.5 + (hash2(i, j, seed) - 0.5) * jitter;
    pts[(j * cx + i) * 2 + 1] = 0.5 + (hash2(i, j, seed + 77) - 0.5) * jitter;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x / w) * cx, v = (y / h) * cy, ci = Math.floor(u), cj = Math.floor(v);
    let d1 = 1e9, d2 = 1e9, best = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ni = ci + di, nj = cj + dj;
      const wi = ((ni % cx) + cx) % cx, wj = ((nj % cy) + cy) % cy;
      const px = ni + pts[(wj * cx + wi) * 2], py = nj + pts[(wj * cx + wi) * 2 + 1];
      const d = Math.hypot((px - u) * (w / cx), (py - v) * (h / cy)) / (w / cx);
      if (d < d1) { d2 = d1; d1 = d; best = wj * cx + wi; } else if (d < d2) d2 = d;
    }
    const k = y * w + x; f1.d[k] = d1; f2.d[k] = d2; id.d[k] = hash1(best, seed + 5);
  }
  return { f1, f2, id };
}
export function warp(f, wx, wy, amt) { // wx,wy in [0,1] fields; amt in pixels
  const o = new Field(f.w, f.h);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const k = y * f.w + x;
    o.d[k] = f.bil(x + (wx.d[k] - 0.5) * 2 * amt, y + (wy.d[k] - 0.5) * 2 * amt);
  }
  return o;
}
export function blur(f, r, passes = 2) {
  let a = f;
  for (let p = 0; p < passes; p++) {
    const t = new Field(f.w, f.h), o = new Field(f.w, f.h);
    const w = f.w, h = f.h, n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let s = 0; for (let k = -r; k <= r; k++) s += a.at(k, y);
      for (let x = 0; x < w; x++) { t.d[y * w + x] = s / n; s += a.at(x + r + 1, y) - a.at(x - r, y); }
    }
    for (let x = 0; x < w; x++) {
      let s = 0; for (let k = -r; k <= r; k++) s += t.at(x, k);
      for (let y = 0; y < h; y++) { o.d[y * w + x] = s / n; s += t.at(x, y + r + 1) - t.at(x, y - r); }
    }
    a = o;
  }
  return a;
}
// returns {nx,ny} slopes (per pixel) in tangent space convention: nx=-dh/dcol, ny=+dh/drow
export function normalMap(hf, strength) {
  const { w, h } = hf;
  const out = new Uint8ClampedArray(w * h * 4);
  const up = new Field(w, h); // "upness" = ny of normal (surface facing up in image)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (hf.at(x + 1, y) - hf.at(x - 1, y)) * 0.5 * strength;
    const dy = (hf.at(x, y + 1) - hf.at(x, y - 1)) * 0.5 * strength;
    let nx = -dx, ny = dy, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (y * w + x) * 4;
    out[k] = (nx * 0.5 + 0.5) * 255; out[k + 1] = (ny * 0.5 + 0.5) * 255; out[k + 2] = (nz * 0.5 + 0.5) * 255; out[k + 3] = 255;
    up.d[y * w + x] = ny;
  }
  return { rgba: out, up };
}

// ---------------------------------------------------------------- image encode
export function makeImage(w, h, fn) { // fn(x,y,k)->[r,g,b] 0..1 (linear-as-stored)
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y, y * w + x), k = (y * w + x) * 4;
    a[k] = c[0] * 255; a[k + 1] = c[1] * 255; a[k + 2] = c[2] * 255; a[k + 3] = 255;
  }
  return a;
}
export function encode(rgba, w, h, type = 'png', q = 85) {
  const cv = createCanvas(w, h);
  cv.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return type === 'png' ? cv.toBuffer('image/png') : cv.toBuffer('image/jpeg', q);
}
export const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
export const srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
// Colors in the generators are authored in LINEAR albedo, converted to sRGB for storage.
export function packBase(w, h, fn, q = 86) {
  const a = makeImage(w, h, (x, y, k) => { const c = fn(x, y, k); return [lin2srgb(clamp(c[0])), lin2srgb(clamp(c[1])), lin2srgb(clamp(c[2]))]; });
  return encode(a, w, h, 'jpeg', q);
}
export function packORM(w, h, fn, q = 88) {
  return encode(makeImage(w, h, (x, y, k) => fn(x, y, k).map((v) => clamp(v))), w, h, 'jpeg', q);
}
export function packNormal(rgba, w, h) { return encode(rgba, w, h, 'png'); }
