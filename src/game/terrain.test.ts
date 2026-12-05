import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_FILE_PATHS, loadAndValidateContent } from './contentLoader';
import { validateZonesCatalog } from './dataValidator';
import { generateChunk } from './terrain/chunkGenerator';
import { SpatialHash } from './terrain/spatialHash';
import { TerrainWorld } from './terrain/terrainWorld';
import { WorldSimulation } from './worldSim';

const fsTextFetcher = async (relPath: string): Promise<string> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  return fs.readFile(fullPath, 'utf-8');
};

async function loadTestZone() {
  const registry = await loadAndValidateContent(fsTextFetcher);
  const zone =
    registry.zones.zones.find((z) => z.id === 'test_zone') ??
    registry.zones.zones[0];
  assert.ok(zone.generator, 'test_zone must declare a procedural generator');
  return zone;
}

async function loadSimConfig() {
  const registry = await loadAndValidateContent(fsTextFetcher);
  return {
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
  };
}

test('zone generator validates chunk/tile geometry and every season palette', async () => {
  const raw = JSON.parse(await fsTextFetcher(DATA_FILE_PATHS.zones));

  const mismatch = structuredClone(raw);
  mismatch.zones[0].generator.chunkSize = 500;
  assert.throws(
    () => validateZonesCatalog(mismatch, DATA_FILE_PATHS.zones),
    (err: unknown) =>
      err instanceof Error &&
      'field' in err &&
      err.field === 'zones[0].generator.tileSize'
  );

  const missingSeason = structuredClone(raw);
  delete missingSeason.zones[0].generator.seasonPalettes.autumn;
  assert.throws(
    () => validateZonesCatalog(missingSeason, DATA_FILE_PATHS.zones),
    (err: unknown) =>
      err instanceof Error &&
      'field' in err &&
      String(err.field).startsWith('zones[0].generator.seasonPalettes.autumn')
  );

  const badSnow = structuredClone(raw);
  badSnow.zones[0].generator.snowCover = { winter: 1.5 };
  assert.throws(
    () => validateZonesCatalog(badSnow, DATA_FILE_PATHS.zones),
    (err: unknown) =>
      err instanceof Error &&
      'field' in err &&
      err.field === 'zones[0].generator.snowCover.winter'
  );
});

test('chunk generation is deterministic and independent of request order', async () => {
  const zone = await loadTestZone();
  const first = generateChunk(zone, 6, 7);
  const second = generateChunk(zone, 6, 7);

  assert.deepEqual(Array.from(first.materials), Array.from(second.materials));
  assert.deepEqual(Array.from(first.shades), Array.from(second.shades));
  assert.deepEqual(Array.from(first.snowMask), Array.from(second.snowMask));
  assert.deepEqual(
    first.trees.map((tree) => [tree.id, tree.x, tree.y, tree.variant]),
    second.trees.map((tree) => [tree.id, tree.x, tree.y, tree.variant])
  );
  assert.deepEqual(
    first.props.map((prop) => [prop.id, prop.sprite, prop.x, prop.y]),
    second.props.map((prop) => [prop.id, prop.sprite, prop.x, prop.y])
  );

  // Generating unrelated chunks in between must not perturb the result.
  generateChunk(zone, 0, 0);
  generateChunk(zone, 20, 3);
  const third = generateChunk(zone, 6, 7);
  assert.deepEqual(Array.from(first.materials), Array.from(third.materials));
  assert.deepEqual(
    first.trees.map((tree) => tree.id),
    third.trees.map((tree) => tree.id)
  );
});

test('generated vegetation respects density limits, spawn clearing and world bounds', async () => {
  const zone = await loadTestZone();
  const generator = zone.generator!;
  let checkedChunks = 0;
  let totalTrees = 0;
  let totalProps = 0;

  for (let cy = 0; cy < 8; cy++) {
    for (let cx = 0; cx < 8; cx++) {
      const chunk = generateChunk(zone, cx, cy);
      assert.ok(chunk.trees.length <= generator.treesPerChunk);
      assert.ok(chunk.props.length <= generator.propsPerChunk);

      for (const tree of chunk.trees) {
        assert.ok(tree.x > 0 && tree.x < zone.width);
        assert.ok(tree.y > 0 && tree.y < zone.height);
        assert.ok(tree.x >= chunk.originX - 8 && tree.x <= chunk.originX + chunk.size + 8);
        assert.ok(tree.y >= chunk.originY - 8 && tree.y <= chunk.originY + chunk.size + 8);
        assert.ok(
          Math.hypot(tree.x - zone.spawn.x, tree.y - zone.spawn.y) >=
            generator.authoredRadius,
          'generated trees must not invade the authored spawn clearing'
        );
        assert.ok(tree.canopyRadius > tree.trunkRadius);
      }

      for (const prop of chunk.props) {
        assert.ok(
          Math.hypot(prop.x - zone.spawn.x, prop.y - zone.spawn.y) >=
            generator.authoredRadius
        );
        assert.ok(prop.scale > 0);
      }

      totalTrees += chunk.trees.length;
      totalProps += chunk.props.length;
      checkedChunks++;
    }
  }

  assert.equal(checkedChunks, 64);
  assert.ok(totalTrees > 0, 'procedural forest should produce trees');
  assert.ok(totalProps > 0, 'procedural forest should produce props');
});

test('terrain world merges authored content, caches chunks and keeps seasonal layout stable', async () => {
  const zone = await loadTestZone();
  const terrain = new TerrainWorld(zone);

  assert.equal(terrain.hasGenerator, true);
  assert.equal(terrain.chunkSize, zone.generator!.chunkSize);
  assert.equal(
    terrain.totalChunks,
    Math.ceil(zone.width / terrain.chunkSize) *
      Math.ceil(zone.height / terrain.chunkSize)
  );

  const chunk = terrain.getChunkAt(zone.spawn.x, zone.spawn.y);
  assert.ok(chunk);
  assert.equal(terrain.getChunk(chunk!.cx, chunk!.cy), chunk);
  assert.equal(terrain.getStats().generatedChunks, 1);

  const authoredTree = zone.trees[0];
  const authoredProp = zone.props[0];
  const authoredChunk = terrain.getChunkAt(authoredTree.x, authoredTree.y);
  assert.ok(authoredChunk);
  assert.ok(
    authoredChunk!.trees.some((tree) => tree.id === authoredTree.id),
    'authored trees must appear alongside generated ones'
  );

  const propChunk = terrain.getChunkAt(authoredProp.x, authoredProp.y);
  assert.ok(propChunk);
  assert.ok(propChunk!.props.some((prop) => prop.id === authoredProp.id));

  // The generator layout is season-agnostic: fetching a season profile never
  // mutates chunk content or creates a different forest.
  const before = terrain.getChunk(2, 2);
  const beforeTrees = before!.trees.map((tree) => tree.id).join('|');
  for (const season of ['spring', 'summer', 'autumn', 'winter', 'winter_snow'] as const) {
    assert.ok(terrain.getSeasonProfile(season).palette.base);
  }
  const after = terrain.getChunk(2, 2);
  assert.equal(after!.trees.map((tree) => tree.id).join('|'), beforeTrees);
  assert.equal(after, before);
});

test('spatial hash deduplicates objects that span multiple cells', () => {
  const hash = new SpatialHash<string>(64);
  hash.insert(10, 10, 200, 'wide');
  hash.insert(500, 500, 10, 'far');

  const near = hash.query(40, 40, 20);
  assert.deepEqual(near, ['wide']);
  assert.equal(new Set(near).size, near.length);

  const all = hash.query(250, 250, 400);
  assert.ok(all.includes('wide'));
  assert.ok(all.includes('far'));
  assert.equal(new Set(all).size, all.length);
});

test('spawn point is clear of colliders and stays put without input', async () => {
  const zone = await loadTestZone();
  const terrain = new TerrainWorld(zone);
  const sim = new WorldSimulation(
    zone,
    undefined,
    terrain,
    await loadSimConfig()
  );
  const start = sim.getState();

  let latest = start;
  for (let i = 0; i < 120; i++) {
    latest = sim.step({
      moveX: 0,
      moveY: 0,
      aimWorldX: start.x,
      aimWorldY: start.y - 100,
      dt: 0.05,
    });
  }

  assert.ok(
    Math.hypot(latest.x - start.x, latest.y - start.y) < 0.001,
    `spawn drifts without input: ${start.x},${start.y} -> ${latest.x},${latest.y}`
  );
  // Spawn must also be outside every authored tree trunk and obstacle.
  for (const tree of zone.trees) {
    assert.ok(
      Math.hypot(tree.x - start.x, tree.y - start.y) >
        zone.playerCollisionRadius + tree.trunkRadius
    );
  }
});

test('simulation collides with generated trees through the terrain broadphase', async () => {
  const zone = await loadTestZone();
  const terrain = new TerrainWorld(zone);

  // Find a generated tree well outside the authored clearing.
  let target: { x: number; y: number; trunkRadius: number } | null = null;
  const startCx = Math.floor((zone.spawn.x + zone.generator!.authoredRadius) / terrain.chunkSize);
  const startCy = Math.floor((zone.spawn.y + zone.generator!.authoredRadius) / terrain.chunkSize);
  outer: for (let cy = startCy; cy < Math.min(terrain.chunkCountY, startCy + 6); cy++) {
    for (let cx = startCx; cx < Math.min(terrain.chunkCountX, startCx + 6); cx++) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk) continue;
      const candidate = chunk.trees.find(
        (tree) =>
          tree.id.startsWith('gen_') &&
          tree.x > zone.spawn.x + zone.playerCollisionRadius + 40 &&
          tree.y > zone.spawn.y + 40
      );
      if (candidate) {
        target = candidate;
        break outer;
      }
    }
  }
  assert.ok(target, 'expected at least one generated tree far from spawn');

  const sim = new WorldSimulation(
    zone,
    {
      x: target!.x - target!.trunkRadius - zone.playerCollisionRadius - 30,
      y: target!.y,
      facingAngle: 0,
    },
    terrain,
    await loadSimConfig()
  );

  let latest = sim.getState();
  for (let i = 0; i < 30; i++) {
    latest = sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: target!.x,
      aimWorldY: target!.y,
      dt: 0.05,
    });
  }

  const distance = Math.hypot(target!.x - latest.x, target!.y - latest.y);
  const expected = zone.playerCollisionRadius + target!.trunkRadius;
  assert.ok(
    Math.abs(distance - expected) < 0.5,
    `expected trunk clearance ${expected}, got ${distance}`
  );
});

test('terrain material blend weights transition gradually across adjacent tiles', async () => {
  const zone = await loadTestZone();
  const chunk = generateChunk(zone, 11, 11);
  const { tilesPerSide, mossWeights, soilWeights, litterWeights } = chunk;

  let maxDelta = 0;
  let nonZeroMoss = 0;
  let intermediateWeights = 0;

  for (let ty = 0; ty < tilesPerSide; ty++) {
    for (let tx = 0; tx < tilesPerSide; tx++) {
      const idx = ty * tilesPerSide + tx;
      if (mossWeights[idx] > 0) nonZeroMoss++;
      for (const arr of [mossWeights, soilWeights, litterWeights]) {
        const v = arr[idx];
        if (v > 10 && v < 245) intermediateWeights++;
        if (tx + 1 < tilesPerSide) {
          maxDelta = Math.max(maxDelta, Math.abs(arr[idx + 1] - v));
        }
        if (ty + 1 < tilesPerSide) {
          maxDelta = Math.max(maxDelta, Math.abs(arr[idx + tilesPerSide] - v));
        }
      }
    }
  }

  assert.ok(nonZeroMoss > 0, 'chunk should contain moss gradients');
  assert.ok(
    intermediateWeights > 40,
    `expected abundant intermediate feathered blend weights, got ${intermediateWeights}`
  );
  assert.ok(
    maxDelta < 120,
    `adjacent tile blend weight step too abrupt: maxDelta=${maxDelta}`
  );
});
