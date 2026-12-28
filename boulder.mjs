// alpine_boulder_verge.glb
import { Geo, writeGLB } from '../lib/geo.mjs';
import { rockTexture } from '../lib/tex.mjs';
import { makeNoise } from '../lib/core.mjs';
import { addBoulder } from '../lib/rocks.mjs';

export async function buildBoulder(outPath) {
  const N = makeNoise(77);
  const g = new Geo(); const p = g.prim('boulder_rock');
  const rocks = [
    { c: [-1.0, 0.9, 0.1], r: 1.5, sq: 0.78, sub: 3, st: [1.15, 1, 0.9] },
    { c: [1.5, 0.6, -0.3], r: 1.1, sq: 0.8, sub: 2, st: [1.1, 1, 1] },
    { c: [0.3, 0.5, 1.1], r: 0.9, sq: 0.75, sub: 2, st: [1.2, 1, 0.9] },
    { c: [-2.3, 0.5, -0.9], r: 0.9, sq: 0.8, sub: 2, st: [1, 1, 1] },
    { c: [2.6, 0.3, 0.9], r: 0.6, sq: 0.8, sub: 2, st: [1, 1, 1] },
    { c: [-0.2, 0.35, -1.3], r: 0.7, sq: 0.8, sub: 1, st: [1, 1, 1] },
  ];
  rocks.forEach((r, i) => addBoulder(p, { c: r.c, r: r.r, seed: 700 + i * 13, sub: r.sub, squash: r.sq, planes: 6, mossy: true, noise: N, stretch: r.st, mossAmt: 1.0, damp: 1.0 }));
  g.fit([[-3.2, 3.2], [0, 2.2], [-1.8, 1.8]]);
  p.unshareTriplanar(2.5);
  p.nodeName = 'alpine_boulder_verge';
  const tex = rockTexture({ size: 512, seed: 101, layers: 9, moss: 0.3, nStrength: 24 }); // same recipe/seed family as the cliff
  const mats = { boulder_rock: { base: tex.base, normal: tex.normal, orm: tex.orm, rough: 0.96, metal: 0, factor: [1, 1, 1, 1], normalScale: 1.2 } };
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
