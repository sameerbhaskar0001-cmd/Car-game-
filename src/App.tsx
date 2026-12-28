import React, { useEffect, useState, useCallback, useRef } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import {
  AVATAR_EMBLEMS,
  ActiveDuelContext,
  AppSettings,
  AvatarId,
  BODY_KITS,
  BodyKitId,
  BodyKitSpec,
  BossBadgeStatus,
  CarUpgradeLevels,
  CustomizeOptionCategory,
  DAILY_STREAK_REWARDS,
  DEFAULT_APP_SETTINGS,
  DEFAULT_CAREER_STATE,
  DEFAULT_CAR_UPGRADES,
  DEFAULT_DRIVER_PROFILE,
  DEFAULT_FREE_CUSTOMIZE_KEYS,
  DEFAULT_RIVAL_BOSS_BADGES,
  DRIVER_TITLES,
  DailyStreakState,
  DriverProfileState,
  DriverTitleId,
  DuelFinishOutcome,
  GameState,
  HIGHWAY_MICRO_BOUNTIES,
  HighwayBountyRunSummary,
  HighwayNextGoalProgress,
  MAP_SPECS,
  MISSIONS_LIST,
  MapId,
  MapSpec,
  MasterAchievementTierSpec,
  MissionSpec,
  PAINT_OPTIONS,
  PLATE_STYLES,
  PlateStyleId,
  PlayerCareerState,
  RACE_MODES,
  RIM_OPTIONS,
  RIVAL_PROFILES,
  RaceFinishResult,
  RaceModeConfig,
  RaceModeId,
  RaceTelemetry,
  RaceTelemetrySummary,
  RimId,
  RivalId,
  RivalThreadState,
  RivalWagerTier,
  SPOILER_OPTIONS,
  SpoilerId,
  TheRaceEngineBridge,
  UNDERBODY_NEONS,
  UnderbodyNeonId,
  UpgradePartKey,
  WeatherMode,
  findPaintSpec,
  getCompositeRecordKey,
  getCustomizeOptionKey,
  getCustomizeOptionPrice,
  getDriverLevelInfo,
  calculateCarPR,
  getEffectiveCarPerformance,
  getNextRotatedMapId,
  getNextUnlockableProgress,
  getRaceModeConfig,
  getUpgradeCost,
  normalizeCarId,
  normalizeMapId,
  normalizeWeatherMode,
  pickAutoWeatherForMap,
  pickNextStraightHighwayTrack,
  sanitizeDriverNameInput,
  sanitizePlateTextInput,
} from './types/game';
import { SplashScreen } from './components/SplashScreen';
import { MatchLoadingScreen } from './components/MatchLoadingScreen';
import { MainMenu } from './components/MainMenu';
import { EventsScreen, EIGHTEEN_TRACKS, TrackTestEntry } from './components/EventsScreen';
import { GarageScreen } from './components/GarageScreen';
import { MissionsScreen } from './components/MissionsScreen';
import { RaceHUD } from './components/RaceHUD';
import { GameOverScreen } from './components/GameOverScreen';
import { SettingsModal } from './components/SettingsModal';
import { DriverProfileModal } from './components/DriverProfileModal';
import { RivalInboxModal } from './components/RivalInboxModal';
import { MenuSkin } from './components/MenuScreensUI';
import {
  normalizePaintFinish,
  normalizeRimFinish,
  normalizeStripeStyle,
  normalizeWindowTint,
  type CarPersonalizationConfig,
} from './rendering/carPersonalizationFX';
import { normalizePlateStyle } from './rendering/plateRenderer';

const STORAGE_COINS_KEY = 'the_race_3d_coins_v1';
const STORAGE_ECONOMY_V2_KEY = 'the_race_3d_economy_v2';
const STORAGE_KIT_KEY = 'the_race_3d_equipped_kit_v1';
const STORAGE_RIM_KEY = 'the_race_3d_equipped_rim_v1';
const STORAGE_SPOILER_KEY = 'the_race_3d_equipped_spoiler_v1';
const STORAGE_PAINT_KEY = 'the_race_3d_equipped_paint_v1';
const STORAGE_PAINT_ID_KEY = 'the_race_3d_equipped_paint_id_v1';
const STORAGE_UNLOCKED_PAINTS_KEY = 'the_race_3d_unlocked_paints_v1';
const STORAGE_UNLOCKED_RIMS_KEY = 'the_race_3d_unlocked_rims_v1';
const STORAGE_UNLOCKED_SPOILERS_KEY = 'the_race_3d_unlocked_spoilers_v1';
const STORAGE_UNLOCKED_CUSTOM_KEY = 'chase_master_unlocked_custom_v1';
const STORAGE_UNLOCKED_KEY = 'the_race_3d_unlocked_kits_v2';
const STORAGE_MAP_KEY = 'the_race_3d_selected_map_v1';
const STORAGE_TRACK_ID_KEY = 'the_race_3d_selected_track_v1';
const STORAGE_MODE_KEY = 'the_race_3d_selected_mode_v1';
const STORAGE_AUTO_ROTATE_KEY = 'the_race_3d_auto_rotate_v1';
const STORAGE_WEATHER_KEY = 'the_race_3d_weather_v1';
const STORAGE_UPGRADES_KEY = 'the_race_3d_car_upgrades_v1';
const STORAGE_CAREER_KEY = 'the_race_3d_career_v1';
const STORAGE_DAILY_STREAK_KEY = 'the_race_3d_daily_streak_v1';
const STORAGE_APP_SETTINGS_KEY = 'chase_master_settings_v2';
const STORAGE_DRIVER_PROFILE_KEY = 'chase_master_driver_profile_v1';
const STORAGE_RIVAL_INBOX_KEY = 'chase_master_rival_inbox_v1';
const STORAGE_HIGHWAY_BOUNTY_IDX_KEY = 'chase_master_highway_bounty_idx_v1';
const STORAGE_SHOWROOM_NIGHT_KEY = 'the_race_3d_showroom_night_v1';
const STORAGE_PERSONALIZATION_KEY = 'chase_master_personalization_v1';

const DEFAULT_COINS = 25000;

function computeNextGarageGoal(
  totalCoins: number,
  equippedKit: BodyKitSpec,
  upgrades: CarUpgradeLevels,
  unlockedKits: BodyKitId[]
): HighwayNextGoalProgress | null {
  const safeCoins = Math.max(0, Math.round(totalCoins));
  const parts: UpgradePartKey[] = ['engine', 'turbo', 'tires', 'nitro'];
  let cheapestUpgradeCost = Infinity;
  for (const part of parts) {
    const cost = getUpgradeCost(upgrades?.[part] ?? 1);
    if (cost !== null && cost < cheapestUpgradeCost) {
      cheapestUpgradeCost = cost;
    }
  }

  if (Number.isFinite(cheapestUpgradeCost) && cheapestUpgradeCost > 0) {
    const pct = Math.min(100, Math.round((safeCoins / cheapestUpgradeCost) * 100));
    return {
      label: 'Next Upgrade',
      currentCoins: safeCoins,
      targetCoins: cheapestUpgradeCost,
      pct,
      ready: safeCoins >= cheapestUpgradeCost,
    };
  }

  let cheapestCar: BodyKitSpec | null = null;
  for (const kit of BODY_KITS) {
    if (unlockedKits.includes(kit.id) || kit.unlockCost <= 0) continue;
    if (!cheapestCar || kit.unlockCost < cheapestCar.unlockCost) {
      cheapestCar = kit;
    }
  }

  if (cheapestCar) {
    const pct = Math.min(100, Math.round((safeCoins / cheapestCar.unlockCost) * 100));
    return {
      label: `Next Car · ${cheapestCar.name}`,
      currentCoins: safeCoins,
      targetCoins: cheapestCar.unlockCost,
      pct,
      ready: safeCoins >= cheapestCar.unlockCost,
    };
  }

  return null;
}

function createDefaultRivalThreads(): Record<RivalId, RivalThreadState> {
  const now = Date.now();
  return {
    bot_daddy: {
      rivalId: 'bot_daddy',
      status: 'challenge',
      unread: true,
      selectedWager: 500,
      winsAgainst: 0,
      lossesAgainst: 0,
      lastUpdatedAt: now,
    },
    bot_ghost: {
      rivalId: 'bot_ghost',
      status: 'locked',
      unread: false,
      selectedWager: 1000,
      winsAgainst: 0,
      lossesAgainst: 0,
      lastUpdatedAt: 0,
    },
    bot_kira: {
      rivalId: 'bot_kira',
      status: 'locked',
      unread: false,
      selectedWager: 1000,
      winsAgainst: 0,
      lossesAgainst: 0,
      lastUpdatedAt: 0,
    },
    bot_goku: {
      rivalId: 'bot_goku',
      status: 'locked',
      unread: false,
      selectedWager: 2500,
      winsAgainst: 0,
      lossesAgainst: 0,
      lastUpdatedAt: 0,
    },
    bot_erwin: {
      rivalId: 'bot_erwin',
      status: 'locked',
      unread: false,
      selectedWager: 2500,
      winsAgainst: 0,
      lossesAgainst: 0,
      lastUpdatedAt: 0,
    },
  };
}

function loadRivalThreadsState(): Record<RivalId, RivalThreadState> {
  const defaults = createDefaultRivalThreads();
  try {
    const raw = window.localStorage.getItem(STORAGE_RIVAL_INBOX_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<RivalId, Partial<RivalThreadState>>>;
    const validStatuses = new Set(['locked', 'challenge', 'rematch', 'defeated']);
    const validWagers = new Set([500, 1000, 2500]);
    const result = { ...defaults };
    for (const profile of RIVAL_PROFILES) {
      const saved = parsed?.[profile.id];
      if (!saved || typeof saved !== 'object') continue;
      result[profile.id] = {
        rivalId: profile.id,
        status:
          typeof saved.status === 'string' && validStatuses.has(saved.status)
            ? (saved.status as RivalThreadState['status'])
            : defaults[profile.id].status,
        unread: Boolean(saved.unread),
        selectedWager:
          typeof saved.selectedWager === 'number' && validWagers.has(saved.selectedWager)
            ? (saved.selectedWager as RivalWagerTier)
            : defaults[profile.id].selectedWager,
        winsAgainst: Math.max(0, Number(saved.winsAgainst) || 0),
        lossesAgainst: Math.max(0, Number(saved.lossesAgainst) || 0),
        lastUpdatedAt: Math.max(0, Number(saved.lastUpdatedAt) || 0),
      };
    }
    return result;
  } catch {
    return defaults;
  }
}

function loadDriverProfileState(): DriverProfileState {
  try {
    const raw = window.localStorage.getItem(STORAGE_DRIVER_PROFILE_KEY);
    if (!raw) return DEFAULT_DRIVER_PROFILE;
    const parsed = JSON.parse(raw) as Partial<DriverProfileState>;
    const validAvatarIds = new Set(AVATAR_EMBLEMS.map((e) => e.id));
    const validTitleIds = new Set(DRIVER_TITLES.map((t) => t.id));
    const validPlateIds = new Set(PLATE_STYLES.map((p) => p.id));
    const validUnderbodyIds = new Set(UNDERBODY_NEONS.map((u) => u.id));

    const driverName =
      typeof parsed.driverName === 'string' && parsed.driverName.trim()
        ? sanitizeDriverNameInput(parsed.driverName.trim()) || 'SAM'
        : 'SAM';
    const plateTextCustom = Boolean(parsed.plateTextCustom);
    const plateText =
      typeof parsed.plateText === 'string' && parsed.plateText.trim()
        ? sanitizePlateTextInput(parsed.plateText.trim()) || sanitizePlateTextInput(driverName)
        : sanitizePlateTextInput(driverName);

    const unlockedTitleIds: DriverTitleId[] = Array.from(
      new Set<DriverTitleId>([
        'street_rookie',
        ...(Array.isArray(parsed.unlockedTitleIds)
          ? parsed.unlockedTitleIds.filter((id): id is DriverTitleId => validTitleIds.has(id))
          : []),
      ])
    );
    const unlockedPlateStyleIds: PlateStyleId[] = Array.from(
      new Set<PlateStyleId>([
        'classic_white',
        ...(Array.isArray(parsed.unlockedPlateStyleIds)
          ? parsed.unlockedPlateStyleIds
              .map((id) => normalizePlateStyle(String(id)))
              .filter((id): id is PlateStyleId => validPlateIds.has(id))
          : []),
      ])
    );
    let purchasedUnderbodyIds: Set<string> = new Set();
    try {
      const rawCustom = window.localStorage.getItem(STORAGE_UNLOCKED_CUSTOM_KEY);
      if (rawCustom) {
        const parsedCustom = JSON.parse(rawCustom);
        if (Array.isArray(parsedCustom)) {
          for (const k of parsedCustom) {
            if (typeof k === 'string' && k.startsWith('underbody:')) {
              purchasedUnderbodyIds.add(k.slice('underbody:'.length));
            }
          }
        }
      }
    } catch {
      // ignore
    }
    const unlockedUnderbodyIds: UnderbodyNeonId[] = Array.from(
      new Set<UnderbodyNeonId>([
        'none',
        ...(Array.isArray(parsed.unlockedUnderbodyIds)
          ? parsed.unlockedUnderbodyIds.filter(
              (id): id is UnderbodyNeonId =>
                validUnderbodyIds.has(id) &&
                // Legacy default previously forced electric_cyan free; require explicit purchase unless earned/saved otherwise
                (id !== 'electric_cyan' || purchasedUnderbodyIds.has('electric_cyan'))
            )
          : []),
        ...Array.from(purchasedUnderbodyIds).filter((id): id is UnderbodyNeonId =>
          validUnderbodyIds.has(id as UnderbodyNeonId)
        ),
      ])
    );

    const avatarId: AvatarId =
      parsed.avatarId && validAvatarIds.has(parsed.avatarId) ? parsed.avatarId : 'helmet';
    const equippedTitleId: DriverTitleId =
      parsed.equippedTitleId && unlockedTitleIds.includes(parsed.equippedTitleId)
        ? parsed.equippedTitleId
        : 'street_rookie';
    const normalizedEquippedPlate = parsed.equippedPlateStyleId
      ? normalizePlateStyle(String(parsed.equippedPlateStyleId))
      : 'classic_white';
    const equippedPlateStyleId: PlateStyleId =
      unlockedPlateStyleIds.includes(normalizedEquippedPlate)
        ? normalizedEquippedPlate
        : 'classic_white';
    const equippedUnderbodyId: UnderbodyNeonId =
      parsed.equippedUnderbodyId && unlockedUnderbodyIds.includes(parsed.equippedUnderbodyId)
        ? parsed.equippedUnderbodyId
        : 'none';

    const claimedAchievementIds = Array.isArray(parsed.claimedAchievementIds)
      ? Array.from(
          new Set(parsed.claimedAchievementIds.filter((id): id is string => typeof id === 'string'))
        )
      : [];

    const claimedTiers: Record<string, number> =
      parsed.claimedTiers && typeof parsed.claimedTiers === 'object'
        ? Object.fromEntries(
            Object.entries(parsed.claimedTiers).map(([k, v]) => [k, Math.min(4, Math.max(0, Number(v) || 0))])
          )
        : {};

    const validBossStates = new Set<BossBadgeStatus>(['locked', 'unlocked', 'reclaimed']);
    const rawBossMap =
      parsed.rivalBossBadges && typeof parsed.rivalBossBadges === 'object'
        ? (parsed.rivalBossBadges as Partial<Record<RivalId, BossBadgeStatus>>)
        : null;
    const rivalBossBadges: Record<RivalId, BossBadgeStatus> = {
      ...DEFAULT_RIVAL_BOSS_BADGES,
    };
    for (const rProfile of RIVAL_PROFILES) {
      const savedState = rawBossMap?.[rProfile.id];
      if (savedState && validBossStates.has(savedState)) {
        rivalBossBadges[rProfile.id] = savedState;
      } else if (unlockedTitleIds.includes(rProfile.bossBadgeTitleId)) {
        // Migrate already-earned Phase 4B boss badges cleanly
        rivalBossBadges[rProfile.id] = 'unlocked';
      }
    }
    const equippedBossBadgeId: RivalId | null =
      parsed.equippedBossBadgeId &&
      rivalBossBadges[parsed.equippedBossBadgeId] === 'unlocked'
        ? parsed.equippedBossBadgeId
        : null;

    const rawStats = parsed.stats || ({} as Partial<DriverProfileState['stats']>);
    return {
      driverName,
      plateText,
      plateTextCustom,
      avatarId,
      equippedTitleId,
      equippedPlateStyleId,
      equippedUnderbodyId,
      unlockedTitleIds,
      unlockedPlateStyleIds,
      unlockedUnderbodyIds,
      rivalBossBadges,
      equippedBossBadgeId,
      claimedAchievementIds,
      claimedTiers,
      stats: {
        totalNitroUsed: Math.max(0, Number(rawStats.totalNitroUsed) || 0),
        totalShockwaves: Math.max(0, Number(rawStats.totalShockwaves) || 0),
        topSpeedKmh: Math.max(0, Number(rawStats.topSpeedKmh) || 0),
        totalDriftMeters: Math.max(0, Number(rawStats.totalDriftMeters) || 0),
        longestDriftSec: Math.max(0, Number(rawStats.longestDriftSec) || 0),
        cleanWins: Math.max(0, Number(rawStats.cleanWins) || 0),
      },
    };
  } catch {
    return DEFAULT_DRIVER_PROFILE;
  }
}

function getLocalDateStamp(dateObj: Date = new Date()): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateStamp(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateStamp(d);
}

function loadDailyStreakState(): DailyStreakState {
  const today = getLocalDateStamp();
  const yesterday = getYesterdayDateStamp();
  try {
    const raw = window.localStorage.getItem(STORAGE_DAILY_STREAK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const lastDate = typeof parsed?.lastClaimDate === 'string' ? parsed.lastClaimDate : null;
      const savedDay = Math.min(7, Math.max(1, Number(parsed?.streakDay) || 1));
      if (lastDate === today) {
        return {
          streakDay: savedDay,
          claimedToday: true,
          todayReward: DAILY_STREAK_REWARDS[savedDay - 1] ?? DAILY_STREAK_REWARDS[0],
          lastClaimDate: lastDate,
        };
      }
      if (lastDate === yesterday) {
        const nextDay = savedDay >= 7 ? 1 : savedDay + 1;
        return {
          streakDay: nextDay,
          claimedToday: false,
          todayReward: DAILY_STREAK_REWARDS[nextDay - 1] ?? DAILY_STREAK_REWARDS[0],
          lastClaimDate: lastDate,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    streakDay: 1,
    claimedToday: false,
    todayReward: DAILY_STREAK_REWARDS[0],
    lastClaimDate: null,
  };
}

export default function App() {
  const [gameState, setGameState] = useState<GameState>('SPLASH');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [matchLoadingInfo, setMatchLoadingInfo] = useState<{
    visible: boolean;
    trackName: string;
    modeLabel: string;
    timeLabel?: string;
  }>({
    visible: false,
    trackName: '',
    modeLabel: 'RACE',
  });
  const matchLoadTimerRef = useRef<number | null>(null);
  const matchLoadStartRef = useRef<number>(0);

  useEffect(() => {
    const dismiss = () => {
      const elapsed = Date.now() - matchLoadStartRef.current;
      const waitMs = Math.max(0, 900 - elapsed);
      if (matchLoadTimerRef.current !== null) {
        window.clearTimeout(matchLoadTimerRef.current);
      }
      matchLoadTimerRef.current = window.setTimeout(() => {
        setMatchLoadingInfo((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        matchLoadTimerRef.current = null;
      }, waitMs);
    };
    window.addEventListener('cm-match-load-ready', dismiss);
    return () => {
      window.removeEventListener('cm-match-load-ready', dismiss);
      if (matchLoadTimerRef.current !== null) {
        window.clearTimeout(matchLoadTimerRef.current);
        matchLoadTimerRef.current = null;
      }
    };
  }, []);

  // Persistent Full-Screen Settings State
  const [appSettings, setAppSettings] = useState<AppSettings>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_APP_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            controlMode:
              parsed.controlMode === 'tilt' || parsed.controlMode === 'gyro'
                ? 'tilt'
                : 'touch',
            autoAccelerate:
              typeof parsed.autoAccelerate === 'boolean'
                ? parsed.autoAccelerate
                : DEFAULT_APP_SETTINGS.autoAccelerate,
            transmissionMode:
              parsed.transmissionMode === 'manual' ? 'manual' : 'auto',
            steeringSensitivity:
              typeof parsed.steeringSensitivity === 'number'
                ? Math.min(150, Math.max(50, Math.round(parsed.steeringSensitivity)))
                : DEFAULT_APP_SETTINGS.steeringSensitivity,
            cameraMode:
              parsed.cameraMode === 2 || parsed.cameraMode === 4 ? parsed.cameraMode : 1,
            showMinimap:
              typeof parsed.showMinimap === 'boolean'
                ? parsed.showMinimap
                : DEFAULT_APP_SETTINGS.showMinimap,
            showOverheadTags:
              typeof parsed.showOverheadTags === 'boolean'
                ? parsed.showOverheadTags
                : DEFAULT_APP_SETTINGS.showOverheadTags,
            frameRateLimit: parsed.frameRateLimit === 120 ? 120 : 60,
            graphicsQuality:
              parsed.graphicsQuality === 'low' ||
              parsed.graphicsQuality === 'medium' ||
              parsed.graphicsQuality === 'high'
                ? parsed.graphicsQuality
                : DEFAULT_APP_SETTINGS.graphicsQuality,
            speedLinesAndShake:
              typeof parsed.speedLinesAndShake === 'boolean'
                ? parsed.speedLinesAndShake
                : DEFAULT_APP_SETTINGS.speedLinesAndShake,
            dynamicCloudsWeather:
              typeof parsed.dynamicCloudsWeather === 'boolean'
                ? parsed.dynamicCloudsWeather
                : DEFAULT_APP_SETTINGS.dynamicCloudsWeather,
            engineRaceSfxVolume:
              typeof parsed.engineRaceSfxVolume === 'number'
                ? Math.min(100, Math.max(0, Math.round(parsed.engineRaceSfxVolume)))
                : DEFAULT_APP_SETTINGS.engineRaceSfxVolume,
            uiGarageSfxVolume:
              typeof parsed.uiGarageSfxVolume === 'number'
                ? Math.min(100, Math.max(0, Math.round(parsed.uiGarageSfxVolume)))
                : DEFAULT_APP_SETTINGS.uiGarageSfxVolume,
            muteAll:
              typeof parsed.muteAll === 'boolean'
                ? parsed.muteAll
                : DEFAULT_APP_SETTINGS.muteAll,
            radioSpotter:
              typeof parsed.radioSpotter === 'boolean'
                ? parsed.radioSpotter
                : DEFAULT_APP_SETTINGS.radioSpotter,
            hapticVibration:
              typeof parsed.hapticVibration === 'boolean'
                ? parsed.hapticVibration
                : DEFAULT_APP_SETTINGS.hapticVibration,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_APP_SETTINGS;
  });

  // Persistent Player Coins (Default 25,000 + one-time v2 economy migration for legacy small saves)
  const [coins, setCoins] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_COINS_KEY);
      const migrated = window.localStorage.getItem(STORAGE_ECONOMY_V2_KEY);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          if (!migrated) {
            const upgraded = parsed < 5000 ? Math.max(DEFAULT_COINS, parsed * 50) : parsed;
            window.localStorage.setItem(STORAGE_ECONOMY_V2_KEY, '1');
            window.localStorage.setItem(STORAGE_COINS_KEY, String(upgraded));
            return upgraded;
          }
          return parsed;
        }
      }
      window.localStorage.setItem(STORAGE_ECONOMY_V2_KEY, '1');
    } catch {
      // ignore storage errors
    }
    return DEFAULT_COINS;
  });

  // Persistent Unlocked Kits — only the starter car (APEX GT / scion_gt) is unlocked initially
  const [unlockedKits, setUnlockedKits] = useState<BodyKitId[]>(() => {
    const starterKits: BodyKitId[] = ['scion_gt'];
    try {
      const saved = window.localStorage.getItem(STORAGE_UNLOCKED_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const mapped = parsed.map((id) => normalizeCarId(id));
          return Array.from(new Set([...starterKits, ...mapped]));
        }
      }
    } catch {
      // ignore
    }
    return starterKits;
  });

  // Persistent Car Performance Upgrades (per BodyKitId)
  const [carUpgradesMap, setCarUpgradesMap] = useState<
    Partial<Record<BodyKitId, CarUpgradeLevels>>
  >(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_UPGRADES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });

  // Persistent Career Progress, XP, Missions & Track Records (strictly separate PB per circuit)
  const [career, setCareer] = useState<PlayerCareerState>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_CAREER_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const rawRecords = {
            ...DEFAULT_CAREER_STATE.trackRecords,
            ...(parsed.trackRecords || {}),
          };
          const mapIds: MapId[] = ['alpine_pass', 'coast', 'city', 'canyon', 'drift', 'desert', 'forest'];
          // Detect any legacy shared bestLap value (e.g. 12.35s leaked across multiple tracks)
          const lapCounts = new Map<string, number>();
          for (const id of mapIds) {
            const b = rawRecords[id]?.bestLap;
            if (typeof b === 'number' && b > 0) {
              const key = b.toFixed(2);
              lapCounts.set(key, (lapCounts.get(key) || 0) + 1);
            }
          }
          const sanitizedRecords: Record<MapId, typeof DEFAULT_CAREER_STATE.trackRecords.coast> = {
            alpine_pass: { ...DEFAULT_CAREER_STATE.trackRecords.alpine_pass, ...(rawRecords.alpine_pass || {}) },
            coast: { ...DEFAULT_CAREER_STATE.trackRecords.coast, ...(rawRecords.coast || {}) },
            city: { ...DEFAULT_CAREER_STATE.trackRecords.city, ...(rawRecords.city || {}) },
            canyon: { ...DEFAULT_CAREER_STATE.trackRecords.canyon, ...(rawRecords.canyon || {}) },
            drift: { ...DEFAULT_CAREER_STATE.trackRecords.drift, ...(rawRecords.drift || {}) },
            desert: { ...DEFAULT_CAREER_STATE.trackRecords.desert, ...(rawRecords.desert || {}) },
            forest: { ...DEFAULT_CAREER_STATE.trackRecords.forest, ...(rawRecords.forest || {}) },
          };
          for (const id of mapIds) {
            const rec = sanitizedRecords[id];
            const b = rec.bestLap;
            if (typeof b === 'number') {
              const key = b.toFixed(2);
              if (b <= 3.0 || (lapCounts.get(key) || 0) > 1 || (rec.racesCompleted || 0) === 0) {
                rec.bestLap = null;
              }
            }
          }
          return {
            ...DEFAULT_CAREER_STATE,
            ...parsed,
            trackRecords: sanitizedRecords,
          };
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_CAREER_STATE;
  });

  // Persistent Day 1–7 Daily Login Streak
  const [dailyStreak, setDailyStreak] = useState<DailyStreakState>(() => loadDailyStreakState());

  // Persistent Equipped Body Kit (defaults to starter 'scion_gt' APEX GT and guarantees it is unlocked)
  const [equippedKitId, setEquippedKitId] = useState<BodyKitId>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KIT_KEY) as BodyKitId | null;
      if (saved) {
        const normalized = normalizeCarId(saved);
        if (unlockedKits.includes(normalized)) {
          return normalized;
        }
      }
    } catch {
      // ignore
    }
    return 'scion_gt';
  });

  const equippedKit: BodyKitSpec =
    BODY_KITS.find((k) => k.id === equippedKitId) || BODY_KITS[0];

  const equippedPerformance = getEffectiveCarPerformance(
    equippedKit,
    carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES
  );

  // Persistent Unlocked Custom Paints, Rims & Spoilers (Factory Paint, Stock 6-Spoke rim0 & Stock Deck spoiler0 are free!)
  const [unlockedPaints, setUnlockedPaints] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_UNLOCKED_PAINTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string');
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [unlockedRims, setUnlockedRims] = useState<RimId[]>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_UNLOCKED_RIMS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set<RimId>(['rim0', ...(parsed as RimId[])]));
        }
      }
    } catch {
      // ignore
    }
    return ['rim0'];
  });

  const [unlockedSpoilers, setUnlockedSpoilers] = useState<SpoilerId[]>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_UNLOCKED_SPOILERS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set<SpoilerId>(['spoiler0', ...(parsed as SpoilerId[])]));
        }
      }
    } catch {
      // ignore
    }
    return ['spoiler0'];
  });

  // Persistent Equipped Rim, Spoiler & Paint (with exact finish ID)
  const [equippedRimId, setEquippedRimId] = useState<RimId>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_RIM_KEY) as RimId | null;
      if (saved && unlockedRims.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'rim0';
  });

  const [equippedSpoilerId, setEquippedSpoilerId] = useState<SpoilerId>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_SPOILER_KEY) as SpoilerId | null;
      if (saved && unlockedSpoilers.includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'spoiler0';
  });

  const [equippedPaintId, setEquippedPaintId] = useState<string | null>(() => {
    try {
      const savedId = window.localStorage.getItem(STORAGE_PAINT_ID_KEY);
      if (savedId && findPaintSpec(savedId)) return savedId;
      const savedHex = window.localStorage.getItem(STORAGE_PAINT_KEY);
      const match = findPaintSpec(savedHex);
      if (match) return match.id;
    } catch {
      // ignore
    }
    return null;
  });

  const [equippedPaintHex, setEquippedPaintHex] = useState<string | null>(() => {
    try {
      const savedId = window.localStorage.getItem(STORAGE_PAINT_ID_KEY);
      const specById = findPaintSpec(savedId);
      if (specById) return specById.hex;
      const saved = window.localStorage.getItem(STORAGE_PAINT_KEY);
      if (saved && saved.startsWith('#')) return saved;
    } catch {
      // ignore
    }
    return null;
  });

  // Persistent Selected Circuit Map ('coast' | 'city' | 'drift' | 'desert' | 'forest')
  const [selectedMapId, setSelectedMapId] = useState<MapId>(() => {
    try {
      const savedTrack = window.localStorage.getItem(STORAGE_TRACK_ID_KEY);
      if (savedTrack) {
        const entry = EIGHTEEN_TRACKS.find((t) => t.id === savedTrack);
        if (entry) return entry.mapId;
      }
      const saved = window.localStorage.getItem(STORAGE_MAP_KEY);
      const normalized = normalizeMapId(saved);
      if (EIGHTEEN_TRACKS.some((t) => t.mapId === normalized)) {
        return normalized;
      }
    } catch {
      // ignore
    }
    return EIGHTEEN_TRACKS[0].mapId;
  });

  // Persistent Exact Track Entry ID from the 12-track curated selector (syncs Lobby card name + unique circuit shape + season/timeOfDay)
  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => {
    try {
      const savedTrack = window.localStorage.getItem(STORAGE_TRACK_ID_KEY);
      if (savedTrack && EIGHTEEN_TRACKS.some((t) => t.id === savedTrack)) {
        return savedTrack;
      }
      const savedMap = normalizeMapId(window.localStorage.getItem(STORAGE_MAP_KEY));
      const match = EIGHTEEN_TRACKS.find((t) => t.mapId === savedMap);
      if (match) return match.id;
    } catch {
      // ignore
    }
    return EIGHTEEN_TRACKS[0].id;
  });

  // Persistent Selected Race Mode
  const [selectedModeId, setSelectedModeId] = useState<RaceModeId>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_MODE_KEY) as RaceModeId | null;
      if (saved === 'chaos_gauntlet') return 'highway_rush';
      if (saved && RACE_MODES.some((m) => m.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'highway_rush';
  });

  // Persistent Post-Race Auto-Rotate Setting
  const [autoRotateMaps, setAutoRotateMaps] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_AUTO_ROTATE_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore
    }
    return true;
  });

  // Automatic Environment / Weather State (dynamically chosen by system per circuit & race)
  const weatherSeedRef = useRef<number>(Math.floor(Math.random() * 6));
  const [weatherMode, setWeatherMode] = useState<WeatherMode>(() =>
    pickAutoWeatherForMap(selectedMapId, weatherSeedRef.current)
  );

  // Shared Day/Night Showroom Mode (synced across Lobby & Garage and persisted)
  const [showroomNightMode, setShowroomNightMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_SHOWROOM_NIGHT_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [selectedModeConfig, setSelectedModeConfig] = useState<RaceModeConfig>(() =>
    getRaceModeConfig(selectedModeId)
  );

  const selectedMapIdRef = useRef<MapId>(selectedMapId);
  const selectedTrackIdRef = useRef<string>(selectedTrackId);
  const selectedModeIdRef = useRef<RaceModeId>(selectedModeId);
  const selectedModeConfigRef = useRef<RaceModeConfig>(selectedModeConfig);
  const autoRotateMapsRef = useRef<boolean>(autoRotateMaps);
  const careerRef = useRef<PlayerCareerState>(career);
  selectedMapIdRef.current = selectedMapId;
  selectedTrackIdRef.current = selectedTrackId;
  selectedModeIdRef.current = selectedModeId;
  selectedModeConfigRef.current = selectedModeConfig;
  autoRotateMapsRef.current = autoRotateMaps;
  careerRef.current = career;

  const activeMapSpec: MapSpec =
    MAP_SPECS.find((m) => m.id === selectedMapId) || MAP_SPECS[0];
  const activeTrackEntry: TrackTestEntry =
    EIGHTEEN_TRACKS.find((t) => t.id === selectedTrackId) ||
    EIGHTEEN_TRACKS.find((t) => t.mapId === selectedMapId) ||
    EIGHTEEN_TRACKS[0];

  const driverLevel = getDriverLevelInfo(career.xp);
  const claimableMissionsCount = MISSIONS_LIST.filter((m) => {
    if (career.claimedMissionIds.includes(m.id)) return false;
    return m.getProgress(career, unlockedKits.length) >= m.target;
  }).length;

  // Persistent Driver Profile & 16 Tiered Achievements State
  const [driverProfile, setDriverProfile] = useState<DriverProfileState>(() =>
    loadDriverProfileState()
  );
  const driverProfileRef = useRef<DriverProfileState>(driverProfile);
  driverProfileRef.current = driverProfile;
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [garageInitialCustomizeTab, setGarageInitialCustomizeTab] = useState<'plate' | null>(null);

  // Persistent unlocked Customize options (all non-starter finishes, liveries, rims finishes, calipers, tints, DRLs, plates, nitro flames, underbody glows)
  const [unlockedCustomizeKeys, setUnlockedCustomizeKeys] = useState<string[]>(() => {
    const merged = new Set<string>(DEFAULT_FREE_CUSTOMIZE_KEYS);
    for (const plateId of driverProfile.unlockedPlateStyleIds || []) {
      merged.add(getCustomizeOptionKey('plate', normalizePlateStyle(String(plateId))));
    }
    for (const glowId of driverProfile.unlockedUnderbodyIds || []) {
      merged.add(getCustomizeOptionKey('underbody', String(glowId)));
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_UNLOCKED_CUSTOM_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const k of parsed) {
            if (typeof k === 'string' && k.includes(':')) {
              merged.add(k);
            }
          }
        }
      }
    } catch {
      // ignore
    }
    return Array.from(merged);
  });

  // Per-car visual personalization (finish, roof/hood, stripes, calipers, rim finish, tint, DRL, plateStyle, nitro flame)
  const [carPersonalizationMap, setCarPersonalizationMap] = useState<
    Partial<Record<BodyKitId, CarPersonalizationConfig>>
  >(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_PERSONALIZATION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const hasExplicitGunmetal = (() => {
            try {
              const uk = window.localStorage.getItem(STORAGE_UNLOCKED_CUSTOM_KEY);
              if (!uk) return false;
              const arr = JSON.parse(uk);
              return Array.isArray(arr) && arr.includes('rimFinish:gunmetal');
            } catch {
              return false;
            }
          })();
          const cleaned: Partial<Record<BodyKitId, CarPersonalizationConfig>> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (!v || typeof v !== 'object') continue;
            const rec = v as Record<string, unknown>;
            const rawPrimary = typeof rec.primaryHex === 'string' ? rec.primaryHex : null;
            // Scrub legacy DEFAULT_PERSONALIZATION '#d81f26' leak (not a real catalog swatch; Rosso Corsa is #d90429)
            const safePrimary =
              rawPrimary && rawPrimary.toLowerCase() === '#d81f26' ? null : rawPrimary;
            const normRim = normalizeRimFinish(rec.rimFinish);
            const safeRim =
              normRim === 'gunmetal' && !hasExplicitGunmetal ? 'stock' : normRim;
            const normalizedPlate = normalizePlateStyle(String(rec.plateStyle || 'classic_white'));
            cleaned[k as BodyKitId] = {
              ...(rec as unknown as CarPersonalizationConfig),
              primaryHex: safePrimary,
              finish: normalizePaintFinish(rec.finish),
              stripe: normalizeStripeStyle(rec.stripe),
              windowTint: normalizeWindowTint(rec.windowTint),
              rimFinish: safeRim,
              plateStyle: normalizedPlate,
            };
          }
          return cleaned;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });

  const handleSaveCarPersonalization = useCallback(
    (kitId: BodyKitId, cfg: CarPersonalizationConfig) => {
      const normalizedPlate = normalizePlateStyle(String(cfg.plateStyle || 'classic_white'));
      const cleanCfg: CarPersonalizationConfig = {
        ...cfg,
        primaryHex: cfg.primaryHex ?? null,
        finish: normalizePaintFinish(cfg.finish),
        stripe: normalizeStripeStyle(cfg.stripe),
        windowTint: normalizeWindowTint(cfg.windowTint),
        rimFinish: normalizeRimFinish(cfg.rimFinish),
        plateStyle: normalizedPlate,
      };
      setCarPersonalizationMap((prev) => ({
        ...prev,
        [kitId]: cleanCfg,
      }));
      // Sync Garage plate selection back to Driver Profile when owned
      setDriverProfile((prev) => {
        if (prev.equippedPlateStyleId === normalizedPlate) return prev;
        if (
          normalizedPlate !== 'classic_white' &&
          !prev.unlockedPlateStyleIds.includes(normalizedPlate)
        ) {
          return prev;
        }
        return {
          ...prev,
          equippedPlateStyleId: normalizedPlate,
        };
      });
    },
    []
  );

  // Phase 4B: Rival Inbox Threads, 1v1 Showdown Duels & Pre-Race Intel State
  const [rivalThreads, setRivalThreads] = useState<Record<RivalId, RivalThreadState>>(() =>
    loadRivalThreadsState()
  );
  const [inboxOpen, setInboxOpen] = useState<boolean>(false);
  const [inboxFocusRivalId, setInboxFocusRivalId] = useState<RivalId | null>(null);
  const [activeDuel, setActiveDuel] = useState<ActiveDuelContext | null>(null);
  const activeDuelRef = useRef<ActiveDuelContext | null>(null);
  activeDuelRef.current = activeDuel;

  const unreadInboxCount = RIVAL_PROFILES.filter((r) => rivalThreads[r.id]?.unread).length;

  const raceStatSyncRef = useRef<{ nitro: number; shockwaves: number; driftMeters: number }>({
    nitro: 0,
    shockwaves: 0,
    driftMeters: 0,
  });

  const maxedCarsCount = unlockedKits.filter((kitId) => {
    const lvls = carUpgradesMap[kitId];
    return (
      Boolean(lvls) &&
      lvls.engine >= 5 &&
      lvls.turbo >= 5 &&
      lvls.tires >= 5
    );
  }).length;

  const nextRewardProgress = getNextUnlockableProgress(
    driverProfile,
    career,
    unlockedKits.length,
    maxedCarsCount
  );

  // Initial Race Telemetry Snapshot (updated ONLY when launching a race; live 15Hz ticks stay isolated inside RaceHUD)
  const [raceInitialTelemetry, setRaceInitialTelemetry] = useState<RaceTelemetry>({
    speedKmh: 0,
    lapCount: 1,
    currentLapTime: 0,
    totalRaceTime: 0,
    bestLapTime: null,
    boostCharge: 0.0,
    boostActive: 0,
    isDrifting: false,
    countdownStep: 3,
    cameraMode: 1,
    autopilot: false,
    audioEnabled: true,
    positionRank: 1,
    rivals: [],
  });
  const latestTelemetryRef = useRef<RaceTelemetry>(raceInitialTelemetry);
  const pendingRaceStatsRef = useRef<{
    nitro: number;
    shockwaves: number;
    driftMeters: number;
    topSpeedKmh: number;
    longestDriftSec: number;
    dirty: boolean;
  }>({
    nitro: 0,
    shockwaves: 0,
    driftMeters: 0,
    topSpeedKmh: 0,
    longestDriftSec: 0,
    dirty: false,
  });

  // Flush accumulated mid-race stats into driverProfile ONCE (on Pause, Exit, or Race Finish)
  const flushPendingRaceStats = useCallback(() => {
    const p = pendingRaceStatsRef.current;
    if (!p.dirty) return;
    const dNitro = Math.max(0, p.nitro - raceStatSyncRef.current.nitro);
    const dShock = Math.max(0, p.shockwaves - raceStatSyncRef.current.shockwaves);
    const dDrift = Math.max(0, p.driftMeters - raceStatSyncRef.current.driftMeters);
    const peakTopKmh = p.topSpeedKmh;
    const peakLongDrift = p.longestDriftSec;

    raceStatSyncRef.current = {
      nitro: Math.max(raceStatSyncRef.current.nitro, p.nitro),
      shockwaves: Math.max(raceStatSyncRef.current.shockwaves, p.shockwaves),
      driftMeters: Math.max(raceStatSyncRef.current.driftMeters, p.driftMeters),
    };
    p.dirty = false;

    if (dNitro === 0 && dShock === 0 && dDrift < 1 && peakTopKmh <= 0 && peakLongDrift <= 0) {
      return;
    }

    setDriverProfile((prev) => {
      const nextTopSpeed = Math.max(prev.stats.topSpeedKmh, peakTopKmh);
      const nextLongestDrift = Math.max(prev.stats.longestDriftSec, peakLongDrift);
      if (
        dNitro === 0 &&
        dShock === 0 &&
        dDrift < 1 &&
        nextTopSpeed === prev.stats.topSpeedKmh &&
        nextLongestDrift === prev.stats.longestDriftSec
      ) {
        return prev;
      }
      return {
        ...prev,
        stats: {
          ...prev.stats,
          totalNitroUsed: prev.stats.totalNitroUsed + dNitro,
          totalShockwaves: prev.stats.totalShockwaves + dShock,
          totalDriftMeters: prev.stats.totalDriftMeters + dDrift,
          topSpeedKmh: nextTopSpeed,
          longestDriftSec: nextLongestDrift,
        },
      };
    });
  }, []);

  // Last Completed Race Result
  const [raceResult, setRaceResult] = useState<RaceFinishResult>({
    totalTime: 52.45,
    bestLap: 16.82,
    lapTimes: [18.12, 17.51, 16.82],
    coinsEarned: 15000,
    xpEarned: 120,
    starsEarned: 3,
    finishRank: 1,
    modeId: 'circuit',
  });

  // Single Active Rotating Highway Rush Micro-Bounty (persisted in localStorage)
  const [highwayBountyIndex, setHighwayBountyIndex] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_HIGHWAY_BOUNTY_IDX_KEY);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          return parsed % HIGHWAY_MICRO_BOUNTIES.length;
        }
      }
    } catch {
      // ignore
    }
    return 0;
  });
  const activeHighwayBounty =
    HIGHWAY_MICRO_BOUNTIES[highwayBountyIndex % HIGHWAY_MICRO_BOUNTIES.length];

  const coinsRef = useRef<number>(coins);
  coinsRef.current = coins;
  const equippedKitRef = useRef<BodyKitSpec>(equippedKit);
  equippedKitRef.current = equippedKit;
  const carUpgradesMapRef =
    useRef<Partial<Record<BodyKitId, CarUpgradeLevels>>>(carUpgradesMap);
  carUpgradesMapRef.current = carUpgradesMap;
  const unlockedKitsRef = useRef<BodyKitId[]>(unlockedKits);
  unlockedKitsRef.current = unlockedKits;
  const highwayBountyIndexRef = useRef<number>(highwayBountyIndex);
  highwayBountyIndexRef.current = highwayBountyIndex;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_HIGHWAY_BOUNTY_IDX_KEY, String(highwayBountyIndex));
    } catch {
      // ignore
    }
  }, [highwayBountyIndex]);

  // Persist coins
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_COINS_KEY, String(coins));
    } catch {
      // ignore
    }
  }, [coins]);

  // Persist unlocked kits
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(unlockedKits));
    } catch {
      // ignore
    }
  }, [unlockedKits]);

  // Persist car upgrades
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_UPGRADES_KEY, JSON.stringify(carUpgradesMap));
    } catch {
      // ignore
    }
  }, [carUpgradesMap]);

  // Persist career state
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_CAREER_KEY, JSON.stringify(career));
    } catch {
      // ignore
    }
  }, [career]);

  // Persist driver profile & achievements state
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_DRIVER_PROFILE_KEY, JSON.stringify(driverProfile));
    } catch {
      // ignore
    }
  }, [driverProfile]);

  // Persist per-car visual personalization config
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_PERSONALIZATION_KEY,
        JSON.stringify(carPersonalizationMap)
      );
    } catch {
      // ignore
    }
  }, [carPersonalizationMap]);

  // Persist Rival Inbox threads
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_RIVAL_INBOX_KEY, JSON.stringify(rivalThreads));
    } catch {
      // ignore
    }
  }, [rivalThreads]);

  // Persist unlocked paints, rims, spoilers & customize options
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_UNLOCKED_PAINTS_KEY, JSON.stringify(unlockedPaints));
      window.localStorage.setItem(STORAGE_UNLOCKED_RIMS_KEY, JSON.stringify(unlockedRims));
      window.localStorage.setItem(STORAGE_UNLOCKED_SPOILERS_KEY, JSON.stringify(unlockedSpoilers));
      window.localStorage.setItem(STORAGE_UNLOCKED_CUSTOM_KEY, JSON.stringify(unlockedCustomizeKeys));
    } catch {
      // ignore
    }
  }, [unlockedPaints, unlockedRims, unlockedSpoilers, unlockedCustomizeKeys]);

  // Persist equipped kit, rim, spoiler, and paint
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KIT_KEY, equippedKitId);
      window.localStorage.setItem(STORAGE_RIM_KEY, equippedRimId);
      window.localStorage.setItem(STORAGE_SPOILER_KEY, equippedSpoilerId);
      if (equippedPaintHex) {
        window.localStorage.setItem(STORAGE_PAINT_KEY, equippedPaintHex);
      } else {
        window.localStorage.removeItem(STORAGE_PAINT_KEY);
      }
      if (equippedPaintId) {
        window.localStorage.setItem(STORAGE_PAINT_ID_KEY, equippedPaintId);
      } else {
        window.localStorage.removeItem(STORAGE_PAINT_ID_KEY);
      }
    } catch {
      // ignore
    }
  }, [equippedKitId, equippedRimId, equippedSpoilerId, equippedPaintHex, equippedPaintId]);

  const getEngine = useCallback((): TheRaceEngineBridge | undefined => {
    return window.__theRaceEngine;
  }, []);

  // Persist selected map & track entry without triggering heavy 3D world rebuilds while browsing UI menus
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_MAP_KEY, selectedMapId);
      window.localStorage.setItem(STORAGE_TRACK_ID_KEY, selectedTrackId);
    } catch {
      // ignore
    }
  }, [selectedMapId, selectedTrackId]);

  // Persist selected race mode
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, selectedModeId);
    } catch {
      // ignore
    }
  }, [selectedModeId]);

  // Persist auto-rotate toggle
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_AUTO_ROTATE_KEY, String(autoRotateMaps));
    } catch {
      // ignore
    }
  }, [autoRotateMaps]);

  // Persist weather preset and synchronize with 3D engine
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_WEATHER_KEY, weatherMode);
    } catch {
      // ignore
    }

    const syncWeather = () => {
      const engine = getEngine();
      if (!engine || !engine.setWeather) return false;
      if (engine.getWeather?.() !== weatherMode) {
        engine.setWeather(weatherMode);
      }
      return true;
    };

    if (!syncWeather()) {
      const interval = window.setInterval(() => {
        if (syncWeather()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [weatherMode, getEngine]);

  // Persist and synchronize shared Day/Night showroom toggle with 3D Engine
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SHOWROOM_NIGHT_KEY, String(showroomNightMode));
    } catch {
      // ignore storage errors
    }

    const syncNightMode = () => {
      const engine = getEngine();
      if (!engine || !engine.setGarageNightMode) return false;
      if (engine.getGarageNightMode?.() !== showroomNightMode) {
        engine.setGarageNightMode(showroomNightMode);
      }
      return true;
    };

    if (!syncNightMode()) {
      const interval = window.setInterval(() => {
        if (syncNightMode()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [showroomNightMode, getEngine]);

  const handleToggleShowroomNightMode = useCallback(() => {
    getEngine()?.playUiClick?.('click');
    setShowroomNightMode((prev) => {
      const next = !prev;
      getEngine()?.setGarageNightMode?.(next);
      return next;
    });
  }, [getEngine]);

  const [lobbyPreset, setLobbyPreset] = useState<'day' | 'sunset' | 'night'>(() => {
    try {
      const saved = window.localStorage.getItem('chase_master_lobby_preset_v1');
      if (saved === 'day' || saved === 'sunset' || saved === 'night') return saved;
    } catch {
      // ignore storage errors
    }
    return 'sunset';
  });

  const handleCycleLobbyPreset = useCallback(() => {
    getEngine()?.playUiClick?.('click');
    setLobbyPreset((prev) => {
      const next: 'day' | 'sunset' | 'night' =
        prev === 'day' ? 'sunset' : prev === 'sunset' ? 'night' : 'day';
      getEngine()?.setLobbyPreset?.(next);
      return next;
    });
  }, [getEngine]);

  useEffect(() => {
    const syncLobbyPreset = () => {
      const engine = getEngine();
      if (!engine || !engine.setLobbyPreset) return false;
      if (engine.getLobbyPreset?.() !== lobbyPreset) {
        engine.setLobbyPreset(lobbyPreset);
      }
      return true;
    };
    if (!syncLobbyPreset()) {
      const interval = window.setInterval(() => {
        if (syncLobbyPreset()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [lobbyPreset, getEngine]);

  // Keep React weather state in sync when toggled via keyboard shortcut (T)
  useEffect(() => {
    const onExternalWeather = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) {
        setWeatherMode(normalizeWeatherMode(detail));
      }
    };
    window.addEventListener('the-race-weather-change', onExternalWeather);
    return () => {
      window.removeEventListener('the-race-weather-change', onExternalWeather);
    };
  }, []);

  // Synchronize GameState with 3D Engine
  useEffect(() => {
    const syncScreen = () => {
      const engine = getEngine();
      if (!engine) return false;
      engine.setScreen(gameState);
      return true;
    };

    if (!syncScreen()) {
      const interval = window.setInterval(() => {
        if (syncScreen()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [gameState, getEngine]);

  // Pause-Resume Countdown State ('Ready' -> '3' -> '2' -> '1' -> null) when returning to an active race
  const [resumeCountdownLabel, setResumeCountdownLabel] = useState<string | null>(null);
  const [resumeCountdownNonce, setResumeCountdownNonce] = useState<number>(0);

  useEffect(() => {
    if (gameState !== 'RACE') {
      setResumeCountdownLabel(null);
      setResumeCountdownNonce(0);
      return;
    }
    if (settingsOpen || resumeCountdownNonce === 0) {
      setResumeCountdownLabel(null);
      return;
    }

    setResumeCountdownLabel('Ready');
    getEngine()?.playUiClick('click');
    const steps: { label: string | null; delay: number; sound: 'click' | 'equip' }[] = [
      { label: '3', delay: 420, sound: 'click' },
      { label: '2', delay: 840, sound: 'click' },
      { label: '1', delay: 1260, sound: 'click' },
      { label: null, delay: 1680, sound: 'equip' },
    ];
    const tids = steps.map((st) =>
      window.setTimeout(() => {
        setResumeCountdownLabel(st.label);
        getEngine()?.playUiClick(st.sound);
      }, st.delay)
    );
    return () => {
      for (const id of tids) {
        window.clearTimeout(id);
      }
    };
  }, [resumeCountdownNonce, gameState, settingsOpen, getEngine]);

  const handleOpenRaceSettings = useCallback(() => {
    flushPendingRaceStats();
    setSettingsOpen(true);
  }, [flushPendingRaceStats]);

  const handleCloseSettingsModal = useCallback(() => {
    setSettingsOpen(false);
    const latest = latestTelemetryRef.current;
    if (
      gameState === 'RACE' &&
      latest.countdownStep === 0 &&
      !latest.finishCelebrationActive
    ) {
      setResumeCountdownNonce((n) => n + 1);
    } else {
      setResumeCountdownLabel(null);
    }
  }, [gameState]);

  // Pause background 3D render loop while Settings, Driver Profile, Rival Inbox, or Pause-Resume Countdown is active
  useEffect(() => {
    const shouldPause =
      settingsOpen ||
      profileOpen ||
      inboxOpen ||
      (gameState === 'RACE' && resumeCountdownLabel !== null);
    const syncPause = () => {
      const engine = getEngine();
      if (!engine || !engine.setPaused) return false;
      engine.setPaused(shouldPause);
      return true;
    };

    if (!syncPause()) {
      const interval = window.setInterval(() => {
        if (syncPause()) {
          window.clearInterval(interval);
        }
      }, 80);
      return () => window.clearInterval(interval);
    }
  }, [settingsOpen, profileOpen, inboxOpen, gameState, resumeCountdownLabel, getEngine]);

  // Keep cameraMode in AppSettings synced if switched via keyboard shortcut (1 / 2 / 4)
  useEffect(() => {
    const onExternalCam = (e: Event) => {
      const next = (e as CustomEvent<number>).detail;
      if (next === 1 || next === 2 || next === 4) {
        setAppSettings((prev) => (prev.cameraMode === next ? prev : { ...prev, cameraMode: next }));
      }
    };
    window.addEventListener('the-race-camera-mode-change', onExternalCam);
    return () => window.removeEventListener('the-race-camera-mode-change', onExternalCam);
  }, []);

  // Persist AppSettings in localStorage and sync live with 3D Engine
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_APP_SETTINGS_KEY, JSON.stringify(appSettings));
    } catch {
      // ignore storage error
    }
    window.__theRaceHapticsEnabled = appSettings.hapticVibration;

    const syncSettingsToEngine = () => {
      const engine = getEngine();
      if (!engine) return false;
      engine.setAutoGas?.(Boolean(appSettings.autoAccelerate));
      engine.setSteeringSensitivity?.(appSettings.steeringSensitivity / 100);
      if (appSettings.controlMode !== 'tilt') {
        engine.setAnalogSteer?.(null);
      }
      if (engine.getCameraMode?.() !== appSettings.cameraMode) {
        engine.setCameraMode?.(appSettings.cameraMode);
      }
      engine.setFrameRateLimit?.(appSettings.frameRateLimit);
      engine.setDynamicCloudsWeather?.(appSettings.dynamicCloudsWeather);
      engine.setSpeedLinesAndShake?.(appSettings.speedLinesAndShake);
      engine.setHapticsEnabled?.(appSettings.hapticVibration);
      engine.setAudioVolumes?.({
        engineRaceSfx: appSettings.engineRaceSfxVolume,
        uiGarageSfx: appSettings.uiGarageSfxVolume,
        muted: appSettings.muteAll,
      });
      return true;
    };

    if (!syncSettingsToEngine()) {
      const interval = window.setInterval(() => {
        if (syncSettingsToEngine()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [appSettings, getEngine]);

  // Isolate graphicsQuality so toggling mute/camera/steering mid-race never touches WebGL render targets.
  useEffect(() => {
    const syncQuality = () => {
      const engine = getEngine();
      if (!engine) return false;
      engine.setGraphicsQuality?.(appSettings.graphicsQuality);
      return true;
    };
    if (!syncQuality()) {
      const interval = window.setInterval(() => {
        if (syncQuality()) window.clearInterval(interval);
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [appSettings.graphicsQuality, getEngine]);

  const handleUpdateSettings = useCallback((partial: Partial<AppSettings>) => {
    setAppSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleResetSettings = useCallback(() => {
    setAppSettings(DEFAULT_APP_SETTINGS);
  }, []);

  const claimedTiersRef = useRef<Record<string, number>>(driverProfile.claimedTiers || {});
  claimedTiersRef.current = driverProfile.claimedTiers || {};

  const handleClaimMasterTier = useCallback(
    (cardId: string, tierIndex: number, tierSpec: MasterAchievementTierSpec) => {
      const currentRefCount = Math.min(4, Math.max(0, Number(claimedTiersRef.current[cardId]) || 0));
      if (tierIndex !== currentRefCount || currentRefCount >= 4) {
        return;
      }
      claimedTiersRef.current = {
        ...claimedTiersRef.current,
        [cardId]: currentRefCount + 1,
      };

      setDriverProfile((prev) => {
        const currentTiers = { ...(prev.claimedTiers || {}) };
        const currentClaimedCount = Math.min(4, Math.max(0, Number(currentTiers[cardId]) || 0));
        if (tierIndex !== currentClaimedCount || currentClaimedCount >= 4) {
          return prev;
        }

        currentTiers[cardId] = currentClaimedCount + 1;
        let nextTitles = prev.unlockedTitleIds;
        let nextPlates = prev.unlockedPlateStyleIds;
        let nextUnderbodies = prev.unlockedUnderbodyIds;

        if (tierSpec.rewardCosmetic) {
          if (
            tierSpec.rewardCosmetic.type === 'title' &&
            !nextTitles.includes(tierSpec.rewardCosmetic.id)
          ) {
            nextTitles = [...nextTitles, tierSpec.rewardCosmetic.id];
          } else if (
            tierSpec.rewardCosmetic.type === 'plate' &&
            !nextPlates.includes(tierSpec.rewardCosmetic.id)
          ) {
            nextPlates = [...nextPlates, tierSpec.rewardCosmetic.id];
          } else if (
            tierSpec.rewardCosmetic.type === 'underbody' &&
            !nextUnderbodies.includes(tierSpec.rewardCosmetic.id)
          ) {
            nextUnderbodies = [...nextUnderbodies, tierSpec.rewardCosmetic.id];
          }
        }

        return {
          ...prev,
          claimedTiers: currentTiers,
          unlockedTitleIds: nextTitles,
          unlockedPlateStyleIds: nextPlates,
          unlockedUnderbodyIds: nextUnderbodies,
        };
      });

      setCoins((prev) => prev + tierSpec.rewardCoins);
      getEngine()?.playUiClick('equip');
    },
    [getEngine]
  );

  // Synchronize Equipped Car Kit / Upgraded Physics / Visual Parts
  useEffect(() => {
    const syncKit = () => {
      const engine = getEngine();
      if (!engine) return false;
      const activeLvls = carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES;
      const perf = getEffectiveCarPerformance(equippedKit, activeLvls);
      const paintFinish = findPaintSpec(equippedPaintId || equippedPaintHex);
      engine.setBodyKit(equippedKit.id, perf.physics, {
        rimId: equippedRimId,
        spoilerId: equippedSpoilerId,
        paintHex: equippedPaintHex,
        paintFinish,
        upgradeLevels: activeLvls,
      });
      return true;
    };

    if (!syncKit()) {
      const interval = window.setInterval(() => {
        if (syncKit()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [
    equippedKit,
    equippedRimId,
    equippedSpoilerId,
    equippedPaintHex,
    equippedPaintId,
    carUpgradesMap,
    getEngine,
  ]);

  // Synchronize Driver Profile 3D Cosmetics (Live 3D Rear Number Plate & Ground-Projected Underbody Neon)
  const lastSyncedCosmeticsKeyRef = useRef<string>('');
  useEffect(() => {
    const plateText = driverProfile.plateText || driverProfile.driverName || 'SAM';
    const plateStyleId = driverProfile.equippedPlateStyleId || 'classic_white';
    const underbodyId = driverProfile.equippedUnderbodyId || 'none';
    const cosmeticsKey = `${plateText}|${plateStyleId}|${underbodyId}`;

    const syncCosmetics = () => {
      const engine = getEngine();
      if (!engine || !engine.setDriverProfileCosmetics) return false;
      if (lastSyncedCosmeticsKeyRef.current === cosmeticsKey) return true;
      lastSyncedCosmeticsKeyRef.current = cosmeticsKey;
      engine.setDriverProfileCosmetics({
        plateText,
        plateStyleId,
        underbodyId,
      });
      return true;
    };

    if (!syncCosmetics()) {
      const interval = window.setInterval(() => {
        if (syncCosmetics()) {
          window.clearInterval(interval);
        }
      }, 100);
      return () => window.clearInterval(interval);
    }
  }, [
    driverProfile.plateText,
    driverProfile.driverName,
    driverProfile.equippedPlateStyleId,
    driverProfile.equippedUnderbodyId,
    getEngine,
  ]);

  // Subscribe to 3D Engine Telemetry (zero React setState in App.tsx!) & Race Finish Events
  useEffect(() => {
    let unsubscribeTelemetry: (() => void) | null = null;
    let unsubscribeFinish: (() => void) | null = null;

    const attachListeners = () => {
      const engine = getEngine();
      if (!engine) return false;

      unsubscribeTelemetry = engine.onTelemetry((data) => {
        latestTelemetryRef.current = data;

        const rNitro = Math.max(0, data.raceNitroCount || 0);
        const rShock = Math.max(0, data.raceShockwaveCount || 0);
        const rDrift = Math.max(0, data.raceDriftMeters || 0);
        const rLongDrift = Math.max(0, data.raceLongestDriftSec || 0);
        const rTopKmh = Math.max(0, data.raceTopSpeedKmh || 0, data.speedKmh || 0);

        // Reset local race delta tracker whenever physics resets per-race counters for a new race
        if (
          rNitro < raceStatSyncRef.current.nitro ||
          rShock < raceStatSyncRef.current.shockwaves ||
          rDrift + 1 < raceStatSyncRef.current.driftMeters
        ) {
          raceStatSyncRef.current = { nitro: 0, shockwaves: 0, driftMeters: 0 };
          pendingRaceStatsRef.current = {
            nitro: 0,
            shockwaves: 0,
            driftMeters: 0,
            topSpeedKmh: 0,
            longestDriftSec: 0,
            dirty: false,
          };
        }

        const p = pendingRaceStatsRef.current;
        if (
          rNitro > p.nitro ||
          rShock > p.shockwaves ||
          rDrift > p.driftMeters ||
          rTopKmh > p.topSpeedKmh ||
          rLongDrift > p.longestDriftSec
        ) {
          p.nitro = Math.max(p.nitro, rNitro);
          p.shockwaves = Math.max(p.shockwaves, rShock);
          p.driftMeters = Math.max(p.driftMeters, rDrift);
          p.topSpeedKmh = Math.max(p.topSpeedKmh, rTopKmh);
          p.longestDriftSec = Math.max(p.longestDriftSec, rLongDrift);
          p.dirty = true;
        }
      });

      unsubscribeFinish = engine.onRaceFinish((finishData) => {
        const activeModeId = finishData.modeId || selectedModeIdRef.current;
        const activeMode =
          RACE_MODES.find((m) => m.id === activeModeId) || RACE_MODES[0];
        const activeModeConfig: RaceModeConfig =
          finishData.modeConfig ||
          selectedModeConfigRef.current ||
          getRaceModeConfig(activeMode.id);
        const hasRivals = Boolean(activeModeConfig.hasRivals);
        const completedMapId = normalizeMapId(
          engine.getMap?.() || selectedMapIdRef.current
        );
        const mapSpec =
          MAP_SPECS.find((m) => m.id === completedMapId) || MAP_SPECS[0];
        const driftScore = Math.round(finishData.driftScore || 0);
        const isEliminated = Boolean(finishData.eliminated);

        let effectiveRank = Math.min(6, Math.max(1, finishData.finishRank || 1));
        let starsEarned = 1;
        let isWin = false;

        const isCrashedOut = Boolean(finishData.crashedOut);
        const nearMissBonusCoins = Math.max(0, Math.round(finishData.nearMissBonusCoins || 0));

        if (!hasRivals) {
          // Solo Modes (Highway Rush, Chaos Gauntlet, Time Attack):
          // NEVER count as a competitive rival win (isWin stays strictly false to protect totalWins, Boss Badges & Rival Inbox!)
          if (isCrashedOut || isEliminated) {
            starsEarned = nearMissBonusCoins >= 1200 ? 2 : nearMissBonusCoins >= 450 ? 1 : 0;
            effectiveRank = starsEarned >= 2 ? 2 : starsEarned === 1 ? 3 : 4;
          } else {
            const goldTarget = mapSpec.goldTargetSec;
            const silverTarget = goldTarget + 8;
            const bronzeTarget = goldTarget + 16;
            if (finishData.totalTime <= goldTarget) {
              starsEarned = 3;
              effectiveRank = 1;
            } else if (finishData.totalTime <= silverTarget) {
              starsEarned = 2;
              effectiveRank = 2;
            } else if (finishData.totalTime <= bronzeTarget) {
              starsEarned = 1;
              effectiveRank = 3;
            } else {
              starsEarned = 1;
              effectiveRank = 4;
            }
          }
          isWin = false;
        } else if (activeMode.id === 'elimination') {
          if (isEliminated) {
            effectiveRank = Math.min(6, Math.max(2, finishData.finishRank || 6));
            starsEarned = effectiveRank === 2 ? 1 : 0;
            isWin = false;
          } else {
            effectiveRank = Math.min(6, Math.max(1, finishData.finishRank || 1));
            starsEarned = effectiveRank === 1 ? 3 : effectiveRank === 2 ? 2 : 1;
            isWin = effectiveRank === 1;
          }
        } else if (activeMode.id === 'drift') {
          if (driftScore >= 5000) {
            starsEarned = 3;
            effectiveRank = 1;
            isWin = true;
          } else if (driftScore >= 3000) {
            starsEarned = 2;
            effectiveRank = 2;
            isWin = false;
          } else if (driftScore >= 1500) {
            starsEarned = 1;
            effectiveRank = 3;
            isWin = false;
          } else {
            starsEarned = 0;
            effectiveRank = 4;
            isWin = false;
          }
        } else {
          // Circuit Race (6 cars: 1st..6th)
          starsEarned =
            effectiveRank === 1 && finishData.totalTime <= mapSpec.goldTargetSec + 10
              ? 3
              : effectiveRank <= 2
                ? 2
                : effectiveRank <= 3
                  ? 1
                  : 0;
          isWin = effectiveRank === 1;
        }

        if (isCrashedOut || isEliminated || (hasRivals && !isWin)) {
          engine.playGameOverVoice?.();
        }

        const closeDodges = Math.max(0, finishData.raceCloseDodgeCount || 0);
        const rankReward = !hasRivals
          ? isCrashedOut
            ? Math.min(4500, Math.round(finishData.totalTime * 55))
            : starsEarned === 3
              ? 9500
              : starsEarned === 2
                ? 6800
                : 4500
          : effectiveRank === 1
            ? 12000
            : effectiveRank === 2
              ? 8000
              : effectiveRank === 3
                ? 5000
                : effectiveRank === 4
                  ? 3200
                  : effectiveRank === 5
                    ? 2200
                    : 1500;
        const speedBonus =
          activeMode.id === 'drift'
            ? Math.min(4500, Math.floor(driftScore * 0.75))
            : !hasRivals
              ? Math.min(4500, closeDodges * 450) +
                nearMissBonusCoins +
                (!isCrashedOut ? (finishData.totalTime < 58 ? 2500 : 1200) : 0)
              : finishData.totalTime < 55
                ? 3500
                : finishData.totalTime < 70
                  ? 2000
                  : 1000;
        const totalReward = Math.round(
          (rankReward + speedBonus) * activeMode.rewardMultiplier
        );
        const xpEarned = !hasRivals
          ? starsEarned === 3
            ? 120
            : starsEarned === 2
              ? 90
              : 65
          : effectiveRank === 1
            ? 140
            : effectiveRank === 2
              ? 105
              : effectiveRank === 3
                ? 80
                : effectiveRank === 4
                  ? 60
                  : effectiveRank === 5
                    ? 45
                    : 35;

        const currentDuel = activeDuelRef.current;
        const duelProfile = currentDuel
          ? RIVAL_PROFILES.find((r) => r.id === currentDuel.rivalId) || null
          : null;
        // Solo modes NEVER settle or consume an active 1v1 duel context
        const isDuelRace = Boolean(hasRivals && currentDuel && duelProfile);
        const duelWon = isDuelRace ? effectiveRank === 1 && !isEliminated : false;
        const duelPayoutCoins =
          isDuelRace && currentDuel && duelWon
            ? currentDuel.wager * 2 + (currentDuel.stakeEquippedBadge ? 500 : 0)
            : 0;
        const isTrafficCrash = Boolean(activeMode.id === 'highway_rush' && finishData.trafficCrash);

        // Evaluate single active Highway Rush Micro-Bounty & award instant coin bonus on completion
        let trafficBountySummary: HighwayBountyRunSummary | null = null;
        let bountyBonusCoins = 0;
        if (activeMode.id === 'highway_rush') {
          const curIdx = highwayBountyIndexRef.current % HIGHWAY_MICRO_BOUNTIES.length;
          const activeBounty = HIGHWAY_MICRO_BOUNTIES[curIdx];
          let achieved = 0;
          let unit: 'm' | 'x' | '' = '';
          if (activeBounty.metric === 'maxCombo') {
            achieved = Math.max(0, Math.round(finishData.trafficMaxCombo || 0));
            unit = 'x';
          } else if (activeBounty.metric === 'distanceM') {
            achieved = Math.max(0, Math.round(finishData.trafficDistanceM || 0));
            unit = 'm';
          } else if (activeBounty.metric === 'oncomingNearMiss') {
            achieved = Math.max(0, Math.round(finishData.trafficOncomingNearMissCount || 0));
          } else {
            achieved = Math.max(0, Math.round(finishData.nearMissCount || 0));
          }
          const completed = achieved >= activeBounty.target;
          if (completed) {
            bountyBonusCoins = activeBounty.rewardCoins;
            const nextIdx = (curIdx + 1) % HIGHWAY_MICRO_BOUNTIES.length;
            highwayBountyIndexRef.current = nextIdx;
            setHighwayBountyIndex(nextIdx);
          }
          trafficBountySummary = {
            label: activeBounty.label,
            completed,
            rewardCoins: activeBounty.rewardCoins,
            achieved: Math.min(achieved, activeBounty.target),
            target: activeBounty.target,
            unit,
          };
        }

        const baseFinalCoinsEarned = isDuelRace
          ? duelPayoutCoins
          : isTrafficCrash
            ? Math.max(50, Math.round(finishData.trafficCredits || totalReward))
            : totalReward;
        const finalCoinsEarned = baseFinalCoinsEarned + bountyBonusCoins;

        const postRunTotalCoins = coinsRef.current + Math.max(0, finalCoinsEarned);
        const trafficNextGoal =
          activeMode.id === 'highway_rush'
            ? computeNextGarageGoal(
                postRunTotalCoins,
                equippedKitRef.current,
                carUpgradesMapRef.current[equippedKitRef.current.id] || DEFAULT_CAR_UPGRADES,
                unlockedKitsRef.current
              )
            : null;

        const validRaceLaps = Array.isArray(finishData.lapTimes)
          ? finishData.lapTimes.filter((t) => typeof t === 'number' && Number.isFinite(t) && t > 3.0)
          : [];
        const currentRaceBestLap =
          validRaceLaps.length > 0
            ? Math.min(...validRaceLaps)
            : typeof finishData.bestLap === 'number' && finishData.bestLap > 3.0
              ? finishData.bestLap
              : 0;

        if (finalCoinsEarned > 0) {
          setCoins((prev) => prev + finalCoinsEarned);
        }

        // Resolve 1v1 Duel Boss Badge Stakes (Win-to-Claim & Loss-on-Defeat Revocation) + Rival Inbox updates
        let duelOutcome: DuelFinishOutcome | undefined;
        let badgeToUnlock: DriverTitleId | null = null;
        let badgeToLose: DriverTitleId | null = null;
        let bossBadgeToClaimRivalId: RivalId | null = null;
        let bossBadgeToRevokeRivalId: RivalId | null = null;

        if (isDuelRace && currentDuel && duelProfile) {
          const prevProfile = driverProfileRef.current;
          const prevBossStatus: BossBadgeStatus =
            prevProfile.rivalBossBadges?.[duelProfile.id] ||
            (prevProfile.unlockedTitleIds.includes(duelProfile.bossBadgeTitleId)
              ? 'unlocked'
              : 'locked');
          let badgeUnlockedName: string | null = null;
          let badgeLostName: string | null = null;

          if (duelWon) {
            badgeToUnlock = duelProfile.bossBadgeTitleId;
            if (prevBossStatus !== 'unlocked') {
              bossBadgeToClaimRivalId = duelProfile.id;
              badgeUnlockedName = duelProfile.bossBadgeName;
            }
          } else {
            // Phase 4C: Losing a re-duel/rematch against a rival whose Boss Badge you already own immediately revokes it!
            if (prevBossStatus === 'unlocked') {
              bossBadgeToRevokeRivalId = duelProfile.id;
              badgeToLose = duelProfile.bossBadgeTitleId;
              badgeLostName = duelProfile.bossBadgeName;
            } else if (
              currentDuel.stakeEquippedBadge &&
              currentDuel.stakedTitleId &&
              currentDuel.stakedTitleId !== 'street_rookie' &&
              prevProfile.unlockedTitleIds.includes(currentDuel.stakedTitleId)
            ) {
              badgeToLose = currentDuel.stakedTitleId;
              badgeLostName =
                DRIVER_TITLES.find((t) => t.id === currentDuel.stakedTitleId)?.label || null;
            }
          }

          duelOutcome = {
            rivalId: duelProfile.id,
            rivalName: duelProfile.name,
            won: duelWon,
            wager: currentDuel.wager,
            coinDelta: duelWon ? duelPayoutCoins : -currentDuel.wager,
            badgeUnlockedName,
            badgeLostName,
            bossBadgeClaimedRivalId: bossBadgeToClaimRivalId,
            bossBadgeRevokedRivalId: bossBadgeToRevokeRivalId,
            bossBadgeName: duelProfile.bossBadgeName,
            rematchTriggered: !duelWon,
          };

          const nowTs = Date.now();
          setRivalThreads((prev) => {
            const cur = prev[duelProfile.id];
            return {
              ...prev,
              [duelProfile.id]: {
                ...cur,
                status: duelWon ? 'defeated' : 'rematch',
                unread: !duelWon,
                winsAgainst: (cur?.winsAgainst || 0) + (duelWon ? 1 : 0),
                lossesAgainst: (cur?.lossesAgainst || 0) + (duelWon ? 0 : 1),
                lastUpdatedAt: nowTs,
              },
            };
          });

          activeDuelRef.current = null;
          setActiveDuel(null);
        } else if (hasRivals) {
          // Standard Rival Showdown race: pace progression to AT MOST ONE new rival message per race
          const knockedIds = Array.isArray(finishData.raceKnockedDownRivalIds)
            ? finishData.raceKnockedDownRivalIds
            : [];
          if (isWin || knockedIds.length > 0) {
            const nowTs = Date.now();
            setRivalThreads((prev) => {
              const next = { ...prev };

              // Priority 1: if player knocked down a locked rival, unlock ONLY the first such rival
              const firstLockedKnocked = knockedIds
                .map((rawId) => RIVAL_PROFILES.find((r) => r.id === rawId))
                .find((match) => match && next[match.id]?.status === 'locked');

              if (firstLockedKnocked) {
                next[firstLockedKnocked.id] = {
                  ...next[firstLockedKnocked.id],
                  status: 'challenge',
                  unread: true,
                  lastUpdatedAt: nowTs,
                };
                return next;
              }

              // Priority 2: winning a standard race unlocks ONLY the single next locked rival in progression order
              if (isWin) {
                const nextLocked = RIVAL_PROFILES.find((r) => next[r.id]?.status === 'locked');
                if (nextLocked) {
                  next[nextLocked.id] = {
                    ...next[nextLocked.id],
                    status: 'challenge',
                    unread: true,
                    lastUpdatedAt: nowTs,
                  };
                  return next;
                }
              }

              // Priority 3: if all rivals are already unlocked, a knockdown on a previously defeated rival triggers at most 1 rematch
              const firstDefeatedKnocked = knockedIds
                .map((rawId) => RIVAL_PROFILES.find((r) => r.id === rawId))
                .find((match) => match && next[match.id]?.status === 'defeated');

              if (firstDefeatedKnocked) {
                next[firstDefeatedKnocked.id] = {
                  ...next[firstDefeatedKnocked.id],
                  status: 'rematch',
                  unread: true,
                  lastUpdatedAt: nowTs,
                };
                return next;
              }

              return prev;
            });
          }
        }

        const compositeRecordKey = getCompositeRecordKey(
          activeModeConfig.hubCategory,
          activeModeConfig.subMode,
          completedMapId
        );

        const trafficModeKey: 'one_way' | 'two_way' =
          activeModeConfig.trafficMode === 'two_way' ? 'two_way' : 'one_way';
        const trafficModeBestKey = `traffic_mode_best:${trafficModeKey}`;
        const prevModeBestScore =
          careerRef.current.trackRecords[trafficModeBestKey]?.bestTrafficScore || 0;
        const currentRunTrafficScore = Math.max(0, Math.round(finishData.trafficScore || 0));
        const nextModeBestScore = Math.max(prevModeBestScore, currentRunTrafficScore);
        const isNewTrafficBestScore =
          activeMode.id === 'highway_rush' &&
          currentRunTrafficScore > 0 &&
          currentRunTrafficScore > prevModeBestScore;

        setCareer((prev) => {
          const defaultRec = DEFAULT_CAREER_STATE.trackRecords[completedMapId] || {
            bestLap: null,
            bestTotalTime: null,
            bestStars: 0,
            racesCompleted: 0,
            wins: 0,
          };
          const prevCompositeRec = prev.trackRecords[compositeRecordKey] || defaultRec;
          const nextCompositeBestLap =
            !isEliminated && currentRaceBestLap > 0
              ? prevCompositeRec.bestLap === null
                ? currentRaceBestLap
                : Math.min(prevCompositeRec.bestLap, currentRaceBestLap)
              : prevCompositeRec.bestLap;
          const nextCompositeBestTotal =
            !isEliminated && finishData.totalTime > 0
              ? prevCompositeRec.bestTotalTime === null
                ? finishData.totalTime
                : Math.min(prevCompositeRec.bestTotalTime, finishData.totalTime)
              : prevCompositeRec.bestTotalTime;

          const nextTrackRecords: Record<string, typeof defaultRec> = {
            ...prev.trackRecords,
            [compositeRecordKey]: {
              bestLap: nextCompositeBestLap,
              bestTotalTime: nextCompositeBestTotal,
              bestStars: Math.max(prevCompositeRec.bestStars, starsEarned),
              racesCompleted: prevCompositeRec.racesCompleted + 1,
              wins: prevCompositeRec.wins + (isWin ? 1 : 0),
            },
          };

          if (activeMode.id === 'highway_rush') {
            const trafficBestKey = `traffic_best:${selectedTrackIdRef.current}:${trafficModeKey}`;
            const prevTrafficRec = prev.trackRecords[trafficBestKey] || defaultRec;
            const prevModeRec = prev.trackRecords[trafficModeBestKey] || defaultRec;
            const runDistM = Math.max(0, Math.round(finishData.trafficDistanceM || 0));
            const runScore = currentRunTrafficScore;
            nextTrackRecords[trafficBestKey] = {
              ...prevTrafficRec,
              racesCompleted: prevTrafficRec.racesCompleted + 1,
              bestTrafficDistanceM: Math.max(prevTrafficRec.bestTrafficDistanceM || 0, runDistM),
              bestTrafficScore: Math.max(prevTrafficRec.bestTrafficScore || 0, runScore),
            };
            nextTrackRecords[trafficModeBestKey] = {
              ...prevModeRec,
              racesCompleted: prevModeRec.racesCompleted + 1,
              bestTrafficDistanceM: Math.max(prevModeRec.bestTrafficDistanceM || 0, runDistM),
              bestTrafficScore: Math.max(prevModeRec.bestTrafficScore || 0, runScore),
            };
          }

          // Only update the base mapId record for Rival Showdown races so solo runs stay isolated
          if (hasRivals) {
            const prevBaseRec = prev.trackRecords[completedMapId] || defaultRec;
            const nextBaseBestLap =
              !isEliminated && currentRaceBestLap > 0
                ? prevBaseRec.bestLap === null
                  ? currentRaceBestLap
                  : Math.min(prevBaseRec.bestLap, currentRaceBestLap)
                : prevBaseRec.bestLap;
            const nextBaseBestTotal =
              !isEliminated && finishData.totalTime > 0
                ? prevBaseRec.bestTotalTime === null
                  ? finishData.totalTime
                  : Math.min(prevBaseRec.bestTotalTime, finishData.totalTime)
                : prevBaseRec.bestTotalTime;
            nextTrackRecords[completedMapId] = {
              bestLap: nextBaseBestLap,
              bestTotalTime: nextBaseBestTotal,
              bestStars: Math.max(prevBaseRec.bestStars, starsEarned),
              racesCompleted: prevBaseRec.racesCompleted + 1,
              wins: prevBaseRec.wins + (isWin ? 1 : 0),
            };
          }

          const nextMapsRaced = prev.mapsRaced.includes(completedMapId)
            ? prev.mapsRaced
            : [...prev.mapsRaced, completedMapId];

          return {
            ...prev,
            xp: prev.xp + xpEarned,
            totalRaces: prev.totalRaces + 1,
            totalWins: prev.totalWins + (isWin ? 1 : 0),
            mapsRaced: nextMapsRaced,
            bestSingleRaceTime:
              !isEliminated && finishData.totalTime > 0
                ? prev.bestSingleRaceTime === null
                  ? finishData.totalTime
                  : Math.min(prev.bestSingleRaceTime, finishData.totalTime)
                : prev.bestSingleRaceTime,
            trackRecords: nextTrackRecords,
          };
        });

        // Commit any final per-race achievement deltas + Clean Driver win check + Boss Badge stake changes
        const pendingPeak = pendingRaceStatsRef.current;
        const finalNitro = Math.max(0, finishData.raceNitroCount || 0, pendingPeak.nitro);
        const finalShock = Math.max(0, finishData.raceShockwaveCount || 0, pendingPeak.shockwaves);
        const finalDrift = Math.max(0, finishData.raceDriftMeters || 0, pendingPeak.driftMeters);
        const finalLongDrift = Math.max(
          0,
          finishData.raceLongestDriftSec || 0,
          pendingPeak.longestDriftSec
        );
        const finalTopKmh = Math.max(0, finishData.raceTopSpeedKmh || 0, pendingPeak.topSpeedKmh);
        const heavyImpacts = Math.max(0, finishData.raceHeavyWallImpacts || 0);
        const isCleanWin = isWin && !isEliminated && heavyImpacts === 0;

        const dFinishNitro = Math.max(0, finalNitro - raceStatSyncRef.current.nitro);
        const dFinishShock = Math.max(0, finalShock - raceStatSyncRef.current.shockwaves);
        const dFinishDrift = Math.max(0, finalDrift - raceStatSyncRef.current.driftMeters);
        raceStatSyncRef.current = {
          nitro: Math.max(raceStatSyncRef.current.nitro, finalNitro),
          shockwaves: Math.max(raceStatSyncRef.current.shockwaves, finalShock),
          driftMeters: Math.max(raceStatSyncRef.current.driftMeters, finalDrift),
        };
        pendingRaceStatsRef.current.dirty = false;

        setDriverProfile((prev) => {
          let nextUnlockedTitles = prev.unlockedTitleIds;
          let nextEquippedTitle = prev.equippedTitleId;
          const nextBossBadges: Record<RivalId, BossBadgeStatus> = {
            ...DEFAULT_RIVAL_BOSS_BADGES,
            ...(prev.rivalBossBadges || {}),
          };
          let nextEquippedBossBadgeId: RivalId | null = prev.equippedBossBadgeId ?? null;

          if (badgeToUnlock && !nextUnlockedTitles.includes(badgeToUnlock)) {
            nextUnlockedTitles = [...nextUnlockedTitles, badgeToUnlock];
          }
          if (bossBadgeToClaimRivalId) {
            nextBossBadges[bossBadgeToClaimRivalId] = 'unlocked';
            if (!nextEquippedBossBadgeId) {
              nextEquippedBossBadgeId = bossBadgeToClaimRivalId;
            }
          }
          if (bossBadgeToRevokeRivalId) {
            nextBossBadges[bossBadgeToRevokeRivalId] = 'reclaimed';
            if (nextEquippedBossBadgeId === bossBadgeToRevokeRivalId) {
              nextEquippedBossBadgeId = null;
            }
          }
          if (badgeToLose && badgeToLose !== 'street_rookie') {
            nextUnlockedTitles = nextUnlockedTitles.filter((id) => id !== badgeToLose);
            if (nextEquippedTitle === badgeToLose) {
              nextEquippedTitle = 'street_rookie';
            }
          }
          return {
            ...prev,
            unlockedTitleIds: nextUnlockedTitles,
            equippedTitleId: nextEquippedTitle,
            rivalBossBadges: nextBossBadges,
            equippedBossBadgeId: nextEquippedBossBadgeId,
            stats: {
              totalNitroUsed: prev.stats.totalNitroUsed + dFinishNitro,
              totalShockwaves: prev.stats.totalShockwaves + dFinishShock,
              totalDriftMeters: prev.stats.totalDriftMeters + dFinishDrift,
              topSpeedKmh: Math.max(prev.stats.topSpeedKmh, finalTopKmh),
              longestDriftSec: Math.max(prev.stats.longestDriftSec, finalLongDrift),
              cleanWins: prev.stats.cleanWins + (isCleanWin ? 1 : 0),
            },
          };
        });

        const telemetrySummary: RaceTelemetrySummary = {
          missedNitroCount: Math.max(0, finishData.raceMissedNitroCount || 0),
          collectedNitroCount: Math.max(0, finishData.raceCollectedNitroCount || 0),
          dryCatchRampCount: Math.max(0, finishData.raceDryCatchRampCount || 0),
          dryZeroNitroCatchRamps: Math.max(0, finishData.raceDryZeroNitroCatchRamps || 0),
          chasmFallCount: Math.max(0, finishData.raceChasmFallCount || 0),
          guardrailWreckCount: Math.max(0, finishData.raceGuardrailWreckCount || 0),
          maxWreckSpeedKmh: Math.max(0, finishData.raceMaxWreckSpeedKmh || 0),
          knockdownCount: Math.max(0, finishData.raceKnockdownCount || 0),
          knockedDownRivalIds: Array.isArray(finishData.raceKnockedDownRivalIds)
            ? finishData.raceKnockedDownRivalIds
            : [],
          closeDodgeCount: Math.max(0, finishData.raceCloseDodgeCount || 0),
          obstacleHitCount: Math.max(0, finishData.raceObstacleHitCount || 0),
          firstObstacleHitLabel: finishData.raceFirstObstacleHitLabel || null,
          firstObstacleHitSpeedKmh: Math.max(0, finishData.raceFirstObstacleHitSpeedKmh || 0),
          barrelTakedownCount: Math.max(0, finishData.raceBarrelTakedownCount || 0),
          topSpeedKmh: finalTopKmh,
          driftMeters: finalDrift,
          winnerTimeDeltaSec: Math.max(0, Number(finishData.winnerTimeDeltaSec) || 0),
          winnerName: finishData.winnerName || null,
        };

        setRaceResult({
          totalTime: finishData.totalTime,
          bestLap: currentRaceBestLap,
          lapTimes: finishData.lapTimes,
          coinsEarned: finalCoinsEarned,
          xpEarned,
          starsEarned,
          finishRank: effectiveRank,
          mapId: completedMapId,
          trackId: selectedTrackIdRef.current,
          modeId: activeMode.id,
          modeConfig: activeModeConfig,
          driftScore,
          eliminated: isEliminated,
          crashedOut: isCrashedOut,
          crashReason: finishData.crashReason || null,
          trafficCrash: isTrafficCrash,
          trafficFuelOut: Boolean(finishData.trafficFuelOut),
          trafficDistanceM: finishData.trafficDistanceM,
          trafficScore: finishData.trafficScore,
          trafficCredits: finalCoinsEarned,
          trafficPreviousBestM: finishData.trafficPreviousBestM,
          trafficLostCombo: finishData.trafficLostCombo,
          trafficMaxCombo: finishData.trafficMaxCombo,
          trafficOncomingNearMissCount: finishData.trafficOncomingNearMissCount,
          trafficKmGatesCrossed: finishData.trafficKmGatesCrossed,
          trafficHeatTier: finishData.trafficHeatTier,
          trafficRetentionHook: finishData.trafficRetentionHook || null,
          trafficMode: activeMode.id === 'highway_rush' ? trafficModeKey : undefined,
          trafficBestScore: activeMode.id === 'highway_rush' ? nextModeBestScore : undefined,
          trafficIsNewBestScore: activeMode.id === 'highway_rush' ? isNewTrafficBestScore : undefined,
          trafficBountySummary,
          trafficNextGoal,
          rivalStandings: finishData.rivalStandings,
          telemetrySummary,
          duelOutcome,
          totalLaps: isDuelRace ? 2 : 3,
        });

        if (!isDuelRace && !isTrafficCrash && autoRotateMapsRef.current) {
          const curIdx = EIGHTEEN_TRACKS.findIndex((t) => t.id === selectedTrackIdRef.current);
          const nextTrack =
            curIdx >= 0
              ? EIGHTEEN_TRACKS[(curIdx + 1) % EIGHTEEN_TRACKS.length]
              : EIGHTEEN_TRACKS.find((t) => t.mapId === getNextRotatedMapId(completedMapId)) ||
                EIGHTEEN_TRACKS[0];
          setSelectedMapId(nextTrack.mapId);
          setSelectedTrackId(nextTrack.id);
          weatherSeedRef.current += 1;
          setWeatherMode(
            pickAutoWeatherForMap(nextTrack.mapId, weatherSeedRef.current, nextTrack.season)
          );
        }

        setGameState('GAMEOVER');
      });

      return true;
    };

    if (!attachListeners()) {
      const poll = window.setInterval(() => {
        if (attachListeners()) {
          window.clearInterval(poll);
        }
      }, 100);
      return () => {
        window.clearInterval(poll);
        if (unsubscribeTelemetry) unsubscribeTelemetry();
        if (unsubscribeFinish) unsubscribeFinish();
      };
    }

    return () => {
      if (unsubscribeTelemetry) unsubscribeTelemetry();
      if (unsubscribeFinish) unsubscribeFinish();
    };
  }, [getEngine]);

  // Hardware Back Button Listener on Android + Escape key
  useEffect(() => {
    let listenerPromise: ReturnType<typeof CapacitorApp.addListener> | null = null;

    const handleBackAction = () => {
      if (inboxOpen) {
        setInboxOpen(false);
        return;
      }
      if (profileOpen) {
        setProfileOpen(false);
        return;
      }
      if (settingsOpen) {
        handleCloseSettingsModal();
        return;
      }
      if (
        gameState === 'EVENTS' ||
        gameState === 'GARAGE' ||
        gameState === 'MISSIONS' ||
        gameState === 'RACE' ||
        gameState === 'GAMEOVER'
      ) {
        if (gameState === 'RACE' && activeDuelRef.current) {
          // Refund escrowed duel wager if player exits a 1v1 duel before crossing the finish line
          const refundWager = activeDuelRef.current.wager;
          activeDuelRef.current = null;
          setActiveDuel(null);
          if (refundWager > 0) {
            setCoins((prev) => prev + refundWager);
          }
        }
        const engine = getEngine();
        if (engine) {
          engine.clearTouchControls();
          const activeLvls = carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES;
          const perf = getEffectiveCarPerformance(equippedKit, activeLvls);
          engine.setBodyKit(equippedKit.id, perf.physics, {
            rimId: equippedRimId,
            spoilerId: equippedSpoilerId,
            paintHex: equippedPaintHex,
            paintFinish: findPaintSpec(equippedPaintId || equippedPaintHex),
            upgradeLevels: activeLvls,
          });
        }
        setGameState('MENU');
      }
    };

    try {
      listenerPromise = CapacitorApp.addListener('backButton', () => {
        handleBackAction();
      });
    } catch {
      // Fallback for web browser environment
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        handleBackAction();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (listenerPromise) {
        listenerPromise.then((handle) => handle.remove()).catch(() => {});
      }
    };
  }, [
    inboxOpen,
    profileOpen,
    settingsOpen,
    handleCloseSettingsModal,
    gameState,
    equippedKit,
    equippedRimId,
    equippedSpoilerId,
    equippedPaintHex,
    equippedPaintId,
    carUpgradesMap,
    getEngine,
  ]);

  const requestLandscapeMode = useCallback(async () => {
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Ignore fullscreen/orientation lock rejections
    }
  }, []);

  // Prevent browser gesture scrolling during gameplay
  useEffect(() => {
    const preventDefaultTouch = (e: TouchEvent) => {
      if (gameState === 'RACE' && e.touches.length > 1) {
        e.preventDefault();
      }
    };
    document.addEventListener('touchmove', preventDefaultTouch, { passive: false });
    return () => {
      document.removeEventListener('touchmove', preventDefaultTouch);
    };
  }, [gameState]);

  // Handlers
  const handleSplashComplete = useCallback(() => {
    setGameState('MENU');
  }, []);

  const handleSelectMap = useCallback(
    (mapId: MapId) => {
      const normalized = normalizeMapId(mapId);
      setSelectedMapId(normalized);
      const match = EIGHTEEN_TRACKS.find((t) => t.mapId === normalized);
      if (match) {
        setSelectedTrackId(match.id);
      }
      weatherSeedRef.current += 1;
      const engine = getEngine();
      if (engine) {
        engine.playUiClick('click');
      }
      const autoWeather = pickAutoWeatherForMap(
        normalized,
        weatherSeedRef.current,
        match?.season
      );
      setWeatherMode(autoWeather);
    },
    [getEngine]
  );

  const handleSelectTrackEntry = useCallback(
    (entry: TrackTestEntry) => {
      const normalized = normalizeMapId(entry.mapId);
      setSelectedTrackId(entry.id);
      setSelectedMapId(normalized);
      weatherSeedRef.current += 1;
      const engine = getEngine();
      if (engine) {
        engine.playUiClick('click');
      }
      const autoWeather = pickAutoWeatherForMap(
        normalized,
        weatherSeedRef.current,
        entry.season
      );
      setWeatherMode(autoWeather);
    },
    [getEngine]
  );

  const handleSelectMode = useCallback(
    (modeId: RaceModeId, customConfig?: RaceModeConfig) => {
      const resolvedConfig = customConfig || getRaceModeConfig(modeId);
      setSelectedModeId(modeId);
      setSelectedModeConfig(resolvedConfig);
      selectedModeIdRef.current = modeId;
      selectedModeConfigRef.current = resolvedConfig;
      const engine = getEngine();
      if (engine) {
        engine.playUiClick('click');
        engine.setRaceMode?.(modeId, resolvedConfig);
      }
    },
    [getEngine]
  );

  const handleToggleAutoRotate = useCallback(() => {
    setAutoRotateMaps((prev) => !prev);
    getEngine()?.playUiClick('click');
  }, [getEngine]);

  const handleExitRaceToMenu = useCallback(() => {
    flushPendingRaceStats();
    if (activeDuelRef.current) {
      const refundWager = activeDuelRef.current.wager;
      activeDuelRef.current = null;
      setActiveDuel(null);
      if (refundWager > 0) {
        setCoins((prev) => prev + refundWager);
      }
    }
    setGameState('MENU');
  }, [flushPendingRaceStats]);

  const handleStartRace = useCallback(
    (
      overrideMapId?: MapId,
      overrideTrackEntry?: TrackTestEntry,
      overrideModeId?: RaceModeId,
      overrideModeConfig?: RaceModeConfig
    ) => {
      requestLandscapeMode();
      // Guard Inbox Escrow: if an uncompleted 1v1 duel wager was in escrow, refund it before launching a non-duel race
      if (activeDuelRef.current) {
        const refundWager = activeDuelRef.current.wager;
        activeDuelRef.current = null;
        setActiveDuel(null);
        if (refundWager > 0) {
          setCoins((prev) => prev + refundWager);
        }
      }
      const engine = getEngine();
      const targetModeId: RaceModeId = overrideModeId || selectedModeIdRef.current;
      const resolvedModeConfig: RaceModeConfig =
        overrideModeConfig ||
        (overrideModeId
          ? getRaceModeConfig(overrideModeId)
          : selectedModeConfigRef.current || getRaceModeConfig(targetModeId));

      if (targetModeId !== selectedModeIdRef.current) {
        setSelectedModeId(targetModeId);
        selectedModeIdRef.current = targetModeId;
      }
      setSelectedModeConfig(resolvedModeConfig);
      selectedModeConfigRef.current = resolvedModeConfig;

      const rawTargetEntry =
        overrideTrackEntry ||
        (overrideMapId
          ? EIGHTEEN_TRACKS.find((t) => t.mapId === normalizeMapId(overrideMapId)) || activeTrackEntry
          : activeTrackEntry);

      // Guarantee Highway Rush ALWAYS routes into one of the 6 Straight 4-Lane
      // Looping Highways (hw-*) rather than falling back to a curved circuit track.
      const isHighwayOnlyMode = targetModeId === 'highway_rush';
      let targetEntry = rawTargetEntry;
      if (isHighwayOnlyMode && !String(targetEntry?.id || '').startsWith('hw-')) {
        const nextHwId =
          resolvedModeConfig.highwayEnvSelection &&
          resolvedModeConfig.highwayEnvSelection !== 'random'
            ? resolvedModeConfig.highwayEnvSelection
            : pickNextStraightHighwayTrack(selectedTrackIdRef.current);
        targetEntry =
          EIGHTEEN_TRACKS.find((t) => t.id === nextHwId) ||
          EIGHTEEN_TRACKS.find((t) => t.id === 'hw-city') ||
          rawTargetEntry;
      }

      const targetMapId = normalizeMapId(
        isHighwayOnlyMode
          ? targetEntry.mapId
          : (overrideMapId ?? targetEntry.mapId ?? selectedMapId)
      );
      if (targetMapId !== selectedMapId) {
        setSelectedMapId(targetMapId);
      }
      if (targetEntry && targetEntry.id !== selectedTrackId) {
        setSelectedTrackId(targetEntry.id);
      }
      const effectiveTod =
        resolvedModeConfig.timeOfDayOverride || targetEntry?.timeOfDay || 'noon';
      if (engine) {
        const targetTrackId = targetEntry?.id || selectedTrackId;
        const needsStraightHighway = String(targetTrackId).startsWith('hw-');
        const engineMismatch =
          engine.getMap?.() !== targetMapId ||
          engine.getTrackId?.() !== targetTrackId ||
          (needsStraightHighway && !engine.isStraightHighway?.());
        if (engineMismatch) {
          engine.setMap?.(targetMapId, targetTrackId);
        }
        if (targetEntry) {
          engine.setSeason?.(targetEntry.season);
        }
        engine.setTimeOfDay?.(effectiveTod);
      }
      weatherSeedRef.current += 1;
      const activeSeason = targetEntry?.season || engine?.getSeason?.();
      const autoWeather = pickAutoWeatherForMap(
        targetMapId,
        weatherSeedRef.current,
        activeSeason
      );
      const effectiveWeather = resolvedModeConfig.weatherOverride || autoWeather;
      setWeatherMode(effectiveWeather);
      const nextInitTelemetry: RaceTelemetry = {
        ...latestTelemetryRef.current,
        speedKmh: 0,
        lapCount: 1,
        totalLaps: resolvedModeConfig.isEndless ? 999 : 3,
        currentLapTime: 0,
        totalRaceTime: 0,
        boostActive: 0,
        shockwaveActive: false,
        slipstreamActive: false,
        isDrifting: false,
        driftCharge: 0,
        driftBoostTier: 0,
        driftScore: 0,
        currentDriftPoints: 0,
        driftCombo: 1,
        countdownStep: 0,
        modeId: targetModeId,
        modeConfig: resolvedModeConfig,
        duelRivalId: null,
        actionBanner: null,
        trafficFuelSec: equippedPerformance.fuel.maxFuelSeconds,
        trafficFuelMaxSec: equippedPerformance.fuel.maxFuelSeconds,
        trafficFuelFrac: 1.0,
        trafficNearMissSeq: 0,
        trafficLastFuelAddSec: 0,
        trafficLastFuelGainSeq: 0,
        trafficLastFuelGainLabel: null,
        trafficComboMult: 0,
        finishCelebrationActive: false,
        finishCelebrationRank: 0,
      };
      latestTelemetryRef.current = nextInitTelemetry;
      setRaceInitialTelemetry(nextInitTelemetry);
      setMatchLoadingInfo({
        visible: true,
        trackName: (targetEntry?.name || targetMapId || 'CIRCUIT').toUpperCase(),
        modeLabel:
          targetModeId === 'highway_rush'
            ? 'HIGHWAY RUSH'
            : targetModeId === 'drift'
              ? 'DRIFT'
              : targetModeId === 'elimination'
                ? 'ELIMINATION'
                : 'RIVAL RACE',
        timeLabel: String(effectiveTod || 'DAY').toUpperCase(),
      });
      matchLoadStartRef.current = Date.now();
      if (matchLoadTimerRef.current !== null) {
        window.clearTimeout(matchLoadTimerRef.current);
      }
      // Hard safety fallback so the loading screen can never get stuck (real load emits cm-match-load-ready immediately once ready!)
      matchLoadTimerRef.current = window.setTimeout(() => {
        setMatchLoadingInfo((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        matchLoadTimerRef.current = null;
      }, 18000);

      setGameState('RACE');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (engine) {
            engine.setWeather?.(effectiveWeather);
            engine.setRaceMode?.(targetModeId, resolvedModeConfig);
            if (targetModeId === 'highway_rush') {
              const hwTrackId = targetEntry?.id || selectedTrackId;
              const trafficBestKey = `traffic_best:${hwTrackId}:${resolvedModeConfig.trafficMode || 'one_way'}`;
              const savedBestM =
                careerRef.current.trackRecords[trafficBestKey]?.bestTrafficDistanceM || 0;
              engine.setTrafficBestDistance?.(savedBestM);
              engine.setTrafficFuelSpec?.(equippedPerformance.fuel);
            }
            engine.startRace(targetModeId, {
              duelRivalId: null,
              holdForPreRaceIntel: false,
              modeConfig: resolvedModeConfig,
            });
          } else {
            window.dispatchEvent(new CustomEvent('cm-match-load-ready'));
          }
        });
      });
    },
    [
      getEngine,
      selectedMapId,
      selectedTrackId,
      activeTrackEntry,
      requestLandscapeMode,
      equippedPerformance.fuel,
    ]
  );

  const handleMarkThreadRead = useCallback((rivalId: RivalId) => {
    setRivalThreads((prev) => {
      const cur = prev[rivalId];
      if (!cur || !cur.unread) return prev;
      return {
        ...prev,
        [rivalId]: {
          ...cur,
          unread: false,
        },
      };
    });
  }, []);

  const handleSelectWager = useCallback(
    (rivalId: RivalId, wager: RivalWagerTier) => {
      getEngine()?.playUiClick('click');
      setRivalThreads((prev) => {
        const cur = prev[rivalId];
        if (!cur || cur.selectedWager === wager) return prev;
        return {
          ...prev,
          [rivalId]: {
            ...cur,
            selectedWager: wager,
          },
        };
      });
    },
    [getEngine]
  );

  const handleDeclineDuel = useCallback(
    (rivalId: RivalId) => {
      getEngine()?.playUiClick('click');
      handleMarkThreadRead(rivalId);
    },
    [getEngine, handleMarkThreadRead]
  );

  const handleAcceptDuel = useCallback(
    (rivalId: RivalId, wager: RivalWagerTier, stakeEquippedBadge: boolean) => {
      if (coins < wager) return;
      const profile = RIVAL_PROFILES.find((r) => r.id === rivalId);
      if (!profile) return;

      requestLandscapeMode();
      getEngine()?.playUiClick('equip');

      // Deduct wager into duel escrow; winning awards 2X payout
      setCoins((prev) => Math.max(0, prev - wager));

      const stakedTitleId =
        stakeEquippedBadge && driverProfile.equippedTitleId !== 'street_rookie'
          ? driverProfile.equippedTitleId
          : null;

      const duelContext: ActiveDuelContext = {
        rivalId,
        wager,
        stakeEquippedBadge: Boolean(stakedTitleId),
        stakedTitleId,
        trackId: profile.recommendedTrackId,
      };
      activeDuelRef.current = duelContext;
      setActiveDuel(duelContext);
      setInboxOpen(false);
      handleMarkThreadRead(rivalId);

      const targetEntry =
        EIGHTEEN_TRACKS.find((t) => t.id === profile.recommendedTrackId) || EIGHTEEN_TRACKS[0];
      const targetMapId = normalizeMapId(targetEntry.mapId);

      setSelectedMapId(targetMapId);
      setSelectedTrackId(targetEntry.id);
      setSelectedModeId('circuit');

      const engine = getEngine();
      if (engine) {
        if (engine.getMap?.() !== targetMapId || engine.getTrackId?.() !== targetEntry.id) {
          engine.setMap?.(targetMapId, targetEntry.id);
        }
        engine.setSeason?.(targetEntry.season);
        engine.setTimeOfDay?.(targetEntry.timeOfDay);
      }

      weatherSeedRef.current += 1;
      const autoWeather = pickAutoWeatherForMap(
        targetMapId,
        weatherSeedRef.current,
        targetEntry.season
      );
      setWeatherMode(autoWeather);

      const nextDuelTelemetry: RaceTelemetry = {
        ...latestTelemetryRef.current,
        speedKmh: 0,
        lapCount: 1,
        totalLaps: 2,
        currentLapTime: 0,
        totalRaceTime: 0,
        boostActive: 0,
        shockwaveActive: false,
        slipstreamActive: false,
        isDrifting: false,
        driftCharge: 0,
        driftBoostTier: 0,
        driftScore: 0,
        currentDriftPoints: 0,
        driftCombo: 1,
        countdownStep: 0,
        modeId: 'circuit',
        duelRivalId: rivalId,
        remainingRacers: 2,
        actionBanner: null,
        finishCelebrationActive: false,
        finishCelebrationRank: 0,
      };
      latestTelemetryRef.current = nextDuelTelemetry;
      setRaceInitialTelemetry(nextDuelTelemetry);

      setMatchLoadingInfo({
        visible: true,
        trackName: (targetEntry?.name || profile?.name || 'RIVAL DUEL').toUpperCase(),
        modeLabel: '1V1 RIVAL DUEL',
        timeLabel: String(targetEntry?.timeOfDay || 'DAY').toUpperCase(),
      });
      matchLoadStartRef.current = Date.now();
      if (matchLoadTimerRef.current !== null) {
        window.clearTimeout(matchLoadTimerRef.current);
      }
      matchLoadTimerRef.current = window.setTimeout(() => {
        setMatchLoadingInfo((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        matchLoadTimerRef.current = null;
      }, 18000);

      setGameState('RACE');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (engine) {
            engine.setWeather?.(autoWeather);
            engine.setRaceMode?.('circuit');
            engine.startRace('circuit', {
              duelRivalId: rivalId,
              holdForPreRaceIntel: false,
            });
          } else {
            window.dispatchEvent(new CustomEvent('cm-match-load-ready'));
          }
        });
      });
    },
    [coins, driverProfile.equippedTitleId, getEngine, handleMarkThreadRead, requestLandscapeMode]
  );

  const handleOpenInbox = useCallback(
    (focusRivalId?: RivalId | null) => {
      getEngine()?.playUiClick('click');
      setInboxFocusRivalId(focusRivalId || null);
      setInboxOpen(true);
    },
    [getEngine]
  );

  const handleOpenEvents = useCallback(() => {
    getEngine()?.playUiClick('click');
    setGameState('EVENTS');
  }, [getEngine]);

  const handleOpenGarage = useCallback(() => {
    getEngine()?.playUiClick('click');
    setGameState('GARAGE');
  }, [getEngine]);

  const handleOpenMissions = useCallback(() => {
    getEngine()?.playUiClick('click');
    setGameState('MISSIONS');
  }, [getEngine]);

  const handlePreviewKit = useCallback(
    (
      kit: BodyKitSpec,
      rimId: RimId,
      spoilerId: SpoilerId,
      paintHex?: string | null,
      paintId?: string | null,
      opts?: { playWhoosh?: boolean; silent?: boolean; playRev?: boolean }
    ) => {
      const engine = getEngine();
      if (engine) {
        const activeLvls = carUpgradesMap[kit.id] || DEFAULT_CAR_UPGRADES;
        const perf = getEffectiveCarPerformance(kit, activeLvls);
        const resolvedPaintHex = paintHex !== undefined ? paintHex : null;
        const paintFinish = resolvedPaintHex ? findPaintSpec(paintId || resolvedPaintHex) : null;
        if (!opts?.silent) {
          engine.playUiClick(opts?.playWhoosh ? 'whoosh' : 'click');
        }
        engine.setBodyKit(kit.id, perf.physics, {
          rimId,
          spoilerId,
          paintHex: resolvedPaintHex,
          paintFinish,
          upgradeLevels: activeLvls,
        });
        if (opts?.playRev) {
          engine.playCarRevPreview?.(kit.id);
        }
      }
    },
    [carUpgradesMap, getEngine]
  );

  const handleSelectKit = useCallback(
    (
      kit: BodyKitSpec,
      rimId: RimId,
      spoilerId: SpoilerId,
      paintHex?: string | null,
      paintId?: string | null,
      opts?: { skipRev?: boolean; skipClick?: boolean }
    ): { ok: boolean; unlocked?: boolean; viaCareerLevel?: boolean; error?: string } => {
      const engine = getEngine();
      let justUnlockedCar = false;
      let viaCareerLevel = false;
      if (!unlockedKits.includes(kit.id)) {
        const meetsCareerLevel = Boolean(
          kit.unlockCareerLevel && driverLevel.level >= kit.unlockCareerLevel
        );
        if (!meetsCareerLevel && coins < kit.unlockCost) {
          const shortfall = kit.unlockCost - coins;
          engine?.playUiClick('click');
          return {
            ok: false,
            error: kit.unlockCareerLevel
              ? `Not enough coins! Need ${shortfall.toLocaleString()} more coins (or reach Career Lv.${kit.unlockCareerLevel}).`
              : `Not enough coins! Need ${shortfall.toLocaleString()} more coins to unlock ${kit.name}.`,
          };
        }
        if (!meetsCareerLevel) {
          setCoins((prev) => Math.max(0, prev - kit.unlockCost));
        } else {
          viaCareerLevel = true;
        }
        setUnlockedKits((prev) => (prev.includes(kit.id) ? prev : [...prev, kit.id]));
        justUnlockedCar = true;
      }
      const nextPaint = paintHex !== undefined ? paintHex : null;
      const resolvedSpec = nextPaint ? findPaintSpec(paintId || nextPaint) : null;
      const nextPaintId = nextPaint ? (paintId || resolvedSpec?.id || null) : null;

      setEquippedKitId(kit.id);
      setEquippedRimId(rimId);
      setEquippedSpoilerId(spoilerId);
      setEquippedPaintHex(nextPaint);
      setEquippedPaintId(nextPaintId);
      if (engine) {
        const activeLvls = carUpgradesMap[kit.id] || DEFAULT_CAR_UPGRADES;
        const perf = getEffectiveCarPerformance(kit, activeLvls);
        engine.setBodyKit(kit.id, perf.physics, {
          rimId,
          spoilerId,
          paintHex: nextPaint,
          paintFinish: resolvedSpec,
          upgradeLevels: activeLvls,
        });
        if (justUnlockedCar) {
          if (engine.triggerCarUnlockCeremony) {
            engine.triggerCarUnlockCeremony(kit.id);
          } else {
            engine.playUnlockOrStuntVoice?.();
          }
        } else {
          if (!opts?.skipClick) {
            engine.playUiClick('equip');
          }
          if (!opts?.skipRev) {
            engine.playCarRevPreview?.(kit.id);
          }
        }
      }
      return { ok: true, unlocked: justUnlockedCar, viaCareerLevel };
    },
    [coins, unlockedKits, driverLevel.level, carUpgradesMap, getEngine]
  );

  const handleBuyCustomItem = useCallback(
    (
      category: 'paint' | 'rim' | 'spoiler',
      itemId: string
    ): { ok: boolean; purchased?: boolean; error?: string } => {
      const engine = getEngine();
      if (category === 'paint') {
        if (unlockedPaints.includes(itemId)) return { ok: true, purchased: false };
        const spec = PAINT_OPTIONS.find((p) => p.id === itemId);
        if (!spec) return { ok: false, error: 'Paint not found.' };
        if (coins < spec.cost) {
          engine?.playUiClick('click');
          return {
            ok: false,
            error: `Not enough coins! Need ${(spec.cost - coins).toLocaleString()} more coins for ${spec.name}.`,
          };
        }
        setCoins((prev) => Math.max(0, prev - spec.cost));
        setUnlockedPaints((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
        return { ok: true, purchased: true };
      }
      if (category === 'rim') {
        const rimId = itemId as RimId;
        if (unlockedRims.includes(rimId)) return { ok: true, purchased: false };
        const spec = RIM_OPTIONS.find((r) => r.id === rimId);
        if (!spec) return { ok: false, error: 'Rim not found.' };
        if (coins < spec.cost) {
          engine?.playUiClick('click');
          return {
            ok: false,
            error: `Not enough coins! Need ${(spec.cost - coins).toLocaleString()} more coins for ${spec.name}.`,
          };
        }
        setCoins((prev) => Math.max(0, prev - spec.cost));
        setUnlockedRims((prev) => (prev.includes(rimId) ? prev : [...prev, rimId]));
        return { ok: true, purchased: true };
      }
      const spoilerId = itemId as SpoilerId;
      if (unlockedSpoilers.includes(spoilerId)) return { ok: true, purchased: false };
      const spec = SPOILER_OPTIONS.find((s) => s.id === spoilerId);
      if (!spec) return { ok: false, error: 'Spoiler not found.' };
      if (coins < spec.cost) {
        engine?.playUiClick('click');
        return {
          ok: false,
          error: `Not enough coins! Need ${(spec.cost - coins).toLocaleString()} more coins for ${spec.name}.`,
        };
      }
      setCoins((prev) => Math.max(0, prev - spec.cost));
      setUnlockedSpoilers((prev) => (prev.includes(spoilerId) ? prev : [...prev, spoilerId]));
      return { ok: true, purchased: true };
    },
    [coins, unlockedPaints, unlockedRims, unlockedSpoilers, getEngine]
  );

  const handleBuyCustomizeOption = useCallback(
    (
      category: CustomizeOptionCategory,
      itemId: string
    ): { ok: boolean; purchased?: boolean; error?: string } => {
      const engine = getEngine();
      const key = getCustomizeOptionKey(category, itemId);
      const price = getCustomizeOptionPrice(category, itemId);
      if (price <= 0 || unlockedCustomizeKeys.includes(key)) {
        return { ok: true, purchased: false };
      }
      if (category === 'plate') {
        const plateId = normalizePlateStyle(itemId);
        if (driverProfileRef.current.unlockedPlateStyleIds.includes(plateId)) {
          setUnlockedCustomizeKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
          return { ok: true, purchased: false };
        }
      }
      if (category === 'underbody') {
        const glowId = itemId as UnderbodyNeonId;
        if (driverProfileRef.current.unlockedUnderbodyIds.includes(glowId)) {
          setUnlockedCustomizeKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
          return { ok: true, purchased: false };
        }
      }
      if (coins < price) {
        engine?.playUiClick('click');
        return {
          ok: false,
          error: `Not enough coins! Need ${(price - coins).toLocaleString()} more coins.`,
        };
      }
      setCoins((prev) => Math.max(0, prev - price));
      setUnlockedCustomizeKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      if (category === 'plate') {
        const plateId = normalizePlateStyle(itemId);
        setDriverProfile((prev) => ({
          ...prev,
          unlockedPlateStyleIds: prev.unlockedPlateStyleIds.includes(plateId)
            ? prev.unlockedPlateStyleIds
            : [...prev.unlockedPlateStyleIds, plateId],
          equippedPlateStyleId: plateId,
        }));
      }
      if (category === 'underbody') {
        const glowId = itemId as UnderbodyNeonId;
        setDriverProfile((prev) => ({
          ...prev,
          unlockedUnderbodyIds: prev.unlockedUnderbodyIds.includes(glowId)
            ? prev.unlockedUnderbodyIds
            : [...prev.unlockedUnderbodyIds, glowId],
          equippedUnderbodyId: glowId,
        }));
      }
      return { ok: true, purchased: true };
    },
    [coins, unlockedCustomizeKeys, getEngine]
  );

  const handleEquipUnderbody = useCallback(
    (glowId: UnderbodyNeonId) => {
      const key = getCustomizeOptionKey('underbody', glowId);
      const isOwned =
        glowId === 'none' ||
        unlockedCustomizeKeys.includes(key) ||
        driverProfileRef.current.unlockedUnderbodyIds.includes(glowId);
      if (!isOwned) return;
      setDriverProfile((prev) => ({
        ...prev,
        equippedUnderbodyId: glowId,
      }));
      getEngine()?.setUnderbodyGlow?.(glowId);
    },
    [unlockedCustomizeKeys, getEngine]
  );

  const handleUpgradePart = useCallback(
    (kit: BodyKitSpec, part: UpgradePartKey, skipImmediateFx = false) => {
      if (!unlockedKits.includes(kit.id)) return;
      const currentLevels = carUpgradesMap[kit.id] || DEFAULT_CAR_UPGRADES;
      const currentLvl = currentLevels[part] || 1;
      const cost = getUpgradeCost(currentLvl);
      if (cost === null || coins < cost) return;

      const beforePerf = getEffectiveCarPerformance(kit, currentLevels);
      const nextLvl = Math.min(5, currentLvl + 1);
      const nextLevels: CarUpgradeLevels = {
        ...currentLevels,
        [part]: nextLvl,
      };
      const afterPerf = getEffectiveCarPerformance(kit, nextLevels);

      console.log(
        `[Garage Upgrade Verification] ${kit.name} (${kit.id}) | ${part.toUpperCase()} Lv.${currentLvl}/5 -> Lv.${nextLvl}/5 | PR ${beforePerf.pr} -> ${afterPerf.pr}`,
        {
          car: kit.name,
          category: part,
          levelBefore: currentLvl,
          levelAfter: nextLvl,
          prBefore: beforePerf.pr,
          prAfter: afterPerf.pr,
          statsBefore: beforePerf.stats,
          statsAfter: afterPerf.stats,
          multipliersBefore: beforePerf.physics,
          multipliersAfter: afterPerf.physics,
          physicsValuesBefore: beforePerf.realPhysics,
          physicsValuesAfter: afterPerf.realPhysics,
        }
      );

      setCoins((prev) => prev - cost);
      setCarUpgradesMap((prev) => ({
        ...prev,
        [kit.id]: nextLevels,
      }));
      setCareer((prev) => ({
        ...prev,
        totalUpgrades: prev.totalUpgrades + 1,
        xp: prev.xp + 35,
      }));

      const engine = getEngine();
      if (engine) {
        engine.setBodyKit(kit.id, afterPerf.physics, {
          rimId: equippedRimId,
          spoilerId: equippedSpoilerId,
          paintHex: equippedPaintHex,
          paintFinish: findPaintSpec(equippedPaintId || equippedPaintHex),
          upgradeLevels: nextLevels,
        });
        if (!skipImmediateFx) {
          if (engine.triggerUpgradePurchaseFeedback) {
            engine.triggerUpgradePurchaseFeedback(
              part,
              kit.id,
              afterPerf.isMaxUpgraded
            );
          } else {
            engine.playCarRevPreview?.(kit.id);
          }
        }
      }
    },
    [
      unlockedKits,
      carUpgradesMap,
      coins,
      getEngine,
      equippedRimId,
      equippedSpoilerId,
      equippedPaintHex,
      equippedPaintId,
    ]
  );

  const handleClaimMission = useCallback(
    (mission: MissionSpec) => {
      if (career.claimedMissionIds.includes(mission.id)) return;
      if (mission.getProgress(career, unlockedKits.length) < mission.target) return;
      setCoins((prev) => prev + mission.rewardCoins);
      setCareer((prev) => ({
        ...prev,
        xp: prev.xp + mission.rewardXp,
        claimedMissionIds: [...prev.claimedMissionIds, mission.id],
      }));
      getEngine()?.playUiClick('equip');
    },
    [career, unlockedKits.length, getEngine]
  );

  const handleClaimDailyReward = useCallback(() => {
    if (dailyStreak.claimedToday) return;
    const today = getLocalDateStamp();
    const reward = DAILY_STREAK_REWARDS[dailyStreak.streakDay - 1] ?? DAILY_STREAK_REWARDS[0];
    const nextState: DailyStreakState = {
      streakDay: dailyStreak.streakDay,
      claimedToday: true,
      todayReward: reward,
      lastClaimDate: today,
    };
    setDailyStreak(nextState);
    setCoins((prev) => prev + reward);
    try {
      window.localStorage.setItem(
        STORAGE_DAILY_STREAK_KEY,
        JSON.stringify({ streakDay: nextState.streakDay, lastClaimDate: today })
      );
    } catch {
      // ignore storage errors
    }
    getEngine()?.playUiClick('equip');
  }, [dailyStreak, getEngine]);

  const handleTriggerFinishDemo = useCallback(() => {
    const engine = getEngine();
    if (engine) {
      engine.completeRaceDemo();
    }
  }, [getEngine]);

  const completedMapSpec: MapSpec =
    MAP_SPECS.find((m) => m.id === (raceResult.mapId || selectedMapId)) || MAP_SPECS[0];
  const nextMapSpec: MapSpec = autoRotateMaps ? activeMapSpec : completedMapSpec;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden select-none pointer-events-none bg-transparent">
      <MenuSkin />
      {/* STATE 1: SPLASH SCREEN */}
      {gameState === 'SPLASH' && <SplashScreen onComplete={handleSplashComplete} />}

      {/* STATE 2: MAIN RACING LOBBY HUB */}
      {gameState === 'MENU' && (
        <MainMenu
          coins={coins}
          unlockedCount={unlockedKits.length}
          claimableMissionsCount={claimableMissionsCount}
          dailyStreak={dailyStreak}
          onClaimDailyReward={handleClaimDailyReward}
          selectedMapId={selectedMapId}
          selectedTrackName={activeTrackEntry.name}
          selectedModeId={selectedModeId}
          equippedKit={equippedKit}
          equippedStats={equippedPerformance.stats}
          equippedPr={calculateCarPR(equippedKit, carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES)}
          driverLevel={driverLevel.level}
          driverLevelProgressPct={driverLevel.progressPct}
          totalWins={career.totalWins}
          driverProfile={driverProfile}
          nextRewardProgressPct={nextRewardProgress.progressPct}
          claimableAchievementsCount={nextRewardProgress.claimableCount}
          unreadInboxCount={unreadInboxCount}
          onStartRace={() => handleStartRace()}
          onOpenEvents={handleOpenEvents}
          onOpenGarage={handleOpenGarage}
          onOpenMissions={handleOpenMissions}
          onOpenInbox={() => handleOpenInbox(null)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenProfile={() => {
            getEngine()?.playUiClick('click');
            setProfileOpen(true);
          }}
          isNightMode={showroomNightMode}
          onToggleNightMode={handleToggleShowroomNightMode}
          lobbyPreset={lobbyPreset}
          onCycleLobbyPreset={handleCycleLobbyPreset}
        />
      )}

      {/* STATE 3: 3-CARD MODE HUB & TRACK SELECTOR */}
      {gameState === 'EVENTS' && (
        <EventsScreen
          selectedMap={selectedMapId}
          selectedTrackId={selectedTrackId}
          selectedMode={selectedModeId}
          trackRecords={career.trackRecords}
          onSelectTrack={handleSelectTrackEntry}
          onSelectMode={handleSelectMode}
          onBack={() => setGameState('MENU')}
          onOpenInbox={() => handleOpenInbox(null)}
          activeHighwayBounty={activeHighwayBounty}
          onStartRace={(trackId, mapId, modeId, modeConfig) => {
            const matchedTrack =
              EIGHTEEN_TRACKS.find((t) => t.id === trackId) ||
              EIGHTEEN_TRACKS.find((t) => t.mapId === mapId) ||
              activeTrackEntry;
            const effectiveTrack =
              modeConfig?.timeOfDayOverride && matchedTrack
                ? { ...matchedTrack, timeOfDay: modeConfig.timeOfDayOverride }
                : matchedTrack;
            handleStartRace(mapId, effectiveTrack, modeId, modeConfig);
          }}
        />
      )}

      {/* STATE 4: 3D GARAGE, PERFORMANCE UPGRADES & CUSTOMIZATION */}
      {gameState === 'GARAGE' && (
        <GarageScreen
          coins={coins}
          driverLevel={driverLevel.level}
          equippedKitId={equippedKitId}
          equippedRimId={equippedRimId}
          equippedSpoilerId={equippedSpoilerId}
          equippedPaintHex={equippedPaintHex}
          equippedPaintId={equippedPaintId}
          unlockedKits={unlockedKits}
          unlockedPaints={unlockedPaints}
          unlockedRims={unlockedRims}
          unlockedSpoilers={unlockedSpoilers}
          unlockedCustomizeKeys={unlockedCustomizeKeys}
          unlockedPlateStyleIds={driverProfile.unlockedPlateStyleIds}
          equippedUnderbodyId={driverProfile.equippedUnderbodyId}
          unlockedUnderbodyIds={driverProfile.unlockedUnderbodyIds}
          onEquipUnderbody={handleEquipUnderbody}
          carUpgradesMap={carUpgradesMap}
          driverPlateText={driverProfile.plateText || 'SAM'}
          carPersonalizationMap={carPersonalizationMap}
          initialCustomizeTab={garageInitialCustomizeTab}
          onSaveCarPersonalization={handleSaveCarPersonalization}
          onSelectKit={handleSelectKit}
          onPreviewKit={handlePreviewKit}
          onBuyCustomItem={handleBuyCustomItem}
          onBuyCustomizeOption={handleBuyCustomizeOption}
          onUpgradePart={handleUpgradePart}
          onBackToMenu={() => {
            setGarageInitialCustomizeTab(null);
            const engine = getEngine();
            if (engine) {
              const activeLvls = carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES;
              engine.setGarageDrawerOpen?.(false);
              engine.clearCarPersonalizationCache?.();
              engine.setUnderbodyGlow?.(driverProfile.equippedUnderbodyId || 'none');
              engine.setBodyKit(equippedKit.id, equippedPerformance.physics, {
                rimId: equippedRimId,
                spoilerId: equippedSpoilerId,
                paintHex: equippedPaintHex,
                paintFinish: findPaintSpec(equippedPaintId || equippedPaintHex),
                upgradeLevels: activeLvls,
              });
            }
            setGameState('MENU');
          }}
          onStartRace={() => {
            setGarageInitialCustomizeTab(null);
            const engine = getEngine();
            engine?.clearCarPersonalizationCache?.();
            engine?.setUnderbodyGlow?.(driverProfile.equippedUnderbodyId || 'none');
            handleStartRace();
          }}
          isNightMode={showroomNightMode}
          onToggleNightMode={handleToggleShowroomNightMode}
        />
      )}

      {/* STATE 5: DRIVER MISSIONS & CAREER PROGRESSION */}
      {gameState === 'MISSIONS' && (
        <MissionsScreen
          coins={coins}
          driverLevel={driverLevel}
          career={career}
          unlockedCount={unlockedKits.length}
          onClaimMission={handleClaimMission}
          onBackToMenu={() => setGameState('MENU')}
          onOpenEvents={handleOpenEvents}
          onOpenGarage={handleOpenGarage}
        />
      )}

      {/* STATE 6: ACTIVE 3D RACE & LANDSCAPE HUD */}
      {gameState === 'RACE' && (
        <>
          <RaceHUD
            telemetry={raceInitialTelemetry}
            equippedKit={equippedKit}
            currentMap={activeMapSpec}
            raceMode={selectedModeId}
            appSettings={appSettings}
            driverProfile={driverProfile}
            resumeCountdownLabel={resumeCountdownLabel}
            onOpenMenu={handleExitRaceToMenu}
            onOpenSettings={handleOpenRaceSettings}
            onToggleMute={() => handleUpdateSettings({ muteAll: !appSettings.muteAll })}
            onTriggerFinishDemo={handleTriggerFinishDemo}
          />
        </>
      )}

      {/* STATE 7: POST-RACE STANDINGS & REWARDS */}
      {gameState === 'GAMEOVER' && (
        <GameOverScreen
          result={raceResult}
          coins={coins}
          equippedKit={equippedKit}
          driverProfile={driverProfile}
          currentMap={completedMapSpec}
          nextMap={nextMapSpec}
          autoRotateMaps={autoRotateMaps}
          unreadInboxCount={unreadInboxCount}
          onRetryRace={() => {
            const activeCfg = selectedModeConfigRef.current;
            const engine = getEngine();
            if (
              selectedModeIdRef.current === 'highway_rush' &&
              engine?.instantRetryHighway
            ) {
              const trafficBestKey = `traffic_best:${selectedTrackIdRef.current}:${activeCfg?.trafficMode || 'one_way'}`;
              const savedBestM =
                careerRef.current.trackRecords[trafficBestKey]?.bestTrafficDistanceM || 0;
              engine.setTrafficBestDistance?.(savedBestM);
              engine.setTrafficFuelSpec?.(equippedPerformance.fuel);
              const resetTelemetry: RaceTelemetry = {
                ...latestTelemetryRef.current,
                speedKmh: 48,
                countdownStep: 0,
                trafficComboMult: 0,
                trafficComboTimerFrac: 0,
                trafficNearMissSeq: 0,
                trafficLastFuelAddSec: 0,
                trafficLastFuelGainSeq: 0,
                trafficLastFuelGainLabel: null,
                trafficNearMissAnimFrac: 0,
                trafficHeatTier: 1,
                trafficDistanceM: 0,
                trafficScore: 0,
                trafficHornCooldownFrac: 0,
                trafficFuelSec: equippedPerformance.fuel.maxFuelSeconds,
                trafficFuelMaxSec: equippedPerformance.fuel.maxFuelSeconds,
                trafficFuelFrac: 1.0,
                trafficFuelRefillFlash: 0,
                trafficFuelStalling: false,
                finishCelebrationActive: false,
              };
              latestTelemetryRef.current = resetTelemetry;
              setRaceInitialTelemetry(resetTelemetry);
              engine.instantRetryHighway();
              setGameState('RACE');
              return;
            }
            if (activeCfg?.highwayEnvSelection === 'random') {
              const nextHwId = pickNextStraightHighwayTrack(selectedTrackId);
              const nextHwEntry =
                EIGHTEEN_TRACKS.find((t) => t.id === nextHwId) || activeTrackEntry;
              const effectiveEntry = activeCfg.timeOfDayOverride
                ? { ...nextHwEntry, timeOfDay: activeCfg.timeOfDayOverride }
                : nextHwEntry;
              handleStartRace(
                effectiveEntry.mapId,
                effectiveEntry,
                selectedModeIdRef.current,
                activeCfg
              );
              return;
            }
            handleStartRace(nextMapSpec.id, activeTrackEntry, selectedModeIdRef.current, activeCfg);
          }}
          onOpenInbox={() => handleOpenInbox(raceResult.duelOutcome?.rivalId || null)}
          onRematchDuel={
            raceResult.duelOutcome && !raceResult.duelOutcome.won
              ? () => {
                  const rId = raceResult.duelOutcome!.rivalId;
                  const rWager = rivalThreads[rId]?.selectedWager || raceResult.duelOutcome!.wager;
                  if (coins >= rWager) {
                    handleAcceptDuel(rId, rWager, false);
                  } else {
                    handleOpenInbox(rId);
                  }
                }
              : undefined
          }
          onOpenGarage={handleOpenGarage}
          onMainMenu={() => setGameState('MENU')}
        />
      )}

      {/* GLOBAL FULL-SCREEN SHOWROOM SETTINGS VIEW */}
      {settingsOpen && (
        <SettingsModal
          settings={appSettings}
          openedFrom={gameState === 'RACE' ? 'race' : 'lobby'}
          onUpdateSettings={handleUpdateSettings}
          onResetDefaults={handleResetSettings}
          onBackToMenu={() => {
            setSettingsOpen(false);
            if (activeDuelRef.current) {
              const refundWager = activeDuelRef.current.wager;
              activeDuelRef.current = null;
              setActiveDuel(null);
              if (refundWager > 0) {
                setCoins((prev) => prev + refundWager);
              }
            }
            const engine = getEngine();
            if (engine) {
              const activeLvls = carUpgradesMap[equippedKit.id] || DEFAULT_CAR_UPGRADES;
              engine.clearTouchControls();
              engine.setGarageDrawerOpen?.(false);
              engine.setBodyKit(equippedKit.id, equippedPerformance.physics, {
                rimId: equippedRimId,
                spoilerId: equippedSpoilerId,
                paintHex: equippedPaintHex,
                paintFinish: findPaintSpec(equippedPaintId || equippedPaintHex),
                upgradeLevels: activeLvls,
              });
            }
            setGameState('MENU');
          }}
          onClose={handleCloseSettingsModal}
        />
      )}

      {/* GLOBAL FULL-SCREEN DRIVER PROFILE & 16 TIERED ACHIEVEMENTS */}
      {profileOpen && (
        <DriverProfileModal
          profile={driverProfile}
          career={career}
          coins={coins}
          ownedCarsCount={unlockedKits.length}
          maxedCarsCount={maxedCarsCount}
          onUpdateProfile={setDriverProfile}
          onClaimMasterTier={handleClaimMasterTier}
          onOpenGaragePlate={() => {
            setProfileOpen(false);
            setGarageInitialCustomizeTab('plate');
            setGameState('GARAGE');
          }}
          onClose={() => setProfileOpen(false)}
          onPlayClick={(variant) => getEngine()?.playUiClick(variant || 'click')}
        />
      )}

      {/* FLOATING LIGHT-THEMED RIVAL INBOX MESSENGER MODAL */}
      {inboxOpen && (
        <RivalInboxModal
          threads={rivalThreads}
          coins={coins}
          equippedTitleId={driverProfile.equippedTitleId}
          unlockedTitleIds={driverProfile.unlockedTitleIds}
          rivalBossBadges={driverProfile.rivalBossBadges}
          initialSelectedRivalId={inboxFocusRivalId}
          onMarkThreadRead={handleMarkThreadRead}
          onSelectWager={handleSelectWager}
          onAcceptDuel={handleAcceptDuel}
          onDeclineDuel={handleDeclineDuel}
          onClose={() => setInboxOpen(false)}
        />
      )}
      {/* DEDICATED PRE-MATCH TELEMETRY LOADING SCREEN (Distinct from SplashScreen) */}
      <MatchLoadingScreen
        visible={matchLoadingInfo.visible}
        trackName={matchLoadingInfo.trackName}
        modeLabel={matchLoadingInfo.modeLabel}
        timeLabel={matchLoadingInfo.timeLabel}
        carName={equippedKit.name}
        carTier={equippedKit.tier || 'D'}
        carPr={equippedPerformance.pr}
      />
    </div>
  );
}
