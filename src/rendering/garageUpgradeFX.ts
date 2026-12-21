import * as T from 'three'

export const WORLD_UNITS_PER_METER = 0.003388
export type PartType = 'paint' | 'spoiler' | 'rims' | 'upgrade'
export interface GarageFXOptions {
  paintColor?: T.ColorRepresentation
  /** Local horizontal length axis. By default use the longer Box3 side. */
  lengthAxis?: 'x' | 'z'
  /** A fixed render-order band for the dim layer and luminous meshes. */
  renderOrder?: number
}
export interface GarageCameraOverride {
  /** Already weighted, additive radians for a Y-up spherical camera. */
  azimuth: number
  polar: number
  radiusMultiplier: number
  /** World-space focus offset from the user's unmodified orbit target. */
  readonly targetOffset: T.Vector3
  weight: number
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
  setPaintColor(color: T.ColorRepresentation): void
  triggerPaintOrPartSwap(partType: PartType): void
  triggerCarUnlockReveal(): void
  update(dt: number): void
  getCameraOverride(dt: number): GarageCameraOverride | null
  isAnimating(): boolean
  dispose(): void
}

const smooth = T.MathUtils.smoothstep
const TAU = Math.PI * 2
const tintGold = 0xffad34
const tintIce = 0x18eaff
const scanDuration = 0.56
const revealDuration = 2.0
interface Pulse { node: T.Object3D; base: T.Vector3 }

function luminous(vertexShader: string, fragmentShader: string) {
  return new T.ShaderMaterial({
    uniforms: {
      tint: {value: new T.Color()}, intensity: {value: 0}, time: {value: 0},
      reveal: {value: 0}, size: {value: 0}
    },
    vertexShader,
    fragmentShader: `uniform vec3 tint; uniform float intensity;\n${fragmentShader}`,
    blending: T.AdditiveBlending, premultipliedAlpha: true, transparent: true, depthWrite: false,
    side: T.DoubleSide, forceSinglePass: true, toneMapped: false
  })
}

function makeRing(floor: boolean) {
  const geometry = floor ? new T.RingGeometry(0.84, 1.16, 96) : new T.CylinderGeometry(1, 1, 1, 96, 1, true)
  if (floor) geometry.rotateX(-Math.PI / 2)
  const material = luminous(`
    varying float band;
    varying float fresnel;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position,1.0);
      band = ${floor ? '(length(position.xz)-1.0)/0.16' : 'position.y*2.0'};
      vec3 n = normalize(normalMatrix * normal);
      fresnel = pow(1.0-min(1.0,abs(dot(n, normalize(-mv.xyz)))),2.0);
      gl_Position = projectionMatrix * mv;
    }`, `
    varying float band;
    varying float fresnel;
    void main(){
      float d = abs(band);
      float core = 1.0-smoothstep(0.012,0.065+fwidth(band),d);
      float halo = exp(-5.0*d)*(1.0-d);
      vec3 light = tint*(halo*0.76+core*2.4)+vec3(core*0.65);
      gl_FragColor = vec4(light*(0.78+0.75*fresnel)*intensity,0.0);
      #include <colorspace_fragment>
    }`)
  return new T.Mesh(geometry, material)
}

function makeSparks() {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  g.setIndex([0,1,2,0,2,3])
  const seeds = new Float32Array(120*4)
  for(let i=0;i<seeds.length;i+=4){
    seeds[i]=TAU*(i/4)*0.618034
    seeds[i+1]=Math.random(); seeds[i+2]=Math.random(); seeds[i+3]=Math.random()
  }
  g.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
  g.instanceCount=120
  const m = luminous(`
    attribute vec4 seed;
    uniform float time, reveal, size;
    varying vec2 corner;
    varying float power;
    void main(){
      float t=clamp((time-seed.y*0.22)/(0.56+0.22*seed.z),0.0,1.0);
      float a=seed.x+0.13*sin(t*4.0+seed.w*6.0);
      float r=0.88+0.23*seed.z+t*(0.18+reveal*0.32);
      float h=mix(0.05+0.44*seed.w+t*(0.38+seed.z),0.02+(3.8*t-2.3*t*t)*(0.5+seed.w),reveal);
      vec4 mv=modelViewMatrix*vec4(cos(a)*r,h,sin(a)*r,1.0);
      corner=position.xy;
      mv.xy+=corner*size*(0.48+seed.w)*vec2(0.72,1.6+reveal);
      power=smoothstep(0.0,0.085,t)*(1.0-smoothstep(0.42,1.0,t));
      gl_Position=projectionMatrix*mv;
    }`, `
    varying vec2 corner;
    varying float power;
    void main(){
      float d=dot(corner,corner);
      vec3 glow=tint*exp(-5.0*d)+ (tint+0.5)*3.0*exp(-28.0*d);
      gl_FragColor=vec4(glow*power*intensity,0.0);
      #include <colorspace_fragment>
    }`)
  const mesh = new T.Mesh(g,m)
  mesh.frustumCulled=false
  return mesh
}

export class GarageUpgradeFX implements GarageEffects {
  readonly dimensions: GarageDimensions = {carLen:0,carWidth:0,carHeight:0}
  private readonly group = new T.Group()
  private readonly scan = makeRing(false)
  private readonly wave = makeRing(true)
  private readonly sparks = makeSparks()
  private readonly dim = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false, toneMapped:false,
    uniforms:{opacity:{value:0}},
    vertexShader:'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }',
    fragmentShader:'uniform float opacity; void main(){ gl_FragColor=vec4(0.002,0.004,0.012,opacity); }'
  }))
  private readonly rim = new T.DirectionalLight(tintGold,0)
  private readonly paint = new T.Color()
  private readonly camera: GarageCameraOverride = {azimuth:0,polar:0,radiusMultiplier:1,targetOffset:new T.Vector3(),weight:0}
  private readonly parts: Record<'spoiler'|'rims',Pulse[]> = {spoiler:[],rims:[]}
  private activeParts: Pulse[] | null = null
  private readonly axis?: 'x'|'z'
  private elapsed=0
  private running=false
  private unlock=false
  private disposed=false
  private worldHeight=0
  private worldLength=0

  constructor(options:GarageFXOptions={}) {
    this.axis=options.lengthAxis
    this.paint.set(options.paintColor ?? tintIce)
    const order=options.renderOrder ?? 900
    this.dim.frustumCulled=false
    this.dim.renderOrder=order
    this.wave.renderOrder=order+1
    this.scan.renderOrder=order+2
    this.sparks.renderOrder=order+3
    this.group.add(this.dim,this.wave,this.scan,this.sparks,this.rim,this.rim.target)
    this.group.visible=false
    this.group.name='GarageUpgradeFX'
  }

  attachToCar(carRoot:T.Object3D) {
    if(this.disposed) throw new Error('GarageUpgradeFX has been disposed')
    this.reset()
    this.group.removeFromParent()
    this.parts.rims.length=this.parts.spoiler.length=0
    carRoot.updateWorldMatrix(true,true)
    const inverse=new T.Matrix4().copy(carRoot.matrixWorld).invert()
    const matrix=new T.Matrix4(), bounds=new T.Box3(), scratch=new T.Box3()
    // Union in root space so yaw and nested import scales don't inflate the scan.
    carRoot.traverseVisible(node=>{
      if(!(node instanceof T.Mesh)) return
      if(node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh){
        node.computeBoundingBox(); scratch.copy(node.boundingBox!)
      } else {
        if(!node.geometry.boundingBox) node.geometry.computeBoundingBox()
        scratch.copy(node.geometry.boundingBox!)
      }
      matrix.multiplyMatrices(inverse,node.matrixWorld)
      bounds.union(scratch.applyMatrix4(matrix))
      const tag=node.name.toLowerCase()
      if(tag==='spoiler' || tag==='rim' || tag==='rims'){
        this.parts[tag==='spoiler'?'spoiler':'rims'].push({node,base:node.scale.clone()})
      }
    })
    const size=bounds.getSize(new T.Vector3())
    if(!(Math.min(size.x,size.y,size.z)>0 && Number.isFinite(size.length()))) throw new Error('Car must have nonempty 3D mesh bounds')
    const alongX=this.axis ? this.axis==='x' : size.x>=size.z
    const d=this.dimensions
    d.carLen=alongX?size.x:size.z; d.carWidth=alongX?size.z:size.x; d.carHeight=size.y
    bounds.getCenter(this.group.position); this.group.position.y=bounds.min.y
    this.group.rotation.y=alongX ? 0 : Math.PI/2
    this.scan.scale.set(d.carLen*0.59,d.carHeight*0.24,d.carWidth*0.69)
    this.sparks.scale.set(d.carLen*0.53,d.carHeight,d.carWidth*0.56)
    this.wave.position.y=d.carHeight*0.009
    this.rim.position.set(-d.carLen*0.55,d.carHeight*1.45,-d.carWidth)
    this.rim.target.position.set(0,d.carHeight*0.35,0)
    carRoot.add(this.group)
    this.group.updateWorldMatrix(true,false)
    const e=this.group.matrixWorld.elements
    this.worldHeight=d.carHeight*Math.hypot(e[4],e[5],e[6])
    this.worldLength=d.carLen*Math.hypot(e[0],e[1],e[2])
    this.sparks.material.uniforms.size.value=this.worldHeight*0.032
  }

  setParts(type:'spoiler'|'rims',parts:readonly T.Object3D[]) {
    if(this.disposed) return
    this.restoreParts()
    const list=this.parts[type]; list.length=0
    for(const node of parts) list.push({node,base:node.scale.clone()})
  }
  setPaintColor(color:T.ColorRepresentation){ this.paint.set(color) }
  triggerPaintOrPartSwap(partType:PartType){ this.start(partType) }
  triggerCarUnlockReveal(){ this.start('unlock') }
  isAnimating(){ return this.running }

  /** Pre-compile additive FX shaders right when Garage opens to eliminate first-tap stutter. */
  prewarm(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera) {
    if (this.disposed || !this.group.parent) return
    const prevVis = this.group.visible
    const prevScan = this.scan.visible
    const prevWave = this.wave.visible
    const prevSparks = this.sparks.visible
    const prevDim = this.dim.visible
    const prevInt = this.scan.material.uniforms.intensity.value
    const prevWaveInt = this.wave.material.uniforms.intensity.value
    const prevSparksInt = this.sparks.material.uniforms.intensity.value
    this.group.visible = true
    this.scan.visible = this.wave.visible = this.sparks.visible = this.dim.visible = true
    this.scan.material.uniforms.intensity.value = 0
    this.wave.material.uniforms.intensity.value = 0
    this.sparks.material.uniforms.intensity.value = 0
    this.dim.material.uniforms.opacity.value = 0
    try {
      renderer.compile(this.group, camera, scene)
    } catch {
      // ignore if renderer doesn't support targeted compile
    }
    this.group.visible = prevVis
    this.scan.visible = prevScan
    this.wave.visible = prevWave
    this.sparks.visible = prevSparks
    this.dim.visible = prevDim
    this.scan.material.uniforms.intensity.value = prevInt
    this.wave.material.uniforms.intensity.value = prevWaveInt
    this.sparks.material.uniforms.intensity.value = prevSparksInt
  }

  private start(type:PartType|'unlock') {
    if(!this.group.parent || this.disposed) return
    // Do not interrupt a camera handoff with a second trigger.
    if(this.running && this.unlock) return
    this.reset()
    this.unlock=type==='unlock'
    this.running=this.group.visible=true
    this.elapsed=0
    const accent =
      this.unlock
        ? tintGold
        : type === 'paint'
          ? this.paint
          : type === 'spoiler'
            ? tintGold
            : tintIce
    this.scan.material.uniforms.tint.value.set(accent)
    this.wave.material.uniforms.tint.value.set(accent)
    this.sparks.material.uniforms.tint.value.set(
      this.unlock || type === 'spoiler' ? tintGold : type === 'paint' ? this.paint : tintIce
    )
    this.rim.color.set(accent)
    this.sparks.geometry.instanceCount=this.unlock?120:96
    this.sparks.material.uniforms.reveal.value=this.unlock?1:0.22
    if(type==='rims'||type==='spoiler'){
      this.activeParts=this.parts[type]
      for(let i=0;i<this.activeParts.length;i++){
        const p=this.activeParts[i]; p.base.copy(p.node.scale)
      }
    }
    this.update(0)
  }

  update(dt:number) {
    if(!this.running || !Number.isFinite(dt)) return
    const t=this.elapsed+=Math.max(0,dt)
    const u=this.unlock
    const totalDur = u ? revealDuration : 0.92
    if(t>=totalDur){this.reset();return}
    const h=this.dimensions.carHeight
    const p=(t-(u?0.34:0))/scanDuration
    this.scan.visible=p>=0 && p<1
    this.scan.position.y=h*1.12*smooth(p,0,1)
    this.scan.material.uniforms.intensity.value=(u?1.15:1.35)*smooth(p,0,0.08)*(1-smooth(p,0.78,1))
    const s=u?(t-0.24)/1.70:t/0.92
    this.sparks.visible=s>=0 && s<1
    this.sparks.material.uniforms.time.value=s
    this.sparks.material.uniforms.intensity.value=u?1.75:1.45
    if(this.activeParts){
      const pulse=1-0.08*Math.exp(-5*t)*Math.cos(22*t)*(1-smooth(t,0.42,0.68))
      for(let i=0;i<this.activeParts.length;i++){
        const part=this.activeParts[i]; part.node.scale.copy(part.base).multiplyScalar(pulse)
      }
      if(t>=0.68) this.restoreParts()
    }
    // Expanding floor wave ring & crisp rim flash now play on Paint/Rims/Spoiler/Upgrade AND Unlock!
    this.wave.visible = u ? (t>=0.20 && t<1.28) : (t<0.78)
    this.dim.visible = u && t<0.84
    if(u){
      const w=(t-0.20)/1.08
      this.wave.scale.setScalar(this.dimensions.carLen*(0.08+1.12*(1-Math.pow(1-Math.max(0,w),3))))
      this.wave.material.uniforms.intensity.value=1.7*smooth(w,0,0.08)*(1-smooth(w,0.28,1))
      this.dim.material.uniforms.opacity.value=0.62*smooth(t,0,0.18)*(1-smooth(t,0.24,0.84))
      this.rim.intensity=9.5*smooth(t,0.14,0.30)*(1-smooth(t,0.32,1.15))
    } else {
      const w = t / 0.78
      this.wave.scale.setScalar(this.dimensions.carLen*(0.16+0.92*(1-Math.pow(1-Math.max(0,w),3))))
      this.wave.material.uniforms.intensity.value=1.25*smooth(w,0,0.10)*(1-smooth(w,0.32,1))
      this.rim.intensity=5.2*smooth(t,0,0.10)*(1-smooth(t,0.16,0.62))
    }
  }

  /** Sample after update(dt); never advances the clock a second time. */
  getCameraOverride(_dt:number):GarageCameraOverride|null {
    if(!this.running || !this.unlock) return null
    const p=this.elapsed/revealDuration, c=this.camera
    const k=c.weight=Math.sin(Math.PI*p)**2
    c.azimuth=k*(0.55-0.95*p)
    c.polar=-0.098*k
    c.radiusMultiplier=1-0.17*k
    c.targetOffset.set(0,k*(this.worldHeight*0.1+this.worldLength*0.008),0)
    return c
  }
  private restoreParts(){
    if(!this.activeParts) return
    for(let i=0;i<this.activeParts.length;i++){
      const p=this.activeParts[i]; p.node.scale.copy(p.base)
    }
    this.activeParts=null
  }
  private reset(){
    this.restoreParts()
    this.group.visible=this.running=false
    this.rim.intensity=0
    const c=this.camera
    c.azimuth=c.polar=c.weight=0; c.radiusMultiplier=1; c.targetOffset.setScalar(0)
  }
  dispose(){
    if(this.disposed) return
    this.disposed=true
    this.reset()
    this.group.removeFromParent()
    this.group.clear()
    this.parts.spoiler.length=this.parts.rims.length=0
    for(const mesh of [this.scan,this.wave,this.dim,this.sparks]){
      mesh.geometry.dispose(); mesh.material.dispose()
    }
    this.rim.dispose()
  }
}

// Integration Notes:
// Use a WebGL2 THREE.WebGLRenderer. Attach once after loading a Y-up car, before
// adding helpers. Reattach after scale/bounds changes. Do not rescale world units.
// Set paint color before triggering paint; register pivot-centered part nodes with
// setParts after attaching/fitting. Exact mesh names rim/rims/spoiler auto-register.
// Call update(seconds) before render. Unlock owns the timeline for 2.2 s.
// Each frame start with the live user orbit, then add getCameraOverride(dt)'s
// angles and targetOffset and multiply radius on a separate render camera. Null
// means use the original pose. Do not accumulate offsets or retain the pooled sample.
// Use HDR targets for bloom. Dispose FX before removing the car; the host owns
// car assets, orbit controls, renderer and any postprocessing resources.
