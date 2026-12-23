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
  lengthAxis?: 'x' | 'z'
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
  azimuth: number
  polar: number
  radiusMultiplier: number
  readonly targetOffset: T.Vector3
  fovTarget: number | null
  weight: number
}

export interface GarageRevealState {
  active: boolean
  tier: RevealTier
  partType: RevealPartType
  dimFactor: number
  spotFactor: number
  progress: number
  readonly accentColor: T.Color
}

export interface GarageDimensions {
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

/**
 * Zero-overhead compatibility stub.
 * Heavy 3D reveal animations (glowing rings, edge sparks, room dimming, spotlight drops,
 * slow-mo camera sweeps, and continuous per-frame particle loops) were removed in favor
 * of instant apply + the sleek glassmorphic Popup Card for silky mobile Android FPS.
 */
export class GarageUpgradeFX implements GarageEffects {
  readonly dimensions: GarageDimensions = { carLen: 0, carWidth: 0, carHeight: 0 }
  private readonly idleRevealState: GarageRevealState = {
    active: false,
    tier: 'quick',
    partType: 'paint',
    dimFactor: 0,
    spotFactor: 0,
    progress: 0,
    accentColor: new T.Color(0xe8edf5),
  }

  constructor(_options: GarageFXOptions = {}) {}

  attachToCar(_carRoot: T.Object3D) {}
  setParts(_type: 'spoiler' | 'rims', _parts: readonly T.Object3D[]) {}
  setPaintColor(_color: T.ColorRepresentation | null | undefined) {}
  prewarm(_renderer: T.WebGLRenderer, _scene: T.Scene, _camera: T.Camera) {}

  triggerPaintOrPartSwap(_partType: PartType) {}
  triggerCarUnlockReveal() {}

  triggerReveal(options: GarageRevealOptions) {
    options.onMidpoint?.()
    options.onComplete?.()
  }

  skip() {}
  update(_dt: number) {}
  getCameraOverride(_dt: number): GarageCameraOverride | null {
    return null
  }
  getRevealState(): GarageRevealState {
    return this.idleRevealState
  }
  isAnimating() {
    return false
  }
  isCinematicActive() {
    return false
  }
  dispose() {}
}
