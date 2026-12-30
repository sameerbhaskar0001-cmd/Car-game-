import * as THREE from 'three';
import { createSupercarInstance } from './SupercarLoader.js';
import { LOBBY_SHOWROOM_CFG } from '../rendering/chaseMasterShowrooms';

/**
 * Static 3-Car Pit-Hangar Lobby Lineup (exact lobby_pit_hangar.glb diagonal bays):
 *  - Bay 0 (hero, front-right [5.5, 0, 3.5]m, yaw -32°): Current equipped car (managed by microKart, synced with Garage!)
 *  - Bay 1 (parked_1, center [2.86, 0, 1.86]m, yaw -32°): #1 best Garage model (`gtr_18` — McLaren P1 GTR)
 *  - Bay 2 (parked_2, left [0.22, 0, 0.22]m, yaw -32°): #2 best Garage model (`velocity_v12` — Lamborghini Aventador)
 *  - If either best car matches the equipped hero car, promotes the #3 best model (`hyper_01` — Porsche 911)
 *    so there are zero duplicates. Fast 199 KB fallback (`strada_falco_r`) ensures all 3 bays stay filled.
 *  - All 3 cars are 100% static at exact real-world scale (0.72 ≈ 4.50 m).
 */
const BEST_SHOWCASE_ORDER = ['gtr_18', 'velocity_v12', 'hyper_01', 'v12_goblin'];
const FAST_FALLBACK_CAR = 'strada_falco_r';
const SHOWROOM_CAR_SCALE = 0.72;

export function createLobbyLineupManager(parentGroup) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'LobbyPitHangarLineup';
  rootGroup.visible = false;
  parentGroup.add(rootGroup);

  const bay1 = LOBBY_SHOWROOM_CFG.bays[1];
  const bay2 = LOBBY_SHOWROOM_CFG.bays[2];

  const slot1 = new THREE.Group();
  slot1.name = 'LobbyBayParked1';
  slot1.position.set(bay1.position[0], bay1.position[1], bay1.position[2]);
  slot1.rotation.y = bay1.yaw;
  rootGroup.add(slot1);

  const slot2 = new THREE.Group();
  slot2.name = 'LobbyBayParked2';
  slot2.position.set(bay2.position[0], bay2.position[1], bay2.position[2]);
  slot2.rotation.y = bay2.yaw;
  rootGroup.add(slot2);

  let active1 = null;
  let active2 = null;
  let activeHeroId = '';
  let active1Id = '';
  let active2Id = '';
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

  function resolveBestSideCars(heroId) {
    const key = String(heroId || '').toLowerCase();
    const picks = BEST_SHOWCASE_ORDER.filter((id) => id !== key);
    return [picks[0] || FAST_FALLBACK_CAR, picks[1] || 'strada_corsa_6s'];
  }

  function applySlotNightMix(inst, preset) {
    if (!inst) return;
    if (inst.setShowroomNightMix) {
      const mix = preset === 'night' ? 1.0 : preset === 'day' ? 0.0 : 0.35;
      inst.setShowroomNightMix(mix, false);
    }
    if (inst.setHeadlightIntensity) {
      inst.setHeadlightIntensity(0.95, true);
    }
  }

  async function mountSingle(slot, carId, scale = SHOWROOM_CAR_SCALE) {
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

  async function mountSlotWithFallback(slot, carId, fallbackId, scale = SHOWROOM_CAR_SCALE) {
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
    const [next1Id, next2Id] = resolveBestSideCars(key);
    const sameConfig = key === activeHeroId && next1Id === active1Id && next2Id === active2Id;

    if (sameConfig && active1 && active2) return;
    if (sameConfig && syncing) return;
    if (sameConfig && Date.now() < retryAfterMs) return;

    const need1 = !sameConfig || !active1;
    const need2 = !sameConfig || !active2;

    activeHeroId = key;
    active1Id = next1Id;
    active2Id = next2Id;
    syncing = true;

    const fallback1 = key === FAST_FALLBACK_CAR ? 'strada_corsa_6s' : FAST_FALLBACK_CAR;
    const fallback2 = key === 'strada_corsa_6s' ? FAST_FALLBACK_CAR : 'strada_corsa_6s';

    const mySeq = ++loadSeq;
    try {
      const [next1, next2] = await Promise.all([
        need1 ? mountSlotWithFallback(slot1, next1Id, fallback1, SHOWROOM_CAR_SCALE) : Promise.resolve(null),
        need2 ? mountSlotWithFallback(slot2, next2Id, fallback2, SHOWROOM_CAR_SCALE) : Promise.resolve(null),
      ]);
      if (mySeq !== loadSeq) {
        disposeInstance(next1);
        disposeInstance(next2);
        return;
      }
      if (need1 && next1) {
        disposeInstance(active1);
        active1 = next1;
      }
      if (need2 && next2) {
        disposeInstance(active2);
        active2 = next2;
      }
      retryAfterMs = !active1 || !active2 ? Date.now() + 3000 : 0;
    } finally {
      if (mySeq === loadSeq) syncing = false;
    }
  }

  function setFloorY(y) {
    rootGroup.position.y = Number.isFinite(y) ? y : 0;
  }

  function setPreset(preset = 'sunset') {
    lastPreset = preset === 'day' || preset === 'night' ? preset : 'sunset';
    applySlotNightMix(active1, lastPreset);
    applySlotNightMix(active2, lastPreset);
  }

  function setVisible(visible) {
    rootGroup.visible = Boolean(visible);
  }

  function dispose() {
    loadSeq++;
    syncing = false;
    disposeInstance(active1);
    disposeInstance(active2);
    active1 = null;
    active2 = null;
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
