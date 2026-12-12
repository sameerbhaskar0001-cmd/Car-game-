import * as THREE from 'three';
import { WEATHER_LIGHTING_PRESETS, normalizeWeatherMode } from './WeatherSystem.js';
import { computeSlowRoadsHorizonColor } from './SlowRoadsWorldBuilder.js';

/**
 * Creates the V3.0/V4.0 Golden-Hour Window Sunlight (3200K, #ffb84d -> #ffe8a3),
 * 10 Overlapping Diagonal Volumetric Sunbeam Shafts + 4 Striated God-Ray Curtains,
 * Multi-Light Warm Golden-Hour Illumination (Window Bounce, Golden Fill, Keyboard Cyan Backlight),
 * 2,000 Floating Golden Dust Motes with bokeh sparkle shader,
 * and Vivid Electric-Blue (#1e6bff) Microphone Spot/Aura Lighting with Zero Specular Orbs.
 */
export function buildGoldenHourAtmosphere(scene) {
  const atmosphereGroup = new THREE.Group();
  atmosphereGroup.name = 'GoldenHourAtmosphere';

  // -------------------------------------------------------------------------
  // 1. WARM NIGHT-TIME DESK LAMP KEY ILLUMINATION + OPTIONAL GOLDEN-HOUR SUNLIGHT
  //    Default sunScale = 0.00x (Night Scene), defaultLampScale = 1.15x (Warm/Orange Desk Lamp Key Light)
  // -------------------------------------------------------------------------
  const defaultSunScale = 0.0;
  const defaultLampScale = 1.15;

  const hemiLight = new THREE.HemisphereLight(
    0x435688,
    0x1d1714,
    0.22 + 0.06 * defaultLampScale + 0.35 * defaultSunScale
  );
  atmosphereGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffdf8, 0.85 * defaultSunScale);
  // Expanded shadow half-extent (~60.5m at WORLD_UNITS_PER_METER = 0.003388) so player + traffic
  // shadows stay crisp ~60-90m ahead down the highway instead of cutting off at 14m!
  const DEFAULT_SUN_SHADOW_HALF_EXTENT = 0.205;
  const DRIFT_SUN_SHADOW_HALF_EXTENT = 0.165;
  let _activeShadowHalfExtent = DEFAULT_SUN_SHADOW_HALF_EXTENT;
  const _isMobileShadowEnv =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (typeof window !== 'undefined' &&
        ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0) &&
        Math.min(window.innerWidth || 1024, window.innerHeight || 1024) <= 920));
  const _isLowMemShadowEnv =
    typeof navigator !== 'undefined' &&
    ((typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4) ||
      (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4));
  let _currentSunShadowMapSize = _isLowMemShadowEnv ? 512 : _isMobileShadowEnv ? 1024 : 2048;
  sunLight.position.set(0.32, 0.78, -0.44);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = _currentSunShadowMapSize;
  sunLight.shadow.mapSize.height = _currentSunShadowMapSize;
  sunLight.shadow.camera.near = 0.05;
  sunLight.shadow.camera.far = 1.65;
  sunLight.shadow.camera.left = -_activeShadowHalfExtent;
  sunLight.shadow.camera.right = _activeShadowHalfExtent;
  sunLight.shadow.camera.top = _activeShadowHalfExtent;
  sunLight.shadow.camera.bottom = -_activeShadowHalfExtent;
  sunLight.shadow.bias = -0.00042;
  sunLight.shadow.normalBias = 0.0014;
  sunLight.shadow.radius = _currentSunShadowMapSize <= 1024 ? 1.5 : 2.0;
  sunLight.shadow.autoUpdate = true;
  sunLight.shadow.needsUpdate = true;
  sunLight.visible = defaultSunScale > 0.005;

  function setShadowQuality(tier = 'high') {
    const nextSize =
      tier === 'low'
        ? 512
        : tier === 'medium' || _isMobileShadowEnv
        ? 1024
        : 2048;
    if (nextSize === _currentSunShadowMapSize) return;
    _currentSunShadowMapSize = nextSize;
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
    sunLight.shadow.mapSize.width = nextSize;
    sunLight.shadow.mapSize.height = nextSize;
    sunLight.shadow.radius = nextSize <= 1024 ? 1.5 : 2.0;
    sunLight.shadow.needsUpdate = true;
  }

  function setSunShadowExtent(
    halfExtent,
    bias = -0.00042,
    normalBias = 0.0014,
    near = 0.05,
    far = 1.65,
    radius = 2.0
  ) {
    if (
      Math.abs(_activeShadowHalfExtent - halfExtent) < 1e-6 &&
      Math.abs(sunLight.shadow.bias - bias) < 1e-7 &&
      Math.abs(sunLight.shadow.normalBias - normalBias) < 1e-7
    ) {
      return;
    }
    _activeShadowHalfExtent = halfExtent;
    sunLight.shadow.camera.near = near;
    sunLight.shadow.camera.far = far;
    sunLight.shadow.camera.left = -halfExtent;
    sunLight.shadow.camera.right = halfExtent;
    sunLight.shadow.camera.top = halfExtent;
    sunLight.shadow.camera.bottom = -halfExtent;
    sunLight.shadow.camera.updateProjectionMatrix();
    sunLight.shadow.bias = bias;
    sunLight.shadow.normalBias = normalBias;
    sunLight.shadow.radius = radius;
    sunLight.shadow.needsUpdate = true;
  }
  atmosphereGroup.add(sunLight);
  atmosphereGroup.add(sunLight.target);

  // Warm Window Area/Bounce Light moved behind the monitor (z = -0.42 < -0.233)
  const windowGlowLight = new THREE.PointLight(
    0xffbe58,
    0.50 * defaultSunScale,
    1.8,
    1.2
  );
  windowGlowLight.position.set(0.0, 0.46, -0.42);
  windowGlowLight.visible = defaultSunScale > 0.005;
  atmosphereGroup.add(windowGlowLight);

  // Warm Front-Left Fill Light
  const goldenFillLight = new THREE.DirectionalLight(
    0xffc978,
    0.24 * defaultSunScale
  );
  goldenFillLight.position.set(-0.55, 0.52, 0.35);
  goldenFillLight.visible = defaultSunScale > 0.005;
  atmosphereGroup.add(goldenFillLight);

  // Golden-hour counter-rim (completely off at night so it never washes out desk/room shadows)
  const rimLight = new THREE.DirectionalLight(0xffa652, 0.22 * defaultSunScale);
  rimLight.position.set(-0.38, 0.48, 0.62);
  rimLight.visible = defaultSunScale > 0.005;
  atmosphereGroup.add(rimLight);
  const roomFillLight = rimLight;

  // Primary Warm Key-Light Desk Lamp (Sector 4, casting crisp diagonal shadows across the desk!)
  const lampTarget = new THREE.Object3D();
  lampTarget.position.set(-0.09, 0.0, 0.065);
  atmosphereGroup.add(lampTarget);

  const lampKeyLight = new THREE.SpotLight(
    0xffb266,
    2.55 * defaultLampScale,
    1.68,
    Math.PI * 0.31,
    0.78,
    1.85
  );
  lampKeyLight.position.set(0.352, 0.355, -0.085);
  lampKeyLight.target = lampTarget;
  // Do NOT allocate an unused 512x512 SpotLight shadow map outdoors (only enabled if indoor desk mode runs)
  lampKeyLight.castShadow = false;
  lampKeyLight.shadow.mapSize.width = 512;
  lampKeyLight.shadow.mapSize.height = 512;
  lampKeyLight.shadow.camera.near = 0.06;
  lampKeyLight.shadow.camera.far = 1.35;
  lampKeyLight.shadow.bias = -0.00035;
  lampKeyLight.shadow.normalBias = 0.0012;
  lampKeyLight.shadow.radius = 1.15;
  lampKeyLight.shadow.autoUpdate = false;
  lampKeyLight.shadow.needsUpdate = false;
  atmosphereGroup.add(lampKeyLight);

  // Warm orange diffuser surface aura around the lamp head & corkscrew
  const lampGlowPoint = new THREE.PointLight(0xff9438, 0.38 * defaultLampScale, 0.42, 1.75);
  lampGlowPoint.position.set(0.342, 0.345, -0.062);
  atmosphereGroup.add(lampGlowPoint);

  // Localized Cyan Keyboard RGB Backlight tight to keycap deck so it doesn't wash out front coaster truss shadows
  const kbBacklight = new THREE.PointLight(0x00e5ff, 0.24, 0.16, 2.0);
  kbBacklight.position.set(-0.161, 0.018, 0.118);
  atmosphereGroup.add(kbBacklight);

  // -------------------------------------------------------------------------
  // 2. LOCALIZED ELECTRIC-BLUE MICROPHONE LED RING GLOW (#1868ff)
  // -------------------------------------------------------------------------
  const micPos = new THREE.Vector3(-0.025, 0.105, -0.045);

  // Zeroed/short-range point light (distance = 0.09, intensity = 0.0) so no blue dot reflects on the monitor screen!
  // Marked visible = false so Three.js excludes it from the per-pixel PBR point-light loop.
  const micPointLight = new THREE.PointLight(0x1e6bff, 0.0, 0.09, 1.8);
  micPointLight.position.copy(micPos);
  micPointLight.visible = false;
  atmosphereGroup.add(micPointLight);

  const micSpotTarget = new THREE.Object3D();
  micSpotTarget.position.set(-0.015, 0.0, -0.025);
  atmosphereGroup.add(micSpotTarget);

  const micSpotLight = new THREE.SpotLight(
    0x1868ff,
    0.48,
    0.28,
    Math.PI * 0.36,
    0.85,
    1.5
  );
  micSpotLight.position.copy(micPos);
  micSpotLight.target = micSpotTarget;
  atmosphereGroup.add(micSpotLight);

  // Disabled micAuraCone (kept as hidden/zero-opacity reference so no translucent blue cone floats on the desk)
  const micAuraUniforms = {
    uColor: { value: new THREE.Color(0x1e6bff) },
    uIntensity: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const micAuraMat = new THREE.MeshBasicMaterial({
    color: 0x1e6bff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const micAuraCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.01, 0.01, 8, 1, true),
    micAuraMat
  );
  micAuraCone.position.set(-0.025, 0.048, -0.038);
  micAuraCone.visible = false;

  // -------------------------------------------------------------------------
  // 3. 3D VOLUMETRIC GOLDEN-HOUR WINDOW SUNBEAM SHAFTS & STRIATED GOD-RAY CURTAINS
  //    10 rich diagonal golden-hour shafts (rTop: 0.055..0.095, rBot: 0.16..0.26,
  //    baseOpacity: 0.042..0.065) streaming from upper-left/rear window at ~38°
  //    down and to the right, PLUS 4 wide soft diagonal god-ray planes!
  // -------------------------------------------------------------------------
  const sunbeamUniforms = {
    uColorWarm: { value: new THREE.Color(0xffb84d) },
    uColorCore: { value: new THREE.Color(0xffe8a3) },
    uIntensity: { value: defaultSunScale },
    uTime: { value: 0.0 },
  };

  function createSunbeamConeMaterial(baseOpacity) {
    const compensatedOpacity = baseOpacity * 1.62;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColorWarm: sunbeamUniforms.uColorWarm,
        uColorCore: sunbeamUniforms.uColorCore,
        uIntensity: sunbeamUniforms.uIntensity,
        uTime: sunbeamUniforms.uTime,
        uBaseOpacity: { value: compensatedOpacity },
      },
      transparent: true,
      opacity: compensatedOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mvPos = viewMatrix * worldPos;
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorWarm;
        uniform vec3 uColorCore;
        uniform float uIntensity;
        uniform float uTime;
        uniform float uBaseOpacity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        void main() {
          // Soft radial cylinder edge falloff + smooth top/bottom longitudinal fade
          float fresnel = pow(max(0.0, abs(dot(vNormal, vViewDir))), 1.55);
          float longiFade = smoothstep(0.0, 0.20, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          // Diagonal 38-degree venetian/window light ray striations
          float diagCoord = vWorldPos.x * 0.788 + vWorldPos.y * 0.615;
          float bands = 0.76 + 0.24 * sin(diagCoord * 34.0 + uTime * 0.35)
                             + 0.12 * sin(diagCoord * 78.0 - uTime * 0.22);
          float effIntensity = pow(max(0.0, uIntensity), 0.92);
          float alpha = clamp(fresnel * longiFade * bands * uBaseOpacity * effIntensity, 0.0, 0.62);
          vec3 col = mix(uColorWarm, uColorCore, clamp(fresnel * 0.52 + (1.0 - vUv.y) * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    mat.userData.baseOpacity = baseOpacity;
    return mat;
  }

  function createGodRayCurtainMaterial(baseOpacity, phaseOffset = 0.0) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColorWarm: sunbeamUniforms.uColorWarm,
        uColorCore: sunbeamUniforms.uColorCore,
        uIntensity: sunbeamUniforms.uIntensity,
        uTime: sunbeamUniforms.uTime,
        uBaseOpacity: { value: baseOpacity },
        uPhase: { value: phaseOffset },
      },
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorWarm;
        uniform vec3 uColorCore;
        uniform float uIntensity;
        uniform float uTime;
        uniform float uBaseOpacity;
        uniform float uPhase;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          // Soft 4-edge vignette so the plane blends seamlessly into the room air
          float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.18, vUv.x);
          float edgeY = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.14, vUv.y);
          float envelope = edgeX * edgeY;

          // Diagonal ~38° ray coordinate perpendicular to the upper-left -> lower-right sun vector
          // Ray travel direction: (+0.62, -0.78), perpendicular axis: (+0.78, +0.62)
          float rayPerp = vWorldPos.x * 0.788 + vWorldPos.y * 0.615 + uPhase;
          float rayAlong = (vWorldPos.x * 0.615 - vWorldPos.y * 0.788);

          // Multi-layered striated golden-hour god-rays matching media_1789990164702.jpg
          float s1 = 0.5 + 0.5 * sin(rayPerp * 26.0 + uTime * 0.18);
          float s2 = 0.5 + 0.5 * sin(rayPerp * 58.0 - 1.4 + uTime * 0.11);
          float s3 = 0.5 + 0.5 * sin(rayPerp * 112.0 + 2.7);
          float striations = pow(s1, 1.6) * 0.55 + pow(s2, 2.2) * 0.32 + pow(s3, 3.0) * 0.18;

          // Brighter near upper-left window origin, gently attenuating down-and-right
          float sourceBoost = smoothstep(0.55, -0.45, rayAlong) * 0.65 + 0.35;
          float effIntensity = pow(max(0.0, uIntensity), 0.90);
          float alpha = clamp(envelope * (0.28 + 0.72 * striations) * sourceBoost * uBaseOpacity * effIntensity, 0.0, 0.58);

          vec3 col = mix(uColorWarm, uColorCore, clamp(striations * 0.65 + sourceBoost * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    mat.userData.baseOpacity = baseOpacity;
    return mat;
  }

  const sunbeamGroup = new THREE.Group();
  sunbeamGroup.name = 'VolumetricSunbeams';
  const sunbeamsGroup = sunbeamGroup;

  // 10 rich, overlapping diagonal golden-hour sunbeam shafts (rTop: 0.055..0.095, rBot: 0.16..0.26,
  // baseOpacity: 0.042..0.065) streaming from upper-left / rear window (X in [-0.42..+0.38],
  // Y in [0.52..0.68], Z in [-0.46..-0.38]) at ~38° diagonal angle down-and-right across the desk!
  const beamConfigs = [
    { from: [-0.42, 0.66, -0.44], to: [0.04, 0.02, 0.08], rTop: 0.075, rBot: 0.22, opacity: 0.062 },
    { from: [-0.34, 0.68, -0.45], to: [0.14, 0.02, 0.12], rTop: 0.085, rBot: 0.24, opacity: 0.065 },
    { from: [-0.26, 0.65, -0.44], to: [0.22, 0.02, 0.06], rTop: 0.080, rBot: 0.23, opacity: 0.058 },
    { from: [-0.18, 0.66, -0.46], to: [0.30, 0.02, 0.14], rTop: 0.090, rBot: 0.25, opacity: 0.060 },
    { from: [-0.08, 0.64, -0.45], to: [0.38, 0.02, 0.10], rTop: 0.095, rBot: 0.26, opacity: 0.056 },
    { from: [0.02, 0.66, -0.44], to: [0.46, 0.04, 0.04], rTop: 0.082, rBot: 0.22, opacity: 0.052 },
    { from: [0.14, 0.62, -0.42], to: [0.52, 0.06, -0.02], rTop: 0.070, rBot: 0.19, opacity: 0.048 },
    { from: [-0.38, 0.56, -0.40], to: [-0.02, 0.01, 0.18], rTop: 0.065, rBot: 0.18, opacity: 0.050 },
    { from: [-0.12, 0.58, -0.42], to: [0.26, 0.01, 0.20], rTop: 0.072, rBot: 0.20, opacity: 0.046 },
    { from: [0.24, 0.54, -0.38], to: [0.54, 0.02, 0.12], rTop: 0.055, rBot: 0.16, opacity: 0.042 },
  ];

  for (const cfg of beamConfigs) {
    const pStart = new THREE.Vector3(...cfg.from);
    const pEnd = new THREE.Vector3(...cfg.to);
    const dir = new THREE.Vector3().subVectors(pEnd, pStart);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(pStart, pEnd).multiplyScalar(0.5);

    const coneGeo = new THREE.CylinderGeometry(cfg.rTop, cfg.rBot, len, 28, 1, true);
    const coneMat = createSunbeamConeMaterial(cfg.opacity);
    const beamMesh = new THREE.Mesh(coneGeo, coneMat);
    beamMesh.position.copy(mid);
    beamMesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dir.clone().normalize()
    );
    sunbeamGroup.add(beamMesh);
  }

  // 4 wide soft diagonal volumetric god-ray planes behind and across the desk
  // recreating the striated diagonal golden light rays on the left wall & across monitor/lamp
  const curtainConfigs = [
    {
      pos: [-0.14, 0.34, -0.35],
      size: [1.24, 0.72],
      rot: [0.0, 0.06, 0.0],
      opacity: 0.064,
      phase: 0.0,
    },
    {
      pos: [0.02, 0.32, -0.26],
      size: [1.18, 0.66],
      rot: [0.04, -0.04, 0.0],
      opacity: 0.054,
      phase: 0.85,
    },
    {
      pos: [0.04, 0.26, -0.11],
      size: [1.14, 0.58],
      rot: [0.08, 0.03, 0.0],
      opacity: 0.044,
      phase: 1.7,
    },
    {
      pos: [0.06, 0.21, 0.05],
      size: [1.08, 0.50],
      rot: [0.12, -0.02, 0.0],
      opacity: 0.035,
      phase: 2.55,
    },
  ];

  const godRayCurtainGroup = new THREE.Group();
  godRayCurtainGroup.name = 'GodRayCurtainPlanesGroup';
  for (const cCfg of curtainConfigs) {
    const planeGeo = new THREE.PlaneGeometry(cCfg.size[0], cCfg.size[1], 1, 1);
    const planeMat = createGodRayCurtainMaterial(cCfg.opacity, cCfg.phase);
    const planeMesh = new THREE.Mesh(planeGeo, planeMat);
    planeMesh.position.set(...cCfg.pos);
    planeMesh.rotation.set(...cCfg.rot);
    godRayCurtainGroup.add(planeMesh);
  }
  sunbeamGroup.add(godRayCurtainGroup);

  atmosphereGroup.add(sunbeamGroup);

  // -------------------------------------------------------------------------
  // 4. 2,000 FLOATING GOLDEN DUST MOTES (Warm Golden Sparkle in Sunbeams)
  // -------------------------------------------------------------------------
  const moteCount = 400;
  const motePositions = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  const moteScales = new Float32Array(moteCount);

  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3 + 0] = (Math.random() - 0.5) * 1.14;
    motePositions[i * 3 + 1] = 0.01 + Math.random() * 0.54;
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * 0.64;
    motePhases[i] = Math.random() * Math.PI * 2.0;
    moteScales[i] = 0.65 + Math.random() * 1.65;
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhases, 1));
  moteGeo.setAttribute('aScale', new THREE.BufferAttribute(moteScales, 1));

  const moteUniforms = {
    uTime: { value: 0.0 },
    uIntensity: { value: defaultSunScale },
    uOpacity: { value: 0.44 },
    uMicPos: { value: micPos },
  };

  const moteMat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aScale;
      uniform float uTime;
      uniform vec3 uMicPos;
      varying float vTwinkle;
      varying float vBlueBlend;
      void main() {
        vec3 pos = position;
        // Gentle golden-hour convection drift
        pos.x += sin(uTime * 0.32 + aPhase) * 0.012;
        pos.y += cos(uTime * 0.24 + aPhase * 1.3) * 0.009;
        pos.z += sin(uTime * 0.29 + aPhase * 0.7) * 0.011;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float distToMic = length(pos - uMicPos);
        vBlueBlend = smoothstep(0.18, 0.03, distToMic);
        vTwinkle = 0.45 + 0.55 * sin(uTime * 2.1 + aPhase * 3.0);

        gl_PointSize = clamp((13.5 * aScale) / max(0.14, -mvPosition.z), 1.2, 8.5);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uOpacity;
      varying float vTwinkle;
      varying float vBlueBlend;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        // Soft circular bokeh disc falloff
        float bokeh = smoothstep(0.5, 0.08, d);
        vec3 goldCol = vec3(0.98, 0.78, 0.44);
        vec3 blueCol = vec3(0.22, 0.58, 0.96);
        vec3 col = mix(goldCol, blueCol, vBlueBlend);

        float alpha = bokeh * vTwinkle * uOpacity * clamp(uIntensity * 0.65, 0.0, 2.2);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const dustPoints = new THREE.Points(moteGeo, moteMat);
  dustPoints.name = 'GoldenDustMotes2000';
  atmosphereGroup.add(dustPoints);

  scene.add(atmosphereGroup);

  // Reusable colors for smooth scene.background / scene.fog interpolation across 0.0x .. 5.0x
  const bgDarkSlate = new THREE.Color(0x06070b);
  const bgGoldenMid = new THREE.Color(0x3a2919);
  const bgGoldenMax = new THREE.Color(0x5c4126);
  const tmpBgColor = new THREE.Color();

  let lastSunScale = -1;
  let lastLampScale = -1;
  let lastMicScale = -1;

  function requestShadowMapUpdate() {
    if (sunLight.visible) sunLight.shadow.needsUpdate = true;
    lampKeyLight.shadow.needsUpdate = true;
  }

  function updateAtmosphere(
    elapsedTime,
    settings = {},
    renderer = null,
    bloomPass = null,
    targetScene = scene,
    diorama = null
  ) {
    const sunScale = settings.sunIntensity ?? settings.sunbeamIntensity ?? 0.0;
    const lampScale = settings.lampIntensity ?? 1.15;
    const micScale = settings.micGlowIntensity ?? 0.85;
    const hasSun = sunScale > 0.005;

    sunbeamGroup.visible = hasSun;
    if (hasSun) {
      sunbeamUniforms.uTime.value = elapsedTime;
      sunbeamUniforms.uIntensity.value = sunScale;
    }

    const showMotes = (settings.showDustMotes ?? false) && hasSun;
    dustPoints.visible = showMotes;
    if (showMotes) {
      moteUniforms.uTime.value = elapsedTime;
      moteUniforms.uIntensity.value = sunScale;
    }

    const lightingChanged =
      Math.abs(sunScale - lastSunScale) > 1e-5 ||
      Math.abs(lampScale - lastLampScale) > 1e-5 ||
      Math.abs(micScale - lastMicScale) > 1e-5;

    if (lightingChanged) {
      const prevHasSun = lastSunScale > 0.005;
      lastSunScale = sunScale;
      lastLampScale = lampScale;
      lastMicScale = micScale;

      sunLight.visible = hasSun;
      windowGlowLight.visible = hasSun;
      goldenFillLight.visible = hasSun;
      rimLight.visible = hasSun;
      if (hasSun && !prevHasSun) {
        sunLight.shadow.needsUpdate = true;
      }

      // Dark Cozy Night-Time Desk Lamp Key Light + High-Contrast Shadows
      sunLight.intensity = 0.85 * sunScale;
      hemiLight.intensity = 0.16 + 0.05 * lampScale + 0.30 * sunScale;
      hemiLight.color.setHex(0x435688);
      hemiLight.groundColor.setHex(0x1d1714);
      windowGlowLight.intensity = 0.50 * sunScale;
      goldenFillLight.intensity = 0.24 * sunScale;
      rimLight.intensity = 0.22 * sunScale;
      lampKeyLight.intensity = 1.10 * lampScale;
      lampGlowPoint.intensity = 0.35 * lampScale;
      kbBacklight.intensity = 0.45;

      // Ensure micAuraCone stays completely disabled/invisible
      micAuraCone.visible = false;
      micAuraMat.opacity = 0.0;
      micAuraUniforms.uIntensity.value = 0.0;

      // Localized blue microphone accent light
      micPointLight.intensity = 0.0;
      micPointLight.visible = false;
      micSpotLight.intensity = 0.48 * micScale;

      // Dynamic Tone Mapping Exposure scaling: balanced warm night indoor exposure
      if (renderer) {
        renderer.toneMappingExposure = 0.68 + 0.06 * sunScale + 0.04 * lampScale;
      }

      // Dynamically blend scene.background and scene.fog.color from #06070b (0x) -> #3a2919 (2.25x) -> #5c4126 (5.0x)
      const activeScene = targetScene || scene;
      if (activeScene) {
        if (sunScale <= 2.25) {
          const t = THREE.MathUtils.clamp(sunScale / 2.25, 0.0, 1.0);
          tmpBgColor.lerpColors(bgDarkSlate, bgGoldenMid, t);
        } else {
          const t = THREE.MathUtils.clamp((sunScale - 2.25) / 2.75, 0.0, 1.0);
          tmpBgColor.lerpColors(bgGoldenMid, bgGoldenMax, t);
        }
        if (activeScene.background && activeScene.background.isColor) {
          activeScene.background.copy(tmpBgColor);
        } else {
          activeScene.background = tmpBgColor.clone();
        }
        if (activeScene.fog) {
          if (activeScene.fog.color) {
            activeScene.fog.color.copy(tmpBgColor);
          }
          if (activeScene.fog.density !== undefined) {
            activeScene.fog.density = 0.018;
          }
        }
      }

      if (diorama && typeof diorama.updateLightingMaterials === 'function') {
        diorama.updateLightingMaterials(sunScale, lampScale);
      }
    } else if (renderer) {
      renderer.toneMappingExposure = 0.68 + 0.06 * sunScale + 0.04 * lampScale;
    }

    if (bloomPass) {
      bloomPass.strength = Math.min(settings.bloomStrength ?? 0.03, 0.05);
      bloomPass.radius = 0.18;
      bloomPass.threshold = 1.15;
    }
  }

  // Run initial calibration immediately
  updateAtmosphere(0.0, { sunIntensity: defaultSunScale, lampIntensity: defaultLampScale, showDustMotes: false }, null, null, scene, null);

  // Scratch colors & vectors for zero-allocation lighting + car-following shadow frustum
  const _targetSunCol = new THREE.Color();
  const _targetBgCol = new THREE.Color();
  const _targetFogCol = new THREE.Color();
  const _tintScratch = new THREE.Color();
  const _sunDirection = new THREE.Vector3(0.42, 0.80, -0.44).normalize();
  const _shadowAnchor = new THREE.Vector3();
  const _shadowLightRight = new THREE.Vector3();
  const _shadowLightUp = new THREE.Vector3();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  let _lastAppliedMapId = null;
  let _lastAppliedHighwayBiome = null;
  let _lastAppliedShowroom = null;
  let _lastAppliedTod = null;
  let _lastAppliedSeason = null;
  let _hasSnappedOutdoor = false;

  /**
   * Moves the 2048px DirectionalLight orthographic shadow box smoothly with the player car,
   * snapping to shadow-map texel increments in light space to eliminate shadow-edge shimmer.
   */
  function updateSunShadowFocus(focusPos, forwardDir = null) {
    if (!focusPos || !sunLight.visible) return;

    _shadowAnchor.copy(focusPos);
    if (forwardDir) {
      // Shift ahead of the car so upcoming road, traffic vehicles, guardrails & cars stay inside the ~60m shadow frustum
      const forwardLead =
        _lastAppliedHighwayBiome !== null
          ? 0.098
          : _lastAppliedMapId === 'drift'
            ? 0.036
            : 0.058;
      _shadowAnchor.addScaledVector(forwardDir, forwardLead);
    }

    // Build stable orthonormal light basis and snap anchor to exact shadow texel grid
    _shadowLightRight.crossVectors(_worldUp, _sunDirection);
    if (_shadowLightRight.lengthSq() < 1e-6) {
      _shadowLightRight.set(1, 0, 0);
    } else {
      _shadowLightRight.normalize();
    }
    _shadowLightUp.crossVectors(_sunDirection, _shadowLightRight).normalize();

    const texelWorldSize = (_activeShadowHalfExtent * 2.0) / Math.max(1, _currentSunShadowMapSize);
    const rx = _shadowAnchor.dot(_shadowLightRight);
    const ry = _shadowAnchor.dot(_shadowLightUp);
    const rz = _shadowAnchor.dot(_sunDirection);

    const snappedRx = Math.round(rx / texelWorldSize) * texelWorldSize;
    const snappedRy = Math.round(ry / texelWorldSize) * texelWorldSize;

    _shadowAnchor
      .copy(_shadowLightRight)
      .multiplyScalar(snappedRx)
      .addScaledVector(_shadowLightUp, snappedRy)
      .addScaledVector(_sunDirection, rz);

    sunLight.target.position.copy(_shadowAnchor);
    sunLight.position.copy(_shadowAnchor).addScaledVector(_sunDirection, 0.85);
    sunLight.target.updateMatrixWorld();
    sunLight.updateMatrixWorld();
  }

  const _targetHemiSky = new THREE.Color();
  const _targetHemiGround = new THREE.Color();

  function applyMapAtmospherePreset(
    mapId = 'coast',
    isShowroom = false,
    targetScene = scene,
    renderer = null,
    weatherId = 'clear',
    dt = 0.016,
    snapImmediate = false,
    timeOfDay = 'day',
    season = 'summer'
  ) {
    sunbeamGroup.visible = false;
    dustPoints.visible = false;
    micAuraCone.visible = false;
    micPointLight.visible = false;
    micSpotLight.visible = false;
    kbBacklight.visible = false;

    if (isShowroom) {
      _lastAppliedShowroom = true;
      _hasSnappedOutdoor = false;
      windowGlowLight.visible = false;
      lampKeyLight.visible = false;
      lampGlowPoint.visible = false;
      sunLight.visible = false;
      goldenFillLight.visible = false;
      rimLight.visible = false;

      hemiLight.visible = true;
      hemiLight.color.setHex(0x88c9ff);
      hemiLight.groundColor.setHex(0x6b625a);
      hemiLight.intensity = 0.68;

      if (targetScene) {
        targetScene.environmentIntensity = 0.98;
        if (targetScene.background && targetScene.background.isColor) {
          targetScene.background.setHex(0xd7eefd);
        }
        if (targetScene.fog) {
          targetScene.fog.color.setHex(0xd7eefd);
          targetScene.fog.density = 0.72;
        }
      }
      if (renderer) {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.95;
      }
      return;
    }

    // SlowRoads Outdoor Lighting Rig:
    // Crisp directional sun (2048px shadows) + subtle atmospheric Hemisphere sky/ground fill
    // + horizon-matched FogExp2 so distant rolling hills fade seamlessly into the sky dome!
    lampKeyLight.visible = false;
    lampKeyLight.castShadow = false;
    if (lampKeyLight.shadow && lampKeyLight.shadow.map) {
      lampKeyLight.shadow.map.dispose();
      lampKeyLight.shadow.map = null;
    }
    lampGlowPoint.visible = false;
    windowGlowLight.visible = false;
    goldenFillLight.visible = false;
    goldenFillLight.intensity = 0.0;
    rimLight.visible = false;
    rimLight.intensity = 0.0;
    hemiLight.visible = true;
    sunLight.visible = true;

    const wMod =
      WEATHER_LIGHTING_PRESETS[normalizeWeatherMode(weatherId)] ||
      WEATHER_LIGHTING_PRESETS.clear;

    const safeTod =
      timeOfDay === 'dawn' || timeOfDay === 'sunset' || timeOfDay === 'night' ? timeOfDay : 'day';
    const safeSeason =
      season === 'spring' || season === 'autumn' || season === 'winter' ? season : 'summer';

    const activeHighwayBiome =
      targetScene && targetScene.userData && targetScene.userData.isStraightHighway
        ? targetScene.userData.straightHighwayBiome || null
        : null;

    const shouldSnap =
      snapImmediate ||
      !_hasSnappedOutdoor ||
      _lastAppliedShowroom === true ||
      _lastAppliedMapId !== mapId ||
      _lastAppliedHighwayBiome !== activeHighwayBiome ||
      _lastAppliedTod !== safeTod ||
      _lastAppliedSeason !== safeSeason;
    _lastAppliedShowroom = false;
    _lastAppliedMapId = mapId;
    _lastAppliedHighwayBiome = activeHighwayBiome;
    _lastAppliedTod = safeTod;
    _lastAppliedSeason = safeSeason;
    _hasSnappedOutdoor = true;

    const blendT = shouldSnap ? 1.0 : 1.0 - Math.exp(-Math.min(Math.max(dt, 0.001), 0.1) * 4.4);

    const isDriftGlb = mapId === 'drift';
    setSunShadowExtent(
      isDriftGlb ? DRIFT_SUN_SHADOW_HALF_EXTENT : DEFAULT_SUN_SHADOW_HALF_EXTENT,
      isDriftGlb ? -0.00018 : -0.00042,
      isDriftGlb ? 0.00045 : 0.0014,
      isDriftGlb ? 0.12 : 0.05,
      isDriftGlb ? 1.15 : 1.65,
      isDriftGlb ? 1.6 : 2.0
    );

    let baseSunInt = 2.15;
    let baseHemiInt = 0.54;
    // Calibrated strictly for 0.0022 micro-scale (1.55 density) on procedural worlds,
    // and ultra-clear (0.08 density) on drift GLB for crisp Sketchfab Model-Previewer PBR realism!
    let baseFogDensity = isDriftGlb ? 0.08 : 1.55;
    let baseExposure = isDriftGlb ? 0.96 : 0.96;
    let baseEnvInt = isDriftGlb ? 0.54 : 0.66;

    if (safeTod === 'dawn') {
      // DAWN (Misty Morning): Cool-slate (#c8d6e3) & warm-peach (#e8c6ad) horizon mist blend,
      // softer directional sun (~1.28), lifted hemisphere ambient (~0.58), slightly raised FogExp2 density
      _targetSunCol.setHex(0xffd7b0);
      baseSunInt = isDriftGlb ? 1.65 : 1.28;
      _sunDirection.set(-0.78, 0.24, -0.58).normalize();
      _targetHemiSky.setHex(0xc8d6e3);
      _targetHemiGround.setHex(isDriftGlb ? 0x45515e : 0x4a5562);
      baseHemiInt = isDriftGlb ? 0.54 : 0.58;
      baseFogDensity = isDriftGlb ? 0.165 : 1.78;
      baseExposure = isDriftGlb ? 0.94 : 0.92;
      baseEnvInt = isDriftGlb ? 0.52 : 0.54;
    } else if (safeTod === 'sunset') {
      // SUNSET (Golden-Amber Dusk): Low-angle amber directional sunlight (#ff8c42),
      // dramatic long shadows, warm gold/violet dusk hemisphere bounce, and golden clearcoat reflections
      _targetSunCol.setHex(0xff8c42);
      baseSunInt = isDriftGlb ? 2.22 : 1.92;
      _sunDirection.set(-0.85, 0.17, 0.50).normalize();
      _targetHemiSky.setHex(0xb86b82);
      _targetHemiGround.setHex(isDriftGlb ? 0x3b2820 : 0x3a261e);
      baseHemiInt = isDriftGlb ? 0.44 : 0.48;
      baseFogDensity = isDriftGlb ? 0.11 : 1.58;
      baseExposure = isDriftGlb ? 0.95 : 0.94;
      baseEnvInt = isDriftGlb ? 0.58 : 0.64;
    } else if (safeTod === 'night') {
      // NIGHT (Starry Midnight Highway): Cool moonlit rim bounce (#8bb4f2) + deep midnight-indigo fog
      _targetSunCol.setHex(0x8bb4f2);
      baseSunInt = isDriftGlb ? 0.54 : 0.38;
      _sunDirection.set(0.35, 0.52, -0.78).normalize();
      _targetHemiSky.setHex(isDriftGlb ? 0x223c6b : 0x1c3564);
      _targetHemiGround.setHex(isDriftGlb ? 0x0e1520 : 0x080f1e);
      baseHemiInt = isDriftGlb ? 0.34 : 0.28;
      baseFogDensity = isDriftGlb ? 0.16 : 1.64;
      baseExposure = isDriftGlb ? 0.92 : 0.90;
      baseEnvInt = isDriftGlb ? 0.36 : 0.26;
    } else {
      // DAY (Crisp Sunlit Highway): Crisp warm-white sun (#fff8eb) driving silver-grey asphalt speculars
      // and smooth blue-white distance haze so far bridges/terrain blend naturally
      _targetSunCol.setHex(0xfff8eb);
      baseSunInt = isDriftGlb ? 2.42 : 2.22;
      _sunDirection.set(
        isDriftGlb ? -0.62 : 0.42,
        isDriftGlb ? 0.46 : 0.76,
        isDriftGlb ? 0.63 : -0.48
      ).normalize();
      _targetHemiSky.setHex(isDriftGlb ? 0x9ec4e8 : 0xa8d0f0);
      _targetHemiGround.setHex(isDriftGlb ? 0x313928 : 0x3e4c36);
      baseHemiInt = isDriftGlb ? 0.44 : 0.56;
      baseFogDensity = isDriftGlb ? 0.08 : 1.55;
      baseExposure = isDriftGlb ? 0.96 : 0.96;
      baseEnvInt = isDriftGlb ? 0.56 : 0.68;
    }

    // Lock FogExp2 & scene background to the active sky horizon color
    if (isDriftGlb) {
      if (safeTod === 'dawn') _targetFogCol.setHex(0xd8cec7);
      else if (safeTod === 'sunset') _targetFogCol.setHex(0xe58d52);
      else if (safeTod === 'night') _targetFogCol.setHex(0x0d1d38);
      else _targetFogCol.setHex(0xd4e6f5);
    } else {
      computeSlowRoadsHorizonColor(safeTod, safeSeason, _targetFogCol);
    }
    _targetBgCol.copy(_targetFogCol);

    if (!isDriftGlb && safeTod !== 'night' && safeSeason === 'winter') {
      _targetHemiGround.setHex(0x8fa0b0);
      baseFogDensity = Math.min(1.74, baseFogDensity + 0.08);
    }

    if (shouldSnap) {
      sunLight.position.copy(sunLight.target.position).addScaledVector(_sunDirection, 0.85);
    }

    // Apply optional rain/mist weather modifiers on top of Time-of-Day + Season (skip warm dust tints at night!)
    if (wMod.sunTintMix > 0 && safeTod !== 'night') {
      _tintScratch.setHex(wMod.sunTint);
      _targetSunCol.lerp(_tintScratch, wMod.sunTintMix);
    }
    if (wMod.fogMix > 0 && safeTod !== 'night') {
      _tintScratch.setHex(wMod.fogTint);
      _targetFogCol.lerp(_tintScratch, wMod.fogMix * (isDriftGlb ? 0.40 : 0.72));
      _targetBgCol.lerp(_tintScratch, wMod.fogMix * (isDriftGlb ? 0.40 : 0.72));
    }

    const isStraightHighway = Boolean(
      targetScene && targetScene.userData && targetScene.userData.isStraightHighway
    );
    const hwAtmo =
      isStraightHighway && targetScene?.userData?.straightHighwayAtmosphere
        ? targetScene.userData.straightHighwayAtmosphere
        : null;

    if (hwAtmo) {
      if (hwAtmo.fogColor !== undefined) {
        _targetFogCol.setHex(hwAtmo.fogColor);
        _targetBgCol.copy(_targetFogCol);
      }
      if (hwAtmo.sunColor !== undefined) {
        _targetSunCol.setHex(hwAtmo.sunColor);
      }
      if (typeof hwAtmo.sunInt === 'number') {
        baseSunInt = hwAtmo.sunInt;
      }
      if (Array.isArray(hwAtmo.sunDir) && hwAtmo.sunDir.length === 3) {
        _sunDirection.set(hwAtmo.sunDir[0], hwAtmo.sunDir[1], hwAtmo.sunDir[2]).normalize();
      }
      if (hwAtmo.hemiSky !== undefined) {
        _targetHemiSky.setHex(hwAtmo.hemiSky);
      }
      if (hwAtmo.hemiGround !== undefined) {
        _targetHemiGround.setHex(hwAtmo.hemiGround);
      }
      if (typeof hwAtmo.hemiInt === 'number') {
        baseHemiInt = hwAtmo.hemiInt;
      }
      if (typeof hwAtmo.envInt === 'number') {
        baseEnvInt = hwAtmo.envInt;
      }
      if (typeof hwAtmo.exposure === 'number') {
        baseExposure = hwAtmo.exposure;
      }
      if (shouldSnap) {
        sunLight.position.copy(sunLight.target.position).addScaledVector(_sunDirection, 0.85);
      }
    }

    const targetSunInt = baseSunInt * wMod.sunIntensityMult;
    let targetFogDensity;
    if (isDriftGlb) {
      targetFogDensity = THREE.MathUtils.clamp(
        baseFogDensity * wMod.fogDensityMult + wMod.fogDensityAdd * 0.25,
        0.06,
        0.45
      );
    } else if (isStraightHighway) {
      const straightBaseFog =
        typeof hwAtmo?.fogDensity === 'number'
          ? hwAtmo.fogDensity
          : safeTod === 'dawn'
            ? 0.44
            : safeTod === 'sunset'
              ? 0.28
              : safeTod === 'night'
                ? 0.30
                : 0.24;
      targetFogDensity = THREE.MathUtils.clamp(
        straightBaseFog + wMod.fogDensityAdd * 0.16,
        0.12,
        safeTod === 'dawn' ? 2.15 : 0.72
      );
    } else {
      targetFogDensity = THREE.MathUtils.clamp(
        baseFogDensity * wMod.fogDensityMult + wMod.fogDensityAdd * 1.4,
        1.35,
        2.35
      );
    }
    const targetEnvInt = baseEnvInt * wMod.envIntensityMult;
    const targetExposure = THREE.MathUtils.clamp(
      baseExposure + wMod.exposureOffset,
      0.78,
      isDriftGlb ? 1.04 : 1.05
    );

    sunLight.color.lerp(_targetSunCol, blendT);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetSunInt, blendT);
    hemiLight.color.lerp(_targetHemiSky, blendT);
    hemiLight.groundColor.lerp(_targetHemiGround, blendT);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, baseHemiInt, blendT);

    if (targetScene) {
      const currentEnv = targetScene.environmentIntensity ?? baseEnvInt;
      targetScene.environmentIntensity = THREE.MathUtils.lerp(currentEnv, targetEnvInt, blendT);

      if (targetScene.background && targetScene.background.isColor) {
        targetScene.background.lerp(_targetBgCol, blendT);
      }
      if (targetScene.fog) {
        targetScene.fog.color.lerp(_targetFogCol, blendT);
        targetScene.fog.density = THREE.MathUtils.lerp(
          targetScene.fog.density,
          targetFogDensity,
          blendT
        );
      }
    }
    if (renderer) {
      renderer.toneMappingExposure = THREE.MathUtils.lerp(
        renderer.toneMappingExposure,
        targetExposure,
        blendT
      );
    }

    if (shouldSnap) {
      sunLight.shadow.needsUpdate = true;
    }
  }

  return {
    atmosphereGroup,
    sunLight,
    hemiLight,
    windowGlowLight,
    goldenFillLight,
    kbBacklight,
    rimLight,
    roomFillLight,
    lampKeyLight,
    lampGlowPoint,
    micPointLight,
    micSpotLight,
    micAuraCone,
    sunbeamGroup,
    sunbeamsGroup,
    godRayCurtainGroup,
    dustPoints,
    requestShadowMapUpdate,
    setShadowQuality,
    updateSunShadowFocus,
    updateAtmosphere,
    applyMapAtmospherePreset,
    update: updateAtmosphere,
  };
}
