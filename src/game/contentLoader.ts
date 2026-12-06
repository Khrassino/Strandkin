import {
  ContentRegistry,
  ContentValidationError,
  ContentValidationErrorPayload,
  parseJsonSafe,
  validateAppearanceCatalog,
  validateCollisionCatalog,
  validateMovementCatalog,
  validatePresetsCatalog,
  validateTerrainDensityCatalog,
  validateTerrainSpeedCatalog,
  validateTraitsCatalog,
  validateVegetationCatalog,
  validateZonesCatalog,
} from './dataValidator';
import { GameEventBus } from './events';
import { loadFixedMap, type BinaryFetcher } from './mapLoader';
import {
  validateTerrainMapCatalog,
  type FixedMapData,
} from './mapValidator';

export const DATA_FILE_PATHS = {
  appearance: 'data/appearance.json',
  traits: 'data/traits.json',
  presets: 'data/presets.json',
  zones: 'data/zones.json',
  vegetation: 'data/vegetation.json',
  collision: 'data/collision.json',
  terrainDensity: 'data/terrain_density.json',
  movement: 'data/movement.json',
  terrainSpeed: 'data/terrain_speed.json',
  terrainMap: 'data/terrain_map.json',
} as const;

export type TextFetcher = (path: string) => Promise<string>;

async function defaultBrowserFetcher(filePath: string): Promise<string> {
  const response = await fetch(`/${filePath}`, { cache: 'no-store' });
  if (!response.ok) {
    throw new ContentValidationError(
      filePath,
      '(file)',
      `Failed to load data file (HTTP ${response.status}).`
    );
  }
  return response.text();
}

export async function loadAndValidateContent(
  fetcher: TextFetcher = defaultBrowserFetcher,
  binaryFetcher?: BinaryFetcher
): Promise<ContentRegistry> {
  const loadSingle = async (file: string): Promise<unknown> => {
    const rawText = await fetcher(file);
    return parseJsonSafe(file, rawText);
  };

  const [
    appearanceRaw,
    traitsRaw,
    presetsRaw,
    zonesRaw,
    vegetationRaw,
    collisionRaw,
    terrainDensityRaw,
    movementRaw,
    terrainSpeedRaw,
    terrainMapRaw,
  ] = await Promise.all([
    loadSingle(DATA_FILE_PATHS.appearance),
    loadSingle(DATA_FILE_PATHS.traits),
    loadSingle(DATA_FILE_PATHS.presets),
    loadSingle(DATA_FILE_PATHS.zones),
    loadSingle(DATA_FILE_PATHS.vegetation),
    loadSingle(DATA_FILE_PATHS.collision),
    loadSingle(DATA_FILE_PATHS.terrainDensity),
    loadSingle(DATA_FILE_PATHS.movement),
    loadSingle(DATA_FILE_PATHS.terrainSpeed),
    loadSingle(DATA_FILE_PATHS.terrainMap),
  ]);

  const appearance = validateAppearanceCatalog(appearanceRaw, DATA_FILE_PATHS.appearance);
  const traits = validateTraitsCatalog(traitsRaw, DATA_FILE_PATHS.traits);
  const presets = validatePresetsCatalog(presetsRaw, DATA_FILE_PATHS.presets);
  const zones = validateZonesCatalog(zonesRaw, DATA_FILE_PATHS.zones);
  const vegetation = validateVegetationCatalog(
    vegetationRaw,
    DATA_FILE_PATHS.vegetation
  );
  const collision = validateCollisionCatalog(collisionRaw, DATA_FILE_PATHS.collision);
  const terrainDensity = validateTerrainDensityCatalog(
    terrainDensityRaw,
    DATA_FILE_PATHS.terrainDensity
  );
  const movement = validateMovementCatalog(
    movementRaw,
    DATA_FILE_PATHS.movement
  );
  const terrainSpeed = validateTerrainSpeedCatalog(
    terrainSpeedRaw,
    DATA_FILE_PATHS.terrainSpeed
  );
  const terrainMap = validateTerrainMapCatalog(
    terrainMapRaw,
    DATA_FILE_PATHS.terrainMap
  );

  const maps: Record<string, FixedMapData> = {};
  if (binaryFetcher) {
    for (const zone of zones.zones) {
      if (!zone.mapId) continue;
      maps[zone.mapId] = await loadFixedMap(zone.mapId, {
        textFetcher: fetcher,
        binaryFetcher,
        catalog: terrainMap,
      });
    }
  }

  return {
    appearance,
    traits,
    presets,
    zones,
    vegetation,
    collision,
    terrainDensity,
    movement,
    terrainSpeed,
    terrainMap,
    maps,
  };
}

export async function bootstrapContentWithEvents(
  bus: GameEventBus,
  fetcher?: TextFetcher,
  binaryFetcher?: BinaryFetcher
): Promise<ContentRegistry> {
  try {
    const registry = await loadAndValidateContent(fetcher, binaryFetcher);
    bus.emit('content:loaded', { registry });
    return registry;
  } catch (err) {
    const payload: ContentValidationErrorPayload =
      err instanceof ContentValidationError
        ? err.toPayload()
        : {
            file: 'data/*',
            field: '(unknown)',
            message: err instanceof Error ? err.message : 'Unexpected content loading error.',
          };
    bus.emit('content:error', payload);
    throw err;
  }
}
