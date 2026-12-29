import * as THREE from 'three';
import { createSupercarInstance } from './SupercarLoader.js';

/**
 * Option A Dynamic Pit-Bay Lobby Lineup (3 real 3D cars max = smooth Android 60 FPS):
 *  - Center Hero Bay (managed by microKart): Current EQUIPPED car (rotatable)
 *  - Left & Right Side Bays: 2 dynamically rotating showcase cars that refresh
 *    whenever the user visits Lobby or equips a different car (never static!).
 *
 * Also mounts sleek overhead white LED light bars matching motorsport pit-bay reflections.
 */
const SHOWCASE_POOL = [
  'strada_corsa_6s',
  'strada_falco_r',
  'strada_strale_82',
  'gtr_18',
  'velocity_v12',
  'hyper_01',
  'valkyr_aero',
  'ferrari',
  'silver_arrow',
  'razor_f82',
  'apex_g82',
  'solstice_ie',
  'v12_goblin',
];

export function createLobbyLineupManager(parentGroup) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'LobbyPitBayLineup';
  rootGroup.visible = false;
  parentGroup.add(rootGroup);

  const leftSlot = new THREE.Group();
  leftSlot.name = 'LobbyBayLeft';
  leftSlot.position.set(-0.0172, 0.0, -0.0108);
  leftSlot.rotation.y = 0.36;
  rootGroup.add(leftSlot);

  const rightSlot = new THREE.Group();
  rightSlot.name = 'LobbyBayRight';
  rightSlot.position.set(0.0178, 0.0, -0.0114);
  rightSlot.rotation.y = -0.36;
  rootGroup.add(rightSlot);

  // Subtle overhead motorsport LED strip bars for sharp clearcoat reflections (zero extra shadows)
  const ledGroup = new THREE.Group();
  ledGroup.name = 'LobbyPitBayLedStrips';
  const ledGeo = new THREE.BoxGeometry(0.018, 0.00028, 0.0014);
  const ledMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 0.98, 1.0),
    transparent: true,
    opacity: 0.72,
  });
  const stripPositions = [
    [-0.014, 0.0195, -0.004],
    [0.0, 0.0205, 0.003],
    [0.014, 0.0195, -0.004],
    [0.0, 0.0195, -0.014],
  ];
  for (const [x, y, z] of stripPositions) {
    const strip = new THREE.Mesh(ledGeo, ledMat);
    strip.position.set(x, y, z);
    ledGroup.add(strip);
  }
  rootGroup.add(ledGroup);

  let activeLeft = null;
  let activeRight = null;
  let activeHeroId = '';
  let rotationCounter = 0;
  let loadSeq = 0;

  function disposeInstance(inst) {
    if (!inst) return;
    try {
      inst.assemblyRoot?.removeFromParent?.();
      inst.dispose?.();
    } catch {
      // ignore disposal errors
    }
  }

  function pickTwoSideCars(heroId, ownedIds = []) {
    const heroKey = String(heroId || '').toLowerCase();
    const preferredOwned = (Array.isArray(ownedIds) ? ownedIds : [])
      .map((id) => String(id).toLowerCase())
      .filter((id) => id && id !== heroKey && SHOWCASE_POOL.includes(id));
    const pool = SHOWCASE_POOL.filter((id) => id !== heroKey && !preferredOwned.includes(id));
    const combined = [...preferredOwned, ...pool];
    if (combined.length < 2) return ['strada_corsa_6s', 'gtr_18'];
    const offset = (rotationCounter * 2) % combined.length;
    const first = combined[offset];
    const second = combined[(offset + 1 + Math.floor(rotationCounter / 2) % Math.max(1, combined.length - 1)) % combined.length];
    return first === second ? [first, combined[(offset + 1) % combined.length]] : [first, second];
  }

  async function mountSlot(slot, carId, scale = 0.90) {
    const inst = await createSupercarInstance(carId, null, { lite: true, isRival: false });
    inst.assemblyRoot.scale.setScalar(scale);
    inst.assemblyRoot.visible = true;
    // Keep wheels straight & poised in the pit bay
    if (inst.steerFrontWheels) inst.steerFrontWheels(0.08);
    // Align lowest vertex flush to floor Y = 0 in slot space
    inst.assemblyRoot.position.set(0, 0, 0);
    inst.assemblyRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inst.modelContainer || inst.assemblyRoot);
    if (Number.isFinite(box.min.y)) {
      inst.assemblyRoot.position.y -= box.min.y;
    }
    slot.add(inst.assemblyRoot);
    return inst;
  }

  async function sync(heroCarId, ownedIds = [], forceRotate = false) {
    const key = String(heroCarId || '').toLowerCase();
    if (!forceRotate && key === activeHeroId && activeLeft && activeRight) return;
    if (forceRotate) rotationCounter += 1;
    activeHeroId = key;

    const mySeq = ++loadSeq;
    const [leftId, rightId] = pickTwoSideCars(key, ownedIds);

    try {
      const [nextLeft, nextRight] = await Promise.all([
        mountSlot(leftSlot, leftId, 0.90),
        mountSlot(rightSlot, rightId, 0.90),
      ]);
      if (mySeq !== loadSeq) {
        disposeInstance(nextLeft);
        disposeInstance(nextRight);
        return;
      }
      disposeInstance(activeLeft);
      disposeInstance(activeRight);
      activeLeft = nextLeft;
      activeRight = nextRight;
    } catch (err) {
      console.warn('[LobbyLineup] Could not refresh side showcase cars:', err);
    }
  }

  function setFloorY(y) {
    rootGroup.position.y = Number.isFinite(y) ? y : 0;
  }

  function setPreset(preset = 'sunset') {
    const night = preset === 'night';
    const day = preset === 'day';
    ledMat.opacity = night ? 0.95 : day ? 0.48 : 0.72;
    const mix = night ? 1.0 : day ? 0.0 : 0.4;
    activeLeft?.setShowroomNightMix?.(mix);
    activeRight?.setShowroomNightMix?.(mix);
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible);
  }

  function dispose() {
    loadSeq++;
    disposeInstance(activeLeft);
    disposeInstance(activeRight);
    activeLeft = null;
    activeRight = null;
    ledGeo.dispose();
    ledMat.dispose();
    rootGroup.removeFromParent();
  }

  return {
    rootGroup,
    sync,
    setFloorY,
    setPreset,
    setVisible,
    dispose,
  };
}
