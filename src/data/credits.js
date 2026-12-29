/**
 * Single source of truth for Chase Master Credits & Open-Source MIT Notices.
 * Shown strictly inside Settings -> Credits (both Lobby & In-Race Pause Settings).
 */
export const CREDIT_SECTIONS = [
  {
    heading: 'Game Direction & Engineering',
    items: [
      {
        title: 'Chase Master',
        author: 'Sameer Bhaskar',
        license: 'Creator · Lead Developer',
        note: 'A Game by Sameer Bhaskar — game design, 3D driving architecture, UI/UX, branding, and mobile optimization.',
      },
    ],
  },
  {
    heading: 'Open Source Engines & Licenses (MIT)',
    items: [
      {
        title: 'Strada Driving Engine (Base Architecture)',
        author: 'Leonxlnx & Strada Contributors (github.com/Leonxlnx/Strada)',
        license: 'MIT License',
        note: 'Copyright (c) 2026 Leonxlnx & Strada contributors. Used under the MIT License for core driving simulation, road/tunnel/bridge geometry, weather, procedural audio, crash deformation, and touring car models (Corsa 6S, Falco R, Strale 82).',
      },
      {
        title: 'Three.js WebGL & Post-Processing',
        author: 'mrdoob & Three.js Contributors',
        license: 'MIT License',
        note: 'Copyright (c) 2010–2026 Three.js authors. WebGL 2 rendering framework powering Lobby, Garage & Race.',
      },
      {
        title: 'LibreCorsa Project (Motorsport Inspiration)',
        author: 'LibreCorsa Contributors (librecorsa.org)',
        license: 'AGPL-3.0 / MIT',
        note: 'Open-source racing simulation architecture and motorsport telemetry reference.',
      },
    ],
  },
  {
    heading: '3D Supercars · Garage Roster',
    items: [
      { title: 'Nitro GT-86 (scion_gt.glb)', author: 'pavan.amalakanti (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Razor F82 Widebody — BMW M4 F82 Razor 2014', author: 'vecarz (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Le Mans Race Car Prototype', author: 'Naudaff3D (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Solstice IE — 2018 Apollo Intensa Emozione', author: 'kevin (ケビン) (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Apex G82 — BMW G82 M4 Adro Kit 2022', author: 'vecarz (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Rosso 458 GT (ferrari.glb)', author: 'Three.js Official Examples', license: 'MIT License' },
      { title: 'Silver Arrow — 2022 Mercedes-AMG Project ONE', author: 'kevin (ケビン) (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Valkyr Aero V12 — Aston Martin Valkyrie', author: 'Res1n (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'V12 Goblin Fictional Supercar', author: 'ollitei (Sketchfab)', license: 'CC-BY 4.0' },
      {
        title: 'Additional Garage GLBs (chevelle_ss, lamborghini_aventador, mclaren_p1_gtr, porsche_911)',
        author: 'Chase Master Garage Pack',
        license: 'Verify before Play Store release',
      },
    ],
  },
  {
    heading: 'Traffic, Showroom & Environment Assets',
    items: [
      { title: 'Generic Passenger Car Pack', author: 'Comrade1280 (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'Commercial Box Truck (box_truck.glb)', author: 'Cristian Rus (Sketchfab)', license: 'CC-BY 4.0' },
      { title: 'S64 Compact Modular Vehicle Kit', author: 'S64 Asset Collection', license: 'CC0 Public Domain' },
      { title: '360° Photographic HDRIs & PBR Textures', author: 'Poly Haven (venice_sunset, shanghai_bund, pizzo_pernice)', license: 'CC0 1.0 Public Domain' },
      { title: 'Luxury Showroom & Mountain Overlook', author: 'Chase Master Custom 3D Pack', license: 'In-Game' },
    ],
  },
  {
    heading: 'Audio, SFX & Music',
    items: [
      { title: 'Engine Roar, Crash & Tire Screech SFX', author: 'DRAGON-STUDIO · poorartistt (Pixabay)', license: 'Pixabay License' },
      { title: 'Passing Whoosh, Throttle & Rain Ambience', author: 'moeeza3 · spinopel · tanweraman · liecio (Pixabay)', license: 'Pixabay License' },
      { title: 'Voice Announcements', author: 'UNIVERSFIELD · RibhavAgrawal (Pixabay)', license: 'Pixabay License' },
      { title: 'Soundtrack (Afterglow & Highline)', author: 'Included with Strada Engine', license: 'MIT License' },
    ],
  },
  {
    heading: 'Libraries & Typography',
    items: [
      { title: 'Google Draco 3D Geometry Compression', author: 'Google LLC', license: 'Apache-2.0' },
      { title: 'React · TypeScript · Vite · Tailwind CSS · Capacitor', author: 'Open-Source Web Ecosystem', license: 'MIT License' },
      { title: 'Lucide Icons & Fonts (Orbitron, Plus Jakarta Sans, JetBrains Mono)', author: 'Lucide Contributors & Font Foundries', license: 'ISC / SIL OFL 1.1' },
    ],
  },
];
