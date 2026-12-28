// Build orchestrator: node tools/build.mjs [cliff|ring|sign|portal|segment|pylon|boulder|sky|all]
import fs from 'node:fs';
import { rockTexture } from './lib/tex.mjs';
import { buildRing } from './assets/ring.mjs';
import { alpineRockTexture } from './lib/tex.mjs';
import { buildSign, signTexture } from './assets/sign.mjs';
import { buildSegment } from './assets/segment.mjs';
import { buildPortal } from './assets/portal.mjs';
import { buildPylon } from './assets/pylon.mjs';
import { buildBoulder } from './assets/boulder.mjs';
import { buildCliff } from './assets/cliff.mjs';
import { renderGLB } from './preview.mjs';

const which = process.argv[2] || 'all';
const OUT = 'pack';
fs.mkdirSync(OUT + '/sky', { recursive: true });
fs.mkdirSync('tools/cache', { recursive: true });
fs.mkdirSync('tools/previews', { recursive: true });
const want = (n) => which === 'all' || which === n;
const t0 = Date.now();
const lap = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

if (want('cliff')) {
  const tex = rockTexture({ size: 1024, seed: 101, layers: 9, moss: 0.35 });
  lap('cliff tex');
  const r = await buildCliff(`${OUT}/alpine_cliff_wall.glb`, tex);
  lap(`cliff ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/alpine_cliff_wall.glb`, 'tools/previews/cliff.png', [8, 10, 40], [0, 10, 0], { fov: 40 });
  await renderGLB(`${OUT}/alpine_cliff_wall.glb`, 'tools/previews/cliff2.png', [-14, 3, 14], [0, 2, 0], { fov: 50 });
}

if (want('ring')) {
  const tex = alpineRockTexture({ seed: 77 });
  lap('ring tex');
  const r = await buildRing(`${OUT}/alpine_mountain_ring.glb`, tex);
  lap(`ring ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/alpine_mountain_ring.glb`, 'tools/previews/ring.png', [0, 12, 0], [-200, 60, -150], { fov: 90, brightness: 1.8 });
  await renderGLB(`${OUT}/alpine_mountain_ring.glb`, 'tools/previews/ring2.png', [0, 600, 330], [0, 0, 0], { fov: 50, brightness: 1.8, far: 4000 });
}

if (want('sign')) {
  const r = await buildSign(`${OUT}/alpine_road_sign.glb`);
  lap(`sign ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  const sg = await signTexture(); fs.writeFileSync('tools/previews/sign_tex.png', sg.cv.toBuffer('image/png'));
  await renderGLB(`${OUT}/alpine_road_sign.glb`, 'tools/previews/sign.png', [4, 3.5, 9], [0, 2.3, 0], { fov: 40 });
  await renderGLB(`${OUT}/alpine_road_sign.glb`, 'tools/previews/sign2.png', [-4, 3, -6], [0, 2.2, 0], { fov: 40 });
}

if (want('segment')) {
  const r = await buildSegment(`${OUT}/tunnel_segment.glb`);
  lap(`segment ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/tunnel_segment.glb`, 'tools/previews/segment.png', [0, 1.6, 14], [0, 3.5, -12], { fov: 75, sun: [0, 1, 0.3], brightness: 4 });
  await renderGLB(`${OUT}/tunnel_segment.glb`, 'tools/previews/segment2.png', [-5.5, 1.5, 11], [5, 3, -4], { fov: 70, sun: [0, 1, 0.3], brightness: 4 });
}

if (want('portal')) {
  const r = await buildPortal(`${OUT}/tunnel_portal.glb`);
  lap(`portal ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/tunnel_portal.glb`, 'tools/previews/portal.png', [6, 4.5, 24], [0, 4.5, 0], { fov: 55, sun: [0.3, 0.6, 0.8], brightness: 1.6 });
  await renderGLB(`${OUT}/tunnel_portal.glb`, 'tools/previews/portal2.png', [-22, 6, 14], [0, 4, 0], { fov: 55, sun: [-0.3, 0.6, 0.8], brightness: 1.6 });
}

if (want('pylon')) {
  const r = await buildPylon(`${OUT}/bridge_pylon_aframe.glb`);
  lap(`pylon ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/bridge_pylon_aframe.glb`, 'tools/previews/pylon.png', [14, 18, 60], [0, 14, 0], { fov: 50, sun: [0.4, 0.7, 0.8], brightness: 1.7 });
  await renderGLB(`${OUT}/bridge_pylon_aframe.glb`, 'tools/previews/pylon2.png', [20, 26, 16], [0, 28, 0], { fov: 50, sun: [0.4, 0.7, 0.8], brightness: 1.7 });
}

if (want('boulder')) {
  const r = await buildBoulder(`${OUT}/alpine_boulder_verge.glb`);
  lap(`boulder ${r.geo.tris} tris ${(r.size / 1e6).toFixed(2)}MB`);
  await renderGLB(`${OUT}/alpine_boulder_verge.glb`, 'tools/previews/boulder.png', [5, 3, 7], [0, 0.9, 0], { fov: 35 });
}
if (want('sky')) { await import('./assets/sky.mjs'); lap('sky'); }
