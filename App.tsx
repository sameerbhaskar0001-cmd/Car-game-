/// <reference types="vite/client" />
import manifest from "./manifest.json";

const previews = import.meta.glob("./assets/previews/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const pv = (n: string) => previews[`./assets/previews/${n}.jpg`];

type Mat = { name: string; roughness: number; metalness: number; textures: { slot: string; width: number; height: number; mime: string }[] };
type F = { filename: string; boundingBox: { min: number[]; max: number[] }; triangles: number; sizeBytes: number; materials: Mat[]; notes: string; checks: Record<string, unknown> };

const meta: Record<string, { n: string; title: string; budget: [number, number]; target: string; img: string }> = {
  "alpine_cliff_wall.glb": { n: "1", title: "Layered slate cliff wall", budget: [6000, 12000], target: "X ±14 · Y −4…26 · Z −8…6", img: "cliff" },
  "alpine_mountain_ring.glb": { n: "2", title: "360° alpine amphitheater ring", budget: [18000, 28000], target: "r 220…325 · Y −25…135", img: "ring2" },
  "alpine_road_sign.glb": { n: "3", title: "Steel gantry sign · PASSO ALPINO → 14 km", budget: [1800, 3500], target: "X ±1.5 · Y 0…4.5 · face +Z", img: "sign" },
  "tunnel_portal.glb": { n: "4", title: "Arched concrete tunnel portal", budget: [8000, 14000], target: "X ±18 · Y ≤9.5 · Z −3.25…8.5", img: "portal" },
  "tunnel_segment.glb": { n: "5", title: "24 m tileable tunnel interior", budget: [7000, 12000], target: "Z ±12 · clear bore |x|<7, y<6", img: "segment" },
  "bridge_pylon_aframe.glb": { n: "6", title: "Cable-stayed A-frame pylon", budget: [14000, 22000], target: "X ±11.5 · Y −28…41 · Z ±3.6", img: "pylon2" },
  "alpine_boulder_verge.glb": { n: "7", title: "Mossy boulder verge", budget: [1500, 3000], target: "X ±3.2 · Y 0…2.2 · Z ±1.8", img: "boulder" },
};
const fmt = (a: number[]) => `[${a.map((v) => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(2))).join(", ")}]`;
const files = (manifest as unknown as { files: F[] }).files;
const totalTris = files.reduce((s, f) => s + f.triangles, 0);

export default function App() {
  return (
    <div className="min-h-screen bg-[#0d1210] text-slate-200" style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif" }}>
      <header className="relative overflow-hidden border-b border-white/10">
        <img src={pv("skies")} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" style={{ objectPosition: "top" }} />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0d1210]/40 via-[#0d1210]/70 to-[#0d1210]" />
        <div className="relative mx-auto max-w-6xl px-6 py-16">
          <p className="text-xs uppercase tracking-[0.3em] text-emerald-300/80">Alpine Lake Pass · asset pack</p>
          <h1 className="mt-3 text-4xl font-semibold text-white md:text-5xl">alpine_pass_aaa_pack.zip</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            Seven drop-in GLB 2.0 replacements (Y-up, 1 unit = 1 m, indexed geometry, embedded textures with baked AO) plus three 2048×1024 equirectangular sky panoramas and a
            <code className="mx-1 rounded bg-white/10 px-1.5 py-0.5 text-sm">manifest.json</code> with exact bounding boxes, triangle counts and material names.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a href="./alpine_pass_aaa_pack.zip" download="alpine_pass_aaa_pack.zip" className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-6 py-3 font-semibold text-emerald-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-300">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" /></svg>
              Download ZIP (≈ 21 MB)
            </a>
            <span className="text-sm text-slate-400">{files.length} GLB · 3 sky JPG · {totalTris.toLocaleString()} triangles total</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-6 py-12">
        <section>
          <h2 className="text-2xl font-semibold text-white">Contents &amp; verified numbers</h2>
          <p className="mt-1 text-sm text-slate-400">Every value below is read back from the exported GLBs by the validator (not hand-typed).</p>
          <div className="mt-5 overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase tracking-wider text-slate-400">
                <tr><th className="p-3">#</th><th className="p-3">File</th><th className="p-3">Bounding box (measured)</th><th className="p-3 text-right">Triangles</th><th className="p-3">Budget</th><th className="p-3">Materials</th><th className="p-3 text-right">MB</th></tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {files.map((f) => {
                  const m = meta[f.filename]; const ok = f.triangles >= m.budget[0] && f.triangles <= m.budget[1];
                  return (
                    <tr key={f.filename} className="align-top hover:bg-white/[0.03]">
                      <td className="p-3 text-slate-500">{m.n}</td>
                      <td className="p-3 font-mono text-emerald-200">{f.filename}</td>
                      <td className="p-3 font-mono text-xs leading-relaxed text-slate-300">{fmt(f.boundingBox.min)}<br />→ {fmt(f.boundingBox.max)}</td>
                      <td className="p-3 text-right font-mono">{f.triangles.toLocaleString()}</td>
                      <td className="p-3 text-xs"><span className={ok ? "text-emerald-300" : "text-amber-300"}>{ok ? "✓" : "!"} {m.budget[0].toLocaleString()}–{m.budget[1].toLocaleString()}</span></td>
                      <td className="p-3 text-xs text-slate-300">{f.materials.map((x) => x.name).join(", ")}</td>
                      <td className="p-3 text-right font-mono text-slate-400">{(f.sizeBytes / 1e6).toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-white">Previews</h2>
          <p className="mt-1 text-sm text-slate-400">Quick software-rasterised checks (flat lighting, no PBR / reflections / shadows) — your engine will look richer.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {files.map((f) => {
              const m = meta[f.filename];
              return (
                <figure key={f.filename} className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                  <img src={pv(m.img)} alt={m.title} className="aspect-[8/5] w-full object-cover" />
                  <figcaption className="space-y-1 p-4">
                    <div className="flex items-baseline justify-between gap-3"><h3 className="font-medium text-white">{m.title}</h3><span className="font-mono text-xs text-slate-500">{f.triangles.toLocaleString()} tris</span></div>
                    <p className="text-xs text-slate-400">Target: {m.target}</p>
                    <p className="text-xs text-slate-400">{f.notes}</p>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <figure className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <img src={pv("skies")} alt="Sky panoramas: day, sunset, storm" className="w-full" />
            <figcaption className="p-4 text-xs text-slate-400">sky/alpine_day.jpg · sky/alpine_sunset.jpg · sky/alpine_storm.jpg — 2048×1024 equirectangular, seamless in azimuth (downscaled here).</figcaption>
          </figure>
        </section>

        <section className="grid gap-8 md:grid-cols-2">
          <div>
            <h2 className="text-xl font-semibold text-white">Things you should know</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-300">
              <li>Everything is <b>procedurally generated</b> (noise-driven geometry + procedural PBR textures with baked cavity AO). It is a big step up from slabs and boxes, but it is not hand-sculpted or photoscanned, so I can’t honestly claim parity with a Strada Passo Sera-class benchmark.</li>
              <li>Validated with glTF-Transform plus my own checks (indexed, unit normals, winding vs normals, pow-2 textures, bounds, clearance box). I had no real WebGL2 renderer here, so please eyeball them in your game.</li>
              <li><b>Tunnels:</b> your “zero vertices in |x|&lt;7, 0&lt;y&lt;6” rule means the vault must spring from y≥6 at x=±7, so the arch crown sits at y=8.0 (above the 6.2 m clear height). Raised walkway curbs occupy |x| 7.0–7.5 and niches reach |x|=8.35, so the segment’s overall X is ±8.35, not ±7. Portal bore is empty inside the clearance box; no road/paint geometry exists.</li>
              <li>Cliff, ring and boulders use <code>COLOR_0</code> for macro moss/forest/snow/AO tint — keep <code>vertexColors</code> on (GLTFLoader does it automatically).</li>
              <li>The ring’s inner radius is exactly 220 m and outer 325 m (measured); its snow is vertex-tinted into upper gullies only.</li>
              <li>Roughness factors are multiplied by the ORM green channel (rock texture values are 0.92–1.0), so rock lands in the 0.88–0.96 range.</li>
              <li>The ZIP also contains <code>README.txt</code>. Textures: baseColor sRGB JPEG, normal linear PNG, ORM linear JPEG (R = AO, G = roughness, B = metal).</li>
            </ul>
          </div>
          <div>
            <h2 className="text-xl font-semibold text-white">Three.js usage</h2>
            <pre className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-black/40 p-4 text-xs leading-relaxed text-emerald-100">{`const gltf = await new GLTFLoader().loadAsync('alpine_cliff_wall.glb');
scene.add(gltf.scene);               // origin as authored

// sky
const tex = await new THREE.TextureLoader().loadAsync('sky/alpine_day.jpg');
tex.mapping = THREE.EquirectangularReflectionMapping;
tex.colorSpace = THREE.SRGBColorSpace;
scene.background = tex;  scene.environment = tex;

// tunnel: tile every 24 m along Z
for (let i = 0; i < 8; i++) { const s = seg.clone(); s.position.z = -i * 24; scene.add(s); }`}</pre>
            <h3 className="mt-6 text-sm font-semibold uppercase tracking-wider text-slate-400">Per-material textures</h3>
            <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-white/10 text-xs">
              <table className="w-full">
                <tbody className="divide-y divide-white/5">
                  {files.flatMap((f) => f.materials.map((m) => (
                    <tr key={f.filename + m.name}>
                      <td className="p-2 font-mono text-emerald-200">{m.name}</td>
                      <td className="p-2 text-slate-400">r {m.roughness} · m {m.metalness}</td>
                      <td className="p-2 text-slate-400">{m.textures.length ? m.textures.map((t) => `${t.slot} ${t.width}×${t.height}`).join(", ") : "factor only"}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
      <footer className="border-t border-white/10 py-8 text-center text-xs text-slate-500">alpine_pass_aaa_pack · generated by the Node pipeline in /tools</footer>
    </div>
  );
}
