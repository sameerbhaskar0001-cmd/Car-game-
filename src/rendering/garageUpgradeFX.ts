import * as T from 'three'

export const WORLD_UNITS_PER_METER = 0.003388
export type PartType = 'paint' | 'spoiler' | 'rims' | 'upgrade'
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
  onMidpoint?: () => void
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

// Tight car-hugging Box3 footprint scale ratio (strictly inside 1.05x–1.15x, never bleeds onto walls)
export const RING_FOOTPRINT_SCALE = 1.09
export const TIER_A_DURATION_SEC = 0.50
export const TIER_B_DURATION_SEC = 2.60

// Neutral silver/white fallback (NEVER cyan/blue when equipping STOCK paint!)
const tintStockSilver = 0xe8edf5
const tintGold = 0xffb347
const tintIce = 0x56d8ff

interface Pulse {
  node: T.Object3D
  base: T.Vector3
}

function normalizePaintHex(color: T.ColorRepresentation | null | undefined): T.ColorRepresentation {
  if (color === null || color === undefined) return tintStockSilver
  if (typeof color === 'string') {
    const trimmed = color.trim().toLowerCase()
    if (!trimmed || trimmed === 'stock' || trimmed === 'default' || trimmed === 'none') {
      return tintStockSilver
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

/** Single slim car-hugging contour scan ring (no giant floor hula-hoop wave, no ghost halo). */
function makeScanRing() {
  const geometry = new T.CylinderGeometry(1, 1, 1, 80, 1, true)
  const material = luminous(
    `
    varying float band;
    varying float fresnel;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      band = position.y * 2.0;
      vec3 n = normalize(normalMatrix * normal);
      fresnel = pow(1.0 - min(1.0, abs(dot(n, normalize(-mv.xyz)))), 1.65);
      gl_Position = projectionMatrix * mv;
    }`,
    `
    varying float band;
    varying float fresnel;
    void main() {
      float d = abs(band);
      float core = 1.0 - smoothstep(0.015, 0.085 + fwidth(band), d);
      float halo = exp(-6.5 * d) * (1.0 - smoothstep(0.55, 1.0, d));
      vec3 light = tint * (halo * 0.65 + core * 2.15) + vec3(core * 0.55);
      gl_FragColor = vec4(light * (0.72 + 0.68 * fresnel) * intensity, 0.0);
      #include <colorspace_fragment>
    }`
  )
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'GarageScanRing'
  return mesh
}

/** Tight body-silhouette edge sparks riding strictly along the active scan band. */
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
      float life = clamp((time - seed.y * 0.30) / (0.42 + 0.24 * seed.z), 0.0, 1.0);
      // Hug the tight car silhouette perimeter (0.94..1.08 of the Box3 ellipse) — zero room scatter
      float a = seed.x + 0.08 * sin(life * 5.0 + seed.w * 6.28318);
      float r = mix(0.95, 1.05, seed.z) + life * (0.04 + 0.03 * reveal);
      float driftY = (life - 0.15) * (0.12 + 0.06 * reveal) * carHeight;
      float bandJitter = (seed.w - 0.5) * 0.14 * carHeight;
      float yLocal = clamp(scanY + bandJitter + driftY, 0.015 * carHeight, 1.06 * carHeight);
      vec4 mv = modelViewMatrix * vec4(cos(a) * r, yLocal, sin(a) * r, 1.0);
      corner = position.xy;
      mv.xy += corner * size * (0.45 + 0.65 * seed.w) * vec2(0.75, 1.25 + 0.35 * reveal);
      power = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.45, 1.0, life));
      gl_Position = projectionMatrix * mv;
    }`,
    `
    varying vec2 corner;
    varying float power;
    void main() {
      float d = dot(corner, corner);
      vec3 glow = tint * exp(-5.5 * d) + (tint + vec3(0.45)) * 2.2 * exp(-24.0 * d);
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
    n.includes('garagescanring') ||
    n.includes('garagesilhouettesparks')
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

export class GarageUpgradeFX implements GarageEffects {
  readonly dimensions: GarageDimensions = { carLen: 0, carWidth: 0, carHeight: 0 }
  private readonly group = new T.Group()
  private readonly scan = makeScanRing()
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
  private readonly axis?: 'x' | 'z'

  private elapsed = 0
  private running = false
  private currentTier: RevealTier = 'quick'
  private currentType: RevealPartType = 'paint'
  private midpointFired = false
  private onMidpointCb: (() => void) | null = null
  private onCompleteCb: (() => void) | null = null
  private disposed = false
  private worldHeight = 0
  private worldLength = 0
  private worldWidth = 0

  constructor(options: GarageFXOptions = {}) {
    this.axis = options.lengthAxis
    this.paint.set(normalizePaintHex(options.paintColor))
    const order = options.renderOrder ?? 900
    this.scan.renderOrder = order + 1
    this.sparks.renderOrder = order + 2
    this.group.add(this.scan, this.sparks, this.rim, this.rim.target)
    this.group.visible = false
    this.group.name = 'GarageUpgradeFX'
  }

  attachToCar(carRoot: T.Object3D) {
    if (this.disposed) throw new Error('GarageUpgradeFX has been disposed')
    const keepRunning = this.running
    const keepMid = this.onMidpointCb
    const keepComplete = this.onCompleteCb
    const keepFired = this.midpointFired
    this.group.removeFromParent()
    this.parts.rims.length = this.parts.spoiler.length = 0

    carRoot.updateWorldMatrix(true, true)
    const inverse = new T.Matrix4().copy(carRoot.matrixWorld).invert()
    const matrix = new T.Matrix4()
    const bounds = new T.Box3()
    const scratch = new T.Box3()

    // Union strictly solid car body/wheel meshes in root space so headlight pools & shadows NEVER inflate the ring!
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

    // Scale strictly to 1.09x the car's actual Box3 half-extents (zero room bleed!)
    const halfLen = d.carLen * 0.5 * RING_FOOTPRINT_SCALE
    const halfWid = d.carWidth * 0.5 * RING_FOOTPRINT_SCALE
    const bandHeight = d.carHeight * 0.14
    this.scan.scale.set(halfLen, bandHeight, halfWid)
    this.sparks.scale.set(halfLen * 0.98, 1.0, halfWid * 0.98)
    this.sparks.material.uniforms.carHeight.value = d.carHeight
    this.rim.position.set(-d.carLen * 0.55, d.carHeight * 1.45, -d.carWidth * 0.95)
    this.rim.target.position.set(0, d.carHeight * 0.35, 0)

    carRoot.add(this.group)
    this.group.updateWorldMatrix(true, false)
    const e = this.group.matrixWorld.elements
    this.worldHeight = d.carHeight * Math.hypot(e[4], e[5], e[6])
    this.worldLength = d.carLen * Math.hypot(e[0], e[1], e[2])
    this.worldWidth = d.carWidth * Math.hypot(e[8], e[9], e[10])
    this.sparks.material.uniforms.size.value = Math.max(0.00018, this.worldHeight * 0.017)

    if (!keepRunning) {
      this.group.visible = false
    } else {
      this.onMidpointCb = keepMid
      this.onCompleteCb = keepComplete
      this.midpointFired = keepFired
    }
  }

  setParts(type: 'spoiler' | 'rims', parts: readonly T.Object3D[]) {
    if (this.disposed) return
    this.restoreParts()
    const list = this.parts[type]
    list.length = 0
    for (const node of parts) list.push({ node, base: node.scale.clone() })
  }

  setPaintColor(color: T.ColorRepresentation | null | undefined) {
    this.paint.set(normalizePaintHex(color))
  }

  /** Backward-compatible Tier A quick equip sweep (0.50s). */
  triggerPaintOrPartSwap(partType: PartType) {
    this.triggerReveal({ tier: 'quick', partType })
  }

  /** Backward-compatible Tier B cinematic unlock reveal (2.60s). */
  triggerCarUnlockReveal() {
    this.triggerReveal({ tier: 'cinematic', partType: 'unlock' })
  }

  /** Two-Tier reveal entrypoint with exact mid-sweep swap callback. */
  triggerReveal(options: GarageRevealOptions) {
    if (!this.group.parent || this.disposed) {
      // Ensure swap always completes even if FX rig isn't attached yet
      options.onMidpoint?.()
      options.onComplete?.()
      return
    }
    const nextTier: RevealTier = options.tier || 'quick'
    // If replacing an in-progress reveal, flush its midpoint callback so no purchase/equip is ever lost!
    if (this.running) {
      this.flushMidpoint()
      const prevComplete = this.onCompleteCb
      this.onCompleteCb = null
      prevComplete?.()
    }
    this.resetInternal()

    if (options.partType === 'paint') {
      this.paint.set(normalizePaintHex(options.paintColor))
    }

    this.currentTier = nextTier
    this.currentType = options.partType
    this.onMidpointCb = options.onMidpoint || null
    this.onCompleteCb = options.onComplete || null
    this.midpointFired = false
    this.elapsed = 0
    this.running = true
    this.group.visible = true

    const color =
      options.partType === 'unlock' || options.partType === 'spoiler'
        ? tintGold
        : options.partType === 'paint'
          ? this.paint
          : options.partType === 'upgrade'
            ? tintGold
            : tintIce
    this.accent.set(color)
    this.scan.material.uniforms.tint.value.copy(this.accent)
    this.sparks.material.uniforms.tint.value.copy(this.accent)
    this.rim.color.copy(this.accent)
    this.revealState.accentColor.copy(this.accent)
    this.sparks.geometry.instanceCount = nextTier === 'cinematic' ? 72 : 44
    this.sparks.material.uniforms.reveal.value = nextTier === 'cinematic' ? 1.0 : 0.2

    if (options.partType === 'rims' || options.partType === 'spoiler') {
      this.activeParts = this.parts[options.partType]
      for (let i = 0; i < this.activeParts.length; i++) {
        const p = this.activeParts[i]
        p.base.copy(p.node.scale)
      }
    }
    this.update(0)
  }

  /** Immediately finish the active reveal (tap-to-skip), completing swap and restoring lights/camera. */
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
    const prevScan = this.scan.visible
    const prevSparks = this.sparks.visible
    const prevInt = this.scan.material.uniforms.intensity.value
    const prevSparksInt = this.sparks.material.uniforms.intensity.value
    this.group.visible = true
    this.scan.visible = this.sparks.visible = true
    this.scan.material.uniforms.intensity.value = 0
    this.sparks.material.uniforms.intensity.value = 0
    try {
      renderer.compile(this.group, camera, scene)
    } catch {
      // ignore if renderer doesn't support targeted compile
    }
    this.group.visible = prevVis
    this.scan.visible = prevScan
    this.sparks.visible = prevSparks
    this.scan.material.uniforms.intensity.value = prevInt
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
    const scanStart = isCinematic ? 0.48 : 0.0
    const scanDur = isCinematic ? 1.24 : TIER_A_DURATION_SEC
    const scanP = (t - scanStart) / scanDur

    // Fire exact mid-sweep swap callback at 50% of the ring travel across the car!
    if (!this.midpointFired && scanP >= 0.5) {
      this.flushMidpoint()
    }

    const easedScan = smooth(Math.max(0, Math.min(1, scanP)), 0, 1)
    const scanY = h * (0.02 + 1.02 * easedScan)

    this.scan.visible = scanP >= 0 && scanP < 1
    this.scan.position.y = scanY
    this.scan.material.uniforms.intensity.value =
      (isCinematic ? 1.45 : 1.20) * smooth(scanP, 0, 0.12) * (1 - smooth(scanP, 0.78, 1))

    // Tightly hugging edge sparks ride strictly along the active scan height
    const sparkP = (t - scanStart) / (scanDur + (isCinematic ? 0.34 : 0.0))
    this.sparks.visible = sparkP >= 0 && sparkP < 1
    this.sparks.material.uniforms.time.value = Math.max(0, Math.min(1, sparkP))
    this.sparks.material.uniforms.scanY.value = scanY
    this.sparks.material.uniforms.intensity.value =
      (isCinematic ? 1.65 : 1.25) * smooth(sparkP, 0, 0.1) * (1 - smooth(sparkP, 0.72, 1))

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

    // Update ambient room dimming & overhead pedestal spotlight state
    this.revealState.active = true
    this.revealState.tier = this.currentTier
    this.revealState.partType = this.currentType
    this.revealState.progress = Math.max(0, Math.min(1, t / totalDur))
    if (isCinematic) {
      // Smoothly dim ambient lights/back window over first 0.22s, hold through reveal, restore cleanly over last 0.55s
      const dimIn = smooth(t, 0.0, 0.22)
      const dimOut = 1.0 - smooth(t, totalDur - 0.58, totalDur)
      const env = dimIn * dimOut
      this.revealState.dimFactor = env
      this.revealState.spotFactor = smooth(t, 0.06, 0.34) * (1.0 - smooth(t, totalDur - 0.52, totalDur))
      this.rim.intensity = 4.6 * smooth(t, 0.38, 0.92) * (1.0 - smooth(t, 1.55, 2.25))
    } else {
      this.revealState.dimFactor = 0
      this.revealState.spotFactor = 0
      this.rim.intensity = 2.4 * smooth(scanP, 0.08, 0.35) * (1.0 - smooth(scanP, 0.62, 1.0))
    }
  }

  /** Sample after update(dt); Tier A leaves camera untouched, Tier B runs slow-motion hero sweep + FOV squeeze. */
  getCameraOverride(_dt: number): GarageCameraOverride | null {
    if (!this.running || this.currentTier !== 'cinematic') return null
    const p = Math.max(0, Math.min(1, this.elapsed / TIER_B_DURATION_SEC))
    const c = this.camera
    const env = Math.sin(Math.PI * p)
    const k = (c.weight = env * env * (3 - 2 * env))
    c.fovTarget = 36.0 // Tighter heroic reveal lens (FOV ~45° -> 36°)

    if (this.currentType === 'rims') {
      // Low macro pass orbiting tightly across the front-left wheel
      c.azimuth = k * (0.28 - 0.56 * p)
      c.polar = 0.03 * k
      c.radiusMultiplier = 1 - 0.22 * k
      c.targetOffset.set(-this.worldWidth * 0.14 * k, -this.worldHeight * 0.06 * k, 0)
    } else if (this.currentType === 'spoiler') {
      // Dramatic rear 3/4 wing sweep
      c.azimuth = k * (-0.36 + 0.72 * p)
      c.polar = -0.06 * k
      c.radiusMultiplier = 1 - 0.16 * k
      c.targetOffset.set(0, this.worldHeight * 0.14 * k, 0)
    } else if (this.currentType === 'paint') {
      // Smooth 3/4 body curve hero arc
      c.azimuth = k * (0.48 - 0.92 * p)
      c.polar = -0.05 * k
      c.radiusMultiplier = 1 - 0.14 * k
      c.targetOffset.set(0, this.worldHeight * 0.05 * k, 0)
    } else {
      // Upgrades / Car Unlock: heroic low front 3/4 tilt
      c.azimuth = k * (0.44 - 0.86 * p)
      c.polar = 0.065 * k
      c.radiusMultiplier = 1 - 0.18 * k
      c.targetOffset.set(0, this.worldHeight * 0.04 * k, 0)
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
    this.running = false
    this.group.visible = false
    this.elapsed = 0
    this.midpointFired = false
    this.onMidpointCb = null
    this.onCompleteCb = null
    this.rim.intensity = 0
    this.scan.visible = false
    this.sparks.visible = false
    this.scan.material.uniforms.intensity.value = 0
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
    for (const mesh of [this.scan, this.sparks]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.rim.dispose()
  }
}
