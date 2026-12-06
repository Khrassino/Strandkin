import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_CHARACTER_BODY } from './characterBody';
import {
  createDefaultCharacterProfile,
} from './characterProfile';
import { loadAndValidateContent } from './contentLoader';
import { ContentValidationError } from './dataValidator';
import {
  assertRawGrid,
  validateTerrainMapCatalog,
  type FixedMapData,
} from './mapValidator';
import {
  getTerrainEntry,
  isFixedMapWalkable,
  isInRavine,
  isOnRavineBridge,
  loadFixedMap,
  sampleDensity,
  sampleZona,
} from './mapLoader';
import {
  createInitialRunSave,
  sanitizeGameRunSave,
  type GameRunSave,
} from './saves';
import { DEFAULT_SETTINGS } from './settings';
import {
  generateFixedMapChunk,
  populateFixedMapVegetation,
} from './terrain/fixedMapChunkGenerator';

const fsTextFetcher = async (relPath: string): Promise<string> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  return fs.readFile(fullPath, 'utf-8');
};

const fsBinaryFetcher = async (relPath: string): Promise<ArrayBuffer> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  const buffer = await fs.readFile(fullPath);
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
};

async function loadMap(): Promise<FixedMapData> {
  const catalog = validateTerrainMapCatalog(
    JSON.parse(await fsTextFetcher('data/terrain_map.json'))
  );
  return loadFixedMap('zona1', {
    textFetcher: fsTextFetcher,
    binaryFetcher: fsBinaryFetcher,
    catalog,
  });
}

function distanceToLogSurface(
  log: { x: number; y: number; angle: number; lengthPx: number; radiusPx: number },
  x: number,
  y: number
): number {
  const halfX = Math.cos(log.angle) * (log.lengthPx / 2);
  const halfY = Math.sin(log.angle) * (log.lengthPx / 2);
  const ax = log.x - halfX;
  const ay = log.y - halfY;
  const dx = halfX * 2;
  const dy = halfY * 2;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared > 0
      ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared))
      : 0;
  return (
    Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) - log.radiusPx
  );
}

test('fixed-map high-density frontier blocks movement without a dense tree wall', async () => {
  const map = await loadMap();
  let wallPoint: [number, number] | null = null;
  for (let i = 0; i < map.densidade.length; i++) {
    if (map.densidade[i] >= map.rules.wallDensityThreshold && map.zona[i] === 1) {
      const bx = i % map.widthBlocks;
      const by = Math.floor(i / map.widthBlocks);
      wallPoint = [(bx + 0.5) * map.blockSizePx, (by + 0.5) * map.blockSizePx];
      break;
    }
  }
  assert.ok(wallPoint, 'authored map must contain a high-density boundary band');
  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone = registry.zones.zones.find((entry) => entry.id === 'zona1') ?? registry.zones.zones[0];
  const { TerrainWorld } = await import('./terrain/terrainWorld');
  const terrain = new TerrainWorld(zone, {
    vegetation: registry.vegetation,
    collision: registry.collision,
    density: registry.terrainDensity,
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
    fixedMap: map,
  });
  assert.equal(terrain.isPositionWalkable(wallPoint[0], wallPoint[1], 0), false);
});

test('loads the zona1 fixed map with four valid uint8 grids and authored decor', async () => {
  const map = await loadMap();

  assert.equal(map.id, 'zona1');
  assert.equal(map.widthBlocks, 440);
  assert.equal(map.heightBlocks, 360);
  assert.equal(map.widthPx, 70400);
  assert.equal(map.heightPx, 57600);
  assert.equal(map.terreno.byteLength, 158_400);
  assert.equal(map.altura.byteLength, 158_400);
  assert.equal(map.zona.byteLength, 158_400);
  assert.equal(map.densidade.byteLength, 158_400);
  assert.equal(map.logs.length, 139);
  assert.equal(map.ravinas.length, 2);
  assert.ok(map.ravinas.every((ravine) => ravine.bridges.length > 0));
  assert.equal(map.vehicleParts[0]?.type, 'fus');
  assert.ok(map.luggage.length > 0);
  assert.ok(map.camp.length > 0);
  assert.ok(map.catalog.entries.has(0));
  assert.ok(map.catalog.entries.has(11));
});

test('fixed map validation reports the exact file and field', async () => {
  assert.throws(
    () =>
      assertRawGrid(
        'data/maps/zona1/terreno.raw',
        'byteLength',
        new Uint8Array(12),
        440,
        360
      ),
    (error: unknown) =>
      error instanceof ContentValidationError &&
      error.file === 'data/maps/zona1/terreno.raw' &&
      error.field === 'byteLength'
  );

  const catalog = validateTerrainMapCatalog(
    JSON.parse(await fsTextFetcher('data/terrain_map.json'))
  );
  const brokenZonaText = async (relPath: string) =>
    relPath.endsWith('zona1.json') ? '{}' : fsTextFetcher(relPath);

  await assert.rejects(
    () =>
      loadFixedMap('zona1', {
        textFetcher: brokenZonaText,
        binaryFetcher: fsBinaryFetcher,
        catalog,
      }),
    (error: unknown) =>
      error instanceof ContentValidationError &&
      error.file === 'data/maps/zona1/zona1.json' &&
      error.field === 'tamanho_recorte'
  );

  const brokenObjectsText = async (relPath: string) =>
    relPath.endsWith('objects.json')
      ? '{"troncos_caidos":[{"x":1,"y":2,"a":0}]}'
      : fsTextFetcher(relPath);

  await assert.rejects(
    () =>
      loadFixedMap('zona1', {
        textFetcher: brokenObjectsText,
        binaryFetcher: fsBinaryFetcher,
        catalog,
      }),
    (error: unknown) =>
      error instanceof ContentValidationError &&
      error.file === 'data/maps/zona1/objects.json' &&
      error.field === 'troncos_caidos[0].len_m'
  );
});

test('outside the authored zone and blocked terrain ids are impassable', async () => {
  const map = await loadMap();

  let outside: [number, number] | null = null;
  for (let i = 0; i < map.zona.length; i++) {
    if (map.zona[i] !== 1) {
      const bx = i % map.widthBlocks;
      const by = Math.floor(i / map.widthBlocks);
      outside = [
        (bx + 0.5) * map.blockSizePx,
        (by + 0.5) * map.blockSizePx,
      ];
      break;
    }
  }
  assert.ok(outside, 'the map must contain cells outside zona 1');
  assert.equal(sampleZona(map, outside[0], outside[1]), 6);
  assert.equal(isFixedMapWalkable(map, outside[0], outside[1]), false);

  let blocked: [number, number] | null = null;
  for (let i = 0; i < map.terreno.length; i++) {
    const entry = getTerrainEntry(map, map.terreno[i]);
    if (map.zona[i] === 1 && entry?.blocks) {
      const bx = i % map.widthBlocks;
      const by = Math.floor(i / map.widthBlocks);
      blocked = [
        (bx + 0.5) * map.blockSizePx,
        (by + 0.5) * map.blockSizePx,
      ];
      break;
    }
  }
  assert.ok(blocked, 'the map must contain blocking terrain inside zona 1');
  assert.equal(isFixedMapWalkable(map, blocked[0], blocked[1]), false);
  assert.equal(isFixedMapWalkable(map, -1, -1), false);
});

test('ravene bands block movement while their tronco-ponte bridges stay walkable', async () => {
  const map = await loadMap();
  const ravine = map.ravinas[0];
  const first = ravine.bridges[0];
  const second = ravine.bridges[1];

  assert.equal(isInRavine(map, first.x, first.y), true);
  assert.equal(isOnRavineBridge(map, first.x, first.y), true);
  assert.equal(isFixedMapWalkable(map, first.x, first.y), true);

  // Midway between two bridges: inside the band, outside every bridge deck.
  const midX = (first.x + second.x) / 2;
  const midY = (first.y + second.y) / 2;
  assert.equal(isInRavine(map, midX, midY), true);
  assert.equal(isOnRavineBridge(map, midX, midY), false);
  assert.equal(isFixedMapWalkable(map, midX, midY), false);
});

test('spawn is free ground about 5 m from the fuselage', async () => {
  const map = await loadMap();
  const fuselage = map.vehicleParts.find((part) => part.type === 'fus');
  assert.ok(fuselage);

  assert.equal(isFixedMapWalkable(map, map.spawn.x, map.spawn.y), true);
  const distanceFromFuselage = Math.hypot(
    map.spawn.x - fuselage.x,
    map.spawn.y - fuselage.y
  );
  assert.ok(
    distanceFromFuselage >= 4.5 * 40 && distanceFromFuselage <= 5.5 * 40,
    `spawn should be ~5 m from the fuselage, got ${distanceFromFuselage} px`
  );

  for (const log of map.logs) {
    assert.ok(
      distanceToLogSurface(log, map.spawn.x, map.spawn.y) > 22,
      `spawn overlaps log ${log.id}`
    );
  }

  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone = registry.zones.zones.find((z) => z.mapId === 'zona1');
  assert.ok(zone?.generator);
  const chunk = generateFixedMapChunk(
    map,
    zone,
    Math.floor(map.spawn.x / 512),
    Math.floor(map.spawn.y / 512),
    512,
    zone.generator.tileSize
  );
  populateFixedMapVegetation(
    {
      zone,
      map,
      vegetation: registry.vegetation,
      collision: registry.collision,
      density: registry.terrainDensity,
    },
    chunk
  );
  for (const tree of chunk.trees) {
    assert.ok(
      Math.hypot(tree.x - map.spawn.x, tree.y - map.spawn.y) >
        tree.trunkRadius + zone.playerCollisionRadius,
      `spawn overlaps tree ${tree.id}`
    );
  }
});

test('density 255 wall leaves no trunk gap of 0.6 m or wider', async () => {
  const map = await loadMap();
  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone = registry.zones.zones.find((z) => z.mapId === 'zona1');
  assert.ok(zone?.generator);

  let wallChunk: [number, number] | null = null;
  for (let cy = 0; cy < Math.ceil(map.heightPx / 512) && !wallChunk; cy++) {
    for (let cx = 0; cx < Math.ceil(map.widthPx / 512); cx++) {
      if ((sampleDensity(map, cx * 512 + 256, cy * 512 + 256) ?? 0) >= 200) {
        wallChunk = [cx, cy];
        break;
      }
    }
  }
  assert.ok(wallChunk, 'the map must contain a closed 255-density wall');

  const chunk = generateFixedMapChunk(
    map,
    zone,
    wallChunk[0],
    wallChunk[1],
    512,
    zone.generator.tileSize
  );
  populateFixedMapVegetation(
    {
      zone,
      map,
      vegetation: registry.vegetation,
      collision: registry.collision,
      density: registry.terrainDensity,
    },
    chunk
  );

  const interior = chunk.trees.filter(
    (tree) =>
      tree.x > chunk.originX + 40 &&
      tree.x < chunk.originX + chunk.size - 40 &&
      tree.y > chunk.originY + 40 &&
      tree.y < chunk.originY + chunk.size - 40
  );
  assert.ok(interior.length > 20, 'the wall chunk should be densely populated');

  const maxAllowedSurfaceGap = 0.6 * 40;
  for (const tree of interior) {
    let nearestCenter = Infinity;
    let nearestTrunkRadius = 0;
    for (const other of chunk.trees) {
      if (other === tree) continue;
      const distance = Math.hypot(other.x - tree.x, other.y - tree.y);
      if (distance < nearestCenter) {
        nearestCenter = distance;
        nearestTrunkRadius = other.trunkRadius;
      }
    }
    const surfaceGap =
      nearestCenter - tree.trunkRadius - nearestTrunkRadius;
    assert.ok(
      surfaceGap < maxAllowedSurfaceGap - 1e-6,
      `gap ${surfaceGap}px at ${tree.id} must stay below ${maxAllowedSurfaceGap}px`
    );
  }
});

test('new runs default to zona1 while old saves load in the test zone', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher);
  assert.equal(registry.zones.defaultZoneId, 'zona1');
  assert.equal(DEFAULT_SETTINGS.mapId, 'zona1');

  const zona1 = registry.zones.zones.find((zone) => zone.mapId === 'zona1');
  assert.ok(zona1);
  const character = createDefaultCharacterProfile(registry, 'pt-BR', {
    ...DEFAULT_CHARACTER_BODY,
  });
  const newRun = createInitialRunSave(
    character,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  assert.equal(newRun.version, 2);
  assert.equal(newRun.world.zoneId, 'zona1');
  assert.equal(newRun.world.mapId, 'zona1');

  const legacy: GameRunSave = {
    ...newRun,
    world: {
      zoneId: 'test_zone',
      x: 6144,
      y: 6144,
      facingAngle: 1.57,
    },
  };
  const loaded = sanitizeGameRunSave(legacy, registry, 'pt-BR');
  assert.ok(loaded);
  assert.equal(loaded.version, 2);
  assert.equal(loaded.world.zoneId, 'test_zone');
  assert.equal(loaded.world.mapId, 'testes');

  const legacyWithUnknownMap = sanitizeGameRunSave(
    {
      ...legacy,
      world: { ...legacy.world, mapId: 'does_not_exist' as 'zona1' },
    },
    registry,
    'pt-BR'
  );
  assert.ok(legacyWithUnknownMap);
  assert.equal(legacyWithUnknownMap.world.mapId, 'testes');
});
