import * as THREE from 'three';

/**
 * Zero-GC Mobile-Optimized 60 FPS VFX Manager:
 * 1. Drift Tire Smoke Pool (InstancedMesh, 96 instances) - expands & fades smoothly
 * 2. Flush Road Skid-Mark Ring Buffer (InstancedMesh, 360 segments) - fixed memory, wraps cleanly
 * 3. Collision Sparks & Nitro Exhaust Flame Particles (InstancedMesh, 160 instances) - velocity-aligned HDR streaks
 *
 * Zero per-frame `new THREE.Mesh` or `new THREE.Vector3` allocations.
 * Supports clean `.reset()` on restart and `.dispose()` on map swap.
 */
export function createVFXManager(scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'VFXManagerRoot';
  scene.add(rootGroup);

  // Module-local pre-allocated scratch objects (Zero per-frame GC)
  const _dummy = new THREE.Object3D();
  const _v0 = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _bodyFwd = new THREE.Vector3();
  const _bodyRight = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
  const _rotMat = new THREE.Matrix4();
  const _color = new THREE.Color();

  // =========================================================================
  // 0. ELECTRIC-BLUE SONIC BOOM RING (MAX 4/4 NITRO IGNITION)
  // =========================================================================
  const sonicHaloCanvas = document.createElement('canvas');
  sonicHaloCanvas.width = 128;
  sonicHaloCanvas.height = 128;
  const shCtx = sonicHaloCanvas.getContext('2d');
  shCtx.clearRect(0, 0, 128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 18, 64, 64, 62);
  shGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  shGrad.addColorStop(0.46, 'rgba(56, 189, 248, 0.16)');
  shGrad.addColorStop(0.68, 'rgba(224, 242, 254, 0.85)');
  shGrad.addColorStop(0.80, 'rgba(14, 165, 233, 0.44)');
  shGrad.addColorStop(1.0, 'rgba(2, 132, 199, 0.0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const sonicHaloTex = new THREE.CanvasTexture(sonicHaloCanvas);
  sonicHaloTex.needsUpdate = true;

  const sonicBoomGroup = new THREE.Group();
  sonicBoomGroup.name = 'SonicBoomShockwaveRing';
  sonicBoomGroup.visible = false;
  const sonicRingGeo = new THREE.TorusGeometry(0.0046, 0.00038, 10, 36);
  const sonicRingMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sonicRingMesh = new THREE.Mesh(sonicRingGeo, sonicRingMat);
  const sonicHaloGeo = new THREE.PlaneGeometry(0.0135, 0.0135);
  const sonicHaloMat = new THREE.MeshBasicMaterial({
    map: sonicHaloTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const sonicHaloMesh = new THREE.Mesh(sonicHaloGeo, sonicHaloMat);
  sonicBoomGroup.add(sonicRingMesh, sonicHaloMesh);
  rootGroup.add(sonicBoomGroup);

  let sonicBoomActive = false;
  let sonicBoomAge = 0.0;
  const SONIC_BOOM_DUR = 0.44;

  function spawnSonicBoomRing(pos, tangent, normal) {
    if (!pos || !tangent || !normal) return;
    sonicBoomActive = true;
    sonicBoomAge = 0.0;
    sonicBoomGroup.visible = true;
    sonicBoomGroup.position
      .copy(pos)
      .addScaledVector(tangent, -0.0038)
      .addScaledVector(normal, 0.0020);
    _v0.crossVectors(normal, tangent).normalize();
    _rotMat.makeBasis(_v0, normal, tangent);
    sonicBoomGroup.quaternion.setFromRotationMatrix(_rotMat);
    sonicBoomGroup.scale.setScalar(1.0);
    sonicRingMat.opacity = 0.72;
    sonicHaloMat.opacity = 0.78;
  }

  // =========================================================================
  // 1. DENSE VOLUMETRIC BILLOWING DRIFT TIRE SMOKE POOL (560 clouds, 1 draw call)
  //    Procedural multi-lobe organic cloud CanvasTexture + 3D top-lit / bottom-shadowed
  //    swirling fragment shader for real thick burning rubber smoke!
  // =========================================================================
  const MAX_SMOKE = 560;
  const smokePosArr = new Float32Array(MAX_SMOKE * 3);
  const smokeAlphaArr = new Float32Array(MAX_SMOKE);
  const smokeSizeArr = new Float32Array(MAX_SMOKE);
  const smokePhaseArr = new Float32Array(MAX_SMOKE);
  const smokeAgeNormArr = new Float32Array(MAX_SMOKE);
  const smokeDustMixArr = new Float32Array(MAX_SMOKE);

  // Build organic multi-lobe turbulent cloud puff texture (128x128) once at init
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 128;
  smokeCanvas.height = 128;
  const sCtx = smokeCanvas.getContext('2d');
  sCtx.clearRect(0, 0, 128, 128);
  const cloudLobes = [
    [64, 64, 48, 0.52],
    [46, 56, 34, 0.44],
    [82, 58, 32, 0.42],
    [58, 44, 30, 0.40],
    [72, 78, 32, 0.36],
    [42, 74, 26, 0.34],
    [86, 72, 24, 0.32],
    [64, 52, 26, 0.46],
    [52, 68, 28, 0.38],
    [76, 48, 22, 0.30],
  ];
  for (let l = 0; l < cloudLobes.length; l++) {
    const [cx, cy, rad, a] = cloudLobes[l];
    const grad = sCtx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
    grad.addColorStop(0.0, `rgba(255, 255, 255, ${a})`);
    grad.addColorStop(0.45, `rgba(242, 246, 250, ${a * 0.72})`);
    grad.addColorStop(0.78, `rgba(218, 224, 232, ${a * 0.28})`);
    grad.addColorStop(1.0, 'rgba(200, 208, 218, 0.0)');
    sCtx.fillStyle = grad;
    sCtx.beginPath();
    sCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    sCtx.fill();
  }
  const smokeCloudTex = new THREE.CanvasTexture(smokeCanvas);
  smokeCloudTex.needsUpdate = true;

  const smokeGeo = new THREE.BufferGeometry();
  const smokePosAttr = new THREE.BufferAttribute(smokePosArr, 3);
  const smokeAlphaAttr = new THREE.BufferAttribute(smokeAlphaArr, 1);
  const smokeSizeAttr = new THREE.BufferAttribute(smokeSizeArr, 1);
  const smokePhaseAttr = new THREE.BufferAttribute(smokePhaseArr, 1);
  const smokeAgeNormAttr = new THREE.BufferAttribute(smokeAgeNormArr, 1);
  const smokeDustMixAttr = new THREE.BufferAttribute(smokeDustMixArr, 1);
  smokePosAttr.setUsage(THREE.DynamicDrawUsage);
  smokeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  smokeSizeAttr.setUsage(THREE.DynamicDrawUsage);
  smokeAgeNormAttr.setUsage(THREE.DynamicDrawUsage);
  smokeDustMixAttr.setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute('position', smokePosAttr);
  smokeGeo.setAttribute('aAlpha', smokeAlphaAttr);
  smokeGeo.setAttribute('aSize', smokeSizeAttr);
  smokeGeo.setAttribute('aPhase', smokePhaseAttr);
  smokeGeo.setAttribute('aAgeNorm', smokeAgeNormAttr);
  smokeGeo.setAttribute('aDustMix', smokeDustMixAttr);

  const smokeUniforms = {
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.0) },
    uSmokeColor: { value: new THREE.Color(0xe6ebf2) },
    uSmokeShadow: { value: new THREE.Color(0x9aa4b2) },
    uDustColor: { value: new THREE.Color(0xdba760) },
    uDustShadow: { value: new THREE.Color(0x8a5b2b) },
    uLightFactor: { value: 1.0 },
    uCloudTex: { value: smokeCloudTex },
  };
  const _targetSmokeColor = new THREE.Color(0xe6ebf2);
  const _targetSmokeShadow = new THREE.Color(0x9aa4b2);
  const _targetDustColor = new THREE.Color(0xdba760);
  const _targetDustShadow = new THREE.Color(0x8a5b2b);

  const smokeMat = new THREE.ShaderMaterial({
    uniforms: smokeUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aSize;
      attribute float aPhase;
      attribute float aAgeNorm;
      attribute float aDustMix;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vPhase;
      varying float vAgeNorm;
      varying float vDustMix;

      void main() {
        vAlpha = aAlpha;
        vPhase = aPhase;
        vAgeNorm = aAgeNorm;
        vDustMix = aDustMix;
        if (aAlpha <= 0.002) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float viewDist = max(0.0012, -mvPosition.z);
        // Smoothly fade smoke before it ever reaches the camera lens so visibility stays clean
        float nearFade = smoothstep(0.0082, 0.0158, viewDist);
        vAlpha = aAlpha * nearFade;
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp((aSize * 1.18 * uPixelRatio) / max(0.0048, viewDist), 6.0, 74.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSmokeColor;
      uniform vec3 uSmokeShadow;
      uniform vec3 uDustColor;
      uniform vec3 uDustShadow;
      uniform float uLightFactor;
      uniform sampler2D uCloudTex;
      varying float vAlpha;
      varying float vPhase;
      varying float vAgeNorm;
      varying float vDustMix;

      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 centered = gl_PointCoord - vec2(0.5);
        float r2 = dot(centered, centered);
        if (r2 > 0.25) discard;

        // Fast counter-rotating multi-lobe puffs so smoke & dirt dust visibly churn as they billow upward
        float a1 = vPhase + vAgeNorm * 3.85;
        float c1 = cos(a1);
        float s1 = sin(a1);
        vec2 uv1 = vec2(centered.x * c1 - centered.y * s1, centered.x * s1 + centered.y * c1) + vec2(0.5);

        float a2 = -vPhase * 0.85 - vAgeNorm * 3.15 + 1.4;
        float c2 = cos(a2);
        float s2 = sin(a2);
        vec2 uv2 = (vec2(centered.x * c2 - centered.y * s2, centered.x * s2 + centered.y * c2) * 0.84) + vec2(0.5);

        float tex1 = texture2D(uCloudTex, clamp(uv1, 0.0, 1.0)).a;
        float tex2 = texture2D(uCloudTex, clamp(uv2, 0.0, 1.0)).a;
        float cloudDensity = clamp((tex1 * 0.62 + tex2 * 0.58) * 1.32, 0.0, 1.0);
        float edgeMask = smoothstep(0.25, 0.035, r2);
        float shape = cloudDensity * edgeMask;

        float alpha = clamp(shape * vAlpha, 0.0, 0.62);
        if (alpha < 0.006) discard;

        // White/light-grey billowing tire smoke on asphalt (0), golden-brown dirt dust (+1), or thick dark charcoal crash smoke (-1)!
        float topLit = smoothstep(-0.42, 0.44, -centered.y);
        float coreBright = smoothstep(0.14, 0.86, cloudDensity);
        float shadeT = clamp(topLit * 0.58 + coreBright * 0.42, 0.0, 1.0);
        float posDust = clamp(vDustMix, 0.0, 1.0);
        float darkWreckMix = clamp(-vDustMix, 0.0, 1.0);
        vec3 baseLightCol = mix(uSmokeColor, uDustColor, posDust);
        vec3 baseShadowCol = mix(uSmokeShadow, uDustShadow, posDust);
        vec3 col = mix(baseShadowCol, baseLightCol, shadeT);
        col *= uLightFactor;
        vec3 darkSmokeCol = mix(vec3(0.05, 0.055, 0.07), vec3(0.22, 0.24, 0.28), shadeT);
        col = mix(col, darkSmokeCol, darkWreckMix);
        float finalAlpha = mix(alpha, clamp(shape * vAlpha * 1.28, 0.0, 0.78), darkWreckMix);
        gl_FragColor = vec4(col, finalAlpha);
      }
    `,
  });

  // Shared lightweight instanced-alpha hook for skid marks & sparks below
  const applyInstancedAlphaShader = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      attribute float aInstanceAlpha;
      varying float vInstanceAlpha;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vInstanceAlpha = aInstanceAlpha;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying float vInstanceAlpha;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `gl_FragColor.a *= vInstanceAlpha;
      if (gl_FragColor.a < 0.01) discard;
      #include <dithering_fragment>`
    );
  };

  const smokeMesh = new THREE.Points(smokeGeo, smokeMat);
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 11;
  smokeMesh.name = 'VFXDriftSmokePool';
  rootGroup.add(smokeMesh);

  const smokePosX = new Float32Array(MAX_SMOKE);
  const smokePosY = new Float32Array(MAX_SMOKE);
  const smokePosZ = new Float32Array(MAX_SMOKE);
  const smokeVelX = new Float32Array(MAX_SMOKE);
  const smokeVelY = new Float32Array(MAX_SMOKE);
  const smokeVelZ = new Float32Array(MAX_SMOKE);
  const smokeAge = new Float32Array(MAX_SMOKE);
  const smokeMaxAge = new Float32Array(MAX_SMOKE);
  const smokeStartScale = new Float32Array(MAX_SMOKE);
  const smokePeakAlpha = new Float32Array(MAX_SMOKE);
  let smokeCursor = 0;
  let smokeEmitAccum = 0;
  let dirtDustEmitAccum = 0;
  let rivalDustEmitAccum = 0;

  for (let i = 0; i < MAX_SMOKE; i++) {
    smokeAge[i] = 999.0;
    smokeMaxAge[i] = 0.55;
    smokeAlphaArr[i] = 0.0;
    smokeSizeArr[i] = 0.0;
    smokePhaseArr[i] = Math.random() * Math.PI * 2.0;
    smokeDustMixArr[i] = 0.0;
    smokePosArr[i * 3 + 1] = -20.0;
  }
  smokePosAttr.needsUpdate = true;
  smokeAlphaAttr.needsUpdate = true;
  smokeSizeAttr.needsUpdate = true;
  smokePhaseAttr.needsUpdate = true;
  smokeDustMixAttr.needsUpdate = true;

  let particleBudgetScale = 1.0;

  function setParticleQuality(tier) {
    if (tier === 'low') particleBudgetScale = 0.3;
    else if (tier === 'medium') particleBudgetScale = 0.65;
    else particleBudgetScale = 1.0;
  }

  function spawnSmokePuff(
    wx,
    wy,
    wz,
    vx,
    vy,
    vz,
    baseScale = 1.0,
    peakAlpha = 0.42,
    maxLife = 0.68,
    dustMix = 0.0
  ) {
    if (particleBudgetScale < 0.99 && Math.random() > particleBudgetScale) return;
    const idx = smokeCursor;
    smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
    smokePosX[idx] = wx;
    smokePosY[idx] = wy;
    smokePosZ[idx] = wz;
    smokeVelX[idx] = vx;
    smokeVelY[idx] = vy;
    smokeVelZ[idx] = vz;
    smokeAge[idx] = 0.0;
    smokeMaxAge[idx] = maxLife * (0.82 + Math.random() * 0.36);
    smokeStartScale[idx] = baseScale * (0.82 + Math.random() * 0.36);
    smokePeakAlpha[idx] = peakAlpha;
    smokePhaseArr[idx] = Math.random() * Math.PI * 2.0;
    smokeAgeNormArr[idx] = 0.0;
    smokeDustMixArr[idx] = dustMix;
    smokePosArr[idx * 3 + 0] = wx;
    smokePosArr[idx * 3 + 1] = wy;
    smokePosArr[idx * 3 + 2] = wz;
    smokeAlphaArr[idx] = peakAlpha * 0.55;
    smokeSizeArr[idx] = smokeStartScale[idx] * 0.72;
  }

  // =========================================================================
  // 2. FLUSH ROAD SKID-MARK RING BUFFER (InstancedMesh, 420 segments)
  // =========================================================================
  const MAX_SKIDS = 420;
  const skidGeo = new THREE.PlaneGeometry(0.00132, 1.0);
  skidGeo.rotateX(-Math.PI / 2);

  const skidAlphaArr = new Float32Array(MAX_SKIDS);
  const skidAlphaAttr = new THREE.InstancedBufferAttribute(skidAlphaArr, 1);
  skidAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  skidGeo.setAttribute('aInstanceAlpha', skidAlphaAttr);

  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x040609,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  skidMat.onBeforeCompile = applyInstancedAlphaShader;
  skidMat.customProgramCacheKey = () => 'vfx-instanced-alpha-v1';

  const skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
  skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 2;
  skidMesh.name = 'VFXSkidMarkRingBuffer';
  rootGroup.add(skidMesh);

  const skidAge = new Float32Array(MAX_SKIDS);
  const skidPeakAlpha = new Float32Array(MAX_SKIDS);
  const skidActive = new Uint8Array(MAX_SKIDS);
  const SKID_MAX_LIFETIME = 6.8;
  let skidCursor = 0;

  let hasPrevSkid = false;
  const prevLeftTirePos = new THREE.Vector3();
  const prevRightTirePos = new THREE.Vector3();
  const currLeftTirePos = new THREE.Vector3();
  const currRightTirePos = new THREE.Vector3();

  for (let i = 0; i < MAX_SKIDS; i++) {
    skidAge[i] = SKID_MAX_LIFETIME + 1.0;
    skidActive[i] = 0;
    skidAlphaArr[i] = 0.0;
    _dummy.position.set(0, -20, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    skidMesh.setMatrixAt(i, _dummy.matrix);
  }
  skidMesh.instanceMatrix.needsUpdate = true;
  skidAlphaAttr.needsUpdate = true;

  function stampSkidSegment(pA, pB, trackNormal, widthScale = 1.0, peakAlpha = 0.80) {
    _dir.subVectors(pB, pA);
    const segLen = _dir.length();
    if (segLen < 0.00032 || segLen > 0.0115) return;
    _dir.divideScalar(segLen);

    const idx = skidCursor;
    skidCursor = (skidCursor + 1) % MAX_SKIDS;

    // Build orthonormal basis aligned with road normal (+Y) and segment forward (+Z)
    _v3.crossVectors(trackNormal, _dir);
    if (_v3.lengthSq() < 1e-8) return;
    _v3.normalize();
    _rotMat.makeBasis(_v3, trackNormal, _dir);

    _v2.copy(pA).add(pB).multiplyScalar(0.5);
    _dummy.position.copy(_v2);
    _dummy.quaternion.setFromRotationMatrix(_rotMat);
    _dummy.scale.set(widthScale, 1.0, segLen * 1.12);
    _dummy.updateMatrix();

    skidMesh.setMatrixAt(idx, _dummy.matrix);
    skidAge[idx] = 0.0;
    skidActive[idx] = 1;
    skidPeakAlpha[idx] = peakAlpha;
    skidAlphaArr[idx] = peakAlpha;
  }

  // =========================================================================
  // 2B. WORLD-SPACE GLOWING NITRO / SHOCK ROAD TRAIL RING BUFFER (240 segments)
  //     Paints smooth additive heat/light streaks flush on the asphalt behind
  //     the car during Nitro / SHOCK that follow corners naturally and fade out.
  // =========================================================================
  const MAX_TRAILS = 240;
  const trailCanvas = document.createElement('canvas');
  trailCanvas.width = 64;
  trailCanvas.height = 128;
  const tCtx = trailCanvas.getContext('2d');
  tCtx.clearRect(0, 0, 64, 128);
  const tGradX = tCtx.createLinearGradient(0, 0, 64, 0);
  tGradX.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  tGradX.addColorStop(0.22, 'rgba(255, 255, 255, 0.45)');
  tGradX.addColorStop(0.50, 'rgba(255, 255, 255, 1.0)');
  tGradX.addColorStop(0.78, 'rgba(255, 255, 255, 0.45)');
  tGradX.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  tCtx.fillStyle = tGradX;
  tCtx.fillRect(0, 0, 64, 128);
  const trailStreakTex = new THREE.CanvasTexture(trailCanvas);
  trailStreakTex.needsUpdate = true;

  const trailGeo = new THREE.PlaneGeometry(0.00175, 1.0);
  trailGeo.rotateX(-Math.PI / 2);

  const trailAlphaArr = new Float32Array(MAX_TRAILS);
  const trailAlphaAttr = new THREE.InstancedBufferAttribute(trailAlphaArr, 1);
  trailAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute('aInstanceAlpha', trailAlphaAttr);

  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: trailStreakTex,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  trailMat.onBeforeCompile = applyInstancedAlphaShader;
  trailMat.customProgramCacheKey = () => 'vfx-instanced-alpha-v1';

  const trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, MAX_TRAILS);
  trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trailMesh.frustumCulled = false;
  trailMesh.renderOrder = 4;
  trailMesh.name = 'VFXNitroRoadTrailRingBuffer';
  rootGroup.add(trailMesh);

  const trailAge = new Float32Array(MAX_TRAILS);
  const trailActive = new Uint8Array(MAX_TRAILS);
  const trailInitAlpha = new Float32Array(MAX_TRAILS);
  const TRAIL_MAX_LIFETIME = 0.46;
  let trailCursor = 0;

  let hasPrevTrail = false;
  const prevLeftTrailPos = new THREE.Vector3();
  const prevRightTrailPos = new THREE.Vector3();
  const currLeftTrailPos = new THREE.Vector3();
  const currRightTrailPos = new THREE.Vector3();

  for (let i = 0; i < MAX_TRAILS; i++) {
    trailAge[i] = TRAIL_MAX_LIFETIME + 1.0;
    trailActive[i] = 0;
    trailAlphaArr[i] = 0.0;
    trailInitAlpha[i] = 0.0;
    _color.setRGB(0.15, 0.95, 1.5);
    trailMesh.setColorAt(i, _color);
    _dummy.position.set(0, -20, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    trailMesh.setMatrixAt(i, _dummy.matrix);
  }
  trailMesh.instanceMatrix.needsUpdate = true;
  if (trailMesh.instanceColor) trailMesh.instanceColor.needsUpdate = true;
  trailAlphaAttr.needsUpdate = true;

  function stampRoadTrailSegment(pA, pB, trackNormal, widthScale, r, g, b, startAlpha) {
    _dir.subVectors(pB, pA);
    const segLen = _dir.length();
    if (segLen < 0.00035 || segLen > 0.014) return;
    _dir.divideScalar(segLen);

    const idx = trailCursor;
    trailCursor = (trailCursor + 1) % MAX_TRAILS;

    _v3.crossVectors(trackNormal, _dir);
    if (_v3.lengthSq() < 1e-8) return;
    _v3.normalize();
    _rotMat.makeBasis(_v3, trackNormal, _dir);

    _v2.copy(pA).add(pB).multiplyScalar(0.5);
    _dummy.position.copy(_v2);
    _dummy.quaternion.setFromRotationMatrix(_rotMat);
    _dummy.scale.set(widthScale, 1.0, segLen * 1.18);
    _dummy.updateMatrix();

    trailMesh.setMatrixAt(idx, _dummy.matrix);
    _color.setRGB(r, g, b);
    trailMesh.setColorAt(idx, _color);
    trailAge[idx] = 0.0;
    trailActive[idx] = 1;
    trailInitAlpha[idx] = startAlpha;
    trailAlphaArr[idx] = startAlpha;
  }

  // =========================================================================
  // 3. POOLED SPARK & NITRO EXHAUST PARTICLES (InstancedMesh, 160 instances)
  // =========================================================================
  const MAX_SPARKS = 160;
  const sparkGeo = new THREE.BoxGeometry(0.000045, 0.000045, 0.00028);
  const sparkAlphaArr = new Float32Array(MAX_SPARKS);
  const sparkAlphaAttr = new THREE.InstancedBufferAttribute(sparkAlphaArr, 1);
  sparkAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('aInstanceAlpha', sparkAlphaAttr);

  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  sparkMat.onBeforeCompile = applyInstancedAlphaShader;
  sparkMat.customProgramCacheKey = () => 'vfx-instanced-alpha-v1';

  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  sparkMesh.name = 'VFXSparkAndFlamePool';
  rootGroup.add(sparkMesh);

  const sparkPosX = new Float32Array(MAX_SPARKS);
  const sparkPosY = new Float32Array(MAX_SPARKS);
  const sparkPosZ = new Float32Array(MAX_SPARKS);
  const sparkVelX = new Float32Array(MAX_SPARKS);
  const sparkVelY = new Float32Array(MAX_SPARKS);
  const sparkVelZ = new Float32Array(MAX_SPARKS);
  const sparkAge = new Float32Array(MAX_SPARKS);
  const sparkMaxAge = new Float32Array(MAX_SPARKS);
  const sparkFloorY = new Float32Array(MAX_SPARKS);
  const sparkScale = new Float32Array(MAX_SPARKS);
  const sparkGravity = new Float32Array(MAX_SPARKS);
  let sparkCursor = 0;

  for (let i = 0; i < MAX_SPARKS; i++) {
    sparkAge[i] = 999.0;
    sparkMaxAge[i] = 0.3;
    sparkAlphaArr[i] = 0.0;
    _color.setHex(0xffaa00);
    sparkMesh.setColorAt(i, _color);
    _dummy.position.set(0, -20, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    sparkMesh.setMatrixAt(i, _dummy.matrix);
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  sparkAlphaAttr.needsUpdate = true;

  // =========================================================================
  // 3B. POOLED 3D FLYING WRECK DEBRIS SHRAPNEL (InstancedMesh, 96 shards, 1 draw call)
  // =========================================================================
  const MAX_DEBRIS = 96;
  const debrisGeo = new THREE.BoxGeometry(0.00055, 0.00022, 0.00095);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.72,
  });
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.frustumCulled = false;
  debrisMesh.name = 'VFXWreckDebrisPool';
  rootGroup.add(debrisMesh);

  const debrisPosX = new Float32Array(MAX_DEBRIS);
  const debrisPosY = new Float32Array(MAX_DEBRIS);
  const debrisPosZ = new Float32Array(MAX_DEBRIS);
  const debrisVelX = new Float32Array(MAX_DEBRIS);
  const debrisVelY = new Float32Array(MAX_DEBRIS);
  const debrisVelZ = new Float32Array(MAX_DEBRIS);
  const debrisRotX = new Float32Array(MAX_DEBRIS);
  const debrisRotY = new Float32Array(MAX_DEBRIS);
  const debrisRotZ = new Float32Array(MAX_DEBRIS);
  const debrisAngX = new Float32Array(MAX_DEBRIS);
  const debrisAngY = new Float32Array(MAX_DEBRIS);
  const debrisAngZ = new Float32Array(MAX_DEBRIS);
  const debrisAge = new Float32Array(MAX_DEBRIS);
  const debrisMaxAge = new Float32Array(MAX_DEBRIS);
  const debrisFloorY = new Float32Array(MAX_DEBRIS);
  const debrisScale = new Float32Array(MAX_DEBRIS);
  const debrisActive = new Uint8Array(MAX_DEBRIS);
  let debrisCursor = 0;

  for (let i = 0; i < MAX_DEBRIS; i++) {
    debrisAge[i] = 999.0;
    debrisMaxAge[i] = 1.0;
    debrisActive[i] = 0;
    _color.setHex(0x1f2937);
    debrisMesh.setColorAt(i, _color);
    _dummy.position.set(0, -20, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    debrisMesh.setMatrixAt(i, _dummy.matrix);
  }
  debrisMesh.instanceMatrix.needsUpdate = true;
  if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;

  /**
   * Spawn a visceral burst of 3D tumbling car body panels, carbon-fiber shards & hot metal debris
   * during Asphalt 8 Knockdowns and High-Speed Guardrail Wrecks.
   */
  function spawnWreckDebris(originPos, impulseDir, carColorHex = '#ef4444', count = 24) {
    if (!originPos) return;
    const nVec = impulseDir || _up;
    const burstCount = Math.max(6, Math.min(36, Math.round(count * particleBudgetScale)));

    for (let i = 0; i < burstCount; i++) {
      const idx = debrisCursor;
      debrisCursor = (debrisCursor + 1) % MAX_DEBRIS;

      debrisPosX[idx] = originPos.x + (Math.random() - 0.5) * 0.0024;
      debrisPosY[idx] = originPos.y + 0.0006 + Math.random() * 0.0016;
      debrisPosZ[idx] = originPos.z + (Math.random() - 0.5) * 0.0024;

      const ang = Math.random() * Math.PI * 2.0;
      const outSpeed = 0.028 + Math.random() * 0.058;
      debrisVelX[idx] = Math.cos(ang) * outSpeed + nVec.x * 0.025;
      debrisVelY[idx] = 0.036 + Math.random() * 0.055;
      debrisVelZ[idx] = Math.sin(ang) * outSpeed + nVec.z * 0.025;

      debrisRotX[idx] = Math.random() * Math.PI * 2.0;
      debrisRotY[idx] = Math.random() * Math.PI * 2.0;
      debrisRotZ[idx] = Math.random() * Math.PI * 2.0;
      debrisAngX[idx] = (Math.random() - 0.5) * 26.0;
      debrisAngY[idx] = (Math.random() - 0.5) * 26.0;
      debrisAngZ[idx] = (Math.random() - 0.5) * 26.0;

      debrisAge[idx] = 0.0;
      debrisMaxAge[idx] = 0.72 + Math.random() * 0.58;
      debrisFloorY[idx] = originPos.y + 0.00015;
      debrisScale[idx] = 0.62 + Math.random() * 1.15;
      debrisActive[idx] = 1;

      const pick = Math.random();
      if (pick < 0.44) {
        _color.set(carColorHex || '#ef4444'); // painted chassis shard
      } else if (pick < 0.78) {
        _color.setHex(0x181c26); // carbon fiber / bumper piece
      } else {
        _color.setHex(0xcbd5e1); // metallic chrome / shattered glass sliver
      }
      debrisMesh.setColorAt(idx, _color);
    }
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Spawn a burst of bright orange/yellow collision sparks at `contactPos`.
   */
  function spawnCollisionSparks(contactPos, contactNormal, count = 14, intensity = 1.0) {
    if (!contactPos) return;
    const nVec = contactNormal || _up;
    const rawCount = Math.min(18, Math.max(6, Math.round(count * 0.55)));
    const burstCount = Math.max(2, Math.round(rawCount * particleBudgetScale));
    const speedMag = 0.085 + 0.095 * THREE.MathUtils.clamp(intensity, 0.3, 1.3);

    for (let i = 0; i < burstCount; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;

      sparkPosX[idx] = contactPos.x + (Math.random() - 0.5) * 0.0009;
      sparkPosY[idx] = contactPos.y + Math.random() * 0.0005;
      sparkPosZ[idx] = contactPos.z + (Math.random() - 0.5) * 0.0009;

      const spreadX = (Math.random() - 0.5) * 1.6;
      const spreadY = 0.25 + Math.random() * 0.85;
      const spreadZ = (Math.random() - 0.5) * 1.6;
      _v0
        .set(
          nVec.x * 0.8 + spreadX,
          Math.abs(nVec.y) * 0.35 + spreadY,
          nVec.z * 0.8 + spreadZ
        )
        .normalize()
        .multiplyScalar(speedMag * (0.55 + Math.random() * 0.75));

      sparkVelX[idx] = _v0.x;
      sparkVelY[idx] = _v0.y;
      sparkVelZ[idx] = _v0.z;
      sparkAge[idx] = 0.0;
      sparkMaxAge[idx] = 0.16 + Math.random() * 0.16;
      sparkFloorY[idx] = contactPos.y - 0.0008;
      sparkScale[idx] = 0.45 + Math.random() * 0.45;
      sparkGravity[idx] = 0.68;
      sparkAlphaArr[idx] = 1.0;

      // Bright orange / gold / white-hot spark palette
      const rPick = Math.random();
      if (rPick < 0.35) {
        _color.setRGB(1.4, 1.15, 0.45); // hot yellow-white
      } else if (rPick < 0.75) {
        _color.setRGB(1.45, 0.68, 0.08); // electric orange
      } else {
        _color.setRGB(1.35, 0.35, 0.04); // fiery amber-red
      }
      sparkMesh.setColorAt(idx, _color);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Spawn a high-arcing celebratory fountain of Gold, Cyan, Magenta & Emerald sparks
   * around the winning car and finish gantry during the Victory Finish & Podium screen.
   */
  function spawnVictoryCelebrationBurst(originPos, upNormal, count = 42) {
    if (!originPos) return;
    const nVec = upNormal || _up;
    const burstCount = Math.min(64, Math.max(12, count));

    for (let i = 0; i < burstCount; i++) {
      const idx = sparkCursor;
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;

      const ringAngle = (i / burstCount) * Math.PI * 2.0 + Math.random() * 0.4;
      const ringRadius = 0.0022 + Math.random() * 0.0055;
      sparkPosX[idx] = originPos.x + Math.cos(ringAngle) * ringRadius;
      sparkPosY[idx] = originPos.y + 0.0012 + Math.random() * 0.0025;
      sparkPosZ[idx] = originPos.z + Math.sin(ringAngle) * ringRadius;

      const outSpeed = 0.045 + Math.random() * 0.095;
      const upSpeed = 0.14 + Math.random() * 0.18;
      sparkVelX[idx] = Math.cos(ringAngle) * outSpeed + nVec.x * upSpeed * 0.25;
      sparkVelY[idx] = Math.abs(nVec.y) * upSpeed;
      sparkVelZ[idx] = Math.sin(ringAngle) * outSpeed + nVec.z * upSpeed * 0.25;

      sparkAge[idx] = 0.0;
      sparkMaxAge[idx] = 0.48 + Math.random() * 0.38;
      sparkFloorY[idx] = originPos.y - 0.0008;
      sparkScale[idx] = 1.15 + Math.random() * 0.95;
      sparkGravity[idx] = 0.36;
      sparkAlphaArr[idx] = 1.0;

      const cPick = i % 4;
      if (cPick === 0) {
        _color.setRGB(1.6, 1.28, 0.22); // Championship Gold
      } else if (cPick === 1) {
        _color.setRGB(0.18, 1.38, 1.65); // Electric Cyan
      } else if (cPick === 2) {
        _color.setRGB(1.55, 0.32, 1.05); // Neon Magenta
      } else {
        _color.setRGB(0.25, 1.5, 0.72); // Podium Emerald
      }
      sparkMesh.setColorAt(idx, _color);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  }

  // Nitro exhaust uses volumetric blue/orange tailpipe flames on the car itself
  // (floating rectangular BoxGeometry speed strips removed for clean AAA visuals).


  /**
   * Advances all pooled VFX systems cleanly at 60-120 FPS (scaled by `dt`).
   */
  function update(dt, state, kartRoot, isRaceScreen = true, timeOfDay = 'day') {
    if (!isRaceScreen || !state || !kartRoot) {
      hasPrevSkid = false;
      hasPrevTrail = false;
      return;
    }

    const clampedDt = Math.min(Math.max(dt, 0.0), 0.05);
    const kScale = kartRoot.scale.x || 0.56;
    const speedMag = Math.abs(state.speed || 0);
    const speedNorm = THREE.MathUtils.clamp(speedMag / 0.185, 0.0, 1.3);
    const isAirborne = (state.hopHeight || 0) > 0.0005;

    // Match asphalt smoke & dirt-shoulder golden-brown dust to active time-of-day lighting
    let targetLight = 1.0;
    if (timeOfDay === 'night') {
      targetLight = 0.42;
      _targetSmokeColor.setHex(0xb8c4d6);
      _targetSmokeShadow.setHex(0x505a6b);
      _targetDustColor.setHex(0xa87d48);
      _targetDustShadow.setHex(0x5c3f1f);
    } else if (timeOfDay === 'sunset') {
      targetLight = 0.84;
      _targetSmokeColor.setHex(0xf6dfd0);
      _targetSmokeShadow.setHex(0x9e8478);
      _targetDustColor.setHex(0xe8a454);
      _targetDustShadow.setHex(0x965726);
    } else if (timeOfDay === 'dawn') {
      targetLight = 0.78;
      _targetSmokeColor.setHex(0xece4ec);
      _targetSmokeShadow.setHex(0x8a879c);
      _targetDustColor.setHex(0xd6a063);
      _targetDustShadow.setHex(0x875c33);
    } else {
      targetLight = 1.0;
      _targetSmokeColor.setHex(0xf2f5f9);
      _targetSmokeShadow.setHex(0xa8b2bf);
      _targetDustColor.setHex(0xdfa85b);
      _targetDustShadow.setHex(0x8f602d);
    }
    const lightDamp = 1.0 - Math.exp(-5.0 * clampedDt);
    smokeUniforms.uLightFactor.value = THREE.MathUtils.lerp(
      smokeUniforms.uLightFactor.value,
      targetLight,
      lightDamp
    );
    smokeUniforms.uSmokeColor.value.lerp(_targetSmokeColor, lightDamp);
    smokeUniforms.uSmokeShadow.value.lerp(_targetSmokeShadow, lightDamp);
    smokeUniforms.uDustColor.value.lerp(_targetDustColor, lightDamp);
    smokeUniforms.uDustShadow.value.lerp(_targetDustShadow, lightDamp);

    // Align rear axle with true decoupled car body orientation (visualYaw = velocityHeading + driftAngle)
    const totalBodyYaw =
      state.visualYaw !== undefined
        ? state.visualYaw
        : (state.headingYaw || 0.0) + (state.driftAngle || 0.0);
    _bodyFwd.copy(state.tangent).applyAxisAngle(state.normal, totalBodyYaw).normalize();
    _bodyRight.crossVectors(_bodyFwd, state.normal).normalize();

    const absDriftSlip = Math.abs(state.driftAngle || 0.0);
    const isSharpBrakeSteer =
      Boolean(state.isBraking) &&
      Math.abs(state.steerSmooth || 0.0) > 0.24 &&
      speedMag > 0.032 &&
      !state.countdownLocked &&
      !isAirborne;
    const isDriftingActive =
      ((Boolean(state.isDrifting) && absDriftSlip > 0.10) || isSharpBrakeSteer) &&
      speedMag > 0.026 &&
      !state.countdownLocked &&
      !isAirborne;
    const isBrakingSmokeActive =
      Boolean(state.isBraking) &&
      speedMag > 0.042 &&
      !state.countdownLocked &&
      !isAirborne;
    const isSlippingOnAsphalt = isDriftingActive || isBrakingSmokeActive;

    const isOnDirtShoulder =
      Boolean(state.onDirtShoulder) &&
      speedMag > 0.022 &&
      !state.countdownLocked &&
      !isAirborne;
    const dirtSide = state.dirtShoulderSide || 0;
    const dirtIntensity = state.dirtShoulderIntensity || 0.0;
    const leftTireDustMix =
      isOnDirtShoulder && (dirtSide < 0 || dirtIntensity > 0.72) ? 1.0 : 0.0;
    const rightTireDustMix =
      isOnDirtShoulder && (dirtSide > 0 || dirtIntensity > 0.72) ? 1.0 : 0.0;

    // ---------------------------------------------------------------------
    // A. Compute Rear Tire Ground Contact Points & Stamp Skid Marks + Dual Smoke/Dust
    //    - Main asphalt road -> Crisp dark tire skid marks + billowing tire smoke (dustMix = 0.0)
    //    - 1.5m outer dirt shoulder -> Golden-brown dust cloud (dustMix = 1.0)
    // ---------------------------------------------------------------------
    if (isSlippingOnAsphalt) {
      // Exact rear tire contact patch coordinates on road surface
      const tireHalfW = 0.00405 * kScale;
      const rearWheelZ = 0.0066 * kScale;
      const tireRadiusY = 0.00012;

      _v0
        .copy(state.position)
        .addScaledVector(_bodyFwd, -rearWheelZ)
        .addScaledVector(state.normal, tireRadiusY);

      currLeftTirePos.copy(_v0).addScaledVector(_bodyRight, -tireHalfW);
      currRightTirePos.copy(_v0).addScaledVector(_bodyRight, tireHalfW);

      if (hasPrevSkid) {
        // Only lay heavy dark rubber on genuinely deep drifts (absDriftSlip > ~13 deg);
        // keep light/shallow drifts clean or barely scuffed, and keep light brake taps subtle.
        const heavyDriftNorm = THREE.MathUtils.clamp((absDriftSlip - 0.22) / 0.36, 0.0, 1.0);
        const heavyDriftCurve = heavyDriftNorm * heavyDriftNorm;
        const shouldStampDriftSkid = isDriftingActive && heavyDriftNorm > 0.08;
        const shouldStampHardBrakeSkid =
          !isDriftingActive && isBrakingSmokeActive && speedMag > 0.072;

        if (shouldStampDriftSkid || shouldStampHardBrakeSkid) {
          const skidPeak = shouldStampDriftSkid
            ? THREE.MathUtils.lerp(0.12, 0.84, heavyDriftCurve)
            : THREE.MathUtils.clamp((speedMag - 0.072) * 3.0, 0.10, 0.28);
          const skidWidth = kScale * (shouldStampDriftSkid
            ? THREE.MathUtils.lerp(0.86, 1.24, heavyDriftCurve)
            : 0.86);
          if (leftTireDustMix < 0.5) {
            stampSkidSegment(prevLeftTirePos, currLeftTirePos, state.normal, skidWidth, skidPeak);
          }
          if (rightTireDustMix < 0.5) {
            stampSkidSegment(prevRightTirePos, currRightTirePos, state.normal, skidWidth, skidPeak);
          }
        }
      }

      const lowSpeedMult = THREE.MathUtils.clamp(1.42 - speedNorm * 0.72, 0.52, 1.42);
      const emitInterval = isDriftingActive
        ? THREE.MathUtils.lerp(0.022, 0.012, THREE.MathUtils.clamp((lowSpeedMult - 0.52) / 0.90, 0.0, 1.0))
        : 0.036;
      smokeEmitAccum += clampedDt;
      if (smokeEmitAccum >= emitInterval) {
        smokeEmitAccum = 0;
        const carrySpeed = speedMag * 0.24;
        const rearPeel = 0.012 + speedMag * 0.032;
        const wakeVx = state.tangent.x * carrySpeed - _bodyFwd.x * rearPeel;
        const wakeVy = state.tangent.y * carrySpeed + (isDriftingActive ? 0.0038 : 0.0020);
        const wakeVz = state.tangent.z * carrySpeed - _bodyFwd.z * rearPeel;
        const driftSign = Math.sign(state.driftAngle || 0.0);
        const slideOut = isDriftingActive ? (0.015 + absDriftSlip * 0.032) : 0.004;
        const sideSprayX = _bodyRight.x * driftSign * slideOut;
        const sideSprayZ = _bodyRight.z * driftSign * slideOut;

        const basePeakAlpha = isDriftingActive
          ? THREE.MathUtils.clamp((0.36 + absDriftSlip * 0.48) * lowSpeedMult, 0.28, 0.64)
          : THREE.MathUtils.clamp(0.18 * lowSpeedMult, 0.11, 0.24);

        const subSteps = isDriftingActive && (lowSpeedMult > 0.75 || absDriftSlip > 0.35) ? 2 : 1;
        for (let step = 0; step < subSteps; step++) {
          const frac = hasPrevSkid ? (step + 1) / subSteps : 1.0;
          const layerScale = kScale * (isDriftingActive ? (0.92 + step * 0.20) * (0.88 + lowSpeedMult * 0.26) : 0.62);
          const layerAlpha = basePeakAlpha * (1.0 - step * 0.12);
          const backLag = (0.0008 + step * 0.0009) * kScale;
          const upLift = 0.00009 + step * 0.00009;
          const puffLife = isDriftingActive
            ? 1.38 + (lowSpeedMult * 0.38) + Math.random() * 0.24
            : 1.0 + Math.random() * 0.25;

          const lx = hasPrevSkid ? THREE.MathUtils.lerp(prevLeftTirePos.x, currLeftTirePos.x, frac) : currLeftTirePos.x;
          const ly = hasPrevSkid ? THREE.MathUtils.lerp(prevLeftTirePos.y, currLeftTirePos.y, frac) : currLeftTirePos.y;
          const lz = hasPrevSkid ? THREE.MathUtils.lerp(prevLeftTirePos.z, currLeftTirePos.z, frac) : currLeftTirePos.z;

          spawnSmokePuff(
            lx - _bodyFwd.x * backLag + (Math.random() - 0.5) * 0.00045,
            ly + upLift,
            lz - _bodyFwd.z * backLag + (Math.random() - 0.5) * 0.00045,
            wakeVx + sideSprayX - _bodyRight.x * (0.008 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006,
            wakeVy + (leftTireDustMix > 0.5 ? 0.0022 : 0.0) + Math.random() * 0.0024,
            wakeVz + sideSprayZ - _bodyRight.z * (0.008 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006,
            layerScale * (leftTireDustMix > 0.5 ? 1.24 : 1.0),
            leftTireDustMix > 0.5 ? Math.min(0.58, layerAlpha * 1.25) : layerAlpha,
            puffLife,
            leftTireDustMix
          );

          const rx = hasPrevSkid ? THREE.MathUtils.lerp(prevRightTirePos.x, currRightTirePos.x, frac) : currRightTirePos.x;
          const ry = hasPrevSkid ? THREE.MathUtils.lerp(prevRightTirePos.y, currRightTirePos.y, frac) : currRightTirePos.y;
          const rz = hasPrevSkid ? THREE.MathUtils.lerp(prevRightTirePos.z, currRightTirePos.z, frac) : currRightTirePos.z;

          spawnSmokePuff(
            rx - _bodyFwd.x * backLag + (Math.random() - 0.5) * 0.00045,
            ry + upLift,
            rz - _bodyFwd.z * backLag + (Math.random() - 0.5) * 0.00045,
            wakeVx + sideSprayX + _bodyRight.x * (0.008 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006,
            wakeVy + (rightTireDustMix > 0.5 ? 0.0022 : 0.0) + Math.random() * 0.0024,
            wakeVz + sideSprayZ + _bodyRight.z * (0.008 + Math.random() * 0.006) + (Math.random() - 0.5) * 0.006,
            layerScale * (rightTireDustMix > 0.5 ? 1.24 : 1.0),
            rightTireDustMix > 0.5 ? Math.min(0.58, layerAlpha * 1.25) : layerAlpha,
            puffLife,
            rightTireDustMix
          );
        }
      }
      prevLeftTirePos.copy(currLeftTirePos);
      prevRightTirePos.copy(currRightTirePos);
      hasPrevSkid = true;
    } else {
      hasPrevSkid = false;
      smokeEmitAccum = 0.04;

      // Rolling across the 1.5m outer dirt/gravel shoulder even without drifting kicks up golden-brown dust!
      if (isOnDirtShoulder) {
        const dustInterval = THREE.MathUtils.lerp(0.038, 0.016, THREE.MathUtils.clamp(speedNorm, 0.0, 1.0));
        dirtDustEmitAccum += clampedDt;
        if (dirtDustEmitAccum >= dustInterval) {
          dirtDustEmitAccum = 0.0;
          const tireHalfW = 0.00405 * kScale;
          const rearWheelZ = 0.0066 * kScale;
          _v0
            .copy(state.position)
            .addScaledVector(_bodyFwd, -rearWheelZ)
            .addScaledVector(state.normal, 0.00018);

          const carrySpeed = speedMag * 0.22;
          const peel = 0.008 + speedMag * 0.032;
          const dustScale = kScale * (0.85 + speedNorm * 0.35 + dirtIntensity * 0.25);
          const dustAlpha = THREE.MathUtils.clamp(0.32 + speedNorm * 0.18 + dirtIntensity * 0.12, 0.28, 0.56);
          const dustLife = 1.05 + Math.random() * 0.35;

          const sidesToEmit = dirtIntensity > 0.72 ? [-1, 1] : [dirtSide || 1];
          for (let sIdx = 0; sIdx < sidesToEmit.length; sIdx++) {
            const side = sidesToEmit[sIdx];
            _v1.copy(_v0).addScaledVector(_bodyRight, side * tireHalfW);
            spawnSmokePuff(
              _v1.x + (Math.random() - 0.5) * 0.0005,
              _v1.y + 0.00012,
              _v1.z + (Math.random() - 0.5) * 0.0005,
              state.tangent.x * carrySpeed - _bodyFwd.x * peel + _bodyRight.x * side * 0.010 + (Math.random() - 0.5) * 0.007,
              state.tangent.y * carrySpeed + 0.0042 + speedNorm * 0.0032 + Math.random() * 0.0025,
              state.tangent.z * carrySpeed - _bodyFwd.z * peel + _bodyRight.z * side * 0.010 + (Math.random() - 0.5) * 0.007,
              dustScale,
              dustAlpha,
              dustLife,
              1.0
            );
          }
        }
      } else {
        dirtDustEmitAccum = 0.03;
      }
    }

    // ---------------------------------------------------------------------
    // A2. World-Space Glowing Nitro / SHOCK Road Trail Streaks
    // ---------------------------------------------------------------------
    const isShockActive = (state.shockwaveTimer || 0) > 0.04;
    const isNitroTrailActive =
      ((state.boostActive || 0) > 0.04 || isShockActive) &&
      speedMag > 0.032 &&
      !state.countdownLocked &&
      !isAirborne;

    if (isNitroTrailActive) {
      const trailHalfW = 0.0026 * kScale;
      const rearTrailZ = 0.0086 * kScale;
      const roadLiftY = 0.00024;
      _v0
        .copy(state.position)
        .addScaledVector(_bodyFwd, -rearTrailZ)
        .addScaledVector(state.normal, roadLiftY);
      currLeftTrailPos.copy(_v0).addScaledVector(_bodyRight, -trailHalfW);
      currRightTrailPos.copy(_v0).addScaledVector(_bodyRight, trailHalfW);

      if (hasPrevTrail) {
        const wScale = kScale * (isShockActive ? 1.14 : 0.92);
        const startA = isShockActive ? 0.74 : 0.56;
        if (isShockActive) {
          // Max 4/4 Blue Nitro: Blazing electric sapphire + ice-cyan-white twin road trails
          stampRoadTrailSegment(prevLeftTrailPos, currLeftTrailPos, state.normal, wScale, 0.28, 1.35, 2.0, startA);
          stampRoadTrailSegment(prevRightTrailPos, currRightTrailPos, state.normal, wScale, 0.28, 1.35, 2.0, startA);
        } else {
          // Standard 1-3 Blue Nitro: Clean electric blue road trails behind twin tailpipes
          stampRoadTrailSegment(prevLeftTrailPos, currLeftTrailPos, state.normal, wScale, 0.12, 0.88, 1.75, startA);
          stampRoadTrailSegment(prevRightTrailPos, currRightTrailPos, state.normal, wScale, 0.12, 0.88, 1.75, startA);
        }
      }
      prevLeftTrailPos.copy(currLeftTrailPos);
      prevRightTrailPos.copy(currRightTrailPos);
      hasPrevTrail = true;
    } else {
      hasPrevTrail = false;
    }

    // ---------------------------------------------------------------------
    // B. Jump Landing Tire Dust Burst
    // ---------------------------------------------------------------------

    if ((state.landingCompression || 0) > 0.72) {
      const tireHalfW = 0.00405 * kScale;
      const rearWheelZ = 0.0062 * kScale;
      const carrySpeed = speedMag * 0.45;
      for (let side = -1; side <= 1; side += 2) {
        _v0
          .copy(state.position)
          .addScaledVector(state.tangent, -rearWheelZ)
          .addScaledVector(state.right, side * tireHalfW)
          .addScaledVector(state.normal, 0.00022);
        spawnSmokePuff(
          _v0.x,
          _v0.y,
          _v0.z,
          state.tangent.x * carrySpeed + state.right.x * side * 0.024 + (Math.random() - 0.5) * 0.008,
          state.tangent.y * carrySpeed + 0.0022 + Math.random() * 0.0025,
          state.tangent.z * carrySpeed + state.right.z * side * 0.024 + (Math.random() - 0.5) * 0.008,
          kScale * 0.78,
          0.38,
          0.46
        );
      }
    }

    // ---------------------------------------------------------------------
    // C. Step Pooled Volumetric Tire Smoke Clouds (GPU Points Shader)
    // ---------------------------------------------------------------------
    let anySmokeDirty = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const maxA = smokeMaxAge[i];
      if (smokeAge[i] < maxA) {
        anySmokeDirty = true;
        smokeAge[i] += clampedDt;
        const t = THREE.MathUtils.clamp(smokeAge[i] / maxA, 0.0, 1.0);

        smokePosX[i] += smokeVelX[i] * clampedDt;
        smokePosY[i] += smokeVelY[i] * clampedDt;
        smokePosZ[i] += smokeVelZ[i] * clampedDt;

        // Gentle aerodynamic drag + warm buoyant upward rise off road surface
        const damp = Math.exp(-1.85 * clampedDt);
        smokeVelX[i] *= damp;
        smokeVelY[i] = smokeVelY[i] * damp + 0.0026 * clampedDt;
        smokeVelZ[i] *= damp;

        // Smooth expansion from tight tire-contact puffs into soft larger billowing clouds over 1-2s
        const scaleNow = smokeStartScale[i] * (0.68 + Math.pow(t, 0.72) * 1.55);
        const fadeIn = Math.min(1.0, 0.45 + t * 7.5);
        const fadeOut = Math.pow(1.0 - t, 1.35);
        smokeAlphaArr[i] = smokePeakAlpha[i] * fadeIn * fadeOut;
        smokeSizeArr[i] = scaleNow;
        smokeAgeNormArr[i] = t;
        smokePosArr[i * 3 + 0] = smokePosX[i];
        smokePosArr[i * 3 + 1] = smokePosY[i];
        smokePosArr[i * 3 + 2] = smokePosZ[i];
      } else if (smokeAlphaArr[i] > 0.0) {
        anySmokeDirty = true;
        smokeAlphaArr[i] = 0.0;
        smokeSizeArr[i] = 0.0;
        smokeAgeNormArr[i] = 1.0;
        smokePosArr[i * 3 + 1] = -20.0;
      }
    }
    if (anySmokeDirty) {
      smokeUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2.0);
      smokePosAttr.needsUpdate = true;
      smokeAlphaAttr.needsUpdate = true;
      smokeSizeAttr.needsUpdate = true;
      smokePhaseAttr.needsUpdate = true;
      smokeAgeNormAttr.needsUpdate = true;
      smokeDustMixAttr.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // D. Fade Aged Skid Marks smoothly in the Fixed Ring Buffer
    // ---------------------------------------------------------------------
    let anySkidDirty = hasPrevSkid;
    for (let i = 0; i < MAX_SKIDS; i++) {
      if (skidActive[i]) {
        anySkidDirty = true;
        skidAge[i] += clampedDt;
        if (skidAge[i] >= SKID_MAX_LIFETIME) {
          skidActive[i] = 0;
          skidAlphaArr[i] = 0.0;
          _dummy.position.set(0, -20, 0);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          skidMesh.setMatrixAt(i, _dummy.matrix);
        } else {
          const lifeFrac = skidAge[i] / SKID_MAX_LIFETIME;
          // Hold crisp dark rubber tread for first 60% of life, then fade smoothly to 0
          const fade = lifeFrac < 0.60 ? 1.0 : 1.0 - (lifeFrac - 0.60) / 0.40;
          skidAlphaArr[i] = (skidPeakAlpha[i] || 0.80) * fade;
        }
      }
    }
    if (anySkidDirty) {
      skidMesh.instanceMatrix.needsUpdate = true;
      skidAlphaAttr.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // D2. Fade Glowing Nitro Road Trail Segments Smoothly
    // ---------------------------------------------------------------------
    let anyTrailDirty = hasPrevTrail;
    for (let i = 0; i < MAX_TRAILS; i++) {
      if (trailActive[i]) {
        anyTrailDirty = true;
        trailAge[i] += clampedDt;
        if (trailAge[i] >= TRAIL_MAX_LIFETIME) {
          trailActive[i] = 0;
          trailAlphaArr[i] = 0.0;
          _dummy.position.set(0, -20, 0);
          _dummy.scale.setScalar(0.0001);
          _dummy.updateMatrix();
          trailMesh.setMatrixAt(i, _dummy.matrix);
        } else {
          const lifeFrac = trailAge[i] / TRAIL_MAX_LIFETIME;
          const fade = Math.pow(1.0 - lifeFrac, 1.45);
          trailAlphaArr[i] = trailInitAlpha[i] * fade;
        }
      }
    }
    if (anyTrailDirty) {
      trailMesh.instanceMatrix.needsUpdate = true;
      if (trailMesh.instanceColor) trailMesh.instanceColor.needsUpdate = true;
      trailAlphaAttr.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // E. Step Pooled Collision & Nitro Exhaust Sparks
    // ---------------------------------------------------------------------
    let anySparkDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const maxA = sparkMaxAge[i];
      if (sparkAge[i] < maxA) {
        anySparkDirty = true;
        sparkAge[i] += clampedDt;
        const t = THREE.MathUtils.clamp(sparkAge[i] / maxA, 0.0, 1.0);

        sparkPosX[i] += sparkVelX[i] * clampedDt;
        sparkPosY[i] += sparkVelY[i] * clampedDt;
        sparkPosZ[i] += sparkVelZ[i] * clampedDt;

        sparkVelY[i] -= sparkGravity[i] * clampedDt;
        if (sparkPosY[i] < sparkFloorY[i] && sparkVelY[i] < 0) {
          sparkPosY[i] = sparkFloorY[i];
          sparkVelY[i] = -sparkVelY[i] * 0.42;
          sparkVelX[i] *= 0.78;
          sparkVelZ[i] *= 0.78;
        }

        const drag = Math.exp(-2.8 * clampedDt);
        sparkVelX[i] *= drag;
        sparkVelZ[i] *= drag;

        sparkAlphaArr[i] = 1.0 - t * t;

        _v0.set(sparkVelX[i], sparkVelY[i], sparkVelZ[i]);
        const speedLen = _v0.length();
        _dummy.position.set(sparkPosX[i], sparkPosY[i], sparkPosZ[i]);
        if (speedLen > 1e-4) {
          _v0.divideScalar(speedLen);
          _quat.setFromUnitVectors(_v1.set(0, 0, 1), _v0);
          _dummy.quaternion.copy(_quat);
        }
        const stretchZ = THREE.MathUtils.clamp(speedLen * 5.2, 0.55, 1.45);
        const s = sparkScale[i] * (1.0 - t * 0.45);
        _dummy.scale.set(s, s, s * stretchZ);
        _dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, _dummy.matrix);
      } else if (sparkAlphaArr[i] > 0.0) {
        anySparkDirty = true;
        sparkAlphaArr[i] = 0.0;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, _dummy.matrix);
      }
    }
    if (anySparkDirty) {
      sparkMesh.instanceMatrix.needsUpdate = true;
      sparkAlphaAttr.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // E2. Step Pooled 3D Flying Wreck Debris Shrapnel
    // ---------------------------------------------------------------------
    let anyDebrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (!debrisActive[i]) continue;
      anyDebrisDirty = true;
      debrisAge[i] += clampedDt;
      if (debrisAge[i] >= debrisMaxAge[i]) {
        debrisActive[i] = 0;
        _dummy.position.set(0, -20, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        debrisMesh.setMatrixAt(i, _dummy.matrix);
      } else {
        const lifeT = THREE.MathUtils.clamp(debrisAge[i] / debrisMaxAge[i], 0.0, 1.0);
        debrisPosX[i] += debrisVelX[i] * clampedDt;
        debrisPosY[i] += debrisVelY[i] * clampedDt;
        debrisPosZ[i] += debrisVelZ[i] * clampedDt;

        debrisVelY[i] -= 0.24 * clampedDt;
        if (debrisPosY[i] < debrisFloorY[i] && debrisVelY[i] < 0) {
          debrisPosY[i] = debrisFloorY[i];
          debrisVelY[i] = -debrisVelY[i] * 0.46;
          debrisVelX[i] *= 0.74;
          debrisVelZ[i] *= 0.74;
          debrisAngX[i] *= 0.72;
          debrisAngY[i] *= 0.72;
          debrisAngZ[i] *= 0.72;
        }

        const drag = Math.exp(-1.1 * clampedDt);
        debrisVelX[i] *= drag;
        debrisVelZ[i] *= drag;

        debrisRotX[i] += debrisAngX[i] * clampedDt;
        debrisRotY[i] += debrisAngY[i] * clampedDt;
        debrisRotZ[i] += debrisAngZ[i] * clampedDt;

        const shrink = lifeT > 0.72 ? 1.0 - (lifeT - 0.72) / 0.28 : 1.0;
        const sc = Math.max(0.0001, debrisScale[i] * shrink);
        _dummy.position.set(debrisPosX[i], debrisPosY[i], debrisPosZ[i]);
        _dummy.rotation.set(debrisRotX[i], debrisRotY[i], debrisRotZ[i]);
        _dummy.scale.set(sc, sc * 0.85, sc * 1.15);
        _dummy.updateMatrix();
        debrisMesh.setMatrixAt(i, _dummy.matrix);
      }
    }
    if (anyDebrisDirty) {
      debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // ---------------------------------------------------------------------
    // F. Step Max 4/4 Blue Nitro Sonic Boom Ring
    // ---------------------------------------------------------------------
    if (sonicBoomActive) {
      sonicBoomAge += clampedDt;
      const u = THREE.MathUtils.clamp(sonicBoomAge / SONIC_BOOM_DUR, 0.0, 1.0);
      if (u >= 1.0) {
        sonicBoomActive = false;
        sonicBoomGroup.visible = false;
        sonicRingMat.opacity = 0.0;
        sonicHaloMat.opacity = 0.0;
      } else {
        const easeOut = 1.0 - Math.pow(1.0 - u, 3.0);
        const ringScale = 1.0 + easeOut * 6.4;
        sonicBoomGroup.scale.set(ringScale, ringScale, 1.0 + easeOut * 1.2);
        const fade = Math.pow(1.0 - u, 1.55);
        sonicRingMat.opacity = 0.84 * fade;
        sonicHaloMat.opacity = 0.52 * fade;
      }
    }
  }

  let rainSprayAccum = 0.0;
  const _sprayRight = new THREE.Vector3();
  const _sprayBack = new THREE.Vector3();

  /**
   * Emits crisp white water-spray mist plumes behind both player and AI rival rear wheels
   * when Drizzle/Rain weather is active. Reuses the zero-GC pooled smoke instances.
   */
  function emitRainSpray(dt, state, rivals, kScale = 0.49, rainWeight = 0.0) {
    if (!rootGroup.visible || rainWeight < 0.16 || !state) return;
    const clampedDt = Math.min(dt, 0.05);
    rainSprayAccum += clampedDt;
    if (rainSprayAccum < 0.036) return;
    rainSprayAccum = 0.0;

    // 1. Player rear wheels water spray
    const playerSpeed = Math.abs(state.speed || 0.0);
    if (playerSpeed > 0.025 && (state.hopHeight || 0.0) < 0.0012 && !state.countdownLocked) {
      const tireHalfW = 0.0029 * kScale;
      const rearDist = 0.0044 * kScale;
      const sprayScale = kScale * THREE.MathUtils.clamp(0.45 + playerSpeed * 3.6, 0.5, 1.05) * rainWeight;
      for (let side = -1; side <= 1; side += 2) {
        _v0
          .copy(state.position)
          .addScaledVector(state.right, side * tireHalfW)
          .addScaledVector(state.tangent, -rearDist)
          .addScaledVector(state.normal, 0.00055);
        spawnSmokePuff(
          _v0.x,
          _v0.y,
          _v0.z,
          -state.tangent.x * playerSpeed * 0.22 + state.right.x * side * 0.009 + (Math.random() - 0.5) * 0.006,
          0.011 + playerSpeed * 0.045 + Math.random() * 0.005,
          -state.tangent.z * playerSpeed * 0.22 + state.right.z * side * 0.009 + (Math.random() - 0.5) * 0.006,
          sprayScale
        );
      }
    }

    // 2. Active AI rival rear wheels water spray
    if (Array.isArray(rivals)) {
      for (let i = 0; i < rivals.length; i++) {
        const r = rivals[i];
        if (!r || r.eliminated || !r.mesh || !r.mesh.visible) continue;
        const rSpeed = Math.abs(r.speed || 0.0);
        if (rSpeed < 0.03 || (r.hopHeight || 0.0) > 0.0012) continue;

        // Extract rival backward & right directions from its quaternion without allocations
        _sprayBack.set(0, 0, -1).applyQuaternion(r.mesh.quaternion);
        _sprayRight.set(1, 0, 0).applyQuaternion(r.mesh.quaternion);
        const rScale = 0.44 * rainWeight;
        for (let side = -1; side <= 1; side += 2) {
          _v0
            .copy(r.position)
            .addScaledVector(_sprayRight, side * 0.0016)
            .addScaledVector(_sprayBack, 0.0024);
          _v0.y += 0.00055;
          spawnSmokePuff(
            _v0.x,
            _v0.y,
            _v0.z,
            _sprayBack.x * rSpeed * 0.18 + _sprayRight.x * side * 0.007,
            0.010 + rSpeed * 0.035,
            _sprayBack.z * rSpeed * 0.18 + _sprayRight.z * side * 0.007,
            rScale
          );
        }
      }
    }
  }

  /**
   * Emits golden-brown dirt shoulder dust clouds, AI rival corner drift rear-tire smoke,
   * and thick wreck smoke + sparks during Heavy Takedowns and High-Speed Guardrail Slams
   * (reuses the single zero-GC GPU Points and InstancedMesh draw calls).
   */
  function emitRivalDirtDust(dt, rivals, playerState) {
    if (!rootGroup.visible || !Array.isArray(rivals)) return;
    if (playerState && playerState.countdownLocked) return;
    const clampedDt = Math.min(dt, 0.05);
    rivalDustEmitAccum += clampedDt;
    if (rivalDustEmitAccum < 0.042) return;
    rivalDustEmitAccum = 0.0;

    // Player High-Speed Guardrail Wreck: thick dark black/charcoal crash smoke clouds + tumbling sparks
    if (playerState && (playerState.wallWreckRealTimer || 0.0) > 0.04 && playerState.position) {
      for (let p = 0; p < 2; p++) {
        spawnSmokePuff(
          playerState.position.x + (Math.random() - 0.5) * 0.0028,
          playerState.position.y + 0.00055,
          playerState.position.z + (Math.random() - 0.5) * 0.0028,
          (Math.random() - 0.5) * 0.016,
          0.0085 + Math.random() * 0.0065,
          (Math.random() - 0.5) * 0.016,
          0.78 + Math.random() * 0.24,
          0.66,
          1.35,
          -1.0
        );
      }
    }

    for (let i = 0; i < rivals.length; i++) {
      const r = rivals[i];
      if (!r || r.eliminated || !r.mesh || !r.mesh.visible) continue;
      const rSpeed = Math.abs(r.speed || 0.0);

      _sprayBack.set(0, 0, -1).applyQuaternion(r.mesh.quaternion);
      _sprayRight.set(1, 0, 0).applyQuaternion(r.mesh.quaternion);

      // 1. Heavy Takedown ("Tehas-Nehas" Wreck): thick dark smoke clouds, metallic spark showers & asphalt bounce debris!
      if ((r.wreckTimer || 0.0) > 0.12) {
        _v0.copy(r.position).addScaledVector(_sprayBack, 0.0010);
        _v0.y += 0.00045;
        spawnSmokePuff(
          _v0.x + (Math.random() - 0.5) * 0.0024,
          _v0.y,
          _v0.z + (Math.random() - 0.5) * 0.0024,
          (Math.random() - 0.5) * 0.016,
          0.0088 + Math.random() * 0.0065,
          (Math.random() - 0.5) * 0.016,
          0.82,
          0.68,
          1.45,
          -1.0
        );
        if (r.justBouncedWreck) {
          r.justBouncedWreck = false;
          _v1.set(0, 1, 0);
          spawnCollisionSparks(_v0, _v1, 24, 1.2);
          spawnWreckDebris(_v0, _v1, r.color || '#ef4444', 12);
        } else if ((r.takedownSparkTimer || 0.0) > 0.0) {
          _v1.set(0, 1, 0);
          spawnCollisionSparks(_v0, _v1, 12, 0.96);
        }
        continue;
      }

      if (rSpeed < 0.025 || (r.hopHeight || 0.0) > 0.0008) continue;

      // 2. Real AI Corner Drifting: white/grey rear-tire smoke puffs from both rear wheels!
      if (r.isDrifting && Math.abs(r.driftAngle || 0.0) > 0.11) {
        const isDriftSpecialist = r.archetype === 'drifter';
        for (let sideSign = -1; sideSign <= 1; sideSign += 2) {
          _v0
            .copy(r.position)
            .addScaledVector(_sprayRight, sideSign * 0.00155)
            .addScaledVector(_sprayBack, 0.0026);
          _v0.y += 0.00024;
          spawnSmokePuff(
            _v0.x + (Math.random() - 0.5) * 0.0003,
            _v0.y,
            _v0.z + (Math.random() - 0.5) * 0.0003,
            _sprayBack.x * (0.009 + rSpeed * 0.22) + (Math.random() - 0.5) * 0.005,
            0.0042 + rSpeed * 0.020 + Math.random() * 0.002,
            _sprayBack.z * (0.009 + rSpeed * 0.22) + (Math.random() - 0.5) * 0.005,
            0.52,
            isDriftSpecialist ? 0.52 : 0.40,
            isDriftSpecialist ? 1.16 : 0.98,
            0.0
          );
        }
      }

      // 3. Outer 1.5m Dirt/Gravel Shoulder golden-brown dust clouds
      if (r.onDirtShoulder) {
        const side = r.dirtShoulderSide || 1;
        // Rival mesh local +X is LEFT (makeBasis(left, normal, tangent)), so outer side = -side * localX
        _v0
          .copy(r.position)
          .addScaledVector(_sprayRight, -side * 0.0018)
          .addScaledVector(_sprayBack, 0.0028);
        _v0.y += 0.00028;

        spawnSmokePuff(
          _v0.x + (Math.random() - 0.5) * 0.0004,
          _v0.y,
          _v0.z + (Math.random() - 0.5) * 0.0004,
          _sprayBack.x * (0.010 + rSpeed * 0.24) + (Math.random() - 0.5) * 0.006,
          0.0046 + rSpeed * 0.024 + Math.random() * 0.002,
          _sprayBack.z * (0.010 + rSpeed * 0.24) + (Math.random() - 0.5) * 0.006,
          0.56,
          0.44,
          1.05,
          1.0
        );
      }
    }
  }

  /**
   * Dramatic stunt/jump touchdown burst: 4-wheel dust plumes + crisp 4-wheel metallic spark shower!
   */
  function spawnLandingBurst(pos, normal, right, tangentOrScale = 0.49, maybeScale = 0.49) {
    if (!pos || !normal || !right) return;
    const hasTangent = tangentOrScale && typeof tangentOrScale === 'object' && 'x' in tangentOrScale;
    const tangent = hasTangent ? tangentOrScale : null;
    const kScale = hasTangent ? maybeScale : Number(tangentOrScale) || 0.49;

    const tireHalfW = 0.0036 * kScale;
    const wheelHalfL = 0.0056 * kScale;
    const axleSigns = tangent ? [-1, 1] : [0];
    for (let a = 0; a < axleSigns.length; a++) {
      const axle = axleSigns[a];
      for (let side = -1; side <= 1; side += 2) {
        _v0
          .copy(pos)
          .addScaledVector(right, side * tireHalfW)
          .addScaledVector(normal, 0.00055);
        if (tangent && axle !== 0) {
          _v0.addScaledVector(tangent, axle * wheelHalfL);
        }
        // Crisp 4-wheel spark shower from each wheel contact patch
        spawnCollisionSparks(_v0, normal, 9, 0.92);
        for (let p = 0; p < 2; p++) {
          spawnSmokePuff(
            _v0.x,
            _v0.y,
            _v0.z,
            right.x * side * (0.020 + p * 0.009) + (Math.random() - 0.5) * 0.014,
            0.010 + Math.random() * 0.011,
            right.z * side * (0.020 + p * 0.009) + (Math.random() - 0.5) * 0.014,
            kScale * 1.05
          );
        }
      }
    }
  }

  /**
   * Crisp 3D Nitro Bottle pickup particle burst (radial sparks + ionized vapor ring).
   */
  function spawnNitroPickupBurst(pos, normal) {
    if (!pos || !normal) return;
    _v0.copy(pos).addScaledVector(normal, 0.0016);
    spawnCollisionSparks(_v0, normal, 22, 0.88);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2.0;
      const vx = Math.cos(angle) * 0.018;
      const vz = Math.sin(angle) * 0.018;
      spawnSmokePuff(
        _v0.x,
        _v0.y,
        _v0.z,
        vx,
        0.010 + Math.random() * 0.008,
        vz,
        0.48,
        0.34,
        0.38,
        0.0
      );
    }
  }

  function reset() {
    hasPrevSkid = false;
    hasPrevTrail = false;
    smokeEmitAccum = 0;
    dirtDustEmitAccum = 0;
    rivalDustEmitAccum = 0;
    rainSprayAccum = 0;

    for (let i = 0; i < MAX_SMOKE; i++) {
      smokeAge[i] = 999.0;
      smokeAlphaArr[i] = 0.0;
      smokeSizeArr[i] = 0.0;
      smokeAgeNormArr[i] = 1.0;
      smokeDustMixArr[i] = 0.0;
      smokePosArr[i * 3 + 1] = -20.0;
    }
    smokePosAttr.needsUpdate = true;
    smokeAlphaAttr.needsUpdate = true;
    smokeSizeAttr.needsUpdate = true;
    smokeAgeNormAttr.needsUpdate = true;
    smokeDustMixAttr.needsUpdate = true;

    for (let i = 0; i < MAX_SKIDS; i++) {
      skidActive[i] = 0;
      skidAge[i] = SKID_MAX_LIFETIME + 1.0;
      skidAlphaArr[i] = 0.0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    skidMesh.instanceMatrix.needsUpdate = true;
    skidAlphaAttr.needsUpdate = true;

    for (let i = 0; i < MAX_TRAILS; i++) {
      trailActive[i] = 0;
      trailAge[i] = TRAIL_MAX_LIFETIME + 1.0;
      trailAlphaArr[i] = 0.0;
      trailInitAlpha[i] = 0.0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      trailMesh.setMatrixAt(i, _dummy.matrix);
    }
    trailMesh.instanceMatrix.needsUpdate = true;
    trailAlphaAttr.needsUpdate = true;

    for (let i = 0; i < MAX_SPARKS; i++) {
      sparkAge[i] = 999.0;
      sparkAlphaArr[i] = 0.0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;
    sparkAlphaAttr.needsUpdate = true;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      debrisActive[i] = 0;
      debrisAge[i] = 999.0;
      _dummy.position.set(0, -20, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, _dummy.matrix);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;

    sonicBoomActive = false;
    sonicBoomAge = 0.0;
    sonicBoomGroup.visible = false;
    sonicRingMat.opacity = 0.0;
    sonicHaloMat.opacity = 0.0;
  }

  function setVisible(vis) {
    rootGroup.visible = Boolean(vis);
  }

  function dispose() {
    scene.remove(rootGroup);
    sonicHaloTex.dispose();
    sonicRingGeo.dispose();
    sonicRingMat.dispose();
    sonicHaloGeo.dispose();
    sonicHaloMat.dispose();
    smokeCloudTex.dispose();
    smokeGeo.dispose();
    smokeMat.dispose();
    skidGeo.dispose();
    skidMat.dispose();
    trailStreakTex.dispose();
    trailGeo.dispose();
    trailMat.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
  }

  /**
   * Immediate thick dark charcoal/black impact smoke burst on Knockdowns & High-Speed Player Wrecks.
   */
  function spawnWreckSmokeBurst(pos, count = 10) {
    if (!pos) return;
    const total = Math.max(4, Math.round(count * particleBudgetScale));
    for (let i = 0; i < total; i++) {
      const ang = (i / total) * Math.PI * 2.0 + Math.random() * 0.5;
      const spd = 0.010 + Math.random() * 0.018;
      spawnSmokePuff(
        pos.x + (Math.random() - 0.5) * 0.0026,
        pos.y + 0.0006 + Math.random() * 0.0010,
        pos.z + (Math.random() - 0.5) * 0.0026,
        Math.cos(ang) * spd,
        0.009 + Math.random() * 0.008,
        Math.sin(ang) * spd,
        0.84 + Math.random() * 0.28,
        0.72,
        1.45,
        -1.0
      );
    }
  }

  /**
   * Fiery explosion burst when a car or rival detonates Explosive Red Fuel Barrels.
   * Reuses the existing spark, debris, and smoke pools for zero extra draw calls.
   */
  function spawnBarrelExplosion(pos) {
    if (!pos) return;
    const upDir = new THREE.Vector3(0, 1, 0);
    spawnCollisionSparks(pos, upDir, 44, 1.55);
    spawnWreckDebris(pos, upDir, '#ef4444', 28);
    spawnWreckDebris(pos, upDir, '#f97316', 18);
    spawnWreckSmokeBurst(pos, 16);
  }

  return {
    rootGroup,
    spawnCollisionSparks,
    spawnWreckDebris,
    spawnWreckSmokeBurst,
    spawnBarrelExplosion,
    spawnLandingBurst,
    spawnNitroPickupBurst,
    spawnSonicBoomRing,
    emitRainSpray,
    emitRivalDirtDust,
    setParticleQuality,
    update,
    reset,
    setVisible,
    dispose,
  };
}
