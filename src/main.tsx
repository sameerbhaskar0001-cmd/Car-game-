const params = new URLSearchParams(window.location.search);
let launchStrada = params.get('mode') === 'strada';
try {
  // Clear any legacy broken glacier session flag so users always land safely
  sessionStorage.removeItem('cm_launch_glacier');
  if (!launchStrada) {
    launchStrada = sessionStorage.getItem('cm_launch_strada') === '1';
  }
} catch {
  launchStrada = false;
}

if (launchStrada) {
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
