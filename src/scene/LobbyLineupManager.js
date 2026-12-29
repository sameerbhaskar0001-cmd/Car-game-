import * as THREE from 'three';
import { createSupercarInstance } from './SupercarLoader.js';

/**
 * Static 3-Car Pit-Bay Lobby Lineup (Option A — smooth Android 60 FPS):
 *  - Center Hero Bay (managed by microKart): Current equipped car (static, poised)
 *  - Left & Right Side Bays: 2 fixed showcase cars flanking the center hero car
 *    (only swaps a slot if it matches the equipped center car so there are zero duplicates).
 *
 * Includes lightweight overhead white LED strip bars for crisp clearcoat reflections.
 */
const FIXED_LEFT_CAR = 'strada_corsa_6s';
const FIXED_RIGHT_CAR = 'gtr_18';
const FALLBACK_SIDE_CAR = 'strada_falco_r';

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

  // Subtle overhead motorsport LED strip bars for crisp clearcoat reflections (zero extra shadows)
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
  let activeLeftId = '';
  let activeRightId = '';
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

  function resolveStaticSideCars(heroId) {
    const key = String(heroId || '').toLowerCase();
    const leftId = key === FIXED_LEFT_CAR ? FALLBACK_SIDE_CAR : FIXED_LEFT_CAR;
    const rightId = key === FIXED_RIGHT_CAR ? FALLBACK_SIDE_CAR : FIXED_RIGHT_CAR;
    return [leftId, rightId === leftId ? 'strada_strale_82' : rightId];
  }

  async function mountSlot(slot, carId, scale = 0.90) {
    try {
      const inst = await createSupercarInstance(carId, null, { lite: true, isRival: false });
      inst.assemblyRoot.scale.setScalar(scale);
      inst.assemblyRoot.visible = true;
      if (inst.steerFrontWheels) inst.steerFrontWheels(0.0);
      inst.assemblyRoot.position.set(0, 0, 0);
      inst.assemblyRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(inst.modelContainer || inst.assemblyRoot);
      if (Number.isFinite(box.min.y)) {
        inst.assemblyRoot.position.y -= box.min.y;
      }
      slot.add(inst.assemblyRoot);
      return inst;
    } catch (err) {
      console.warn(`[LobbyLineup] Side car ${carId} skipped:`, err);
      return null;
    }
  }

  async function sync(heroCarId) {
    const key = String(heroCarId || '').toLowerCase();
    const [nextLeftId, nextRightId] = resolveStaticSideCars(key);
    if (key === activeHeroId && nextLeftId === activeLeftId && nextRightId === activeRightId && (activeLeft || activeRight)) {
      return;
    }
    activeHeroId = key;
    activeLeftId = nextLeftId;
    activeRightId = nextRightId;

    const mySeq = ++loadSeq;
    const [nextLeft, nextRight] = await Promise.all([
      mountSlot(leftSlot, nextLeftId, 0.90),
      mountSlot(rightSlot, nextRightId, 0.90),
    ]);
    if (mySeq !== loadSeq) {
      disposeInstance(nextLeft);
      disposeInstance(nextRight);
      return;
    }
    if (nextLeft) {
      disposeInstance(activeLeft);
      activeLeft = nextLeft;
    }
    if (nextRight) {
      disposeInstance(activeRight);
      activeRight = nextRight;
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
