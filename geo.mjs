// Geometry accumulation, primitive builders and the GLB writer.
import { Document, NodeIO } from '@gltf-transform/core';

export class Prim {
  constructor(mat) { this.mat = mat; this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.idx = []; this.hasCol = false; this.name = null; }
  get count() { return this.pos.length / 3; }
  v(x, y, z, nx = 0, ny = 1, nz = 0, u = 0, v = 0, c = null) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, v);
    if (c) { this.hasCol = true; this.col.push(c[0], c[1], c[2], c[3] ?? 1); } else this.col.push(1, 1, 1, 1);
    return this.count - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  get tris() { return this.idx.length / 3; }
  // smooth normals from indexed faces (area weighted), for verts index range [from,to)
  smooth(from = 0, to = this.count, idxFrom = 0) {
    const n = new Float64Array(this.count * 3);
    for (let i = idxFrom; i < this.idx.length; i += 3) {
      const [a, b, c] = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      const p = this.pos;
      const ux = p[b*3]-p[a*3], uy = p[b*3+1]-p[a*3+1], uz = p[b*3+2]-p[a*3+2];
      const vx = p[c*3]-p[a*3], vy = p[c*3+1]-p[a*3+1], vz = p[c*3+2]-p[a*3+2];
      const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      for (const k of [a, b, c]) { n[k*3] += nx; n[k*3+1] += ny; n[k*3+2] += nz; }
    }
    for (let i = from; i < to; i++) {
      const l = Math.hypot(n[i*3], n[i*3+1], n[i*3+2]) || 1;
      this.nrm[i*3] = n[i*3]/l; this.nrm[i*3+1] = n[i*3+1]/l; this.nrm[i*3+2] = n[i*3+2]/l;
    }
  }
  // flip winding of triangles from idxFrom where predicate says the face points the wrong way
  orient(idxFrom, wantFn) {
    const p = this.pos;
    for (let i = idxFrom; i < this.idx.length; i += 3) {
      const [a, b, c] = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      const ux = p[b*3]-p[a*3], uy = p[b*3+1]-p[a*3+1], uz = p[b*3+2]-p[a*3+2];
      const vx = p[c*3]-p[a*3], vy = p[c*3+1]-p[a*3+1], vz = p[c*3+2]-p[a*3+2];
      const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx];
      const cx = (p[a*3]+p[b*3]+p[c*3])/3, cy = (p[a*3+1]+p[b*3+1]+p[c*3+1])/3, cz = (p[a*3+2]+p[b*3+2]+p[c*3+2])/3;
      const w = wantFn([cx, cy, cz], n);
      if (w < 0) { this.idx[i + 1] = c; this.idx[i + 2] = b; }
    }
  }
  compact() { // drop vertices no triangle references
    const used = new Uint8Array(this.count); for (const i of this.idx) used[i] = 1;
    const remap = new Int32Array(this.count).fill(-1); let n = 0;
    const np = [], nn = [], nu = [], nc = [];
    for (let i = 0; i < this.count; i++) if (used[i]) { remap[i] = n++; np.push(this.pos[i*3], this.pos[i*3+1], this.pos[i*3+2]); nn.push(this.nrm[i*3], this.nrm[i*3+1], this.nrm[i*3+2]); nu.push(this.uv[i*2], this.uv[i*2+1]); nc.push(this.col[i*4], this.col[i*4+1], this.col[i*4+2], this.col[i*4+3]); }
    this.pos = np; this.nrm = nn; this.uv = nu; this.col = nc; this.idx = this.idx.map((i) => remap[i]);
  }
  // give every triangle its own vertices with projected UVs (triplanar style, chosen by face normal)
  unshareTriplanar(tile, idxFrom = 0, offset = [0, 0]) {
    const old = { pos: this.pos, nrm: this.nrm, uv: this.uv, col: this.col, idx: this.idx };
    const np = { pos: [], nrm: [], uv: [], col: [], idx: [] };
    this.pos = np.pos; this.nrm = np.nrm; this.uv = np.uv; this.col = np.col; this.idx = np.idx;
    const keep = old.idx.slice(0, idxFrom); // not supported for partial; keep simple
    for (let i = 0; i < old.idx.length; i += 3) {
      const ids = [old.idx[i], old.idx[i + 1], old.idx[i + 2]];
      const P = ids.map((k) => [old.pos[k*3], old.pos[k*3+1], old.pos[k*3+2]]);
      const e1 = P[1].map((v, j) => v - P[0][j]), e2 = P[2].map((v, j) => v - P[0][j]);
      const fn = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]].map(Math.abs);
      const base = this.count;
      ids.forEach((k, j) => {
        const [x, y, z] = P[j];
        let u, v;
        if (fn[1] >= fn[0] && fn[1] >= fn[2]) { u = x; v = z; }
        else if (fn[0] >= fn[2]) { u = z + 17.3; v = -y; }
        else { u = x + 5.1; v = -y; }
        this.pos.push(x, y, z); this.nrm.push(old.nrm[k*3], old.nrm[k*3+1], old.nrm[k*3+2]);
        this.uv.push(u / tile + offset[0], v / tile + offset[1]);
        this.col.push(old.col[k*4], old.col[k*4+1], old.col[k*4+2], old.col[k*4+3]);
      });
      this.idx.push(base, base + 1, base + 2);
    }
  }
}

export class Geo {
  constructor() { this.prims = new Map(); this.nodes = []; }
  prim(mat) { if (!this.prims.has(mat)) this.prims.set(mat, new Prim(mat)); return this.prims.get(mat); }
  bounds(filter) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of this.prims.values()) {
      if (filter && !filter(p)) continue;
      for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.pos[i + k]); mx[k] = Math.max(mx[k], p.pos[i + k]); }
    }
    return [mn, mx];
  }
  get tris() { let t = 0; for (const p of this.prims.values()) t += p.tris; return t; }
  // linear per-axis remap of everything so the bounds land exactly on target (axes with null skipped)
  fit(target) {
    const [mn, mx] = this.bounds();
    for (const p of this.prims.values()) {
      for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) {
        const t = target[k]; if (!t) continue;
        p.pos[i + k] = t[0] + ((p.pos[i + k] - mn[k]) / (mx[k] - mn[k])) * (t[1] - t[0]);
      }
    }
  }
}

// ------------------------------------------------------------ builders
const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const neg = (a) => [-a[0], -a[1], -a[2]];

// Axis aligned (or Z-rotated) box. opts: tile (uv meters per repeat), rotZ, skip:[faces], col, uvRect (map each face 0..1 into rect [u0,v0,u1,v1]), uvOff
export function box(prim, c, s, o = {}) {
  const rz = o.rotZ || 0, cs = Math.cos(rz), sn = Math.sin(rz);
  const ex = [cs, sn, 0], ey = [-sn, cs, 0], ez = [0, 0, 1];
  const faces = [
    ['+x', ey, ez, ex, 1, 2, 0], ['-x', ez, ey, neg(ex), 2, 1, 0],
    ['+y', ez, ex, ey, 2, 0, 1], ['-y', ex, ez, neg(ey), 0, 2, 1],
    ['+z', ex, ey, ez, 0, 1, 2], ['-z', ey, ex, neg(ez), 1, 0, 2],
  ];
  const hs = [s[0] / 2, s[1] / 2, s[2] / 2];
  const tile = o.tile || 1;
  for (const [name, t, b, n, ti, bi, ni] of faces) {
    if (o.skip && o.skip.includes(name)) continue;
    const ctr = [c[0] + n[0]*hs[ni] * (name[0] === '-' ? 1 : 1), c[1] + n[1]*hs[ni], c[2] + n[2]*hs[ni]];
    const ht = hs[ti], hb = hs[bi];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ids = corners.map(([a, bb]) => {
      const p = [ctr[0] + t[0]*ht*a + b[0]*hb*bb, ctr[1] + t[1]*ht*a + b[1]*hb*bb, ctr[2] + t[2]*ht*a + b[2]*hb*bb];
      let u, v;
      if (o.uvRect) { const [u0, v0, u1, v1] = o.uvRect; u = u0 + (a * 0.5 + 0.5) * (u1 - u0); v = v1 - (bb * 0.5 + 0.5) * (v1 - v0); }
      else { u = dot(p, t) / tile + (o.uvOff?.[0] || 0); v = -dot(p, b) / tile + (o.uvOff?.[1] || 0); }
      return prim.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v, o.col);
    });
    prim.quad(ids[0], ids[1], ids[2], ids[3]);
  }
}
// cylinder between two points
export function cyl(prim, p0, p1, r0, r1, seg, o = {}) {
  const d = [p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2]]; const L = Math.hypot(...d);
  const w = d.map((v) => v / L);
  const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = cross(ref, w); const al = Math.hypot(...a); const A = a.map((v) => v / al);
  const B = cross(w, A);
  const rows = [];
  const tile = o.tile || 1;
  for (const [p, r, ti] of [[p0, r0, 0], [p1, r1, 1]]) {
    const row = [];
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const nx = A[0]*c + B[0]*s, ny = A[1]*c + B[1]*s, nz = A[2]*c + B[2]*s;
      const sl = (r0 - r1) / L; const nl = Math.hypot(1, sl);
      row.push(prim.v(p[0]+nx*r, p[1]+ny*r, p[2]+nz*r, (nx + w[0]*sl)/nl, (ny + w[1]*sl)/nl, (nz + w[2]*sl)/nl, (i / seg) * Math.PI * 2 * Math.max(r0, r1) / tile, ti * L / tile, o.col));
    }
    rows.push(row);
  }
  for (let i = 0; i < seg; i++) prim.quad(rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]);
  // winding check vs outward normal
  const start = prim.idx.length - seg * 6;
  prim.orient(start, (c, n) => {
    const t = [c[0]-p0[0], c[1]-p0[1], c[2]-p0[2]]; const k = dot(t, w);
    const rad = [t[0]-w[0]*k, t[1]-w[1]*k, t[2]-w[2]*k]; return dot(rad, n);
  });
  if (o.caps !== false) {
    for (const [p, r, dir, row] of [[p0, r0, -1, 0], [p1, r1, 1, 1]]) {
      if (r <= 0) continue;
      const ctr = prim.v(p[0], p[1], p[2], w[0]*dir, w[1]*dir, w[2]*dir, 0.5, 0.5, o.col);
      const ring = [];
      for (let i = 0; i <= seg; i++) {
        const th = (i / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        ring.push(prim.v(p[0]+(A[0]*c+B[0]*s)*r, p[1]+(A[1]*c+B[1]*s)*r, p[2]+(A[2]*c+B[2]*s)*r, w[0]*dir, w[1]*dir, w[2]*dir, 0.5 + c * 0.5 * r / Math.max(r0, r1), 0.5 + s * 0.5 * r / Math.max(r0, r1), o.col));
      }
      const st = prim.idx.length;
      for (let i = 0; i < seg; i++) prim.tri(ctr, ring[i], ring[i + 1]);
      prim.orient(st, (c, n) => dot(n, w) * dir);
    }
  }
}
// Convex polygon prism: poly = [[x,y]...] CCW (viewed from +z), extruded z0..z1
export function prism(prim, poly, z0, z1, o = {}) {
  const tile = o.tile || 1, n = poly.length;
  let per = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const dx = b[0]-a[0], dy = b[1]-a[1]; const l = Math.hypot(dx, dy);
    const nx = dy / l, ny = -dx / l;
    const ia = prim.v(a[0], a[1], z0, nx, ny, 0, per / tile, -z0 / tile, o.col);
    const ib = prim.v(b[0], b[1], z0, nx, ny, 0, (per + l) / tile, -z0 / tile, o.col);
    const ic = prim.v(b[0], b[1], z1, nx, ny, 0, (per + l) / tile, -z1 / tile, o.col);
    const id = prim.v(a[0], a[1], z1, nx, ny, 0, per / tile, -z1 / tile, o.col);
    prim.quad(ia, ib, ic, id); per += l;
  }
  for (const [z, nz] of [[z0, -1], [z1, 1]]) {
    if (o.caps === false) break;
    const ids = poly.map((p) => prim.v(p[0], p[1], z, 0, 0, nz, p[0] / tile, -p[1] / tile, o.col));
    const st = prim.idx.length;
    for (let i = 1; i < n - 1; i++) prim.tri(ids[0], ids[i], ids[i + 1]);
    prim.orient(st, (c, nn) => nn[2] * nz);
  }
}
// grid surface: fn(i,j)->[x,y,z,u,v,col?]; facing hint vector for winding
export function grid(prim, ni, nj, fn, facing, o = {}) {
  const base = prim.count;
  for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
    const r = fn(i, j); prim.v(r[0], r[1], r[2], 0, 1, 0, r[3], r[4], r[5]);
  }
  const st = prim.idx.length;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const a = base + j * (ni + 1) + i, b = a + 1, c = b + (ni + 1), d = a + (ni + 1);
    if (o.skip && o.skip(i, j)) continue;
    prim.quad(a, b, c, d);
  }
  if (facing) prim.orient(st, (c, n) => (typeof facing === 'function' ? facing(c, n) : dot(n, facing)));
  if (o.smooth !== false) prim.smooth(base, prim.count, st);
  return base;
}

// ------------------------------------------------------------ GLB writer
// mats: { name: { base:{buf,mime}, normal, orm, factor:[r,g,b,a] (linear), rough, metal, emissive:[r,g,b], emissiveTex, ... } }
export async function writeGLB(path, geo, mats, nodeNames = {}) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('scene');
  const texCache = new Map();
  const mkTex = (spec, name) => {
    if (!spec) return null;
    if (!texCache.has(spec.buf)) texCache.set(spec.buf, doc.createTexture(name).setImage(new Uint8Array(spec.buf)).setMimeType(spec.mime || 'image/jpeg'));
    return texCache.get(spec.buf);
  };
  const gmats = {};
  for (const [name, m] of Object.entries(mats)) {
    const gm = doc.createMaterial(name).setBaseColorFactor(m.factor || [1, 1, 1, 1]).setRoughnessFactor(m.rough ?? 1).setMetallicFactor(m.metal ?? 0).setDoubleSided(!!m.double);
    if (m.base) gm.setBaseColorTexture(mkTex(m.base, name + '_baseColor'));
    if (m.normal) gm.setNormalTexture(mkTex(m.normal, name + '_normal')).setNormalScale(m.normalScale ?? 1);
    if (m.orm) { const t = mkTex(m.orm, name + '_orm'); gm.setMetallicRoughnessTexture(t); if (m.useAO !== false) gm.setOcclusionTexture(t).setOcclusionStrength(m.aoStrength ?? 1); }
    if (m.alphaMode) gm.setAlphaMode(m.alphaMode).setAlphaCutoff(m.alphaCutoff ?? 0.5);
    if (m.emissive) gm.setEmissiveFactor(m.emissive);
    if (m.emissiveTex) gm.setEmissiveTexture(mkTex(m.emissiveTex, name + '_emissive'));
    gmats[name] = gm;
  }
  const meshByNode = new Map();
  for (const p of geo.prims.values()) p.compact();
  for (const p of geo.prims.values()) {
    const nodeName = p.nodeName || p.mat;
    if (!meshByNode.has(nodeName)) meshByNode.set(nodeName, doc.createMesh(nodeName));
    if (p.idx.length === 0) continue;
    const acc = (arr, type, Ctor) => doc.createAccessor().setType(type).setArray(new Ctor(arr)).setBuffer(buffer);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', acc(p.pos, 'VEC3', Float32Array))
      .setAttribute('NORMAL', acc(p.nrm, 'VEC3', Float32Array))
      .setAttribute('TEXCOORD_0', acc(p.uv, 'VEC2', Float32Array))
      .setIndices(acc(p.idx, 'SCALAR', p.count > 65535 ? Uint32Array : Uint16Array))
      .setMaterial(gmats[p.mat]);
    if (!gmats[p.mat]) throw new Error('missing material ' + p.mat);
    if (p.hasCol) prim.setAttribute('COLOR_0', acc(p.col, 'VEC4', Float32Array));
    meshByNode.get(nodeName).addPrimitive(prim);
  }
  for (const [name, mesh] of meshByNode) scene.addChild(doc.createNode(name).setMesh(mesh));
  const io = new NodeIO();
  const glb = await io.writeBinary(doc);
  const fs = await import('node:fs');
  fs.writeFileSync(path, glb);
  return glb.length;
}
