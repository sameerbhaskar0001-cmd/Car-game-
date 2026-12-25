/**
 * plateRenderer.ts — Single source of truth for Chase Master license plates.
 *
 * Shared by:
 *  - 3D car rear plate textures (`carPersonalizationFX.ts` & `CarCosmetics3D.js`)
 *  - Driver Profile live preview `<canvas>` (`DriverProfileModal.tsx`)
 *  - Garage `PLATE` tab style catalog (`GarageScreen.tsx`)
 *
 * Typography matches the HUD geometric sans-serif stack (never serif).
 */

export type UnifiedPlateStyleId =
  | 'classic_white'
  | 'euro_plate'
  | 'jdm_white'
  | 'stealth_black'
  | 'carbon_fiber'
  | 'neon_cyan'
  | 'gold_vip';

export const UNIFIED_PLATE_WIDTH = 512;
export const UNIFIED_PLATE_HEIGHT = 160;
export const UNIFIED_PLATE_FONT =
  '"Orbitron", "Chakra Petch", "Montserrat", "Arial Black", sans-serif';

export interface UnifiedPlateStyleMeta {
  id: UnifiedPlateStyleId;
  label: string;
  name: string;
  accentHex: string;
  cost: number;
  roughness: number;
  metalness: number;
  emissiveIntensity: number;
  unlockHint?: string;
}

export const UNIFIED_PLATE_CATALOG: readonly UnifiedPlateStyleMeta[] = [
  {
    id: 'classic_white',
    label: 'CLASSIC',
    name: 'Classic White',
    accentHex: '#e2e8f0',
    cost: 0,
    roughness: 0.28,
    metalness: 0.14,
    emissiveIntensity: 0.34,
  },
  {
    id: 'euro_plate',
    label: 'EURO',
    name: 'EURO',
    accentHex: '#1d4ed8',
    cost: 1800,
    roughness: 0.26,
    metalness: 0.15,
    emissiveIntensity: 0.34,
  },
  {
    id: 'jdm_white',
    label: 'JDM',
    name: 'JDM',
    accentHex: '#15803d',
    cost: 2000,
    roughness: 0.30,
    metalness: 0.12,
    emissiveIntensity: 0.30,
  },
  {
    id: 'stealth_black',
    label: 'STEALTH',
    name: 'STEALTH',
    accentHex: '#334155',
    cost: 3200,
    roughness: 0.78,
    metalness: 0.14,
    emissiveIntensity: 0.14,
  },
  {
    id: 'carbon_fiber',
    label: 'CARBON',
    name: 'Carbon Fiber',
    accentHex: '#64748b',
    cost: 4200,
    roughness: 0.34,
    metalness: 0.36,
    emissiveIntensity: 0.26,
    unlockHint: 'Sideways Mastery · Gold',
  },
  {
    id: 'neon_cyan',
    label: 'NEON CYAN',
    name: 'Neon Cyan',
    accentHex: '#22d3ee',
    cost: 6500,
    roughness: 0.24,
    metalness: 0.22,
    emissiveIntensity: 0.72,
    unlockHint: 'Velocity Demon · Gold',
  },
  {
    id: 'gold_vip',
    label: '24K GOLD',
    name: '24K Gold VIP',
    accentHex: '#facc15',
    cost: 9500,
    roughness: 0.18,
    metalness: 0.78,
    emissiveIntensity: 0.40,
    unlockHint: 'Showroom Mogul · Apex',
  },
] as const;

const VALID_PLATE_IDS = new Set<string>(UNIFIED_PLATE_CATALOG.map((p) => p.id));

export function normalizePlateStyle(raw: unknown): UnifiedPlateStyleId {
  const s = String(raw ?? '').trim().toLowerCase();
  if (VALID_PLATE_IDS.has(s)) return s as UnifiedPlateStyleId;
  if (s === 'euro') return 'euro_plate';
  if (s === 'jdm') return 'jdm_white';
  if (s === 'stealth' || s === 'black') return 'stealth_black';
  if (s === 'carbon') return 'carbon_fiber';
  if (s === 'cyan' || s === 'neon') return 'neon_cyan';
  if (s === 'gold' || s === 'vip') return 'gold_vip';
  return 'classic_white';
}

export function getUnifiedPlateMeta(style: unknown): UnifiedPlateStyleMeta {
  const id = normalizePlateStyle(style);
  return UNIFIED_PLATE_CATALOG.find((p) => p.id === id) || UNIFIED_PLATE_CATALOG[0];
}

export function sanitizeUnifiedPlateText(rawText: string | undefined | null): string {
  const clean = String(rawText ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .trim()
    .slice(0, 8);
  return clean.length > 0 ? clean : 'SAM';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBolt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fill: string,
  rim: string,
): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawFittedPlateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxW: number,
  maxFontPx: number,
  fill: string,
  shadowColor?: string,
  shadowBlur = 0,
  shadowOffsetY = 0,
): void {
  const letterCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in letterCtx) {
    letterCtx.letterSpacing = text.length <= 4 ? '10px' : text.length <= 6 ? '5px' : '2px';
  }
  let size = maxFontPx;
  do {
    ctx.font = `900 ${size}px ${UNIFIED_PLATE_FONT}`;
    if (ctx.measureText(text).width <= maxW) break;
    size -= 3;
  } while (size > 26);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (shadowColor) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetY = shadowOffsetY;
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, cx, cy);
  ctx.restore();

  if ('letterSpacing' in letterCtx) {
    letterCtx.letterSpacing = '0px';
  }
}

/**
 * Draws a crisp 512x160 Chase Master license plate onto `ctx`.
 * Identical output powers both the 3D rear bumper mesh and the Driver Profile preview `<canvas>`.
 */
export function drawUnifiedPlateCanvas(
  ctx: CanvasRenderingContext2D,
  styleInput: unknown,
  rawText?: string | null,
  width = UNIFIED_PLATE_WIDTH,
  height = UNIFIED_PLATE_HEIGHT,
): UnifiedPlateStyleMeta {
  const meta = getUnifiedPlateMeta(styleInput);
  const style = meta.id;
  const text = sanitizeUnifiedPlateText(rawText);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const sx = width / UNIFIED_PLATE_WIDTH;
  const sy = height / UNIFIED_PLATE_HEIGHT;
  ctx.scale(sx, sy);

  const W = UNIFIED_PLATE_WIDTH;
  const H = UNIFIED_PLATE_HEIGHT;
  const bandW = style === 'jdm_white' ? 0 : 72;
  const centerX = bandW + (W - bandW) * 0.5;
  const textMaxW = W - bandW - 58;

  // Clip rounded outer plate silhouette
  drawRoundedRectPath(ctx, 2, 2, W - 4, H - 4, 15);
  ctx.save();
  ctx.clip();

  if (style === 'classic_white') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.65, '#f1f5f9');
    grad.addColorStop(1.0, '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Crisp slate accent left band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `900 21px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `800 18px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('CM', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#94a3b8', '#475569');
    drawBolt(ctx, W - 24, 24, '#94a3b8', '#475569');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#0f172a', 'rgba(255,255,255,0.85)', 0, 2);

    ctx.fillStyle = '#475569';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  } else if (style === 'euro_plate') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.7, '#eef2f6');
    grad.addColorStop(1.0, '#d5dde7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sharp blue left band with clean vector GT / CM (zero garbled dot rings!)
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(bandW - 3, 0, 3, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 22px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#bfdbfe';
    ctx.font = `800 19px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('CM', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#94a3b8', '#475569');
    drawBolt(ctx, W - 24, 24, '#94a3b8', '#475569');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#0f172a', 'rgba(255,255,255,0.85)', 0, 2);

    ctx.fillStyle = '#334155';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  } else if (style === 'jdm_white') {
    // Authentic compact Japanese-inspired plate: crisp ivory base, deep green header bar & corner accent
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#f8faf4');
    grad.addColorStop(1.0, '#e6ece0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle green top header stripe + class marker
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#86efac';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TYO  •  302  •  GT', W * 0.5, 20);

    // Green left/right side accent ticks for compact JDM proportions
    ctx.fillStyle = '#15803d';
    ctx.fillRect(14, 52, 8, H - 70);
    ctx.fillRect(W - 22, 52, 8, H - 70);

    drawBolt(ctx, 48, 20, '#cbd5e1', '#0f3d21');
    drawBolt(ctx, W - 48, 20, '#cbd5e1', '#0f3d21');

    drawFittedPlateText(ctx, text, W * 0.5, H * 0.59, W - 96, 66, '#0d4a26', 'rgba(255,255,255,0.75)', 0, 1);

    ctx.fillStyle = '#166534';
    ctx.font = `800 12px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', W * 0.5, H - 15);
  } else if (style === 'stealth_black') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0.0, '#13161d');
    grad.addColorStop(0.5, '#090b10');
    grad.addColorStop(1.0, '#151921');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle horizontal brushed sheen lines
    for (let y = 0; y < H; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, y, W, 1.5);
    }

    ctx.fillStyle = '#1e2430';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#475569';
    ctx.fillRect(bandW - 3, 0, 3, H);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `900 21px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#64748b';
    ctx.font = `800 18px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('CM', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#334155', '#0f172a');
    drawBolt(ctx, W - 24, 24, '#334155', '#0f172a');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#d2d8e4', 'rgba(0,0,0,0.85)', 4, 2);

    ctx.fillStyle = '#64748b';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  } else if (style === 'carbon_fiber') {
    ctx.fillStyle = '#0f131a';
    ctx.fillRect(0, 0, W, H);
    const tile = 12;
    for (let y = -tile; y < H + tile; y += tile) {
      for (let x = -tile; x < W + tile; x += tile) {
        const even = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = even ? '#1e2531' : '#10151d';
        ctx.fillRect(x, y, tile - 1, tile - 1);
        ctx.fillStyle = even ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, y, tile - 1, 3);
      }
    }

    ctx.fillStyle = '#1f2633';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(bandW - 4, 0, 4, H);
    ctx.fillStyle = '#f87171';
    ctx.font = `900 21px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `800 18px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('CM', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#64748b', '#1e293b');
    drawBolt(ctx, W - 24, 24, '#64748b', '#1e293b');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#ffffff', 'rgba(0,0,0,0.85)', 6, 3);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  } else if (style === 'neon_cyan') {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#082032');
    grad.addColorStop(0.55, '#04111c');
    grad.addColorStop(1.0, '#02080f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(34,211,238,0.18)';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(bandW - 3, 0, 3, H);
    ctx.font = `900 21px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GT', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#a5f3fc';
    ctx.font = `800 18px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('CM', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#22d3ee', '#0e7490');
    drawBolt(ctx, W - 24, 24, '#22d3ee', '#0e7490');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#ecfeff', '#22d3ee', 14, 0);

    ctx.fillStyle = '#67e8f9';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  } else {
    // 24K Gold VIP
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0.0, '#fef08a');
    grad.addColorStop(0.34, '#facc15');
    grad.addColorStop(0.7, '#eab308');
    grad.addColorStop(1.0, '#a16207');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, W, 1);
    }

    ctx.fillStyle = '#1c1303';
    ctx.fillRect(0, 0, bandW, H);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(bandW - 3, 0, 3, H);
    ctx.fillStyle = '#facc15';
    ctx.font = `900 20px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VIP', bandW * 0.5, H * 0.36);
    ctx.fillStyle = '#fde047';
    ctx.font = `800 17px ${UNIFIED_PLATE_FONT}`;
    ctx.fillText('24K', bandW * 0.5, H * 0.65);

    drawBolt(ctx, bandW + 24, 24, '#451a03', '#facc15');
    drawBolt(ctx, W - 24, 24, '#451a03', '#facc15');
    drawFittedPlateText(ctx, text, centerX, H * 0.48, textMaxW, 68, '#171002', 'rgba(254,240,138,0.75)', 2, 2);

    ctx.fillStyle = '#3b2906';
    ctx.font = `800 14px ${UNIFIED_PLATE_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CHASE MASTER', centerX, H - 20);
  }

  ctx.restore();

  // Crisp outer border stroke matching each style
  ctx.lineWidth = style === 'jdm_white' ? 7 : 6;
  ctx.strokeStyle =
    style === 'classic_white'
      ? '#334155'
      : style === 'euro_plate'
        ? '#1e293b'
        : style === 'jdm_white'
          ? '#14532d'
          : style === 'stealth_black'
            ? '#475569'
            : style === 'carbon_fiber'
              ? '#ef4444'
              : style === 'neon_cyan'
                ? '#22d3ee'
                : '#fef08a';
  drawRoundedRectPath(ctx, 4, 4, W - 8, H - 8, 14);
  ctx.stroke();

  ctx.restore();
  return meta;
}
