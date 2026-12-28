// Faceted boulder generator: subdivided icosphere clipped by random planes + noise, with moss/damp vertex tint.
import { rng, clamp, smooth, mix } from './core.mjs';

function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return v.map((x) => x / l); });
  let F = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  for (let s = 0; s < sub; s++) {
    const cache = new Map(); const nf = [];
    const mid = (a, b) => {
      const k = a < b ? a + '_' + b : b + '_' + a;
      if (cache.has(k)) return cache.get(k);
      const m = V[a].map((x, i) => (x + V[b][i]) / 2); const l = Math.hypot(...m); V.push(m.map((x) => x / l));
      cache.set(k, V.length - 1); return V.length - 1;
    };
    for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = nf;
  }
  return { V, F };
}

export function addBoulder(prim, o) {
  const { c, r, seed, sub = 2, squash = 0.7, planes = 6, tile = 3, mossy = false, noise, stretch = [1, 1, 1], bottomFlat = 0.5, mossAmt = 1, damp = 1 } = o;
  const R = rng(seed);
  const { V, F } = icosphere(sub);
  const pl = [];
  for (let i = 0; i < planes; i++) {
    const th = R() * Math.PI * 2, y = R.range(-0.4, 0.95); const s = Math.sqrt(1 - y * y);
    pl.push({ n: [Math.cos(th) * s, y, Math.sin(th) * s], h: R.range(0.58, 0.82) });
  }
  const ph = R() * 100;
  const base = prim.count, idx0 = prim.idx.length;
  for (const d of V) {
    let rad = 1 + 0.22 * noise.n3(d[0] * 1.6 + ph, d[1] * 1.6, d[2] * 1.6) + 0.06 * noise.n3(d[0] * 5 + ph, d[1] * 5, d[2] * 5);
    for (const p of pl) { const k = d[0] * p.n[0] + d[1] * p.n[1] + d[2] * p.n[2]; if (k > 0.05) rad = Math.min(rad, p.h / k); }
    let x = d[0] * rad * stretch[0], y = d[1] * rad * squash * stretch[1], z = d[2] * rad * stretch[2];
    if (y < -bottomFlat * squash) y = -bottomFlat * squash;
    prim.v(c[0] + x * r, c[1] + y * r, c[2] + z * r, d[0], d[1], d[2], 0, 0, [1, 1, 1, 1]);
  }
  for (const [a, b, cc] of F) prim.tri(base + a, base + b, base + cc);
  prim.orient(idx0, (p, n) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2]);
  prim.smooth(base, prim.count, idx0);
  for (let k = base; k < prim.count; k++) {
    const ny = prim.nrm[k * 3 + 1], y = prim.pos[k * 3 + 1];
    const t = (y - (c[1] - r * squash)) / (2 * r * squash);
    const nz = noise.n3(prim.pos[k * 3] * 0.9, y * 0.9, prim.pos[k * 3 + 2] * 0.9) * 0.5 + 0.5;
    const m = mossy ? clamp(smooth(0.5, 0.9, ny) * smooth(0.25, 0.6, nz) * 1.2 * mossAmt) : 0;
    const dmp = clamp((1 - smooth(0.0, 0.5, t)) * 0.55 * damp + (nz > 0.7 ? 0.2 : 0));
    let rr = 0.9 * (1 - 0.45 * dmp), gg = 0.9 * (1 - 0.45 * dmp), bb = 0.93 * (1 - 0.4 * dmp);
    rr = mix(rr, 0.6, m); gg = mix(gg, 0.85, m); bb = mix(bb, 0.4, m);
    const ao = clamp(0.7 + 0.35 * t, 0.55, 1);
    prim.col[k * 4] = rr * ao; prim.col[k * 4 + 1] = gg * ao; prim.col[k * 4 + 2] = bb * ao;
  }
  prim.hasCol = true;
}
