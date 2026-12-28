// alpine_road_sign.glb
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Geo, box, cyl, writeGLB } from '../lib/geo.mjs';
import { steelTexture, concreteTexture, J, P } from '../lib/tex.mjs';
import { rng } from '../lib/core.mjs';

export async function signTexture() {
  const W = 1024, H = 512, R = rng(808);
  const cv = createCanvas(W, H), c = cv.getContext('2d');
  // retroreflective blue sheeting
  let gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0e4a93'); gr.addColorStop(1, '#0a3677');
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  // sheeting micro pattern
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(255,255,255,${R() * 0.035})`; c.fillRect(R() * W, R() * H, 2, 2); }
  // white border
  c.strokeStyle = '#f4f6f4'; c.lineWidth = 16; c.beginPath(); c.roundRect(14, 14, W - 28, H - 28, 40); c.stroke();
  c.fillStyle = '#f4f6f4';
  c.textBaseline = 'alphabetic'; c.textAlign = 'center';
  c.font = 'bold 108px "DejaVu Sans"';
  c.fillText('PASSO ALPINO', W / 2, 170);
  // divider
  c.fillRect(70, 205, W - 140, 5);
  // tunnel icon (white square sign w/ arch + road)
  const icon = (x, y, s, draw) => {
    c.save(); c.translate(x, y); c.fillStyle = '#f4f6f4'; c.beginPath(); c.roundRect(0, 0, s, s, 14); c.fill();
    c.fillStyle = '#0d3f82'; c.strokeStyle = '#0d3f82'; draw(s); c.restore();
  };
  icon(56, 245, 170, (s) => {
    c.beginPath(); c.moveTo(25, s - 25); c.lineTo(25, 90); c.arc(s / 2, 90, s / 2 - 25, Math.PI, 0); c.lineTo(s - 25, s - 25); c.closePath(); c.fill();
    c.fillStyle = '#f4f6f4'; c.beginPath(); c.moveTo(60, s - 25); c.lineTo(60, 100); c.arc(s / 2, 100, s / 2 - 60, Math.PI, 0); c.lineTo(s - 60, s - 25); c.closePath(); c.fill();
    c.fillStyle = '#0d3f82'; c.beginPath(); c.moveTo(s / 2 - 12, s - 25); c.lineTo(s / 2 - 5, 110); c.lineTo(s / 2 + 5, 110); c.lineTo(s / 2 + 12, s - 25); c.fill();
  });
  // winding road icon
  icon(246, 245, 170, (s) => {
    c.lineWidth = 34; c.lineCap = 'butt'; c.beginPath(); c.moveTo(s * 0.35, s - 12); c.bezierCurveTo(s * 0.35, s * 0.62, s * 0.8, s * 0.7, s * 0.62, s * 0.42); c.bezierCurveTo(s * 0.5, s * 0.25, s * 0.55, s * 0.18, s * 0.62, 10); c.stroke();
    c.strokeStyle = '#f4f6f4'; c.lineWidth = 4; c.setLineDash([14, 12]); c.stroke();
  });
  // arrow + distance
  c.fillStyle = '#f4f6f4'; c.beginPath();
  c.moveTo(450, 318); c.lineTo(520, 318); c.lineTo(520, 288); c.lineTo(585, 342); c.lineTo(520, 396); c.lineTo(520, 366); c.lineTo(450, 366); c.closePath(); c.fill();
  c.textAlign = 'left'; c.font = 'bold 104px "DejaVu Sans"'; c.fillText('14 km', 612, 375);
  // weathering: rain streaks + grime
  for (let i = 0; i < 160; i++) {
    const x = R() * W, y = R() * H * 0.7, l = 60 + R() * 260, a = 0.02 + R() * 0.06;
    const g2 = c.createLinearGradient(0, y, 0, y + l); g2.addColorStop(0, `rgba(10,15,20,0)`); g2.addColorStop(0.3, `rgba(10,15,20,${a})`); g2.addColorStop(1, 'rgba(10,15,20,0)');
    c.fillStyle = g2; c.fillRect(x, y, 1 + R() * 3, l);
  }
  const grime = c.createLinearGradient(0, H * 0.6, 0, H); grime.addColorStop(0, 'rgba(20,20,10,0)'); grime.addColorStop(1, 'rgba(20,18,10,0.28)');
  c.fillStyle = grime; c.fillRect(0, 0, W, H);
  const sheen = c.createLinearGradient(0, 0, W, H); sheen.addColorStop(0, 'rgba(255,255,255,0.07)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(255,255,255,0.03)');
  c.fillStyle = sheen; c.fillRect(0, 0, W, H);
  return { cv, png: P(cv.toBuffer('image/png')) };
}

async function atlas(a, b, size = 512) {
  const out = {};
  for (const k of ['base', 'normal', 'orm']) {
    const cv = createCanvas(size * 2, size), c = cv.getContext('2d');
    c.drawImage(await loadImage(a[k].buf), 0, 0, size, size);
    c.drawImage(await loadImage(b[k].buf), size, 0, size, size);
    out[k] = k === 'normal' ? P(cv.toBuffer('image/png')) : J(cv.toBuffer('image/jpeg', 90));
  }
  return out;
}
const flat = (prim, from, u, v) => { for (let i = from; i < prim.count; i++) { prim.uv[i * 2] = u; prim.uv[i * 2 + 1] = v; } };

export async function buildSign(outPath) {
  const R = rng(55);
  const steel = steelTexture({ size: 512, seed: 5 });
  const conc = concreteTexture({ size: 512, seed: 8, mode: 'panel', joints: 2, drips: 0.4, nStrength: 14 });
  const at = await atlas(steel, conc);
  const sign = await signTexture();
  const g = new Geo();
  const S = g.prim('steel_frame'), Pl = g.prim('sign_plate');
  const sr = () => { const u = R() * 0.28, v = R() * 0.55; return [u, v, u + 0.2, v + 0.4]; };
  const cr = () => [0.52, 0.02, 0.98, 0.98];
  const PX = 1.15;
  // concrete footers (front pair + rear pair)
  for (const sx of [-1, 1]) {
    box(S, [sx * PX, 0.3, 0], [0.55, 0.6, 0.7], { uvRect: cr() });
    box(S, [sx * PX, 0.2, -1.3], [0.5, 0.4, 0.5], { uvRect: cr() });
    box(S, [sx * PX, 0.612, 0], [0.42, 0.024, 0.42], { uvRect: sr() }); // base plate
    for (const [bx, bz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const st = S.count; cyl(S, [sx * PX + bx * 0.15, 0.624, bz * 0.15], [sx * PX + bx * 0.15, 0.665, bz * 0.15], 0.024, 0.024, 6); flat(S, st, 0.25, 0.5);
    }
    // H-beam poles: flanges parallel to sign face + web
    const y0 = 0.624, y1 = 4.5, h = y1 - y0, yc = (y0 + y1) / 2;
    for (const fz of [-1, 1]) box(S, [sx * PX, yc, fz * 0.092], [0.2, h, 0.016], { uvRect: sr() });
    box(S, [sx * PX, yc, 0], [0.012, h, 0.168], { uvRect: sr() });
    for (const yy of [1.0, 2.0, 3.0, 4.0]) box(S, [sx * PX, yy, 0], [0.18, 0.012, 0.17], { uvRect: sr() }); // stiffeners
    // rear diagonal strut down to rear footer
    const st = S.count; cyl(S, [sx * PX, 2.2, -0.1], [sx * PX, 0.4, -1.3], 0.05, 0.05, 10); flat(S, st, 0.25, 0.5);
    box(S, [sx * PX, 0.41, -1.3], [0.3, 0.02, 0.3], { uvRect: sr() });
  }
  // top tube between poles + caps
  { const st = S.count; cyl(S, [-PX, 4.38, 0], [PX, 4.38, 0], 0.045, 0.045, 10); flat(S, st, 0.25, 0.5); }
  for (const sx of [-1, 1]) box(S, [sx * PX, 4.485, 0], [0.24, 0.03, 0.2], { uvRect: sr() });
  // rear truss between poles (lower + upper chord, verticals + diagonals) at z=-0.2
  const chords = [2.78, 3.95];
  for (const y of chords) { const st = S.count; cyl(S, [-PX, y, -0.2], [PX, y, -0.2], 0.03, 0.03, 8); flat(S, st, 0.25, 0.5); }
  const nseg = 10;
  for (let i = 0; i <= nseg; i++) {
    const x = -PX + (i / nseg) * 2 * PX; const st = S.count;
    cyl(S, [x, chords[0], -0.2], [x, chords[1], -0.2], 0.02, 0.02, 6);
    if (i < nseg) { const x2 = -PX + ((i + 1) / nseg) * 2 * PX; const a = i % 2 ? [x, chords[1]] : [x, chords[0]], b = i % 2 ? [x2, chords[0]] : [x2, chords[1]]; cyl(S, [a[0], a[1], -0.2], [b[0], b[1], -0.2], 0.017, 0.017, 6); }
    flat(S, st, 0.25, 0.5);
  }
  for (const sx of [-1, 1]) for (const y of chords) box(S, [sx * PX, y, -0.14], [0.06, 0.06, 0.12], { uvRect: sr() }); // standoffs
  // aluminium frame, panel, backing channels
  const fy0 = 2.7, fy1 = 4.2, fw = 2.9, t = 0.05;
  box(S, [0, fy0 + t / 2, 0.16], [fw, t, 0.08], { uvRect: sr() });
  box(S, [0, fy1 - t / 2, 0.16], [fw, t, 0.08], { uvRect: sr() });
  for (const sx of [-1, 1]) box(S, [sx * (fw / 2 - t / 2), (fy0 + fy1) / 2, 0.16], [t, fy1 - fy0 - 2 * t, 0.08], { uvRect: sr() });
  box(Pl, [0, (fy0 + fy1) / 2, 0.14], [fw - 2 * t, fy1 - fy0 - 2 * t, 0.03], { uvRect: [0, 0, 1, 1] });
  for (const y of [2.95, 3.45, 3.95]) box(S, [0, y, 0.09], [fw - 0.1, 0.05, 0.05], { uvRect: sr() }); // backing rails
  // clamps from poles to rails
  for (const sx of [-1, 1]) for (const y of [2.95, 3.45, 3.95]) box(S, [sx * PX, y, 0.07], [0.12, 0.06, 0.04], { uvRect: sr() });
  // rivets / bolts along the frame
  const rivet = (x, y) => { const st = S.count; cyl(S, [x, y, 0.2], [x, y, 0.222], 0.014, 0.011, 6); S.uv.length; flat(S, st, 0.25, 0.5); };
  for (let i = 0; i < 22; i++) { const x = -fw / 2 + 0.12 + (i / 21) * (fw - 0.24); rivet(x, fy0 + t / 2); rivet(x, fy1 - t / 2); }
  for (let i = 0; i < 8; i++) { const y = fy0 + 0.1 + (i / 7) * (fy1 - fy0 - 0.2); rivet(-fw / 2 + t / 2, y); rivet(fw / 2 - t / 2, y); }
  // pole bolts holding clamps
  for (const sx of [-1, 1]) for (const y of [2.95, 3.45, 3.95]) for (const dx of [-0.04, 0.04]) { const st = S.count; cyl(S, [sx * PX + dx, y, 0.09], [sx * PX + dx, y, 0.115], 0.012, 0.012, 6); flat(S, st, 0.25, 0.5); }
  S.nodeName = 'steel_frame'; Pl.nodeName = 'sign_plate';
  const mats = {
    steel_frame: { base: at.base, normal: at.normal, orm: at.orm, rough: 1, metal: 1, factor: [1, 1, 1, 1], normalScale: 1 },
    sign_plate: { base: sign.png, rough: 0.28, metal: 0, factor: [1, 1, 1, 1] },
  };
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
