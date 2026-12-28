import * as THREE from 'three';
import {
  ColorGradingController,
  LUT_GLSL,
  type LUTPresetName,
  type LUTSize,
} from './colorGradingLUT';

export const WORLD_UNITS_PER_METER = 0.003388;
export type Quality = 'low' | 'medium' | 'high';
export interface BloomSettings {
  enabled: boolean;
  threshold: number;
  softKnee: number;
  strength: number;
  radius: number;
}
export interface Grade {
  exposure: number;
  contrast: number;
  saturation: number;
  temperatureTint: number; // -1 cool to +1 warm
}
export const PRESETS = {
  alpine_mist: { exposure: 1.12, contrast: 0.93, saturation: 0.86, temperatureTint: -0.32 },
  golden_sunset: { exposure: 1.09, contrast: 1.05, saturation: 1.12, temperatureTint: 0.58 },
  coastal_day: { exposure: 1.06, contrast: 1.03, saturation: 1.08, temperatureTint: 0.06 },
  midnight_wet: { exposure: 0.94, contrast: 1.04, saturation: 1.09, temperatureTint: -0.24 },
  heavy_storm: { exposure: 0.79, contrast: 1.12, saturation: 0.7, temperatureTint: -0.46 },
  garage_studio: { exposure: 1, contrast: 1, saturation: 1, temperatureTint: 0 },
} as const satisfies Record<string, Grade>;
export type Preset = keyof typeof PRESETS;
export const DEFAULT_BLOOM: Readonly<BloomSettings> = {
  enabled: true,
  threshold: 0.92,
  softKnee: 0.35,
  strength: 0.38,
  radius: 0.45,
};
export interface PostFXOptions {
  quality?: Quality;
  preset?: Preset;
  lutPreset?: LUTPresetName;
  lutSize?: LUTSize;
  lutIntensity?: number;
  grade?: Partial<Grade>;
  bloom?: Partial<BloomSettings>;
  fxaa?: boolean;
  sharpening?: number;
  speedFactor?: number;
  nitroActive?: number;
  maxSpeedKmh?: number;
}
const vertexShader = `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const header = `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 safeRGB(vec3 c){
  return vec3(
    (c.r>=0. && c.r<=65000.) ? c.r : 0.,
    (c.g>=0. && c.g<=65000.) ? c.g : 0.,
    (c.b>=0. && c.b<=65000.) ? c.b : 0.
  );
}
vec3 readAt(vec2 p){return safeRGB(texture2D(source,p).rgb);}
`;
// Gate BEFORE downsampling so a one-pixel LED survives. One-sided C1 knee:
// no energy leaks below the cutoff, even with a wide soft knee.
const prefilter =
  header +
  `
uniform float threshold, softKnee;
vec3 bright(vec2 p){
  vec3 c=clamp(readAt(p),0.,65000.);
  float y=luma(c), x=max(y-threshold,0.);
  float k=max(threshold*softKnee,.00001);
  float gain=x<k ? .5*x*x/k : x-.5*k;
  return c*(gain/max(y,.00001));
}
void main(){
  vec2 d=texel*.5;
  vec3 c=bright(vUv+d)+bright(vUv-d)+bright(vUv+vec2(d.x,-d.y))+bright(vUv+vec2(-d.x,d.y));
  gl_FragColor=vec4(c*.25,1.);
}`;
const blur =
  header +
  `
uniform bool kawase;
void main(){
  vec2 d=texel;
  vec3 c;
  if(kawase){
    vec2 t=vec2(d.x,-d.y);
    c=.25*(readAt(vUv+d)+readAt(vUv-d)+readAt(vUv+t)+readAt(vUv-t));
  }else{
    c=.227027*readAt(vUv)+.316216*(readAt(vUv+d*1.384615)+readAt(vUv-d*1.384615))
      +.070270*(readAt(vUv+d*3.230769)+readAt(vUv-d*3.230769));
  }
  gl_FragColor=vec4(c,1.);
}`;
const composite =
  header +
  `
#define LUT_TEX2D(s, uv) texture2D(s, uv)
${LUT_GLSL}
uniform sampler2D glow, wideGlow;
uniform float strength, wideMix, sharpening, speed, nitro, boost, split;
uniform bool fxaa;
uniform vec4 grade;
// ACES fitted RRT + ODT with linear sRGB input/output (Three.js convention).
vec3 film(vec3 c){
  const mat3 toAP1=mat3(.59719,.076,.0284, .35458,.90834,.13383, .04823,.01566,.83777);
  const mat3 fromAP1=mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
  vec3 x=toAP1*min(c/0.6,vec3(10000.));
  return clamp(fromAP1*((x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081)),0.,1.);
}
float percept(vec3 c){float y=max(luma(c),0.); return sqrt(y/(1.+y));}
// Reduced FXAA quality search: cardinal rejection, diagonal orientation,
// steepest pair, bounded bidirectional edge walk and subpixel correction.
vec3 resolve(vec2 p,vec3 c){
  if(!fxaa && sharpening<=0.)return c;
  vec2 X=vec2(texel.x,0.),Y=vec2(0.,texel.y);
  vec3 n=readAt(p+Y),s=readAt(p-Y),e=readAt(p+X),w=readAt(p-X);
  float N=percept(n),S=percept(s),E=percept(e),W=percept(w),M=percept(c);
  float hi=max(M,max(max(N,S),max(E,W))),lo=min(M,min(min(N,S),min(E,W)));
  float span=hi-lo;
  if(fxaa && span>max(.0312,hi*.125)){
    float ne=percept(readAt(p+X+Y)),nw=percept(readAt(p-X+Y));
    float se=percept(readAt(p+X-Y)),sw=percept(readAt(p-X-Y));
    float h=abs(nw+sw-2.*W)+2.*abs(N+S-2.*M)+abs(ne+se-2.*E);
    float v=abs(nw+ne-2.*N)+2.*abs(W+E-2.*M)+abs(sw+se-2.*S);
    bool horiz=h>=v;
    vec2 along=horiz?X:Y,normal=horiz?Y:X;
    float a=horiz?N:E,b=horiz?S:W;
    if(abs(b-M)>abs(a-M)){normal=-normal;a=b;}
    float mid=.5*(M+a),cut=max(abs(a-M)*.25,.001);
    vec2 origin=p+.5*normal;
    float left=1.,right=1.,dl=0.,dr=0.;
    for(int i=0;i<3;i++){
      if(abs(dl)<cut){left+=float(i);dl=percept(readAt(origin-left*along))-mid;}
      if(abs(dr)<cut){right+=float(i);dr=percept(readAt(origin+right*along))-mid;}
    }
    float endDelta=left<right?dl:dr;
    float offset=(endDelta*(M-mid)<0.)?.5-min(left,right)/(left+right):0.;
    float sub=smoothstep(0.,span,abs((2.*(N+S+E+W)+ne+nw+se+sw)/12.-M));
    c=readAt(p+normal*max(offset,.6*sub*sub));
  }
  // Zero-DC luma detail, common RGB gain preserves chromaticity.
  float y=luma(c),detail=y-.25*luma(n+s+e+w);
  float gain=clamp(detail/max(y,.02),-.45,.45)*(1.-smoothstep(.08,.32,span));
  return c*(1.+sharpening*gain);
}
void main(){
  vec2 p=vUv;
  vec3 c=readAt(p);
  if(p.x>=split){
    c=resolve(p,c);
    // Entirely screen-relative. No camera depth or world-unit assumptions.
    vec2 ray=p-vec2(.5,.46);
    float edge=smoothstep(.28,.69,length(ray));
    float amount=edge*min(1.,.56*speed*speed+.8*nitro);
    if(amount>.002){
      vec2 stepUV=ray*amount*.025;
      vec3 streak=(readAt(p-stepUV)+readAt(p-2.*stepUV)+readAt(p-3.*stepUV))/3.;
      c=mix(c,streak,amount*.56);
      vec2 shift=ray*amount*.006;
      c.rb=mix(c.rb,vec2(readAt(p+shift).r,readAt(p-shift).b),.48*amount);
      c*=1.-.12*amount;
    }
    if(strength>0.){
      vec3 g=safeRGB(texture2D(glow,p).rgb);
      if(wideMix>0.)g=mix(g,safeRGB(texture2D(wideGlow,p).rgb),wideMix);
      c+=strength*g;
    }
    c=film(max(safeRGB(c),vec3(0.))*grade.x*(vec3(1.)+grade.w*vec3(.32,.025,-.32)));
    c=mix(vec3(luma(c)),c,grade.z);
    c=pow(max(safeRGB(c),vec3(1e-4)),vec3(grade.y+boost*.045+nitro*.025));
  }
  gl_FragColor=vec4(clamp(safeRGB(c),0.,1.),1.);
  #include <colorspace_fragment>
  if(p.x>=split){
    gl_FragColor.rgb=applyColorGrading(gl_FragColor.rgb);
  }
}`;
function material(fragmentShader: string, values: Record<string, unknown>) {
  const uniforms: Record<string, THREE.IUniform> = {};
  for (const [key, value] of Object.entries(values)) uniforms[key] = { value };
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
}
const unit = (x: number) => THREE.MathUtils.clamp(x, 0, 1);
export class PostFXPipeline {
  readonly hdr: boolean;
  readonly bloom: BloomSettings;
  readonly grade: Grade;
  readonly grading: ColorGradingController;
  quality: Quality;
  fxaa: boolean | undefined; // undefined = automatic (disabled on low)
  sharpening: number;
  speedFactor: number;
  nitroActive: number;
  maxSpeedKmh: number;
  /** Optional raw linear scene comparison, fraction of screen shown unprocessed. */
  split = 0;
  private speed: number;
  private nitro: number;
  private paused = false;
  private dead = false;
  private previousTone: THREE.ToneMapping;
  private readonly main: THREE.WebGLRenderTarget;
  private readonly halfA: THREE.WebGLRenderTarget;
  private readonly halfB: THREE.WebGLRenderTarget;
  private readonly quarterA: THREE.WebGLRenderTarget;
  private readonly quarterB: THREE.WebGLRenderTarget;
  private readonly camera2D = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly gate = material(prefilter, {
    source: null,
    texel: new THREE.Vector2(),
    threshold: 0,
    softKnee: 0,
  });
  private readonly filter = material(blur, {
    source: null,
    texel: new THREE.Vector2(),
    kawase: false,
  });
  private readonly final: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    options: PostFXOptions = {},
  ) {
    if (!renderer.capabilities.isWebGL2) throw new Error('PostFXPipeline requires WebGL2');
    this.hdr =
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');
    const target = (depthBuffer = false) =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthBuffer,
        stencilBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    this.main = target(true);
    this.halfA = target();
    this.halfB = target();
    this.quarterA = target();
    this.quarterB = target();
    this.quality = options.quality ?? 'medium';
    const lutSize: LUTSize = options.lutSize ?? (this.quality === 'high' ? 32 : 16);
    this.grading = new ColorGradingController({
      size: lutSize,
      initial: options.lutPreset ?? 'alpine_mist',
      intensity: options.lutIntensity ?? 0.82,
      preload: 'none',
    });
    this.final = material(composite, {
      source: null,
      texel: new THREE.Vector2(),
      glow: null,
      wideGlow: null,
      strength: 0,
      wideMix: 0,
      grade: new THREE.Vector4(),
      sharpening: 0,
      speed: 0,
      nitro: 0,
      boost: 0,
      fxaa: true,
      split: 0,
    });
    Object.assign(this.final.uniforms, this.grading.uniforms);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.fxaa = options.fxaa;
    this.sharpening = options.sharpening ?? 0.13;
    this.maxSpeedKmh = options.maxSpeedKmh ?? 350;
    this.speed = this.speedFactor = unit(options.speedFactor ?? 0);
    this.nitro = this.nitroActive = unit(options.nitroActive ?? 0);
    this.grade = Object.assign({}, PRESETS[options.preset ?? 'garage_studio'], options.grade);
    this.bloom = Object.assign({}, DEFAULT_BLOOM, options.bloom);
    this.previousTone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    const size = renderer.getSize(new THREE.Vector2());
    this.resize(size.x, size.y, renderer.getPixelRatio());
  }
  setQuality(tier: Quality) {
    this.quality = tier;
  }
  setPreset(name: Preset) {
    Object.assign(this.grade, PRESETS[name]);
  }
  setLutPreset(name: LUTPresetName, transitionSec = 1.2, intensity?: number) {
    if (this.dead) return;
    this.grading.setPreset(name, transitionSec);
    if (intensity !== undefined) this.grading.setIntensity(intensity);
  }
  resize(width: number, height: number, dpr = 1) {
    if (this.dead) return;
    this.paused = !(width >= 1 && height >= 1 && Number.isFinite(width + height));
    if (this.paused) return;
    const limit = this.renderer.capabilities.maxTextureSize;
    const ratio = Math.min(
      Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
      1.75,
      limit / Math.max(width, height),
    );
    width = Math.floor(width);
    height = Math.floor(height);
    this.renderer.setDrawingBufferSize(
      Math.max(width, 1 / ratio),
      Math.max(height, 1 / ratio),
      ratio,
    );
    const w = Math.max(1, Math.floor(width * ratio)),
      h = Math.max(1, Math.floor(height * ratio));
    this.main.setSize(w, h);
    for (const rt of [this.halfA, this.halfB]) rt.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    for (const rt of [this.quarterA, this.quarterB]) rt.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.gate.uniforms.texel.value.set(1 / w, 1 / h);
    this.final.uniforms.texel.value.set(1 / w, 1 / h);
  }
  update(dt: number) {
    if (this.dead || !Number.isFinite(dt)) return;
    const t = 1 - Math.exp(-14 * THREE.MathUtils.clamp(dt, 0, 0.25));
    this.speed += (unit(this.speedFactor) - this.speed) * t;
    this.nitro += (unit(this.nitroActive) - this.nitro) * t;
    this.grading.update(THREE.MathUtils.clamp(dt, 0, 0.25));
  }
  private pass(
    mat: THREE.ShaderMaterial,
    input: THREE.WebGLRenderTarget,
    out: THREE.WebGLRenderTarget | null,
  ) {
    mat.uniforms.source.value = input.texture;
    this.quad.material = mat;
    this.renderer.setRenderTarget(out);
    this.renderer.render(this.quad, this.camera2D);
  }
  private blurPass(
    input: THREE.WebGLRenderTarget,
    out: THREE.WebGLRenderTarget,
    x: number,
    y: number,
  ) {
    this.filter.uniforms.texel.value.set(x / input.width, y / input.height);
    this.filter.uniforms.kawase.value = x * y !== 0;
    this.pass(this.filter, input, out);
  }
  render() {
    if (this.dead || this.paused) return;
    const r = this.renderer,
      old = r.getRenderTarget(),
      face = r.getActiveCubeFace(),
      level = r.getActiveMipmapLevel();
    const clear = r.autoClear,
      scissor = r.getScissorTest(),
      prevFrameTone = r.toneMapping;
    try {
      r.toneMapping = THREE.NoToneMapping;
      r.setScissorTest(false);
      r.autoClear = true;
      r.setRenderTarget(this.main);
      r.render(this.scene, this.camera);
      r.autoClear = false;
      const b = this.bloom,
        u = this.final.uniforms;
      const active = this.hdr && b.enabled && b.strength > 0;
      const wide = active && this.quality !== 'low';
      const high = this.quality === 'high';
      if (active) {
        this.gate.uniforms.threshold.value = Math.max(0, b.threshold);
        this.gate.uniforms.softKnee.value = unit(b.softKnee);
        this.pass(this.gate, this.main, this.halfA);
        const radius = 0.65 + 1.55 * unit(b.radius);
        this.blurPass(this.halfA, this.halfB, radius, 0);
        this.blurPass(this.halfB, this.halfA, 0, radius);
        if (wide) {
          this.blurPass(this.halfA, this.quarterA, 2 * radius, 2 * radius);
          if (high) this.blurPass(this.quarterA, this.quarterB, 1.5 * radius, 1.5 * radius);
        }
      }
      u.glow.value = active ? this.halfA.texture : null;
      u.wideGlow.value = wide ? (high ? this.quarterB : this.quarterA).texture : null;
      u.wideMix.value = wide ? 0.25 + 0.35 * unit(b.radius) : 0;
      u.strength.value = active ? b.strength : 0;
      const g = this.grade;
      u.grade.value.set(
        Math.max(0, g.exposure),
        Math.max(0.01, g.contrast),
        Math.max(0, g.saturation),
        THREE.MathUtils.clamp(g.temperatureTint, -1, 1),
      );
      u.fxaa.value = this.fxaa ?? this.quality !== 'low';
      u.sharpening.value = unit(this.sharpening);
      u.speed.value = this.speed;
      u.nitro.value = this.nitro;
      u.boost.value = THREE.MathUtils.smoothstep(this.speed * this.maxSpeedKmh, 250, 300);
      u.split.value = unit(this.split);
      this.pass(this.final, this.main, null);
    } finally {
      r.toneMapping = prevFrameTone;
      r.autoClear = clear;
      r.setRenderTarget(old, face, level);
      r.setScissorTest(scissor);
    }
  }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.grading.dispose();
    for (const rt of [this.main, this.halfA, this.halfB, this.quarterA, this.quarterB])
      rt.dispose();
    for (const mat of [this.gate, this.filter, this.final]) mat.dispose();
    this.quad.geometry.dispose();
    this.renderer.toneMapping = this.previousTone;
  }
}

/* Integration Notes
   Create one PostFXPipeline(renderer, scene, camera) per WebGL2 canvas. Use CSS for
   canvas size; call resize(cssWidth, cssHeight, devicePixelRatio) and update camera
   aspect/projection separately. Each frame assign speedFactor = kmh / maxSpeedKmh
   and nitroActive, then update(deltaSeconds) and render() instead of renderer.render.
   Feed linear HDR, no OutputPass. Keep diffuse luminance <= threshold; a brightness
   gate cannot identify objects. Pure red needs intensity > 0.92 / 0.2126 to bloom.
   Without float attachments hdr=false: RGBA8, no bloom, grading/AA still active.
   UV-only effects do not depend on WORLD_UNITS_PER_METER. Call dispose() before
   releasing the caller-owned scene, camera and renderer. */
