// sky/*.jpg  2048x1024 equirectangular, seamless (functions of view direction only)
import fs from 'node:fs';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { makeNoise, fbm2, clamp, smooth, mix, hash2 } from '../lib/core.mjs';

const W = 2048, H = 1024;
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const dirOf = (az, el) => [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];

function render(name, cfg) {
  const N = makeNoise(cfg.seed), N2 = makeNoise(cfg.seed + 9);
  const sun = dirOf(cfg.sunAz, cfg.sunEl);
  const out = new Uint8ClampedArray(W * H * 4);
  const ring = (az, f, o) => N2.n3(Math.cos(az) * f, Math.sin(az) * f, o);
  const cloud = (px, pz) => {
    const x = px * cfg.sx, z = pz * cfg.sz;
    const base = fbm2(N, x, z, 6, 0.5) * 0.5 + 0.5;
    const cell = Math.abs(fbm2(N2, x * 2.2 + 7, z * 2.2, 4, 0.55));
    return base * 0.8 + (0.5 - cell) * 0.28 + 0.1 * (fbm2(N, x * 0.3 + 40, z * 0.3, 2) );
  };
  for (let j = 0; j < H; j++) {
    const el = Math.PI / 2 - ((j + 0.5) / H) * Math.PI;
    for (let i = 0; i < W; i++) {
      const az = ((i + 0.5) / W) * Math.PI * 2;
      const d = dirOf(az, el);
      const sd = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
      let c = cfg.sky(d, sd, az);
      if (d[1] > 0.0) {
        const k = 1 / (d[1] + 0.16);
        const px = d[0] * k, pz = d[2] * k;
        const dens = cloud(px, pz);
        const a = smooth(cfg.cov - 0.06, cfg.cov + cfg.soft, dens) * smooth(0.0, 0.07, d[1]) ;
        if (a > 0.003) {
          const sx2 = sun[0] / Math.max(0.2, sun[1] + 0.3), sz2 = sun[2] / Math.max(0.2, sun[1] + 0.3);
          const d2 = cloud(px + sx2 * 0.14, pz + sz2 * 0.14);
          const lit = clamp(0.55 + (dens - d2) * cfg.shadeK + (dens - cfg.cov) * 0.6);
          const cc = cfg.cloudCol(lit, sd, d, dens);
          c = c.map((v, q) => mix(v, cc[q], a * cfg.opacity));
        }
      }
      if (cfg.horizon) c = cfg.horizon(d, az, c, ring);
      const k = (j * W + i) * 4; const n = (hash2(i, j, 5) - 0.5) * 0.004;
      for (let q = 0; q < 3; q++) { const v = 1 - Math.exp(-(c[q] + n) * cfg.exposure); out[k + q] = Math.pow(clamp(v), 1 / 2.2) * 255; }
      out[k + 3] = 255;
    }
  }
  const cv = createCanvas(W, H); cv.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0);
  fs.writeFileSync(name, cv.toBuffer('image/jpeg', 90));
}

const mtn = (layers, ground) => (d, az, c, ring) => {
  const el = Math.asin(d[1]);
  if (el > 0.5) return c;
  const gcol = ground;
  for (const L of layers) {
    const h = L.base + L.amp * (0.65 * ring(az, L.f1, L.o) + 0.35 * Math.abs(ring(az, L.f2, L.o + 3)) * 2 - 0.2);
    if (el < h) {
      const snow = smooth(h - L.snowBand, h - L.snowBand * 0.25, el) * L.snow * (0.55 + 0.45 * ring(az, 14, L.o + el * 9));
      let m = L.col.map((v, q) => mix(v, L.fogCol[q], L.fog));
      m = m.map((v, q) => mix(v, L.snowCol[q], snow));
      const shade = 0.82 + 0.36 * (ring(az, 10, L.o + 9 + el * 14) * 0.5 + 0.5);
      m = m.map((v) => v * shade);
      const gt = smooth(-0.02, -0.25, el); // fade into smooth ground haze below the horizon
      return m.map((v, q) => mix(v, gcol[q], gt));
    }
  }
  return c;
};

// ---- day
render('pack/sky/alpine_day.jpg', {
  seed: 5, sunAz: 2.1, sunEl: 0.85, sx: 0.9, sz: 0.9, cov: 0.5, soft: 0.2, shadeK: 3.2, opacity: 1.0, exposure: 1.15,
  sky: (d, sd) => {
    const y = Math.max(d[1], 0); const hz = Math.pow(1 - y, 4.0);
    let c = [mix(0.08, 0.5, hz), mix(0.2, 0.68, hz), mix(0.55, 0.95, hz)];
    c = c.map((v, q) => v + [1.0, 0.85, 0.55][q] * (Math.pow(Math.max(0, sd), 8) * 0.18 + Math.pow(Math.max(0, sd), 800) * 6));
    if (d[1] < 0) { const t = clamp(-d[1] * 4); c = c.map((v, q) => mix(v, [0.1, 0.14, 0.17][q], t)); }
    return c;
  },
  cloudCol: (lit, sd, d) => { const s = [0.45, 0.52, 0.66], l = [1.9, 1.85, 1.75]; const rim = Math.pow(Math.max(0, sd), 6) * 0.35; return s.map((v, q) => mix(v, l[q], lit) + rim); },
  horizon: mtn([
    { base: 0.07, amp: 0.13, f1: 3, f2: 7, o: 1, col: [0.16, 0.19, 0.24], fogCol: [0.5, 0.64, 0.8], fog: 0.62, snow: 0.7, snowBand: 0.03, snowCol: [0.8, 0.85, 0.95] },
    { base: 0.03, amp: 0.09, f1: 4, f2: 9, o: 7, col: [0.09, 0.11, 0.14], fogCol: [0.5, 0.64, 0.8], fog: 0.35, snow: 0.4, snowBand: 0.03, snowCol: [0.6, 0.66, 0.75] },
    { base: -0.005, amp: 0.05, f1: 6, f2: 13, o: 14, col: [0.035, 0.055, 0.04], fogCol: [0.4, 0.55, 0.65], fog: 0.15, snow: 0, snowBand: 0.01, snowCol: [1, 1, 1] },
  ], [0.12, 0.16, 0.14]),
});
// ---- sunset
render('pack/sky/alpine_sunset.jpg', {
  seed: 23, sunAz: 4.3, sunEl: 0.07, sx: 0.8, sz: 1.1, cov: 0.52, soft: 0.22, shadeK: 3.5, opacity: 0.95, exposure: 0.95,
  sky: (d, sd) => {
    const y = Math.max(d[1], 0);
    const zen = [0.015, 0.04, 0.2], mid = [0.12, 0.14, 0.36], hor = [0.75, 0.38, 0.3];
    let c = y < 0.35 ? zen.map((v, q) => 0) : zen; const t1 = Math.pow(1 - y, 2.6), t2 = Math.pow(1 - y, 9);
    c = zen.map((v, q) => mix(mix(v, mid[q], t1), hor[q], t2));
    const g = Math.max(0, sd);
    c = c.map((v, q) => v + [1.6, 0.62, 0.2][q] * (Math.pow(g, 5) * 0.55 + Math.pow(g, 40) * 0.8 + Math.pow(g, 1500) * 14) * (1.0 - 0.6 * y));
    if (d[1] < 0) { const t = clamp(-d[1] * 5); c = c.map((v, q) => mix(v, [0.07, 0.05, 0.08][q], t)); }
    return c;
  },
  cloudCol: (lit, sd, d) => { const g = Math.pow(Math.max(0, sd), 1.5); const sh = [0.18, 0.12, 0.28], l = [2.4, 1.05, 0.5], pk = [1.2, 0.55, 0.6]; return sh.map((v, q) => mix(mix(v, pk[q], 0.5 * (1 - lit) * g + 0.2), l[q], lit * (0.35 + 0.65 * g))); },
  horizon: mtn([
    { base: 0.06, amp: 0.12, f1: 3, f2: 7, o: 3, col: [0.04, 0.035, 0.06], fogCol: [0.55, 0.25, 0.25], fog: 0.45, snow: 0.7, snowBand: 0.03, snowCol: [0.9, 0.5, 0.45] },
    { base: 0.0, amp: 0.07, f1: 4, f2: 9, o: 8, col: [0.015, 0.015, 0.03], fogCol: [0.4, 0.18, 0.22], fog: 0.25, snow: 0.2, snowBand: 0.03, snowCol: [0.5, 0.3, 0.3] },
  ], [0.06, 0.04, 0.07]),
});
// ---- storm
render('pack/sky/alpine_storm.jpg', {
  seed: 41, sunAz: 1.0, sunEl: 0.25, sx: 0.9, sz: 0.9, cov: 0.4, soft: 0.2, shadeK: 4.2, opacity: 1.0, exposure: 1.0,
  sky: (d, sd, az) => {
    const y = Math.max(d[1], 0); const hz = Math.pow(1 - y, 6);
    let c = [mix(0.05, 0.55, hz), mix(0.065, 0.66, hz), mix(0.085, 0.8, hz)];
    if (d[1] < 0) { const t = clamp(-d[1] * 3); c = c.map((v, q) => mix(v, [0.05, 0.06, 0.07][q], t)); }
    return c;
  },
  cloudCol: (lit, sd, d, dens) => { const sh = [0.035, 0.04, 0.052], l = [0.42, 0.46, 0.53]; const edge = Math.pow(Math.max(0, sd), 4) * 0.6; const t = Math.pow(lit, 1.4); return sh.map((v, q) => mix(v, l[q], t) + edge * [0.9, 0.95, 1.0][q] * t); },
  horizon: (d, az, c, ring) => {
    const el = Math.asin(Math.max(-1, Math.min(1, d[1])));
    if (el > 0.5) return c;
    const brk = smooth(0.1, 0.55, ring(az, 3, 2) * 0.5 + 0.5 + 0.2 * ring(az, 9, 5)); // bright breaks along the horizon
    const band = Math.exp(-Math.pow((el - 0.045) / 0.05, 2)) * brk;
    c = c.map((v, q) => v + band * [0.95, 1.15, 1.45][q]);
    const m = mtn([{ base: 0.03, amp: 0.1, f1: 3, f2: 8, o: 4, col: [0.03, 0.04, 0.05], fogCol: [0.2, 0.25, 0.3], fog: 0.4, snow: 0.3, snowBand: 0.03, snowCol: [0.35, 0.4, 0.45] }], [0.05, 0.06, 0.07]);
    return m(d, az, c, ring);
  },
});
console.log('sky done');
