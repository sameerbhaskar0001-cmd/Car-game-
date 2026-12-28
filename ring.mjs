// alpine_mountain_ring.glb
import { Geo, grid, writeGLB } from '../lib/geo.mjs';
import { makeNoise, clamp, smooth, mix, ridged2, fbm2 } from '../lib/core.mjs';

export async function buildRing(outPath, tex) {
  const N = makeNoise(31), N2 = makeNoise(32), N3 = makeNoise(33);
  const g = new Geo();
  const prim = g.prim('mountain_ring');
  const NT = 360, NI = 22, NO = 10, NR = NI + NO;
  const R_IN = 220, R_OUT = 325, Y_BOT = -25, YMIN = 65, YMAX = 135;
  const circ = (n, th, f, z = 0) => n.n3(Math.cos(th) * f, Math.sin(th) * f, z);
  // crest height / radius around the circle
  const raw = [];
  for (let i = 0; i < NT; i++) {
    const th = (i / NT) * Math.PI * 2;
    let v = 0, a = 1, f = 1.3, s = 0;
    for (let o = 0; o < 6; o++) { const q = circ(N, th, f * 1.7, o * 3.7); v += a * (o > 2 ? 1 - Math.abs(q) * 2 : q); s += a; a *= 0.52; f *= 2; }
    raw.push(v / s);
  }
  const lo = Math.min(...raw), hi = Math.max(...raw);
  const hc = raw.map((v) => YMIN + (YMAX - YMIN) * Math.pow((v - lo) / (hi - lo), 1.15));
  const rc = [];
  for (let i = 0; i < NT; i++) { const th = (i / NT) * Math.PI * 2; rc.push(268 + 26 * circ(N2, th, 2.2) + 9 * circ(N2, th, 6, 5) - 0.12 * (hc[i] - 100)); }
  const gully = (th, t, A, B, off) => {
    let v = 0, a = 1, s = 0, f = 1;
    for (let o = 0; o < 4; o++) { const q = 1 - Math.abs(N3.n3(Math.cos(th) * A * f, Math.sin(th) * A * f, t * B * f + off)); v += a * q * q; s += a; a *= 0.5; f *= 2; }
    return v / s;
  };
  const prof = (i, j) => { // returns [r, y, s?]
    const ii = ((i % NT) + NT) % NT, th = (ii / NT) * Math.PI * 2;
    if (j <= NI) {
      const t = j / NI, r = mix(R_IN, rc[ii], t);
      const D = gully(th, t, 12, 2.4, 0);
      const bench = 0.12 * smooth(0.15, 0.5, t) * (1 - smooth(0.5, 0.8, t)) * N2.n3(Math.cos(th) * 9, Math.sin(th) * 9, 4);
      let y = 0.8 + (hc[ii] - 0.8) * Math.pow(t, 1.55 - 0.25 * smooth(0.3, 0.9, t));
      y *= 1 - 0.62 * Math.pow(D, 1.4) * Math.sin(Math.PI * Math.min(1, t * 1.12)) * smooth(0.12, 0.45, t) + bench;
      y += 6 * fbm2(N, Math.cos(th) * 60 + t * 3, Math.sin(th) * 60 + t * 3, 3) * Math.sin(Math.PI * t);
      return [r, Math.min(y, hc[ii]), t];
    }
    const s = (j - NI) / NO, r = mix(rc[ii], R_OUT, s);
    const D = gully(th, s, 10, 2.0, 11);
    let y = 4 + (hc[ii] - 4) * Math.pow(1 - s, 1.25);
    y *= 1 - 0.3 * D * Math.sin(Math.PI * s);
    y += 5 * fbm2(N, Math.cos(th) * 40 + 9, Math.sin(th) * 40, 3) * Math.sin(Math.PI * s);
    return [r, Math.min(y, hc[ii]), s];
  };
  // arc length along column for uv.v
  const arc = [];
  const P = [];
  for (let i = 0; i <= NT; i++) {
    const col = [], cum = [];
    let acc = 0, prev = null;
    for (let j = 0; j <= NR; j++) { const p = prof(i, j); col.push(p); if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]); cum.push(acc); prev = p; }
    P.push(col); arc.push(cum);
  }
  const base = grid(prim, NT, NR, (i, j) => {
    const th = ((i % NT) / NT) * Math.PI * 2; const p = P[i][j];
    return [Math.cos(th) * p[0], p[1], Math.sin(th) * p[0], (i / NT) * 6, (arc[i % NT][j] + 25) / 141, [1, 1, 1, 1]];
  }, (c, n) => n[1]);
  const V = (i, j) => base + j * (NT + 1) + i;
  // ---- macro vertex colours: forest / granite / snow / ao / skirt fade
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NT; i++) {
    const k = V(i, j); const x = prim.pos[k * 3], y = prim.pos[k * 3 + 1], z = prim.pos[k * 3 + 2];
    const ny = prim.nrm[k * 3 + 1];
    const yl = (jj) => prim.pos[V(i, clamp(jj, 0, NR)) * 3 + 1];
    const yi = (ii) => prim.pos[V(((ii % NT) + NT) % NT, j) * 3 + 1];
    const lap = (yl(j - 1) + yl(j + 1) + yi(i - 1) + yi(i + 1)) / 4 - y; // >0 => concave (gully)
    const noise = N.n3(x * 0.03, y * 0.03, z * 0.03) * 0.5 + 0.5;
    const noise2 = N2.n3(x * 0.11, y * 0.11, z * 0.11) * 0.5 + 0.5;
    const treeline = 38 + 22 * (noise - 0.5);
    let forest = (1 - smooth(treeline - 14, treeline + 8, y)) * smooth(0.45, 0.72, ny);
    forest *= 0.65 + 0.5 * noise2;
    const snowLine = 78 + 22 * (noise - 0.5);
    let snow = smooth(snowLine - 6, snowLine + 26, y) * smooth(0.5, 0.78, ny + clamp(lap * 0.1, -0.2, 0.25) + (noise2 - 0.5) * 0.25);
    snow *= 0.5 + 0.7 * smooth(0.1, 1.6, lap + 0.4 + (noise2 - 0.5)); // concentrate in gullies
    snow = clamp(snow * 1.15, 0, 0.8);
    let c = [0.15, 0.15, 0.16];
    const warm = N3.n3(x * 0.02, y * 0.02, z * 0.02) * 0.03; c = [c[0] + warm, c[1] + warm * 0.5, c[2] - warm * 0.3];
    c = c.map((v, q) => mix(v, [0.1, 0.19, 0.07][q] * (0.85 + 0.3 * noise2), forest));
    c = c.map((v, q) => mix(v, [0.95, 0.97, 1.0][q], snow));
    const ao = clamp(1 - lap * 0.09, 0.6, 1.05);
    const fade = mix(0.12, 1, smooth(-12, 3, y));
    prim.col[k * 4] = c[0] * ao * fade; prim.col[k * 4 + 1] = c[1] * ao * fade; prim.col[k * 4 + 2] = c[2] * ao * fade;
  }
  prim.hasCol = true;
  // ---- skirts down to y=-25 (inner faces the arena, outer faces away)
  for (const [j, inward] of [[0, true], [NR, false]]) {
    const b = prim.count;
    for (let i = 0; i <= NT; i++) {
      const k = V(i, j);
      const x = prim.pos[k * 3], y = prim.pos[k * 3 + 1], z = prim.pos[k * 3 + 2];
      const u = (i / NT) * 6, v0 = (arc[i % NT][j] + 25) / 141;
      prim.v(x, y, z, 0, 0, 0, u, v0, [prim.col[k * 4], prim.col[k * 4 + 1], prim.col[k * 4 + 2], 1]);
      prim.v(x, Y_BOT, z, 0, 0, 0, u, v0 + (y - Y_BOT) / 141, [0.05, 0.05, 0.05, 1]);
    }
    const st = prim.idx.length;
    for (let i = 0; i < NT; i++) prim.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    prim.orient(st, (c, n) => (inward ? -1 : 1) * (c[0] * n[0] + c[2] * n[2]));
    for (let i = 0; i <= NT; i++) { // radial normals, smooth around the ring
      const x = prim.pos[(b + i * 2) * 3], z = prim.pos[(b + i * 2) * 3 + 2], l = Math.hypot(x, z) * (inward ? -1 : 1);
      for (const q of [0, 1]) { prim.nrm[(b + i * 2 + q) * 3] = x / l; prim.nrm[(b + i * 2 + q) * 3 + 1] = 0; prim.nrm[(b + i * 2 + q) * 3 + 2] = z / l; }
    }
  }
  prim.nodeName = 'alpine_mountain_ring';
  const mats = { mountain_ring: { base: tex.base, normal: tex.normal, orm: tex.orm, rough: 0.96, metal: 0, factor: [1, 1, 1, 1], normalScale: 1.0 } };
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
