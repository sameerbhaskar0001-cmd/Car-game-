import * as T from 'three'

export const WORLD_UNITS_PER_METER = 0.003388
export type PartType =
  | 'paint'
  | 'spoiler'
  | 'rims'
  | 'upgrade'
  | 'engine'
  | 'turbo'
  | 'tyres'
  | 'nitro'
  | 'plate'
  | 'tint'
  | 'livery'
  | 'calipers'
export type RevealTier = 'quick' | 'cinematic'
export type RevealPartType = PartType | 'unlock'

export interface GarageFXOptions {
  paintColor?: T.ColorRepresentation | null
  /** Local horizontal length axis. By default use the longer Box3 side. */
  lengthAxis?: 'x' | 'z'
  /** A fixed render-order band for luminous meshes. */
  renderOrder?: number
}

export interface GarageRevealOptions {
  tier?: RevealTier
  partType: RevealPartType
  paintColor?: T.ColorRepresentation | null
  accentColor?: T.ColorRepresentation | null
  onMidpoint?: () => void
  onNitroBurst?: () => void
  onComplete?: () => void
}

export interface GarageCameraOverride {
  /** Additive radians for a Y-up spherical camera. */
  azimuth: number
  polar: number
  radiusMultiplier: number
  /** World-space focus offset from the user's unmodified orbit target. */
  readonly targetOffset: T.Vector3
  /** Smoothly interpolated cinematic lens target FOV (degrees), or null when inactive. */
  fovTarget: number | null
  weight: number
}

export interface GarageRevealState {
  active: boolean
  tier: RevealTier
  partType: RevealPartType
  /** 0.0 = normal room lighting, 1.0 = peak ~38% room dim + dramatic overhead spotlight. */
  dimFactor: number
  /** 0.0 .. 1.0 normalized spotlight accent envelope. */
  spotFactor: number
  /** 0.0 .. 1.0 timeline progress. */
  progress: number
  /** Accent color of the current reveal sweep. */
  readonly accentColor: T.Color
}

export interface GarageDimensions {
  /** In car-root local units, before inherited scale. */
  carLen: number
  carWidth: number
  carHeight: number
}

export interface GarageEffects {
  attachToCar(carRoot: T.Object3D): void
  setParts(type: 'spoiler' | 'rims', parts: readonly T.Object3D[]): void
  setPaintColor(color: T.ColorRepresentation | null | undefined): void
  triggerPaintOrPartSwap(partType: PartType): void
  triggerCarUnlockReveal(): void
  triggerReveal(options: GarageRevealOptions): void
  skip(): void
  update(dt: number): void
  getCameraOverride(dt: number): GarageCameraOverride | null
  getRevealState(): GarageRevealState
  isAnimating(): boolean
  isCinematicActive(): boolean
  dispose(): void
}

const smooth = T.MathUtils.smoothstep
const TAU = Math.PI * 2

export const TIER_A_DURATION_SEC = 0.50
export const TIER_B_DURATION_SEC = 3.10
export const GROUND_PULSE_START_SCALE = 1.06
export const GROUND_PULSE_END_SCALE = 1.42

// Neutral silver/white fallback (NEVER cyan/blue when equipping STOCK paint!)
const tintStockSilver = 0xe8edf5
const tintGold = 0xffb347
const tintIce = 0x56d8ff
const tintEngineHeat = 0xff6b2b
const tintTurboAmber = 0xffb84d
const tintTyreGrip = 0x22e59a
const tintNitroBlue = 0x38a8ff

interface Pulse {
  node: T.Object3D
  base: T.Vector3
}

interface SavedEmissive {
  mat: T.MeshStandardMaterial
  color: T.Color
  intensity: number
}

function normalizeColorHex(
  color: T.ColorRepresentation | null | undefined,
  fallback: T.ColorRepresentation = tintStockSilver,
): T.ColorRepresentation {
  if (color === null || color === undefined) return fallback
  if (typeof color === 'string') {
    const trimmed = color.trim().toLowerCase()
    if (!trimmed || trimmed === 'stock' || trimmed === 'default' || trimmed === 'none') {
      return fallback
    }
    return color
  }
  return color
}

function luminous(vertexShader: string, fragmentShader: string) {
  return new T.ShaderMaterial({
    uniforms: {
      tint: { value: new T.Color(tintStockSilver) },
      intensity: { value: 0 },
      time: { value: 0 },
      reveal: { value: 0 },
      size: { value: 0 },
      scanY: { value: 0 },
      carHeight: { value: 1 },
      ringProgress: { value: 0 },
    },
    vertexShader,
    fragmentShader: `uniform vec3 tint; uniform float intensity;\n${fragmentShader}`,
    blending: T.AdditiveBlending,
    premultipliedAlpha: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

/**
 * Expanding elliptical floor pulse ring strictly flush on the garage floor.
 * Expands outside the car's Box3 footprint (1.06x -> 1.42x) — ZERO car clipping.
 */
function makeGroundPulseRing() {
  const geometry = new T.PlaneGeometry(2, 2, 1, 1)
  geometry.rotateX(-Math.PI / 2)
  const material = luminous(
    `
    varying vec2 vUv;
    void main() {
      vUv = uv * 2.0 - 1.0;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
    `
    uniform float ringProgress;
    varying vec2 vUv;
    void main() {
      float r = length(vUv);
      float outerR = mix(0.74, 0.99, ringProgress);
      float innerR = outerR - mix(0.11, 0.045, ringProgress);
      // Primary crisp expanding pulse band
      float band = smoothstep(innerR - 0.03, innerR + 0.015, r) * (1.0 - smoothstep(outerR - 0.012, outerR + 0.018, r));
      // Soft inner trailing halo strictly outside the car body
      float trail = exp(-12.0 * abs(r - outerR)) * (1.0 - smoothstep(0.95, 1.02, r)) * smoothstep(0.50, 0.68, r);
      // Secondary faint leading wave during cinematic reveals
      float echoR = clamp(outerR - 0.14, 0.55, 0.96);
      float echo = exp(-28.0 * abs(r - echoR)) * smoothstep(0.52, 0.68, r) * 0.42;
      float alphaFade = (1.0 - smoothstep(0.68, 1.0, r > 1.0 ? 1.0 : ringProgress));
      vec3 glow = tint * (band * 1.45 + trail * 0.72 + echo) + vec3(band * 0.35);
      gl_FragColor = vec4(glow * intensity * alphaFade, 0.0);
      #include <colorspace_fragment>
    }`
  )
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'GarageGroundPulseRing'
  mesh.frustumCulled = false
  return mesh
}

/** Lightweight perimeter sparks orbiting STRICTLY outside the car silhouette (1.04x - 1.18x). */
function makeSilhouetteSparks() {
  const count = 72
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i += 4) {
    seeds[i] = TAU * (i / 4) * 0.618034
    seeds[i + 1] = Math.random() // phase
    seeds[i + 2] = Math.random() // radial jitter
    seeds[i + 3] = Math.random() // size/height jitter
  }
  g.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = count

  const m = luminous(
    `
    attribute vec4 seed;
    uniform float time, reveal, size, scanY, carHeight;
    varying vec2 corner;
    varying float power;
    void main() {
      float life = clamp((time - seed.y * 0.34) / (0.46 + 0.28 * seed.z), 0.0, 1.0);
      // Strictly outside the car silhouette perimeter (1.04x .. 1.18x) — ZERO door/glass clipping
      float a = seed.x + 0.14 * sin(life * 4.5 + seed.w * 6.28318);
      float r = mix(1.04, 1.14, seed.z) + life * (0.03 + 0.04 * reveal);
      float driftY = (life - 0.05) * (0.16 + 0.12 * reveal) * carHeight;
      float bandJitter = (seed.w - 0.5) * 0.22 * carHeight;
      float yLocal = clamp(scanY + bandJitter + driftY, 0.03 * carHeight, 1.10 * carHeight);
      vec4 mv = modelViewMatrix * vec4(cos(a) * r, yLocal, sin(a) * r, 1.0);
      corner = position.xy;
      mv.xy += corner * size * (0.45 + 0.65 * seed.w) * vec2(0.72, 1.25 + 0.35 * reveal);
      power = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.42, 1.0, life));
      gl_Position = projectionMatrix * mv;
    }`,
    `
    varying vec2 corner;
    varying float power;
    void main() {
      float d = dot(corner, corner);
      vec3 glow = tint * exp(-5.5 * d) + (tint + vec3(0.45)) * 2.1 * exp(-24.0 * d);
      gl_FragColor = vec4(glow * power * intensity, 0.0);
      #include <colorspace_fragment>
    }`
  )
  const mesh = new T.Mesh(g, m)
  mesh.name = 'GarageSilhouetteSparks'
  mesh.frustumCulled = false
  return mesh
}

function isNonBodyHelperMesh(obj: T.Object3D): boolean {
  const n = (obj.name || '').toLowerCase()
  if (
    n.includes('shadow') ||
    n.includes('pool') ||
    n.includes('halo') ||
    n.includes('glow') ||
    n.includes('neon') ||
    n.includes('plate') ||
    n.includes('garageupgradefx') ||
    n.includes('garagegroundpulsering') ||
    n.includes('garagesilhouettesparks') ||
    n.includes('nitro')
  ) {
    return true
  }
  const mesh = obj as T.Mesh
  if (mesh.isMesh) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    if (mat && mat.transparent && mat.depthWrite === false) return true
  }
  return false
}

function isEmissiveScanCandidate(mesh: T.Mesh, mat: T.Material): mat is T.MeshStandardMaterial {
  if (!(mat instanceof T.MeshStandardMaterial)) return false
  if (mat.transparent && mat.opacity < 0.92) return false
  const mn = (mesh.name || '').toLowerCase()
  const matName = (mat.name || '').toLowerCase()
  const combined = `${mn} ${matName}`
  if (
    /tyre|tire|rubber|glass|window|windscreen|windshield|headlight|taillight|lamp|light|drl|brake[-_ ]?light|plate|shadow|neon|interior|seat|dash|mirror|chrome_badge/.test(
      combined,
    )
  ) {
    return false
  }
  return true
}

export class GarageUpgradeFX implements GarageEffects {
  readonly dimensions: GarageDimensions = { carLen: 0, carWidth: 0, carHeight: 0 }
  private readonly group = new T.Group()
  private readonly groundPulse = makeGroundPulseRing()
  private readonly sparks = makeSilhouetteSparks()
  private readonly rim = new T.DirectionalLight(tintStockSilver, 0)
  private readonly paint = new T.Color(tintStockSilver)
  private readonly accent = new T.Color(tintStockSilver)
  private readonly camera: GarageCameraOverride = {
    azimuth: 0,
    polar: 0,
    radiusMultiplier: 1,
    targetOffset: new T.Vector3(),
    fovTarget: null,
    weight: 0,
  }
  private readonly revealState: GarageRevealState = {
    active: false,
    tier: 'quick',
    partType: 'paint',
    dimFactor: 0,
    spotFactor: 0,
    progress: 0,
    accentColor: new T.Color(tintStockSilver),
  }
  private readonly parts: Record<'spoiler' | 'rims', Pulse[]> = { spoiler: [], rims: [] }
  private activeParts: Pulse[] | null = null
  private savedEmissives: SavedEmissive[] = []
  private readonly _emissiveScratch = new T.Color()
  private readonly axis?: 'x' | 'z'

  private elapsed = 0
  private running = false
  private currentTier: RevealTier = 'quick'
  private currentType: RevealPartType = 'paint'
  private midpointFired = false
  private nitroBurstFired = false
  private onMidpointCb: (() => void) | null = null
  private onNitroBurstCb: (() => void) | null = null
  private onCompleteCb: (() => void) | null = null
  private disposed = false
  private worldHeight = 0
  private worldLength = 0
  private worldWidth = 0
  private carRootRef: T.Object3D | null = null

  constructor(options: GarageFXOptions = {}) {
    this.axis = options.lengthAxis
    this.paint.set(normalizeColorHex(options.paintColor))
    const order = options.renderOrder ?? 900
    this.groundPulse.renderOrder = order + 1
    this.sparks.renderOrder = order + 2
    this.group.add(this.groundPulse, this.sparks, this.rim, this.rim.target)
    this.group.visible = false
    this.group.name = 'GarageUpgradeFX'
  }

  attachToCar(carRoot: T.Object3D) {
    if (this.disposed) throw new Error('GarageUpgradeFX has been disposed')
    const keepRunning = this.running
    const keepMid = this.onMidpointCb
    const keepNitro = this.onNitroBurstCb
    const keepComplete = this.onCompleteCb
    const keepFired = this.midpointFired
    const keepNitroFired = this.nitroBurstFired

    // Always restore original material emissives before moving off old car
    this.restoreEmissives()
    this.group.removeFromParent()
    this.parts.rims.length = this.parts.spoiler.length = 0
    this.carRootRef = carRoot

    carRoot.updateWorldMatrix(true, true)
    const inverse = new T.Matrix4().copy(carRoot.matrixWorld).invert()
    const matrix = new T.Matrix4()
    const bounds = new T.Box3()
    const scratch = new T.Box3()

    carRoot.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return
      if (isNonBodyHelperMesh(node)) return
      if (node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh) {
        node.computeBoundingBox()
        if (!node.boundingBox) return
        scratch.copy(node.boundingBox)
      } else {
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
        if (!node.geometry.boundingBox) return
        scratch.copy(node.geometry.boundingBox)
      }
      matrix.multiplyMatrices(inverse, node.matrixWorld)
      bounds.union(scratch.applyMatrix4(matrix))
      const tag = node.name.toLowerCase()
      if (tag === 'spoiler' || tag === 'rim' || tag === 'rims') {
        this.parts[tag === 'spoiler' ? 'spoiler' : 'rims'].push({ node, base: node.scale.clone() })
      }
    })

    const size = bounds.getSize(new T.Vector3())
    if (!(Math.min(size.x, size.y, size.z) > 0 && Number.isFinite(size.length()))) {
      throw new Error('Car must have nonempty 3D mesh bounds')
    }
    const alongX = this.axis ? this.axis === 'x' : size.x >= size.z
    const d = this.dimensions
    d.carLen = alongX ? size.x : size.z
    d.carWidth = alongX ? size.z : size.x
    d.carHeight = size.y

    bounds.getCenter(this.group.position)
    this.group.position.y = bounds.min.y
    this.group.rotation.y = alongX ? 0 : Math.PI / 2

    // Floor pulse sits strictly flush just above floor (0.00018 local ≈ 0.00013 world) so zero z-fighting & zero car clipping
    this.groundPulse.position.set(0, Math.max(0.00012, d.carHeight * 0.012), 0)
    const halfLenBase = d.carLen * 0.5
    const halfWidBase = d.carWidth * 0.5
    this.groundPulse.scale.set(
      halfLenBase * GROUND_PULSE_START_SCALE,
      1.0,
      halfWidBase * GROUND_PULSE_START_SCALE,
    )
    // Silhouette sparks orbit strictly outside car perimeter (1.04x - 1.18x)
    this.sparks.scale.set(halfLenBase, 1.0, halfWidBase)
    this.sparks.material.uniforms.carHeight.value = d.carHeight
    this.rim.position.set(-d.carLen * 0.55, d.carHeight * 1.45, -d.carWidth * 0.95)
    this.rim.target.position.set(0, d.carHeight * 0.35, 0)

    carRoot.add(this.group)
    this.group.updateWorldMatrix(true, false)
    const e = this.group.matrixWorld.elements
    this.worldHeight = d.carHeight * Math.hypot(e[4], e[5], e[6])
    this.worldLength = d.carLen * Math.hypot(e[0], e[1], e[2])
    this.worldWidth = d.carWidth * Math.hypot(e[8], e[9], e[10])
    this.sparks.material.uniforms.size.value = Math.max(0.00018, this.worldHeight * 0.018)

    if (!keepRunning) {
      this.group.visible = false
    } else {
      this.onMidpointCb = keepMid
      this.onNitroBurstCb = keepNitro
      this.onCompleteCb = keepComplete
      this.midpointFired = keepFired
      this.nitroBurstFired = keepNitroFired
      this.captureEmissives()
    }
  }

  private captureEmissives() {
    this.restoreEmissives()
    if (!this.carRootRef) return
    const seen = new Set<T.Material>()
    this.carRootRef.traverseVisible((node) => {
      if (!(node instanceof T.Mesh)) return
      if (isNonBodyHelperMesh(node)) return
      const mats = Array.isArray(node.material) ? node.material : [node.material]
      for (const m of mats) {
        if (!m || seen.has(m)) continue
        if (!isEmissiveScanCandidate(node, m)) continue
        seen.add(m)
        this.savedEmissives.push({
          mat: m,
          color: m.emissive.clone(),
          intensity: m.emissiveIntensity,
        })
      }
    })
  }

  private applyEmissiveSweep(strength: number) {
    if (this.savedEmissives.length === 0) return
    for (let i = 0; i < this.savedEmissives.length; i++) {
      const entry = this.savedEmissives[i]
      if (strength <= 0.0005) {
        entry.mat.emissive.copy(entry.color)
        entry.mat.emissiveIntensity = entry.intensity
      } else {
        this._emissiveScratch.copy(entry.color).lerp(this.accent, Math.min(1, strength * 0.85))
        entry.mat.emissive.copy(this._emissiveScratch)
        entry.mat.emissiveIntensity = entry.intensity + strength * 0.58
      }
    }
  }

  private restoreEmissives() {
    for (let i = 0; i < this.savedEmissives.length; i++) {
      const entry = this.savedEmissives[i]
      entry.mat.emissive.copy(entry.color)
      entry.mat.emissiveIntensity = entry.intensity
    }
    this.savedEmissives.length = 0
  }

  setParts(type: 'spoiler' | 'rims', parts: readonly T.Object3D[]) {
    if (this.disposed) return
    this.restoreParts()
    const list = this.parts[type]
    list.length = 0
    for (const node of parts) list.push({ node, base: node.scale.clone() })
  }

  setPaintColor(color: T.ColorRepresentation | null | undefined) {
    this.paint.set(normalizeColorHex(color))
  }

  /** Backward-compatible Tier A quick equip sweep (0.50s). */
  triggerPaintOrPartSwap(partType: PartType) {
    this.triggerReveal({ tier: 'quick', partType })
  }

  /** Backward-compatible Tier B cinematic unlock reveal (3.10s). */
  triggerCarUnlockReveal() {
    this.triggerReveal({ tier: 'cinematic', partType: 'unlock' })
  }

  /** Two-Tier reveal entrypoint with exact mid-sweep swap callback. */
  triggerReveal(options: GarageRevealOptions) {
    if (!this.group.parent || this.disposed) {
      options.onMidpoint?.()
      options.onNitroBurst?.()
      options.onComplete?.()
      return
    }
    const nextTier: RevealTier = options.tier || 'quick'
    if (this.running) {
      this.flushMidpoint()
      const prevComplete = this.onCompleteCb
      this.onCompleteCb = null
      prevComplete?.()
    }
    this.resetInternal()

    if (options.partType === 'paint') {
      this.paint.set(normalizeColorHex(options.paintColor))
    }

    this.currentTier = nextTier
    this.currentType = options.partType
    this.onMidpointCb = options.onMidpoint || null
    this.onNitroBurstCb = options.onNitroBurst || null
    this.onCompleteCb = options.onComplete || null
    this.midpointFired = false
    this.nitroBurstFired = false
    this.elapsed = 0
    this.running = true
    this.group.visible = true

    const fallbackColor = this.resolveAccentColor(options.partType)
    const color = normalizeColorHex(options.accentColor, fallbackColor)
    this.accent.set(color)
    this.groundPulse.material.uniforms.tint.value.copy(this.accent)
    this.sparks.material.uniforms.tint.value.copy(this.accent)
    this.rim.color.copy(this.accent)
    this.revealState.accentColor.copy(this.accent)
    this.sparks.geometry.instanceCount = nextTier === 'cinematic' ? 72 : 42
    this.sparks.material.uniforms.reveal.value = nextTier === 'cinematic' ? 1.0 : 0.25

    // Snapshot original body material emissives cleanly before sweep
    this.captureEmissives()

    if (options.partType === 'rims' || options.partType === 'spoiler') {
      this.activeParts = this.parts[options.partType]
      for (let i = 0; i < this.activeParts.length; i++) {
        const p = this.activeParts[i]
        p.base.copy(p.node.scale)
      }
    }
    this.update(0)
  }

  private resolveAccentColor(partType: RevealPartType): T.ColorRepresentation {
    switch (partType) {
      case 'paint':
      case 'livery':
      case 'tint':
        return this.paint
      case 'engine':
        return tintEngineHeat
      case 'turbo':
        return tintTurboAmber
      case 'tyres':
      case 'rims':
      case 'calipers':
        return partType === 'tyres' ? tintTyreGrip : tintIce
      case 'nitro':
        return tintNitroBlue
      case 'spoiler':
      case 'plate':
      case 'unlock':
      case 'upgrade':
        return tintGold
      default:
        return tintStockSilver
    }
  }

  /** Immediately finish the active reveal (tap-to-skip), completing swap and restoring lights/camera/materials. */
  skip() {
    if (!this.running) return
    this.flushMidpoint()
    const done = this.onCompleteCb
    this.resetInternal()
    done?.()
  }

  isAnimating() {
    return this.running
  }

  isCinematicActive() {
    return this.running && this.currentTier === 'cinematic'
  }

  /** Pre-compile additive FX shaders right when Garage opens to eliminate first-tap stutter. */
  prewarm(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
    if (this.disposed || !this.group.parent) return
    const prevVis = this.group.visible
    const prevPulse = this.groundPulse.visible
    const prevSparks = this.sparks.visible
    const prevInt = this.groundPulse.material.uniforms.intensity.value
    const prevSparksInt = this.sparks.material.uniforms.intensity.value
    this.group.visible = true
    this.groundPulse.visible = this.sparks.visible = true
    this.groundPulse.material.uniforms.intensity.value = 0
    this.sparks.material.uniforms.intensity.value = 0
    try {
      renderer.compile(this.group, camera, scene)
    } catch {
      // ignore if renderer doesn't support targeted compile
    }
    this.group.visible = prevVis
    this.groundPulse.visible = prevPulse
    this.sparks.visible = prevSparks
    this.groundPulse.material.uniforms.intensity.value = prevInt
    this.sparks.material.uniforms.intensity.value = prevSparksInt
  }

  update(dt: number) {
    if (!this.running || !Number.isFinite(dt)) return
    const t = (this.elapsed += Math.max(0, dt))
    const isCinematic = this.currentTier === 'cinematic'
    const totalDur = isCinematic ? TIER_B_DURATION_SEC : TIER_A_DURATION_SEC

    if (t >= totalDur) {
      this.flushMidpoint()
      const done = this.onCompleteCb
      this.resetInternal()
      done?.()
      return
    }

    const h = this.dimensions.carHeight
    const scanStart = isCinematic ? 0.50 : 0.0
    const scanDur = isCinematic ? 1.48 : TIER_A_DURATION_SEC
    const scanP = (t - scanStart) / scanDur

    // Fire exact mid-sweep swap callback at 50% of the pulse sweep (no instant pop before sweep!)
    if (!this.midpointFired && scanP >= 0.48) {
      this.flushMidpoint()
    }
    // Fire nitro exhaust burst right after midpoint when revealing Nitro upgrades
    if (
      this.currentType === 'nitro' &&
      !this.nitroBurstFired &&
      t >= (isCinematic ? 0.85 : 0.08)
    ) {
      this.nitroBurstFired = true
      const cb = this.onNitroBurstCb
      this.onNitroBurstCb = null
      cb?.()
    }

    // 1. Expanding elliptical ground pulse ring flush on the floor (1.06x -> 1.42x Box3 footprint)
    const pulseClamped = Math.max(0, Math.min(1, scanP))
    const easedPulse = smooth(pulseClamped, 0, 1)
    const scaleMult = T.MathUtils.lerp(GROUND_PULSE_START_SCALE, GROUND_PULSE_END_SCALE, easedPulse)
    const halfLen = this.dimensions.carLen * 0.5 * scaleMult
    const halfWid = this.dimensions.carWidth * 0.5 * scaleMult
    this.groundPulse.visible = scanP >= 0 && scanP < 1
    this.groundPulse.scale.set(halfLen, 1.0, halfWid)
    this.groundPulse.material.uniforms.ringProgress.value = easedPulse
    this.groundPulse.material.uniforms.intensity.value =
      (isCinematic ? 1.42 : 1.05) * smooth(scanP, 0, 0.14) * (1 - smooth(scanP, 0.72, 1))

    // 2. Body-hugging emissive Fresnel/sheen sweep (zero rigid cylinder clipping!)
    const emissivePeak =
      this.currentType === 'engine' || this.currentType === 'turbo'
        ? isCinematic ? 0.82 : 0.42
        : isCinematic ? 0.60 : 0.36
    const emissiveEnv =
      scanP >= 0 && scanP < 1
        ? Math.sin(Math.PI * pulseClamped) * (0.65 + 0.35 * Math.sin(pulseClamped * Math.PI * 3.0))
        : 0
    this.applyEmissiveSweep(Math.max(0, emissiveEnv) * emissivePeak)

    // 3. Tightly orbiting perimeter sparks strictly outside car body (1.04x - 1.18x)
    const sparkP = (t - scanStart) / (scanDur + (isCinematic ? 0.38 : 0.0))
    const scanY = h * (0.14 + 0.76 * easedPulse)
    this.sparks.visible = sparkP >= 0 && sparkP < 1
    this.sparks.material.uniforms.time.value = Math.max(0, Math.min(1, sparkP))
    this.sparks.material.uniforms.scanY.value = scanY
    this.sparks.material.uniforms.intensity.value =
      (isCinematic ? 1.55 : 1.15) * smooth(sparkP, 0, 0.1) * (1 - smooth(sparkP, 0.72, 1))

    // Subtle mechanical pop settle strictly on swapped rims/spoiler right after midpoint
    if (this.activeParts && scanP >= 0.48) {
      const localT = t - (scanStart + scanDur * 0.48)
      const pulse = 1 + 0.055 * Math.exp(-9 * localT) * Math.sin(24 * localT) * (1 - smooth(localT, 0.25, 0.42))
      for (let i = 0; i < this.activeParts.length; i++) {
        const part = this.activeParts[i]
        part.node.scale.copy(part.base).multiplyScalar(pulse)
      }
      if (localT >= 0.42) this.restoreParts()
    }

    // 4. Room dim & overhead pedestal spotlight state
    this.revealState.active = true
    this.revealState.tier = this.currentTier
    this.revealState.partType = this.currentType
    this.revealState.progress = Math.max(0, Math.min(1, t / totalDur))
    if (isCinematic) {
      const dimIn = smooth(t, 0.0, 0.22)
      const dimOut = 1.0 - smooth(t, totalDur - 0.62, totalDur)
      const env = dimIn * dimOut
      this.revealState.dimFactor = env
      this.revealState.spotFactor = smooth(t, 0.06, 0.34) * (1.0 - smooth(t, totalDur - 0.56, totalDur))
      this.rim.intensity = 4.6 * smooth(t, 0.38, 0.96) * (1.0 - smooth(t, 1.95, 2.75))
    } else {
      this.revealState.dimFactor = 0
      this.revealState.spotFactor = 0
      this.rim.intensity = 2.2 * smooth(scanP, 0.08, 0.35) * (1.0 - smooth(scanP, 0.62, 1.0))
    }
  }

  /** Sample after update(dt); Tier A leaves camera untouched, Tier B runs part-specific hero sweep + FOV 40 -> 34. */
  getCameraOverride(_dt: number): GarageCameraOverride | null {
    if (!this.running || this.currentTier !== 'cinematic') return null
    const p = Math.max(0, Math.min(1, this.elapsed / TIER_B_DURATION_SEC))
    const c = this.camera
    const env = Math.sin(Math.PI * p)
    const k = (c.weight = env * env * (3 - 2 * env))
    c.fovTarget = 34.0 // Cinematic telephoto squeeze (~40° -> 34°)

    switch (this.currentType) {
      case 'tyres':
      case 'rims':
      case 'calipers':
        // Low close-up pass focused cleanly on front-left wheel & brake caliper
        c.azimuth = k * (-0.36 + 0.52 * p)
        c.polar = 0.085 * k
        c.radiusMultiplier = 1 - 0.36 * k
        c.targetOffset.set(-this.worldWidth * 0.19 * k, -this.worldHeight * 0.14 * k, this.worldLength * 0.18 * k)
        break
      case 'engine':
        // Front hood/bay 3/4 sweep highlighting engine heat & stance
        c.azimuth = k * (0.28 - 0.54 * p)
        c.polar = -0.10 * k
        c.radiusMultiplier = 1 - 0.25 * k
        c.targetOffset.set(0, this.worldHeight * 0.04 * k, this.worldLength * 0.24 * k)
        break
      case 'turbo':
        // Low aggressive front grille / intercooler 3/4 pass
        c.azimuth = k * (0.48 - 0.88 * p)
        c.polar = 0.095 * k
        c.radiusMultiplier = 1 - 0.27 * k
        c.targetOffset.set(0, -this.worldHeight * 0.06 * k, this.worldLength * 0.28 * k)
        break
      case 'nitro':
        // Rear exhaust sweep showing nitroBoostVFX.ts live flames clearly
        c.azimuth = k * (2.52 + 0.54 * p)
        c.polar = 0.055 * k
        c.radiusMultiplier = 1 - 0.20 * k
        c.targetOffset.set(0, -this.worldHeight * 0.04 * k, -this.worldLength * 0.26 * k)
        break
      case 'spoiler':
      case 'plate':
        // Rear 3/4 trunk / wing / plate sweep
        c.azimuth = k * (2.68 - 0.62 * p)
        c.polar = -0.05 * k
        c.radiusMultiplier = 1 - 0.18 * k
        c.targetOffset.set(0, this.worldHeight * 0.10 * k, -this.worldLength * 0.22 * k)
        break
      case 'paint':
      case 'livery':
      case 'tint':
        // Smooth 3/4 hero body arc showcasing finish & reflections
        c.azimuth = k * (0.48 - 0.92 * p)
        c.polar = -0.05 * k
        c.radiusMultiplier = 1 - 0.16 * k
        c.targetOffset.set(0, this.worldHeight * 0.04 * k, 0)
        break
      default:
        // Car unlock / general upgrade: dramatic low front 3/4 hero orbit
        c.azimuth = k * (0.50 - 0.96 * p)
        c.polar = 0.075 * k
        c.radiusMultiplier = 1 - 0.20 * k
        c.targetOffset.set(0, this.worldHeight * 0.03 * k, 0)
        break
    }
    return c
  }

  getRevealState(): GarageRevealState {
    return this.revealState
  }

  private flushMidpoint() {
    if (this.midpointFired) return
    this.midpointFired = true
    const cb = this.onMidpointCb
    this.onMidpointCb = null
    cb?.()
  }

  private restoreParts() {
    if (!this.activeParts) return
    for (let i = 0; i < this.activeParts.length; i++) {
      const p = this.activeParts[i]
      p.node.scale.copy(p.base)
    }
    this.activeParts = null
  }

  private resetInternal() {
    this.restoreParts()
    this.restoreEmissives()
    this.running = false
    this.group.visible = false
    this.elapsed = 0
    this.midpointFired = false
    this.nitroBurstFired = false
    this.onMidpointCb = null
    this.onNitroBurstCb = null
    this.onCompleteCb = null
    this.rim.intensity = 0
    this.groundPulse.visible = false
    this.sparks.visible = false
    this.groundPulse.material.uniforms.intensity.value = 0
    this.sparks.material.uniforms.intensity.value = 0
    this.revealState.active = false
    this.revealState.dimFactor = 0
    this.revealState.spotFactor = 0
    this.revealState.progress = 0
    const c = this.camera
    c.azimuth = c.polar = c.weight = 0
    c.radiusMultiplier = 1
    c.fovTarget = null
    c.targetOffset.setScalar(0)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.resetInternal()
    this.group.removeFromParent()
    this.group.clear()
    this.parts.spoiler.length = this.parts.rims.length = 0
    this.carRootRef = null
    for (const mesh of [this.groundPulse, this.sparks]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.rim.dispose()
  }
}
