import * as THREE from 'three';
import {
  createCosmoCarInstance,
  evictCosmoGlbCache,
  loadCosmoGlb,
  abortCosmoLoad,
} from './CosmoCarLoader.js';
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

  // Soft rectangular chassis shadow gives the car a planted footprint without a colored halo.
  sCtx.save();
  sCtx.filter = 'blur(12px)';
  sCtx.fillStyle = 'rgba(0, 0, 0, 0.54)';
  sCtx.beginPath();
  sCtx.moveTo(55, 74);
  sCtx.lineTo(201, 74);
  sCtx.quadraticCurveTo(216, 74, 216, 89);
  sCtx.lineTo(216, 167);
  sCtx.quadraticCurveTo(216, 182, 201, 182);
  sCtx.lineTo(55, 182);
  sCtx.quadraticCurveTo(40, 182, 40, 167);
  sCtx.lineTo(40, 89);
  sCtx.quadraticCurveTo(40, 74, 55, 74);
  sCtx.closePath();
  sCtx.fill();
  sCtx.restore();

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

  // Twin Rear Exhaust Pipes + Crisp Electric-Blue Afterburner Jet Flames
  // Uses FrontSide NormalBlending outer sheath + tight inner Mach core so bright sunlit asphalt
  // never washes the flames out into milky white fog.
  function createExhaustOuterMaterial(pipePhase) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0.0},
        uIntensity: {value: 1.0},
        uPhase: {value: pipePhase},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.FrontSide,
      toneMapped: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPhase;
        varying float vPlumeU;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          // Outer flame cone spans z = 0 (inside exhaust tip) to z = -0.0072 (sharp flickering tip)
          float u = clamp(-position.z / 0.0072, 0.0, 1.0);
          vPlumeU = u;
          vLocalPos = position;

          float flutter = pow(max(u, 1e-4), 1.75) * 0.00014;
          vec3 displaced = position;
          displaced.x += sin(u * 20.0 - uTime * 68.0 + uPhase) * flutter;
          displaced.y += cos(u * 18.0 - uTime * 58.0 + uPhase * 1.6) * flutter * 0.72;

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
        varying float vPlumeU;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          float u = clamp(vPlumeU, 0.0, 1.0);
          vec3 viewDir = normalize(vViewPos);
          float ndotv = clamp(abs(dot(normalize(vViewNormal), viewDir)), 0.0, 1.0);

          // Fast high-frequency flame licks along the jet silhouette
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float w1 = sin(u * 24.0 - uTime * 74.0 + angle * 2.0 + uPhase);
          float w2 = cos(u * 38.0 - uTime * 102.0 - angle * 3.0 + uPhase * 1.4);
          float lick = (w1 * 0.58 + w2 * 0.42);

          // Sharp flickering tip cut-off (no blunt cone edge, no soft smoky tail)
          float tipCutoff = 1.0 - u + lick * 0.16 * pow(max(u, 1e-4), 0.75);
          float axialMask = smoothstep(0.02, 0.28, tipCutoff) * smoothstep(0.0, 0.05, u + 0.04);

          // Crisp fire edge tuned for rear chase-cam grazing angles (bold & vivid, never smoky)
          float edgeMask = smoothstep(0.02, 0.28, ndotv);

          // Rich saturated Electric Cobalt -> Sapphire -> Bright Cyan root (never white/milky!)
          vec3 rootCyan = vec3(0.24, 0.86, 1.00);
          vec3 midElectricBlue = vec3(0.03, 0.46, 1.00);
          vec3 tipDeepCobalt = vec3(0.03, 0.15, 0.92);

          vec3 col = mix(rootCyan, midElectricBlue, smoothstep(0.08, 0.45, u));
          col = mix(col, tipDeepCobalt, smoothstep(0.45, 0.92, u));

          // Subtle electric cyan rim energy where flame is hottest near the nozzle
          float hotBoost = (0.5 + 0.5 * w1) * smoothstep(0.55, 0.0, u) * 0.18;
          col = clamp(col + vec3(0.04, 0.22, 0.30) * hotBoost, 0.0, 1.0);

          float alpha = clamp(axialMask * edgeMask * (0.86 + 0.14 * lick) * uIntensity, 0.0, 0.94);
          if (alpha < 0.04) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  function createExhaustCoreMaterial(pipePhase) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: {value: 0.0},
        uIntensity: {value: 1.0},
        uPhase: {value: pipePhase},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.FrontSide,
      toneMapped: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPhase;
        varying float vPlumeU;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          // Inner Mach core spans z = 0 to z = -0.0046
          float u = clamp(-position.z / 0.0046, 0.0, 1.0);
          vPlumeU = u;
          vec3 displaced = position;
          float flutter = pow(max(u, 1e-4), 1.8) * 0.00008;
          displaced.x += sin(u * 22.0 - uTime * 78.0 + uPhase) * flutter;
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
        varying float vPlumeU;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          float u = clamp(vPlumeU, 0.0, 1.0);
          vec3 viewDir = normalize(vViewPos);
          float ndotv = clamp(abs(dot(normalize(vViewNormal), viewDir)), 0.0, 1.0);

          // Crisp pulsing Mach shock diamonds inside the blue outer flame
          float machWave = 0.5 + 0.5 * cos(u * 22.0 - uTime * 54.0 + uPhase);
          float machPulse = pow(max(machWave, 1e-4), 2.4);

          float axial = smoothstep(1.0, 0.12, u);
          float coreEdge = smoothstep(0.04, 0.34, ndotv);

          vec3 coreWhiteCyan = vec3(0.90, 0.98, 1.00);
          vec3 coreElectricCyan = vec3(0.28, 0.90, 1.00);
          float hotCore = clamp(smoothstep(0.55, 0.0, u) * 0.75 + machPulse * 0.45, 0.0, 1.0);
          vec3 col = mix(coreElectricCyan, coreWhiteCyan, hotCore);

          float alpha = clamp(axial * coreEdge * (0.76 + 0.24 * machPulse) * uIntensity, 0.0, 0.96);
          if (alpha < 0.05) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  // Build crisp 2-layer supersonic jet geometry (zero blurry 4-fin overdraw!)
  function buildExhaustJetGeometry() {
    // 1. Sleek outer electric-blue flame cone from z = 0 (r = 0.42mm) to z = -7.2mm (razor tip)
    const outerCone =
        new THREE.CylinderGeometry(0.00042, 0.000015, 0.0072, 16, 10, true);
    outerCone.rotateX(Math.PI / 2);
    outerCone.translate(0, 0, -0.0036);

    // 2. Tight inner cyan-white Mach diamond needle from z = 0 (r = 0.21mm) to z = -4.6mm
    const innerCore =
        new THREE.CylinderGeometry(0.00021, 0.000012, 0.0046, 12, 8, true);
    innerCore.rotateX(Math.PI / 2);
    innerCore.translate(0, 0, -0.0023);

    return {outerCone, innerCore};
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

    const outerMat = createExhaustOuterMaterial(i * 2.15);
    const coreMat = createExhaustCoreMaterial(i * 2.15 + 0.7);

    const outerMesh = new THREE.Mesh(sharedJetGeos.outerCone, outerMat);
    outerMesh.frustumCulled = false;
    outerMesh.renderOrder = 6;
    plumeGroup.add(outerMesh);

    const coreMesh = new THREE.Mesh(sharedJetGeos.innerCore, coreMat);
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 7;
    plumeGroup.add(coreMesh);

    plumeGroup.userData.jetMat = outerMat;
    plumeGroup.userData.outerMat = outerMat;
    plumeGroup.userData.coreMat = coreMat;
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

  // Subtle rear red PointLight with bounded smooth falloff (zero close-range 1/d^2 blowout at 0.003388 scale)
  const brakeTailLight = new THREE.PointLight(0xff1024, 0.0, 0.026, 0.0);
  brakeTailLight.position.set(0, 0.0032, -0.0108);
  chassisGroup.add(brakeTailLight);

  // Subtle warm ember light under rear exhaust when sparks emit (bounded smooth falloff)
  const sparkFireLight = new THREE.PointLight(0xff6818, 0.0, 0.022, 0.0);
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
        float edgeSoft = pow(max(abs(dot(normalize(vNormal), normalize(vViewDir))), 1e-4), 1.9);
        float alpha = clamp(axial * edgeSoft * uIntensity * 0.18, 0.0, 0.22);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor * (0.90 + 0.35 * vUv.y), alpha);
      }
    `,
  });

  const headlightSpotLights = [];
  const headlightBeamCones = [];
  const headlightLenses = [];
  let targetHeadlightLevel = 0.0;
  let currentHeadlightLevel = 0.0;
  let targetProximityFactor = 1.0;
  let currentProximityFactor = 1.0;

  for (const hx of [-0.0033, 0.0033]) {
    // Do NOT attach procedural BoxGeometry headlight lenses to chassisGroup:
    // every 3D Supercar GLB has its own sculpted built-in flush headlights; procedural boxes caused
    // floating white rectangles above the headlights during crash close-ups & night/rain races.
    const targetObj = new THREE.Object3D();
    // Aim gently downward along the lane ahead (~78m reach) so the road lights cleanly without blinding car trunks
    targetObj.position.set(hx * 1.35, -0.0032, 0.24);
    chassisGroup.add(targetObj);

    // CRITICAL: decay = 0.0 prevents Three.js physical 1/d^n explosion at WORLD_UNITS_PER_METER = 0.003388
    // (where 3m = 0.01 wu previously caused 540x+ radiance white washout on close-range traffic/rival cars!)
    const spot = new THREE.SpotLight(0xf2f7ff, 0.0, 0.265, Math.PI * 0.165, 0.86, 0.0);
    spot.position.set(hx, 0.0038, 0.0094);
    spot.target = targetObj;
    spot.castShadow = false;
    spot.visible = false;
    chassisGroup.add(spot);
    headlightSpotLights.push(spot);
  }

  function applyHeadlightVisualState() {
    // Twin volumetric shafts are rendered by LibreCorsa `HeadlightCones`; keep real road spotlights only (ZERO box meshes)
    const active = !isOnTurntable && !cockpitRoadOnly && currentHeadlightLevel > 0.02;
    const spotIntensity = active ? currentHeadlightLevel * 0.44 * currentProximityFactor : 0.0;
    for (let i = 0; i < headlightSpotLights.length; i++) {
      const spot = headlightSpotLights[i];
      if (spot) {
        spot.visible = active;
        spot.intensity = spotIntensity;
      }
      const beam = headlightBeamCones[i];
      if (beam) {
        beam.visible = false;
      }
      const lens = headlightLenses[i];
      if (lens) {
        lens.visible = false;
      }
    }
    headlightBeamMat.uniforms.uIntensity.value = 0.0;
  }

  function setHeadlightIntensity(level01, snapImmediate = false) {
    const nextLevel = THREE.MathUtils.clamp(Number(level01) || 0.0, 0.0, 1.0);
    const changed =
      Math.abs(targetHeadlightLevel - nextLevel) > 1e-4 ||
      (snapImmediate && Math.abs(currentHeadlightLevel - nextLevel) > 1e-4);
    targetHeadlightLevel = nextLevel;
    if (snapImmediate && changed) {
      currentHeadlightLevel = nextLevel;
      applyHeadlightVisualState();
    }
  }

  function setHeadlightProximityFactor(factor01, snapImmediate = false) {
    const nextFactor = THREE.MathUtils.clamp(Number(factor01) || 1.0, 0.20, 1.0);
    const changed =
      Math.abs(targetProximityFactor - nextFactor) > 1e-4 ||
      (snapImmediate && Math.abs(currentProximityFactor - nextFactor) > 1e-4);
    targetProximityFactor = nextFactor;
    if (snapImmediate && changed) {
      currentProximityFactor = nextFactor;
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
        float lifeScale = smoothstep(0.0, 0.12, aLife) * (0.38 + 0.62 * pow(max(aLife, 1e-4), 0.7));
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
        float outerHalo = pow(max(1e-4, 1.0 - d * 2.0), mix(2.2, 1.3, blurLerp)) * 0.65;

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

    // Smoothly ramp twin forward headlight beams & close-range anti-washout proximity factor
    currentHeadlightLevel = THREE.MathUtils.lerp(
      currentHeadlightLevel,
      targetHeadlightLevel,
      1.0 - Math.exp(-6.0 * dt)
    );
    currentProximityFactor = THREE.MathUtils.lerp(
      currentProximityFactor,
      targetProximityFactor,
      1.0 - Math.exp(-14.0 * dt)
    );
    applyHeadlightVisualState();

    // Dynamic Day vs Night Braking Taillight Emissive & Rear Asphalt Red Reflection (plus Flush Wreck Hazard Blink):
    const isBraking = wreckHazardActive ? wreckHazardBlinkOn : Boolean(state.isBraking || state.isDrifting);
    brakeVisualLerp = wreckHazardActive
      ? (wreckHazardBlinkOn ? 1.0 : 0.0)
      : THREE.MathUtils.lerp(
          brakeVisualLerp,
          isBraking ? 1.0 : 0.0,
          1.0 - Math.exp(-18.0 * dt)
        );
    const nightFactor = THREE.MathUtils.clamp(currentHeadlightLevel, 0.0, 1.0);
    const baseTailOpacity = nightFactor * 0.44;
    const activeBrakeOpacity = THREE.MathUtils.lerp(0.42, 0.86, nightFactor);
    tailLampMat.emissiveIntensity = THREE.MathUtils.lerp(
      0.8 + nightFactor * 1.8,
      2.6 + nightFactor * 2.2,
      brakeVisualLerp
    );
    const hasSupercarHalos = Boolean(attachedCosmoCar && attachedCosmoCar.isSupercar);
    tailGlowMat.opacity =
      cockpitRoadOnly || hasSupercarHalos
        ? 0.0
        : THREE.MathUtils.lerp(baseTailOpacity, activeBrakeOpacity, brakeVisualLerp);
    const haloScale = THREE.MathUtils.lerp(1.0 + nightFactor * 0.12, 1.24 + nightFactor * 0.14, brakeVisualLerp);
    for (let i = 0; i < tailLightGlowPlanes.length; i++) {
      tailLightGlowPlanes[i].visible = !hasSupercarHalos && tailGlowMat.opacity > 0.02;
      tailLightGlowPlanes[i].scale.set(haloScale, haloScale, 1.0);
    }
    const baseRoadRedLight = nightFactor * 0.036;
    const activeRoadRedLight = THREE.MathUtils.lerp(0.018, 0.11, nightFactor);
    brakeTailLight.intensity = cockpitRoadOnly
      ? 0.0
      : THREE.MathUtils.lerp(baseRoadRedLight, activeRoadRedLight, brakeVisualLerp);
    if (attachedCosmoCar && attachedCosmoCar.setBraking) {
      attachedCosmoCar.setBraking(isBraking, wreckHazardActive ? 0.9 : nightFactor);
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

    // Keep pitch-black radial contact shadow glued flat to the road surface directly underneath the car,
    // and dynamically shrink & soften it on the asphalt plane when the car launches into the air!
    const kScaleCurrent = kartRoot.scale.y || 0.56;
    const hopH = Math.max(0.0, state.hopHeight || 0.0);
    kartShadowQuad.position.y = 0.00010 - hopH / kScaleCurrent;
    kartShadowQuad.rotation.z = -smoothDriftYaw;
    const airShadowShrink = 1.0 / (1.0 + hopH * 95.0);
    kartShadowQuad.scale.set(
      airShadowShrink,
      airShadowShrink,
      1.0
    );
    if (kartShadowQuad.material) {
      kartShadowQuad.material.opacity = Math.max(0.08, 0.96 * Math.exp(-hopH * 65.0));
    }
    if (attachedCosmoCar && attachedCosmoCar.updateContactShadow) {
      // Dynamic per-wheel weight transfer: braking/dive loads fronts, accel/squat loads rears, roll loads outer tyres
      const pitchShift = THREE.MathUtils.clamp(smoothChassisPitch * 5.2, -0.34, 0.34);
      const rollShift = THREE.MathUtils.clamp(smoothBodyRoll * 4.2, -0.32, 0.32);
      const landBoost = squashFactor * 0.28;
      const flLoad = THREE.MathUtils.clamp(1.0 + pitchShift - rollShift + landBoost, 0.30, 1.45);
      const frLoad = THREE.MathUtils.clamp(1.0 + pitchShift + rollShift + landBoost, 0.30, 1.45);
      const rlLoad = THREE.MathUtils.clamp(1.0 - pitchShift - rollShift + landBoost, 0.30, 1.45);
      const rrLoad = THREE.MathUtils.clamp(1.0 - pitchShift + rollShift + landBoost, 0.30, 1.45);
      attachedCosmoCar.updateContactShadow(flLoad, frLoad, rlLoad, rrLoad, hopH, kScaleCurrent);
    }

    // 4. Small, Tight Twin Blue Exhaust Flames:
    // Anchor strictly inside the rear exhaust tips and ignite ONLY while holding the Gas pedal,
    // vanishing immediately when the Gas pedal is released!
    const absSpeed = Math.abs(state.speed || 0);
    const isMoving = absSpeed > 0.015 && !state.countdownLocked;
    const isShockwave = !isIdleShowroom && isMoving && (state.shockwaveTimer || 0) > 0;
    const isGasFlameActive =
      !isIdleShowroom &&
      !state.countdownLocked &&
      Boolean(state.isAccelerating) &&
      !state.isBraking &&
      absSpeed > 0.025;
    const isBoosting = isGasFlameActive;
    const showFlames = !isIdleShowroom && !cockpitRoadOnly && isGasFlameActive;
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

    // Detect fresh Gas ignition edge for crisp twin exhaust pop
    const wasBoostingPrev = Boolean(kartRoot.userData._wasBoostingPrev);
    if (showFlames && !wasBoostingPrev) {
      kartRoot.userData._nitroKickTimer = 0.16;
    }
    kartRoot.userData._wasBoostingPrev = showFlames;
    const nitroKickTimer = Math.max(0.0, (kartRoot.userData._nitroKickTimer || 0.0) - dt);
    kartRoot.userData._nitroKickTimer = nitroKickTimer;
    const kickPop = nitroKickTimer > 0 ? (nitroKickTimer / 0.16) * 0.18 : 0.0;

    // Fast ignition & instant cut-off when Gas pedal is released
    const flameTargetEnv = showFlames ? 1.0 : 0.0;
    const flameEnvRate = flameTargetEnv > smoothFlameEnv ? 30.0 : 42.0;
    smoothFlameEnv = THREE.MathUtils.lerp(
      smoothFlameEnv,
      flameTargetEnv,
      1.0 - Math.exp(-flameEnvRate * dt)
    );
    const speedNormForFlame = THREE.MathUtils.clamp(absSpeed / 0.195, 0.0, 1.15);
    const targetSpeedLen = 0.36 + speedNormForFlame * 0.24;
    smoothFlameSpeedLen = THREE.MathUtils.lerp(
      smoothFlameSpeedLen,
      targetSpeedLen,
      1.0 - Math.exp(-14.0 * dt)
    );

    const flameVisibleNow = showFlames && smoothFlameEnv > 0.06 && !cockpitRoadOnly && !isIdleShowroom;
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
        0.94 +
        0.09 * Math.sin(tSec * 78.0 + phase) +
        0.06 * Math.cos(tSec * 124.0 - phase * 1.4);
      const rScale =
        (0.84 + kickPop * 0.14 + 0.04 * Math.sin(tSec * 64.0 + phase)) *
        (0.76 + 0.24 * smoothFlameEnv);
      const zScale =
        (smoothFlameSpeedLen * 1.15 + kickPop * 0.16) *
        (0.92 + 0.10 * crackle) *
        smoothFlameEnv;
      pGroup.scale.set(rScale, rScale, Math.max(0.12, zScale));
      const flameIntensity = Math.min(1.0, (0.88 + kickPop * 0.20) * crackle * smoothFlameEnv);
      if (pGroup.userData.outerMat) {
        pGroup.userData.outerMat.uniforms.uTime.value = tSec;
        pGroup.userData.outerMat.uniforms.uIntensity.value = flameIntensity;
      }
      if (pGroup.userData.coreMat) {
        pGroup.userData.coreMat.uniforms.uTime.value = tSec;
        pGroup.userData.coreMat.uniforms.uIntensity.value = flameIntensity;
      }
    }

    // 5. Emit & step hot-metal sparks strictly on genuine car/wall impacts (keep Gas flames clean & crisp)
    const kScale = kartRoot.scale.x || 0.58;
    sparkMat.uniforms.uSparkScale.value = kScale;

    const isSpinOrImpact = !isIdleShowroom && (state.carImpactTimer || 0) > 0;
    const isNitroBackfire = false;
    const isEmitting = !isIdleShowroom && !state.countdownLocked && isSpinOrImpact;
    const baseEmitCount = isSpinOrImpact ? 5 : 0;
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
  let activePreviewRequestId = 0;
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
    const bounds = getActiveCarBounds();
    if (bounds && underbodyNeon.setCarFootprint) {
      underbodyNeon.setCarFootprint(bounds.width, bounds.length);
    }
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
      nightMix: isIdleShowroom ? currentShowroomNightMix : 1.0,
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
      // Show dual-layer soft contact AO + 4 tyre pads in BOTH Lobby and Garage (and on track!)
      const showInternalShadow = !cockpitRoadOnly;
      if (attachedCosmoCar.contactShadowMesh) {
        attachedCosmoCar.contactShadowMesh.visible = showInternalShadow;
      } else {
        attachedCosmoCar.assemblyRoot.traverse((c) => {
          if (c.userData && (c.userData.isContactShadowRig || c.userData.isContactShadow)) {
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

    // Strictly keep all procedural base-kart parts/fallback geometry hidden whenever any 3D car model is active
    for (const part of proceduralParts) {
      if (part) part.visible = false;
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
      if (changed) {
        for (const pGroup of flameCones) {
          if (pGroup) pGroup.visible = false;
        }
        smoothFlameEnv = 0.0;
        sparkFireLight.intensity = 0.0;
        brakeTailLight.intensity = 0.0;
        driftSmokeMesh.visible = false;
        sparkPoints.visible = false;
        smoothRotorHeat = 0.0;
        smoothRotorChargeMix = 0.0;
        if (attachedCosmoCar) {
          if (attachedCosmoCar.setBraking) attachedCosmoCar.setBraking(false);
          if (attachedCosmoCar.setDriftRotorHeat) attachedCosmoCar.setDriftRotorHeat(0.0, 0.0);
        }
      }
      if (hadActiveSparks || sparkPoints.visible) {
        sparkLifeAttr.fill(0.0);
        for (let i = 0; i < sparkCount; i++) {
          sparkAges[i] = 999;
          sparkPositions[i * 3 + 1] = -10.0;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkGeo.attributes.aLife.needsUpdate = true;
        hadActiveSparks = false;
        sparkPoints.visible = false;
      }
    }

    if (changed) {
      applyHeadlightVisualState();
    }
  }

  const isMobileRuntime =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (typeof window !== 'undefined' &&
        ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0) &&
        Math.min(window.innerWidth || 1024, window.innerHeight || 1024) <= 920));
  // Cap resident garage cars cleanly (3 on mobile / 5 on desktop) to prevent Android ANR & VRAM OOM during rapid car browsing
  const MAX_CACHED_GARAGE_CARS = isMobileRuntime ? 3 : 5;
  let onCarCachedCallback = null;
  let onCarAttachedCallback = null;
  let currentShowroomNightMix = 0.0;
  let lastNightMixApplied = -1.0;
  let lastNightMixCar = null;
  let pendingLoadAbortController = null;

  function setOnCarCachedCallback(cb) {
    onCarCachedCallback = typeof cb === 'function' ? cb : null;
  }

  function setOnCarAttachedCallback(cb) {
    onCarAttachedCallback = typeof cb === 'function' ? cb : null;
  }

  let lastAllowFloorPools = false;
  let currentAllowFloorPools = false;

  function setShowroomNightMix(mix = 0.0, allowHeadlightFloorPools = false) {
    const nextMix = THREE.MathUtils.clamp(Number(mix) || 0.0, 0.0, 1.0);
    const nextAllowPools = Boolean(allowHeadlightFloorPools);
    currentShowroomNightMix = nextMix;
    currentAllowFloorPools = nextAllowPools;
    if (underbodyNeon.isEnabled && underbodyNeon.isEnabled()) {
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
        nightMix: nextMix,
      });
    }
    if (
      attachedCosmoCar &&
      attachedCosmoCar === lastNightMixCar &&
      Math.abs(nextMix - lastNightMixApplied) < 1e-4 &&
      nextAllowPools === lastAllowFloorPools
    ) {
      return;
    }
    lastNightMixCar = attachedCosmoCar || null;
    lastNightMixApplied = nextMix;
    lastAllowFloorPools = nextAllowPools;
    if (attachedCosmoCar && attachedCosmoCar.setShowroomNightMix) {
      attachedCosmoCar.setShowroomNightMix(nextMix, nextAllowPools);
    }
  }

  function touchGarageCarLru(carId, instance) {
    // Re-insert so Map iteration order tracks least-recently-used -> most-recently-used
    if (cachedCosmoCars.has(carId)) {
      cachedCosmoCars.delete(carId);
    }
    cachedCosmoCars.set(carId, instance);
  }

  function evictExcessGarageCars(protectedCarId) {
    if (cachedCosmoCars.size <= MAX_CACHED_GARAGE_CARS) return;
    for (const [evictId, evictInst] of cachedCosmoCars.entries()) {
      if (cachedCosmoCars.size <= MAX_CACHED_GARAGE_CARS) break;
      if (evictId === protectedCarId || evictInst === attachedCosmoCar) continue;
      cachedCosmoCars.delete(evictId);
      if (evictInst?.assemblyRoot && evictInst.assemblyRoot.parent === chassisGroup) {
        chassisGroup.remove(evictInst.assemblyRoot);
      }
      try {
        evictInst?.dispose?.();
      } catch (_err) {
        // ignore disposal edge cases
      }
      // Dispose raw GLB buffers/textures for evicted unused car so mobile Android VRAM stays bounded
      try {
        evictCosmoGlbCache(evictId);
      } catch (_err) {
        // ignore if still referenced by rivals
      }
    }
  }

  function abortPendingCarLoad(exceptCarId = null) {
    const keepId = exceptCarId ? normalizeCarId(exceptCarId) : null;
    if (pendingAttachCarId && pendingAttachCarId !== keepId) {
      try {
        abortCosmoLoad(pendingAttachCarId);
      } catch (_err) {
        // ignore
      }
      inflightCosmoLoads.delete(pendingAttachCarId);
      if (pendingLoadAbortController) {
        try {
          pendingLoadAbortController.abort();
        } catch (_err) {
          // ignore
        }
        pendingLoadAbortController = null;
      }
      pendingAttachCarId = null;
      pendingAttachPromise = null;
    }
  }

  function isCarCached(carId) {
    const normId = normalizeCarId(carId);
    if (normId === 's64') return Boolean(attachedS64Car);
    return cachedCosmoCars.has(normId);
  }

  function getOrCreateCachedCosmoCar(targetCarId, paintHex = null, loadOpts = null) {
    const existing = cachedCosmoCars.get(targetCarId);
    if (existing) {
      touchGarageCarLru(targetCarId, existing);
      return Promise.resolve(existing);
    }
    const pending = inflightCosmoLoads.get(targetCarId);
    if (pending) {
      return pending;
    }
    const protectedKeys = [targetCarId];
    if (attachedCosmoCar?.carId) protectedKeys.push(attachedCosmoCar.carId);
    const loadPromise = createCosmoCarInstance(targetCarId, paintHex, {
      signal: loadOpts?.signal || null,
      protectedKeys,
    })
      .then((instance) => {
        inflightCosmoLoads.delete(targetCarId);
        // Cache contact shadow node once and measure exact 3D bounding box (excluding contact shadow plane)
        let contactShadowNode = null;
        const bbox = new THREE.Box3();
        const meshBox = new THREE.Box3();
        instance.assemblyRoot.updateMatrixWorld(true);
        instance.assemblyRoot.traverse((c) => {
          if (c.userData && c.userData.isContactShadowRig) {
            contactShadowNode = c;
          } else if (c.userData && c.userData.isContactShadow) {
            if (!contactShadowNode) contactShadowNode = c;
          } else if (c.isMesh && c.geometry) {
            c.geometry.computeBoundingBox();
            if (c.geometry.boundingBox) {
              meshBox.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld);
              bbox.union(meshBox);
            }
          }
        });
        const sizeVec = new THREE.Vector3(0.0094, 0.0062, 0.0212);
        let minY = 0.0;
        if (!bbox.isEmpty()) {
          bbox.getSize(sizeVec);
          minY = bbox.min.y;
        }
        instance.bounds = {
          width: Math.max(0.006, sizeVec.x),
          height: Math.max(0.0045, sizeVec.y),
          length: Math.max(0.015, sizeVec.z),
          minY: Number.isFinite(minY) ? minY : 0.0,
        };
        instance.contactShadowMesh = contactShadowNode;
        instance.lastAppliedPaint = paintHex ?? null;
        instance.assemblyRoot.visible = false;
        touchGarageCarLru(targetCarId, instance);
        chassisGroup.add(instance.assemblyRoot);
        evictExcessGarageCars(targetCarId);
        if (onCarCachedCallback) {
          try {
            onCarCachedCallback(targetCarId, instance);
          } catch (_err) {
            // ignore hook error
          }
        }
        return instance;
      })
      .catch((err) => {
        inflightCosmoLoads.delete(targetCarId);
        throw err;
      });
    inflightCosmoLoads.set(targetCarId, loadPromise);
    return loadPromise;
  }

  const carLoadStateListeners = new Set();
  let currentLoadingCarId = null;

  function emitCarLoadState(loading, carId) {
    currentLoadingCarId = loading ? carId : null;
    for (const cb of carLoadStateListeners) {
      try {
        cb({ loading: Boolean(loading), carId: carId || null });
      } catch (_err) {
        // ignore listener errors
      }
    }
  }

  function onCarLoadStateChange(cb) {
    if (typeof cb !== 'function') return () => {};
    carLoadStateListeners.add(cb);
    try {
      cb({ loading: Boolean(currentLoadingCarId), carId: currentLoadingCarId });
    } catch (_err) {
      // ignore
    }
    return () => {
      carLoadStateListeners.delete(cb);
    };
  }

  function prefetchGarageCar(carId) {
    const normId = normalizeCarId(carId);
    if (!normId || normId === 's64') return Promise.resolve(null);
    if (cachedCosmoCars.has(normId) || inflightCosmoLoads.has(normId)) {
      return Promise.resolve(cachedCosmoCars.get(normId) || inflightCosmoLoads.get(normId) || null);
    }
    return getOrCreateCachedCosmoCar(normId, null).catch(() => null);
  }

  let backgroundPrewarmPromise = null;
  let prewarmQueue = [];
  const DEFAULT_PREWARM_CAR_IDS = [
    'scion_gt',
    'gtr_18',
    'velocity_v12',
    'hyper_01',
    'titan_ss_70',
    'lemans_proto',
    'razor_f82',
    'solstice_ie',
    'apex_g82',
    'ferrari',
    'silver_arrow',
    'valkyr_aero',
    'v12_goblin',
  ];

  function waitNextUiSlice(delayMs = 16) {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => setTimeout(resolve, delayMs));
      } else {
        setTimeout(resolve, delayMs);
      }
    });
  }

  function mergePrewarmQueue(carIds) {
    const incoming = Array.isArray(carIds) && carIds.length > 0 ? carIds : DEFAULT_PREWARM_CAR_IDS;
    const seen = new Set();
    const merged = [];
    for (const rawId of [...incoming, ...prewarmQueue, ...DEFAULT_PREWARM_CAR_IDS]) {
      const normId = normalizeCarId(rawId);
      if (!normId || normId === 's64' || seen.has(normId) || cachedCosmoCars.has(normId)) continue;
      seen.add(normId);
      merged.push(normId);
    }
    prewarmQueue = merged;
  }

  function prewarmAllGarageCars(carIds = DEFAULT_PREWARM_CAR_IDS) {
    // On mobile, never bulk-prewarm all 9 heavy supercars in the background (prevents ANR & VRAM OOM!).
    // Cars load smoothly on-demand with clean LRU eviction when browsed in the Garage.
    if (isMobileRuntime) {
      return Promise.resolve(Array.from(cachedCosmoCars.keys()));
    }
    const cappedIds = (Array.isArray(carIds) && carIds.length > 0 ? carIds : DEFAULT_PREWARM_CAR_IDS).slice(
      0,
      MAX_CACHED_GARAGE_CARS
    );
    mergePrewarmQueue(cappedIds);
    if (backgroundPrewarmPromise) return backgroundPrewarmPromise;

    backgroundPrewarmPromise = (async () => {
      while (prewarmQueue.length > 0 && cachedCosmoCars.size < MAX_CACHED_GARAGE_CARS) {
        const nextId = prewarmQueue.shift();
        if (!nextId || cachedCosmoCars.has(nextId)) continue;

        await getOrCreateCachedCosmoCar(nextId, null).catch(() => null);
        // Yield cleanly across 2 rAF slices between car builds so 60 FPS turntable & Garage clicks stay instant!
        await waitNextUiSlice(28);
      }
      return Array.from(cachedCosmoCars.keys());
    })().finally(() => {
      backgroundPrewarmPromise = null;
    });
    return backgroundPrewarmPromise;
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

  let pendingAttachCarId = null;
  let pendingAttachPromise = null;
  let pendingLoadTimeoutId = null;

  function clearPendingLoadTimeout() {
    if (pendingLoadTimeoutId !== null) {
      clearTimeout(pendingLoadTimeoutId);
      pendingLoadTimeoutId = null;
    }
  }

  async function attachCosmoCar(carId = 'coupe', paintHex = null) {
    const normId = normalizeCarId(carId);
    const resolvedPaint = paintHex !== undefined ? paintHex : currentPaintHex;

    if (normId === 's64') {
      if (attachedS64Car) {
        activePreviewRequestId++;
        clearPendingLoadTimeout();
        pendingAttachCarId = null;
        pendingAttachPromise = null;
        attachedS64Car.setConfiguration({
          bodyId: 'kit1',
          rimId: currentRimId,
          spoilerId: currentSpoilerId,
          paintHex: resolvedPaint,
        });
        syncActiveCarVisibility();
        emitCarLoadState(false, 's64');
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
      activePreviewRequestId++;
      clearPendingLoadTimeout();
      abortPendingCarLoad(targetCarId);
      touchGarageCarLru(targetCarId, cached);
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
      if (cached.setShowroomNightMix) {
        cached.setShowroomNightMix(
          isIdleShowroom ? currentShowroomNightMix : 0.0,
          isIdleShowroom ? currentAllowFloorPools : false
        );
      }
      syncActiveCarVisibility();
      emitCarLoadState(false, targetCarId);
      if (onCarAttachedCallback) {
        try {
          onCarAttachedCallback(targetCarId, cached);
        } catch (_err) {
          // ignore attach callback error
        }
      }
      return cached;
    }

    if (pendingAttachCarId === targetCarId && pendingAttachPromise) {
      return pendingAttachPromise;
    }

    // Cancel any stale in-flight GLB load before starting the new car load
    abortPendingCarLoad(targetCarId);

    const reqId = ++activePreviewRequestId;
    const abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    pendingLoadAbortController = abortController;
    clearPendingLoadTimeout();
    pendingAttachCarId = targetCarId;
    emitCarLoadState(true, targetCarId);

    // Guarantee loading overlay hides even if an underlying loader stalls past timeout
    pendingLoadTimeoutId = setTimeout(() => {
      if (reqId === activePreviewRequestId) {
        emitCarLoadState(false, targetCarId);
        if (pendingAttachCarId === targetCarId) {
          pendingAttachCarId = null;
          pendingAttachPromise = null;
          pendingLoadAbortController = null;
        }
      }
      pendingLoadTimeoutId = null;
    }, 8000);

    const loadTask = (async () => {
      try {
        const cosmoInstance = await getOrCreateCachedCosmoCar(targetCarId, resolvedPaint, {
          signal: abortController?.signal || null,
        });
        if (reqId !== activePreviewRequestId || abortController?.signal?.aborted) {
          // Discard stale visual attachment cleanly
          cosmoInstance.assemblyRoot.visible = false;
          return cosmoInstance;
        }
        if (attachedCosmoCar && attachedCosmoCar !== cosmoInstance) {
          attachedCosmoCar.assemblyRoot.visible = false;
        }
        attachedCosmoCar = cosmoInstance;
        syncCosmoCustomVisuals(
          cosmoInstance,
          currentPaintHex,
          currentPaintFinish,
          currentRimId,
          currentSpoilerId,
          currentUpgradeLevels
        );
        if (cosmoInstance.setShowroomNightMix) {
          cosmoInstance.setShowroomNightMix(
            isIdleShowroom ? currentShowroomNightMix : 0.0,
            isIdleShowroom ? currentAllowFloorPools : false
          );
        }
        syncActiveCarVisibility();
        if (onCarAttachedCallback) {
          try {
            onCarAttachedCallback(targetCarId, cosmoInstance);
          } catch (_err) {
            // ignore attach callback error
          }
        }
        return cosmoInstance;
      } catch (err) {
        if (err?.name !== 'AbortError') {
          console.warn('attachCosmoCar error:', err);
        }
      } finally {
        if (reqId === activePreviewRequestId) {
          clearPendingLoadTimeout();
          emitCarLoadState(false, targetCarId);
          pendingLoadAbortController = null;
        }
        if (reqId === activePreviewRequestId && pendingAttachCarId === targetCarId) {
          pendingAttachCarId = null;
          pendingAttachPromise = null;
        }
      }
    })();

    pendingAttachPromise = loadTask;
    return loadTask;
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
          float kGrazing = pow( max( 1.0 - kNdotV, 1e-4 ), 2.15 );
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
  let wreckHazardActive = false;
  let wreckHazardBlinkOn = false;

  function setWreckHazardBlink(active, blinkOn = false) {
    const nextActive = Boolean(active);
    const nextBlink = nextActive && Boolean(blinkOn);
    if (wreckHazardActive === nextActive && wreckHazardBlinkOn === nextBlink) return;
    wreckHazardActive = nextActive;
    wreckHazardBlinkOn = nextBlink;
    if (attachedCosmoCar && attachedCosmoCar.setBraking) {
      attachedCosmoCar.setBraking(nextBlink, nextActive ? 0.9 : currentHeadlightLevel);
    }
    tailLampMat.emissiveIntensity = nextActive ? (nextBlink ? 4.2 : 0.45) : 0.8 + currentHeadlightLevel * 1.8;
    brakeTailLight.intensity = cockpitRoadOnly
      ? 0.0
      : nextActive
        ? (nextBlink ? 0.09 : 0.0)
        : currentHeadlightLevel * 0.036;
  }

  function setParticleQuality(tier) {
    if (tier === 'low') sparkQualityScale = 0.3;
    else if (tier === 'medium') sparkQualityScale = 0.65;
    else sparkQualityScale = 1.0;
  }

  function setUnderbodyGlow(underbodyId = 'none') {
    const bounds = getActiveCarBounds();
    if (bounds && underbodyNeon.setCarFootprint) {
      underbodyNeon.setCarFootprint(bounds.width, bounds.length);
    }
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
      nightMix: isIdleShowroom ? currentShowroomNightMix : 1.0,
    });
  }

  function setDriverProfileCosmetics({
    plateText = 'SAM',
    plateStyleId = 'classic_white',
    underbodyId = 'none',
  } = {}) {
    drawLicensePlateCanvas(plateText, plateStyleId);
    setUnderbodyGlow(underbodyId);
  }

  function getActiveCarBounds() {
    if (attachedCosmoCar && attachedCosmoCar.bounds) {
      return attachedCosmoCar.bounds;
    }
    return {
      width: 0.0094,
      height: 0.0062,
      length: 0.0212,
      minY: 0.0,
    };
  }

  function getActiveCarAssemblyRoot() {
    if (attachedCosmoCar && attachedCosmoCar.assemblyRoot) {
      return attachedCosmoCar.assemblyRoot;
    }
    if (attachedS64Car && attachedS64Car.assemblyRoot) {
      return attachedS64Car.assemblyRoot;
    }
    return attachedGlbScene || null;
  }

  function getActiveExhaustSockets() {
    if (Array.isArray(attachedCosmoCar?.exhaustSockets) && attachedCosmoCar.exhaustSockets.length > 0) {
      return attachedCosmoCar.exhaustSockets.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }));
    }
    const nozzle = attachedCosmoCar?.exhaustNozzlePos;
    if (nozzle && Number.isFinite(nozzle.x) && Number.isFinite(nozzle.y) && Number.isFinite(nozzle.z)) {
      return [
        { x: -Math.abs(nozzle.x), y: nozzle.y, z: nozzle.z },
        { x: Math.abs(nozzle.x), y: nozzle.y, z: nozzle.z },
      ];
    }
    return null;
  }

  function setRimFinish(finishId = 'stock', bodyHex = null) {
    if (attachedCosmoCar && typeof attachedCosmoCar.setRimFinish === 'function') {
      attachedCosmoCar.setRimFinish(finishId, bodyHex);
    }
  }

  function setDrlTint(tint = 'white') {
    if (attachedCosmoCar && typeof attachedCosmoCar.setDrlTint === 'function') {
      attachedCosmoCar.setDrlTint(tint);
    }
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
    setHeadlightProximityFactor,
    setWreckHazardBlink,
    setCockpitRoadOnly,
    setIdleShowroomMode,
    setBodyKit,
    setCustomParts,
    setDriverProfileCosmetics,
    setUnderbodyGlow,
    setHologramRespawnIntensity,
    setS64LazyLoader,
    updateWheels,
    updateKartVisuals,
    attachGlbKart,
    attachS64ModularCar,
    attachCosmoCar,
    prefetchGarageCar,
    isCarCached,
    abortPendingCarLoad,
    onCarLoadStateChange,
    prewarmAllGarageCars,
    setAllCachedCarsVisibleForCompile,
    setOnCarCachedCallback,
    setOnCarAttachedCallback,
    setShowroomNightMix,
    getActiveCarBounds,
    getActiveCarAssemblyRoot,
    getActiveExhaustSockets,
    setRimFinish,
    setDrlTint,
  };
}
