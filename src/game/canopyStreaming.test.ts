import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LOCALE_TEXTS } from '../i18n/texts';
import { loadAndValidateContent } from './contentLoader';
import { loadFixedMap } from './mapLoader';
import { validateTerrainMapCatalog } from './mapValidator';
import { generateFixedMapChunk } from './terrain/fixedMapChunkGenerator';
import {
  blendCanopyAlpha,
  CANOPY_LOD_DISTANCE_PX,
  CANOPY_NEAR_ENTER_PAD_PX,
  CANOPY_NEAR_EXIT_PAD_PX,
  computeCanopyTargetAlpha,
  getSubTileBounds,
  isTreeFadeEligible,
  isTreeInNearCanopyPool,
  shouldUseCanopyLod,
} from './vegetation/canopyStreaming';

const fsTextFetcher = async (relPath: string): Promise<string> =>
  fs.readFile(path.resolve(process.cwd(), relPath), 'utf-8');

const fsBinaryFetcher = async (relPath: string): Promise<ArrayBuffer> => {
  const buffer = await fs.readFile(path.resolve(process.cwd(), relPath));
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
};

test('isTreeFadeEligible excludes bushes and zero-trunk shrubs', () => {
  assert.equal(isTreeFadeEligible({ kind: 'tree', trunkRadius: 10 }), true);
  assert.equal(isTreeFadeEligible({ kind: 'tree', trunkRadius: 8 }), true);
  assert.equal(isTreeFadeEligible({ kind: 'bush', trunkRadius: 6 }), false);
  assert.equal(isTreeFadeEligible({ kind: 'tree', trunkRadius: 0 }), false);
});

test('isTreeInNearCanopyPool applies enter/exit hysteresis beyond canopyRadius', () => {
  const tree = {
    x: 1000,
    y: 1000,
    canopyRadius: 72,
    kind: 'tree' as const,
    trunkRadius: 10,
  };
  const bush = {
    x: 1000,
    y: 1000,
    canopyRadius: 40,
    kind: 'bush' as const,
    trunkRadius: 0,
  };

  assert.equal(isTreeInNearCanopyPool(bush, 1000, 1000, false), false);

  const betweenEnterAndExit = tree.canopyRadius + (CANOPY_NEAR_ENTER_PAD_PX + CANOPY_NEAR_EXIT_PAD_PX) / 2;
  assert.equal(
    isTreeInNearCanopyPool(tree, tree.x + CANOPY_NEAR_ENTER_PAD_PX + tree.canopyRadius - 2, tree.y, false),
    true
  );
  assert.equal(
    isTreeInNearCanopyPool(tree, tree.x + betweenEnterAndExit, tree.y, false),
    false,
    'tree outside enter threshold should not enter near pool'
  );
  assert.equal(
    isTreeInNearCanopyPool(tree, tree.x + betweenEnterAndExit, tree.y, true),
    true,
    'tree inside exit hysteresis band must remain in near pool'
  );
  assert.equal(
    isTreeInNearCanopyPool(tree, tree.x + tree.canopyRadius + CANOPY_NEAR_EXIT_PAD_PX + 5, tree.y, true),
    false,
    'tree outside exit threshold must return to baked sub-tile'
  );
});

test('computeCanopyTargetAlpha smoothly fades canopies near player and honors winterBare', () => {
  const evergreen = {
    x: 500,
    y: 500,
    canopyRadius: 70,
    kind: 'tree' as const,
    trunkRadius: 11,
    winterBare: false,
  };
  const larch = {
    ...evergreen,
    kind: 'tree' as const,
    winterBare: true,
  };
  const playerRadius = 15;

  // Outside fade trigger distance (max(70 + 10.5, 130) = 130) => completely opaque
  assert.equal(
    computeCanopyTargetAlpha(evergreen, 500 + 135, 500, 'summer', playerRadius),
    1
  );

  // Outer rim inside trigger zone => partial smooth fade
  const rimAlpha = computeCanopyTargetAlpha(evergreen, 500 + 115, 500, 'summer', playerRadius);
  assert.ok(rimAlpha > 0.16 && rimAlpha < 1, `expected partial rim alpha, got ${rimAlpha}`);

  // Deep under canopy => target minimum opacity
  const deepAlpha = computeCanopyTargetAlpha(evergreen, 515, 505, 'summer', playerRadius);
  assert.ok(Math.abs(deepAlpha - 0.16) < 1e-9, `expected ~0.16, got ${deepAlpha}`);

  // Bare winter larch stays slightly more visible than dense evergreen
  const bareWinterAlpha = computeCanopyTargetAlpha(larch, 515, 505, 'winter_snow', playerRadius);
  assert.ok(Math.abs(bareWinterAlpha - 0.24) < 1e-9, `expected ~0.24, got ${bareWinterAlpha}`);
  const summerLarchAlpha = computeCanopyTargetAlpha(larch, 515, 505, 'summer', playerRadius);
  assert.ok(Math.abs(summerLarchAlpha - 0.16) < 1e-9, `expected ~0.16, got ${summerLarchAlpha}`);

  // Smooth exponential blend converges monotonically toward target
  let alpha = 1;
  for (let i = 0; i < 40; i++) {
    alpha = blendCanopyAlpha(alpha, 0.16, 0.016);
  }
  assert.ok(Math.abs(alpha - 0.16) < 0.01, `expected convergence to 0.16, got ${alpha}`);
});

test('shouldUseCanopyLod and getSubTileBounds compute distance thresholds and sub-tiles', () => {
  assert.equal(shouldUseCanopyLod(CANOPY_LOD_DISTANCE_PX - 20, 0, 0, 0, 1), false);
  assert.equal(shouldUseCanopyLod(CANOPY_LOD_DISTANCE_PX + 20, 0, 0, 0, 1), true);
  // Zoomed out (zoom = 0.5) lowers effective world threshold proportionally
  assert.equal(shouldUseCanopyLod(420, 0, 0, 0, 0.5), true);

  assert.deepEqual(getSubTileBounds(1024, 2048, 512, 1, 0), {
    originX: 1280,
    originY: 2048,
    size: 256,
  });
});

test('generateFixedMapChunk populates terrainIds for Zona 1 burnt clearing and dark lake', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const zona1 = registry.zones.zones.find((z) => z.mapId === 'zona1');
  assert.ok(zona1, 'zona1 zone must exist');
  const catalog = validateTerrainMapCatalog(
    JSON.parse(await fsTextFetcher('data/terrain_map.json'))
  );
  const map = await loadFixedMap('zona1', {
    textFetcher: fsTextFetcher,
    binaryFetcher: fsBinaryFetcher,
    catalog,
  });

  // Crash clearing (terreno 11) near x=36793, y=26887
  const chunkSize = 512;
  const tileSize = 16;
  const burntCx = Math.floor(36793 / chunkSize);
  const burntCy = Math.floor(26887 / chunkSize);
  const burntChunk = generateFixedMapChunk(map, zona1, burntCx, burntCy, chunkSize, tileSize);
  assert.ok(burntChunk.terrainIds, 'terrainIds must be populated on fixed map chunks');
  assert.ok(
    Array.from(burntChunk.terrainIds!).includes(11),
    'crash clearing chunk should contain terrain id 11'
  );

  // Dark peat lake (terreno 4) near x=32240, y=37700 (just inside Lago Escuro)
  const lakeCx = Math.floor(32240 / chunkSize);
  const lakeCy = Math.floor(37700 / chunkSize);
  const lakeChunk = generateFixedMapChunk(map, zona1, lakeCx, lakeCy, chunkSize, tileSize);
  assert.ok(lakeChunk.terrainIds);
  assert.ok(
    Array.from(lakeChunk.terrainIds!).includes(4),
    'Lago Escuro chunk should contain terrain id 4'
  );
});

test('enter zone CTA localized copy reflects Zona 1 and Zona de Testes', () => {
  assert.equal(LOCALE_TEXTS['pt-BR'].character.traits.enterZoneActions.zona1, 'Entrar na Zona 1');
  assert.equal(
    LOCALE_TEXTS['pt-BR'].character.traits.enterZoneActions.testes,
    'Entrar na Zona de Testes'
  );
  assert.equal(LOCALE_TEXTS.en.character.traits.enterZoneActions.zona1, 'Enter Zone 1');
  assert.equal(LOCALE_TEXTS.en.character.traits.enterZoneActions.testes, 'Enter Test Zone');
});
