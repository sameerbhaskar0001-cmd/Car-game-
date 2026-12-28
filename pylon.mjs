// bridge_pylon_aframe.glb
import { createCanvas } from '@napi-rs/canvas';
import { Geo, grid, box, cyl, writeGLB } from '../lib/geo.mjs';
import { concreteTexture, steelTexture, J, P } from '../lib/tex.mjs';
import { makeNoise, clamp, smooth, mix } from '../lib/core.mjs';

function gratingTex() {
  const cv = createCanvas(256, 256), c = cv.getContext('2d');
  c.clearRect(0, 0, 256, 256);
  c.fillStyle = '#4a4d50';
  for (let i = 0; i < 8; i++) c.fillRect(i * 32, 0, 6, 256);       // load bars
  for (let i = 0; i < 16; i++) c.fillRect(0, i * 16 + 6, 256, 3);    // cross bars
  c.fillStyle = '#5d6165'; c.fillRect(0, 0, 256, 6); c.fillRect(0, 250, 256, 6);
  return P(cv.toBuffer('image/png'));
}

export async function buildPylon(outPath) {
  const N = makeNoise(515);
  const g = new Geo();
  const conc = g.prim('pylon_concrete'), steel = g.prim('steel'), grate = g.prim('grating'), red = g.prim('red');
  const wl = (x, z) => -8 + 0.45 * N.n3(x * 0.6, 0, z * 0.6);
  const colAt = (x, y, z) => {
    let s = 0.95;
    const below = smooth(wl(x, z) + 0.2, wl(x, z) - 0.6, y); // damp below waterline
    const band = smooth(wl(x, z) + 2.6, wl(x, z), y) * (1 - below); // wicking band above
    s *= 1 - 0.38 * below - 0.22 * band;
    s *= 1 - 0.16 * smooth(-12, -28, y);
    const drip = smooth(0.55, 0.85, N.n3(x * 1.7 + z * 2.1, y * 0.07, z * 0.4 + x * 0.3) * 0.5 + 0.5) * 0.18 * smooth(-4, 6, y);
    s *= 1 - drip;
    s *= 0.94 + 0.08 * (N.n3(x * 0.3, y * 0.15, z * 0.3) + 1) * 0.5 * 1.0;
    const gr = below * 0.35;
    return [s * (1 - gr * 0.5), s, s * (1 - gr * 0.55), 1];
  };
  // ---- leg parameters
  const xc = (y) => 10.2 * (1 - Math.max(0, y) / 33.5);
  const wL = (y) => mix(2.6, 1.6, clamp(y / 30));
  const tL = (y) => mix(7.2, 3.6, Math.pow(clamp(y / 30), 0.8));
  const headW = (y) => mix(3.8, 2.0, (y - 30) / 10.1);
  const headT = (y) => mix(3.6, 2.4, (y - 30) / 10.1);

  // generic chamfered-box loft. secs: [{y,cx,cz,w,t,c}]
  const loft = (prim, secs, o = {}) => {
    const ring = (s) => { const hw = s.w / 2, ht = s.t / 2, c = s.c; return [[hw - c, ht], [-hw + c, ht], [-hw, ht - c], [-hw, -ht + c], [-hw + c, -ht], [hw - c, -ht], [hw, -ht + c], [hw, ht - c]].map(([x, z]) => [s.cx + x, s.y, s.cz + z]); };
    const rings = secs.map(ring);
    for (let f = 0; f < 8; f++) {
      const per = f * 1.7;
      grid(prim, 1, secs.length - 1, (i, j) => { const p = rings[j][(f + i) % 8]; const u = (p[0] * 0.5 + p[2] * 0.5) / 4 + f * 0.37; return [p[0], p[1], p[2], u, -p[1] / 4, o.colFn ? o.colFn(p[0], p[1], p[2]) : o.col]; },
        (c, n) => { const s = secs.reduce((a, b) => Math.abs(b.y - c[1]) < Math.abs(a.y - c[1]) ? b : a); return (c[0] - s.cx) * n[0] + (c[2] - s.cz) * n[2]; });
    }
    if (o.capTop) { const r = rings[rings.length - 1]; const b = prim.count; r.forEach((p) => prim.v(p[0], p[1], p[2], 0, 1, 0, p[0] / 4, p[2] / 4, o.colFn ? o.colFn(...p) : o.col)); const st = prim.idx.length; for (let i = 1; i < 7; i++) prim.tri(b, b + i, b + i + 1); prim.orient(st, (c, n) => n[1]); prim.smooth(b, b + 8, st); }
    if (o.capBot) { const r = rings[0]; const b = prim.count; r.forEach((p) => prim.v(p[0], p[1], p[2], 0, -1, 0, p[0] / 4, p[2] / 4, o.colFn ? o.colFn(...p) : o.col)); const st = prim.idx.length; for (let i = 1; i < 7; i++) prim.tri(b, b + i, b + i + 1); prim.orient(st, (c, n) => -n[1]); prim.smooth(b, b + 8, st); }
  };
  // y stations with pour-lift grooves every 4 m
  const stations = (y0, y1, step, groove) => {
    const set = new Map(); const add = (y, inset) => set.set(+y.toFixed(3), inset);
    for (let y = y0; y <= y1 + 1e-6; y += step) add(y, 0);
    if (groove) for (let y = Math.ceil(y0 / 4) * 4; y <= y1; y += 4) { if (Math.abs(y) < 1e-6 || y === y0 || y === y1) continue; add(y - 0.2, 0); add(y - 0.08, 0.06); add(y + 0.08, 0.06); add(y + 0.2, 0); }
    return [...set.entries()].sort((a, b) => a[0] - b[0]);
  };
  for (const sx of [-1, 1]) {
    // pier below the deck
    const pier = stations(-22, 0, 1.0, true).map(([y, ins]) => ({ y, cx: sx * 10.2, cz: 0, w: 2.6 - ins, t: 7.2 - ins, c: 0.28 }));
    loft(conc, pier, { colFn: colAt });
    // leg above the deck
    const leg = stations(0, 30, 0.75, true).map(([y, ins]) => ({ y, cx: sx * xc(y), cz: 0, w: wL(y) - ins, t: tL(y) - ins, c: 0.28 }));
    loft(conc, leg, { colFn: colAt });
    // deck-level bearing collar (dark, rain-stained)
    // pile cap + footing, with chamfered top
    box(conc, [sx * 9.25, -25.5, 0], [4.5, 5, 7.2], { tile: 4, col: [0.62, 0.64, 0.62, 1] });
    box(conc, [sx * 9.7, -22.4, 0], [3.6, 1.2, 6.2], { tile: 4, col: [0.62, 0.64, 0.62, 1], skip: ['-y'] });
    // chamfered ribs along the z faces of the leg
    for (const sz of [-1, 1]) for (const dx of [-0.38, 0.38]) {
      const rs = stations(1.0, 29, 1.0, false).map(([y]) => ({ y, cx: sx * xc(y) + dx * wL(y) / 1.6, cz: sz * (tL(y) / 2 - 0.02), w: 0.34, t: 0.22, c: 0.07 }));
      loft(conc, rs, { colFn: colAt, capTop: true });
    }
  }
  // head block
  const head = stations(30, 40.1, 0.75, true).map(([y, ins]) => ({ y, cx: 0, cz: 0, w: headW(y) - ins, t: headT(y) - ins, c: 0.3 }));
  loft(conc, head, { colFn: colAt, capTop: true });
  // cross strut + catwalk
  { const y0 = 21.4, y1 = 22.6; const x = xc(22) - wL(22) / 2 + 0.3;
    box(conc, [0, (y0 + y1) / 2, 0], [x * 2, 1.2, 2.4], { tile: 4, col: [0.8, 0.82, 0.8, 1] });
    box(grate, [0, y1 + 0.03, 0], [x * 2 - 0.2, 0.05, 3.2], { tile: 1.0 });
    for (const sz of [-1, 1]) {
      for (let k = 0; k <= 8; k++) { const px = -x + 0.1 + (k / 8) * (2 * x - 0.2); cyl(steel, [px, y1 + 0.055, sz * 1.58], [px, y1 + 1.1, sz * 1.58], 0.025, 0.025, 6); }
      cyl(steel, [-x + 0.1, y1 + 1.1, sz * 1.58], [x - 0.1, y1 + 1.1, sz * 1.58], 0.03, 0.03, 6);
      cyl(steel, [-x + 0.1, y1 + 0.6, sz * 1.58], [x - 0.1, y1 + 0.6, sz * 1.58], 0.02, 0.02, 6);
    }
  }
  // apex platform around the head
  { const y = 34.0; const w = headW(y) / 2 + 0.85, t = headT(y) / 2 + 0.85;
    box(grate, [0, y, 0], [w * 2, 0.05, t * 2], { tile: 1.0 });
    box(steel, [0, y - 0.05, 0], [w * 2 + 0.1, 0.06, t * 2 + 0.1], { skip: ['+y'] });
    const post = (px, pz) => cyl(steel, [px, y + 0.03, pz], [px, y + 1.1, pz], 0.025, 0.025, 6);
    for (let k = 0; k <= 6; k++) { const px = -w + (k / 6) * 2 * w; post(px, -t); post(px, t); }
    for (let k = 1; k < 4; k++) { const pz = -t + (k / 4) * 2 * t; post(-w, pz); post(w, pz); }
    for (const [x0, z0, x1, z1] of [[-w, -t, w, -t], [-w, t, w, t], [-w, -t, -w, t], [w, -t, w, t]]) for (const hh of [1.1, 0.6]) cyl(steel, [x0, y + hh, z0], [x1, y + hh, z1], hh > 1 ? 0.03 : 0.02, hh > 1 ? 0.03 : 0.02, 6);
  }
  // ladders on the inner face of each leg (rails follow the lean)
  for (const sx of [-1, 1]) {
    const lx = (y) => sx * (xc(y) - wL(y) / 2 - 0.28);
    const y0 = 1.5, y1 = 22.6;
    for (const dz of [-0.3, 0.3]) cyl(steel, [lx(y0), y0, dz], [lx(y1), y1, dz], 0.03, 0.03, 6);
    for (let y = y0 + 0.3; y < y1; y += 0.3) { const x = lx(y); cyl(steel, [x, y, -0.3], [x, y, 0.3], 0.017, 0.017, 5, { caps: false }); }
    for (let y = 3; y < y1; y += 2.0) { const x = lx(y); box(steel, [sx * (xc(y) - wL(y) / 2 - 0.14), y, 0], [0.28, 0.05, 0.05]); }
  }
  // anchor saddle collars + stay sockets
  const collar = (cx, y, w, t, cz = 0, sockets = true) => {
    const h = 0.5, th = 0.12;
    box(steel, [cx, y, cz + t / 2 + th / 2 - 0.02], [w + 0.4, h, th]);
    box(steel, [cx, y, cz - t / 2 - th / 2 + 0.02], [w + 0.4, h, th]);
    for (const sx2 of [-1, 1]) box(steel, [cx + sx2 * (w / 2 + th / 2 - 0.02), y, cz], [th, h, t + 0.2]);
    box(steel, [cx, y + h / 2 + 0.03, cz + t / 2 + 0.05], [w + 0.5, 0.06, 0.22]);
    box(steel, [cx, y + h / 2 + 0.03, cz - t / 2 - 0.05], [w + 0.5, 0.06, 0.22]);
    for (const sz of [-1, 1]) for (const dx of [-0.35, 0.35]) {
      const ang = (22 + 14 * ((y * 7) % 3)) * Math.PI / 180; const x = cx + dx * w * 0.6, zs = cz + sz * (t / 2 + th);
      cyl(steel, [x, y, zs], [x, y - Math.sin(ang) * 0.95, zs + sz * Math.cos(ang) * 0.95], 0.17, 0.11, 10);
      cyl(steel, [x, y, zs], [x, y, zs + sz * 0.08], 0.24, 0.24, 10);
      for (let b = 0; b < 4; b++) { const a = (b / 4) * Math.PI * 2 + 0.78; cyl(steel, [x + Math.cos(a) * 0.19, y + Math.sin(a) * 0.19, zs + sz * 0.08], [x + Math.cos(a) * 0.19, y + Math.sin(a) * 0.19, zs + sz * 0.13], 0.025, 0.025, 6); }
    }
  };
  for (const sx of [-1, 1]) for (const y of [19.5, 22.5, 25.0, 27.5]) { if (y > 21.2 && y < 23.0) continue; collar(sx * xc(y), y, wL(y), tL(y)); }
  for (const y of [20.0, 24.5]) for (const sx of [-1, 1]) collar(sx * xc(y), y, wL(y), tL(y));
  for (const y of [31.0, 32.6, 36.2, 37.8]) collar(0, y, headW(y), headT(y));
  // cap, beacon (red) -------------------------------------------------------
  box(steel, [0, 40.15, 0], [headW(40.1) + 0.3, 0.1, headT(40.1) + 0.3]);
  cyl(steel, [0, 40.2, 0], [0, 40.42, 0], 0.55, 0.5, 14);
  cyl(red, [0, 40.42, 0], [0, 40.78, 0], 0.4, 0.4, 16, { caps: false });
  cyl(red, [0, 40.78, 0], [0, 41.0, 0], 0.4, 0.14, 16);
  for (let b = 0; b < 6; b++) { const a = (b / 6) * Math.PI * 2; cyl(steel, [Math.cos(a) * 0.43, 40.42, Math.sin(a) * 0.43], [Math.cos(a) * 0.43, 40.78, Math.sin(a) * 0.43], 0.02, 0.02, 5); }
  red.nodeName = 'bridge_beacon_top';
  conc.nodeName = 'bridge_pylon_aframe'; steel.nodeName = 'bridge_pylon_steel'; grate.nodeName = 'bridge_pylon_grating';
  // ---------------- materials ----------------
  const tcon = concreteTexture({ size: 1024, seed: 81, mode: 'board', boards: 16, tone: 0.78, drips: 0.8, rust: 0.4, stain: 0.5, nStrength: 20 });
  const tst = steelTexture({ size: 512, seed: 19 });
  const mats = {
    pylon_concrete: { base: tcon.base, normal: tcon.normal, orm: tcon.orm, rough: 1, metal: 0, factor: [1, 1, 1, 1] },
    steel: { base: tst.base, normal: tst.normal, orm: tst.orm, rough: 1, metal: 1, factor: [0.32, 0.33, 0.35, 1], normalScale: 0.6 },
    grating: { base: gratingTex(), rough: 0.6, metal: 0.7, alphaMode: 'MASK', alphaCutoff: 0.5, double: true, factor: [1, 1, 1, 1] },
    red: { factor: [0.55, 0.02, 0.015, 1], emissive: [1.0, 0.06, 0.03], rough: 0.3, metal: 0 },
  };
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
