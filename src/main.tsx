const params = new URLSearchParams(window.location.search);
let launchGlacier = params.get('mode') === 'glacier';
let launchStrada = params.get('mode') === 'strada';
if (!launchGlacier && !launchStrada) {
  try {
    launchGlacier = sessionStorage.getItem('cm_launch_glacier') === '1';
    launchStrada = !launchGlacier && sessionStorage.getItem('cm_launch_strada') === '1';
  } catch {
    launchGlacier = false;
    launchStrada = false;
  }
}

if (launchGlacier) {
  // Boot rebuilt Chase Master GLACIER PASS (12m wide, 6.0 km, 11 real alpine GLBs + Strada SunCache/Optics)
  import('./strada/glacierMain.js').then(({ mountGlacierStandalone }) => {
    mountGlacierStandalone();
  });
} else if (launchStrada) {
  // Boot 100% genuine Strada (MIT) fullscreen — zero React/Lobby CSS or double WebGL context overhead.
  import('./strada/mountStrada.ts').then(({ mountStradaStandalone }) => {
    mountStradaStandalone();
  });
} else {
  // Boot Chase Master Lobby + Garage showroom shell
  Promise.all([
    import('react-dom/client'),
    import('./App.tsx'),
    import('./index.css'),
    import('./main.js'),
  ]).then(([{ createRoot }, { default: App }]) => {
    const rootEl = document.getElementById('root');
    if (rootEl) {
      createRoot(rootEl).render(<App />);
    }
  });
}
