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
  getBeachCoastDistanceM,
  getTerrainEntry,
  getWaterDistanceM,
  isCanopyCircleAllowedOnFixedMap,
  isFixedMapWalkable,
  isInRavine,
  isOnRavineBridge,
  loadFixedMap,
  sampleDensity,
  sampleTerrainId,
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

test('density 255 frontier is an invisible barrier rather than a dense tree wall', async () => {
  const map = await loadMap();
  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone = registry.zones.zones.find((z) => z.mapId === 'zona1');
  assert.ok(zone?.generator);

  let wallChunk: [number, number] | null = null;
  let wallPoint: [number, number] | null = null;
  for (let cy = 0; cy < Math.ceil(map.heightPx / 512) && !wallChunk; cy++) {
    for (let cx = 0; cx < Math.ceil(map.widthPx / 512); cx++) {
      const x = cx * 512 + 256;
      const y = cy * 512 + 256;
      if ((sampleDensity(map, x, y) ?? 0) >= map.rules.wallDensityThreshold) {
        wallChunk = [cx, cy];
        wallPoint = [x, y];
        break;
      }
    }
  }
  assert.ok(wallChunk && wallPoint, 'the map must contain a high-density frontier');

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

  const treesInsideBarrier = chunk.trees.filter(
    (tree) => (sampleDensity(map, tree.x, tree.y) ?? 0) >= map.rules.wallDensityThreshold
  );
  assert.equal(treesInsideBarrier.length, 0, 'no tree trunks should be generated inside the invisible barrier');
  assert.ok(
    chunk.trees.length < 20,
    'the high-density band must no longer be filled with a dense wall of trees'
  );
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

test('zona1 civil crash site has compact burnt scar (~1500 m2), 18 parts <= 120 m, and 9 bags <= 40 m', async () => {
  const map = await loadMap();
  let burntBlocks = 0;
  for (let i = 0; i < map.terreno.length; i++) {
    if (map.terreno[i] === 11) burntBlocks++;
  }
  const burntAreaM2 = burntBlocks * map.catalog.blockSizeM * map.catalog.blockSizeM;
  assert.ok(
    burntAreaM2 >= 1200 && burntAreaM2 <= 1800,
    `burnt area should be ~1500 m2, got ${burntAreaM2} m2 (${burntBlocks} blocks)`
  );

  assert.equal(map.vehicleParts.length, 18, 'crash site should have exactly 18 aircraft parts');
  const fus = map.vehicleParts.find((p) => p.type === 'fus');
  assert.ok(fus, 'fuselage must exist');
  const impactX = (792 - 568) * map.blockSizePx;
  const impactY = (432 - 265) * map.blockSizePx;
  for (const part of map.vehicleParts) {
    const distM = Math.hypot(part.x - impactX, part.y - impactY) / 40;
    assert.ok(
      distM <= 120,
      `aircraft part ${part.type} is ${distM.toFixed(1)} m from impact (> 120 m)`
    );
  }

  assert.equal(map.luggage.length, 9, 'crash site should have 9 luggage pieces');
  for (const bag of map.luggage) {
    const distM = Math.hypot(bag.x - fus.x, bag.y - fus.y) / 40;
    assert.ok(
      distM <= 40,
      `luggage ${bag.type} is ${distM.toFixed(1)} m from fuselage (> 40 m)`
    );
  }
});

test('zona1 vegetation honors hostsTrees, water/beach clearances, ascending canopy draw order, and packing density', async () => {
  const map = await loadMap();
  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone = registry.zones.zones.find((z) => z.mapId === 'zona1');
  assert.ok(zone?.generator);

  // Check hostsTrees flags in terrain_map.json
  for (const id of [0, 1, 2, 3, 4]) {
    assert.equal(map.catalog.entries.get(id)?.hostsTrees, false, `terrain ${id} must have hostsTrees=false`);
  }
  for (const id of [5, 6, 7, 8, 9, 10, 11]) {
    assert.equal(map.catalog.entries.get(id)?.hostsTrees, true, `terrain ${id} must have hostsTrees=true`);
  }

  // Sample interior chunks covering taiga fechada (8), floresta mista (7), water shores, and beach
  const { TerrainWorld } = await import('./terrain/terrainWorld');
  const terrain = new TerrainWorld(zone, {
    vegetation: registry.vegetation,
    collision: registry.collision,
    density: registry.terrainDensity,
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
    fixedMap: map,
  });

  // Collect statistics across sampled chunks (taiga fechada 8, floresta mista 7, campo 6)
  let checkedTrees = 0;
  let maxOverlapViolation = 0;
  let taigaAreaPx2 = 0;
  let taigaCanopyAreaPx2 = 0;
  let taigaChunkCount = 0;
  let taigaVoidChunks = 0;
  let mistaAreaPx2 = 0;
  let mistaCanopyAreaPx2 = 0;
  let campoAreaPx2 = 0;
  let campoCanopyAreaPx2 = 0;

  // Find candidate interior chunks for each biome + shoreline/beach chunks
  const step = 4;
  for (let cy = 4; cy < Math.floor(map.heightPx / 512) - 4; cy += step) {
    for (let cx = 4; cx < Math.floor(map.widthPx / 512) - 4; cx += step) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk || !chunk.terrainIds) continue;

      // Verify ascending diameter order among trees (small under large)
      const trees = chunk.trees.filter((t) => t.kind === 'tree');
      for (let i = 1; i < trees.length; i++) {
        const prevD = trees[i - 1].canopyDiameter ?? trees[i - 1].canopyRadius * 2;
        const currD = trees[i].canopyDiameter ?? trees[i].canopyRadius * 2;
        assert.ok(
          currD + 1e-6 >= prevD,
          `chunk (${cx},${cy}) draws smaller canopy (${currD.toFixed(1)}) after larger (${prevD.toFixed(1)})`
        );
      }

      // Check habitat & exclusion rules on every tree in sampled chunk
      for (const tree of trees) {
        checkedTrees++;
        const tid = sampleTerrainId(map, tree.x, tree.y);
        assert.ok(tid !== null && map.catalog.entries.get(tid)?.hostsTrees === true, `tree on disallowed terrain ${tid}`);
        assert.equal(isCanopyCircleAllowedOnFixedMap(map, tree.x, tree.y, tree.canopyRadius), true);
        assert.ok(getWaterDistanceM(map, tree.x, tree.y) >= 3, 'tree within 3 m of water');
        assert.ok(getBeachCoastDistanceM(map, tree.x, tree.y) >= 5, 'tree within 5 m of beach');
        if (tid === 6 && terrain.isTreeActive(tree, 1)) {
          campoCanopyAreaPx2 += Math.PI * tree.canopyRadius * tree.canopyRadius;
        }
      }

      // Accumulate campo (6) area across sampled tiles
      const tileArea = chunk.tileSize * chunk.tileSize;
      for (let i = 0; i < chunk.terrainIds.length; i++) {
        if (chunk.terrainIds[i] === 6) {
          campoAreaPx2 += tileArea;
        }
      }

      // Check shrub exclusions
      for (const shrub of chunk.trees.filter((t) => t.kind === 'bush')) {
        const tid = sampleTerrainId(map, shrub.x, shrub.y);
        assert.ok(tid !== null && map.catalog.entries.get(tid)?.hostsTrees === true, `shrub on disallowed terrain ${tid}`);
        assert.ok(getWaterDistanceM(map, shrub.x, shrub.y) >= 3, 'shrub within 3 m of water');
        assert.ok(getBeachCoastDistanceM(map, shrub.x, shrub.y) >= 5, 'shrub within 5 m of beach');
      }

      // Check pairwise canopy distance floor 0.85*(r1+r2)
      for (let i = 0; i < trees.length; i++) {
        for (let j = i + 1; j < trees.length; j++) {
          const dist = Math.hypot(trees[i].x - trees[j].x, trees[i].y - trees[j].y);
          const floor = 0.85 * (trees[i].canopyRadius + trees[j].canopyRadius);
          if (dist + 1e-6 < floor) {
            maxOverlapViolation = Math.max(maxOverlapViolation, floor - dist);
          }
        }
      }

      // Measure packing on homogeneous interior chunks (all tiles share terrain id, away from walls/clearings/spawn)
      const firstTid = chunk.terrainIds[0];
      let uniform = true;
      for (let k = 1; k < chunk.terrainIds.length; k++) {
        if (chunk.terrainIds[k] !== firstTid) {
          uniform = false;
          break;
        }
      }
      if (!uniform) continue;
      const cxM = chunk.originX + chunk.size / 2;
      const cyM = chunk.originY + chunk.size / 2;
      if (sampleZona(map, cxM, cyM) !== 1) continue;
      if ((sampleDensity(map, cxM, cyM) ?? 100) < 95 || (sampleDensity(map, cxM, cyM) ?? 100) >= 150) continue;
      if (Math.hypot(cxM - zone.spawn.x, cyM - zone.spawn.y) < (zone.generator.authoredRadius + 300)) continue;
      if (getWaterDistanceM(map, cxM, cyM) < 25 || getBeachCoastDistanceM(map, cxM, cyM) < 35) continue;

      const trees1x = trees.filter((t) => terrain.isTreeActive(t, 1));
      const canopySum = trees1x.reduce((acc, t) => acc + Math.PI * t.canopyRadius * t.canopyRadius, 0);
      const chunkArea = chunk.size * chunk.size;
      if (firstTid === 8) {
        taigaAreaPx2 += chunkArea;
        taigaCanopyAreaPx2 += canopySum;
        taigaChunkCount++;
        if (trees1x.length === 0) taigaVoidChunks++;
      } else if (firstTid === 7) {
        mistaAreaPx2 += chunkArea;
        mistaCanopyAreaPx2 += canopySum;
      }
    }
  }

  assert.ok(checkedTrees > 200, `expected >200 sampled Zona 1 trees, got ${checkedTrees}`);
  assert.equal(maxOverlapViolation, 0, `found canopy pair below 0.85*(r1+r2) floor by ${maxOverlapViolation.toFixed(2)} px`);
  assert.equal(taigaVoidChunks, 0, 'contiguous interior taiga fechada must not contain 12.8x12.8 m empty canopy voids');

  if (taigaChunkCount > 0) {
    const taigaPacking = taigaCanopyAreaPx2 / taigaAreaPx2;
    console.log(
      `Zona 1 packing (1x): taiga=${(taigaPacking * 100).toFixed(1)}% (${taigaChunkCount} chunks)` +
        (mistaAreaPx2 > 0 ? `, mista=${((mistaCanopyAreaPx2 / mistaAreaPx2) * 100).toFixed(1)}%` : '') +
        (campoAreaPx2 > 0 ? `, campo=${((campoCanopyAreaPx2 / campoAreaPx2) * 100).toFixed(2)}%` : '')
    );
    assert.ok(
      taigaPacking >= 0.51 && taigaPacking <= 0.69,
      `taiga fechada packing expected around ~60% (±15%), got ${(taigaPacking * 100).toFixed(1)}%`
    );
    if (mistaAreaPx2 > 0) {
      assert.ok(mistaCanopyAreaPx2 / mistaAreaPx2 < taigaPacking, 'floresta mista should be less dense than taiga fechada');
    }
    if (campoAreaPx2 > 0) {
      assert.ok(campoCanopyAreaPx2 / campoAreaPx2 < 0.08, 'campo should have sparse isolated trees');
    }
  }
});
