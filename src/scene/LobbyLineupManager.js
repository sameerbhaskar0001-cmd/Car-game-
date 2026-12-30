import * as THREE from 'three';
import { createSupercarInstance } from './SupercarLoader.js';

/**
 * Static 3-Car Pit-Bay Lobby Lineup (Option A — smooth Android 60 FPS):
 *  - Center Hero Bay (managed by microKart): Current equipped car (static, poised)
 *  - Left & Right Side Bays: 2 fixed showcase cars flanking the center hero car
 *    inside the enclosed Bayform pit bay (uses real ceiling LED bars on garage_room.glb —
 *    ZERO floating sky strips!).
 *  - Only swaps a side slot if it matches the equipped center car (zero duplicates).
 *  - If the right-side GLB (`gtr_18`) fails to load on a constrained WebView, automatically
 *    falls back to the fast 199 KB `strada_falco_r` binary `.car` so all 3 cars are always visible.
 */
const FIXED_LEFT_CAR = 'strada_corsa_6s';
const FIXED_RIGHT_CAR = 'gtr_18';
const FALLBACK_SIDE_CAR = 'strada_falco_r';
const ALT_FALLBACK_CAR = 'strada_strale_82';

export function createLobbyLineupManager(parentGroup) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'LobbyPitBayLineup';
  rootGroup.visible = false;
  parentGroup.add(rootGroup);

  // Enclosed Bayform pit bay (scaled X: [-0.0271..+0.0271], Z: [-0.0305..+0.0305])
  // Carefully spaced echelon lineup flanking center hero car [0, 0, 0.0015] with zero bumper overlap.
  const leftSlot = new THREE.Group();
  leftSlot.name = 'LobbyBayLeft';
  leftSlot.position.set(-0.0142, 0.0, -0.0064);
  leftSlot.rotation.y = 0.22;
  rootGroup.add(leftSlot);

  const rightSlot = new THREE.Group();
  rightSlot.name = 'LobbyBayRight';
  rightSlot.position.set(0.0142, 0.0, -0.0064);
  rightSlot.rotation.y = -0.22;
  rootGroup.add(rightSlot);

  let activeLeft = null;
  let activeRight = null;
  let activeHeroId = '';
  let activeLeftId = '';
  let activeRightId = '';
  let syncing = false;
  let retryAfterMs = 0;
  let loadSeq = 0;
  let lastPreset = 'sunset';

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
    let rightId = key === FIXED_RIGHT_CAR ? FALLBACK_SIDE_CAR : FIXED_RIGHT_CAR;
    if (rightId === leftId) {
      rightId = key === ALT_FALLBACK_CAR ? FIXED_RIGHT_CAR : ALT_FALLBACK_CAR;
    }
    return [leftId, rightId];
  }

  function applySlotNightMix(inst, preset) {
    if (!inst?.setShowroomNightMix) return;
    const mix = preset === 'night' ? 1.0 : preset === 'day' ? 0.0 : 0.4;
    inst.setShowroomNightMix(mix, false);
  }

  async function mountSingle(slot, carId, scale = 0.86) {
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
    applySlotNightMix(inst, lastPreset);
    slot.add(inst.assemblyRoot);
    return inst;
  }

  async function mountSlotWithFallback(slot, carId, fallbackId, scale = 0.86) {
    try {
      return await mountSingle(slot, carId, scale);
    } catch (err) {
      console.warn(`[LobbyLineup] Side car ${carId} failed, trying fallback ${fallbackId}:`, err);
      if (fallbackId && fallbackId !== carId) {
        try {
          return await mountSingle(slot, fallbackId, scale);
        } catch (err2) {
          console.warn(`[LobbyLineup] Fallback side car ${fallbackId} also failed:`, err2);
        }
      }
      return null;
    }
  }

  async function sync(heroCarId) {
    const key = String(heroCarId || '').toLowerCase();
    const [nextLeftId, nextRightId] = resolveStaticSideCars(key);
    const sameConfig =
      key === activeHeroId && nextLeftId === activeLeftId && nextRightId === activeRightId;

    if (sameConfig && activeLeft && activeRight) return;
    if (sameConfig && syncing) return;
    if (sameConfig && Date.now() < retryAfterMs) return;

    const needLeft = !sameConfig || !activeLeft;
    const needRight = !sameConfig || !activeRight;

    activeHeroId = key;
    activeLeftId = nextLeftId;
    activeRightId = nextRightId;
    syncing = true;

    const leftFallback = nextRightId === FALLBACK_SIDE_CAR ? ALT_FALLBACK_CAR : FALLBACK_SIDE_CAR;
    const rightFallback = nextLeftId === FALLBACK_SIDE_CAR ? ALT_FALLBACK_CAR : FALLBACK_SIDE_CAR;

    const mySeq = ++loadSeq;
    try {
      const [nextLeft, nextRight] = await Promise.all([
        needLeft ? mountSlotWithFallback(leftSlot, nextLeftId, leftFallback, 0.86) : Promise.resolve(null),
        needRight ? mountSlotWithFallback(rightSlot, nextRightId, rightFallback, 0.86) : Promise.resolve(null),
      ]);
      if (mySeq !== loadSeq) {
        disposeInstance(nextLeft);
        disposeInstance(nextRight);
        return;
      }
      if (needLeft && nextLeft) {
        disposeInstance(activeLeft);
        activeLeft = nextLeft;
      }
      if (needRight && nextRight) {
        disposeInstance(activeRight);
        activeRight = nextRight;
      }
      if (!activeLeft || !activeRight) {
        retryAfterMs = Date.now() + 3000;
      } else {
        retryAfterMs = 0;
      }
    } finally {
      if (mySeq === loadSeq) syncing = false;
    }
  }

  function setFloorY(y) {
    rootGroup.position.y = Number.isFinite(y) ? y : 0;
  }

  function setPreset(preset = 'sunset') {
    lastPreset = preset === 'day' || preset === 'night' ? preset : 'sunset';
    applySlotNightMix(activeLeft, lastPreset);
    applySlotNightMix(activeRight, lastPreset);
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible);
  }

  function dispose() {
    loadSeq++;
    syncing = false;
    disposeInstance(activeLeft);
    disposeInstance(activeRight);
    activeLeft = null;
    activeRight = null;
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
