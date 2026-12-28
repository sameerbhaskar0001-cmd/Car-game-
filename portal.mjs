// tunnel_portal.glb
import { createCanvas } from '@napi-rs/canvas';
import { Geo, grid, box, cyl, writeGLB } from '../lib/geo.mjs';
import { concreteTexture, gabionTexture, J, P } from '../lib/tex.mjs';
import { makeNoise, fbm2, clamp, smooth, mix } from '../lib/core.mjs';
import { ledTexture } from './segment.mjs';

const A = 7.5, B = 2.6, CY = 5.4, KERB = 0.25;
const FACE_Z = 2.0, BACK_Z = -3.25, FRONT_Z = 8.5;
const BLOCK_X = 11.5, BLOCK_TOP = 9.0;

function laneSignTex() {
  const mk = (emit) => {
    const cv = createCanvas(512, 256), c = cv.getContext('2d');
    c.fillStyle = emit ? '#000' : '#070a08'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = emit ? '#000' : '#1c201e'; c.fillRect(0, 0, 512, 8); c.fillRect(0, 248, 512, 8); c.fillRect(0, 0, 8, 256); c.fillRect(504, 0, 8, 256); c.fillRect(252, 0, 8, 256);
    for (const cx of [128, 384]) {
      c.fillStyle = emit ? '#2ee070' : '#14883f';
      c.beginPath(); c.moveTo(cx - 28, 36); c.lineTo(cx + 28, 36); c.lineTo(cx + 28, 120); c.lineTo(cx + 66, 120); c.lineTo(cx, 224); c.lineTo(cx - 66, 120); c.lineTo(cx - 28, 120); c.closePath(); c.fill();
      if (emit) { c.shadowColor = '#40ff90'; c.shadowBlur = 18; c.fill(); }
    }
    return P(cv.toBuffer('image/png'));
  };
  return { base: mk(false), emissive: mk(true) };
}
function plaqueTex() {
  const cv = createCanvas(1024, 256), c = cv.getContext('2d');
  c.fillStyle = '#12306a'; c.fillRect(0, 0, 1024, 256);
  c.strokeStyle = '#e8ecef'; c.lineWidth = 10; c.strokeRect(12, 12, 1000, 232);
  c.fillStyle = '#eef1f2'; c.font = 'bold 118px "DejaVu Sans"'; c.textAlign = 'center'; c.fillText('GALLERIA LAGO', 512, 162);
  for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`; c.fillRect(Math.random() * 1024, 0, 2 + Math.random() * 3, 256); }
  return P(cv.toBuffer('image/png'));
}

export async function buildPortal(outPath) {
  const N = makeNoise(909);
  const g = new Geo();
  const conc = g.prim('portal_concrete'), gab = g.prim('gabion_rock'), steel = g.prim('steel'), rail = g.prim('guardrail'), led = g.prim('led'), lane = g.prim('lane_sign'), plaque = g.prim('plaque');
  // arc parameterisation (includes the exact angles that hit the block corners)
  const thc = Math.atan2(BLOCK_TOP - CY, BLOCK_X);
  const phic = Math.atan(Math.tan(thc) * (A + 0.7) / (B + 0.7));
  const phis = new Set();
  const NA = 48;
  for (let i = 0; i <= NA; i++) phis.add(+(Math.PI * (1 - i / NA)).toFixed(9));
  phis.add(+(phic).toFixed(9)); phis.add(+(Math.PI - phic).toFixed(9));
  const PH = [...phis].sort((p, q) => q - p);
  const mkPath = (d, y0) => {
    const a = A + d, b = B + d, pts = [];
    const ys = [y0, y0 + (CY - y0) * 0.4, y0 + (CY - y0) * 0.75];
    ys.forEach((y) => pts.push([-a, y]));
    PH.forEach((ph) => pts.push([a * Math.cos(ph), CY + b * Math.sin(ph)]));
    [...ys].reverse().forEach((y) => pts.push([a, y]));
    return pts;
  };
  const radial = (x, y) => { const sx = Math.sign(x) || 1; if (y <= CY) return [sx, 0]; const nx = x / (A * A), ny = (y - CY) / (B * B), l = Math.hypot(nx, ny); return [nx / l, ny / l]; };
  const interior = (c, n) => -c[0] * n[0] + (3.6 - c[1]) * n[1];
  const colFace = (x, y, extra = 0) => {
    const r = Math.hypot(x / (A + 0.7), (y - (y > CY ? CY : y)) / (B + 0.7));
    const rr = Math.sqrt((x / A) ** 2 + (Math.max(0, y - CY) / B) ** 2);
    let s = 1 - 0.5 * smooth(2.0, 1.0, rr);
    s *= 1 - 0.22 * smooth(1.0, 0.0, y / 3.0) ; // road splash
    s *= 0.9 + 0.1 * (N.n3(x * 0.4, y * 0.4, 3) + 1) * 0.5 * 2;
    s *= 1 - extra;
    return [s, s * 0.99, s * 0.96, 1];
  };
  // ---------------- barrel interior ----------------
  const path0 = mkPath(0, KERB);
  const cum = [0]; for (let i = 1; i < path0.length; i++) cum.push(cum[i - 1] + Math.hypot(path0[i][0] - path0[i - 1][0], path0[i][1] - path0[i - 1][1]));
  const BZ = []; for (let z = BACK_Z; z < 2.55; z += 0.5) BZ.push(+z.toFixed(3)); BZ.push(2.55);
  const nb = BZ.length - 1;
  const soot = (x, y, z) => { const f = smooth(5.6, 0.8, Math.abs(x)) * smooth(5.8, 7.6, y); return 1 - 0.55 * f * (0.5 + 0.5 * smooth(-3.25, 2.55, z) * 0 + 0.3); };
  grid(conc, path0.length - 1, nb, (i, j) => { const s = soot(path0[i][0], path0[i][1], BZ[j]); return [path0[i][0], path0[i][1], BZ[j], BZ[j] / 4, cum[i] / 4, [s, s, s * 0.97, 1]]; }, interior);
  for (const side of [-1, 1]) {
    grid(conc, 1, nb, (i, j) => [side * 7.0, i * KERB, BZ[j], BZ[j] / 4, -i * KERB / 4, [0.8, 0.8, 0.8, 1]], interior);
    grid(conc, 1, nb, (i, j) => [side * (7.0 + i * 0.5), KERB, BZ[j], BZ[j] / 4, i * 0.125 + 3, [0.8, 0.8, 0.8, 1]], (c, n) => n[1]);
  }
  // end of the barrel (back) left open on purpose (joins tunnel_segment)
  // ---------------- chamfered stepped arch ring ----------------
  const prof = [[0, 2.55], [0.16, 2.71], [0.42, 2.71], [0.42, 2.35], [0.7, 2.35], [0.7, FACE_Z]];
  const ringPaths = prof.map(([d]) => mkPath(d, 0));
  for (let k = 0; k < prof.length - 1; k++) {
    const [d0, z0] = prof[k], [d1, z1] = prof[k + 1]; const dd = d1 - d0, dz = z1 - z0, l = Math.hypot(dd, dz);
    const nd = -dz / l, nz = dd / l;
    const p0 = ringPaths[k], p1 = ringPaths[k + 1];
    const extra = k === 0 ? 0.28 : k === 1 ? 0.2 : 0.05;
    grid(conc, p0.length - 1, 1, (i, j) => { const p = j === 0 ? p0[i] : p1[i]; const z = j === 0 ? z0 : z1; return [p[0], p[1], z, p[0] / 4 + 0.2, -p[1] / 4 - z * 0.1, colFace(p[0], p[1], extra)]; },
      (c, n) => { const r = radial(c[0], c[1]); return n[0] * (nd * r[0]) + n[1] * (nd * r[1]) + n[2] * nz; });
  }
  // ---------------- front face of the concrete block ----------------
  const inner = ringPaths[prof.length - 1];
  const arcStart = 3, arcEnd = 3 + PH.length - 1;
  for (let i = arcStart; i < arcEnd; i++) {
    const pa = inner[i], pb = inner[i + 1];
    const out = (p) => { const dx = p[0], dy = p[1] - CY; const t = Math.min(dx === 0 ? 1e9 : BLOCK_X / Math.abs(dx), dy <= 1e-9 ? 1e9 : (BLOCK_TOP - CY) / dy); return [dx * t, CY + dy * t]; };
    const oa = out(pa), ob = out(pb);
    const q = [pa, oa, ob, pb];
    const base = conc.count;
    q.forEach((p) => conc.v(p[0], p[1], FACE_Z, 0, 0, 1, p[0] / 4, -p[1] / 4, colFace(p[0], p[1], 0)));
    conc.quad(base, base + 1, base + 2, base + 3);
    const st = conc.idx.length - 6; conc.orient(st, (c, n) => n[2]);
  }
  for (const sx of [-1, 1]) {
    grid(conc, 1, 4, (i, j) => { const x = sx * mix(A + 0.7, BLOCK_X, i), y = (j / 4) * CY; return [x, y, FACE_Z, x / 4, -y / 4, colFace(x, y, 0)]; }, [0, 0, 1]);
  }
  // block top cap + cornice (stepped brow overhang)
  grid(conc, 1, 1, (i, j) => [mix(-BLOCK_X, BLOCK_X, i), BLOCK_TOP, mix(BACK_Z, FACE_Z, j), (i * 23) / 4, j * 1.3, [0.6, 0.6, 0.6, 1]], [0, 1, 0]);
  box(conc, [0, BLOCK_TOP + 0.125, 1.2], [24.4, 0.25, 3.4 + 0.0], { tile: 4, col: [0.85, 0.85, 0.85, 1] });
  box(conc, [0, BLOCK_TOP + 0.375, 1.6], [25.2, 0.25, 3.6], { tile: 4, col: [0.9, 0.9, 0.9, 1] });
  // hmm: cornice front faces must reach z=3.4 on the upper step; lower step z=2.9
  // ---------------- gabion / retaining wing walls ----------------
  const steps = 4, sw = (18 - BLOCK_X) / steps; const tops = [9.0, 7.8, 6.6, 5.4];
  const bulge = (x, y) => { const fx = (x / 1.0) % 1, fy = (y / 0.5) % 1; return Math.pow(Math.sin(Math.PI * Math.abs(fx)), 0.5) * Math.pow(Math.sin(Math.PI * Math.abs(fy)), 0.5); };
  const gcol = (x, y, top) => { const m = smooth(top - 1.0, top, y) * (0.5 + 0.5 * N.n3(x * 0.8, y * 0.8, 2)); const dmp = smooth(1.5, 0, y) * 0.35; return [(1 - dmp) * mix(0.9, 0.6, m), (1 - dmp) * mix(0.9, 0.85, m), (1 - dmp) * mix(0.9, 0.4, m), 1]; };
  for (const sx of [-1, 1]) {
    for (let k = 0; k < steps; k++) {
      const x0 = BLOCK_X + k * sw, x1 = x0 + sw, top = tops[k];
      const NXc = 10, NYc = Math.round(top * 5);
      const zf = (x, y) => FACE_Z + 0.14 * bulge(x, y) + 0.12 * N.n3(x * 0.7, y * 0.7, 1) + 0.1 * (1 - smooth(0, 6, top - y)) * 0;
      grid(gab, NXc, NYc, (i, j) => { const x = sx * mix(x0, x1, i / NXc), y = (j / NYc) * top; const z = zf(Math.abs(x), y); return [x, y, z, x / 3, -y / 3, gcol(x, y, top)]; }, [0, 0, 1]);
      // top surface (soil / rock cap, slightly rough), toward the hill
      grid(gab, NXc, 4, (i, j) => { const x = sx * mix(x0, x1, i / NXc), z = mix(FACE_Z + 0.1, BACK_Z, j / 4); const y = top + 0.12 * N.n3(x * 0.6, z * 0.6, 5) - 0.0; return [x, j === 0 ? top : y, z, x / 3, z / 3, [0.45, 0.62, 0.3, 1]]; }, [0, 1, 0]);
      // riser to the next lower step (faces outward)
      if (k < steps - 1) grid(gab, 4, 2, (i, j) => { const y = mix(tops[k + 1], top, j / 2); const z = mix(FACE_Z + 0.1, BACK_Z, i / 4); return [sx * x1, y, z, z / 3, -y / 3, [0.8, 0.8, 0.8, 1]]; }, [sx, 0, 0]);
    }
    // outer end face
    grid(gab, 4, 3, (i, j) => { const z = mix(FACE_Z + 0.1, BACK_Z, i / 4), y = (j / 3) * tops[steps - 1]; return [sx * 18, y, z, z / 3, -y / 3, [0.7, 0.7, 0.7, 1]]; }, [sx, 0, 0]);
    // wall base to portal block seam cover (front returns of the wing against the face)
  }
  // voussoir blocks on the outer ring step + face pilasters (chamfered ribs)
  for (let k = 0; k < 36; k++) {
    const phi = Math.PI * (1 - (k + 0.5) / 36);
    const a2 = A + 0.56, b2 = B + 0.56; const px = a2 * Math.cos(phi), py = CY + b2 * Math.sin(phi);
    const nx = Math.cos(phi) / a2, ny = Math.sin(phi) / b2, nl = Math.hypot(nx, ny); const rot = Math.atan2(-ny / nl * 0 - nx / nl, ny / nl);
    const seg = Math.PI * Math.hypot(a2 * Math.sin(phi), b2 * Math.cos(phi)) / 36;
    box(conc, [px, py, 2.42], [seg * 0.88, 0.24, 0.16], { rotZ: rot, tile: 2, col: [0.8 + 0.2 * ((k * 7) % 5) / 5, 0.8, 0.78, 1] });
  }
  for (const sx of [-1, 1]) for (const [x, w] of [[10.3, 0.5], [11.25, 0.4]]) {
    box(conc, [sx * x, 4.0, FACE_Z + 0.09], [w, 8.0, 0.18], { tile: 4, col: [0.9, 0.9, 0.9, 1], skip: ['-z', '-y'] });
    box(conc, [sx * x, 4.0, FACE_Z + 0.03], [w + 0.1, 8.0, 0.06], { tile: 4, col: [0.8, 0.8, 0.8, 1], skip: ['-z', '-y'] });
  }
  // ---------------- overhead lane-control sign box ----------------
  box(steel, [0, 6.9, 3.05], [3.3, 1.3, 0.5], { skip: ['+z'] });
  box(steel, [0, 6.9, 3.32], [3.3, 1.3, 0.04], { skip: ['+z', '-z'] });
  box(lane, [0, 6.9, 3.305], [3.1, 1.1, 0.02], { uvRect: [0, 0, 1, 1], skip: ['-z', '+x', '-x', '+y', '-y'] });
  for (const sx of [-1, 1]) { const st = steel.count; cyl(steel, [sx * 1.3, 7.55, 2.8], [sx * 1.3, BLOCK_TOP, 2.8], 0.035, 0.035, 8); }
  // plaque
  box(plaque, [9.85, 6.3, FACE_Z + 0.02], [2.72, 0.68, 0.04], { uvRect: [0, 0, 1, 1], skip: ['-z'] });
  box(steel, [9.85, 6.3, FACE_Z + 0.012], [2.84, 0.8, 0.024], { skip: ['-z'] });
  // ---------------- portal threshold LED strips (warm sodium + cool white) ----------------
  for (const [phiDeg, uvr] of [[60, [0.55, 0, 0.95, 1]], [120, [0.05, 0, 0.45, 1]], [90, [0.05, 0, 0.45, 1]]]) {
    const phi = (phiDeg * Math.PI) / 180, px = A * Math.cos(phi), py = CY + B * Math.sin(phi);
    const nx = Math.cos(phi) / A, ny = Math.sin(phi) / B, nl = Math.hypot(nx, ny), n = [nx / nl, ny / nl], rot = Math.atan2(-n[0], n[1]);
    for (let k = 0; k < 3; k++) {
      const z = -2.2 + k * 1.5;
      box(steel, [px + n[0] * 0.05, py + n[1] * 0.05, z], [0.5, 0.12, 1.2], { rotZ: rot, skip: ['-y'] });
      box(steel, [px + n[0] * 0.005, py + n[1] * 0.005, z], [0.5, 0.02, 1.2], { rotZ: rot, skip: ['+y', '+x', '-x', '+z', '-z'] });
      box(led, [px - n[0] * 0.012, py - n[1] * 0.012, z], [0.34, 0.016, 1.0], { rotZ: rot, uvRect: uvr });
    }
  }
  // ---------------- raised curbs & dark guardrail flare ----------------
  for (const sx of [-1, 1]) {
    box(conc, [sx * 7.25, KERB / 2, (2.55 + FRONT_Z) / 2], [0.5, KERB, FRONT_Z - 2.55], { tile: 4, col: [0.8, 0.8, 0.8, 1], skip: ['-y', '-z'] });
    const pathR = [[8.35, 3.0], [8.35, 5.0], [10.4, FRONT_Z - 0.0]];
    // rail beam strips
    const prof2 = [[0, 0.43], [0.045, 0.49], [0.045, 0.54], [0, 0.6], [0.045, 0.66], [0.045, 0.72], [0, 0.78]];
    for (let s = 0; s < pathR.length - 1; s++) {
      const [x0, z0] = pathR[s], [x1, z1] = pathR[s + 1]; const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
      const nxz = [dz / l, -dx / l]; // horizontal normal (points toward +x side for sx>0)
      grid(rail, prof2.length - 1, 1, (i, j) => { const px = (j ? x1 : x0), pz = (j ? z1 : z0); return [sx * (px + nxz[0] * prof2[i][0]), prof2[i][1], pz + nxz[1] * prof2[i][0], j * l / 2, i * 0.15, [1, 1, 1, 1]]; }, (c, n) => n[0] * sx * nxz[0] + n[2] * nxz[1]);
      const nPosts = Math.max(1, Math.round(l / 1.5));
      for (let p = 0; p <= nPosts; p++) {
        if (s > 0 && p === 0) continue;
        const t = p / nPosts, px = mix(x0, x1, t) + nxz[0] * 0.15, pz = mix(z0, z1, t) + nxz[1] * 0.15;
        cyl(steel, [sx * px, 0, pz], [sx * px, 0.82, pz], 0.045, 0.045, 8);
        box(steel, [sx * (px - nxz[0] * 0.06), 0.6, pz - nxz[1] * 0.06], [0.04, 0.12, 0.04]);
      }
    }
    // end terminal
    cyl(steel, [sx * 10.4, 0.0, FRONT_Z - 0.09], [sx * 10.4, 0.82, FRONT_Z - 0.09], 0.07, 0.07, 8);
  }
  // ---------------- materials ----------------
  const tcon = concreteTexture({ size: 1024, seed: 71, mode: 'panel', joints: 4, tone: 1.0, drips: 0.85, rust: 0.18, stain: 0.7, nStrength: 17 });
  const tgab = gabionTexture({ size: 1024, seed: 33 });
  const lt = ledTexture(); const ls = laneSignTex(); const pq = plaqueTex();
  const mats = {
    portal_concrete: { base: tcon.base, normal: tcon.normal, orm: tcon.orm, rough: 1, metal: 0, factor: [1, 1, 1, 1] },
    gabion_rock: { base: tgab.base, normal: tgab.normal, orm: tgab.orm, rough: 1, metal: 0.0, factor: [1, 1, 1, 1], normalScale: 1.2 },
    steel: { factor: [0.2, 0.21, 0.23, 1], rough: 0.5, metal: 0.8 },
    guardrail: { factor: [0.07, 0.075, 0.08, 1], rough: 0.55, metal: 0.7, double: true },
    led: { base: lt, emissiveTex: lt, emissive: [1, 1, 1], rough: 0.35, metal: 0, factor: [1, 1, 1, 1] },
    lane_sign: { base: ls.base, emissiveTex: ls.emissive, emissive: [1, 1, 1], rough: 0.4, metal: 0, factor: [1, 1, 1, 1] },
    plaque: { base: pq, rough: 0.4, metal: 0, factor: [1, 1, 1, 1] },
  };
  for (const p of g.prims.values()) p.nodeName = p.mat;
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
