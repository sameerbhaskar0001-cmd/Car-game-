// tunnel_segment.glb  (24 m, seamless along Z)
import { createCanvas } from '@napi-rs/canvas';
import { Geo, grid, box, cyl, writeGLB } from '../lib/geo.mjs';
import { concreteTexture, tileTexture, J, P } from '../lib/tex.mjs';
import { makeNoise, clamp, smooth, mix } from '../lib/core.mjs';

export const PROF = { a: 7.5, cy: 5.4, b: 2.6, kerbH: 0.25, tileTop: 2.6 };
const TAU = Math.PI * 2;

export function equipTextures() {
  const W = 512, H = 256;
  const mk = (emit) => {
    const cv = createCanvas(W, H), c = cv.getContext('2d');
    c.fillStyle = emit ? '#000' : '#2b2e30'; c.fillRect(0, 0, W, H);
    // SOS cabinet (left)
    c.fillStyle = emit ? '#38d070' : '#0c6b3a'; c.fillRect(12, 12, 232, 232);
    c.strokeStyle = emit ? '#e8fff0' : '#f2f2f2'; c.lineWidth = 8; c.strokeRect(20, 20, 216, 216);
    c.fillStyle = emit ? '#ffffff' : '#f4f4f4'; c.font = 'bold 96px "DejaVu Sans"'; c.textAlign = 'center'; c.fillText('SOS', 128, 130);
    c.fillRect(88, 160, 80, 14); c.fillRect(100, 180, 56, 40);
    // hydrant (right)
    c.fillStyle = emit ? '#000' : '#9c1519'; c.fillRect(268, 12, 232, 232);
    if (!emit) {
      c.strokeStyle = '#e9e9e9'; c.lineWidth = 8; c.strokeRect(276, 20, 216, 216);
      c.fillStyle = '#f2f2f2'; c.font = 'bold 110px "DejaVu Sans"'; c.fillText('H', 384, 120);
      c.fillRect(344, 150, 80, 66); c.fillStyle = '#9c1519'; c.fillRect(356, 162, 56, 42);
    }
    return P(cv.toBuffer('image/png'));
  };
  return { base: mk(false), emissive: mk(true) };
}
export function ledTexture() { // left half warm white, right half cool white (emissive + base)
  const cv = createCanvas(128, 32), c = cv.getContext('2d');
  const draw = (x, col, edge) => { const g = c.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, edge); g.addColorStop(0.2, col); g.addColorStop(0.8, col); g.addColorStop(1, edge); c.fillStyle = g; c.fillRect(x, 0, 64, 32); };
  draw(0, '#ffd9a0', '#c89860'); draw(64, '#d6f4ff', '#8fb8c8');
  return P(cv.toBuffer('image/png'));
}

export function ellipsePts(n, a = PROF.a, b = PROF.b, cy = PROF.cy) { // left -> right over the crown
  const pts = [];
  for (let i = 0; i <= n; i++) { const phi = Math.PI * (1 - i / n); pts.push([a * Math.cos(phi), cy + b * Math.sin(phi)]); }
  return pts;
}

export async function buildSegment(outPath) {
  const N = makeNoise(404);
  const g = new Geo();
  const conc = g.prim('tunnel_concrete'), tile = g.prim('ceramic_tile'), led = g.prim('led'), amber = g.prim('amber'), equip = g.prim('equip'), steel = g.prim('steel');
  const { a, cy, b, kerbH, tileTop } = PROF;
  // z stations
  const nicheZ = [[-9, -1], [-3, 1], [3, -1], [9, 1]]; // [zc, side] side -1 = left wall
  const set = new Set();
  for (let i = 0; i <= 48; i++) set.add(+(-12 + i * 0.5).toFixed(3));
  for (const [zc] of nicheZ) { set.add(+(zc - 0.9).toFixed(3)); set.add(+(zc + 0.9).toFixed(3)); }
  const Zs = [...set].sort((p, q) => p - q);
  const NZ = Zs.length - 1;
  const interior = (c, n) => -c[0] * n[0] + (3.6 - c[1]) * n[1];
  const periodic = (z, x, f = 1.5) => N.n3(Math.cos((z / 24) * TAU) * f, Math.sin((z / 24) * TAU) * f, x * 0.35) * 0.5 + 0.5;
  const colAt = (x, y, z, kind) => {
    let s = 1;
    const soot = smooth(5.6, 0.8, Math.abs(x)) * smooth(5.8, 7.6, y) * (0.5 + 0.5 * periodic(z, x, 2.2));
    s *= 1 - 0.6 * soot;
    const splash = smooth(3.2, 0.3, y) * (0.35 + 0.35 * periodic(z, y * 3, 3));
    s *= 1 - 0.38 * splash;
    const stain = smooth(0.62, 0.9, periodic(z, y * 2 + 9, 5)) * 0.18; s *= 1 - stain;
    return [s * 1.0, s * 0.99, s * 0.96, 1];
  };
  // -------- wall lower (ceramic tile) with niche cut-outs
  const tileYs = [kerbH, 0.9, 1.7, 2.5, tileTop];
  const nicheAt = (side, zi) => nicheZ.find(([zc, sd]) => sd === side && Zs[zi] >= zc - 0.9 - 1e-6 && Zs[zi + 1] <= zc + 0.9 + 1e-6);
  for (const side of [-1, 1]) {
    const x = side * a;
    grid(tile, tileYs.length - 1, NZ, (i, j) => [x, tileYs[i], Zs[j], Zs[j] / 2.4, -(tileYs[i]) / 2.4, colAt(x, tileYs[i], Zs[j])], interior, {
      skip: (i, j) => (i === 1 || i === 2) && !!nicheAt(side, j),
    });
  }
  // -------- upper wall + vault: one continuous sweep
  const arcN = 48;
  const path = [];
  for (const side of [-1]) for (const y of [tileTop, 3.3, 4.2, cy]) path.push([-a, y]);
  for (const p of ellipsePts(arcN).slice(1, -1)) path.push(p);
  for (const y of [cy, 4.2, 3.3, tileTop]) path.push([a, y]);
  const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  grid(conc, path.length - 1, NZ, (i, j) => [path[i][0], path[i][1], Zs[j], Zs[j] / 4, cum[i] / 4, colAt(path[i][0], path[i][1], Zs[j])], interior);
  // -------- kerbs (raised emergency walkway): face at |x|=7.0, top 7.0..7.5
  for (const side of [-1, 1]) {
    grid(conc, 1, NZ, (i, j) => [side * 7.0, i * kerbH, Zs[j], Zs[j] / 4, -i * kerbH / 4 + 3, colAt(7, 0.2, Zs[j])], interior);
    grid(conc, 1, NZ, (i, j) => [side * (7.0 + i * 0.5), kerbH, Zs[j], Zs[j] / 4, i * 0.5 / 4 + 7, colAt(7, 0.2, Zs[j])], (c, n) => n[1]);
  }
  // -------- ribs every 6 m (z=-12,-6,0,6,12 -> half ribs at the tile ends so tiles join perfectly)
  const rib = (zc) => {
    const d = 0.15, inner = [];
    const off = (pts) => pts.map((p, i) => { const q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)]; const tx = q[0] - r[0], ty = q[1] - r[1], l = Math.hypot(tx, ty); const nx = ty / l, ny = -tx / l; return [p[0] - Math.sign(nx || 1) * 0 + (-1) * 0, p[1]]; });
    // offset toward the tunnel axis analytically
    const rp = path.map(([x, y]) => {
      if (y <= cy + 1e-6 && Math.abs(x) >= a - 1e-6) return [Math.sign(x) * (a - d), y];
      const phi = Math.atan2((y - cy) / b, x / a); return [(a - d) * Math.cos(phi), cy + (b - d) * Math.sin(phi)];
    });
    const faces = [];
    const w0 = 0.3, w1 = 0.2; // base half-width / crest half-width
    const zs = [[zc - w0, zc - w1], [zc - w1, zc + w1], [zc + w1, zc + w0]];
    zs.forEach(([zA, zB], k) => {
      if (zB < -12 - 1e-6 || zA > 12 + 1e-6) return;
      const clipA = Math.max(zA, -12), clipB = Math.min(zB, 12);
      if (clipB - clipA < 1e-6) return;
      const ptsA = k === 0 ? path : rp, ptsB = k === 2 ? path : rp;
      const zAA = clipA, zBB = clipB;
      const ni = path.length - 1;
      const base = conc.count;
      for (let j = 0; j < 2; j++) for (let i = 0; i <= ni; i++) {
        const pp = j === 0 ? ptsA[i] : ptsB[i], zz = j === 0 ? zAA : zBB;
        const px = pp[0], py = pp[1];
        conc.v(px, py, zz, 0, 1, 0, zz / 4 + 0.3, cum[i] / 4, colAt(px, py, zz));
      }
      const st = conc.idx.length;
      for (let i = 0; i < ni; i++) conc.quad(base + i, base + i + 1, base + ni + 1 + i + 1, base + ni + 1 + i);
      conc.orient(st, interior);
      conc.smooth(base, conc.count, st);
    });
  };
  for (const zc of [-12, -6, 0, 6, 12]) rib(zc);
  // -------- niches (alternating sides), SOS and hydrant
  const quadFace = (prim, P4, uv4, toward, colv) => {
    const base = prim.count; P4.forEach((p, i) => prim.v(p[0], p[1], p[2], 0, 1, 0, uv4[i][0], uv4[i][1], colv));
    const st = prim.idx.length; prim.quad(base, base + 1, base + 2, base + 3);
    prim.orient(st, (c, n) => (toward[0] - c[0]) * n[0] + (toward[1] - c[1]) * n[1] + (toward[2] - c[2]) * n[2]);
    prim.smooth(base, base + 4, st);
  };
  nicheZ.forEach(([zc, side], k) => {
    const x0 = side * a, x1 = side * (a + 0.85), y0 = 0.9, y1 = 2.5, z0 = zc - 0.9, z1 = zc + 0.9;
    const tw = [(x0 + x1) / 2, (y0 + y1) / 2, zc]; const cc = [0.75, 0.75, 0.75, 1];
    let half = k % 2 === 0 ? [0, 0, 0.5, 1] : [0.5, 0, 1, 1];  // SOS / hydrant
    if (side === -1) half = [half[2], half[1], half[0], half[3]]; // un-mirror on the left wall
    // back panel carries the equipment graphic
    quadFace(equip, [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]].map((p) => p), [[half[0], half[1]], [half[2], half[1]], [half[2], half[3]], [half[0], half[3]]], tw, [1, 1, 1, 1]);
    quadFace(conc, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 0], [0.2, 0], [0.2, 0.4], [0, 0.4]], tw, cc);
    quadFace(conc, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[0, 0], [0.2, 0], [0.2, 0.4], [0, 0.4]], tw, cc);
    quadFace(conc, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [[0, 0.4], [0.2, 0.4], [0.2, 0], [0, 0]], tw, cc);
    quadFace(conc, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[0, 0.4], [0.2, 0.4], [0.2, 0], [0, 0]], tw, cc);
    // frame lip + status lamp above
    box(steel, [x0 - side * 0.015, y1 + 0.04, zc], [0.04, 0.06, 1.9]);
    box(steel, [x0 - side * 0.015, y0 - 0.04, zc], [0.04, 0.06, 1.9]);
    box(steel, [x0 - side * 0.015, (y0 + y1) / 2, z0 - 0.04], [0.04, y1 - y0 + 0.14, 0.06]);
    box(steel, [x0 - side * 0.015, (y0 + y1) / 2, z1 + 0.04], [0.04, y1 - y0 + 0.14, 0.06]);
    box(amber, [x0 - side * 0.03, 2.95, zc], [0.05, 0.12, 0.5], { uvRect: [0, 0, 1, 1] });
  });
  // -------- amber kerb markers + wall reflectors
  for (let k = 0; k < 8; k++) {
    const z = -10.5 + k * 3;
    for (const s of [-1, 1]) {
      box(amber, [s * 7.25, kerbH + 0.02, z], [0.14, 0.04, 0.4], { uvRect: [0, 0, 1, 1] });
      box(amber, [s * (a - 0.012), 1.2, z], [0.03, 0.09, 0.22], { uvRect: [0, 0, 1, 1] });
      // continuous edge line on the kerb top
    }
  }
  for (const s of [-1, 1]) box(amber, [s * 7.06, kerbH - 0.04, 0], [0.012, 0.03, 23.8], { uvRect: [0, 0, 1, 1] });
  // -------- cable trays + brackets + fire main
  for (const s of [-1, 1]) {
    box(steel, [s * 7.36, 4.55, 0], [0.26, 0.04, 24]);
    box(steel, [s * (7.36 + 0.12), 4.62, 0], [0.02, 0.1, 24]);
    box(steel, [s * (7.36 - 0.12), 4.62, 0], [0.02, 0.1, 24]);
    for (let k = 0; k < 16; k++) { const z = -11.25 + k * 1.5; box(steel, [s * 7.38, 4.47, z], [0.3, 0.05, 0.06]); box(steel, [s * 7.46, 4.35, z], [0.06, 0.3, 0.06]); }
    cyl(steel, [s * 7.3, 3.3, -12], [s * 7.3, 3.3, 12], 0.06, 0.06, 8, { caps: false });
    for (let k = 0; k < 8; k++) box(steel, [s * 7.37, 3.3, -10.5 + k * 3], [0.18, 0.05, 0.09]);
  }
  // -------- recessed luminaires: two rows on the vault (warm + cool)
  for (const [phiDeg, uvr] of [[60, [0.55, 0, 0.95, 1]], [120, [0.05, 0, 0.45, 1]]]) {
    const phi = (phiDeg * Math.PI) / 180;
    const px = a * Math.cos(phi), py = cy + b * Math.sin(phi);
    const nx = Math.cos(phi) / a, ny = Math.sin(phi) / b, nl = Math.hypot(nx, ny);
    const n = [nx / nl, ny / nl]; const rot = Math.atan2(-n[0], n[1]);
    for (let k = 0; k < 8; k++) {
      const z = -10.5 + k * 3;
      box(steel, [px + n[0] * 0.05, py + n[1] * 0.05, z], [0.56, 0.12, 2.4], { rotZ: rot, skip: ['-y'] });
      box(steel, [px + n[0] * 0.005, py + n[1] * 0.005, z], [0.56, 0.02, 2.4], { rotZ: rot, skip: ['+y', '+x', '-x', '+z', '-z'] });
      box(led, [px - n[0] * 0.012, py - n[1] * 0.012, z], [0.38, 0.016, 2.2], { rotZ: rot, uvRect: uvr });
    }
  }
  // -------- materials
  const tcon = concreteTexture({ size: 1024, seed: 61, mode: 'panel', joints: 4, tone: 1.05, drips: 0.7, rust: 0.12, stain: 0.6, nStrength: 16 });
  const ttile = tileTexture({ size: 1024, seed: 12, n: 8 });
  const eq = equipTextures();
  const mats = {
    tunnel_concrete: { base: tcon.base, normal: tcon.normal, orm: tcon.orm, rough: 1, metal: 0, factor: [1, 1, 1, 1] },
    ceramic_tile: { base: ttile.base, normal: ttile.normal, orm: ttile.orm, rough: 1, metal: 0, factor: [1, 1, 1, 1], normalScale: 0.8 },
    led: { base: ledTexture(), emissiveTex: ledTexture(), emissive: [1.6, 1.6, 1.6].map((v) => Math.min(v, 1)), rough: 0.35, metal: 0, factor: [1, 1, 1, 1] },
    amber: { factor: [0.9, 0.42, 0.02, 1], emissive: [0.55, 0.22, 0.0], rough: 0.4, metal: 0 },
    equip: { base: eq.base, emissiveTex: eq.emissive, emissive: [0.6, 0.6, 0.6], rough: 0.45, metal: 0, factor: [1, 1, 1, 1] },
    steel: { factor: [0.32, 0.33, 0.35, 1], rough: 0.5, metal: 0.8 },
  };
  for (const p of g.prims.values()) p.nodeName = p.mat;
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
