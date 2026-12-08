import {
  ContentRegistry,
  ContentValidationError,
  ContentValidationErrorPayload,
  parseJsonSafe,
  validateAppearanceCatalog,
  validateCollisionCatalog,
  validateInteractionsCatalog,
  validateInventoryCatalog,
  validateMovementCatalog,
  validatePresetsCatalog,
  validateTerrainDensityCatalog,
  validateTerrainSpeedCatalog,
  validateTraitsCatalog,
  validateVegetationCatalog,
  validateZonesCatalog,
} from './dataValidator';
import { GameEventBus } from './events';
import { defaultBinaryFetcher, loadFixedMap, type BinaryFetcher } from './mapLoader';
import {
  validateTerrainMapCatalog,
  type FixedMapData,
} from './mapValidator';
import { parseRawBundle, resilientFetch, singleFlight } from './netFetch';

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
  interactions: 'data/interactions.json',
  inventory: 'data/inventory.json',
} as const;

export type TextFetcher = (path: string) => Promise<string>;

async function defaultBrowserFetcher(filePath: string): Promise<string> {
  const response = await resilientFetch(`/${filePath}`, { cache: 'no-store' });
  if (!response.ok) {
    throw new ContentValidationError(
      filePath,
      '(file)',
      `Failed to load data file (HTTP ${response.status}).`
    );
  }
  return response.text();
}

async function tryFetchJsonBundle(): Promise<Map<string, string> | null> {
  return singleFlight('data:_bundle.json', async () => {
    try {
      const response = await resilientFetch('/data/_bundle.json', {
        cache: 'no-store',
      });
      if (!response.ok) {
        return null;
      }
      const parsed = (await response.json()) as unknown;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as { files?: unknown }).files !== 'object' ||
        (parsed as { files?: unknown }).files === null
      ) {
        return null;
      }
      const map = new Map<string, string>();
      const rawFiles = (parsed as { files: Record<string, unknown> }).files;
      for (const [key, value] of Object.entries(rawFiles)) {
        if (typeof value === 'string') {
          map.set(key, value);
        }
      }
      return map.size > 0 ? map : null;
    } catch {
      return null;
    }
  });
}

async function tryFetchRawBundle(): Promise<Map<string, ArrayBuffer> | null> {
  return singleFlight('data:_raw_bundle.bin', async () => {
    try {
      const response = await resilientFetch('/data/_raw_bundle.bin', {
        cache: 'no-store',
      });
      if (!response.ok) {
        return null;
      }
      const buffer = await response.arrayBuffer();
      const map = parseRawBundle(buffer);
      return map.size > 0 ? map : null;
    } catch {
      return null;
    }
  });
}

export async function loadAndValidateContent(
  fetcher: TextFetcher = defaultBrowserFetcher,
  binaryFetcher?: BinaryFetcher
): Promise<ContentRegistry> {
  const useJsonBundle = fetcher === defaultBrowserFetcher;
  const useRawBundle = binaryFetcher === defaultBinaryFetcher;

  const [jsonBundle, rawBundle] = await Promise.all([
    useJsonBundle ? tryFetchJsonBundle() : Promise.resolve(null),
    useRawBundle ? tryFetchRawBundle() : Promise.resolve(null),
  ]);

  const resolvedTextFetcher: TextFetcher = jsonBundle
    ? async (file: string) => {
        const bundled = jsonBundle.get(file);
        if (bundled !== undefined) {
          return bundled;
        }
        return fetcher(file);
      }
    : fetcher;

  const resolvedBinaryFetcher: BinaryFetcher | undefined =
    binaryFetcher && rawBundle
      ? async (file: string) => {
          const bundled = rawBundle.get(file);
          if (bundled !== undefined) {
            return bundled;
          }
          return binaryFetcher(file);
        }
      : binaryFetcher;

  const loadSingle = async (file: string): Promise<unknown> => {
    const rawText = await resolvedTextFetcher(file);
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
    interactionsRaw,
    inventoryRaw,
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
    loadSingle(DATA_FILE_PATHS.interactions),
    loadSingle(DATA_FILE_PATHS.inventory),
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
  const interactions = validateInteractionsCatalog(
    interactionsRaw,
    DATA_FILE_PATHS.interactions
  );
  const inventory = validateInventoryCatalog(
    inventoryRaw,
    DATA_FILE_PATHS.inventory
  );

  const maps: Record<string, FixedMapData> = {};
  if (resolvedBinaryFetcher) {
    for (const zone of zones.zones) {
      if (!zone.mapId) continue;
      maps[zone.mapId] = await loadFixedMap(zone.mapId, {
        textFetcher: resolvedTextFetcher,
        binaryFetcher: resolvedBinaryFetcher,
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
    interactions,
    inventory,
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
