// Stubbed for offline/Capacitor builds (private-drive QR invites are disabled so no extra npm dependency is required).
export function scanCode(_link, label = 'QR invite unavailable offline') {
  return '<div class="scan scanStub" role="img" aria-label="' + label + '"></div>';
}
