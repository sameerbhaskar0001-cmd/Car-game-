/**
 * Mounts 100% genuine, unmodified Leonxlnx/Strada (MIT) directly into the document
 * without any React/Tailwind CSS interference or double WebGL context overhead.
 */
function showBootError(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err || 'Unknown startup error');
  const box = document.getElementById('load');
  if (box) {
    box.hidden = false;
    box.className = 'error';
  }
  const el = document.getElementById('loadMessage');
  if (el) {
    el.textContent = `Could not start Passo Sera: ${msg}`;
  }
  if (!document.getElementById('cm-back-lobby-err')) {
    const btn = document.createElement('button');
    btn.id = 'cm-back-lobby-err';
    btn.type = 'button';
    btn.textContent = '← Back to Lobby';
    btn.style.cssText =
      'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:99;padding:10px 20px;border-radius:10px;background:#f97316;color:#111;font-weight:800;font-family:sans-serif;border:0;cursor:pointer;pointer-events:auto;';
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
  document.title = 'CHASE MASTER — Passo Sera';
  document.body.innerHTML = `
    <canvas id="world" aria-label="Chase Master Passo Sera driving game"></canvas>
    <main id="hud" hidden></main>
    <div id="overlay" hidden></div>
    <div id="load">
      <div id="plates" aria-hidden="true">
        <img class="plate visible" alt="" fetchpriority="high" src="/plates/2.webp">
        <img class="plate" alt="">
      </div>
      <div class="bootBlock">
        <div class="brand" style="font-family:Bahnschrift,'Arial Narrow',Arial,sans-serif;font-weight:900;font-style:italic;letter-spacing:0.06em;font-size:clamp(28px,4.5vw,56px);line-height:1;">
          CHASE <span style="color:#f97316;margin-left:0.18em;">MASTER</span>
        </div>
        <p class="routeName">Passo Sera · Powered by Strada (MIT)</p>
      </div>
      <div class="photoNote">
        <span id="plateName">Starting grid</span>
        <span id="platePlace">Lago di Sera</span>
      </div>
      <div class="loadFooter">
        <aside class="boarding" aria-label="Driving controls">
          <span><kbd>W</kbd> Drive</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span><span><kbd>S</kbd> Brake</span><span><kbd>C</kbd> Camera</span><span><kbd>Esc</kbd> Menu</span>
        </aside>
        <div class="loadMeter">
          <p id="loadMessage" role="status">Opening the route</p>
          <span class="loadNumber" aria-hidden="true"></span>
          <div id="bar"></div>
        </div>
      </div>
    </div>
  `;
  try {
    await import('./style.css');
    const mod = await import('./main.js');
    await mod.launch();
  } catch (err) {
    console.error('[Strada Boot Error]', err);
    showBootError(err);
  }
}

export function launchStradaMode(config: {
  mode: 'race' | 'trial' | 'drive';
  distance?: number;
  sky?: number;
  weather?: number;
  car?: number;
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
