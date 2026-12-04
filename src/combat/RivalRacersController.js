import * as THREE from 'three';
import { createCosmoCarInstance } from '../scene/CosmoCarLoader.js';

/**
 * 3 AI Rival Racers Controller with Adaptive Rubber-Banding, Lane Overtaking,
 * 3D Micro-Kart Visuals, Continuous Distance Ranking, and Vehicle-to-Vehicle Collisions.
 * Zero per-frame GC heap allocations.
 */
export function createRivalRacersController(splineData, scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'RivalRacersRoot';
  scene.add(rootGroup);

  let samples = splineData.samples;
  let N = samples.length;
  let totalLength = splineData.total_length_m || 3.2825;
  let gridSlots = Array.isArray(splineData.gridSlots) ? splineData.gridSlots : [];

  // Pre-allocated scratch vectors for zero-GC spline interpolation
  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _r0 = new THREE.Vector3();
  const _r1 = new THREE.Vector3();
  const _n0 = new THREE.Vector3();
  const _n1 = new THREE.Vector3();
  const _t0 = new THREE.Vector3();
  const _t1 = new THREE.Vector3();
  const _sampleFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.03049,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
  };
  const _lookAheadFrame = {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    halfWidth: 0.03049,
    racingLineOffset: 0.0,
    racingLineSpeedFactor: 1.0,
  };

  function samplePoint(sVal, out = _sampleFrame) {
    const wrappedS = ((sVal % totalLength) + totalLength) % totalLength;
    let lo = 0;
    let hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].arc_length_m <= wrappedS) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    const s0 = samples[lo];
    const s1 = samples[(lo + 1) % N];
    const segLen = Math.max(
      1e-5,
      (lo + 1 === N ? totalLength : s1.arc_length_m) - s0.arc_length_m
    );
    const alpha = THREE.MathUtils.clamp((wrappedS - s0.arc_length_m) / segLen, 0, 1);

    out.pos.copy(_p0.fromArray(s0.position)).lerp(_p1.fromArray(s1.position), alpha);
    out.right
      .copy(_r0.fromArray(s0.right))
      .lerp(_r1.fromArray(s1.right), alpha)
      .normalize();
    out.normal
      .copy(_n0.fromArray(s0.normal))
      .lerp(_n1.fromArray(s1.normal), alpha)
      .normalize();
    out.tangent
      .copy(_t0.fromArray(s0.tangent))
      .lerp(_t1.fromArray(s1.tangent), alpha)
      .normalize();
    out.halfWidth = THREE.MathUtils.lerp(
      s0.half_width_m || 0.03049,
      s1.half_width_m || 0.03049,
      alpha
    );
    out.racingLineOffset = THREE.MathUtils.lerp(
      s0.racing_line_offset_m || 0.0,
      s1.racing_line_offset_m || 0.0,
      alpha
    );
    out.racingLineSpeedFactor = THREE.MathUtils.lerp(
      s0.racing_line_speed_factor || 1.0,
      s1.racing_line_speed_factor || 1.0,
      alpha
    );
    return out;
  }

  // -------------------------------------------------------------------------
  // BUILD 3 DISTINCT AAA SUPERCAR AI OPPONENTS (all lightweight Draco supercars):
  // 1. VIPER  - Le Mans LMP-X (Endurance Prototype, Crimson)
  // 2. KIRA   - Apex G82 Adro (Carbon Widebody GT, Electric Cyan)
  // 3. REAPER - Razor F82 (Street Widebody GT, Royal Ultraviolet)
  // -------------------------------------------------------------------------
  const RIVAL_CONFIGS = [
    {
      id: 'bot_viper',
      name: 'VIPER',
      color: '#ef4444',
      paintHex: 0xef4444,
      carId: 'lemans_proto',
      bodyId: 'lemans_proto',
      startGridOffset: 0.092, // Pole position fierce pack leader (cleanly spaced ahead)
      laneOffset: -0.0135,
      baseSpeed: 0.174,
      personality: 'cornering',
    },
    {
      id: 'bot_kira',
      name: 'KIRA',
      color: '#06b6d4',
      paintHex: 0x06b6d4,
      carId: 'apex_g82',
      bodyId: 'apex_g82',
      startGridOffset: 0.058, // Fast mid-pack apex hunter
      laneOffset: 0.0135,
      baseSpeed: 0.168,
      personality: 'speed',
    },
    {
      id: 'bot_reaper',
      name: 'REAPER',
      color: '#a855f7',
      paintHex: 0x9333ea,
      carId: 'razor_f82',
      bodyId: 'razor_f82',
      startGridOffset: 0.026, // Close-quarters technical racer
      laneOffset: -0.0045,
      baseSpeed: 0.163,
      personality: 'aggressive',
    },
  ];
  let globalCollisionAudioCooldown = 0.0;

  // Sculpted aerodynamic coupe profile (extruded side silhouette) as instant fallback until S64 FBX clones attach
  const coupeShape = new THREE.Shape();
  coupeShape.moveTo(-0.0085, 0.0012);
  coupeShape.lineTo(0.0088, 0.0012);
  coupeShape.lineTo(0.0092, 0.0028);
  coupeShape.lineTo(0.0042, 0.0036);
  coupeShape.lineTo(0.0018, 0.0058);
  coupeShape.lineTo(-0.0042, 0.0058);
  coupeShape.lineTo(-0.0072, 0.0038);
  coupeShape.lineTo(-0.0088, 0.0036);
  coupeShape.closePath();

  const fallbackChassisGeo = new THREE.ExtrudeGeometry(coupeShape, {
    depth: 0.0082,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.0004,
    bevelThickness: 0.0004,
  });
  fallbackChassisGeo.center();
  // Rotate so length (+X of shape) aligns with +Z forward
  fallbackChassisGeo.rotateY(-Math.PI / 2);

  const fallbackWheelGeo = new THREE.CylinderGeometry(0.0021, 0.0021, 0.0016, 16);
  fallbackWheelGeo.rotateZ(Math.PI / 2);
  const fallbackTireMat = new THREE.MeshStandardMaterial({
    color: 0x12151c,
    roughness: 0.75,
    metalness: 0.15,
  });

  // Soft radial gradient contact shadow shared across all 3 AI rival cars
  const rivalShadowCanvas = document.createElement('canvas');
  rivalShadowCanvas.width = 128;
  rivalShadowCanvas.height = 128;
  const rsCtx = rivalShadowCanvas.getContext('2d');
  rsCtx.translate(64, 64);
  rsCtx.scale(0.76, 1.05);
  const rsGrad = rsCtx.createRadialGradient(0, 0, 6, 0, 0, 56);
  rsGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.94)');
  rsGrad.addColorStop(0.55, 'rgba(2, 2, 6, 0.74)');
  rsGrad.addColorStop(0.84, 'rgba(4, 4, 10, 0.28)');
  rsGrad.addColorStop(1.0, 'rgba(4, 4, 10, 0.0)');
  rsCtx.fillStyle = rsGrad;
  rsCtx.beginPath();
  rsCtx.arc(0, 0, 56, 0, Math.PI * 2);
  rsCtx.fill();
  const rivalShadowTex = new THREE.CanvasTexture(rivalShadowCanvas);
  const rivalShadowGeo = new THREE.PlaneGeometry(0.0112, 0.0198);
  const rivalShadowMat = new THREE.MeshBasicMaterial({
    map: rivalShadowTex,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  function buildFallbackCarMesh(cfg) {
    const carRoot = new THREE.Group();
    carRoot.scale.setScalar(0.56);

    const shadowQuad = new THREE.Mesh(rivalShadowGeo, rivalShadowMat);
    shadowQuad.rotation.x = -Math.PI / 2;
    shadowQuad.position.set(0, 0.00028, 0);
    shadowQuad.renderOrder = 1;
    shadowQuad.castShadow = false;
    shadowQuad.receiveShadow = false;
    carRoot.add(shadowQuad);

    const fallbackGroup = new THREE.Group();
    fallbackGroup.name = 'FallbackCoupeGroup';
    carRoot.add(fallbackGroup);

    const paintMat = new THREE.MeshStandardMaterial({
      color: cfg.paintHex,
      emissive: new THREE.Color(cfg.paintHex).multiplyScalar(0.15),
      roughness: 0.18,
      metalness: 0.74,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0f131d,
      roughness: 0.35,
      metalness: 0.65,
    });

    const bodyMesh = new THREE.Mesh(fallbackChassisGeo, paintMat);
    bodyMesh.position.set(0, 0.0034, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    fallbackGroup.add(bodyMesh);

    if (cfg.bodyId === 'kit2') {
      // Widebody Muscle V8 Blower & GT Wing
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.0028, 0.0016, 0.0036), darkMat);
      blower.position.set(0, 0.0052, 0.0032);
      blower.castShadow = true;
      blower.receiveShadow = true;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.0098, 0.0005, 0.0022), darkMat);
      wing.position.set(0, 0.0066, -0.0072);
      wing.castShadow = true;
      wing.receiveShadow = true;
      fallbackGroup.add(blower, wing);
    } else if (cfg.bodyId === 'kit3') {
      // Le Mans Hypercar Dorsal Shark-Fin & Dual Wing
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.0004, 0.0022, 0.0062), darkMat);
      fin.position.set(0, 0.0064, -0.0042);
      fin.castShadow = true;
      fin.receiveShadow = true;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.0106, 0.0006, 0.0026), paintMat);
      wing.position.set(0, 0.0072, -0.0076);
      wing.castShadow = true;
      wing.receiveShadow = true;
      fallbackGroup.add(fin, wing);
    }

    const wheels = [];
    for (const [wx, wz] of [
      [-0.0044, 0.0054],
      [0.0044, 0.0054],
      [-0.0044, -0.0052],
      [0.0044, -0.0052],
    ]) {
      const w = new THREE.Mesh(fallbackWheelGeo, fallbackTireMat);
      w.position.set(wx, 0.0021, wz);
      w.castShadow = true;
      w.receiveShadow = true;
      fallbackGroup.add(w);
      wheels.push(w);
    }

    return {
      kart: carRoot,
      fallbackGroup,
      paintMat,
      wheels,
    };
  }

  let startFinishArc = samples[Math.min(splineData.startFinishIdx ?? 1, N - 1)].arc_length_m;
  let gridStartBase = startFinishArc;
  let rivalsEnabled = true;

  function resolveRivalGridSlot(idx, cfg) {
    // Place rivals in gridSlots[2], [1], [0] (AHEAD of player at gridSlots[3])!
    const slotIdx = Math.max(0, 2 - idx);
    const slot = gridSlots[slotIdx];
    if (slot) {
      return {
        s: slot.s,
        signedOffsetFromStart: slot.signedOffsetFromStart,
        lateralOffset: slot.lateralOffset,
        headingYaw: slot.headingYaw || 0.0,
      };
    }
    const fallbackS = (startFinishArc - 0.025 + cfg.startGridOffset + totalLength) % totalLength;
    return {
      s: fallbackS,
      signedOffsetFromStart: -0.025 + cfg.startGridOffset,
      lateralOffset: cfg.laneOffset,
      headingYaw: 0.0,
    };
  }

  const rivals = RIVAL_CONFIGS.map((cfg, idx) => {
    const { kart, fallbackGroup, paintMat, wheels } = buildFallbackCarMesh(cfg);
    rootGroup.add(kart);

    const gridSlot = resolveRivalGridSlot(idx, cfg);
    const laneBias = idx === 0 ? -0.0085 : idx === 1 ? 0.0085 : -0.0022;

    return {
      id: cfg.id,
      name: cfg.name,
      color: cfg.color,
      cfg,
      mesh: kart,
      fallbackGroup,
      fallbackPaintMat: paintMat,
      wheels,
      s64WheelUpdater: null,
      s: gridSlot.s,
      totalDistanceTraveled: gridSlot.signedOffsetFromStart,
      lateralOffset: gridSlot.lateralOffset,
      lateralVel: 0.0,
      targetLane: gridSlot.lateralOffset,
      laneBias,
      speed: 0.0,
      baseSpeed: cfg.baseSpeed,
      personality: cfg.personality,
      headingYaw: gridSlot.headingYaw,
      lapCount: 1,
      spinoutTimer: 0.0,
      spinoutDir: 1,
      takedownSparkTimer: 0.0,
      bumpCooldown: 0.0,
      hopVel: 0.0,
      hopHeight: 0.0,
      heldItem: null,
      itemCooldown: 6.5 + idx * 2.0,
      position: new THREE.Vector3(),
      rank: idx + 2,
      eliminated: false,
    };
  });

  /**
   * Clones the player's S64 car chassis FBX model onto all 3 AI rivals with their distinct
   * metallic colors (Crimson Red, Lime Green, Deep Violet) and disposes fallback meshes.
   */
  function attachS64RivalModels(s64Car) {
    if (!s64Car || !s64Car.createRivalCarClone) return;
    for (let i = 0; i < rivals.length; i++) {
      const rival = rivals[i];
      const { carGroup, updateWheels } = s64Car.createRivalCarClone({
        bodyId: rival.cfg.bodyId,
        rimId: rival.cfg.rimId,
        spoilerId: rival.cfg.spoilerId,
        paintHex: rival.cfg.paintHex,
        accentHex: rival.cfg.accentHex,
      });

      if (rival.fallbackGroup) {
        rival.mesh.remove(rival.fallbackGroup);
        if (rival.fallbackPaintMat) {
          rival.fallbackPaintMat.dispose();
        }
        rival.fallbackGroup = null;
      }

      rival.mesh.add(carGroup);
      rival.s64WheelUpdater = updateWheels;
      rival.wheels = [];
    }
    fallbackChassisGeo.dispose();
    fallbackWheelGeo.dispose();
    fallbackTireMat.dispose();
  }

  async function attachCosmoRivalModels() {
    for (let i = 0; i < rivals.length; i++) {
      const rival = rivals[i];
      try {
        const carInst = await createCosmoCarInstance(rival.cfg.carId, rival.cfg.paintHex);
        if (rival.fallbackGroup) {
          rival.mesh.remove(rival.fallbackGroup);
          if (rival.fallbackPaintMat) rival.fallbackPaintMat.dispose();
          rival.fallbackGroup = null;
        }
        rival.mesh.add(carInst.assemblyRoot);
        rival.cosmoCar = carInst;
        rival.wheels = carInst.wheelNodes || [];
      } catch (err) {
        console.warn(`Failed to attach Cosmo car ${rival.cfg.carId} to rival:`, err);
      }
    }
  }

  // Reusable scratch vectors & ranking array
  const _left = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _baseQuat = new THREE.Quaternion();
  const _yawQuat = new THREE.Quaternion();
  const _tumbleEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _tumbleQuat = new THREE.Quaternion();
  const _contactPos = new THREE.Vector3();
  const _contactNorm = new THREE.Vector3();
  const _rankEntries = [
    { isPlayer: true, dist: 0, rival: null, eliminated: false },
    { isPlayer: false, dist: 0, rival: rivals[0], eliminated: false },
    { isPlayer: false, dist: 0, rival: rivals[1], eliminated: false },
    { isPlayer: false, dist: 0, rival: rivals[2], eliminated: false },
  ];

  /**
   * Computes exact player rank (1..4) from continuous totalDistanceTraveled.
   * Eliminated rivals always sort behind active racers.
   */
  function getPlayerRank(playerState) {
    if (!rivalsEnabled) {
      return 1;
    }
    const playerDist = playerState.totalDistanceTraveled ?? 0.0;
    _rankEntries[0].isPlayer = true;
    _rankEntries[0].dist = playerDist;
    _rankEntries[0].rival = null;
    _rankEntries[0].eliminated = false;

    for (let i = 0; i < rivals.length; i++) {
      _rankEntries[i + 1].isPlayer = false;
      _rankEntries[i + 1].dist = rivals[i].eliminated ? -9999 + i : rivals[i].totalDistanceTraveled;
      _rankEntries[i + 1].rival = rivals[i];
      _rankEntries[i + 1].eliminated = Boolean(rivals[i].eliminated);
    }

    _rankEntries.sort((a, b) => b.dist - a.dist);

    let playerRank = 1;
    for (let i = 0; i < _rankEntries.length; i++) {
      const entry = _rankEntries[i];
      if (entry.isPlayer) {
        playerRank = i + 1;
      } else if (entry.rival) {
        entry.rival.rank = i + 1;
      }
    }
    return playerRank;
  }

  function getActiveRacersCount() {
    if (!rivalsEnabled) return 1;
    let active = 1; // player
    for (let i = 0; i < rivals.length; i++) {
      if (!rivals[i].eliminated) active++;
    }
    return active;
  }

  /**
   * Eliminates the last-place active racer in Elimination Mode.
   * Returns { playerEliminated: boolean, eliminatedRivalName: string | null, remainingRacers: number }
   */
  function eliminateLastPlace(playerState) {
    getPlayerRank(playerState);
    // Find lowest-ranked active entry
    for (let i = _rankEntries.length - 1; i >= 0; i--) {
      const entry = _rankEntries[i];
      if (entry.eliminated) continue;
      if (entry.isPlayer) {
        return {
          playerEliminated: true,
          eliminatedRivalName: null,
          remainingRacers: getActiveRacersCount(),
        };
      }
      if (entry.rival && !entry.rival.eliminated) {
        entry.rival.eliminated = true;
        entry.rival.speed = 0.0;
        entry.rival.mesh.visible = false;
        return {
          playerEliminated: false,
          eliminatedRivalName: entry.rival.name,
          remainingRacers: getActiveRacersCount(),
        };
      }
    }
    return {
      playerEliminated: false,
      eliminatedRivalName: null,
      remainingRacers: getActiveRacersCount(),
    };
  }

  function setEnabled(val) {
    rivalsEnabled = Boolean(val);
    rootGroup.visible = rivalsEnabled;
  }

  /**
   * Updates all 3 AI rivals with competitive rubber-banded movement, anti-stacking separation, and Takedown physics
   */
  function update(dt, playerState, powerupManager, audioSynth) {
    if (!rivalsEnabled) {
      return 1;
    }
    const isRacing = !playerState.countdownLocked && !playerState.raceFinished;
    const playerDist = playerState.totalDistanceTraveled ?? 0.0;
    const tSec = performance.now() * 0.001;

    if (globalCollisionAudioCooldown > 0) {
      globalCollisionAudioCooldown = Math.max(0.0, globalCollisionAudioCooldown - dt);
    }

    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) {
        rival.mesh.visible = false;
        continue;
      }
      rival.mesh.visible = true;

      if (rival.bumpCooldown > 0) {
        rival.bumpCooldown = Math.max(0.0, rival.bumpCooldown - dt);
      }
      if (rival.boostTimer > 0) {
        rival.boostTimer = Math.max(0.0, rival.boostTimer - dt);
      }
      if ((rival.spinoutTimer || 0) > 0) {
        rival.spinoutTimer = Math.max(0.0, rival.spinoutTimer - dt);
      }
      if ((rival.takedownSparkTimer || 0) > 0) {
        rival.takedownSparkTimer = Math.max(0.0, rival.takedownSparkTimer - dt);
      }

      // Keep rival strictly grounded on the asphalt (only ramps set hopHeight > 0; collisions NEVER launch cars into the air)
      if (rival.hopHeight > 0 || rival.hopVel !== 0) {
        rival.hopHeight += rival.hopVel * dt;
        rival.hopVel -= 0.185 * dt;
        if (rival.hopHeight <= 0) {
          rival.hopHeight = 0;
          rival.hopVel = 0;
        }
      }

      if (isRacing) {
        const currFrame = samplePoint(rival.s, _sampleFrame);
        const lookAheadFrame = samplePoint(rival.s + 0.032, _lookAheadFrame);
        const safeHalfW = Math.max(0.0125, (currFrame.halfWidth || 0.03049) - 0.0042);

        // Balanced Smart AI Pacing: competitive pack racing without unfair rubber-band slingshots
        const isFinalLap = (playerState.lapCount || 1) >= 3 || (rival.lapCount || 1) >= 3;
        const raceElapsed = playerState.totalRaceTime || 0.0;
        const deltaS = playerDist - rival.totalDistanceTraveled;
        let rubberBandMultiplier = 1.0;

        if (deltaS > 0.0) {
          // Rival is behind player: smooth catch-up draft up to 1.28x (1.34x final lap)
          const catchUpT = THREE.MathUtils.clamp(deltaS / (isFinalLap ? 0.18 : 0.22), 0.0, 1.0);
          rubberBandMultiplier = THREE.MathUtils.lerp(1.02, isFinalLap ? 1.34 : 1.28, catchUpT);
          const nitroTriggerDist = isFinalLap ? 0.12 : 0.16;
          if (deltaS > nitroTriggerDist && rival.boostTimer <= 0 && (rival.spinoutTimer || 0) <= 0) {
            rival.boostTimer = isFinalLap ? 0.95 : 0.75;
          }
        } else if (deltaS < 0.0 && raceElapsed >= 3.5) {
          // Rival is ahead of player (only after clean 3.5s start launch so grid pack never brakes in front of player)
          const dragT = THREE.MathUtils.clamp(-deltaS / 0.18, 0.0, 1.0);
          rubberBandMultiplier = THREE.MathUtils.lerp(1.0, isFinalLap ? 0.91 : 0.87, dragT);
        }

        const playerTierScale = THREE.MathUtils.lerp(
          1.0,
          playerState.topSpeedMultiplier || 1.0,
          0.95
        );
        const racingLineSpeedScale = THREE.MathUtils.lerp(
          1.0,
          currFrame.racingLineSpeedFactor || 1.0,
          0.42
        );
        const finalLapMult = isFinalLap ? 1.045 : 1.0;
        let targetSpeed =
          rival.baseSpeed * 1.05 * finalLapMult * playerTierScale * racingLineSpeedScale * rubberBandMultiplier;

        if (rival.boostTimer > 0) {
          targetSpeed *= 1.14;
        }

        if ((rival.spinoutTimer || 0) > 0) {
          // Grounded High-Speed Fishtail Recovery (ZERO flying box or helicopter spin!):
          // Rival loses momentum and fishtails on its tires before straightening back out.
          rival.speed = Math.max(0.055, rival.speed * Math.exp(-2.8 * dt));
          const fishtailPhase = rival.spinoutTimer * 11.0;
          const targetFishtailYaw =
            (rival.spinoutDir || 1) *
            Math.sin(fishtailPhase) *
            0.38 *
            Math.min(1.0, rival.spinoutTimer);
          rival.headingYaw = THREE.MathUtils.lerp(
            rival.headingYaw,
            targetFishtailYaw,
            1.0 - Math.exp(-14.0 * dt)
          );
        } else {
          const accelRate =
            raceElapsed < 2.5 ? 3.2 : rival.speed < rival.baseSpeed * 0.82 ? 1.85 : 2.85;
          rival.speed = THREE.MathUtils.lerp(
            rival.speed,
            targetSpeed,
            1.0 - Math.exp(-accelRate * dt)
          );
        }

        const stepDist = rival.speed * dt;
        rival.totalDistanceTraveled += stepDist;
        rival.s =
          ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) %
          totalLength;
        rival.lapCount = Math.min(
          3,
          Math.floor(Math.max(0, rival.totalDistanceTraveled) / totalLength) + 1
        );

        // Smart AI Racing Line + Proactive Overtaking & Anti-Clumping Lane Selection:
        const laneWeave = Math.sin(tSec * (0.85 + idx * 0.28) + idx * 2.1) * 0.0014;
        const desiredRacingLane = THREE.MathUtils.clamp(
          (lookAheadFrame.racingLineOffset || 0.0) * 0.55 + (rival.laneBias || 0.0) + laneWeave,
          -safeHalfW * 0.78,
          safeHalfW * 0.78
        );

        const aheadPlayerS = ((playerState.s - rival.s) % totalLength + totalLength) % totalLength;
        const behindPlayerS = ((rival.s - playerState.s) % totalLength + totalLength) % totalLength;

        if (
          aheadPlayerS > 0.004 &&
          aheadPlayerS < 0.068 &&
          Math.abs(playerState.lateralOffset - rival.lateralOffset) < 0.0078
        ) {
          // Player is ahead in the same lane -> smartly pick the wider open side of the road to overtake cleanly!
          const passSide =
            Math.abs(playerState.lateralOffset) > 0.0035
              ? -Math.sign(playerState.lateralOffset)
              : idx % 2 === 0
                ? -1
                : 1;
          rival.targetLane = THREE.MathUtils.clamp(
            playerState.lateralOffset + passSide * 0.0102,
            -safeHalfW * 0.82,
            safeHalfW * 0.82
          );
        } else if (
          behindPlayerS > 0.012 &&
          behindPlayerS < 0.042 &&
          Math.abs(playerState.lateralOffset - rival.lateralOffset) < 0.0085 &&
          (isFinalLap || rival.personality === 'aggressive')
        ) {
          // Subtle, fair apex defense without erratic swerving into the player
          const defendLane = THREE.MathUtils.lerp(
            desiredRacingLane,
            playerState.lateralOffset,
            0.32
          );
          rival.targetLane = THREE.MathUtils.clamp(defendLane, -safeHalfW * 0.75, safeHalfW * 0.75);
        } else {
          rival.targetLane = desiredRacingLane;
        }

        // Also check if another AI rival is directly ahead in the same lane and pick an overtaking lane
        for (let otherIdx = 0; otherIdx < rivals.length; otherIdx++) {
          if (otherIdx === idx) continue;
          const other = rivals[otherIdx];
          if (other.eliminated) continue;
          const aheadOtherS = other.totalDistanceTraveled - rival.totalDistanceTraveled;
          if (
            aheadOtherS > 0.004 &&
            aheadOtherS < 0.052 &&
            Math.abs(other.lateralOffset - rival.targetLane) < 0.0072
          ) {
            const altSide = other.lateralOffset >= 0 ? -1 : 1;
            rival.targetLane = THREE.MathUtils.clamp(
              other.lateralOffset + altSide * 0.0088,
              -safeHalfW * 0.82,
              safeHalfW * 0.82
            );
          }
        }

        const prevLat = rival.lateralOffset;
        if (Math.abs(rival.lateralVel || 0.0) > 0.0002) {
          rival.lateralOffset += rival.lateralVel * dt;
          rival.lateralVel *= Math.exp(-7.5 * dt);
          rival.lateralOffset = THREE.MathUtils.clamp(rival.lateralOffset, -safeHalfW, safeHalfW);
        } else {
          rival.lateralVel = 0.0;
          rival.lateralOffset = THREE.MathUtils.lerp(
            rival.lateralOffset,
            rival.targetLane,
            1.0 - Math.exp(-3.8 * dt)
          );
          rival.lateralOffset = THREE.MathUtils.clamp(rival.lateralOffset, -safeHalfW, safeHalfW);
        }

        if ((rival.spinoutTimer || 0) <= 0) {
          const latSteerRate = (rival.lateralOffset - prevLat) / Math.max(1e-4, dt);
          const targetHeadingYaw = THREE.MathUtils.clamp(-latSteerRate * 1.25, -0.15, 0.15);
          rival.headingYaw = THREE.MathUtils.lerp(
            rival.headingYaw,
            targetHeadingYaw,
            1.0 - Math.exp(-9.5 * dt)
          );
        }
      } else if (playerState.victoryCruise) {
        rival.speed = Math.max(0.0, rival.speed * Math.exp(-0.9 * dt));
        rival.s = ((rival.s + rival.speed * dt) % totalLength + totalLength) % totalLength;
      } else {
        rival.speed = 0.0;
      }
    }

    // -----------------------------------------------------------------------
    // PAIRWISE RIVAL-TO-RIVAL ANTI-STACKING SEPARATION PASS (Spline-Wrapped!)
    // Ensures AI cars NEVER clip or merge inside each other even after player bumps
    // or when lapped / squeezed near guardrails.
    // -----------------------------------------------------------------------
    function resolveRivalToRivalSeparation(iterations = 3) {
      const minRivalDS = 0.0185;
      const minRivalDLat = 0.0078;
      for (let pass = 0; pass < iterations; pass++) {
        for (let i = 0; i < rivals.length; i++) {
          const rA = rivals[i];
          if (rA.eliminated) continue;
          const frameA = samplePoint(rA.s, _sampleFrame);
          const safeHalfW = Math.max(0.0115, (frameA.halfWidth || 0.03049) - 0.0042);

          for (let j = i + 1; j < rivals.length; j++) {
            const rB = rivals[j];
            if (rB.eliminated) continue;

            // Use wrapped spline arc distance so even lapped cars never overlap in 3D space
            const signedDS =
              ((rA.s - rB.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
            const absDS = Math.abs(signedDS);
            const dLat = rA.lateralOffset - rB.lateralOffset;
            const absDLat = Math.abs(dLat);

            if (absDS < minRivalDS && absDLat < minRivalDLat) {
              // 1. Push apart laterally cleanly outside car fender width
              const latSign =
                absDLat > 0.00025
                  ? Math.sign(dLat)
                  : rA.lateralOffset <= 0
                    ? 1
                    : -1;
              const latOverlap = minRivalDLat - absDLat;
              rA.lateralOffset = THREE.MathUtils.clamp(
                rA.lateralOffset + latSign * (latOverlap * 0.56 + 0.0002),
                -safeHalfW,
                safeHalfW
              );
              rB.lateralOffset = THREE.MathUtils.clamp(
                rB.lateralOffset - latSign * (latOverlap * 0.56 + 0.0002),
                -safeHalfW,
                safeHalfW
              );

              // 2. If still overlapping laterally (e.g. pinned against guardrail), enforce clean longitudinal gap
              const newAbsDLat = Math.abs(rA.lateralOffset - rB.lateralOffset);
              if (newAbsDLat < minRivalDLat * 0.90) {
                const sSign = signedDS >= 0 ? 1 : -1;
                const sOverlap = (minRivalDS - absDS) * 0.56 + 0.0003;
                rA.totalDistanceTraveled += sSign * sOverlap;
                rB.totalDistanceTraveled -= sSign * sOverlap;
                rA.s = ((gridStartBase + rA.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                rB.s = ((gridStartBase + rB.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                if (sSign > 0) {
                  rB.speed = Math.min(rB.speed, rA.speed * 0.95);
                } else {
                  rA.speed = Math.min(rA.speed, rB.speed * 0.95);
                }
              }
            }
          }
        }
      }
    }

    if (isRacing) {
      resolveRivalToRivalSeparation(2);
    }

    // -----------------------------------------------------------------------
    // PLAYER-VS-RIVAL COLLISIONS, SLIPSTREAM DRAFTING & REAL TAKEDOWN PHYSICS
    // -----------------------------------------------------------------------
    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) continue;

      if (isRacing) {
        const signedDS =
          ((playerState.s - rival.s + totalLength * 0.5) % totalLength) - totalLength * 0.5;
        const absDS = Math.abs(signedDS);
        const latDelta = playerState.lateralOffset - rival.lateralOffset;
        const absDLat = Math.abs(latDelta);
        const absDHop = Math.abs((playerState.hopHeight || 0.0) - (rival.hopHeight || 0.0));

        if ((rival.nearMissCooldown || 0) > 0) {
          rival.nearMissCooldown = Math.max(0, rival.nearMissCooldown - dt);
        }

        // 0. Detect Final-Lap Rival Hard Overtake (Evil Laugh Taunt!)
        const isAheadNow = signedDS < -0.004;
        const wasBehind = rival.wasAheadOfPlayer === false;
        const isFinalLap = (playerState.lapCount || 1) >= 3;
        if (
          isFinalLap &&
          wasBehind &&
          isAheadNow &&
          absDS < 0.025 &&
          (rival.spinoutTimer || 0) <= 0 &&
          audioSynth &&
          audioSynth.playEvilLaugh
        ) {
          audioSynth.playEvilLaugh();
        }
        rival.wasAheadOfPlayer = isAheadNow;

        // 1. Aerodynamic Slipstream Draft (when tucked closely behind a rival at high speed — silent nitro trickle, zero banner clutter)
        if (
          signedDS < -0.0145 &&
          signedDS > -0.068 &&
          absDLat < 0.0052 &&
          playerState.speed > 0.085 &&
          (rival.spinoutTimer || 0) <= 0
        ) {
          playerState.slipstreamTimer = 0.25;
          playerState.boostCharge = Math.min(1.0, (playerState.boostCharge || 0) + dt * 0.28);
        }

        // True 3D supercar physical bounding box in spline space (~14.2mm length x ~6.4mm width)
        // Ensures side-by-side cars NEVER merge or clip their fenders through each other!
        const minDS = 0.0142;
        const minDLat = 0.0064;

        // 1B. Close Near-Miss High-Speed Overtake Flyby Whoosh (`pass1`/`pass2` MP3 — silent nitro reward, zero screen text spam)!
        if (
          absDS < 0.0155 &&
          absDLat >= minDLat &&
          absDLat < 0.0118 &&
          absDHop < 0.0045 &&
          playerState.speed > 0.105 &&
          (rival.nearMissCooldown || 0) <= 0 &&
          (rival.spinoutTimer || 0) <= 0
        ) {
          rival.nearMissCooldown = 2.4;
          playerState.boostCharge = Math.min(1.0, (playerState.boostCharge || 0) + 0.09);
          playerState.driftScore = Math.round((playerState.driftScore || 0) + 150);
          if (audioSynth && audioSynth.playNearMissWhoosh) {
            audioSynth.playNearMissWhoosh(Math.sign(latDelta) || 1);
          }
        }

        if (absDS < minDS && absDLat < minDLat && absDHop < 0.0040) {
          const pushDir =
            Math.abs(latDelta) > 0.0003
              ? Math.sign(latDelta)
              : Math.abs(rival.lateralOffset) > 0.0045
                ? -Math.sign(rival.lateralOffset)
                : idx % 2 === 0
                  ? 1
                  : -1;

          // Check for Asphalt TAKEDOWN! (Boosting/Shockwave collision, drifting slam, OR slamming rival into outer guardrail)
          const isBoostAttack =
            (playerState.boostActive || 0) > 0.05 ||
            (playerState.shockwaveTimer || 0) > 0.0 ||
            (playerState.isDrifting && playerState.speed > 0.13);
          const isWallSlam =
            Math.abs(rival.lateralOffset) >=
            Math.max(0.0115, (playerState.halfWidth || 0.03049) - 0.0082);
          const canTakedown = (isBoostAttack || isWallSlam) && (rival.spinoutTimer || 0) <= 0.0;

          if (canTakedown && rival.bumpCooldown <= 0) {
            // GROUNDED HEAVY TAKEDOWN PHYSICS:
            // Shoves rival sideways across the asphalt with sparks & fishtail skid — ZERO vertical flying box!
            rival.spinoutTimer = 1.25;
            rival.spinoutDir = -pushDir || 1;
            rival.takedownSparkTimer = 0.35;
            rival.bumpCooldown = 1.15;
            rival.hopVel = 0.0;
            rival.hopHeight = 0.0;
            rival.lateralVel = -pushDir * 0.028;
            const maxPushLat = Math.max(0.0068, (playerState.halfWidth || 0.03049) - 0.0044);
            rival.lateralOffset = THREE.MathUtils.clamp(
              playerState.lateralOffset - pushDir * (minDLat + 0.0014),
              -maxPushLat,
              maxPushLat
            );
            rival.speed = Math.max(0.055, rival.speed * 0.58);
            rival.totalDistanceTraveled -= 0.0055;
            rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;

            playerState.carImpactTimer = 0.24;
            playerState.boostCharge = Math.min(1.0, (playerState.boostCharge || 0) + 0.45);
            playerState.boostActive = Math.max(playerState.boostActive || 0, 1.35);
            playerState.driftScore = Math.round((playerState.driftScore || 0) + 500);
            playerState.cameraShake = 0.26;

            if (
              playerState.pendingImpacts &&
              playerState.pendingImpactCount < playerState.pendingImpacts.length
            ) {
              const contactFrame = samplePoint(rival.s);
              _contactPos
                .copy(rival.position)
                .addScaledVector(contactFrame.normal, 0.0018);
              _contactNorm
                .copy(contactFrame.right)
                .multiplyScalar(-pushDir)
                .addScaledVector(contactFrame.normal, 0.4)
                .normalize();
              const slot = playerState.pendingImpacts[playerState.pendingImpactCount++];
              slot.pos.copy(_contactPos);
              slot.normal.copy(_contactNorm);
              slot.severity = 0.85;
            }
            if (globalCollisionAudioCooldown <= 0 && audioSynth) {
              globalCollisionAudioCooldown = 0.85;
              if (audioSynth.playRailImpact) {
                audioSynth.playRailImpact(0.85);
              }
            }
          } else {
            const isLongitudinalRam = absDLat < 0.0036 && absDS > 0.0078;
            const maxPushLat = Math.max(0.0068, (playerState.halfWidth || 0.03049) - 0.0044);
            const softResolve = 1.0 - Math.exp(-22.0 * dt);

            if (isLongitudinalRam) {
              const overlapS = Math.max(0.0, minDS - absDS);
              if (signedDS < 0) {
                // Player bumped rival from behind: push rival cleanly outside minDS & nudge rival aside
                const pushRivalS = overlapS * 0.92 + 0.0004;
                rival.totalDistanceTraveled += pushRivalS;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;

                rival.lateralVel = THREE.MathUtils.lerp(rival.lateralVel || 0, -pushDir * 0.020, softResolve);
                rival.targetLane = THREE.MathUtils.clamp(
                  rival.lateralOffset - pushDir * 0.0095,
                  -maxPushLat * 0.85,
                  maxPushLat * 0.85
                );
                rival.speed = Math.max(rival.speed, playerState.speed * 1.03);
                playerState.speed *= 0.985;
              } else {
                // Rival bumped player from behind: rival yields immediately behind minDS and opens an overtaking lane
                const pushRivalBackS = overlapS * 0.92 + 0.0004;
                rival.totalDistanceTraveled -= pushRivalBackS;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
                rival.lateralVel = THREE.MathUtils.lerp(rival.lateralVel || 0, -pushDir * 0.018, softResolve);
                rival.targetLane = THREE.MathUtils.clamp(
                  -pushDir * 0.0096,
                  -maxPushLat * 0.85,
                  maxPushLat * 0.85
                );
                rival.speed = Math.min(rival.speed, playerState.speed * 0.95);
              }
            } else {
              // Crisp, Zero-Merging Door-to-Door Side-Scrape Separation:
              // Immediately enforce non-penetrating lateral clearance (>= minDLat) so car bodies never merge into each other!
              const targetRivalLat = playerState.lateralOffset - pushDir * (minDLat + 0.0003);
              const clampedRivalLat = THREE.MathUtils.clamp(targetRivalLat, -maxPushLat, maxPushLat);
              rival.lateralOffset = THREE.MathUtils.lerp(
                rival.lateralOffset,
                clampedRivalLat,
                1.0 - Math.exp(-38.0 * dt)
              );
              // Guarantee strict hard non-overlap so 3D fenders never intersect
              if (Math.abs(playerState.lateralOffset - rival.lateralOffset) < minDLat * 0.94) {
                rival.lateralOffset = clampedRivalLat;
              }
              // If the rival is pinned against the outer wall and cannot move further out, separate longitudinally & push player inward
              const remainingOverlap = minDLat - Math.abs(playerState.lateralOffset - rival.lateralOffset);
              if (remainingOverlap > 0.0004) {
                playerState.knockbackLateralVel = pushDir * Math.max(0.0082, Math.abs(playerState.knockbackLateralVel || 0));
                const sSign = signedDS >= 0 ? -1 : 1;
                rival.totalDistanceTraveled += sSign * (minDS - absDS) * 0.45;
                rival.s = ((gridStartBase + rival.totalDistanceTraveled) % totalLength + totalLength) % totalLength;
              }

              rival.lateralVel = THREE.MathUtils.lerp(
                rival.lateralVel || 0.0,
                -pushDir * 0.021,
                softResolve
              );
              rival.targetLane = THREE.MathUtils.clamp(
                rival.lateralOffset - pushDir * 0.0090,
                -maxPushLat * 0.85,
                maxPushLat * 0.85
              );
            }

            const isStartLaunchGrace = (playerState.totalRaceTime || 0.0) < 1.8;
            if (rival.bumpCooldown <= 0 && !isStartLaunchGrace) {
              rival.bumpCooldown = 0.42;
              playerState.carImpactTimer = 0.20;
              // Crisp tactile side-scrape impulse & subtle yaw deflection (feels solid without flinging off-track)
              playerState.knockbackLateralVel = pushDir * (isLongitudinalRam ? 0.0038 : 0.0068);
              playerState.speed *= isLongitudinalRam ? 0.978 : 0.988;
              playerState.headingYaw = THREE.MathUtils.clamp(
                (playerState.headingYaw || 0.0) - pushDir * 0.032,
                -0.32,
                0.32
              );
              rival.headingYaw = THREE.MathUtils.clamp(
                rival.headingYaw + pushDir * 0.065,
                -0.22,
                0.22
              );
              playerState.cameraShake = Math.max(
                playerState.cameraShake || 0.0,
                isLongitudinalRam ? 0.24 : 0.19
              );
              if (
                playerState.pendingImpacts &&
                playerState.pendingImpactCount < playerState.pendingImpacts.length
              ) {
                const contactFrame = samplePoint(rival.s);
                _contactPos
                  .copy(playerState.position)
                  .add(rival.position)
                  .multiplyScalar(0.5)
                  .addScaledVector(contactFrame.normal, 0.0018);
                _contactNorm
                  .copy(contactFrame.right)
                  .multiplyScalar(pushDir)
                  .addScaledVector(contactFrame.normal, 0.42)
                  .normalize();
                const slot = playerState.pendingImpacts[playerState.pendingImpactCount++];
                slot.pos.copy(_contactPos);
                slot.normal.copy(_contactNorm);
                slot.severity = isLongitudinalRam ? 0.56 : 0.44;
              }
              if (globalCollisionAudioCooldown <= 0 && audioSynth && audioSynth.playRailImpact) {
                globalCollisionAudioCooldown = 0.42;
                audioSynth.playRailImpact(isLongitudinalRam ? 0.68 : 0.54);
              }
            }
          }
        }
      }
    }

    // Post-collision Rival-vs-Rival separation pass: guarantees player shoves/takedowns
    // NEVER push one rival car inside another rival car!
    if (isRacing) {
      resolveRivalToRivalSeparation(3);
    }

    // Update 3D World Transforms on the track spline (strictly grounded on 4 tires, zero merging!)
    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      if (rival.eliminated) continue;

      const frame = samplePoint(rival.s);
      rival.position
        .copy(frame.pos)
        .addScaledVector(frame.right, rival.lateralOffset)
        .addScaledVector(frame.normal, 0.0003 + rival.hopHeight);

      rival.mesh.position.copy(rival.position);

      _left.crossVectors(frame.normal, frame.tangent).normalize();
      _rotMat.makeBasis(_left, frame.normal, frame.tangent);
      _baseQuat.setFromRotationMatrix(_rotMat);
      _yawQuat.setFromAxisAngle(frame.normal, rival.headingYaw);
      rival.mesh.quaternion.copy(_yawQuat.multiply(_baseQuat));

      if ((rival.spinoutTimer || 0) > 0) {
        // Subtle grounded suspension body roll (~2 deg max) during fishtail skid — zero vertical pitch tumble!
        const spinFrac = Math.min(1.0, rival.spinoutTimer / 1.25);
        const skidBodyRoll = Math.sin(tSec * 14.0 + idx) * 0.036 * spinFrac;
        _tumbleEuler.set(0, 0, skidBodyRoll, 'YXZ');
        _tumbleQuat.setFromEuler(_tumbleEuler);
        rival.mesh.quaternion.multiply(_tumbleQuat);
      }

      // Spin wheels & update AI exhaust flames
      if (rival.cosmoCar) {
        rival.cosmoCar.spinWheels(rival.speed * dt);
        rival.cosmoCar.steerFrontWheels(rival.headingYaw);
      } else if (rival.s64WheelUpdater) {
        rival.s64WheelUpdater(dt, rival.speed, (rival.boostTimer || 0) > 0);
      } else {
        const spinDelta = (rival.speed / 0.002) * dt;
        for (let wIdx = 0; wIdx < rival.wheels.length; wIdx++) {
          rival.wheels[wIdx].rotation.x += spinDelta;
        }
      }
    }

    return getPlayerRank(playerState);
  }

  function reset() {
    for (let idx = 0; idx < rivals.length; idx++) {
      const rival = rivals[idx];
      const cfg = RIVAL_CONFIGS[idx];
      const gridSlot = resolveRivalGridSlot(idx, cfg);
      rival.totalDistanceTraveled = gridSlot.signedOffsetFromStart;
      rival.s = gridSlot.s;
      rival.lateralOffset = gridSlot.lateralOffset;
      rival.lateralVel = 0.0;
      rival.targetLane = gridSlot.lateralOffset;
      rival.speed = 0.0;
      rival.headingYaw = gridSlot.headingYaw || 0.0;
      rival.lapCount = 1;
      rival.spinoutTimer = 0.0;
      rival.spinoutDir = 1;
      rival.takedownSparkTimer = 0.0;
      rival.bumpCooldown = 0.0;
      rival.boostTimer = 0.0;
      rival.hopHeight = 0.0;
      rival.hopVel = 0.0;
      rival.heldItem = null;
      rival.itemCooldown = 6.5 + idx * 2.0;
      rival.rank = idx + 2;
      rival.eliminated = false;
      rival.mesh.visible = rivalsEnabled;

      const frame = samplePoint(rival.s);
      rival.position
        .copy(frame.pos)
        .addScaledVector(frame.right, rival.lateralOffset)
        .addScaledVector(frame.normal, 0.0003);
      rival.mesh.position.copy(rival.position);

      _left.crossVectors(frame.normal, frame.tangent).normalize();
      _rotMat.makeBasis(_left, frame.normal, frame.tangent);
      _baseQuat.setFromRotationMatrix(_rotMat);
      _yawQuat.setFromAxisAngle(frame.normal, rival.headingYaw);
      rival.mesh.quaternion.copy(_yawQuat.multiply(_baseQuat));
    }
  }

  function setSplineData(newSplineData) {
    if (!newSplineData || !Array.isArray(newSplineData.samples)) return;
    samples = newSplineData.samples;
    N = samples.length;
    totalLength = newSplineData.total_length_m || 3.2825;
    gridSlots = Array.isArray(newSplineData.gridSlots) ? newSplineData.gridSlots : [];
    startFinishArc = samples[Math.min(newSplineData.startFinishIdx ?? 1, N - 1)].arc_length_m;
    gridStartBase = startFinishArc;
    reset();
  }

  // Initialize exact starting grid transforms at boot
  reset();

  return {
    rootGroup,
    rivals,
    update,
    reset,
    setSplineData,
    attachS64RivalModels,
    attachCosmoRivalModels,
    getPlayerRank,
    getActiveRacersCount,
    eliminateLastPlace,
    setEnabled,
    getRivalsData: () =>
      rivals.map((r) => ({
        id: r.id,
        name: r.name,
        color: r.color,
        rank: r.rank,
        isLeader: r.rank === 1 && !r.eliminated,
        eliminated: Boolean(r.eliminated),
        totalDistanceTraveled: r.totalDistanceTraveled || 0,
        speedKmh: Math.round(Math.abs(r.speed) * 240.0 * 3.6),
        position: [r.position.x, r.position.y, r.position.z],
      })),
  };
}
