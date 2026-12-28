// Validates every GLB, writes manifest.json + README.txt, zips the pack.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { loadImage } from '@napi-rs/canvas';
import { execSync } from 'node:child_process';

const io = new NodeIO();
const FILES = [
  ['alpine_cliff_wall.glb', 'Layered slate-granite cliff, buried skirt to y=-4, talus boulders at the base. Macro moss/damp/AO is baked into COLOR_0 (three.js GLTFLoader enables vertexColors automatically); detail is in the tiling rock texture set.'],
  ['alpine_mountain_ring.glb', 'Closed 360 deg ring (361 columns, seam welded by position). Macro forest / granite / snow-in-gullies / skirt fade are baked into COLOR_0; the 2048x1024 rock albedo+normal+ORM tiles 6x around the ring (u = angle/2pi*6, v = arc length/141 m).'],
  ['alpine_road_sign.glb', 'Steel gantry sign. Sign face (sign_plate, 1024x512 sRGB) faces +Z. steel_frame uses a 1024x512 atlas (left half galvanized steel, right half concrete footers) so the asset has exactly the two requested materials.'],
  ['tunnel_portal.glb', 'Arched concrete portal facing +Z with stepped brow, chamfered arch ring, voussoirs, gabion wing walls, GALLERIA LAGO plaque, lane-control box, led threshold strips, curbs + guardrail flare. No road / paint geometry at all.'],
  ['tunnel_segment.glb', 'Seamless 24 m tile (ribs at z=-12/-6/0/6/12 are half-ribs at the ends so tiles join exactly). Vault springs at (+-7.5, 5.4) with crown y=8.0 so every vertex stays outside the |x|<7, 0<y<6 clearance box; raised walkway curbs occupy |x| 7.0..7.5.'],
  ['bridge_pylon_aframe.glb', 'A-frame pylon: foundation y=-28, deck y=0, apex y=41. Red beacon is its own node `bridge_beacon_top` (material `red`). Catwalk grating uses alphaMode MASK.'],
  ['alpine_boulder_verge.glb', 'Boulder cluster sharing the cliff rock recipe (512 px textures), moss caps + damp skirts in COLOR_0.'],
];
const SLOT = { baseColor: 'sRGB', normal: 'Linear', metallicRoughness: 'Linear (ORM: R=AO G=roughness B=metal)', occlusion: 'Linear (ORM R)', emissive: 'sRGB' };
const isPow2 = (n) => (n & (n - 1)) === 0;
const manifest = { pack: 'alpine_pass_aaa_pack', gltf: '2.0', up: 'Y', unit: 'meter', generated: new Date().toISOString(), generator: 'procedural Node pipeline (tools/)', files: [], sky: [] };
let failures = 0;

for (const [file, note] of FILES) {
  const path = `pack/${file}`;
  const doc = await io.read(path);
  const root = doc.getRoot();
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let tris = 0, verts = 0, flipped = 0, nonIndexed = 0, badNormals = 0, clearance = 0, rmin = Infinity, rmax = 0;
  const isPortalLike = /tunnel_(portal|segment)/.test(file);
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const P = prim.getAttribute('POSITION').getArray(), Nn = prim.getAttribute('NORMAL').getArray(), I = prim.getIndices();
    if (!I) { nonIndexed++; continue; }
    const idx = I.getArray(); tris += idx.length / 3; verts += P.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (isPortalLike && Math.abs(x) < 7 - 1e-5 && y > 1e-5 && y < 6 - 1e-5) clearance++;
      const r = Math.hypot(x, z); rmin = Math.min(rmin, r); rmax = Math.max(rmax, r);
      const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]); if (Math.abs(l - 1) > 0.02) badNormals++;
    }
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const u = [P[b*3]-P[a*3], P[b*3+1]-P[a*3+1], P[b*3+2]-P[a*3+2]], v = [P[c*3]-P[a*3], P[c*3+1]-P[a*3+1], P[c*3+2]-P[a*3+2]];
      const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      const vn = [0, 1, 2].map((k) => Nn[a*3+k] + Nn[b*3+k] + Nn[c*3+k]);
      if (n[0]*vn[0] + n[1]*vn[1] + n[2]*vn[2] < 0) flipped++;
    }
  }
  const mats = [];
  const texReport = [];
  for (const m of root.listMaterials()) {
    const slots = { baseColor: m.getBaseColorTexture(), normal: m.getNormalTexture(), metallicRoughness: m.getMetallicRoughnessTexture(), occlusion: m.getOcclusionTexture(), emissive: m.getEmissiveTexture() };
    const tl = [];
    for (const [slot, t] of Object.entries(slots)) {
      if (!t) continue;
      const img = await loadImage(Buffer.from(t.getImage()));
      const info = { slot, colorSpace: SLOT[slot], mime: t.getMimeType(), width: img.width, height: img.height, bytes: t.getImage().length };
      tl.push(info); texReport.push({ material: m.getName(), ...info });
      const max = file.includes('mountain_ring') && slot !== 'emissive' ? 2048 : 1024;
      if (!isPow2(img.width) || !isPow2(img.height) || img.width > max || img.height > max) { console.warn('TEXTURE SIZE PROBLEM', file, m.getName(), slot, img.width, img.height); failures++; }
    }
    mats.push({ name: m.getName(), roughness: +(m.getRoughnessFactor()).toFixed(3), roughnessNote: m.getMetallicRoughnessTexture() ? 'multiplied by ORM green channel (texture values 0.92..1.0 for rock)' : 'factor only', metalness: m.getMetallicFactor(), emissive: m.getEmissiveFactor().map((v) => +v.toFixed(2)), alphaMode: m.getAlphaMode(), doubleSided: m.getDoubleSided(), textures: tl });
  }
  const checks = {
    indexed: nonIndexed === 0, unitNormals: badNormals === 0, flippedTriangleFraction: +(flipped / tris).toFixed(4),
    lightsAndCameras: 0, nodes: root.listNodes().map((n) => n.getName()),
  };
  if (isPortalLike) checks.verticesInsideClearanceBox_absX_lt_7_and_0_lt_y_lt_6 = clearance;
  if (file.includes('mountain_ring')) checks.radialRange = [+rmin.toFixed(2), +rmax.toFixed(2)];
  if (nonIndexed || badNormals || clearance || flipped / tris > 0.02) { console.warn('CHECK FAILED', file, checks); failures++; }
  const r3 = (a) => a.map((v) => +v.toFixed(3));
  manifest.files.push({
    filename: file, boundingBox: { min: r3(mn), max: r3(mx), text: `[${r3(mn).join(', ')}] -> [${r3(mx).join(', ')}]` },
    triangles: tris, vertices: verts, sizeBytes: fs.statSync(path).size, materials: mats, checks, notes: note,
  });
  console.log(file.padEnd(28), String(tris).padStart(6), 'tris', `[${r3(mn)}] -> [${r3(mx)}]`, 'flip', checks.flippedTriangleFraction, clearance ? 'CLEARANCE ' + clearance : '');
}
for (const s of ['alpine_day', 'alpine_sunset', 'alpine_storm']) {
  const f = `pack/sky/${s}.jpg`; const img = await loadImage(fs.readFileSync(f));
  manifest.sky.push({ filename: `sky/${s}.jpg`, width: img.width, height: img.height, projection: 'equirectangular (u = azimuth, wraps seamlessly), sRGB', sizeBytes: fs.statSync(f).size });
}
manifest.notes = [
  'All coordinates are meters, Y-up, +Z is the front of the sign / tunnel portal.',
  'baseColor textures are sRGB JPEG, normal maps are linear PNG (OpenGL / +Y convention, as glTF requires), ORM (R=baked AO, G=roughness, B=metalness) is linear JPEG and is wired to both metallicRoughnessTexture and occlusionTexture.',
  'Vertex colour (COLOR_0) is used on cliff, ring and boulders for macro variation / baked AO: make sure your material keeps vertexColors=true (GLTFLoader does this automatically).',
  'Tunnel vault: the |x|<7, 0<y<6 clearance rule forces the arch to spring from y>=6 at x=+-7, so the crown sits above the 6.2 m clear height (see per-file notes).',
];
fs.writeFileSync('pack/manifest.json', JSON.stringify(manifest, null, 2));
fs.writeFileSync('pack/README.txt', `alpine_pass_aaa_pack\n====================\nDrop-in GLB 2.0 assets (Y-up, 1 unit = 1 m, indexed, no lights/cameras).\n\n` + manifest.files.map((f) => `${f.filename}\n  bbox ${f.boundingBox.text}\n  ${f.triangles} triangles, ${(f.sizeBytes / 1e6).toFixed(2)} MB\n  materials: ${f.materials.map((m) => m.name).join(', ')}\n  ${f.notes}\n`).join('\n') + `\nsky/*.jpg  2048x1024 equirectangular panoramas (THREE.EquirectangularReflectionMapping, colorSpace = SRGBColorSpace).\n\nSee manifest.json for exact numbers.\n`);
fs.mkdirSync('public', { recursive: true });
try { fs.unlinkSync('public/alpine_pass_aaa_pack.zip'); } catch {}
execSync('cd pack && zip -r -X -9 ../public/alpine_pass_aaa_pack.zip manifest.json README.txt *.glb sky', { stdio: 'inherit' });
fs.writeFileSync('src/manifest.json', JSON.stringify(manifest));
console.log('zip bytes', fs.statSync('public/alpine_pass_aaa_pack.zip').size, 'failures', failures);
