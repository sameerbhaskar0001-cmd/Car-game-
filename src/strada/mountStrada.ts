/**
 * Mounts the standalone Chase Master driving engine directly into the document
 * without React/Tailwind CSS interference or double WebGL context overhead.
 */
const STAGE_LABELS = [
  'Sera Lake · 0–4 km',
  'Emerald Forest · 4–8 km',
  'Luca Ridge · 8–12 km',
  'Rocca Valley · 12–16 km',
  'Eagle Pass · 16–20 km',
  'Golden Coast · 20–24 km',
];

function ensureChaseMasterFonts(): void {
  if (document.getElementById('cm-race-fonts')) return;
  const link = document.createElement('link');
  link.id = 'cm-race-fonts';
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=Orbitron:ital,wght@0,700;0,800;0,900;1,800;1,900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
  document.head.appendChild(link);
}

function getLaunchBadge(): { modeLabel: string; stageLabel: string } {
  try {
    const raw = sessionStorage.getItem('cm_strada_launch');
    if (raw) {
      const cfg = JSON.parse(raw);
      const isSnow = Boolean(cfg?.snow || cfg?.weather === 4);
      const modeLabel =
        cfg?.mode === 'race'
          ? isSnow
            ? 'SNOW RACE · WINTER'
            : 'ROAD RACE · 24 KM'
          : cfg?.mode === 'trial'
            ? isSnow
              ? 'SNOW TRIAL · WINTER'
              : 'TIME TRIAL · 24 KM'
            : isSnow
              ? 'WINTER FREE DRIVE'
              : 'FREE DRIVE';
      const dist = Number.isFinite(cfg?.distance) ? Math.max(0, cfg.distance) : 0;
      const stageIdx = Math.min(5, Math.floor(dist / 4000));
      return {
        modeLabel,
        stageLabel:
          isSnow && stageIdx === 4
            ? 'Eagle Pass · Snow Summit'
            : cfg?.mode === 'drive' || stageIdx > 0
              ? STAGE_LABELS[stageIdx]
              : 'Alpine Circuit · Start Grid',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { modeLabel: 'ROAD RACE · 24 KM', stageLabel: 'Alpine Circuit · Start Grid' };
}

function showBootError(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err || 'Unknown startup error');
  const box = document.getElementById('load');
  if (box) {
    box.hidden = false;
    box.className = 'error';
  }
  const el = document.getElementById('loadMessage');
  if (el) {
    el.textContent = `Could not launch race: ${msg}`;
  }
  if (!document.getElementById('cm-back-lobby-err')) {
    const btn = document.createElement('button');
    btn.id = 'cm-back-lobby-err';
    btn.type = 'button';
    btn.textContent = '← Back to Lobby';
    btn.style.cssText =
      'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:99;padding:10px 22px;border-radius:10px;background:#f97316;color:#0b0d12;font-weight:900;font-family:Orbitron,sans-serif;text-transform:uppercase;letter-spacing:0.06em;border:0;cursor:pointer;pointer-events:auto;';
    btn.onclick = () => {
      try {
        sessionStorage.removeItem('cm_launch_strada');
        sessionStorage.removeItem('cm_strada_launch');
      } catch {
        // ignore
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      window.location.replace(url.toString());
    };
    document.body.appendChild(btn);
  }
}

export async function mountStradaStandalone(): Promise<void> {
  ensureChaseMasterFonts();
  const { modeLabel, stageLabel } = getLaunchBadge();
  document.title = 'CHASE MASTER';
  document.body.innerHTML = `
    <canvas id="world" aria-label="Chase Master driving game"></canvas>
    <main id="hud" hidden></main>
    <div id="overlay" hidden></div>
    <div id="load">
      <div class="cm-carbon-bg" aria-hidden="true"></div>
      <div class="cm-glow-orb" aria-hidden="true"></div>
      <div class="bootBlock">
        <div class="cm-logo-row">
          <span class="cm-slashes" aria-hidden="true"><i></i><i></i><i></i></span>
          <div class="cm-wordmark">CHASE <span>MASTER</span></div>
        </div>
        <p class="routeName">A GAME BY <b>SAMEER BHASKAR</b></p>
      </div>
      <div class="photoNote">
        <span id="plateName">${modeLabel}</span>
        <span id="platePlace">${stageLabel}</span>
      </div>
      <div class="loadFooter">
        <aside class="boarding" aria-label="Driving controls">
          <span><kbd>W</kbd> Drive</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span><span><kbd>S</kbd> Brake</span><span><kbd>C</kbd> Camera</span><span><kbd>Esc</kbd> Pause</span>
        </aside>
        <div class="loadMeter">
          <p id="loadMessage" role="status">Initializing engine</p>
          <span class="loadNumber" aria-hidden="true"></span>
          <div id="bar"></div>
        </div>
      </div>
    </div>
  `;
  try {
    await import('./style.css');
    await import('./chase-master-theme.css');
    const mod = await import('./main.js');
    await mod.launch();
  } catch (err) {
    console.error('[Chase Master Boot Error]', err);
    showBootError(err);
  }
}

export function launchStradaMode(config: {
  mode: 'race' | 'trial' | 'drive';
  distance?: number;
  sky?: number;
  weather?: number;
  snow?: boolean;
  car?: number;
  carKey?: string;
  paintHex?: string | null;
}): void {
  try {
    sessionStorage.setItem('cm_strada_launch', JSON.stringify(config));
    sessionStorage.setItem('cm_launch_strada', '1');
  } catch {
    // fallback to query param
  }
  const url = new URL(window.location.href);
  url.searchParams.set('mode', 'strada');
  window.location.replace(url.toString());
}

export function launchGlacierMode(config: {
  sky?: number;
  car?: number;
  carKey?: string;
  paintHex?: string | null;
}): void {
  try {
    sessionStorage.setItem('cm_strada_launch', JSON.stringify(config));
    sessionStorage.setItem('cm_launch_glacier', '1');
    sessionStorage.removeItem('cm_launch_strada');
  } catch {
    // fallback to query param
  }
  const url = new URL(window.location.href);
  url.searchParams.set('mode', 'glacier');
  window.location.replace(url.toString());
}
