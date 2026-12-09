import * as THREE from 'three';
import { createCosmoCarInstance } from './CosmoCarLoader.js';
import { BODY_KITS, normalizeCarId } from '../types/game';
import {
  createUnderbodyNeonController,
  drawLicensePlateCanvas,
} from './CarCosmetics3D.js';

/**
 * Builds the 1:87 HO Micro-Coaster Racing Go-Kart (18mm x 12mm x 8mm)
 * with 4 steerable/spinning wheels, helmeted driver, steering wheel,
 * twin turbo exhaust flames, headlights, and a 120-particle drift spark emitter.
 */
export function buildMicroKart() {
  const kartRoot = new THREE.Group();
  kartRoot.name = 'Kart1to87Root';

  // Inner suspension/drift yaw-roll body group
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'KartChassisBody';
  kartRoot.add(chassisGroup);

  const redFairingMat = new THREE.MeshStandardMaterial({
    color: 0xff2b1e,
    roughness: 0.22,
    metalness: 0.35,
  });

  const whiteStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf7f9fc,
    roughness: 0.25,
    metalness: 0.1,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x181b22,
    roughness: 0.42,
    metalness: 0.45,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4f0,
    roughness: 0.15,
    metalness: 0.92,
  });

  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xffbb44,
    roughness: 0.25,
    metalness: 0.85,
  });

  const tireRubberMat = new THREE.MeshStandardMaterial({
    color: 0x121419,
    roughness: 0.82,
    metalness: 0.05,
  });

  // Soft pitch-black radial contact shadow directly under the car chassis & 4 tires
  // Parented to kartRoot (road-surface plane) with transparent: true, depthWrite: false, polygonOffset -2
  // so it stays 100% glued flat to the asphalt even when chassisGroup rolls, squats, or dives on springs.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  sCtx.clearRect(0, 0, 256, 256);

  // 1. Soft radial ambient-occlusion penumbra tightly fitted around the car chassis footprint
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.82, 1.08);
  const penumbraGrad = sCtx.createRadialGradient(0, 0, 12, 0, 0, 112);
  penumbraGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.96)');
  penumbraGrad.addColorStop(0.46, 'rgba(0, 0, 2, 0.84)');
  penumbraGrad.addColorStop(0.76, 'rgba(1, 1, 4, 0.38)');
  penumbraGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  sCtx.fillStyle = penumbraGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 112, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // 2. Pitch-black under-chassis floorpan, nose splitter & rear diffuser umbra core
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.58, 0.92);
  const coreGrad = sCtx.createRadialGradient(0, 0, 8, 0, 0, 96);
  coreGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.99)');
  coreGrad.addColorStop(0.64, 'rgba(0, 0, 2, 0.92)');
  coreGrad.addColorStop(0.88, 'rgba(0, 0, 3, 0.44)');
  coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  sCtx.fillStyle = coreGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 96, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // 3. Four pitch-black elliptical tire contact patch shadows at (±0.28, ±0.23) in UV space
  for (const [wx, wz] of [
    [-0.28, -0.22],
    [+0.28, -0.22],
    [-0.28, +0.23],
    [+0.28, +0.23],
  ]) {
    const cx = 128 + wx * 256;
    const cy = 128 + wz * 256;
    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.scale(0.82, 1.28);
    const wGrad = sCtx.createRadialGradient(0, 0, 4, 0, 0, 34);
    wGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.98)');
    wGrad.addColorStop(0.58, 'rgba(0, 0, 2, 0.78)');
    wGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    sCtx.fillStyle = wGrad;
    sCtx.beginPath();
    sCtx.arc(0, 0, 34, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.restore();
  }

  const kartShadowTex = new THREE.CanvasTexture(shadowCanvas);
  const kartShadowQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0158, 0.0236),
    new THREE.MeshBasicMaterial({
      map: kartShadowTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  kartShadowQuad.rotation.x = -Math.PI / 2;
  kartShadowQuad.position.set(0, 0.00008, -0.0001);
  kartShadowQuad.renderOrder = 1;
  kartShadowQuad.castShadow = false;
  kartShadowQuad.receiveShadow = false;
  kartRoot.add(kartShadowQuad);

  // Ground-Projected Soft-Edged Underbody Neon Glow (Visible in Garage Showroom & Race)
  const underbodyNeon = createUnderbodyNeonController();
  kartRoot.add(underbodyNeon.neonMesh);

  // Clean low-poly coupe placeholder (only visible if GLTF hasn't finished loading yet)
  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'PlaceholderCoupeFallback';
  placeholderGroup.visible = false;
  const placeholderBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.0088, 0.0036, 0.0195),
    redFairingMat
  );
  placeholderBody.position.set(0, 0.0028, 0);
  placeholderGroup.add(placeholderBody);
  chassisGroup.add(placeholderGroup);

  // Twin Rear Exhaust Pipes + Realistic Volumetric Mach-Diamond Afterburner Jet
  // Plumes (Zero FPS impact!)
  function createExhaustFlameMaterial(pipePhase) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0.0},
        uIntensity: {value: 1.0},
        uPhase: {value: pipePhase},
        uBoostMix: {value: 0.0},
        uShockwaveMix: {value: 0.0},
        uMaxUpgradeMix: {value: 0.0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPhase;
        varying float vPlumeU;
        varying float vRadialR;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          // Local coordinates: nozzle root embedded inside exhaust at z = 0, blazing jet extends backward to z = -0.0112
          float u = clamp(-position.z / 0.0112, 0.0, 1.0);
          vPlumeU = u;
          vRadialR = clamp(length(position.xy) / 0.00092, 0.0, 1.0);
          vLocalPos = position;

          // Tight high-velocity aerodynamic flutter (keeps flames sharp and sleek, never bending like rigid tentacles)
          float flutter = pow(u, 1.85) * 0.00018;
          vec3 displaced = position;
          displaced.x += sin(u * 24.0 - uTime * 72.0 + uPhase) * flutter;
          displaced.y += cos(u * 21.0 - uTime * 64.0 + uPhase * 1.7) * flutter * 0.75;

          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vViewPos = -mvPos.xyz;
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPhase;
        uniform float uBoostMix;
        uniform float uShockwaveMix;
        uniform float uMaxUpgradeMix;
        varying float vPlumeU;
        varying float vRadialR;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          float u = clamp(vPlumeU, 0.0, 1.0);

          vec3 viewDir = normalize(vViewPos);
          float ndotv = abs(dot(normalize(vViewNormal), viewDir));
          float viewWeight = 0.65 + 0.35 * sqrt(clamp(ndotv, 0.0, 1.0));
          float radialCore = exp(-vRadialR * vRadialR * (1.8 + u * 2.8));
          float radialMask = radialCore * viewWeight;

          // Fast scrolling supersonic plasma & jagged flame licks
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float turb1 = sin(u * 28.0 - uTime * 72.0 + angle * 2.0 + uPhase);
          float turb2 = cos(u * 44.0 - uTime * 96.0 - angle * 3.0 + uPhase * 1.3);
          float turb3 = sin(u * 62.0 - uTime * 118.0 + angle * 5.0 - uPhase * 0.7);
          float turbulence = 0.74 + 0.26 * (turb1 * 0.50 + turb2 * 0.32 + turb3 * 0.18);

          // Crisp supersonic Mach shock diamonds pulsing inside the jet core
          float machWave = max(0.0, cos(u * 20.0 - uTime * 46.0 + uPhase * 0.5));
          float machDiamond = pow(machWave, 3.6) * smoothstep(0.90, 0.02, u) * exp(-vRadialR * vRadialR * 4.2);

          // Solid blazing root right at exhaust exit (u=0), tapering sharply into jagged licking flame tips
          float tipLick = (turb1 * 0.14 + turb2 * 0.09 + turb3 * 0.06) * pow(u, 0.8);
          float tipCut = clamp(1.0 - u + tipLick, 0.0, 1.0);
          float axialEnv = (0.85 + 0.15 * smoothstep(0.0, 0.04, u)) * pow(tipCut, 1.15);

          // Pure Electric-Blue Nitro Exhaust Flame (Standard 1-3 Nitro -> Deep Cobalt/Electric Blue; Max 4/4 -> Blazing Cyan-White Plasma)
          vec3 whiteHot = vec3(1.85, 2.05, 2.25);
          vec3 nitroBlue = vec3(0.10, 1.38, 2.35);
          vec3 midBlue = vec3(0.06, 0.85, 2.15);
          vec3 deepCobaltTip = vec3(0.04, 0.36, 1.68);

          // Max 4/4 Nitro Overdrive: Intense luminous ice-cyan-white core with vivid electric blue sheath
          vec3 maxCore = vec3(1.55, 2.15, 2.55);
          vec3 maxMid = vec3(0.18, 1.52, 2.48);
          vec3 maxTip = vec3(0.06, 0.72, 2.20);

          vec3 innerJetCol = mix(nitroBlue, maxCore, max(uShockwaveMix, uMaxUpgradeMix * 0.35));
          vec3 midFlameCol = mix(midBlue, maxMid, max(uShockwaveMix, uMaxUpgradeMix * 0.35));
          vec3 tailTipCol = mix(deepCobaltTip, maxTip, max(uShockwaveMix, uMaxUpgradeMix * 0.35));

          vec3 baseCol = mix(innerJetCol, midFlameCol, smoothstep(0.18, 0.58, u));
          baseCol = mix(baseCol, tailTipCol, smoothstep(0.56, 0.94, u));

          float coreHotness = clamp(
            radialCore * (1.0 - u * 0.42) + machDiamond * 1.25 + smoothstep(0.20, 0.0, u) * 0.70,
            0.0,
            1.0
          );
          vec3 hotCoreCol = mix(whiteHot, mix(nitroBlue, whiteHot, 0.72), uBoostMix * 0.30);
          vec3 flameRgb = mix(baseCol, hotCoreCol, pow(coreHotness, 1.22));

          float alpha = clamp(axialEnv * radialMask * turbulence * uIntensity * 1.80, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(flameRgb * alpha * 1.58, alpha);
        }
      `,
    });
  }

  // Build sleek supersonic jet cone + 4 crossed axial flame fins (tucked deep inside tailpipes)
  function buildExhaustJetGeometry() {
    // 1. Sleek outer roaring flame sheath from z = 0 (r = 0.48mm) to z = -7.4mm (r = 0.05mm sharp tip)
    const outerCone =
        new THREE.CylinderGeometry(0.00048, 0.00005, 0.0074, 18, 12, true);
    outerCone.rotateX(Math.PI / 2);
    outerCone.translate(0, 0, -0.0037);

    // 2. Inner high-velocity supersonic Mach core tube from z = 0 (r = 0.28mm) to z = -5.8mm
    const innerCore =
        new THREE.CylinderGeometry(0.00028, 0.00004, 0.0058, 14, 10, true);
    innerCore.rotateX(Math.PI / 2);
    innerCore.translate(0, 0, -0.0029);

    // 3. Four crossed longitudinal flame fins (0, 45, 90, 135 deg)
    const makeFin = (rotZ) => {
      const fin = new THREE.PlaneGeometry(0.00105, 0.0072, 1, 10);
      fin.rotateX(Math.PI / 2);
      fin.rotateZ(rotZ);
      fin.translate(0, 0, -0.0036);
      return fin;
    };
    const finA = makeFin(0.0);
    const finB = makeFin(Math.PI * 0.25);
    const finC = makeFin(Math.PI * 0.50);
    const finD = makeFin(Math.PI * 0.75);

    return {outerCone, innerCore, finA, finB, finC, finD};
  }
  const sharedJetGeos = buildExhaustJetGeometry();

  const flameCones = [];
  const exhaustPipes = [];
  for (let i = 0; i < 2; i++) {
    const ex = i === 0 ? -0.00225 : 0.00225;
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00056, 0.00062, 0.0032, 16),
      chromeMat
    );
    pipe.rotation.x = Math.PI / 2 + 0.04;
    pipe.position.set(ex, 0.00064, -0.0094);
    chassisGroup.add(pipe);
    exhaustPipes.push(pipe);

    const plumeGroup = new THREE.Group();
    // Aligned with the lower rear diffuser exhaust tailpipes below the rear bumper & number plate
    plumeGroup.position.set(ex, 0.00064, -0.0101);
    plumeGroup.rotation.x = -0.035;
    plumeGroup.visible = false;

    const jetMat = createExhaustFlameMaterial(i * 2.15);
    for (const geo
             of [sharedJetGeos.outerCone,
                 sharedJetGeos.innerCore,
                 sharedJetGeos.finA,
                 sharedJetGeos.finB,
                 sharedJetGeos.finC,
                 sharedJetGeos.finD,
    ]) {
      const m = new THREE.Mesh(geo, jetMat);
      m.frustumCulled = false;
      plumeGroup.add(m);
    }

    plumeGroup.userData.jetMat = jetMat;
    plumeGroup.userData.pipeIndex = i;
    chassisGroup.add(plumeGroup);
    flameCones.push(plumeGroup);
  }

  let smoothFlameEnv = 0.0;
  let smoothFlameSpeedLen = 0.75;

  // -------------------------------------------------------------------------
  // 2. BRAKING TAILLIGHTS (EMISSIVE RED MESHES + HALO PLANES + REAR POINTLIGHT)
  // -------------------------------------------------------------------------
  const tailGlowCanvas = document.createElement('canvas');
  tailGlowCanvas.width = 128;
  tailGlowCanvas.height = 128;
  const tgCtx = tailGlowCanvas.getContext('2d');
  const tgGrad = tgCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  tgGrad.addColorStop(0.0, 'rgba(255, 16, 38, 0.95)');
  tgGrad.addColorStop(0.32, 'rgba(255, 0, 24, 0.65)');
  tgGrad.addColorStop(0.68, 'rgba(220, 0, 18, 0.24)');
  tgGrad.addColorStop(1.0, 'rgba(180, 0, 12, 0.0)');
  tgCtx.fillStyle = tgGrad;
  tgCtx.fillRect(0, 0, 128, 128);
  const tailGlowTex = new THREE.CanvasTexture(tailGlowCanvas);

  const tailGlowGeo = new THREE.PlaneGeometry(0.0026, 0.00095);
  const tailGlowMat = new THREE.MeshBasicMaterial({
    map: tailGlowTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const tailLampGeo = new THREE.BoxGeometry(0.0016, 0.00038, 0.00035);
  const tailLampMat = new THREE.MeshStandardMaterial({
    color: 0xff0a18,
    emissive: new THREE.Color(0xff0018),
    emissiveIntensity: 1.0,
    roughness: 0.12,
    metalness: 0.1,
    toneMapped: false,
  });

  const tailLightGlowPlanes = [];
  const tailLampMeshes = [];
  for (const tx of [-0.00335, 0.00335]) {
    const lampMesh = new THREE.Mesh(tailLampGeo, tailLampMat);
    lampMesh.position.set(tx, 0.00385, -0.00925);
    lampMesh.castShadow = false;
    lampMesh.receiveShadow = false;
    lampMesh.visible = false;
    chassisGroup.add(lampMesh);
    tailLampMeshes.push(lampMesh);

    const tailGlowPlane = new THREE.Mesh(tailGlowGeo, tailGlowMat);
    tailGlowPlane.position.set(tx, 0.00385, -0.00945);
    tailGlowPlane.rotation.y = Math.PI;
    tailGlowPlane.castShadow = false;
    tailGlowPlane.receiveShadow = false;
    chassisGroup.add(tailGlowPlane);
    tailLightGlowPlanes.push(tailGlowPlane);
  }

  // Subtle rear red PointLight with quadratic decay (no bright light blobs washing out the asphalt)
  const brakeTailLight = new THREE.PointLight(0xff1024, 0.0, 0.022, 2.0);
  brakeTailLight.position.set(0, 0.0032, -0.0108);
  chassisGroup.add(brakeTailLight);

  // Subtle warm ember light under rear exhaust when sparks emit (quadratic decay)
  const sparkFireLight = new THREE.PointLight(0xff6818, 0.0, 0.018, 2.0);
  sparkFireLight.position.set(0, 0.0028, -0.009);
  chassisGroup.add(sparkFireLight);

  let fireLightMultiplier = 0.06;
  let fireLightPreviewTimer = 0.0;
  function setFireLightMultiplier(val, triggerPreview = true) {
    fireLightMultiplier = Math.max(0.0, Number(val) || 0.0);
    if (triggerPreview) {
      fireLightPreviewTimer = 0.85;
    }
  }

  // Empty wheel arrays retained for compatibility if custom GLB attaches raw wheel nodes
  const frontPivots = [];
  const wheelMeshes = [];

  // -------------------------------------------------------------------------
  // 3. TWIN FORWARD-FACING 3D SPOTLIGHT HEADLIGHTS + SOFT VOLUMETRIC BEAMS
  //    Illuminates the wide asphalt & rolling hills during Dawn, Sunset & Night!
  // -------------------------------------------------------------------------
  const headlightLensGeo = new THREE.BoxGeometry(0.0016, 0.0006, 0.0004);
  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff5dd),
    emissiveIntensity: 2.2,
    roughness: 0.08,
    toneMapped: false,
  });

  // Soft volumetric headlight beam cone shader (zero hard edges, additive warm-white glow)
  const beamConeLength = 0.056;
  const beamConeGeo = new THREE.CylinderGeometry(0.0009, 0.0115, beamConeLength, 14, 1, true);
  beamConeGeo.rotateX(-Math.PI / 2);
  beamConeGeo.translate(0, 0, beamConeLength * 0.5);

  const headlightBeamMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0.0 },
      uColor: { value: new THREE.Color(0xfff1d6) },
    },
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 1 near car nose, 0 at far cone end
        float axial = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float edgeSoft = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 2.1);
        float alpha = clamp(axial * edgeSoft * uIntensity * 0.11, 0.0, 0.14);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor * (0.85 + 0.35 * vUv.y), alpha);
      }
    `,
  });

  const headlightSpotLights = [];
  const headlightBeamCones = [];
  const headlightLenses = [];
  let targetHeadlightLevel = 0.0;
  let currentHeadlightLevel = 0.0;

  for (const hx of [-0.0033, 0.0033]) {
    const lensMesh = new THREE.Mesh(headlightLensGeo, headlightLensMat);
    lensMesh.position.set(hx, 0.0028, 0.0098);
    lensMesh.castShadow = false;
    lensMesh.visible = false;
    chassisGroup.add(lensMesh);
    headlightLenses.push(lensMesh);

    const targetObj = new THREE.Object3D();
    // Aim gently down the road ahead so Night headlights illuminate the asphalt cleanly without a bright close blob
    targetObj.position.set(hx * 1.35, -0.0022, 0.22);
    chassisGroup.add(targetObj);

    const spot = new THREE.SpotLight(0xfff6e8, 0.0, 0.44, Math.PI * 0.24, 0.88, 1.45);
    spot.position.set(hx, 0.0044, 0.0096);
    spot.target = targetObj;
    spot.castShadow = false;
    spot.visible = false;
    chassisGroup.add(spot);
    headlightSpotLights.push(spot);

    const beamMesh = new THREE.Mesh(beamConeGeo, headlightBeamMat);
    beamMesh.position.set(hx * 0.95, 0.0031, 0.0096);
    beamMesh.rotation.x = 0.045;
    beamMesh.rotation.y = hx > 0 ? 0.030 : -0.030;
    beamMesh.visible = false;
    beamMesh.renderOrder = 3;
    chassisGroup.add(beamMesh);
    headlightBeamCones.push(beamMesh);
  }

  function applyHeadlightVisualState() {
    // Strictly Night-only subtle warm headlight beam so Day/Dawn/Dusk road & contact shadows stay razor-crisp
    const active = !isOnTurntable && !cockpitRoadOnly && currentHeadlightLevel > 0.02;
    const spotIntensity = active ? currentHeadlightLevel * 0.42 : 0.0;
    for (let i = 0; i < headlightSpotLights.length; i++) {
      const spot = headlightSpotLights[i];
      if (spot) {
        spot.visible = active;
        spot.intensity = spotIntensity;
      }
      const beam = headlightBeamCones[i];
      if (beam) {
        beam.visible = active;
      }
    }
    headlightBeamMat.uniforms.uIntensity.value = active ? currentHeadlightLevel : 0.0;
  }

  function setHeadlightIntensity(level01, snapImmediate = false) {
    targetHeadlightLevel = THREE.MathUtils.clamp(Number(level01) || 0.0, 0.0, 1.0);
    if (snapImmediate) {
      currentHeadlightLevel = targetHeadlightLevel;
      applyHeadlightVisualState();
    }
  }

  // -------------------------------------------------------------------------
  // 5. REALISTIC GLOWING FIRE SPARKS EMITTER (Zero Lines, Soft Radial Fire Glow!)
  // -------------------------------------------------------------------------
  const sparkCount = 160;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkColors = new Float32Array(sparkCount * 3);
  const sparkLifeAttr = new Float32Array(sparkCount); // 1.0 = fresh hot ember, 0.0 = expired
  const sparkSizes = new Float32Array(sparkCount);
  const sparkVelocities = [];
  const sparkAges = new Float32Array(sparkCount);
  const sparkMaxAges = new Float32Array(sparkCount);

  for (let i = 0; i < sparkCount; i++) {
    sparkPositions[i * 3 + 1] = -10; // hidden initially
    sparkVelocities.push(new THREE.Vector3());
    sparkAges[i] = 999;
    sparkMaxAges[i] = 0.30;
    sparkLifeAttr[i] = 0.0;
    sparkSizes[i] = 0.65 + Math.random() * 1.15;
    sparkColors[i * 3 + 0] = 1.0;
    sparkColors[i * 3 + 1] = 0.48;
    sparkColors[i * 3 + 2] = 0.08;
  }

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
  sparkGeo.setAttribute('aLife', new THREE.BufferAttribute(sparkLifeAttr, 1));
  sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkSizes, 1));

  const sparkMat = new THREE.ShaderMaterial({
    uniforms: {
      uSparkScale: {value: 0.58},
      tSceneDepth: {value: null},
      uNearClip: {value: 0.0015},
      uFarClip: {value: 12.0},
      uFocus: {value: 0.12},
      uAperture: {value: 0.0},
      uMaxBlur: {value: 0.0},
      uResolution: {value: new THREE.Vector2(1440, 900)},
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uSparkScale;
      uniform float uFocus;
      uniform float uAperture;
      uniform float uMaxBlur;
      uniform vec2 uResolution;
      attribute vec3 color;
      attribute float aLife;
      attribute float aSize;
      varying vec3 vColor;
      varying float vLife;
      varying float vViewZ;
      varying float vDofFactor;
      void main() {
        vColor = color;
        vLife = aLife;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewZ = mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;

        // Smooth ember size curve: blooms quickly then shrinks as the ember cools
        float lifeScale = smoothstep(0.0, 0.12, aLife) * (0.38 + 0.62 * pow(aLife, 0.7));
        float basePointSize = clamp((4.8 * uSparkScale * aSize * lifeScale) / max(0.05, -mvPosition.z), 0.0, 16.0);

        // Evaluate optical Depth of Field from the spark's OWN 3D view-space depth (mvPosition.z)
        // instead of the background wall behind it! Keep a generous 65mm in-focus sweet-spot around uFocus
        // so whenever the car is in focus, the entire trailing spark plume stays 100% tack-sharp.
        float rawFactor = uFocus + mvPosition.z;
        float deadzone = max(0.065, uFocus * 0.28);
        float absDiff = max(0.0, abs(rawFactor) - deadzone);
        float normScale = 1.0 / max(0.22, uFocus * 1.15);
        float cocUv = clamp(absDiff * (0.42 + 0.16 * normScale) * uAperture, 0.0, uMaxBlur);
        float cocPx = cocUv * uResolution.y * 0.50;
        vDofFactor = clamp(cocPx / max(1.0, basePointSize), 0.0, 4.0);

        gl_PointSize = aLife > 0.01 ? clamp(basePointSize + cocPx, 0.0, 26.0) : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      uniform sampler2D tSceneDepth;
      uniform float uNearClip;
      uniform float uFarClip;
      uniform vec2 uResolution;
      varying vec3 vColor;
      varying float vLife;
      varying float vViewZ;
      varying float vDofFactor;
      void main() {
        if (vLife <= 0.01) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        // Hardware depth occlusion against closer opaque 3D geometry (kart body, track, lamp column)
        vec2 screenUv = gl_FragCoord.xy / max(vec2(1.0), uResolution);
        float rawSceneDepth = texture2D(tSceneDepth, screenUv).x;
        float sceneViewZ = perspectiveDepthToViewZ(rawSceneDepth, uNearClip, uFarClip);
        if (sceneViewZ > vViewZ + 0.0015) discard;

        // Soft circular radial fire-ember profile:
        // When in focus (vDofFactor == 0.0), renders a razor-sharp incandescent core + tight ember glow.
        float blurLerp = clamp(vDofFactor * 0.35, 0.0, 1.0);
        float core = exp(-d * d * mix(34.0, 8.0, blurLerp));
        float midFire = exp(-d * d * mix(10.5, 4.5, blurLerp)) * smoothstep(0.5, 0.08, d);
        float outerHalo = pow(max(0.0, 1.0 - d * 2.0), mix(2.2, 1.3, blurLerp)) * 0.65;

        // Temperature color shift as the spark cools over its lifetime (white-yellow -> fiery orange -> deep ember red)
        vec3 deepEmber = vec3(0.92, 0.16, 0.02);
        vec3 midFlame = mix(deepEmber, vColor, clamp(vLife * 1.25, 0.0, 1.0));
        vec3 hotCenter = vec3(1.0, 0.96, 0.82);

        vec3 emberColor = mix(midFlame, hotCenter, clamp(core * 1.2, 0.0, 1.0));
        float energyNorm = 1.0 / (1.0 + vDofFactor * 0.85);
        // HDR intensity > 1.0 at center so UnrealBloomPass gives each spark a soft natural fire glow
        vec3 finalRgb = emberColor * (1.85 * core + 1.15 * midFire + 0.65 * outerHalo) * energyNorm;

        float alpha = clamp((core * 1.1 + midFire * 0.85 + outerHalo * 0.55) * vLife * energyNorm, 0.0, 1.0);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
  });

  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.name = 'KartDriftSparks';

  // -------------------------------------------------------------------------
  // 5B. 64-INSTANCE REAR-TIRE DRIFT SMOKE RING BUFFER (Zero-GC InstancedMesh)
  // -------------------------------------------------------------------------
  const smokeCount = 64;
  const smokeGeo = new THREE.IcosahedronGeometry(0.0014, 1);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const driftSmokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  driftSmokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  driftSmokeMesh.frustumCulled = false;
  driftSmokeMesh.name = 'KartDriftSmokeInstanced';

  const smokePositions = [];
  const smokeVelocities = [];
  const smokeAges = new Float32Array(smokeCount);
  const smokeMaxAges = new Float32Array(smokeCount);
  const _smokeDummy = new THREE.Object3D();
  let nextSmokeIdx = 0;
  let hadActiveSmoke = false;

  for (let i = 0; i < smokeCount; i++) {
    smokePositions.push(new THREE.Vector3(0, -10, 0));
    smokeVelocities.push(new THREE.Vector3());
    smokeAges[i] = 999;
    smokeMaxAges[i] = 0.42;
    _smokeDummy.position.set(0, -10, 0);
    _smokeDummy.scale.setScalar(0.0001);
    _smokeDummy.updateMatrix();
    driftSmokeMesh.setMatrixAt(i, _smokeDummy.matrix);
  }
  driftSmokeMesh.instanceMatrix.needsUpdate = true;

  let nextSparkIdx = 0;
  let hadActiveSparks = false;
  let brakeVisualLerp = 0.0;
  let smoothDriftYaw = 0.0;
  let smoothBodyRoll = 0.0;
  let smoothChassisPitch = 0.0;
  let smoothRotorHeat = 0.0;
  let smoothRotorChargeMix = 0.0;
  chassisGroup.rotation.order = 'YXZ';
  const _worldPos = new THREE.Vector3();
  const _backDir = new THREE.Vector3();
  const _spawnPos = new THREE.Vector3();

  // -------------------------------------------------------------------------
  // 5C. CLEAN AAA GHOST PHASE-IN & GROUND RIPPLE AUTO-RESPAWN EFFECT (Zero Box Wireframe!)
  // -------------------------------------------------------------------------
  const holoRespawnGroup = new THREE.Group();
  holoRespawnGroup.name = 'CleanRespawnPhaseGroup';
  holoRespawnGroup.visible = false;

  // Sleek soft under-car anchor halo flat on the asphalt
  const holoBaseRingGeo = new THREE.RingGeometry(0.0086, 0.0108, 36);
  holoBaseRingGeo.rotateX(-Math.PI / 2);
  const holoBaseRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const holoBaseRing = new THREE.Mesh(holoBaseRingGeo, holoBaseRingMat);
  holoBaseRing.position.set(0, 0.00042, 0);
  holoRespawnGroup.add(holoBaseRing);

  // Expanding outer energy wave ring flat on the road (smooth concentric respawn pulse)
  const holoScanRingGeo = new THREE.RingGeometry(0.0096, 0.0110, 40);
  holoScanRingGeo.rotateX(-Math.PI / 2);
  const holoScanRingMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const holoScanRing = new THREE.Mesh(holoScanRingGeo, holoScanRingMat);
  holoScanRing.position.set(0, 0.00048, 0);
  holoRespawnGroup.add(holoScanRing);
  chassisGroup.add(holoRespawnGroup);

  const _holoCyanColor = new THREE.Color(0x38bdf8);
  const _holoScratchColor = new THREE.Color();
  const holoModifiedMats = new Set();
  let holoActivePrev = false;

  function setHologramRespawnIntensity(intensity = 0.0, tSec = 0.0) {
    const active = intensity > 0.01 && !cockpitRoadOnly;
    holoRespawnGroup.visible = active;
    if (active) {
      const clampedInt = Math.min(1.0, intensity);
      // Smooth, refined breathing pulse (no harsh epileptic flicker, zero wireframe box)
      const breathWave = 0.5 + 0.5 * Math.sin(tSec * 14.0);
      const ghostAlpha = THREE.MathUtils.lerp(0.84, 0.44 + 0.24 * breathWave, clampedInt);

      // Subtle anchor halo beneath car
      holoBaseRing.scale.setScalar(0.96 + 0.06 * breathWave);
      holoBaseRingMat.opacity = clampedInt * (0.28 + 0.28 * breathWave);

      // Smoothly expanding flat ground ripple ring
      const ripplePhase = (tSec * 1.85) % 1.0;
      const rippleScale = 0.92 + ripplePhase * 0.78;
      holoScanRing.position.y = 0.00048;
      holoScanRing.scale.setScalar(rippleScale);
      holoScanRingMat.opacity = clampedInt * Math.pow(1.0 - ripplePhase, 1.5) * 0.72;

      const sheenMix = 0.24 * clampedInt * (0.65 + 0.35 * breathWave);

      chassisGroup.traverse((child) => {
        if (!child.isMesh || child === holoBaseRing || child === holoScanRing) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m) continue;
          if (!m.userData._holoSaved) {
            m.userData._holoSaved = true;
            m.userData._holoOrigTransparent = Boolean(m.transparent);
            m.userData._holoOrigOpacity = typeof m.opacity === 'number' ? m.opacity : 1.0;
            if (m.emissive) {
              m.userData._holoOrigEmissiveHex = m.emissive.getHex();
              m.userData._holoOrigEmissiveInt = m.emissiveIntensity ?? 1.0;
            }
          }
          m.transparent = true;
          m.opacity = Math.min(m.userData._holoOrigOpacity, ghostAlpha);
          if (m.emissive) {
            _holoScratchColor
              .setHex(m.userData._holoOrigEmissiveHex)
              .lerp(_holoCyanColor, sheenMix);
            m.emissive.copy(_holoScratchColor);
            m.emissiveIntensity = Math.max(m.userData._holoOrigEmissiveInt, 0.22 * clampedInt);
          }
          holoModifiedMats.add(m);
        }
      });
      holoActivePrev = true;
    } else if (holoActivePrev) {
      holoModifiedMats.forEach((m) => {
        if (m && m.userData && m.userData._holoSaved) {
          m.transparent = m.userData._holoOrigTransparent;
          m.opacity = m.userData._holoOrigOpacity;
          if (m.emissive) {
            m.emissive.setHex(m.userData._holoOrigEmissiveHex);
            m.emissiveIntensity = m.userData._holoOrigEmissiveInt;
          }
        }
      });
      holoModifiedMats.clear();
      holoActivePrev = false;
    }
  }

  /**
   * Spins all 4 wheels proportional to forward velocity (`speed` in m/s)
   * and steers front wheel pivots to `steerAngle` (`+0.45` for Left `A`, `-0.45` for Right `D`).
   */
  function updateWheels(dt, speed, steerAngle = 0.0) {
    const wheelSpinDelta = (speed / 0.002) * dt;
    for (const w of wheelMeshes) {
      w.rotation.x += wheelSpinDelta;
    }

    const targetSteerRad = THREE.MathUtils.clamp(steerAngle, -0.52, 0.52);
    for (const p of frontPivots) {
      p.rotation.y = THREE.MathUtils.lerp(p.rotation.y, targetSteerRad, 1.0 - Math.exp(-16.0 * dt));
    }
    if (attachedCosmoCar && attachedCosmoCar.assemblyRoot && attachedCosmoCar.assemblyRoot.visible) {
      attachedCosmoCar.spinWheels(speed * dt);
      attachedCosmoCar.steerFrontWheels(steerAngle);
    }
    if (attachedS64Car && attachedS64Car.carAssemblyRoot && attachedS64Car.carAssemblyRoot.visible && attachedS64Car.updateWheels) {
      attachedS64Car.updateWheels(dt, speed, steerAngle);
    }
    if (isIdleShowroom) {
      underbodyNeon.updateUnderbodyPulse({
        tSec: performance.now() * 0.001,
        isBoosting: false,
        isShockwave: false,
        isShowroom: true,
        cockpitRoadOnly,
        hasAnyCarModel: Boolean(attachedCosmoCar || attachedS64Car || attachedGlbScene),
        hopHeight: 0,
        kScale: kartRoot.scale.y || 0.98,
        driftYaw: 0,
      });
    }
  }

  function updateKartVisuals(dt, state) {
    const steerAngle =
      state.steerAngle !== undefined
        ? state.steerAngle - (state.driftAngle || 0.0) * 0.35
        : -(state.steerInput || 0.0) * 0.45 - (state.driftAngle || 0.0) * 0.35;

    updateWheels(dt, state.speed, steerAngle);

    // Smoothly ramp twin forward headlight beams for Dawn, Sunset & Night driving
    currentHeadlightLevel = THREE.MathUtils.lerp(
      currentHeadlightLevel,
      targetHeadlightLevel,
      1.0 - Math.exp(-6.0 * dt)
    );
    applyHeadlightVisualState();

    // Dynamic Day vs Night Braking Taillight Emissive & Rear Asphalt Red Reflection:
    const isBraking = Boolean(state.isBraking || state.isDrifting);
    brakeVisualLerp = THREE.MathUtils.lerp(
      brakeVisualLerp,
      isBraking ? 1.0 : 0.0,
      1.0 - Math.exp(-18.0 * dt)
    );
    const nightFactor = THREE.MathUtils.clamp(currentHeadlightLevel, 0.0, 1.0);
    const baseTailOpacity = nightFactor * 0.28;
    const activeBrakeOpacity = THREE.MathUtils.lerp(0.36, 0.72, nightFactor);
    tailLampMat.emissiveIntensity = THREE.MathUtils.lerp(
      0.6 + nightFactor * 1.1,
      2.4 + nightFactor * 1.4,
      brakeVisualLerp
    );
    tailGlowMat.opacity = cockpitRoadOnly
      ? 0.0
      : THREE.MathUtils.lerp(baseTailOpacity, activeBrakeOpacity, brakeVisualLerp);
    const haloScale = THREE.MathUtils.lerp(1.0, 1.18, brakeVisualLerp);
    for (let i = 0; i < tailLightGlowPlanes.length; i++) {
      tailLightGlowPlanes[i].visible = tailGlowMat.opacity > 0.02;
      tailLightGlowPlanes[i].scale.set(haloScale, haloScale, 1.0);
    }
    const baseRoadRedLight = nightFactor * 0.022;
    const activeRoadRedLight = THREE.MathUtils.lerp(0.014, 0.082, nightFactor);
    brakeTailLight.intensity = cockpitRoadOnly
      ? 0.0
      : THREE.MathUtils.lerp(baseRoadRedLight, activeRoadRedLight, brakeVisualLerp);
    if (attachedCosmoCar && attachedCosmoCar.setBraking) {
      attachedCosmoCar.setBraking(isBraking);
    }

    // Subtle Inner Rear Brake-Rotor Heat Glow (strictly inside the rear wheel rims during active drifts):
    const isDriftHeating =
      !isIdleShowroom &&
      !cockpitRoadOnly &&
      Boolean(state.isDrifting) &&
      Math.abs(state.driftAngle || 0.0) > 0.14 &&
      Math.abs(state.speed || 0.0) > 0.03;
    const targetRotorHeat = isDriftHeating
      ? THREE.MathUtils.clamp(Math.abs(state.driftAngle || 0.0) / 0.45, 0.35, 1.0)
      : 0.0;
    const rotorHeatRate = targetRotorHeat > smoothRotorHeat ? 8.5 : 6.2;
    smoothRotorHeat = THREE.MathUtils.lerp(
      smoothRotorHeat,
      targetRotorHeat,
      1.0 - Math.exp(-rotorHeatRate * dt)
    );
    const targetChargeMix = isDriftHeating
      ? THREE.MathUtils.clamp((state.driftDuration || state.driftChargeTimer || 0.0) / 0.85, 0.0, 1.0)
      : 0.0;
    smoothRotorChargeMix = THREE.MathUtils.lerp(
      smoothRotorChargeMix,
      targetChargeMix,
      1.0 - Math.exp(-7.5 * dt)
    );
    if (attachedCosmoCar && attachedCosmoCar.setDriftRotorHeat) {
      attachedCosmoCar.setDriftRotorHeat(smoothRotorHeat, smoothRotorChargeMix);
    }

    // 3. Apply decoupled drift slip-angle yaw + suspension roll/hop + terrain pitch + 360° Mid-Air Stunt & Grounded Wreck Tumble Rotations
    const spinT = state.spinoutTimer || 0.0;
    const wallWreckRealT = state.wallWreckRealTimer || 0.0;
    const isWallWreckTumbling = wallWreckRealT > 0.0;
    const wreckProgress = isWallWreckTumbling
      ? THREE.MathUtils.clamp((0.95 - wallWreckRealT) / 0.95, 0.0, 1.0)
      : 0.0;
    const wreckDir = state.spinoutDir || 1;
    const tumblePhase = performance.now() * 0.024;
    const tumbleRoll = isWallWreckTumbling
      ? wreckDir * wreckProgress * Math.PI * 2.4
      : spinT > 0 && (state.wallRespawnHoloTimer || 0.0) <= 0.0
        ? Math.sin(tumblePhase) * 0.36 * Math.min(1.0, spinT * 1.8)
        : 0.0;
    // Keep pitch tightly bounded (<= +/- 13 deg) so wrecked car rolls violently on tarmac without standing nose-up!
    const tumblePitch = isWallWreckTumbling
      ? Math.sin(wreckProgress * Math.PI * 3.0) * 0.22
      : spinT > 0 && (state.wallRespawnHoloTimer || 0.0) <= 0.0
        ? Math.cos(tumblePhase * 1.3) * 0.16 * Math.min(1.0, spinT * 1.8)
        : 0.0;
    const wreckYawSpin = isWallWreckTumbling
      ? wreckDir * wreckProgress * Math.PI * 2.6
      : 0.0;
    const wreckRollLiftY = isWallWreckTumbling
      ? Math.abs(Math.sin(tumbleRoll)) * 0.0024
      : 0.0;

    const landingComp = Math.max(0.0, state.landingCompression || 0.0);
    const landingSquatPitch = Math.sin(landingComp * Math.PI) * 0.065;

    const stuntSpin = (state.stuntSpinAngle || 0.0) + wreckYawSpin;
    const stuntRoll = state.stuntRollAngle || 0.0;
    const forceLevelLanding =
      Boolean(state.justLanded) ||
      (state.wallRespawnHoloTimer || 0.0) > 0.0 ||
      (state.isAirborne && (state.stuntProgress || 0.0) >= 0.998) ||
      landingComp > 0.65;

    const hasSpringSusp = state.suspPitch !== undefined && state.suspRoll !== undefined;
    const fallbackAccelSquat =
      !isIdleShowroom && !state.countdownLocked
        ? (state.shockwaveTimer || 0) > 0
          ? -0.052
          : (state.boostActive || 0) > 0
            ? -0.036
            : isBraking
              ? 0.042
              : state.speed > 0.04
                ? -0.014
                : 0.0
        : 0.0;

    const driftBodyLean = state.isDrifting ? (state.driftAngle || 0.0) * 0.14 : 0.0;
    const targetRoll =
      isIdleShowroom || forceLevelLanding
        ? 0.0
        : hasSpringSusp
          ? state.suspRoll + driftBodyLean + tumbleRoll
          : (state.steerInput || 0.0) * 0.125 + (state.driftAngle || 0.0) * 0.20 + tumbleRoll;

    const targetPitch = isIdleShowroom
      ? 0.0
      : hasSpringSusp
        ? state.suspPitch + (state.rampPitch || 0.0) + landingSquatPitch + tumblePitch
        : (state.terrainPitch || 0.0) +
          (state.rampPitch || 0.0) +
          landingSquatPitch +
          fallbackAccelSquat +
          tumblePitch;

    // Frame-rate independent exponential damping for decoupled visualYaw (smoothDriftYaw)
    smoothDriftYaw = THREE.MathUtils.lerp(
      smoothDriftYaw,
      forceLevelLanding ? 0.0 : state.driftAngle || 0.0,
      1.0 - Math.exp(-(forceLevelLanding ? 28.0 : 15.0) * dt)
    );
    smoothBodyRoll = THREE.MathUtils.lerp(
      smoothBodyRoll,
      targetRoll,
      1.0 - Math.exp(-(forceLevelLanding ? 32.0 : hasSpringSusp ? 24.0 : 14.0) * dt)
    );
    smoothChassisPitch = THREE.MathUtils.lerp(
      smoothChassisPitch,
      targetPitch,
      1.0 - Math.exp(-(forceLevelLanding ? 28.0 : hasSpringSusp ? 24.0 : 18.0) * dt)
    );

    chassisGroup.rotation.y = smoothDriftYaw + stuntSpin;
    chassisGroup.rotation.z = smoothBodyRoll + stuntRoll;
    chassisGroup.rotation.x = smoothChassisPitch;

    const squashFactor = Math.sin(landingComp * Math.PI);
    const landingSquashY = squashFactor * 0.00148;
    const springHeaveY = hasSpringSusp ? (state.suspHeave || 0.0) : (state.rumbleLift || 0.0);
    chassisGroup.position.y = springHeaveY - landingSquashY + wreckRollLiftY;
    chassisGroup.scale.set(
      1.0 + squashFactor * 0.088,
      1.0 - squashFactor * 0.165,
      1.0 + squashFactor * 0.055
    );

    // Keep pitch-black radial contact shadow glued flat to the road surface (on kartRoot)
    const kScaleCurrent = kartRoot.scale.y || 0.56;
    const hopH = Math.max(0.0, state.hopHeight || 0.0);
    kartShadowQuad.position.y = 0.00016 - hopH / kScaleCurrent;
    kartShadowQuad.rotation.z = -smoothDriftYaw;
    if (kartShadowQuad.material) {
      kartShadowQuad.material.opacity = Math.max(0.0, 0.94 - hopH * 26.0);
    }

    // 4. Volumetric Twin Nitro Exhaust Flames:
    // Ignite blazing supersonic cyan-amber (Nitro / Drift-Exit Launch) or neon-magenta (Shockwave) afterburners
    const absSpeed = Math.abs(state.speed || 0);
    const isMoving = absSpeed > 0.015 && !state.countdownLocked;
    const isShockwave = !isIdleShowroom && isMoving && (state.shockwaveTimer || 0) > 0;
    const isBoosting =
      !isIdleShowroom &&
      isMoving &&
      ((state.boostActive || 0) > 0 || (state.driftExitBoostTimer || 0) > 0 || isShockwave);
    const showFlames = !isIdleShowroom && isMoving && isBoosting;
    const tSec = performance.now() * 0.001;

    underbodyNeon.updateUnderbodyPulse({
      tSec,
      isBoosting,
      isShockwave,
      isShowroom: isIdleShowroom,
      cockpitRoadOnly,
      hasAnyCarModel: Boolean(attachedCosmoCar || attachedS64Car || attachedGlbScene),
      hopHeight: hopH,
      kScale: kScaleCurrent,
      driftYaw: smoothDriftYaw,
    });

    // Detect fresh Nitro ignition edge for explosive afterburner shock-kick & backfire sparks
    const wasBoostingPrev = Boolean(kartRoot.userData._wasBoostingPrev);
    if (showFlames && !wasBoostingPrev) {
      kartRoot.userData._nitroKickTimer = 0.24;
    }
    kartRoot.userData._wasBoostingPrev = showFlames;
    const nitroKickTimer = Math.max(0.0, (kartRoot.userData._nitroKickTimer || 0.0) - dt);
    kartRoot.userData._nitroKickTimer = nitroKickTimer;
    const kickPop = nitroKickTimer > 0 ? (nitroKickTimer / 0.24) * 0.48 : 0.0;

    // Smooth frame-rate independent envelope & speed-proportional flame length (stretches longer as car accelerates)
    const flameTargetEnv = showFlames && !cockpitRoadOnly ? 1.0 : 0.0;
    const flameEnvRate = flameTargetEnv > smoothFlameEnv ? 22.0 : 12.0;
    smoothFlameEnv = THREE.MathUtils.lerp(
      smoothFlameEnv,
      flameTargetEnv,
      1.0 - Math.exp(-flameEnvRate * dt)
    );
    const speedNormForFlame = THREE.MathUtils.clamp(absSpeed / 0.215, 0.0, 1.35);
    const targetSpeedLen = 0.62 + speedNormForFlame * 0.72 + (isShockwave ? 0.34 : 0.0);
    smoothFlameSpeedLen = THREE.MathUtils.lerp(
      smoothFlameSpeedLen,
      targetSpeedLen,
      1.0 - Math.exp(-10.0 * dt)
    );

    const flameVisibleNow = smoothFlameEnv > 0.02 && !cockpitRoadOnly && !isIdleShowroom;
    const carNozzle = attachedCosmoCar?.exhaustNozzlePos;
    for (const pGroup of flameCones) {
      pGroup.visible = flameVisibleNow;
      if (!pGroup.visible) continue;
      const pIdx = pGroup.userData.pipeIndex || 0;
      const sgn = pIdx === 0 ? -1 : 1;
      if (carNozzle) {
        pGroup.position.set(sgn * carNozzle.x, carNozzle.y, carNozzle.z);
      } else {
        pGroup.position.set(sgn * 0.00225, 0.00064, -0.0101);
      }
      const phase = pIdx * 1.85;
      const crackle =
        0.92 +
        0.14 * Math.sin(tSec * 78.0 + phase) +
        0.09 * Math.cos(tSec * 124.0 - phase * 1.4);
      const nitroLevelBoost = 1.0 + Math.max(0, ((currentUpgradeLevels?.nitro || 1) - 1)) * 0.085;
      const rScale =
        ((isShockwave ? 1.24 : 0.88) + kickPop * 0.18 + 0.05 * Math.sin(tSec * 60.0 + phase)) *
        (0.65 + 0.35 * smoothFlameEnv) *
        (0.95 + nitroLevelBoost * 0.08);
      const zScale =
        (smoothFlameSpeedLen + kickPop * 0.28) *
        (0.88 + 0.16 * crackle) *
        smoothFlameEnv *
        nitroLevelBoost;
      pGroup.scale.set(rScale, rScale, Math.max(0.12, zScale));
      if (pGroup.userData.jetMat) {
        pGroup.userData.jetMat.uniforms.uTime.value = tSec;
        pGroup.userData.jetMat.uniforms.uBoostMix.value = 1.0;
        if (pGroup.userData.jetMat.uniforms.uShockwaveMix) {
          pGroup.userData.jetMat.uniforms.uShockwaveMix.value = isShockwave ? 1.0 : 0.0;
        }
        if (pGroup.userData.jetMat.uniforms.uMaxUpgradeMix) {
          pGroup.userData.jetMat.uniforms.uMaxUpgradeMix.value = state.isMaxUpgraded ? 1.0 : 0.0;
        }
        pGroup.userData.jetMat.uniforms.uIntensity.value =
          (isShockwave ? 1.55 : 1.35) * nitroLevelBoost * (0.88 + kickPop * 0.35) * crackle * smoothFlameEnv;
      }
    }

    // 5. Emit & step hot-metal sparks on genuine car/wall impacts AND fresh Nitro afterburner ignition
    const kScale = kartRoot.scale.x || 0.58;
    sparkMat.uniforms.uSparkScale.value = kScale;

    const isSpinOrImpact = !isIdleShowroom && (state.carImpactTimer || 0) > 0;
    const isNitroBackfire = showFlames && nitroKickTimer > 0.12;
    const isEmitting = !isIdleShowroom && !state.countdownLocked && (isSpinOrImpact || isNitroBackfire);
    const baseEmitCount = isSpinOrImpact ? 5 : isNitroBackfire ? 4 : 0;
    const emitCount = baseEmitCount > 0 ? Math.max(1, Math.round(baseEmitCount * sparkQualityScale)) : 0;

    if (driftSmokeMesh.visible) {
      driftSmokeMesh.visible = false;
    }

    // Dynamic Nitro/Shockwave road reflection glow beneath the roaring exhaust flames
    if (fireLightPreviewTimer > 0) {
      fireLightPreviewTimer = Math.max(0.0, fireLightPreviewTimer - dt);
    }
    const showFireLight = isEmitting || isBoosting || fireLightPreviewTimer > 0;
    if (isShockwave) {
      sparkFireLight.color.setHex(0xe879f9);
    } else if (isBoosting && state.isMaxUpgraded) {
      sparkFireLight.color.setHex(0xfbbf24);
    } else if (isBoosting) {
      sparkFireLight.color.setHex(0x38bdf8);
    } else {
      sparkFireLight.color.setHex(0xff7a18);
    }
    const baseFireIntensity = isShockwave
      ? 0.34 + kickPop * 0.25 + Math.random() * 0.10
      : isBoosting
        ? 0.26 + kickPop * 0.22 + Math.random() * 0.08
        : 0.05 + Math.random() * 0.03;
    sparkFireLight.intensity = showFireLight
      ? baseFireIntensity * fireLightMultiplier
      : THREE.MathUtils.lerp(sparkFireLight.intensity, 0.0, Math.min(1, dt * 12));

    if (emitCount > 0) {
      kartRoot.getWorldPosition(_worldPos);
      _backDir.copy(state.tangent).multiplyScalar(-1);

      for (let e = 0; e < emitCount; e++) {
        const idx = nextSparkIdx % sparkCount;
        nextSparkIdx++;
        const sideSign = e % 2 === 0 ? -1 : 1;
        _spawnPos
          .copy(_worldPos)
          .addScaledVector(state.right, sideSign * (0.0044 + Math.random() * 0.0018) * kScale)
          .addScaledVector(_backDir, (0.0060 + Math.random() * 0.0028) * kScale)
          .addScaledVector(state.normal, (0.0009 + Math.random() * 0.0009) * kScale);

        sparkPositions[idx * 3 + 0] = _spawnPos.x;
        sparkPositions[idx * 3 + 1] = _spawnPos.y;
        sparkPositions[idx * 3 + 2] = _spawnPos.z;

        const vScale = 0.65 + 0.35 * kScale;
        sparkVelocities[idx]
          .copy(_backDir)
          .multiplyScalar((0.12 + Math.random() * 0.22) * vScale)
          .addScaledVector(state.normal, (0.045 + Math.random() * 0.11) * vScale)
          .addScaledVector(state.right, (Math.random() - 0.5) * 0.12 * vScale);

        sparkAges[idx] = 0.0;
        sparkMaxAges[idx] = 0.20 + Math.random() * 0.18;
        sparkLifeAttr[idx] = 1.0;
        sparkSizes[idx] = 0.65 + Math.random() * 1.15;

        // Realistic hot-metal amber/gold collision sparks
        sparkColors[idx * 3 + 0] = 1.0;
        sparkColors[idx * 3 + 1] = 0.36 + Math.random() * 0.46;
        sparkColors[idx * 3 + 2] = 0.04 + Math.random() * 0.14;
      }
    }

    let activeSparksNow = false;
    if (emitCount > 0 || hadActiveSparks) {
      for (let i = 0; i < sparkCount; i++) {
        const maxAge = sparkMaxAges[i] || 0.28;
        if (sparkAges[i] < maxAge) {
          activeSparksNow = true;
          sparkAges[i] += dt;
          sparkLifeAttr[i] = Math.max(0.0, 1.0 - sparkAges[i] / maxAge);

          sparkPositions[i * 3 + 0] += sparkVelocities[i].x * dt;
          sparkPositions[i * 3 + 1] += sparkVelocities[i].y * dt;
          sparkPositions[i * 3 + 2] += sparkVelocities[i].z * dt;
          // Gentle air drag + micro-gravity + subtle turbulence flutter
          sparkVelocities[i].multiplyScalar(Math.max(0.88, 1.0 - 2.4 * dt));
          sparkVelocities[i].y -= 0.36 * dt;
        } else {
          sparkLifeAttr[i] = 0.0;
          sparkPositions[i * 3 + 1] = -10.0;
        }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
      sparkGeo.attributes.aLife.needsUpdate = true;
      hadActiveSparks = activeSparksNow;
    }
  }

  const proceduralParts = [placeholderGroup, ...exhaustPipes];
  for (const part of proceduralParts) {
    if (part) part.visible = false;
  }

  const aeroBeastGroup = new THREE.Group();
  aeroBeastGroup.visible = false;
  const cyberPhantomGroup = new THREE.Group();
  cyberPhantomGroup.visible = false;

  let currentBodyKit = 'kit1';
  let currentRimId = 'rim0';
  let currentSpoilerId = 'spoiler0';
  let currentPaintHex = null;
  let currentPaintFinish = null;
  let currentUpgradeLevels = { engine: 1, turbo: 1, tires: 1, nitro: 1 };
  let attachedGlbScene = null;
  let attachedS64Car = null;
  let cockpitRoadOnly = false;
  let isIdleShowroom = true;
  let isOnTurntable = false;

  const KIT_DEFAULT_PARTS = {
    kit1: { bodyId: 'kit1', rimId: 'rim0', spoilerId: 'spoiler0' },
    kit2: { bodyId: 'kit2', rimId: 'rim1', spoilerId: 'spoiler1' },
    kit3: { bodyId: 'kit3', rimId: 'rim2', spoilerId: 'spoiler2' },
  };

  function applyBodyKitToGlb(glbRoot, kitId) {
    if (!glbRoot) return;
    glbRoot.traverse((child) => {
      if (!child.isMesh) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat || !mat.color) continue;
        const mName = (mat.name || '').toLowerCase();
        if (mName.includes('crimson') || mName.includes('red')) {
          if (kitId === 'kit2') {
            mat.color.setHex(0x00e5ff);
            mat.metalness = 0.62;
            mat.roughness = 0.16;
          } else if (kitId === 'kit3') {
            mat.color.setHex(0x16181f);
            mat.metalness = 0.78;
            mat.roughness = 0.28;
          } else {
            mat.color.setHex(0xe01b24);
            mat.metalness = 0.48;
            mat.roughness = 0.20;
          }
          mat.needsUpdate = true;
        }
      }
    });
  }

  function applyProceduralRimAndSpoiler() {
    if (currentRimId === 'rim1') {
      goldRimMat.color.setHex(0x00e5ff);
    } else if (currentRimId === 'rim2') {
      goldRimMat.color.setHex(0xffc72c);
    } else if (currentRimId === 'rim3') {
      goldRimMat.color.setHex(0xe2e8f0);
    } else {
      goldRimMat.color.setHex(0xffbb44);
    }
    goldRimMat.needsUpdate = true;
  }

  let attachedCosmoCar = null;
  const cachedCosmoCars = new Map();
  const inflightCosmoLoads = new Map();
  let cosmoLoadReqId = 0;
  let s64LazyLoaderFn = null;
  let s64LazyLoadRequested = false;

  function setS64LazyLoader(loaderFn) {
    s64LazyLoaderFn = loaderFn;
  }

  function syncActiveCarVisibility() {
    const hasAnyCarModel = Boolean(attachedCosmoCar || attachedS64Car || attachedGlbScene);
    // Keep road-locked pitch-black radial contact shadow active on kartRoot for ALL cars during racing
    // so the shadow stays 100% flush with the road plane even when chassisGroup rolls or squats!
    kartShadowQuad.visible = !cockpitRoadOnly && !isIdleShowroom && hasAnyCarModel;
    underbodyNeon.updateUnderbodyPulse({
      tSec: performance.now() * 0.001,
      isBoosting: false,
      isShockwave: false,
      isShowroom: isIdleShowroom,
      cockpitRoadOnly,
      hasAnyCarModel,
      hopHeight: 0,
      kScale: kartRoot.scale.y || 0.56,
      driftYaw: smoothDriftYaw,
    });
    const isS64Selected =
      currentBodyKit === 's64' ||
      currentBodyKit === 'kit1' ||
      currentBodyKit === 'kit2' ||
      currentBodyKit === 'kit3';

    // Keep all non-active cached car instances hidden via instant O(1) visibility toggle (zero disposal/rebuild!)
    for (const cachedCar of cachedCosmoCars.values()) {
      if (cachedCar && cachedCar.assemblyRoot && cachedCar !== attachedCosmoCar) {
        cachedCar.assemblyRoot.visible = false;
      }
    }

    if (isS64Selected && attachedS64Car) {
      attachedS64Car.carAssemblyRoot.visible = !cockpitRoadOnly;
      if (attachedCosmoCar) {
        attachedCosmoCar.assemblyRoot.visible = false;
      }
      if (attachedGlbScene) {
        attachedGlbScene.visible = false;
      }
      placeholderGroup.visible = false;
    } else if (attachedCosmoCar) {
      attachedCosmoCar.assemblyRoot.visible = !cockpitRoadOnly;
      const showInternalShadow = isIdleShowroom && !isOnTurntable && !cockpitRoadOnly;
      if (attachedCosmoCar.contactShadowMesh) {
        attachedCosmoCar.contactShadowMesh.visible = showInternalShadow;
      } else {
        attachedCosmoCar.assemblyRoot.traverse((c) => {
          if (c.userData && c.userData.isContactShadow) {
            c.visible = showInternalShadow;
          }
        });
      }
      if (attachedS64Car) {
        attachedS64Car.carAssemblyRoot.visible = false;
      }
      if (attachedGlbScene) {
        attachedGlbScene.visible = false;
      }
      placeholderGroup.visible = false;
    } else if (attachedS64Car) {
      attachedS64Car.carAssemblyRoot.visible = !cockpitRoadOnly;
      if (attachedGlbScene) {
        attachedGlbScene.visible = false;
      }
      placeholderGroup.visible = false;
    } else if (attachedGlbScene) {
      attachedGlbScene.visible = !cockpitRoadOnly;
      placeholderGroup.visible = false;
    } else {
      placeholderGroup.visible = false;
    }

    // Keep procedural box meshes (tailLampMeshes & headlightLenses) hidden whenever a 3D car model is attached
    // so they never float in front of or behind the sculpted car bumpers!
    for (const lamp of tailLampMeshes) {
      if (lamp) lamp.visible = false;
    }
    for (const plane of tailLightGlowPlanes) {
      if (plane) plane.visible = false;
    }
    for (const lens of headlightLenses) {
      if (lens) lens.visible = false;
    }
    applyHeadlightVisualState();
  }

  function setIdleShowroomMode(idle, onTurntable = false) {
    const nextIdle = Boolean(idle);
    const nextTurntable = Boolean(onTurntable);
    const changed = nextIdle !== isIdleShowroom || nextTurntable !== isOnTurntable;
    isIdleShowroom = nextIdle;
    isOnTurntable = nextTurntable;

    if (changed) {
      syncActiveCarVisibility();
    }

    if (nextIdle) {
      for (const pGroup of flameCones) {
        if (pGroup) pGroup.visible = false;
      }
      smoothFlameEnv = 0.0;
      sparkFireLight.intensity = 0.0;
      brakeTailLight.intensity = 0.0;
      driftSmokeMesh.visible = false;
      if (hadActiveSparks || sparkPoints.visible) {
        sparkLifeAttr.fill(0.0);
        for (let i = 0; i < sparkCount; i++) {
          sparkAges[i] = 999;
          sparkPositions[i * 3 + 1] = -10.0;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkGeo.attributes.aLife.needsUpdate = true;
        hadActiveSparks = false;
      }
      sparkPoints.visible = false;
      smoothRotorHeat = 0.0;
      smoothRotorChargeMix = 0.0;
      if (attachedCosmoCar) {
        if (attachedCosmoCar.setBraking) attachedCosmoCar.setBraking(false);
        if (attachedCosmoCar.setDriftRotorHeat) attachedCosmoCar.setDriftRotorHeat(0.0, 0.0);
      }
    }

    if (changed || nextIdle) {
      applyHeadlightVisualState();
    }
  }

  function getOrCreateCachedCosmoCar(targetCarId, paintHex = null) {
    const existing = cachedCosmoCars.get(targetCarId);
    if (existing) {
      return Promise.resolve(existing);
    }
    const pending = inflightCosmoLoads.get(targetCarId);
    if (pending) {
      return pending;
    }
    const loadPromise = createCosmoCarInstance(targetCarId, paintHex)
      .then((instance) => {
        inflightCosmoLoads.delete(targetCarId);
        // Cache contact shadow node once so syncActiveCarVisibility never traverses the mesh hierarchy per click
        let contactShadowNode = null;
        instance.assemblyRoot.traverse((c) => {
          if (c.userData && c.userData.isContactShadow) {
            contactShadowNode = c;
          }
        });
        instance.contactShadowMesh = contactShadowNode;
        instance.lastAppliedPaint = paintHex ?? null;
        instance.assemblyRoot.visible = false;
        cachedCosmoCars.set(targetCarId, instance);
        chassisGroup.add(instance.assemblyRoot);
        return instance;
      })
      .catch((err) => {
        inflightCosmoLoads.delete(targetCarId);
        throw err;
      });
    inflightCosmoLoads.set(targetCarId, loadPromise);
    return loadPromise;
  }

  async function prewarmAllGarageCars(carIds = null) {
    const ids = Array.isArray(carIds) && carIds.length > 0
      ? carIds
      : BODY_KITS.map((k) => normalizeCarId(k.id)).filter((id) => id !== 's64');
    const uniqueIds = Array.from(new Set(ids));
    const loaded = [];
    for (const id of uniqueIds) {
      try {
        const inst = await getOrCreateCachedCosmoCar(id, null);
        if (inst) loaded.push(inst);
      } catch (_err) {
        // Ignore non-fatal individual car prewarm error
      }
      await new Promise((r) => setTimeout(r, 35));
    }
    syncActiveCarVisibility();
    return loaded;
  }

  function setAllCachedCarsVisibleForCompile(visible) {
    if (visible) {
      for (const cachedCar of cachedCosmoCars.values()) {
        if (cachedCar && cachedCar.assemblyRoot) {
          cachedCar.assemblyRoot.visible = true;
        }
      }
    } else {
      syncActiveCarVisibility();
    }
  }

  function syncCosmoCustomVisuals(carInstance, paintHex, paintFinish, rimId, spoilerId, upgrades) {
    if (!carInstance) return;
    const paintKey = `${paintHex ?? 'factory'}|${paintFinish?.id ?? paintFinish?.finish ?? 'default'}`;
    if (carInstance.lastAppliedPaintKey !== paintKey) {
      carInstance.setPaint?.(paintHex, paintFinish || null);
      carInstance.lastAppliedPaintKey = paintKey;
      carInstance.lastAppliedPaint = paintHex ?? null;
    }
    if (carInstance.setRim && carInstance.lastAppliedRim !== rimId) {
      carInstance.setRim(rimId);
      carInstance.lastAppliedRim = rimId;
    }
    if (carInstance.setSpoiler && carInstance.lastAppliedSpoiler !== spoilerId) {
      carInstance.setSpoiler(spoilerId);
      carInstance.lastAppliedSpoiler = spoilerId;
    }
    if (carInstance.setUpgrades && upgrades) {
      const upgKey = `${upgrades.engine || 1}_${upgrades.turbo || 1}_${upgrades.tires || 1}_${upgrades.nitro || 1}`;
      if (carInstance.lastAppliedUpgradesKey !== upgKey) {
        carInstance.setUpgrades(upgrades);
        carInstance.lastAppliedUpgradesKey = upgKey;
      }
    }
  }

  async function attachCosmoCar(carId = 'coupe', paintHex = null) {
    const normId = normalizeCarId(carId);
    const reqId = ++cosmoLoadReqId;
    const resolvedPaint = paintHex !== undefined ? paintHex : currentPaintHex;

    if (normId === 's64') {
      if (attachedS64Car) {
        attachedS64Car.setConfiguration({
          bodyId: 'kit1',
          rimId: currentRimId,
          spoilerId: currentSpoilerId,
          paintHex: resolvedPaint,
        });
        syncActiveCarVisibility();
        return;
      }
      if (s64LazyLoaderFn && !s64LazyLoadRequested) {
        s64LazyLoadRequested = true;
        s64LazyLoaderFn();
      }
    }

    const targetCarId = normId === 's64' ? 'coupe' : normId;

    // Instant synchronous O(1) visibility switch when car model is already pre-instantiated & cached!
    const cached = cachedCosmoCars.get(targetCarId);
    if (cached) {
      if (attachedCosmoCar && attachedCosmoCar !== cached) {
        attachedCosmoCar.assemblyRoot.visible = false;
      }
      attachedCosmoCar = cached;
      syncCosmoCustomVisuals(
        cached,
        resolvedPaint,
        currentPaintFinish,
        currentRimId,
        currentSpoilerId,
        currentUpgradeLevels
      );
      syncActiveCarVisibility();
      return cached;
    }

    try {
      const cosmoInstance = await getOrCreateCachedCosmoCar(targetCarId, resolvedPaint);
      if (reqId !== cosmoLoadReqId) {
        // Keep the pre-instantiated model cached & hidden for instant future switches!
        cosmoInstance.assemblyRoot.visible = false;
        return cosmoInstance;
      }
      if (attachedCosmoCar && attachedCosmoCar !== cosmoInstance) {
        attachedCosmoCar.assemblyRoot.visible = false;
      }
      attachedCosmoCar = cosmoInstance;
      syncCosmoCustomVisuals(
        cosmoInstance,
        resolvedPaint,
        currentPaintFinish,
        currentRimId,
        currentSpoilerId,
        currentUpgradeLevels
      );
      syncActiveCarVisibility();
      return cosmoInstance;
    } catch (err) {
      console.warn('attachCosmoCar error:', err);
    }
  }

  function setCustomParts({ bodyId, rimId, spoilerId, paintHex, paintFinish, upgradeLevels } = {}) {
    if (bodyId) currentBodyKit = bodyId;
    if (rimId) currentRimId = rimId;
    if (spoilerId !== undefined) currentSpoilerId = spoilerId;
    if (paintHex !== undefined) currentPaintHex = paintHex;
    if (paintFinish !== undefined) currentPaintFinish = paintFinish;
    if (upgradeLevels !== undefined && upgradeLevels !== null) {
      currentUpgradeLevels = {
        engine: upgradeLevels.engine || 1,
        turbo: upgradeLevels.turbo || 1,
        tires: upgradeLevels.tires || 1,
        nitro: upgradeLevels.nitro || 1,
      };
    }

    applyProceduralRimAndSpoiler();
    attachCosmoCar(currentBodyKit, currentPaintHex);

    if (attachedS64Car) {
      attachedS64Car.setConfiguration({
        bodyId: currentBodyKit === 's64' ? 'kit1' : currentBodyKit,
        rimId: currentRimId,
        spoilerId: currentSpoilerId,
        paintHex: currentPaintHex,
      });
    } else if (attachedGlbScene) {
      applyBodyKitToGlb(attachedGlbScene, currentBodyKit);
    }
    syncActiveCarVisibility();
  }

  function setBodyKit(kitId, customOverrides) {
    const nextKit = kitId || 'coupe';
    const def = KIT_DEFAULT_PARTS[nextKit] || KIT_DEFAULT_PARTS.kit1;
    const nextRim = customOverrides?.rimId || def?.rimId || 'rim0';
    const nextSpoiler =
      customOverrides?.spoilerId !== undefined ? customOverrides.spoilerId : (def?.spoilerId || 'spoiler0');
    const nextPaint =
      customOverrides?.paintHex !== undefined ? customOverrides.paintHex : currentPaintHex;
    const nextPaintFinish =
      customOverrides?.paintFinish !== undefined ? customOverrides.paintFinish : (nextPaint === null ? null : currentPaintFinish);
    const nextUpgrades = customOverrides?.upgradeLevels
      ? {
          engine: customOverrides.upgradeLevels.engine || 1,
          turbo: customOverrides.upgradeLevels.turbo || 1,
          tires: customOverrides.upgradeLevels.tires || 1,
          nitro: customOverrides.upgradeLevels.nitro || 1,
        }
      : currentUpgradeLevels;

    const targetNorm = normalizeCarId(nextKit);
    const alreadyLoadedTarget =
      (targetNorm === 's64' && attachedS64Car) ||
      (targetNorm !== 's64' && attachedCosmoCar && attachedCosmoCar.carId === targetNorm);

    const prevPaintFinishId = currentPaintFinish?.id ?? currentPaintFinish?.finish ?? null;
    const nextPaintFinishId = nextPaintFinish?.id ?? nextPaintFinish?.finish ?? null;
    const sameUpgrades =
      currentUpgradeLevels.engine === nextUpgrades.engine &&
      currentUpgradeLevels.turbo === nextUpgrades.turbo &&
      currentUpgradeLevels.tires === nextUpgrades.tires &&
      currentUpgradeLevels.nitro === nextUpgrades.nitro;

    if (
      alreadyLoadedTarget &&
      currentBodyKit === nextKit &&
      currentRimId === nextRim &&
      currentSpoilerId === nextSpoiler &&
      currentPaintHex === nextPaint &&
      prevPaintFinishId === nextPaintFinishId &&
      sameUpgrades
    ) {
      syncActiveCarVisibility();
      return;
    }

    currentBodyKit = nextKit;
    currentRimId = nextRim;
    currentSpoilerId = nextSpoiler;
    currentPaintHex = nextPaint;
    currentPaintFinish = nextPaintFinish;
    currentUpgradeLevels = nextUpgrades;

    attachCosmoCar(currentBodyKit, currentPaintHex);

    if (currentPaintHex) {
      redFairingMat.color.set(currentPaintHex);
      redFairingMat.metalness = 0.68;
      redFairingMat.roughness = 0.16;
      whiteStripeMat.color.setHex(0x111827);
    } else if (currentBodyKit === 'kit2' || currentBodyKit === 'kamaro') {
      redFairingMat.color.setHex(0x00e5ff);
      redFairingMat.metalness = 0.62;
      redFairingMat.roughness = 0.16;
      whiteStripeMat.color.setHex(0x0d1726);
    } else if (currentBodyKit === 'kit3' || currentBodyKit === 'ghini') {
      redFairingMat.color.setHex(0xffc72c);
      redFairingMat.metalness = 0.78;
      redFairingMat.roughness = 0.24;
      whiteStripeMat.color.setHex(0x161820);
    } else {
      redFairingMat.color.setHex(0xff2b1e);
      redFairingMat.metalness = 0.35;
      redFairingMat.roughness = 0.22;
      whiteStripeMat.color.setHex(0xf7f9fc);
    }
    redFairingMat.needsUpdate = true;
    whiteStripeMat.needsUpdate = true;

    applyProceduralRimAndSpoiler();

    if (attachedS64Car) {
      attachedS64Car.setConfiguration({
        bodyId: currentBodyKit === 's64' ? 'kit1' : currentBodyKit,
        rimId: currentRimId,
        spoilerId: currentSpoilerId,
        paintHex: currentPaintHex,
      });
    } else if (attachedGlbScene) {
      applyBodyKitToGlb(attachedGlbScene, currentBodyKit);
    }
    syncActiveCarVisibility();
  }

  function setCockpitRoadOnly(isRoadOnly) {
    cockpitRoadOnly = Boolean(isRoadOnly);
    syncActiveCarVisibility();
  }

  function attachS64ModularCar(s64Car) {
    attachedS64Car = s64Car;
    chassisGroup.add(s64Car.carAssemblyRoot);
    s64Car.setConfiguration({
      bodyId: currentBodyKit === 's64' ? 'kit1' : currentBodyKit,
      rimId: currentRimId,
      spoilerId: currentSpoilerId,
      paintHex: currentPaintHex,
    });
    syncActiveCarVisibility();
  }

  function attachGlbKart(glbScene) {
    attachedGlbScene = glbScene;
    if (attachedS64Car) {
      // S64 Modular FBX Car takes priority over generic GLB kart
      glbScene.visible = false;
      return;
    }
    // Ensure zero extra rotation on glbScene so +Z nose (Z_three = +0.0090) faces straight down +tangent
    glbScene.position.set(0, 0, 0);
    glbScene.rotation.set(0, 0, 0);
    glbScene.visible = !cockpitRoadOnly;
    kartShadowQuad.visible = !cockpitRoadOnly;

    // Hide procedural body/wheels while keeping headlights, tail-light glow halo planes, turbo flame cones, and bodykit groups
    for (const part of proceduralParts) {
      if (part) part.visible = false;
    }
    chassisGroup.traverse((c) => {
      if (
        c.isMesh &&
        !flameCones.includes(c) &&
        !flameCones.includes(c.parent) &&
        !tailLightGlowPlanes.includes(c) &&
        c.parent !== aeroBeastGroup &&
        c.parent !== cyberPhantomGroup
      ) {
        c.visible = false;
      }
    });

    function attachKartReadabilityRimShader(mat, cacheKey, minFloorStrength, topFillStrength, rimStrength) {
      mat.customProgramCacheKey = () => cacheKey;
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          vec3 kViewDir = normalize( vViewPosition );
          float kNdotV = clamp( abs( dot( normal, kViewDir ) ), 0.0, 1.0 );
          float kGrazing = pow( 1.0 - kNdotV, 2.15 );
          float kTopFill = clamp( normal.y * 0.65 + normal.z * 0.35, 0.0, 1.0 );
          vec3 minFloorRgb = diffuseColor.rgb * (${minFloorStrength.toFixed(3)} + ${topFillStrength.toFixed(3)} * kTopFill);
          vec3 rimHighlightRgb = mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.92), 0.48) * (kGrazing * ${rimStrength.toFixed(3)});
          gl_FragColor.rgb = max(gl_FragColor.rgb, minFloorRgb) + rimHighlightRgb * (0.45 + 0.55 * kTopFill);
          #include <dithering_fragment>
          `
        );
      };
    }

    const glbFrontWheels = [];
    const glbAllWheels = [];
    glbScene.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = false;
        child.receiveShadow = false;
        if (child.geometry && !child.geometry.attributes.normal) {
          child.geometry.computeVertexNormals();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (!mat) continue;
          const mName = (mat.name || '').toLowerCase();
          if (mName.includes('visor')) {
            if (mat.color) mat.color.setHex(0x050608);
            mat.roughness = 0.14;
            mat.metalness = 0.08;
            mat.envMapIntensity = 0.22;
            if (mat.emissive) mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0.0;
            mat.needsUpdate = true;
          } else if (mName.includes('helmet') || mName.includes('white')) {
            if (mat.color) mat.color.setHex(0xf4f6fa);
            mat.roughness = 0.20;
            mat.metalness = 0.08;
            mat.envMapIntensity = 0.95;
            if (mat.emissive) mat.emissive.setHex(0x181c24);
            mat.emissiveIntensity = 0.12;
            attachKartReadabilityRimShader(mat, 'kart_white_rim_v1', 0.22, 0.28, 0.18);
            mat.needsUpdate = true;
          } else if (mName.includes('crimson') || mName.includes('red')) {
            if (mat.color) mat.color.setHex(0xe01b24);
            mat.roughness = 0.20;
            mat.metalness = 0.48;
            mat.envMapIntensity = 1.35;
            attachKartReadabilityRimShader(mat, 'kart_crimson_rim_v1', 0.28, 0.34, 0.26);
            mat.needsUpdate = true;
          } else if (mName.includes('gold')) {
            if (mat.color) mat.color.setHex(0xf0be3c);
            mat.roughness = 0.24;
            mat.metalness = 0.78;
            mat.envMapIntensity = 1.15;
            attachKartReadabilityRimShader(mat, 'kart_gold_rim_v1', 0.24, 0.30, 0.24);
            mat.needsUpdate = true;
          } else if (mName.includes('gunmetal')) {
            if (mat.color) mat.color.setHex(0x3e4756);
            mat.roughness = 0.26;
            mat.metalness = 0.58;
            mat.envMapIntensity = 1.30;
            attachKartReadabilityRimShader(mat, 'kart_gunmetal_rim_v1', 0.28, 0.36, 0.30);
            mat.needsUpdate = true;
          } else if (mName.includes('suit')) {
            if (mat.color) mat.color.setHex(0x2a303c);
            mat.roughness = 0.50;
            mat.metalness = 0.12;
            mat.envMapIntensity = 0.85;
            attachKartReadabilityRimShader(mat, 'kart_suit_rim_v1', 0.20, 0.24, 0.16);
            mat.needsUpdate = true;
          } else if (mName.includes('tire') || mName.includes('rubber')) {
            if (mat.color) mat.color.setHex(0x16191e);
            mat.roughness = 0.72;
            mat.metalness = 0.06;
            mat.envMapIntensity = 0.65;
            attachKartReadabilityRimShader(mat, 'kart_tire_rim_v1', 0.14, 0.18, 0.14);
            mat.needsUpdate = true;
          } else if (mName.includes('headlight')) {
            if (mat.color) mat.color.setHex(0xffffff);
            if (mat.emissive) mat.emissive.setHex(0xfff4d8);
            mat.emissiveIntensity = 2.2;
            mat.roughness = 0.08;
            mat.needsUpdate = true;
          } else if (mName.includes('rainlight') || mName.includes('taillight')) {
            if (mat.color) mat.color.setHex(0xff0010);
            if (mat.emissive) mat.emissive.setHex(0xff0018);
            mat.emissiveIntensity = 1.35;
            mat.roughness = 0.08;
            mat.toneMapped = false;
            mat.needsUpdate = true;
          } else if (mName.includes('chrome')) {
            if (mat.color) mat.color.setHex(0x7d8796);
            mat.roughness = 0.30;
            mat.metalness = 0.82;
            mat.envMapIntensity = 0.65;
            attachKartReadabilityRimShader(mat, 'kart_chrome_rim_v2', 0.14, 0.18, 0.12);
            mat.needsUpdate = true;
          }
        }
      }
      if (child.name === 'Wheel_FL' || child.name === 'Wheel_FR') {
        glbFrontWheels.push(child);
        glbAllWheels.push(child);
      } else if (child.name === 'Wheel_RL' || child.name === 'Wheel_RR') {
        glbAllWheels.push(child);
      }
    });

    chassisGroup.add(glbScene);
    applyBodyKitToGlb(glbScene, currentBodyKit);
    // Register GLB wheels for 60FPS spin & steering
    if (glbAllWheels.length > 0) {
      wheelMeshes.push(...glbAllWheels);
    }
    if (glbFrontWheels.length > 0) {
      frontPivots.push(...glbFrontWheels);
    }
  }

  let sparkQualityScale = 1.0;
  function setParticleQuality(tier) {
    if (tier === 'low') sparkQualityScale = 0.3;
    else if (tier === 'medium') sparkQualityScale = 0.65;
    else sparkQualityScale = 1.0;
  }

  function setDriverProfileCosmetics({
    plateText = 'RACER',
    plateStyleId = 'classic_white',
    underbodyId = 'electric_cyan',
  } = {}) {
    drawLicensePlateCanvas(plateText, plateStyleId);
    underbodyNeon.setUnderbodyNeonId(underbodyId);
    underbodyNeon.updateUnderbodyPulse({
      tSec: performance.now() * 0.001,
      isBoosting: false,
      isShockwave: false,
      isShowroom: isIdleShowroom,
      cockpitRoadOnly,
      hasAnyCarModel: Boolean(attachedCosmoCar || attachedS64Car || attachedGlbScene),
      hopHeight: 0,
      kScale: kartRoot.scale.y || 0.56,
      driftYaw: smoothDriftYaw,
    });
  }

  return {
    kartRoot,
    chassisGroup,
    sparkPoints,
    driftSmokeMesh,
    sparkFireLight,
    setParticleQuality,
    setFireLightMultiplier,
    setHeadlightIntensity,
    setCockpitRoadOnly,
    setIdleShowroomMode,
    setBodyKit,
    setCustomParts,
    setDriverProfileCosmetics,
    setHologramRespawnIntensity,
    setS64LazyLoader,
    updateWheels,
    updateKartVisuals,
    attachGlbKart,
    attachS64ModularCar,
    attachCosmoCar,
    prewarmAllGarageCars,
    setAllCachedCarsVisibleForCompile,
  };
}
