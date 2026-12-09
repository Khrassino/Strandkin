import {
  AdditionalRulesState,
  DifficultyId,
  isValidDifficultyId,
} from '../data/difficulties';
import { getDefaultRulesForDifficulty } from '../data/rules';
import { LocaleId } from '../i18n/texts';
import {
  CharacterProfile,
  sanitizeCharacterProfile,
  switchCharacterPresetFlagsOnly,
} from './characterProfile';
import { ContentRegistry, PresetsDataCatalog, TraitsDataCatalog, TreeSeasonId, ZoneDef, isTreeSeasonId } from './dataValidator';
import type {
  InteractiveObjectPersistenceRecord,
  WorldInteractionSaveState,
} from './interaction';
import {
  cloneInventorySaveState,
  sanitizeInventorySaveState,
  type InventorySaveState,
} from './inventory';

export type SaveMapId = 'zona1' | 'testes';

export interface WorldSavePosition {
  zoneId: string;
  /**
   * Which map the run uses. Optional for backwards compatibility: saves
   * written before the fixed map existed have no `mapId` and load as
   * `testes` (see `sanitizeWorldPosition`).
   */
  mapId?: SaveMapId;
  x: number;
  y: number;
  facingAngle: number;
  season?: TreeSeasonId;
}

function mapIdForZone(zone: ZoneDef): SaveMapId {
  return zone.mapId === 'zona1' ? 'zona1' : 'testes';
}

export interface GameRunSave {
  version: 2;
  difficulty: DifficultyId;
  rules: AdditionalRulesState;
  character: CharacterProfile;
  world: WorldSavePosition;
  daysSurvived: number;
  /** Optional prepared state for persistent world interactions (containers, pickups). */
  interactions?: WorldInteractionSaveState;
  /** Optional character inventory (items, quantities, instance ids and limits). */
  inventory?: InventorySaveState;
}

export interface SaveSlotRecord {
  slotIndex: number;
  occupied: boolean;
  survivorName: string | null;
  difficulty: DifficultyId | null;
  daysSurvived: number;
  updatedAtIso: string | null;
  runData?: GameRunSave | null;
}

export const SAVES_STORAGE_KEY = 'strandkin_saves_v1';
export const MAX_SAVE_SLOTS = 3;

export function createEmptySlots(): SaveSlotRecord[] {
  return Array.from({ length: MAX_SAVE_SLOTS }, (_, index) => ({
    slotIndex: index + 1,
    occupied: false,
    survivorName: null,
    difficulty: null,
    daysSurvived: 0,
    updatedAtIso: null,
    runData: null,
  }));
}

function sanitizeRules(
  raw: Partial<AdditionalRulesState> | null | undefined,
  difficulty: DifficultyId
): AdditionalRulesState {
  const defaults = getDefaultRulesForDifficulty(difficulty);
  if (!raw || typeof raw !== 'object') return defaults;

  const validDeath =
    raw.death === 'last_save' ||
    raw.death === 'respawn_shelter' ||
    raw.death === 'successor' ||
    raw.death === 'permanent'
      ? raw.death
      : defaults.death;
  const validItems =
    raw.itemsOnDeath === 'keep' ||
    raw.itemsOnDeath === 'lose_part' ||
    raw.itemsOnDeath === 'drop_on_body'
      ? raw.itemsOnDeath
      : defaults.itemsOnDeath;
  const validSaving =
    raw.saving === 'free' ||
    raw.saving === 'shelters' ||
    raw.saving === 'on_sleep' ||
    raw.saving === 'auto_single'
      ? raw.saving
      : defaults.saving;

  return {
    death: validDeath,
    itemsOnDeath: validItems,
    saving: validSaving,
  };
}

function sanitizeWorldPosition(
  raw: Partial<WorldSavePosition> | null | undefined,
  registry: ContentRegistry
): WorldSavePosition {
  const defaultZone =
    registry.zones.zones.find((z) => z.id === registry.zones.defaultZoneId) ??
    registry.zones.zones[0];

  if (!raw || typeof raw !== 'object') {
    return {
      zoneId: defaultZone.id,
      mapId: mapIdForZone(defaultZone),
      x: defaultZone.spawn.x,
      y: defaultZone.spawn.y,
      facingAngle: defaultZone.spawn.facingAngle,
      season: defaultZone.defaultSeason,
    };
  }

  // Old saves have no `mapId`: they belong to the procedural test zone.
  const mapId: SaveMapId = raw.mapId === 'zona1' ? 'zona1' : 'testes';
  const matchedZone =
    mapId === 'zona1'
      ? registry.zones.zones.find((z) => z.mapId === 'zona1') ?? defaultZone
      : registry.zones.zones.find((z) => z.id === raw.zoneId && !z.mapId) ??
        registry.zones.zones.find((z) => !z.mapId) ??
        defaultZone;
  const x =
    typeof raw.x === 'number' && Number.isFinite(raw.x)
      ? Math.max(0, Math.min(matchedZone.width, raw.x))
      : matchedZone.spawn.x;
  const y =
    typeof raw.y === 'number' && Number.isFinite(raw.y)
      ? Math.max(0, Math.min(matchedZone.height, raw.y))
      : matchedZone.spawn.y;
  const facingAngle =
    typeof raw.facingAngle === 'number' && Number.isFinite(raw.facingAngle)
      ? raw.facingAngle
      : matchedZone.spawn.facingAngle;
  const season = isTreeSeasonId(raw.season)
    ? raw.season
    : matchedZone.defaultSeason;

  return {
    zoneId: matchedZone.id,
    mapId,
    x,
    y,
    facingAngle,
    season,
  };
}

function isValidPersistedSearchStatus(
  value: unknown
): value is 'not_searchable' | 'unsearched' | 'searching' | 'paused' | 'completed' {
  return (
    value === 'not_searchable' ||
    value === 'unsearched' ||
    value === 'searching' ||
    value === 'paused' ||
    value === 'completed'
  );
}

function sanitizeWorldInteractions(
  raw: unknown
): WorldInteractionSaveState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<WorldInteractionSaveState>;
  const removedObjectIds = Array.isArray(candidate.removedObjectIds)
    ? candidate.removedObjectIds.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0
      )
    : [];

  const sanitizeContentList = (rawList: unknown) =>
    Array.isArray(rawList)
      ? rawList
          .filter(
            (c): c is Record<string, unknown> =>
              Boolean(
                c &&
                  typeof c === 'object' &&
                  typeof (c as Record<string, unknown>).instanceId === 'string' &&
                  ((c as Record<string, unknown>).instanceId as string).length > 0 &&
                  typeof (c as Record<string, unknown>).itemId === 'string' &&
                  ((c as Record<string, unknown>).itemId as string).length > 0 &&
                  typeof (c as Record<string, unknown>).quantity === 'number' &&
                  Number.isFinite((c as Record<string, unknown>).quantity) &&
                  ((c as Record<string, unknown>).quantity as number) >= 1
              )
          )
          .map((c) => ({
            instanceId: c.instanceId as string,
            itemId: c.itemId as string,
            quantity: Math.floor(c.quantity as number),
            ...(typeof c.discovered === 'boolean'
              ? { discovered: c.discovered }
              : {}),
            ...(typeof c.revealTimeSec === 'number' &&
            Number.isFinite(c.revealTimeSec) &&
            c.revealTimeSec >= 0
              ? { revealTimeSec: c.revealTimeSec }
              : {}),
            ...(typeof c.itemProgressSec === 'number' &&
            Number.isFinite(c.itemProgressSec) &&
            c.itemProgressSec >= 0
              ? { itemProgressSec: c.itemProgressSec }
              : {}),
            ...(typeof c.gridX === 'number' &&
            Number.isInteger(c.gridX) &&
            c.gridX >= 0
              ? { gridX: c.gridX }
              : {}),
            ...(typeof c.gridY === 'number' &&
            Number.isInteger(c.gridY) &&
            c.gridY >= 0
              ? { gridY: c.gridY }
              : {}),
            ...(typeof c.gridRotated === 'boolean'
              ? { gridRotated: c.gridRotated }
              : {}),
          }))
      : [];

  const objects: Record<string, InteractiveObjectPersistenceRecord> = {};
  if (candidate.objects && typeof candidate.objects === 'object') {
    for (const [id, entry] of Object.entries(candidate.objects)) {
      if (!id || !entry || typeof entry !== 'object') continue;
      const rec = entry as Partial<InteractiveObjectPersistenceRecord>;
      const contents = sanitizeContentList(rec.contents);
      const searchStatus = isValidPersistedSearchStatus(rec.searchStatus)
        ? rec.searchStatus === 'searching'
          ? 'paused'
          : rec.searchStatus
        : undefined;
      const searchProgressSec =
        typeof rec.searchProgressSec === 'number' &&
        Number.isFinite(rec.searchProgressSec) &&
        rec.searchProgressSec >= 0
          ? rec.searchProgressSec
          : undefined;
      const searchTotalSec =
        typeof rec.searchTotalSec === 'number' &&
        Number.isFinite(rec.searchTotalSec) &&
        rec.searchTotalSec > 0
          ? rec.searchTotalSec
          : undefined;
      const activeSearchInstanceId =
        typeof rec.activeSearchInstanceId === 'string' &&
        rec.activeSearchInstanceId.trim().length > 0
          ? rec.activeSearchInstanceId
          : undefined;
      objects[id] = {
        open: Boolean(rec.open),
        examined: Boolean(rec.examined),
        ...(searchStatus !== undefined ? { searchStatus } : {}),
        ...(searchProgressSec !== undefined ? { searchProgressSec } : {}),
        ...(searchTotalSec !== undefined ? { searchTotalSec } : {}),
        ...(activeSearchInstanceId !== undefined
          ? { activeSearchInstanceId }
          : {}),
        contents,
      };
    }
  }

  const dynamicObjects = Array.isArray(candidate.dynamicObjects)
    ? candidate.dynamicObjects
        .filter(
          (dyn): dyn is NonNullable<WorldInteractionSaveState['dynamicObjects']>[number] =>
            Boolean(
              dyn &&
                typeof dyn === 'object' &&
                typeof dyn.id === 'string' &&
                dyn.id.trim().length > 0 &&
                typeof dyn.visualKind === 'string' &&
                typeof dyn.x === 'number' &&
                Number.isFinite(dyn.x) &&
                typeof dyn.y === 'number' &&
                Number.isFinite(dyn.y)
            )
        )
        .map((dyn) => ({
          id: dyn.id,
          visualKind: dyn.visualKind,
          x: dyn.x,
          y: dyn.y,
          angle: Number.isFinite(dyn.angle) ? dyn.angle : 0,
          contents: sanitizeContentList(dyn.contents),
        }))
        .filter((dyn) => dyn.contents.length > 0)
    : undefined;

  return {
    removedObjectIds,
    objects,
    ...(dynamicObjects && dynamicObjects.length > 0
      ? { dynamicObjects }
      : {}),
  };
}

function cloneWorldInteractions(
  state: WorldInteractionSaveState | undefined
): WorldInteractionSaveState | undefined {
  if (!state) return undefined;
  const objects: Record<string, InteractiveObjectPersistenceRecord> = {};
  for (const [id, rec] of Object.entries(state.objects)) {
    objects[id] = {
      open: rec.open,
      examined: rec.examined,
      ...(rec.searchStatus !== undefined ? { searchStatus: rec.searchStatus } : {}),
      ...(rec.searchProgressSec !== undefined
        ? { searchProgressSec: rec.searchProgressSec }
        : {}),
      ...(rec.searchTotalSec !== undefined
        ? { searchTotalSec: rec.searchTotalSec }
        : {}),
      ...(rec.activeSearchInstanceId !== undefined
        ? { activeSearchInstanceId: rec.activeSearchInstanceId }
        : {}),
      contents: rec.contents.map((c) => ({ ...c })),
    };
  }
  return {
    removedObjectIds: [...state.removedObjectIds],
    objects,
    ...(state.dynamicObjects && state.dynamicObjects.length > 0
      ? {
          dynamicObjects: state.dynamicObjects.map((d) => ({
            ...d,
            contents: d.contents.map((c) => ({ ...c })),
          })),
        }
      : {}),
  };
}

export function sanitizeGameRunSave(
  raw: unknown,
  registry?: ContentRegistry,
  locale: LocaleId = 'pt-BR'
): GameRunSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<GameRunSave>;
  const difficulty: DifficultyId = isValidDifficultyId(candidate.difficulty)
    ? candidate.difficulty
    : 'normal';
  const daysSurvived =
    typeof candidate.daysSurvived === 'number' && Number.isFinite(candidate.daysSurvived)
      ? Math.max(0, Math.floor(candidate.daysSurvived))
      : 0;
  const interactions = sanitizeWorldInteractions(candidate.interactions);
  const inventory = sanitizeInventorySaveState(candidate.inventory);

  if (!registry) {
    if (!candidate.character || !candidate.world) return null;
    return {
      version: 2,
      difficulty,
      rules: sanitizeRules(candidate.rules, difficulty),
      character: candidate.character,
      world: candidate.world,
      daysSurvived,
      ...(interactions ? { interactions } : {}),
      ...(inventory ? { inventory } : {}),
    };
  }

  return {
    version: 2,
    difficulty,
    rules: sanitizeRules(candidate.rules, difficulty),
    character: sanitizeCharacterProfile(candidate.character, registry, locale),
    world: sanitizeWorldPosition(candidate.world, registry),
    daysSurvived,
    ...(interactions ? { interactions } : {}),
    ...(inventory ? { inventory } : {}),
  };
}

export function sanitizeSaveSlots(
  raw: unknown,
  registry?: ContentRegistry,
  locale: LocaleId = 'pt-BR'
): SaveSlotRecord[] {
  const defaults = createEmptySlots();
  if (!Array.isArray(raw)) return defaults;

  return defaults.map((emptySlot, idx) => {
    const item = raw[idx];
    if (!item || typeof item !== 'object') return emptySlot;
    const candidate = item as Partial<SaveSlotRecord>;
    if (!candidate.occupied) return emptySlot;

    const runData = sanitizeGameRunSave(candidate.runData, registry, locale);
    const survivorName =
      typeof candidate.survivorName === 'string' && candidate.survivorName.trim().length > 0
        ? candidate.survivorName.trim().slice(0, 32)
        : runData?.character.survivorName ?? 'Sobrevivente';

    return {
      slotIndex: idx + 1,
      occupied: true,
      survivorName,
      difficulty: isValidDifficultyId(candidate.difficulty)
        ? candidate.difficulty
        : runData?.difficulty ?? 'normal',
      daysSurvived:
        typeof candidate.daysSurvived === 'number' && Number.isFinite(candidate.daysSurvived)
          ? Math.max(0, Math.floor(candidate.daysSurvived))
          : runData?.daysSurvived ?? 0,
      updatedAtIso: typeof candidate.updatedAtIso === 'string' ? candidate.updatedAtIso : null,
      runData,
    };
  });
}

export function loadSaveSlots(
  storage?: Pick<Storage, 'getItem'>,
  registry?: ContentRegistry,
  locale: LocaleId = 'pt-BR'
): SaveSlotRecord[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return createEmptySlots();

  try {
    const serialized = target.getItem(SAVES_STORAGE_KEY);
    if (!serialized) return createEmptySlots();
    return sanitizeSaveSlots(JSON.parse(serialized), registry, locale);
  } catch {
    return createEmptySlots();
  }
}

export function persistSaveSlots(
  slots: SaveSlotRecord[],
  storage?: Pick<Storage, 'setItem'>
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (target) {
    try {
      target.setItem(SAVES_STORAGE_KEY, JSON.stringify(slots));
    } catch {
      // Ignore storage errors cleanly
    }
  }
}

export function createInitialRunSave(
  character: CharacterProfile,
  difficulty: DifficultyId,
  rules: AdditionalRulesState,
  zone: ZoneDef
): GameRunSave {
  return {
    version: 2,
    difficulty,
    rules: { ...rules },
    character: {
      ...character,
      body: { ...character.body },
      appearance: {
        ...character.appearance,
        accessories: [...character.appearance.accessories],
        accessorySelections: { ...character.appearance.accessorySelections },
        clothingSlot: null,
      },
      traits: [...character.traits],
      flags: { ...character.flags },
    },
    world: {
      zoneId: zone.id,
      mapId: mapIdForZone(zone),
      x: zone.spawn.x,
      y: zone.spawn.y,
      facingAngle: zone.spawn.facingAngle,
      season: zone.defaultSeason,
    },
    daysSurvived: 0,
  };
}

export function saveRunToSlot(
  slots: SaveSlotRecord[],
  slotIndex: number,
  runSave: GameRunSave,
  storage?: Pick<Storage, 'setItem'>,
  nowIso: string = new Date().toISOString()
): SaveSlotRecord[] {
  const normalized = createEmptySlots().map((empty, idx) => slots[idx] ?? empty);
  const updated = normalized.map((slot) =>
    slot.slotIndex === slotIndex
      ? {
          slotIndex,
          occupied: true,
          survivorName: runSave.character.survivorName,
          difficulty: runSave.difficulty,
          daysSurvived: runSave.daysSurvived,
          updatedAtIso: nowIso,
          runData: {
            ...runSave,
            rules: { ...runSave.rules },
            character: {
              ...runSave.character,
              body: { ...runSave.character.body },
              appearance: {
                ...runSave.character.appearance,
                accessories: [...runSave.character.appearance.accessories],
                accessorySelections: { ...runSave.character.appearance.accessorySelections },
                clothingSlot: null,
              },
              traits: [...runSave.character.traits],
              flags: { ...runSave.character.flags },
            },
            world: { ...runSave.world },
            ...(runSave.interactions
              ? { interactions: cloneWorldInteractions(runSave.interactions) }
              : {}),
            ...(runSave.inventory
              ? { inventory: cloneInventorySaveState(runSave.inventory) }
              : {}),
          },
        }
      : slot
  );

  persistSaveSlots(updated, storage);
  return updated;
}

/**
 * Switches identity preset on an existing GameRunSave:
 * alters ONLY character.presetId and character.flags while preserving
 * appearance, body, traits, objective, zone, position, difficulty, and rules.
 */
export function switchSavePresetFlagsOnly(
  runSave: GameRunSave,
  nextPresetId: string,
  presetsCatalog: PresetsDataCatalog,
  traitsCatalog?: TraitsDataCatalog
): GameRunSave {
  const nextCharacter = switchCharacterPresetFlagsOnly(
    runSave.character,
    nextPresetId,
    presetsCatalog,
    traitsCatalog
  );
  if (nextCharacter === runSave.character) return runSave;

  return {
    ...runSave,
    character: nextCharacter,
  };
}

export function clearSaveSlot(
  slots: SaveSlotRecord[],
  slotIndex: number,
  storage?: Pick<Storage, 'setItem'>
): SaveSlotRecord[] {
  const updated = slots.map((slot) =>
    slot.slotIndex === slotIndex
      ? {
          slotIndex: slot.slotIndex,
          occupied: false,
          survivorName: null,
          difficulty: null,
          daysSurvived: 0,
          updatedAtIso: null,
          runData: null,
        }
      : slot
  );

  persistSaveSlots(updated, storage);
  return updated;
}
