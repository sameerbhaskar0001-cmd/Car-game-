alpine_pass_aaa_pack
====================
Drop-in GLB 2.0 assets (Y-up, 1 unit = 1 m, indexed, no lights/cameras).

alpine_cliff_wall.glb
  bbox [-14, -4, -8] -> [14, 26, 6]
  9648 triangles, 3.49 MB
  materials: cliff_rock
  Layered slate-granite cliff, buried skirt to y=-4, talus boulders at the base. Macro moss/damp/AO is baked into COLOR_0 (three.js GLTFLoader enables vertexColors automatically); detail is in the tiling rock texture set.

alpine_mountain_ring.glb
  bbox [-325, -25, -325] -> [325, 135, 325]
  24480 triangles, 4.79 MB
  materials: mountain_ring
  Closed 360 deg ring (361 columns, seam welded by position). Macro forest / granite / snow-in-gullies / skirt fade are baked into COLOR_0; the 2048x1024 rock albedo+normal+ORM tiles 6x around the ring (u = angle/2pi*6, v = arc length/141 m).

alpine_road_sign.glb
  bbox [-1.45, 0, -1.55] -> [1.45, 4.5, 0.35]
  3112 triangles, 1.81 MB
  materials: steel_frame, sign_plate
  Steel gantry sign. Sign face (sign_plate, 1024x512 sRGB) faces +Z. steel_frame uses a 1024x512 atlas (left half galvanized steel, right half concrete footers) so the asset has exactly the two requested materials.

tunnel_portal.glb
  bbox [-18, 0, -3.25] -> [18, 9.5, 8.5]
  10070 triangles, 5.21 MB
  materials: portal_concrete, gabion_rock, steel, guardrail, led, lane_sign, plaque
  Arched concrete portal facing +Z with stepped brow, chamfered arch ring, voussoirs, gabion wing walls, GALLERIA LAGO plaque, lane-control box, led threshold strips, curbs + guardrail flare. No road / paint geometry at all.

tunnel_segment.glb
  bbox [-8.35, 0, -12] -> [8.35, 8, 12]
  10868 triangles, 3.63 MB
  materials: tunnel_concrete, ceramic_tile, led, amber, equip, steel
  Seamless 24 m tile (ribs at z=-12/-6/0/6/12 are half-ribs at the ends so tiles join exactly). Vault springs at (+-7.5, 5.4) with crown y=8.0 so every vertex stays outside the |x|<7, 0<y<6 clearance box; raised walkway curbs occupy |x| 7.0..7.5.

bridge_pylon_aframe.glb
  bbox [-11.5, -28, -3.6] -> [11.5, 41, 3.6]
  21732 triangles, 3.76 MB
  materials: pylon_concrete, steel, grating, red
  A-frame pylon: foundation y=-28, deck y=0, apex y=41. Red beacon is its own node `bridge_beacon_top` (material `red`). Catwalk grating uses alphaMode MASK.

alpine_boulder_verge.glb
  bbox [-3.2, 0, -1.8] -> [3.2, 2.2, 1.8]
  2640 triangles, 1.10 MB
  materials: boulder_rock
  Boulder cluster sharing the cliff rock recipe (512 px textures), moss caps + damp skirts in COLOR_0.

sky/*.jpg  2048x1024 equirectangular panoramas (THREE.EquirectangularReflectionMapping, colorSpace = SRGBColorSpace).

See manifest.json for exact numbers.
