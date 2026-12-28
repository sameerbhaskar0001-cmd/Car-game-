// alpine_cliff_wall.glb
import { Geo, grid, writeGLB } from '../lib/geo.mjs';
import { rockTexture } from '../lib/tex.mjs';
import { makeNoise, fbm2, ridged2, rng, clamp, smooth, mix, hash1 } from '../lib/core.mjs';
import { addBoulder } from '../lib/rocks.mjs';

export const CLIFF_BOUNDS = [[-14, 14], [-4, 26], [-8, 6]];

export async function buildCliff(outPath, tex) {
  const N = makeNoise(11), N2 = makeNoise(12);
  const g = new Geo();
  const rock = g.prim('cliff_rock');
  const NX = 56, NY = 44; // front face grid
  const XL = 14, YB = -4;
  const topY = (x) => 21.5 + 4.5 * clamp(0.5 + 0.9 * fbm2(N, x * 0.11, 3.1, 4) + 0.35 * ridged2(N2, x * 0.2, 1.7, 3), 0, 1) + 0.0;
  // layered strata: terraces along height with ledges that vary along x
  const strata = (x, y) => {
    const L = y * 0.75 + 2.2 * fbm2(N, x * 0.09, y * 0.05, 3) + 0.8 * fbm2(N2, x * 0.3, y * 0.2, 3);
    const id = Math.floor(L), fr = L - id;
    const r = hash1(id + 400, 5);
    const prof = fr < 0.8 ? Math.pow(fr / 0.8, 0.5) : 1 - ((fr - 0.8) / 0.2) * 0.95;
    return Math.max(0, prof) * (0.5 + 0.9 * r);
  };
  const zFront = (x, y) => {
    const t = (y - YB) / 30;
    const slope = 4.2 - 10.0 * Math.pow(t, 1.15) + 1.2 * Math.sin(t * 3.1);          // leaning back with height
    const buttress = 2.4 * fbm2(N, x * 0.1, y * 0.02 + 9, 3) + 0.5 * ridged2(N2, x * 0.12 + 3, y * 0.03, 3) * (0.4 + t);
    const frac = 0.9 * ridged2(N, x * 0.35, y * 1.3 + 5, 4) * (0.5 + 0.5 * Math.min(1, t * 2));
    const edgeFade = smooth(0, 1.5, XL - Math.abs(x)); // gentle roll-off at the sides
    const Ls = Math.floor(y * 0.75 + 2.2 * fbm2(N, x * 0.09, y * 0.05, 3));
    const bw = 2.0 + 2.2 * hash1(Ls, 9), bx = (x + hash1(Ls, 3) * 6) / bw, bi = Math.floor(bx);
    const blk = (hash1(bi * 31 + Ls, 8) - 0.5) * 1.5 * smooth(0, 0.12, bx - bi) ;
    const front = slope + buttress * 0.8 + 2.5 * strata(x, y) + 0.2 * frac + 0.7 * blk - 1.8;
    return mix(slope - 0.2, front, 0.4 + 0.6 * edgeFade);
  };
  // Front face --------------------------------------------------------
  const topRow = [];
  const pt = (i, j) => {
    const x = -XL + (i / NX) * 2 * XL;
    const ty = topY(x);
    const y = YB + (j / NY) * (ty - YB);
    // vertex color: moss at top & pockets, damp, AO from depth
    return [x, y, ty];
  };
  const base = grid(rock, NX, NY, (i, j) => {
    const [x, y, ty] = pt(i, j);
    const jj = y < 0 ? 0 : 1;
    const z = zFront(x, y);
    return [x, y, z, x / 5.0, -y / 5.0, [1, 1, 1, 1]];
  }, [0, 0, 1], { smooth: true });
  // vertex colour = macro tint (moss, damp, AO) computed after smooth normals
  const cl = (x) => x;
  for (let k = base; k < rock.count; k++) {
    const x = rock.pos[k * 3], y = rock.pos[k * 3 + 1], z = rock.pos[k * 3 + 2];
    const ny = rock.nrm[k * 3 + 1], nz = rock.nrm[k * 3 + 2];
    const t = clamp((y + 4) / 30);
    const topMoss = smooth(0.74, 0.97, t) * (0.55 + 0.45 * fbm2(N, x * 0.4, y * 0.4, 3) * 2);
    const lowMoss = (1 - smooth(0.0, 0.3, t)) * smooth(0.05, 0.5, fbm2(N2, x * 0.35, y * 0.5 + 40, 3) + 0.3);
    const ledge = smooth(0.15, 0.7, ny);
    const mossAmt = clamp((topMoss * 0.9 + lowMoss * 0.8) * (0.25 + 0.9 * ledge) + 0.14 * ledge * smooth(0.5, 0.9, fbm2(N, x * 0.7 + 8, y * 0.7, 3) + 0.5));
    const damp = clamp(smooth(0.62, 0.82, fbm2(N2, x * 1.6, y * 0.09 + 20, 4) * 0.5 + 0.5) * 0.7 + (1 - smooth(0, 0.18, t)) * 0.45);
    const cav = fbm2(N, x * 0.5 + 60, y * 0.5, 3);
    // AO-ish: darker where the face is recessed relative to its envelope
    const env = zFront(x, y) - zFront(x * 0.0 + x, y); // zero; kept simple
    let r = 0.72, gg = 0.72, b = 0.75;
    r *= 1 - damp * 0.4; gg *= 1 - damp * 0.4; b *= 1 - damp * 0.35;
    r = mix(r, 0.6, mossAmt); gg = mix(gg, 0.85, mossAmt); b = mix(b, 0.4, mossAmt);
    const ao = clamp(0.8 + 0.25 * cav + 0.15 * ny, 0.5, 1);
    rock.col[k * 4] = r * ao; rock.col[k * 4 + 1] = gg * ao; rock.col[k * 4 + 2] = b * ao;
  }
  rock.hasCol = true;
  // Top cap ------------------------------------------------------------
  const frontTopZ = (x) => zFront(x, topY(x));
  const NT = 8;
  const topBase = grid(rock, NX, NT, (i, j) => {
    const x = -XL + (i / NX) * 2 * XL; const ty = topY(x); const f = frontTopZ(x);
    const s = j / NT; const z = mix(f, -8, s);
    const y = ty - 0.6 * Math.pow(s, 1.2) + 0.5 * fbm2(N2, x * 0.4, z * 0.4, 3) * (j === 0 || j === NT ? 0 : 1);
    return [x, j === NT ? y - 0.4 : y, z, x / 5, z / 5, [0.55, 0.85, 0.3, 1]];
  }, [0, 1, 0]);
  // Back (flat, buried) & sides ------------------------------------------
  const back = grid(rock, 1, 8, (i, j) => {
    const x = -XL + i * 2 * XL; const y = YB + (j / 8) * (topY(x) - 0.4 - YB);
    return [x, y, -8, x / 5, -y / 5, [0.5, 0.5, 0.5, 1]];
  }, [0, 0, -1]);
  for (const sx of [-1, 1]) {
    const nj = NY;
    grid(rock, 3, nj, (i, j) => {
      const x = sx * XL; const ty = topY(x); const y = YB + (j / nj) * (ty - YB);
      const zf = zFront(x, y);
      const z = mix(zf, -8, i / 3);
      return [x, y, z, z / 5 + 31, -y / 5, [0.7, 0.7, 0.72, 1]];
    }, [sx, 0, 0]);
  }
  // Talus scree boulders at the base ---------------------------------------
  const R = rng(2024);
  const rocks = [
    [-11.2, 0.2, 3.6, 1.9], [-7.9, 0.1, 5.0, 1.3], [-4.8, 0.0, 4.2, 1.7], [-1.2, 0.0, 5.0, 1.0], [2.4, 0.0, 4.5, 2.0],
    [5.6, 0.1, 5.2, 1.2], [8.8, 0.1, 4.2, 1.8], [11.9, 0.2, 3.6, 1.5], [-9.6, 0.3, 4.6, 0.9], [0.4, 0.2, 3.2, 1.3],
    [-3.0, 0.2, 3.0, 1.1], [6.6, 0.1, 3.4, 1.0], [10.5, 0.0, 5.0, 0.8], [-12.5, 0.0, 5.1, 0.9],
  ];
  const rockStart = rock.count;
  rocks.forEach((r, i) => {
    addBoulder(rock, { c: [r[0], r[1] - 0.15 * r[3], r[2]], r: r[3], seed: 300 + i, sub: i < 9 ? 2 : 1, squash: 0.62, planes: 6, tile: 3.0, mossy: true, noise: N });
  });
  // Exact bounds -----------------------------------------------------------
  g.fit(CLIFF_BOUNDS.map((b) => b));
  rock.unshareTriplanar(4.0);
  rock.nodeName = 'alpine_cliff_wall';
  const mats = {
    cliff_rock: { base: tex.base, normal: tex.normal, orm: tex.orm, rough: 0.96, metal: 0, factor: [1, 1, 1, 1], normalScale: 1.2 },
  };
  const size = await writeGLB(outPath, g, mats);
  return { geo: g, mats, size };
}
