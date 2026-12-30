/**
 * PR B-2: Unified 16-Car Chase Master Race Roster.
 *
 * Maps every Garage/Lobby car (3 native Strada `.car` + 13 Draco GLB supercars)
 * to its Strada physics/engine-sound/cockpit host slot (`baseId: 0 | 1 | 2`),
 * real-world length in meters (matching Strada's 4.48–4.72 m scale), and
 * optional fallback paint hex.
 */

export const CM_RACE_ROSTER = [
  // Native Strada `.car` models (baseId 0, 1, 2)
  { key: 'strada_corsa_6s', name: 'CORSA 6S', isGlb: false, baseId: 0, targetLengthM: 4.52, defaultPaint: '#626a76' },
  { key: 'strada_falco_r', name: 'FALCO R', isGlb: false, baseId: 1, targetLengthM: 4.69, defaultPaint: '#ab1e0a' },
  { key: 'strada_strale_82', name: 'STRALE 82', isGlb: false, baseId: 2, targetLengthM: 4.48, defaultPaint: '#0e5148' },

  // 13 Draco GLB Supercars (hosted on closest Strada chassis/audio slot)
  { key: 'scion_gt', name: 'NITRO GT-86', isGlb: true, baseId: 2, targetLengthM: 4.46, defaultPaint: null },
  { key: 'lemans_proto', name: 'LE MANS HYPER-X', isGlb: true, baseId: 1, targetLengthM: 4.72, defaultPaint: null },
  { key: 'razor_f82', name: 'BLAZE M4', isGlb: true, baseId: 0, targetLengthM: 4.62, defaultPaint: null },
  { key: 'solstice_ie', name: 'VIPER GTS', isGlb: true, baseId: 1, targetLengthM: 4.66, defaultPaint: null },
  { key: 'apex_g82', name: 'SHADOW R35', isGlb: true, baseId: 0, targetLengthM: 4.60, defaultPaint: null },
  { key: 'ferrari', name: 'FURY 458', isGlb: true, baseId: 1, targetLengthM: 4.58, defaultPaint: null },
  { key: 'silver_arrow', name: 'PHANTOM P1', isGlb: true, baseId: 1, targetLengthM: 4.70, defaultPaint: null },
  { key: 'valkyr_aero', name: 'APEX VALKYR', isGlb: true, baseId: 1, targetLengthM: 4.68, defaultPaint: null },
  { key: 'v12_goblin', name: 'VENOM V12', isGlb: true, baseId: 1, targetLengthM: 4.60, defaultPaint: null },
  { key: 'titan_ss_70', name: 'TITAN SS 70', isGlb: true, baseId: 2, targetLengthM: 4.74, defaultPaint: null },
  { key: 'hyper_01', name: 'HYPER 01', isGlb: true, baseId: 0, targetLengthM: 4.54, defaultPaint: null },
  { key: 'velocity_v12', name: 'VELOCITY', isGlb: true, baseId: 1, targetLengthM: 4.72, defaultPaint: null },
  { key: 'gtr_18', name: 'GTR 18', isGlb: true, baseId: 1, targetLengthM: 4.66, defaultPaint: null },
];

const ROSTER_BY_KEY = new Map(CM_RACE_ROSTER.map((entry) => [entry.key, entry]));

export const RIVAL_SUPERCAR_KEYS = [
  'razor_f82',
  'ferrari',
  'apex_g82',
  'velocity_v12',
  'gtr_18',
];

export const RIVAL_PAINT_OVERRIDES = [
  null, // razor_f82 keeps iconic livery
  '#a81c18', // ferrari deep Rosso Corsa (won't bloom out)
  '#1c448e', // apex_g82 deep Bayside Blue
  '#b86d00', // velocity_v12 rich metallic amber-gold (no radioactive snow-white bloom)
  null, // gtr_18 keeps P1 GTR livery
];

export function resolveRaceRosterEntry(key, fallbackBaseId = 0) {
  if (typeof key === 'string' && ROSTER_BY_KEY.has(key)) {
    return ROSTER_BY_KEY.get(key);
  }
  const idx = Math.max(0, Math.min(2, Number.isInteger(fallbackBaseId) ? fallbackBaseId : 0));
  return CM_RACE_ROSTER[idx];
}

export function getSavedEquippedCarKey() {
  try {
    const k = localStorage.getItem('the_race_3d_equipped_kit_v1');
    if (k && ROSTER_BY_KEY.has(k)) return k;
  } catch {
    // ignore storage errors
  }
  return 'scion_gt';
}

export function getSavedEquippedPaintHex(forKey) {
  try {
    const equipped = localStorage.getItem('the_race_3d_equipped_kit_v1');
    if (!forKey || equipped === forKey) {
      const p = localStorage.getItem('the_race_3d_equipped_paint_v1');
      if (typeof p === 'string' && /^#[0-9a-f]{6}$/i.test(p.trim())) {
        return p.trim();
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function getRivalGlbConfig(gridSlot, playerCarKey) {
  const idx = Math.max(0, (gridSlot - 1) % RIVAL_SUPERCAR_KEYS.length);
  let key = RIVAL_SUPERCAR_KEYS[idx];
  let paintHex = RIVAL_PAINT_OVERRIDES[idx];
  if (key === playerCarKey) {
    key = idx % 2 === 0 ? 'hyper_01' : 'v12_goblin';
    paintHex = idx % 2 === 0 ? '#d8dee9' : '#2f7a1f';
  }
  const entry = resolveRaceRosterEntry(key, 0);
  return {
    key: entry.key,
    paintHex,
    targetLengthM: entry.targetLengthM,
  };
}
