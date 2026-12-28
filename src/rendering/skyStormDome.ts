import * as THREE from 'three'

export const WORLD_UNITS_PER_METER = 0.003388
export type SkyQuality = 'low' | 'medium' | 'high'
export type SkyPreset =
  | 'coastal_day'
  | 'alpine_mist'
  | 'golden_sunset'
  | 'midnight_clear'
  | 'heavy_storm'
  | 'winter_overcast'
export interface SkyOptions {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  worldScale?: number
  cameraFar?: number
  quality?: SkyQuality
  preset?: SkyPreset
  transitionSeconds?: number
  sunRadiusDegrees?: number
  moonRadiusDegrees?: number
  coronaStrength?: number
  /** Normalized extra light, including a final zero on teardown. */
  onLightning?: (strength: number) => void
}
export interface DrivingState {
  carSpeedKmh?: number
  forwardDir?: THREE.Vector3
  tunnelFactor?: number
}
export interface SkyController {
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  rainSystem: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  applySkyPreset: (preset: SkyPreset, immediate?: boolean) => void
  setQuality: (quality: SkyQuality) => void
  updateSky: (dt: number, driving?: DrivingState) => void
  dispose: () => void
}
export function capSkyDPR(
  renderer: THREE.WebGLRenderer,
  ratio = window.devicePixelRatio,
) {
  renderer.setPixelRatio(Math.min(1.75, ratio || 1))
}
const tiers = { low: [2, 400], medium: [4, 900], high: [6, 1600] }
function atmosphere(
  top: number,
  horizon: number,
  shadow: number,
  rim: number,
  light: number,
  elevation: number,
  azimuth: number,
  cover: number,
  haze: number,
  night: number,
  rain: number,
  power: number,
) {
  const e = THREE.MathUtils.degToRad(elevation),
    a = THREE.MathUtils.degToRad(azimuth)
  return {
    top: new THREE.Color(top),
    horizon: new THREE.Color(horizon),
    shadow: new THREE.Color(shadow),
    rim: new THREE.Color(rim),
    light: new THREE.Color(light),
    sun: new THREE.Vector3(
      Math.sin(a) * Math.cos(e),
      Math.sin(e),
      -Math.cos(a) * Math.cos(e),
    ),
    cover,
    haze,
    night,
    rain,
    power,
  }
}
const skies = {
  coastal_day: atmosphere(
    0x1255ad,
    0xcaedff,
    0x87a9c9,
    0xffffff,
    0xfffae6,
    28,
    22,
    0.3,
    0.12,
    0,
    0,
    1,
  ),
  alpine_mist: atmosphere(
    0x486386,
    0xdbe5ee,
    0x64798f,
    0xe7edf4,
    0xffebc9,
    12,
    24,
    0.62,
    0.71,
    0,
    0,
    0.64,
  ),
  golden_sunset: atmosphere(
    0x274069,
    0xf2be88,
    0x4c5873,
    0xffe6c4,
    0xffe8b0,
    12,
    26,
    0.44,
    0.22,
    0,
    0,
    1.18,
  ),
  midnight_clear: atmosphere(
    0x030a21,
    0x263f63,
    0x101c33,
    0x3f5785,
    0xc4ddff,
    17,
    20,
    0.16,
    0.14,
    1,
    0,
    0.22,
  ),
  heavy_storm: atmosphere(
    0x1e2c3e,
    0x64798e,
    0x314052,
    0x788ea3,
    0xb0c8e0,
    9,
    21,
    0.84,
    0.48,
    0,
    1,
    0.10,
  ),
  winter_overcast: atmosphere(
    0x687c90,
    0xe5ecf1,
    0x8594a5,
    0xe4eaf1,
    0xffffff,
    16,
    14,
    0.82,
    0.56,
    0,
    0,
    0.18,
  ),
}
const skyVertex = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  gl_Position.z=gl_Position.w;
}`
const skyFragment = `
varying vec3 ray;
uniform sampler2D field;
uniform vec3 zenith,horizon,shadowTint,rim,lightTint,sun;
uniform vec2 heights,drift,disc;
uniform float cloudUnit;
uniform float cover,haze,night,rain,power,flash,clockTime,corona;
uniform int octaves;
float noiseAt(vec2 p){
  vec2 f=fract(p);
  return texture2D(field,(floor(p)+f*f*(3.-2.*f)+.5)/256.).r;
}
float fbm(vec2 p,int count){
  float v=0.,w=.54, total=0.;
  for(int i=0;i<6;i++){
    if(i>=count)break;
    v+=noiseAt(p)*w;total+=w;
    p=mat2(1.64,1.23,-1.23,1.64)*p+17.2;w*=.51;
  }
  return v/total;
}
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
void main(){
  vec3 d=normalize(ray);
  float y=max(d.y,0.), mu=clamp(dot(d,normalize(sun)),-1.,1.);
  float dist=length(d-normalize(sun));
  float rayleigh=.75*(1.+mu*mu);
  float mie=.018/pow(max(.03,1.66-1.63*mu),1.5);
  vec3 col=mix(zenith,horizon,clamp(exp(-y*(3.8-2.*haze))*(.8+.18*rayleigh),0.,1.));
  float radius=mix(disc.x,disc.y,night);
  float aa=max(fwidth(dist),.0003);
  float disk=1.-smoothstep(radius-aa,radius+aa,dist);
  vec3 glow=lightTint*power*(mie*.32+corona*exp(-dist*15.)*.9);
  col+=glow;
  if(night>.80 && y>.01){
    vec2 grid=d.xz/(y+.48)*165.;
    float seed=hash(floor(grid));
    float star=1.-smoothstep(.0,.22,length(fract(grid)-.5));
    col+=star*step(.984,seed)*smoothstep(.80,1.,night)*smoothstep(.01,.23,y)*(.47+.20*sin(clockTime*2.+seed*905.));
  }
  col+=disk*lightTint*mix(4.*power,1.3,night);
  if(d.y>-.045){
    float slope=sqrt(y*y+.018);
    vec2 highP=d.xz*heights.y/slope;
    vec2 lowP=d.xz*heights.x/slope;
    vec2 uv=lowP/cloudUnit*1.85+drift;
    float veil=fbm(highP/(cloudUnit*3.1)*vec2(1.6,5.8)-drift*.54,max(2,octaves-1));
    float wisps=smoothstep(.45,.76,veil)*(.1+.46*cover);
    col=mix(col,rim+glow*.6,wisps);
    float n=fbm(uv+veil*.49,octaves);
    float edge=.73-.5*cover;
    float mass=smoothstep(edge-.22,edge+.24,n);
    float dense=smoothstep(edge-.06,edge+.44,n);
    float lit=clamp(2.2*(n-noiseAt(uv+veil*.49+normalize(sun.xz)*.19))+.46,0.,1.);
    vec3 cloud=mix(rim,shadowTint,clamp(.22+.58*dense-.28*lit+.10*rain,0.,1.));
    cloud+=glow*(1.-dense)*1.12+lightTint*power*pow(max(mu,1e-4),13.)*(1.-mass)*1.4;
    cloud+=vec3(.52,.68,1.)*flash*(.26+lit)*(.45+.55*(1.-dense));
    col=mix(col,cloud,mass*smoothstep(-.045,.12,d.y)*0.88);
    col=mix(col,horizon,(.18+.56*haze)*exp(-y*5.2));
  }
  col+=vec3(.22,.29,.45)*flash;
  col=clamp(col,vec3(0.),vec3(12.));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const dropVertex = `
attribute vec4 seed;
uniform vec3 boxSize,phase,velocity;
uniform float scaleM;
varying vec2 local;
varying float fade;
void main(){
  vec3 cell=fract(seed.xyz+phase)-.5;
  vec3 p=cell*boxSize;
  vec4 view=modelViewMatrix*vec4(p,1.);
  float depth=-view.z/scaleM;
  vec3 speed=mat3(viewMatrix)*velocity;
  vec2 dir=speed.xy+view.xy*speed.z/max(-view.z,scaleM*.5);
  vec2 side=normalize(vec2(-dir.y,dir.x)+vec2(.00001));
  float width=scaleM*(.0032+.00045*clamp(depth,0.,22.))*(.65+seed.w*.55);
  view.xy+=side*position.x*width+dir*position.y*scaleM*(.006+.008*seed.w);
  gl_Position=projectionMatrix*view;
  local=position.xy;
  float boundary=max(max(abs(cell.x),abs(cell.y)),abs(cell.z));
  fade=(1.-smoothstep(.42,.5,boundary))*smoothstep(.85,3.0,depth)*(.35+.45*seed.w);
}`
const dropFragment = `
uniform float intensity;
varying vec2 local;
varying float fade;
void main(){
  float alpha=(1.-abs(local.x))*(1.-local.y*local.y)*intensity*fade*0.42;
  gl_FragColor=vec4(.72,.80,.90,alpha);
  #include <colorspace_fragment>
}`
export function createSkyStormDome(options: SkyOptions): SkyController {
  const { scene, camera } = options
  const m = options.worldScale ?? WORLD_UNITS_PER_METER
  const far = Math.min(camera.far, options.cameraFar ?? camera.far)
  if (!(m > 0 && far > camera.near && Number.isFinite(m + far)))
    throw new RangeError('Invalid sky scale or far plane')
  const radius = far * 0.92,
    unit = Math.min(m, far / 42)
  let target = skies[options.preset ?? 'alpine_mist']
  // Shared, periodic lattice: all cloud octaves use one small single-channel texture.
  const data = new Uint8Array(256 * 256)
  let seed = 7831
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < data.length; i++) data[i] = random() * 256
  const field = new THREE.DataTexture(data, 256, 256, THREE.RedFormat)
  field.wrapS = field.wrapT = THREE.RepeatWrapping
  field.minFilter = field.magFilter = THREE.LinearFilter
  field.needsUpdate = true
  const u = {
    field: { value: field },
    zenith: { value: target.top.clone() },
    horizon: { value: target.horizon.clone() },
    shadowTint: { value: target.shadow.clone() },
    rim: { value: target.rim.clone() },
    lightTint: { value: target.light.clone() },
    sun: { value: target.sun.clone() },
    cloudUnit: { value: Math.min(1200 * m, radius * 0.17) },
    heights: {
      value: new THREE.Vector2(
        Math.min(1200 * m, radius * 0.17),
        Math.min(5900 * m, radius * 0.52),
      ),
    },
    drift: { value: new THREE.Vector2() },
    disc: {
      value: new THREE.Vector2(
        options.sunRadiusDegrees ?? 0.82,
        options.moonRadiusDegrees ?? 0.68,
      ).multiplyScalar(Math.PI / 180),
    },
    corona: { value: options.coronaStrength ?? 1 },
    cover: { value: target.cover },
    haze: { value: target.haze },
    night: { value: target.night },
    rain: { value: target.rain },
    power: { value: target.power },
    flash: { value: 0 },
    clockTime: { value: 0 },
    octaves: { value: 4 },
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 999
  const geom = new THREE.InstancedBufferGeometry()
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  )
  geom.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(tiers.high[1] * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = random()
  geom.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  const box = new THREE.Vector3(26, 15, 32).multiplyScalar(unit),
    phase = new THREE.Vector3(),
    velocity = new THREE.Vector3(1, -23, 0)
  const ru = {
    boxSize: { value: box },
    phase: { value: phase },
    velocity: { value: velocity },
    scaleM: { value: unit },
    intensity: { value: 0 },
  }
  const rainSystem = new THREE.Mesh(
    geom,
    new THREE.ShaderMaterial({
      uniforms: ru,
      vertexShader: dropVertex,
      fragmentShader: dropFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  )
  rainSystem.material.forceSinglePass = true
  rainSystem.renderOrder = 1000
  rainSystem.frustumCulled = false
  scene.add(dome, rainSystem)
  const forward = new THREE.Vector3(),
    offset = new THREE.Vector3(),
    lastOffset = new THREE.Vector3(),
    step = new THREE.Vector3()
  let disposed = false,
    elapsed = 2,
    delay = 2 + Math.random() * 4
  function setQuality(q: SkyQuality) {
    u.octaves.value = tiers[q][0]
    geom.instanceCount = tiers[q][1]
  }
  function blend(k: number) {
    u.zenith.value.lerp(target.top, k)
    u.horizon.value.lerp(target.horizon, k)
    u.shadowTint.value.lerp(target.shadow, k)
    u.rim.value.lerp(target.rim, k)
    u.lightTint.value.lerp(target.light, k)
    u.sun.value.lerp(target.sun, k)
    for (const key of ['cover', 'haze', 'night', 'rain', 'power'] as const)
      u[key].value += (target[key] - u[key].value) * k
  }
  function applySkyPreset(p: SkyPreset, immediate = false) {
    target = skies[p]
    if (immediate) {
      blend(1)
      elapsed = 2
      updateSky(0)
    }
  }
  function updateSky(dt: number, drive?: DrivingState) {
    if (disposed) return
    const t = THREE.MathUtils.clamp(dt, 0, 0.25)
    blend(
      1 -
        Math.exp((-t * 4) / Math.max(0.001, options.transitionSeconds ?? 1.6)),
    )
    u.clockTime.value = (u.clockTime.value + t) % 8192
    const wind = t * (0.027 + 0.082 * u.rain.value)
    u.drift.value.x += wind
    u.drift.value.y += wind * 0.37
    elapsed += t
    if (u.rain.value > 0.72 && (delay -= t) <= 0) {
      elapsed = 0
      delay = 4 + Math.random() * 9
    }
    const pulse = (x: number) =>
      x < 0 || x > 1 ? 0 : (1 - Math.exp(-x * 38)) * Math.exp(-x * 9)
    const flash = Math.min(
      1,
      (pulse(elapsed) * 1.6 + pulse(elapsed - 0.17) * 0.74) * u.rain.value,
    )
    if (u.flash.value !== flash) {
      u.flash.value = flash
      options.onLightning?.(flash)
    }
    camera.getWorldPosition(dome.position)
    camera.getWorldDirection(offset)
    if (drive?.forwardDir) forward.copy(drive.forwardDir).normalize()
    else forward.copy(offset)
    offset.multiplyScalar(10 * unit)
    rainSystem.position.copy(dome.position).add(offset)
    forward.multiplyScalar(-(drive?.carSpeedKmh ?? 0) / 3.6)
    forward.x += 1.7
    forward.y -= 23
    velocity.lerp(forward, 1 - Math.exp(-t * 9))
    // Integrate relative motion in box fractions and compensate for camera yaw.
    step
      .copy(velocity)
      .multiplyScalar(t * unit)
      .add(lastOffset)
      .sub(offset)
      .divide(box)
    lastOffset.copy(offset)
    phase.add(step)
    step.copy(phase).floor()
    phase.sub(step)
    ru.intensity.value =
      u.rain.value *
      (1 - THREE.MathUtils.clamp(drive?.tunnelFactor ?? 0, 0, 1)) *
      0.88
    rainSystem.visible = ru.intensity.value > 0.002
  }
  function dispose() {
    if (disposed) return
    disposed = true
    dome.removeFromParent()
    rainSystem.removeFromParent()
    dome.geometry.dispose()
    dome.material.dispose()
    field.dispose()
    geom.dispose()
    rainSystem.material.dispose()
    options.onLightning?.(0)
  }
  setQuality(options.quality ?? 'medium')
  updateSky(0)
  return { dome, rainSystem, applySkyPreset, setQuality, updateSky, dispose }
}

/* Integration Notes
Use a Three.js WebGLRenderer with a WebGL2 context. Call capSkyDPR(renderer)
on initialization and resize. Use a Y-up scene with identity world transform,
a camera near plane below 0.5 * worldScale, and a finite far plane.
const sky = createSkyStormDome({ scene, camera, preset: 'heavy_storm',
  onLightning: f => { directional.intensity = baseIntensity + 3 * f } })
After camera movement and before rendering call
sky.updateSky(deltaSeconds, { carSpeedKmh, forwardDir, tunnelFactor })
Use world-space forwardDir and tunnelFactor from 0 (open) to 1 (covered).
sky.applySkyPreset('coastal_day') transitions; pass true to snap.
sky.setQuality('low') changes cost without reallocating. Call sky.dispose()
before releasing the renderer. The caller owns lights, camera and renderer.
*/
