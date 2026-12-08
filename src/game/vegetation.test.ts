import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_FILE_PATHS, loadAndValidateContent } from './contentLoader';
import {
  TREE_SNOW_COVERS,
  type ContentRegistry,
  type TreeSnowCover,
  type ZoneDef,
  type ZoneTreeDef,
} from './dataValidator';
import {
  DEFAULT_DEBUG_LAYER_VISIBILITY,
  type DebugLayerVisibility,
} from './events';
import {
  PROP_SPRITE_IDS,
  getPropDebugCategory,
  type PropDebugCategory,
} from './propSprites';
import { TerrainWorld, type TerrainCatalogs } from './terrain/terrainWorld';
import { resolveTreeSnowCover } from './treeRenderer';
import { minCanopyPairDistancePx } from './vegetation/vegetationGenerator';
import { WorldSimulation } from './worldSim';

const fsTextFetcher = async (relPath: string): Promise<string> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  return fs.readFile(fullPath, 'utf-8');
};

let registryPromise: Promise<ContentRegistry> | null = null;
function getRegistry(): Promise<ContentRegistry> {
  if (!registryPromise) {
    registryPromise = loadAndValidateContent(fsTextFetcher);
  }
  return registryPromise;
}

async function loadFixtures(): Promise<{
  registry: ContentRegistry;
  zone: ZoneDef;
  catalogs: TerrainCatalogs;
}> {
  const registry = await getRegistry();
  const zone =
    registry.zones.zones.find((z) => z.id === 'test_zone') ??
    registry.zones.zones[0];
  assert.ok(zone.generator, 'test_zone must have a generator');
  return {
    registry,
    zone,
    catalogs: {
      vegetation: registry.vegetation,
      collision: registry.collision,
      density: registry.terrainDensity,
      movement: registry.movement,
      terrainSpeed: registry.terrainSpeed,
    },
  };
}

function isGenerated(tree: ZoneTreeDef): boolean {
  return tree.source === 'generated';
}

test('vegetation data drives 1 m = 40 px scale, trunk size and canopy range', async () => {
  const { registry, zone, catalogs } = await loadFixtures();
  const { vegetation } = registry;
  assert.equal(vegetation.scale.pixelsPerMeter, 40);
  assert.equal(vegetation.tree.trunkRadiusM, 0.2);
  assert.equal(vegetation.tree.trunkRadiusM * 40, 8);
  assert.equal(vegetation.tree.canopyDiameterM.min, 3);
  assert.equal(vegetation.tree.canopyDiameterM.max, 8);

  const terrain = new TerrainWorld(zone, catalogs);
  const chunk = terrain.getChunk(10, 10);
  assert.ok(chunk);
  const generated = chunk.trees.filter(
    (tree) => isGenerated(tree) && tree.kind === 'tree'
  );
  assert.ok(generated.length > 0, 'chunk should contain generated trees');
  for (const tree of generated) {
    assert.equal(tree.trunkRadius, 8);
    assert.ok(tree.canopyRadius >= 60 && tree.canopyRadius <= 160);
    assert.ok(
      tree.canopyRadius > tree.trunkRadius,
      'canopy is visual-only and much larger than the trunk'
    );
  }
});

test('generated layout is deterministic and identical across all five seasons', async () => {
  const { zone, catalogs } = await loadFixtures();
  const first = new TerrainWorld(zone, catalogs);
  const second = new TerrainWorld(zone, catalogs);

  const signatures: string[] = [];
  for (const season of ['spring', 'summer', 'autumn', 'winter', 'winter_snow'] as const) {
    // Season only changes the palette profile; it must never regenerate or
    // move the vegetation.
    first.getSeasonProfile(season);
    const chunk = first.getChunk(8, 9);
    assert.ok(chunk);
    signatures.push(
      chunk.trees
        .filter(isGenerated)
        .map((tree) => `${tree.id}:${tree.x}:${tree.y}:${tree.trunkRadius}`)
        .join('|')
    );
  }

  assert.equal(new Set(signatures).size, 1, 'all seasons must share one layout');

  const a = first.getChunk(8, 9);
  const b = second.getChunk(8, 9);
  assert.deepEqual(
    a!.trees.filter(isGenerated).map((tree) => tree.id),
    b!.trees.filter(isGenerated).map((tree) => tree.id)
  );
});

test('density multiplier nests generated trees and increases count monotonically', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);
  const { min, max } = catalogs.density.multiplier;

  const sampleTrees = (multiplier: number): ZoneTreeDef[] => {
    const trees: ZoneTreeDef[] = [];
    for (let cy = 9; cy < 13; cy++) {
      for (let cx = 9; cx < 13; cx++) {
        const chunk = terrain.getChunk(cx, cy);
        if (!chunk) continue;
        for (const tree of chunk.trees) {
          if (!isGenerated(tree)) continue;
          if (terrain.isTreeActive(tree, multiplier)) trees.push(tree);
        }
      }
    }
    return trees;
  };

  const low = sampleTrees(min);
  const one = sampleTrees(1);
  const midHigh = sampleTrees(Math.min(max, 1.25));
  const high = sampleTrees(max);

  assert.ok(low.length <= one.length);
  assert.ok(one.length <= midHigh.length);
  assert.ok(midHigh.length <= high.length);
  assert.ok(high.length > one.length, `${max}x should contain more trees than 1x`);
  assert.ok(one.length > 0, '1x should produce a visible forest');

  for (const tree of low) {
    assert.ok(
      one.some((entry) => entry.id === tree.id),
      `0.5x tree ${tree.id} must remain active at 1x`
    );
  }
});

test('canopy occupancy limits close crowns at high density and honors 0.85*(r1+r2) floor', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);
  const maxMult = catalogs.density.multiplier.max;
  const trees: ZoneTreeDef[] = [];
  for (let cy = 8; cy < 13; cy++) {
    for (let cx = 8; cx < 13; cx++) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk) continue;
      for (const tree of chunk.trees) {
        if (isGenerated(tree) && tree.kind === 'tree' && terrain.isTreeActive(tree, maxMult)) {
          trees.push(tree);
        }
      }
    }
  }
  const cellSize = 320;
  const buckets = new Map<string, ZoneTreeDef[]>();
  const key = (x: number, y: number) => `${x},${y}`;
  for (const tree of trees) {
    const bucketKey = key(Math.floor(tree.x / cellSize), Math.floor(tree.y / cellSize));
    const bucket = buckets.get(bucketKey);
    if (bucket) bucket.push(tree);
    else buckets.set(bucketKey, [tree]);
  }
  const ppm = catalogs.vegetation.scale.pixelsPerMeter;
  const spacingFactor = catalogs.vegetation.tree.canopySpacingFactor ?? 0.9;
  const smallUnderLarge = catalogs.vegetation.tree.smallUnderLargeOverlapFactor ?? 0.35;
  const largeMinM = catalogs.vegetation.tree.largeMinDiameterM ?? 6;
  const smallMaxM = catalogs.vegetation.tree.smallMaxDiameterM ?? 5;
  let checked = 0;
  for (const tree of trees) {
    const gx = Math.floor(tree.x / cellSize);
    const gy = Math.floor(tree.y / cellSize);
    for (let oy = gy - 1; oy <= gy + 1; oy++) {
      for (let ox = gx - 1; ox <= gx + 1; ox++) {
        for (const other of buckets.get(key(ox, oy)) ?? []) {
          if (other.id <= tree.id) continue;
          const sizeA = tree.canopyDiameter ?? tree.canopyRadius * 2;
          const sizeB = other.canopyDiameter ?? other.canopyRadius * 2;
          const required = minCanopyPairDistancePx(
            tree.canopyRadius,
            other.canopyRadius,
            ppm,
            spacingFactor,
            smallUnderLarge,
            largeMinM,
            smallMaxM
          );
          const hardFloor = 0.85 * (tree.canopyRadius + other.canopyRadius);
          const distance = Math.hypot(tree.x - other.x, tree.y - other.y);
          assert.ok(
            distance >= required - 1e-6 && distance >= hardFloor - 1e-6,
            `crowns too close: ${tree.id} (${(sizeA / ppm).toFixed(2)} m) vs ${other.id} (${(sizeB / ppm).toFixed(2)} m), distance ${(distance / ppm).toFixed(2)} m, required ${(required / ppm).toFixed(2)} m`
          );
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 0, 'high-density sample must contain neighboring trees');
});

test('generator never creates trunk gaps between 0 and 0.6 m', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);
  const minGapPx =
    catalogs.collision.gaps.generationMinM *
    catalogs.vegetation.scale.pixelsPerMeter;

  const trees: ZoneTreeDef[] = [];
  for (let cy = 8; cy < 13; cy++) {
    for (let cx = 8; cx < 13; cx++) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk) continue;
      for (const tree of chunk.trees) {
        if (isGenerated(tree) && tree.trunkRadius > 0) trees.push(tree);
      }
    }
  }
  assert.ok(trees.length > 50, 'spacing sample should be large enough');

  const cellSize = 320;
  const grid = new Map<string, ZoneTreeDef[]>();
  const key = (x: number, y: number) => `${x},${y}`;
  for (const tree of trees) {
    const gx = Math.floor(tree.x / cellSize);
    const gy = Math.floor(tree.y / cellSize);
    const k = key(gx, gy);
    const bucket = grid.get(k);
    if (bucket) bucket.push(tree);
    else grid.set(k, [tree]);
  }

  let pairsChecked = 0;
  for (const tree of trees) {
    const gx = Math.floor(tree.x / cellSize);
    const gy = Math.floor(tree.y / cellSize);
    for (let oy = gy - 1; oy <= gy + 1; oy++) {
      for (let ox = gx - 1; ox <= gx + 1; ox++) {
        const bucket = grid.get(key(ox, oy));
        if (!bucket) continue;
        for (const other of bucket) {
          if (other.id <= tree.id) continue;
          const gap =
            Math.hypot(other.x - tree.x, other.y - tree.y) -
            other.trunkRadius -
            tree.trunkRadius;
          pairsChecked++;
          assert.ok(
            gap >= minGapPx - 1e-6 || gap <= 0,
            `trunk gap ${(gap / 40).toFixed(2)} m between ${tree.id} and ${other.id} is inside the forbidden 0-0.6 m band`
          );
        }
      }
    }
  }
  assert.ok(pairsChecked > 0);
});

test('0.1 m flood-fill reports reachable area per density multiplier', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);
  const { min, max } = catalogs.density.multiplier;

  const multipliers: number[] = [];
  for (let m = min; m <= max + 1e-9; m += 0.5) {
    multipliers.push(Math.round(m * 10) / 10);
  }

  const report: Array<{ multiplier: number; reachable: number }> = [];
  for (const multiplier of multipliers) {
    const result = terrain.computePathMap(multiplier);
    report.push({
      multiplier,
      reachable: Math.round(result.percentageOfWalkable * 10) / 10,
    });
  }

  console.log(
    'reachability (0.1 m grid, 0.55 m body): ' +
      report
        .map((entry) => `${entry.multiplier}x=${entry.reachable}%`)
        .join(' · ')
  );

  const atOne = report.find((entry) => entry.multiplier === 1);
  assert.ok(atOne, 'report must include the 1x multiplier');
  assert.ok(
    atOne!.reachable > 90,
    `1x reachability must stay above 90%, got ${atOne!.reachable}%`
  );

  for (let i = 1; i < report.length; i++) {
    assert.ok(
      report[i].reachable <= report[i - 1].reachable + 0.5,
      'reachable area must not grow when density increases'
    );
  }
});

function pairZone(zone: ZoneDef, trees: ZoneTreeDef[]): ZoneDef {
  return {
    ...zone,
    trees,
    props: [],
    obstacles: [],
    generator: undefined,
  };
}

function pairTree(
  id: string,
  x: number,
  y: number,
  exception = false
): ZoneTreeDef {
  return {
    id,
    variant: 'sage_conifer',
    x,
    y,
    trunkRadius: 8,
    canopyRadius: 60,
    seed: 1,
    rotation: 0,
    winterBare: false,
    kind: 'tree',
    blocksMovement: true,
    ...(exception ? { exception: true } : {}),
  };
}

function makePair(zone: ZoneDef, gapM: number, exception = false): ZoneDef {
  const centerDistance = gapM * 40 + 16;
  return pairZone(zone, [
    pairTree('pair_n', 200, 200 - centerDistance / 2, exception),
    pairTree('pair_s', 200, 200 + centerDistance / 2, exception),
  ]);
}

function walkEast(zone: ZoneDef, catalogs: TerrainCatalogs): {
  startX: number;
  endX: number;
  endY: number;
  speed: number;
  crossedGap: boolean;
} {
  const terrain = new TerrainWorld(zone, catalogs);
  const startX = 120;
  const y = 200;
  const speed = terrain.getVegetationSpeedMultiplier(200, y);
  const sim = new WorldSimulation(zone, { x: startX, y, facingAngle: 0 }, terrain);
  let state = sim.getState();
  let crossedGap = false;
  for (let i = 0; i < 200; i++) {
    state = sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 400,
      aimWorldY: y,
      dt: 0.05,
    });
    if (state.x > 220 && Math.abs(state.y - y) < 15) {
      crossedGap = true;
    }
  }
  return { startX, endX: state.x, endY: state.y, speed, crossedGap };
}

test('JSON gap thresholds produce normal, difficult and blocked passages', async () => {
  const { zone, catalogs } = await loadFixtures();

  const normal = walkEast(makePair(zone, 1.0), catalogs);
  assert.equal(normal.speed, 1, '1.0 m gap must move at full speed');
  assert.ok(
    normal.crossedGap,
    `1.0 m gap should be passable, ended at ${normal.endX},${normal.endY}`
  );

  const difficult = walkEast(makePair(zone, 0.7), catalogs);
  assert.equal(
    difficult.speed,
    catalogs.collision.gaps.difficultSpeedMultiplier,
    '0.7 m gap must halve movement speed'
  );
  assert.ok(
    difficult.crossedGap,
    `0.7 m gap should remain passable, ended at ${difficult.endX},${difficult.endY}`
  );

  const blocked = walkEast(makePair(zone, 0.5, true), catalogs);
  assert.equal(
    blocked.crossedGap,
    false,
    `0.5 m gap must block the player, but it crossed at ${blocked.endX},${blocked.endY}`
  );
});

test('changing trunk radius and lattice spacing in JSON changes generation and collision', async () => {
  const { registry, zone, catalogs } = await loadFixtures();

  const thickVegetation = structuredClone(registry.vegetation);
  thickVegetation.tree.trunkRadiusM = 0.5;
  thickVegetation.tree.lattice.spacingM = 3;
  const thickCatalogs: TerrainCatalogs = {
    ...catalogs,
    vegetation: thickVegetation,
  };

  const baseline = new TerrainWorld(zone, catalogs);
  const thick = new TerrainWorld(zone, thickCatalogs);

  let baseCount = 0;
  let thickCount = 0;
  let thickTrunk = 0;
  for (let cy = 6; cy < 14; cy++) {
    for (let cx = 6; cx < 14; cx++) {
      const baseTrees = baseline
        .getChunk(cx, cy)!
        .trees.filter((t) => isGenerated(t) && t.kind === 'tree');
      const thickTrees = thick
        .getChunk(cx, cy)!
        .trees.filter((t) => isGenerated(t) && t.kind === 'tree');
      baseCount += baseTrees.length;
      thickCount += thickTrees.length;
      if (thickTrees.length > 0) thickTrunk = thickTrees[0].trunkRadius;
    }
  }
  assert.ok(baseCount > 0 && thickCount > 0);
  assert.equal(thickTrunk, 20, 'JSON trunkRadiusM 0.5 must generate 20 px trunks');
  assert.ok(
    thickCount <= baseCount,
    `larger lattice spacing must reduce tree count (${thickCount} vs ${baseCount})`
  );

  const clearanceFor = (trunkRadius: number): number => {
    const tree: ZoneTreeDef = {
      ...pairTree('single', 200, 200),
      trunkRadius,
    };
    const singleZone = pairZone(zone, [tree]);
    const terrain = new TerrainWorld(singleZone, catalogs);
    const sim = new WorldSimulation(
      singleZone,
      { x: 120, y: 200, facingAngle: 0 },
      terrain
    );
    let state = sim.getState();
    for (let i = 0; i < 200; i++) {
      state = sim.step({
        moveX: 1,
        moveY: 0,
        aimWorldX: 400,
        aimWorldY: 200,
        dt: 0.05,
      });
    }
    return Math.hypot(state.x - 200, state.y - 200);
  };

  const thinClearance = clearanceFor(8);
  const thickClearance = clearanceFor(20);
  const passageRadius =
    catalogs.collision.player.passageRadiusM *
    catalogs.vegetation.scale.pixelsPerMeter;

  assert.ok(
    Math.abs(thinClearance - (passageRadius + 8)) < 2,
    `8 px trunk should stop at ${passageRadius + 8} px, got ${thinClearance}`
  );
  assert.ok(
    Math.abs(thickClearance - (passageRadius + 20)) < 2,
    `20 px trunk should stop at ${passageRadius + 20} px, got ${thickClearance}`
  );
});

test('authored passage fixtures flag the sub-0.6 m exception', async () => {
  const { zone } = await loadFixtures();
  const blocked = zone.trees.filter((tree) =>
    tree.id.startsWith('passage_blocked_')
  );
  assert.equal(blocked.length, 2);
  for (const tree of blocked) {
    assert.equal(tree.exception, true);
  }
  const normal = zone.trees.filter((tree) => tree.id.startsWith('passage_normal_'));
  const difficult = zone.trees.filter((tree) =>
    tree.id.startsWith('passage_difficult_')
  );
  assert.equal(normal.length, 2);
  assert.equal(difficult.length, 2);
  for (const tree of [...normal, ...difficult]) {
    assert.notEqual(tree.exception, true);
  }
});

test('0.7 m difficult passage triggers sideways orientation and halves speed', async () => {
  const { zone, catalogs } = await loadFixtures();

  const difficultZone = makePair(zone, 0.7);
  const terrain = new TerrainWorld(difficultZone, catalogs);
  const sim = new WorldSimulation(
    difficultZone,
    { x: 165, y: 200, facingAngle: 0 },
    terrain
  );

  let sawSqueeze = false;
  let squeezeAngle: number | null = null;
  let speedWhileSqueezing = 1;
  for (let i = 0; i < 40; i++) {
    const state = sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 400,
      aimWorldY: 200,
      dt: 0.05,
    });
    if (state.squeezing) {
      sawSqueeze = true;
      squeezeAngle = state.sidewaysAngle;
      speedWhileSqueezing = state.speedMultiplier;
    }
  }

  assert.equal(sawSqueeze, true, 'must enter squeezing state inside 0.7 m corridor');
  assert.equal(speedWhileSqueezing, 0.5);
  assert.ok(squeezeAngle !== null);
  assert.ok(
    Math.abs(Math.abs(squeezeAngle!) - Math.PI / 2) < 0.01,
    `sideways torso must rotate ~90 deg to N-S trunks, got ${squeezeAngle}`
  );
});

test('diagonal movement slides smoothly around trunks and blocked pairs without snagging', async () => {
  const { zone, catalogs } = await loadFixtures();

  // Single trunk diagonal slide (slightly off-center so tangential component slides past trunk)
  const singleZone = pairZone(zone, [pairTree('diag_single', 200, 200)]);
  const singleTerrain = new TerrainWorld(singleZone, catalogs);
  const singleSim = new WorldSimulation(
    singleZone,
    { x: 170, y: 192, facingAngle: 0 },
    singleTerrain
  );

  for (let i = 0; i < 120; i++) {
    singleSim.step({
      moveX: 1,
      moveY: 0.5,
      aimWorldX: 400,
      aimWorldY: 260,
      dt: 0.05,
    });
  }
  const afterSingle = singleSim.getState();
  assert.ok(
    afterSingle.x > 215 && afterSingle.y > 205,
    `diagonal input should slide past single trunk, ended at (${afterSingle.x}, ${afterSingle.y})`
  );

  // Blocked 0.5 m pair diagonal slide: must slide south along the pair without crossing x=200
  const blockedZone = makePair(zone, 0.5, true);
  const blockedTerrain = new TerrainWorld(blockedZone, catalogs);
  const blockedSim = new WorldSimulation(
    blockedZone,
    { x: 165, y: 200, facingAngle: 0 },
    blockedTerrain
  );
  for (let i = 0; i < 120; i++) {
    const state = blockedSim.step({
      moveX: 1,
      moveY: 0.6,
      aimWorldX: 400,
      aimWorldY: 260,
      dt: 0.05,
    });
    assert.ok(
      state.x < 200 || state.y > 235,
      `cannot squeeze across blocked 0.5 m pair at (${state.x}, ${state.y})`
    );
  }
  const afterBlocked = blockedSim.getState();
  assert.ok(
    afterBlocked.y > 240,
    `diagonal input against blocked pair must slide smoothly around it (y=${afterBlocked.y})`
  );
});

test('water bodies and blocking props block player & pathmap while bushes and canopies do not', async () => {
  const { zone, catalogs } = await loadFixtures();

  const customCollision = structuredClone(catalogs.collision);
  customCollision.water = {
    blocks: true,
    bodies: [
      { kind: 'circle', x: 300, y: 200, radius: 40 },
      { kind: 'rect', x: 420, y: 160, width: 60, height: 80 },
    ],
  };

  const bush: ZoneTreeDef = {
    id: 'test_bush',
    variant: 'forest_pine',
    x: 200,
    y: 200,
    trunkRadius: 0,
    trunkDiameter: 0,
    canopyRadius: 36,
    canopyDiameter: 72,
    seed: 10,
    rotation: 0,
    winterBare: false,
    kind: 'bush',
    blocksMovement: false,
  };

  const customZone: ZoneDef = {
    ...pairZone(zone, [bush]),
    width: 800,
    height: 400,
    spawn: { x: 120, y: 200, facingAngle: 0 },
    props: [
      {
        id: 'boulder_blocker',
        sprite: 'boulder_a',
        x: 200,
        y: 300,
        scale: 0.5,
        rotation: 0,
        layer: 'mid',
      },
    ],
  };

  const customCatalogs: TerrainCatalogs = {
    ...catalogs,
    collision: customCollision,
  };
  const terrain = new TerrainWorld(customZone, customCatalogs);

  // Walking through bush at (200, 200) toward circle pond at (300, 200) should pass bush & stop at pond edge (300 - 40 - 22 = 238)
  const sim = new WorldSimulation(
    customZone,
    { x: 120, y: 200, facingAngle: 0 },
    terrain
  );
  for (let i = 0; i < 200; i++) {
    sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 400,
      aimWorldY: 200,
      dt: 0.05,
    });
  }
  const stoppedAtPond = sim.getState();
  assert.ok(
    stoppedAtPond.x > 215 && stoppedAtPond.x <= 238.5,
    `bush must not block and water circle must stop at <= 238, got ${stoppedAtPond.x}`
  );

  // Walking toward blocking boulder at (200, 300) should stop before boulder center
  const boulderSim = new WorldSimulation(
    customZone,
    { x: 120, y: 300, facingAngle: 0 },
    terrain
  );
  for (let i = 0; i < 200; i++) {
    boulderSim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 400,
      aimWorldY: 300,
      dt: 0.05,
    });
  }
  const stoppedAtBoulder = boulderSim.getState();
  assert.ok(
    stoppedAtBoulder.x < 175,
    `blocking boulder must stop player before 175, got ${stoppedAtBoulder.x}`
  );

  // computePathMap marks water pond & rect & boulder as blocked (state=1)
  const map = terrain.computePathMap(1, 4);
  const pondCell = map.state[Math.floor(200 / 4) * map.cols + Math.floor(300 / 4)];
  const rectCell = map.state[Math.floor(200 / 4) * map.cols + Math.floor(450 / 4)];
  const bushCell = map.state[Math.floor(200 / 4) * map.cols + Math.floor(200 / 4)];
  assert.equal(pondCell, 1, 'water circle must be blocked in path map');
  assert.equal(rectCell, 1, 'water rect must be blocked in path map');
  assert.equal(bushCell, 2, 'non-blocking bush cell must stay reachable');
});

test('generated trees respect clearance around authored passage fixtures and water', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);
  const minGapPx =
    catalogs.collision.gaps.generationMinM *
    catalogs.vegetation.scale.pixelsPerMeter;

  const blockedFixtures = zone.trees.filter((tree) =>
    tree.id.startsWith('passage_blocked_')
  );
  const nearby = terrain.queryTreesNear(7200, 6144, 160, catalogs.density.multiplier.max);
  const generatedNear = nearby.filter((t) => isGenerated(t) && t.kind === 'tree' && t.trunkRadius > 0);
  for (const gen of generatedNear) {
    for (const authored of blockedFixtures) {
      const gap =
        Math.hypot(gen.x - authored.x, gen.y - authored.y) -
        gen.trunkRadius -
        authored.trunkRadius;
      assert.ok(
        gap >= minGapPx - 1e-6,
        `generated tree ${gen.id} crowded authored fixture ${authored.id} (gap=${gap})`
      );
    }
  }
});

test('all prop sprites map cleanly to F3 debug visibility categories', () => {
  const validCategories = new Set<PropDebugCategory>([
    'bushes',
    'rocks',
    'logs',
    'grass',
  ]);
  const counts: Record<PropDebugCategory, number> = {
    bushes: 0,
    rocks: 0,
    logs: 0,
    grass: 0,
  };

  for (const spriteId of PROP_SPRITE_IDS) {
    const category = getPropDebugCategory(spriteId);
    assert.ok(
      validCategories.has(category),
      `unexpected category ${String(category)} for ${spriteId}`
    );
    counts[category]++;
  }

  assert.ok(counts.bushes > 0);
  assert.ok(counts.rocks > 0);
  assert.ok(counts.logs > 0);
  assert.ok(counts.grass > 0);

  const keys: Array<keyof DebugLayerVisibility> = [
    'trees',
    'bushes',
    'rocks',
    'grass',
    'logs',
  ];
  for (const key of keys) {
    assert.equal(DEFAULT_DEBUG_LAYER_VISIBILITY[key], true);
  }
});

test('generated trees favor large canopies around/above 1 grid square (160 px) with rarer 4-square giants (280-320 px)', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);

  const diameters: number[] = [];
  for (let cy = 8; cy < 15; cy++) {
    for (let cx = 8; cx < 15; cx++) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk) continue;
      for (const tree of chunk.trees) {
        if (isGenerated(tree) && tree.kind === 'tree') {
          diameters.push(tree.canopyDiameter ?? tree.canopyRadius * 2);
        }
      }
    }
  }

  assert.ok(diameters.length > 100, 'need large enough forest sample');
  const squareAndUp = diameters.filter((d) => d >= 160).length / diameters.length;
  const giants = diameters.filter((d) => d >= 280).length / diameters.length;

  assert.ok(
    squareAndUp >= 0.8,
    `expected >= 80% of trees >= 160 px (1 grid square), got ${(squareAndUp * 100).toFixed(1)}%`
  );
  assert.ok(
    giants >= 0.04 && giants <= 0.2,
    `expected 4%-20% towering giant trees (280-320 px), got ${(giants * 100).toFixed(1)}%`
  );
});

test('winter_snow trees include partial, heavy, almost_full, and full snow coverage variations', async () => {
  const { zone, catalogs } = await loadFixtures();
  const terrain = new TerrainWorld(zone, catalogs);

  const authoredCovers = new Set<TreeSnowCover>();
  for (const tree of zone.trees) {
    if (tree.snowCover) {
      authoredCovers.add(tree.snowCover);
    }
  }
  for (const cover of TREE_SNOW_COVERS) {
    assert.ok(
      authoredCovers.has(cover),
      `authored clearing trees should showcase snowCover=${cover}`
    );
  }

  const counts: Record<TreeSnowCover, number> = {
    partial: 0,
    heavy: 0,
    almost_full: 0,
    full: 0,
  };
  let total = 0;

  for (let cy = 8; cy < 15; cy++) {
    for (let cx = 8; cx < 15; cx++) {
      const chunk = terrain.getChunk(cx, cy);
      if (!chunk) continue;
      for (const tree of chunk.trees) {
        if (!isGenerated(tree) || tree.kind !== 'tree') continue;
        const cover = resolveTreeSnowCover(tree.seed, tree.snowCover);
        counts[cover]++;
        total++;
      }
    }
  }

  assert.ok(total > 100, 'need large enough forest sample');
  for (const cover of TREE_SNOW_COVERS) {
    assert.ok(counts[cover] > 10, `expected numerous ${cover} trees in forest`);
  }

  const heavyBlanketedRatio = (counts.almost_full + counts.full) / total;
  assert.ok(
    heavyBlanketedRatio >= 0.4 && heavyBlanketedRatio <= 0.62,
    `expected 40%-62% almost_full/full snow trees, got ${(heavyBlanketedRatio * 100).toFixed(1)}%`
  );
  assert.equal(resolveTreeSnowCover(12345, 'full'), 'full');
  assert.equal(resolveTreeSnowCover(12345, 'almost_full'), 'almost_full');
});
