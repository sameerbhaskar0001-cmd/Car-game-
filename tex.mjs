// Procedural tileable PBR texture recipes (baseColor sRGB, normal linear, ORM linear). Albedo authored in linear light.
import { Field, fbmField, voronoi, warp, blur, normalMap, packBase, packORM, packNormal, clamp, mix, smooth, hash1, hash2 } from './core.mjs';
import { createCanvas } from '@napi-rs/canvas';

const m3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const J = (b) => ({ buf: b, mime: 'image/jpeg' });
const P = (b) => ({ buf: b, mime: 'image/png' });

function finish(W, H, height, nStrength, colorFn, ormFn, { q = 86 } = {}) {
  const { rgba, up } = normalMap(height, nStrength);
  const base = packBase(W, H, (x, y, k) => colorFn(x, y, k, up.d[k]), q);
  const orm = packORM(W, H, (x, y, k) => ormFn(x, y, k, up.d[k]), 88);
  return { base: J(base), normal: P(packNormal(rgba, W, H)), orm: J(orm) };
}

// ---------------------------------------------------------------- layered slate/granite rock
export function rockTexture({ size = 1024, seed = 1, layers = 9, moss = 0.4, dark = 1.0, nStrength = 30 } = {}) {
  const W = size, H = size;
  const wA = fbmField(W, H, { seed, fx: 3, fy: 3, oct: 4 }), wB = fbmField(W, H, { seed: seed + 1, fx: 3, fy: 3, oct: 4 });
  const detail = fbmField(W, H, { seed: seed + 2, fx: 8, fy: 8, oct: 6, ridged: true });
  const broad = fbmField(W, H, { seed: seed + 3, fx: 2, fy: 2, oct: 3 });
  const fine = fbmField(W, H, { seed: seed + 4, fx: 48, fy: 48, oct: 3 });
  const colorN = fbmField(W, H, { seed: seed + 6, fx: 5, fy: 5, oct: 5 });
  const streak = fbmField(W, H, { seed: seed + 7, fx: 36, fy: 3, oct: 4 });
  const mossN = fbmField(W, H, { seed: seed + 8, fx: 16, fy: 16, oct: 5 });
  const vor = voronoi(W, H, 4, 9, seed + 5);
  const crackRaw = new Field(W, H);
  for (let i = 0; i < crackRaw.d.length; i++) crackRaw.d[i] = (1 - smooth(0.0, 0.045, vor.f2.d[i] - vor.f1.d[i])) * smooth(0.35, 0.6, vor.id.d[i] * 0.6 + broad.d[i] * 0.5);
  const crack = warp(crackRaw, wA, wB, 46);
  const hgt = new Field(W, H); const lay = new Field(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    const L = (y / H) * layers + (wA.d[k] - 0.5) * 1.7 + (broad.d[k] - 0.5) * 1.1;
    const id = Math.floor(L), fr = L - id;
    const idw = ((id % layers) + layers) % layers;
    const r = hash1(idw, seed);
    const ledge = fr < 0.86 ? Math.pow(fr / 0.86, 0.7) : 1 - ((fr - 0.86) / 0.14) * 0.92;
    lay.d[k] = r;
    hgt.d[k] = 0.8 * ledge * (0.5 + 0.5 * r) + 0.26 * detail.d[k] + 0.12 * vor.id.d[k] - 0.3 * crack.d[k] + 0.05 * fine.d[k];
  }
  hgt.normalize();
  const bl = blur(hgt, 7, 2);
  return finish(W, H, hgt, nStrength, (x, y, k, up) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 4.0 - crack.d[k] * 0.2, 0.2, 1);
    const t = clamp(0.25 + 0.75 * colorN.d[k] + (vor.id.d[k] - 0.5) * 0.25);
    let c = m3([0.075, 0.074, 0.075], [0.2, 0.195, 0.19], t * dark);
    const lt = (lay.d[k] - 0.5) * 0.04; c = [c[0] + lt, c[1] + lt * 0.7, c[2] + lt * 0.2];
    const edge = smooth(0.0, 0.06, hgt.d[k] - bl.d[k]);
    c = c.map((v) => v + 0.06 * edge);
    const damp = smooth(0.6, 0.82, streak.d[k]) * (0.45 + 0.55 * broad.d[k]);
    c = c.map((v) => v * (1 - 0.55 * damp));
    const mm = smooth(0.1, 0.6, up) * smooth(0.5, 0.68, mossN.d[k]) * moss + smooth(0.25, 0.9, cav * 6) * smooth(0.55, 0.7, mossN.d[k]) * moss * 0.6;
    c = m3(c, [0.04, 0.085, 0.02], clamp(mm * 1.2));
    const lich = smooth(0.74, 0.8, fine.d[k]) * 0.22 * (1 - mm);
    c = m3(c, [0.17, 0.19, 0.14], lich);
    return c.map((v) => v * Math.pow(ao, 0.7));
  }, (x, y, k, up) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 5.0 - crack.d[k] * 0.5, 0.1, 1);
    const damp = smooth(0.6, 0.82, streak.d[k]);
    return [ao, 0.94 + 0.06 * fine.d[k] - 0.03 * damp, 0];
  });
}

// ---------------------------------------------------------------- concrete (board formed / panel / smooth)
export function concreteTexture({ size = 1024, seed = 3, mode = 'board', boards = 16, tone = 1.0, drips = 0.6, rust = 0.25, stain = 0.5, nStrength = 18, joints = 4 } = {}) {
  const W = size, H = size;
  const pores = fbmField(W, H, { seed, fx: 64, fy: 64, oct: 3 });
  const mott = fbmField(W, H, { seed: seed + 1, fx: 4, fy: 4, oct: 5 });
  const grain = fbmField(W, H, { seed: seed + 2, fx: 3, fy: 96, oct: 3 });
  const streak = fbmField(W, H, { seed: seed + 3, fx: 56, fy: 2, oct: 4 });
  const rustN = fbmField(W, H, { seed: seed + 4, fx: 40, fy: 2, oct: 3 });
  const algae = fbmField(W, H, { seed: seed + 5, fx: 10, fy: 10, oct: 5 });
  const hgt = new Field(W, H); const seam = new Field(W, H);
  const bh = H / boards;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    let h = 0.18 * pores.d[k], s = 0;
    if (mode === 'board') {
      const row = Math.floor(y / bh), fy = (y - row * bh) / bh;
      const off = hash1(row, seed) * W; // staggered end joints
      const jx = ((x + off) % (W / 3.0)) / (W / 3.0);
      const g = grain.d[k] * (0.5 + hash1(row, seed + 9));
      const edge = smooth(0.0, 0.05, fy) * smooth(1.0, 0.95, fy);
      const jedge = smooth(0.0, 0.012, jx) * smooth(1.0, 0.988, jx);
      h += 0.2 * g * edge + 0.1 * hash1(row, seed + 2) * edge;
      s = 1 - edge * jedge;
      h -= 0.55 * s;
    } else if (mode === 'panel') {
      const px = (x / W * joints) % 1, py = (y / H * joints) % 1;
      const e = Math.min(px, 1 - px, py, 1 - py);
      s = 1 - smooth(0.0, 0.012, e);
      h -= 0.5 * s;
      for (const [cx, cy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const d = Math.hypot((px - cx) * W / joints, (py - cy) * H / joints);
        const hole = 1 - smooth(5, 8, d); h -= 0.4 * hole; s = Math.max(s, hole * 0.8);
      }
    }
    hgt.d[k] = h; seam.d[k] = s;
  }
  hgt.normalize();
  const bl = blur(hgt, 5, 2);
  return finish(W, H, hgt, nStrength, (x, y, k, up) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 3.0 - seam.d[k] * 0.55, 0.2, 1);
    let v = (0.12 + 0.07 * mott.d[k] + 0.03 * (pores.d[k] - 0.5)) * tone;
    let c = [v * 1.0, v * 1.01, v * 1.03];
    const dr = smooth(0.6, 0.85, streak.d[k]) * drips;
    c = c.map((q) => q * (1 - 0.5 * dr));
    const rs = smooth(0.72, 0.9, rustN.d[k]) * rust * smooth(0.45, 0.7, mott.d[k]);
    c = m3(c, [0.12, 0.055, 0.03], rs * 0.7);
    const al = smooth(0.66, 0.82, algae.d[k]) * stain * 0.3;
    c = m3(c, [0.06, 0.09, 0.04], al);
    c = c.map((q) => q * (1 - 0.45 * pores.d[k] * smooth(0.6, 0.9, pores.d[k])));
    return c.map((q) => q * Math.pow(ao, 0.8));
  }, (x, y, k) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 3.0 - seam.d[k] * 0.6, 0.15, 1);
    return [ao, 0.8 + 0.15 * pores.d[k] - 0.08 * smooth(0.6, 0.85, streak.d[k]) * drips, 0];
  });
}

// ---------------------------------------------------------------- glossy ceramic safety tile
export function tileTexture({ size = 1024, seed = 9, n = 8 } = {}) {
  const W = size, H = size;
  const mott = fbmField(W, H, { seed, fx: 6, fy: 6, oct: 4 });
  const fine = fbmField(W, H, { seed: seed + 1, fx: 64, fy: 64, oct: 3 });
  const hgt = new Field(W, H); const grout = new Field(W, H);
  const cw = W / n;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    const cx = Math.floor(x / cw), cy = Math.floor(y / cw);
    const fx = (x / cw) - cx, fy = (y / cw) - cy;
    const e = Math.min(fx, 1 - fx, fy, 1 - fy);
    const g = 1 - smooth(0.02, 0.06, e);
    grout.d[k] = g;
    hgt.d[k] = 1 - g * 0.9 + 0.05 * fine.d[k] + 0.03 * hash2(cx, cy, seed) * (1 - g) - smooth(0.06, 0.0, e) * 0.0;
  }
  hgt.normalize();
  return finish(W, H, hgt, 10, (x, y, k) => {
    const cx = Math.floor(x / cw), cy = Math.floor(y / cw);
    const tint = 0.9 + 0.2 * hash2(cx, cy, seed);
    let c = m3([0.5, 0.52, 0.5], [0.68, 0.69, 0.66], clamp(mott.d[k] * 0.8 + 0.1)).map((q) => q * tint);
    c = m3(c, [0.09, 0.09, 0.09], grout.d[k]);
    return c.map((q) => q * (1 - 0.25 * grout.d[k]) * (0.92 + 0.08 * fine.d[k]));
  }, (x, y, k) => [1 - grout.d[k] * 0.5, 0.82 * grout.d[k] + (1 - grout.d[k]) * (0.2 + 0.08 * fine.d[k]), 0]);
}

// ---------------------------------------------------------------- galvanized / dark steel (tileable)
export function steelTexture({ size = 512, seed = 5, dark = false } = {}) {
  const W = size, H = size;
  const vor = voronoi(W, H, 9, 9, seed);
  const fine = fbmField(W, H, { seed, fx: 32, fy: 32, oct: 4 });
  const scr = fbmField(W, H, { seed: seed + 1, fx: 2, fy: 80, oct: 3 });
  const rustN = fbmField(W, H, { seed: seed + 2, fx: 12, fy: 12, oct: 5 });
  const hgt = new Field(W, H);
  for (let i = 0; i < hgt.d.length; i++) hgt.d[i] = 0.5 * fine.d[i] + 0.3 * scr.d[i] + 0.2 * vor.id.d[i];
  hgt.normalize();
  return finish(W, H, hgt, 3.5, (x, y, k) => {
    const sp = 0.78 + 0.22 * vor.id.d[k];
    let c = dark ? [0.05, 0.052, 0.056] : [0.52, 0.54, 0.57];
    c = c.map((v) => v * sp * (0.92 + 0.12 * fine.d[k]));
    const rs = smooth(0.7, 0.9, rustN.d[k]) * 0.5;
    return m3(c, [0.16, 0.07, 0.035], rs);
  }, (x, y, k) => {
    const rs = smooth(0.7, 0.9, rustN.d[k]) * 0.5;
    return [0.95, mix(dark ? 0.5 : 0.38, 0.85, rs) + 0.1 * fine.d[k], mix(dark ? 0.7 : 0.88, 0.1, rs)];
  }, { q: 88 });
}

// ---------------------------------------------------------------- gabion / wire basket stone retaining wall
export function gabionTexture({ size = 1024, seed = 21 } = {}) {
  const W = size, H = size;
  const vor = voronoi(W, H, 16, 16, seed, 0.9);
  const vor2 = voronoi(W, H, 34, 34, seed + 3, 1.0);
  const colorN = fbmField(W, H, { seed, fx: 6, fy: 6, oct: 4 });
  const fine = fbmField(W, H, { seed: seed + 1, fx: 60, fy: 60, oct: 3 });
  const mossN = fbmField(W, H, { seed: seed + 2, fx: 14, fy: 14, oct: 5 });
  const hgt = new Field(W, H); const wire = new Field(W, H); const gap = new Field(W, H);
  const cell = W / 8; // 8 baskets-cells per tile, wire lines every cell
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    const d = vor.f1.d[k], d2 = vor2.f1.d[k];
    const dome = 1 - smooth(0.0, 0.55, d * 0.9 + d2 * 0.6);
    const gp = smooth(0.34, 0.55, (vor.f1.d[k] / Math.max(vor.f2.d[k], 0.001))) * 0.9 + smooth(0.8, 1.2, d2) * 0.2;
    gap.d[k] = clamp(gp);
    const lx = Math.abs(((x + cell / 2) % cell) - cell / 2), ly = Math.abs(((y + cell / 2) % cell) - cell / 2);
    const wr = Math.max(1 - smooth(1.5, 4.5, lx), 1 - smooth(1.5, 4.5, ly));
    wire.d[k] = wr;
    hgt.d[k] = 0.55 * dome * (1 - gap.d[k] * 0.7) + 0.15 * fine.d[k] + 0.35 * wr + 0.15 * vor.id.d[k];
  }
  hgt.normalize();
  const bl = blur(hgt, 6, 2);
  return finish(W, H, hgt, 26, (x, y, k, up) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 4.5 - gap.d[k] * 0.5, 0.1, 1);
    const t = clamp(vor.id.d[k] * 0.7 + 0.3 * colorN.d[k]);
    let c = m3([0.07, 0.072, 0.078], [0.25, 0.235, 0.22], t);
    if (vor2.id.d[k] > 0.8) c = m3(c, [0.2, 0.17, 0.14], 0.5);
    c = c.map((v) => v * (0.85 + 0.25 * fine.d[k]));
    c = m3(c, [0.04, 0.08, 0.02], smooth(0.62, 0.74, mossN.d[k]) * 0.5 * smooth(0.0, 0.6, up + 0.2));
    c = m3(c, [0.12, 0.125, 0.13], wire.d[k] * 0.6);
    return c.map((v) => v * Math.pow(ao, 0.8));
  }, (x, y, k) => {
    const cav = bl.d[k] - hgt.d[k];
    const ao = clamp(1 - cav * 4.5 - gap.d[k] * 0.5, 0.08, 1);
    return [ao, mix(0.92, 0.5, wire.d[k]), wire.d[k] * 0.8];
  });
}

// ---------------------------------------------------------------- 2048x1024 alpine ring rock (seamless both axes)
export function alpineRockTexture({ seed = 77 } = {}) {
  const W = 2048, H = 1024;
  const wA = fbmField(W, H, { seed, fx: 4, fy: 2, oct: 4 }), wB = fbmField(W, H, { seed: seed + 1, fx: 4, fy: 2, oct: 4 });
  const ridge = fbmField(W, H, { seed: seed + 2, fx: 10, fy: 5, oct: 6, ridged: true });
  const gully = fbmField(W, H, { seed: seed + 3, fx: 44, fy: 4, oct: 5, ridged: true }); // vertical scoring
  const fine = fbmField(W, H, { seed: seed + 4, fx: 96, fy: 48, oct: 3 });
  const col = fbmField(W, H, { seed: seed + 5, fx: 8, fy: 4, oct: 5 });
  const strat = fbmField(W, H, { seed: seed + 6, fx: 3, fy: 28, oct: 3 });
  const hgt = new Field(W, H);
  for (let i = 0; i < hgt.d.length; i++) hgt.d[i] = 0.4 * ridge.d[i] + 0.3 * gully.d[i] + 0.15 * strat.d[i] + 0.1 * fine.d[i];
  const hw = warp(hgt, wA, wB, 30).normalize();
  const bl = blur(hw, 10, 2);
  return finish(W, H, hw, 22, (x, y, k, up) => {
    const cav = bl.d[k] - hw.d[k];
    const ao = clamp(1 - cav * 4.2, 0.2, 1);
    // normalized so that mean ~0.7 (vertex colors do the macro tint: granite ~0.5, forest, snow)
    let c = m3([0.46, 0.46, 0.48], [0.95, 0.94, 0.92], clamp(0.2 + 0.7 * hw.d[k] + (col.d[k] - 0.5) * 0.4));
    c = m3(c, [0.62, 0.55, 0.48], smooth(0.55, 0.75, col.d[k]) * 0.35); // warm iron-stained bands
    c = m3(c, [0.5, 0.5, 0.52], smooth(0.2, 0.6, up) * 0.0);
    return c.map((v) => v * Math.pow(ao, 0.75) * (0.9 + 0.2 * fine.d[k]));
  }, (x, y, k) => {
    const cav = bl.d[k] - hw.d[k];
    return [clamp(1 - cav * 4.2, 0.2, 1), 0.97 + 0.03 * fine.d[k], 0];
  }, { q: 84 });
}

// ---------------------------------------------------------------- small helpers: flat color material textures
export function solidPng(w, h, rgb) {
  const cv = createCanvas(w, h); const c = cv.getContext('2d'); c.fillStyle = `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})`; c.fillRect(0, 0, w, h);
  return P(cv.toBuffer('image/png'));
}
export { J, P };
