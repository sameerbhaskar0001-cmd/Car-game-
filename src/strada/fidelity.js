// Budgets expressed in world space. Only pixel density responds to frame
// time: the view of a hillside must not change when the GPU gets busy.
function preset(label,scale,pixels,mirror,probe,air,shadow,density,ahead,back,forest,crown,limbs,stone,verge){
  const road=Math.ceil(ahead/80)
  const rear=Math.ceil(back/80)
  const sight=Math.round(ahead*.908)
  return Object.freeze({label,scale,pixels,mirror,probe,air,shadow,density,ahead,back,forest,crown,limbs,stone,verge,road,rear,sight})
}
export const profiles=Object.freeze([
  //             size   pixel cap  road  cube air   sun   near    road rear wood 3D  forks rock plant
  preset('Auto',   0,    2100000, 0,     256,0,    0,     .87,    930,467, 734, 57,17.5,174,  1.07),
  preset('Low',    .74,  1630000, .344,  192,.72,  1280,  .68,    774,467, 568, 43,13.2,127,   .81),
  preset('Medium', .935, 2350000, .487,  256,.935, 1792,  .935,   935,467, 754, 64,18.3,188,  1.16),
  // High preserves the old Ultra resolution and reflection budget.
  preset('High',   1,    4020000, .64,   320,1,    2304,  1.,    1088,549, 924, 81,23.5,226,  1.37),
  preset('X-High', 1.067,5120000, .763,  384,1.14, 3072,  1.18,  1250,625,1082,102,31.0,282,  1.58),
  preset('Ultra',  1.17, 6720000, .875,  512,1.28, 3840,  1.38,  1410,709,1235,126,37.5,336,  1.83)
])
export const qualityNames=profiles.map(q=>q.label)

/**
 * Classifies hardware once using safe standard hints (no GPU blacklist, zero stalls):
 *  - 'budget': older/entry Android phones (<=3GB RAM, <=4 cores, <=4096 maxTex, or 4GB/<=6-core handheld)
 *  - 'mid':    typical mid-range phones (4-6GB RAM, 6-8 cores)
 *  - 'flagship': high-end phones (>=8GB & >=8 cores) or desktops
 */
export function detectDeviceTier(gl,handheld){
  const mem=Number(globalThis.navigator?.deviceMemory||0)
  const cores=Number(globalThis.navigator?.hardwareConcurrency||0)
  let maxTex=0
  try{if(gl&&typeof gl.getParameter==='function')maxTex=Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)||0)}catch{}
  if(maxTex>0&&maxTex<=4096)return 'budget'
  if(mem>0&&mem<=3)return 'budget'
  if(cores>0&&cores<=4)return 'budget'
  if(handheld&&mem>0&&mem<=4&&cores>0&&cores<=6)return 'budget'
  if(!handheld)return 'flagship'
  if(mem>=8&&cores>=8)return 'flagship'
  return 'mid'
}

/**
 * 3-level live pressure governor with hysteresis so phones never ping-pong:
 *  0 = Normal (full preset/tier visuals)
 *  1 = Relief (half-rate reflections & tighter mirror pass)
 *  2 = Survival (pause routine moving mirror/probe passes & lower shadows to hold smooth FPS)
 */
export function nextPressureLevel(current,fps,floorHit,target=60,recoveryStreak=0){
  const cap=target||60
  const reliefTrip=cap<=30?24:29
  const survivalTrip=cap<=30?18:22
  const recoverFps=cap<=30?27.5:46
  if(current===0){
    if(fps>0&&fps<reliefTrip)return {level:1,streak:0}
    return {level:0,streak:0}
  }
  if(current===1){
    if(fps>0&&(fps<survivalTrip||floorHit&&fps<reliefTrip-2))return {level:2,streak:0}
    if(fps>=recoverFps){
      const nextStreak=recoveryStreak+1
      return nextStreak>=3?{level:0,streak:0}:{level:1,streak:nextStreak}
    }
    return {level:1,streak:0}
  }
  if(fps>=recoverFps){
    const nextStreak=recoveryStreak+1
    return nextStreak>=3?{level:1,streak:0}:{level:2,streak:nextStreak}
  }
  return {level:2,streak:0}
}

export function pixelBudget(index,adaptive,parked,dynamic=index===0,tier='flagship',pressure=0){
  const view=profiles[index]||profiles[0]
  const ceiling=view.scale||1
  const driving=dynamic&&!parked
  const scale=driving?Math.min(ceiling,adaptive):ceiling
  let mirrorScale=view.mirror||(scale>.93?.463:.354)
  if(parked&&index!==1)mirrorScale=Math.max(mirrorScale,.712)
  // A wet road only samples the low frequencies of the reflection.
  // Scale this pass separately while protecting the finest preset at rest.
  if(driving&&scale<1)mirrorScale=Math.min(mirrorScale,.219+scale*.363)
  if(driving){
    if(tier==='budget')mirrorScale=Math.min(mirrorScale,pressure>=2?.20:.28)
    else if(tier==='mid'&&pressure>=1)mirrorScale=Math.min(mirrorScale,pressure>=2?.22:.32)
    else if(pressure>=2)mirrorScale=Math.min(mirrorScale,.26)
  }
  return {view,scale,mirrorScale,driving}
}

// Per-tier offscreen pixel caps so "Low" & "High" adapt transparently to each phone's real hardware.
const TIER_CAPS={
  budget:[720000,560000,880000,1280000,1620000,1950000],
  mid:   [1450000,1050000,1850000,2650000,3450000,4400000],
}

// Limit the offscreen buffers on high-DPI handsets, independently of photo export.
export function renderPixelCap(view,handheld,tier='flagship'){
  if(handheld&&(tier==='budget'||tier==='mid')){
    const idx=profiles.indexOf(view)
    if(idx>=0)return TIER_CAPS[tier][idx]
  }
  if(handheld&&view===profiles[0])return 1280000
  if(handheld&&view===profiles[1])return 960000
  return view.pixels
}

// Preserve automatic scaling when a dense display is already pixel-capped.
// Fixed oversampling stops at the GPU budget even on a large monitor.
export function screenScale(width,height,dpr,scale,maxPixels){
  const limit=Math.sqrt(maxPixels/(width*height))
  return Math.min(dpr*scale,limit*Math.min(1,scale))
}

// World placement, coverage and lens are independent of off-screen buffers.
// The light can cover 76 m with a 30 mm texel while the moving view is
// sub-HD. Changes are amortized at the next complete shadow publication.
export function effectPlan(view,scale,adaptive,exportPixels=0,tier='flagship',pressure=0){
  const driven=adaptive&&!exportPixels
  const air=view.air||scale
  let detail=driven?Math.min(air,.545+scale*.471):air
  let atlas=driven&&scale<.88?Math.min(view.shadow,scale<.673?2560:3072):view.shadow
  let paint=driven&&scale<.896?Math.min(view.probe,scale<.673?224:288):view.probe
  if(!exportPixels){
    if(tier==='budget'){
      detail=Math.min(detail,pressure>=2?.46:.60)
      atlas=Math.min(atlas||1536,pressure>=2?1024:1536)
      paint=Math.min(paint||192,pressure>=2?128:192)
    }else if(tier==='mid'){
      detail=Math.min(detail,pressure>=2?.56:.80)
      atlas=Math.min(atlas||2048,pressure>=2?1536:2048)
      paint=Math.min(paint||256,pressure>=2?192:256)
    }else if(pressure>=2){
      atlas=Math.min(atlas||2048,2048)
      paint=Math.min(paint||256,224)
    }
  }
  return {detail,atlas,paint}
}

// A puddle projects a fixed patch of the world. Distance and rotation
// invalidate that projection ahead of the normal multi-frame cadence.
// Refresh one face of the body probe on a different frame. A shadow
// refresh can borrow the spare slot, unless motion forces a refresh.
export function reflectionSchedule(frame,skip,moving,busy,roadTravel,headingChange,paintTravel,roadAge,paintAge,pressure=0){
  if(!moving)return (Number(!skip||frame%2===0||roadTravel>1.636||headingChange>.072))|
    (Number(paintTravel>.38&&(!skip||frame%2===1||paintTravel>1.795))<<1)
  if(pressure>=2)return 0
  if(pressure===1){
    const road=roadTravel>8.5||headingChange>.14||roadAge>=10
    const paint=paintTravel>9.5||paintTravel>2.2&&paintAge>=12&&!road&&!busy
    return Number(road)|(Number(paint)<<1)
  }
  const road=roadTravel>3.1||headingChange>.052||roadAge>=4||roadAge>=3&&!busy
  const paint=paintTravel>3.77||paintTravel>.62&&(paintAge>=4||paintAge>=2&&!road&&!busy)
  return Number(road)|(Number(paint)<<1)
}
