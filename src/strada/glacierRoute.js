/**
 * CHASE MASTER — Original Standalone Track #1: GLACIER PASS (Snow Summit)
 *
 * 100% original spline, elevation, road width (12.0 m total = ±6.0 m), tunnels,
 * steel ravine viaduct, frozen glacier lake, and flanking alpine peak corridor.
 * Zero dependency on Passo Sera's baked `.bin` coordinates.
 */
import { Vector3, MathUtils } from 'three';

export const { clamp, lerp } = MathUtils;
export const mix = lerp;
export const TAU = Math.PI * 2;

export const LENGTH = 6000;
export const PAVE = 6.0; // 12.0 m total paved width (±6.0 m)
export const RAIL = 6.45; // W-beam guardrail setback
export const CHUNK = 80;

export const tunnels = [
  [1820, 2080], // West Avalanche Gallery (open valley pillars + warm sodium lamps)
  [3240, 3500], // North Glacier Portal Tunnel
];

export const bridges = [
  [2420, 2720], // High Steel Arch Ravine Viaduct
];

export const lakes = [
  { start: 160, end: 1340, side: -1, offsetL: -124, width: 220, waterY: 16.5 },
];

export const sections = [
  { name: 'Glacier Basin', label: 'Frozen lake valley', start: 0 },
  { name: 'Timber Climb', label: 'Snow pine switchbacks', start: 1500 },
  { name: 'Whiteout Viaduct', label: 'Ravine bridge & tunnel', start: 2400 },
  { name: 'Ice Crest', label: 'Summit ridge run', start: 3800 },
  { name: 'Apex Descent', label: 'Finish gantry sprint', start: 5200 },
];

export function smooth(a, b, x) {
  const f = clamp((x - a) / (b - a), 0, 1);
  return f * f * (3 - 2 * f);
}

export function ranges(d, arr, pad = 0) {
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    if (d < a[0] - pad) return null;
    if (d <= a[1] + pad) return a;
  }
  return null;
}

export function blend(d, list, pad) {
  const m = ranges(d, list, pad);
  return m ? smooth(-pad, 0, Math.min(d - m[0], m[1] - d)) : 0;
}

export function random(seed) {
  let x = seed | 0;
  return () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  let k = Math.imul(ix ^ 0x45d9f3b, 0x27d4eb2d) ^ Math.imul(iz ^ 0x165667b1, 0x1b873593);
  k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d);
  return ((k ^ (k >>> 12)) >>> 0) / 4294967296;
}

export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(0, 1, x - ix);
  const fz = smooth(0, 1, z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return mix(mix(a, b, fx), mix(c, d, fx), fz);
}

export function fbm2(x, z) {
  return (
    noise2(x, z) * 0.56 +
    noise2(x * 2.11 + 17.3, z * 2.03 - 9.7) * 0.28 +
    noise2(x * 4.27 - 31.1, z * 4.19 + 11.4) * 0.16
  );
}

// Arc-length table (-600 m lead-in to +600 m run-off)
const PAD = 600;
const SIZE = LENGTH + PAD * 2 + 8;
const X = new Float64Array(SIZE);
const Z = new Float64Array(SIZE);
const Y = new Float64Array(SIZE);
const A = new Float64Array(SIZE);
const K = new Float64Array(SIZE);
const S = new Float64Array(SIZE);
const B = new Float64Array(SIZE);

// Ground (22 m) -> Smooth Realistic Alpine Pass Climb (148 m summit) -> Scenic Finish (118 m)
// Keeps distant switchbacks cleanly grounded instead of looking like floating sky dots!
const elevationNodes = [
  [-700, 22],
  [0, 22],
  [450, 24],
  [950, 28],
  [1450, 38],
  [1820, 52],
  [2180, 68],
  [2420, 76],
  [2720, 78], // Level viaduct bridge crossing ravine
  [3080, 92],
  [3500, 108],
  [3950, 126],
  [4450, 142],
  [4950, 148], // Realistic scenic snow summit
  [5400, 138],
  [5800, 124],
  [6050, 118],
  [6700, 116],
];

// Curvy alpine touge: sweeping lakeside bends -> canyon S-curves -> thrilling summit drift hairpins -> finish sprint
const headingNodes = [
  [-700, 0.0],
  [-80, 0.0],
  [140, 0.08],
  [360, -0.34],
  [580, 0.28],
  [820, 0.62],
  [1060, 0.14],
  [1280, -0.46],
  [1520, -0.78],
  [1740, -0.32],
  [1960, -0.18], // Tunnel #1 curved avalanche gallery
  [2180, 0.42],
  [2360, 0.16],
  [2440, 0.12],
  [2720, 0.12], // Straight dramatic viaduct bridge crossing ravine
  [2920, -0.48],
  [3120, -0.84],
  [3340, -0.38], // Tunnel #2 sweeping exit
  [3540, -0.06],
  [3740, 0.56],
  [3940, 1.18], // Night entry hairpin #1 right
  [4160, 0.42],
  [4380, -0.68], // Hairpin #2 left
  [4600, -1.24],
  [4820, -0.42],
  [5040, 0.52], // Sweeping night S-bend
  [5260, 0.96],
  [5480, 0.28],
  [5700, -0.16],
  [5960, 0.0],
  [6700, 0.0],
];

function sampleCatmull(points, d, idx) {
  const [a, y] = points[idx];
  const [b, t] = points[idx + 1];
  const [c, r] = points[Math.max(0, idx - 1)];
  const [e, q] = points[Math.min(points.length - 1, idx + 2)];
  const f = clamp((d - a) / Math.max(1e-4, b - a), 0, 1);
  const m0 = ((t - r) * (b - a)) / Math.max(1e-4, b - c);
  const m1 = ((q - y) * (b - a)) / Math.max(1e-4, e - a);
  return mix(y, t, f * f * (3 - 2 * f)) + f * (1 - f) * ((1 - f) * m0 - f * m1);
}

(function buildGlacierPath() {
  let gi = 0;
  let hi = 0;
  for (let i = 0; i < SIZE; i++) {
    const d = i - PAD;
    while (gi + 1 < headingNodes.length - 1 && d > headingNodes[gi + 1][0]) gi++;
    while (hi + 1 < elevationNodes.length - 1 && d > elevationNodes[hi + 1][0]) hi++;
    A[i] = sampleCatmull(headingNodes, d, gi);
    Y[i] =
      sampleCatmull(elevationNodes, d, hi) +
      Math.sin(d * 0.011) * 1.15 +
      Math.sin(d * 0.029 + 0.8) * 0.25;
    if (i > 0) {
      const theta = (A[i - 1] + A[i]) * 0.5;
      const dy = Y[i] - Y[i - 1];
      const run = Math.sqrt(Math.max(0.05, 1 - dy * dy));
      X[i] = X[i - 1] + Math.sin(theta) * run;
      Z[i] = Z[i - 1] - Math.cos(theta) * run;
    }
  }
  for (let i = 1; i < SIZE - 1; i++) {
    S[i] = (Y[i + 1] - Y[i - 1]) * 0.5;
    K[i] = (A[i + 1] - A[i - 1]) * 0.5;
    // Authentic motorsport camber banking into curves
    B[i] = clamp(
      (A[Math.min(SIZE - 1, i + 18)] - A[Math.max(0, i - 18)]) * -0.105,
      -0.068,
      0.068
    );
  }
  const ox = X[PAD];
  const oz = Z[PAD];
  for (let i = 0; i < SIZE; i++) {
    X[i] -= ox;
    Z[i] -= oz;
  }
})();

function sample(arr, d) {
  const a = clamp(d + PAD, 1, SIZE - 3);
  const i = Math.floor(a);
  return mix(arr[i], arr[i + 1], a - i);
}

export const heading = (d) => sample(A, d);
export const grade = (d) => sample(S, d);
export const altitude = (d) => sample(Y, d);
export const curve = (d) => sample(K, d);
export const bank = (d) => sample(B, d);

export function roadPoint(d, l = 0, h = 0, target = new Vector3()) {
  const a = heading(d);
  return target.set(
    sample(X, d) + l * Math.cos(a),
    sample(Y, d) + h + l * bank(d),
    sample(Z, d) + l * Math.sin(a)
  );
}

export function tunnelShade(d) {
  return blend(d, tunnels, 16);
}

export function bridgeExtent(d) {
  return blend(d, bridges, 12);
}

export function stageAt(d) {
  for (let i = sections.length - 1; i >= 0; i--) {
    if (d >= sections[i].start) return i;
  }
  return 0;
}

/**
 * Analytic flanking terrain profile around any road cross-section (d, l).
 * Guarantees zero clipping through the 12 m road, a deep valley bowl for the
 * frozen lake (left of 160–1340 m), a dramatic canyon ravine beneath the
 * steel viaduct bridge (2420–2720 m), and towering jagged snow peaks.
 */
export function glacierBankHeight(d, l, wx, wz) {
  const baseY = altitude(d) + l * bank(d);
  const absL = Math.abs(l);
  const edge = Math.max(0, absL - (PAVE + 1.25));
  const roadFade = smooth(PAVE + 1.0, PAVE + 34.0, absL);
  const detailFade = smooth(PAVE + 28.0, PAVE + 110.0, absL);

  const onBridge = blend(d, bridges, 48);
  const inTunnel = blend(d, tunnels, 14);
  const lakeZone = smooth(40, 240, d) * (1 - smooth(1180, 1520, d));

  // Smooth rolling snow meadow/ridge profile — keep near-road walls LOW so real Strada
  // `aretes.webp` alpine mountain peaks on the horizon sky dome shine unobstructed!
  const ridgeNoise = fbm2(wx * 0.0045, wz * 0.0045);
  const cragNoise = Math.pow(Math.abs(noise2(wx * 0.010 + 3.1, wz * 0.010 - 7.4) * 2 - 1), 1.6);
  const detailNoise = (fbm2(wx * 0.014, wz * 0.014) - 0.5) * 2.2;

  let h = baseY - 0.25;

  if (l < 0 && lakeZone > 0.02) {
    // Wide silky-smooth basin dropping gently below the alpine lake (16.5 m) — zero cliff slab!
    const drop = smooth(0, 52, edge) * Math.max(10.0, baseY - 11.5);
    const farShoreRise = smooth(195, 360, edge) * (16 + ridgeNoise * 22 + cragNoise * 12);
    const farBlend = smooth(0, 1, lakeZone);
    h = mix(h, baseY - drop + farShoreRise, farBlend);
  } else {
    // Smooth low-grade alpine snow shoulders & rolling valley hills
    const climbFactor = mix(0.14, 0.26, smooth(1200, 4400, d));
    const slope = Math.min(edge, 140) * (0.045 + climbFactor * 0.12) * (0.78 + ridgeNoise * 0.45);
    const distantRoll = smooth(105, 340, edge) * (10 + ridgeNoise * 20 + cragNoise * 10);
    h = baseY - 0.24 + (slope + distantRoll) * roadFade + detailNoise * detailFade;
  }

  // Smooth ravine directly beneath the steel viaduct bridge (2420–2720 m) — tapered cleanly across ±220 m!
  if (onBridge > 0.01) {
    const pylonFoot = smooth(2455, 2480, d) * (1 - smooth(2504, 2530, d)) +
      smooth(2610, 2635, d) * (1 - smooth(2660, 2685, d));
    const maxDrop = mix(28, 22.5, clamp(pylonFoot, 0, 1));
    const canyonShape = 1 - smooth(18, 210, absL);
    h -= maxDrop * canyonShape * onBridge;
  }

  // Keep terrain strictly below tunnel walls & ceiling across the full shell width (±16.5 m)
  // so no mountain triangle ever pierces Tunnel #2 LEDs or Snow Gallery pillars!
  // snow_gallery_shed.glb binary confirmed: solid concrete wall is LEFT (l < 0), open pillars are RIGHT (l > 0).
  if (inTunnel > 0.01) {
    const isGallerySide = d < 2200 && l > 0;
    if (absL <= 16.5) {
      h = baseY - 1.25;
    } else if (isGallerySide && absL < 185) {
      // Wide panoramic alpine valley drop outside the RIGHT concrete pillars of Snow Gallery Shed (1820–2080 m)
      const valleyDrop = smooth(16.5, 42, absL) * 28.0 + smooth(42, 120, absL) * 14.0;
      const farRise = smooth(115, 185, absL) * (42.0 + ridgeNoise * 38.0);
      h = mix(h, Math.min(h, baseY - 1.8 - valleyDrop + farRise), inTunnel);
    } else if (absL < 36) {
      const rise = smooth(16.5, 34, absL) * (11.5 + ridgeNoise * 9.0) * inTunnel;
      h = Math.max(h, baseY - 1.25 + rise);
    }
  }

  return h;
}

export function timeStr(t) {
  if (!(t >= 0) || !Number.isFinite(t)) return '–:––.–––';
  const ms = Math.floor(t * 1000 + 1e-6);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  const r = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}
