// Tiny software rasterizer to eyeball GLBs without a GPU. usage: node tools/preview.mjs file.glb out.png eyeX,eyeY,eyeZ tx,ty,tz [fovDeg] [W H] [sunX,sunY,sunZ]
import { NodeIO } from '@gltf-transform/core';
import { createCanvas, loadImage, ImageData } from '@napi-rs/canvas';
import fs from 'node:fs';

export async function renderGLB(file, out, eye, tgt, { fov = 45, W = 960, H = 600, sun = [0.5, 0.8, 0.6], bg = [150, 180, 215], near = 0.1, far = 2000, brightness = 1.4 } = {}) {
  const io = new NodeIO();
  const doc = await io.read(file);
  const texCache = new Map();
  async function tex(t) {
    if (!t) return null;
    if (texCache.has(t)) return texCache.get(t);
    const img = await loadImage(Buffer.from(t.getImage()));
    const cv = createCanvas(img.width, img.height); const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height);
    const o = { w: img.width, h: img.height, d: d.data }; texCache.set(t, o); return o;
  }
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const dotp = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const f = norm(sub(tgt, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const tanH = Math.tan((fov * Math.PI) / 360), asp = W / H;
  const L = norm(sun);
  const color = new Uint8ClampedArray(W * H * 4); const depth = new Float32Array(W * H).fill(1e9);
  for (let i = 0; i < W * H; i++) { const t = Math.floor(i / W) / H; color[i*4] = bg[0] * (1 - t * 0.3); color[i*4+1] = bg[1] * (1 - t * 0.25); color[i*4+2] = bg[2]; color[i*4+3] = 255; }
  const proj = (p) => {
    const d = sub(p, eye); const x = dotp(d, r), y = dotp(d, u), z = dotp(d, f);
    return [(x / (z * tanH * asp) * 0.5 + 0.5) * W, (1 - (y / (z * tanH) * 0.5 + 0.5)) * H, z];
  };
  const srgb2lin = (c) => Math.pow(c / 255, 2.2);
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION').getArray(), nrm = prim.getAttribute('NORMAL')?.getArray();
    const uv = prim.getAttribute('TEXCOORD_0')?.getArray(), col = prim.getAttribute('COLOR_0');
    const colA = col?.getArray(), colN = col?.getElementSize();
    const idx = prim.getIndices().getArray(); const mat = prim.getMaterial();
    const bt = await tex(mat.getBaseColorTexture()); const bf = mat.getBaseColorFactor();
    const et = await tex(mat.getEmissiveTexture()); const ef = mat.getEmissiveFactor();
    const emissive = ef[0] + ef[1] + ef[2] > 0;
    for (let i = 0; i < idx.length; i += 3) {
      const ids = [idx[i], idx[i+1], idx[i+2]];
      const P = ids.map((k) => [pos[k*3], pos[k*3+1], pos[k*3+2]]);
      const S = P.map(proj); if (S.some((s) => s[2] < near)) continue;
      const fn = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
      const toEye = sub(eye, P[0]);
      if (dotp(fn, toEye) < 0 && !mat.getDoubleSided()) continue;
      const minx = Math.max(0, Math.floor(Math.min(S[0][0], S[1][0], S[2][0]))), maxx = Math.min(W - 1, Math.ceil(Math.max(S[0][0], S[1][0], S[2][0])));
      const miny = Math.max(0, Math.floor(Math.min(S[0][1], S[1][1], S[2][1]))), maxy = Math.min(H - 1, Math.ceil(Math.max(S[0][1], S[1][1], S[2][1])));
      const den = (S[1][1]-S[2][1])*(S[0][0]-S[2][0]) + (S[2][0]-S[1][0])*(S[0][1]-S[2][1]); if (Math.abs(den) < 1e-9) continue;
      for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
        const px = x + 0.5, py = y + 0.5;
        const l0 = ((S[1][1]-S[2][1])*(px-S[2][0]) + (S[2][0]-S[1][0])*(py-S[2][1])) / den;
        const l1 = ((S[2][1]-S[0][1])*(px-S[2][0]) + (S[0][0]-S[2][0])*(py-S[2][1])) / den;
        const l2 = 1 - l0 - l1; if (l0 < 0 || l1 < 0 || l2 < 0) continue;
        const z = l0*S[0][2] + l1*S[1][2] + l2*S[2][2]; const pi = y * W + x; if (z >= depth[pi]) continue;
        depth[pi] = z;
        const lw = [l0, l1, l2];
        let n = [0, 0, 0]; if (nrm) ids.forEach((k, j) => { for (let c = 0; c < 3; c++) n[c] += nrm[k*3+c] * lw[j]; }); n = norm(n);
        let c = [bf[0], bf[1], bf[2]];
        if (bt && uv) {
          let uu = 0, vv = 0; ids.forEach((k, j) => { uu += uv[k*2] * lw[j]; vv += uv[k*2+1] * lw[j]; });
          uu -= Math.floor(uu); vv -= Math.floor(vv);
          const tx = Math.min(bt.w - 1, Math.floor(uu * bt.w)), ty = Math.min(bt.h - 1, Math.floor(vv * bt.h)); const o = (ty * bt.w + tx) * 4;
          c = [c[0] * srgb2lin(bt.d[o]), c[1] * srgb2lin(bt.d[o+1]), c[2] * srgb2lin(bt.d[o+2])];
        }
        if (colA) { ids.forEach((k, j) => { }); let cc = [0, 0, 0]; ids.forEach((k, j) => { for (let q = 0; q < 3; q++) cc[q] += colA[k*colN+q] * lw[j]; }); c = c.map((v, q) => v * cc[q]); }
        const ndl = Math.max(0, dotp(n, L)); const hemi = 0.55 + 0.45 * n[1];
        let lit = ndl * 1.0 + hemi * 0.55;
        let rgb = c.map((v) => v * lit * brightness);
        if (emissive) {
          let e = [ef[0], ef[1], ef[2]];
          if (et && uv) { let uu = 0, vv = 0; ids.forEach((k, j) => { uu += uv[k*2] * lw[j]; vv += uv[k*2+1] * lw[j]; }); uu -= Math.floor(uu); vv -= Math.floor(vv); const tx = Math.min(et.w - 1, Math.floor(uu * et.w)), ty = Math.min(et.h - 1, Math.floor(vv * et.h)); const o = (ty * et.w + tx) * 4; e = e.map((v, q) => v * srgb2lin(et.d[o + q])); }
          rgb = rgb.map((v, q) => v + e[q]);
        }
        const fog = 1 - Math.exp(-z * 0.0009);
        color[pi*4] = Math.pow(Math.min(1, rgb[0]), 1 / 2.2) * 255 * (1 - fog) + bg[0] * fog;
        color[pi*4+1] = Math.pow(Math.min(1, rgb[1]), 1 / 2.2) * 255 * (1 - fog) + bg[1] * fog;
        color[pi*4+2] = Math.pow(Math.min(1, rgb[2]), 1 / 2.2) * 255 * (1 - fog) + bg[2] * fog;
      }
    }
  }
  const cv = createCanvas(W, H); cv.getContext('2d').putImageData(new ImageData(color, W, H), 0, 0);
  fs.writeFileSync(out, cv.toBuffer('image/png'));
}

if (process.argv[1].endsWith('preview.mjs')) {
  const [file, out, e, t, fov, w, h, s] = process.argv.slice(2);
  await renderGLB(file, out, e.split(',').map(Number), t.split(',').map(Number), { fov: Number(fov || 45), W: Number(w || 960), H: Number(h || 600), sun: s ? s.split(',').map(Number) : undefined });
}
