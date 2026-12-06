import type {
  CollisionCatalog,
  TerrainDensityCatalog,
  VegetationCatalog,
  ZoneDef,
  ZoneTreeDef,
} from '../dataValidator';
import type { FixedMapData } from '../mapValidator';
import {
  getTerrainEntry,
  isInRavine,
  sampleDensity,
  sampleHeight,
  sampleTerrainId,
  sampleZona,
} from '../mapLoader';
import {
  forEachHexCellInRect,
  type HexLatticeConfig,
} from '../vegetation/hexLattice';
import { sampleCanopySizeWeight } from '../vegetation/vegetationGenerator';
import { generateVegetationForChunk } from '../vegetation/vegetationGenerator';
import { metersToPixels } from '../vegetation/scale';
import { fbm2D } from './noise';
import { hash32, mulberry32 } from './rng';
import type { TerrainChunk } from './terrainTypes';

export interface FixedMapVegetationConfig {
  zone: ZoneDef;
  map: FixedMapData;
  vegetation: VegetationCatalog;
  collision: CollisionCatalog;
  density: TerrainDensityCatalog;
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

/**
 * Fills a chunk from the four uint8 grids.
 *
 * The world is sampled at 0.4 m tiles with a low-frequency ~1.2 m domain warp
 * so the authored 4 m blocks never read as visible squares. The 3x3 smoothing
 * pass in the renderer then feathers the remaining edges over ~2 m.
 */
export function generateFixedMapChunk(
  map: FixedMapData,
  zone: ZoneDef,
  cx: number,
  cy: number,
  chunkSize: number,
  tileSize: number
): TerrainChunk {
  const tilesPerSide = Math.floor(chunkSize / tileSize);
  const tileCount = tilesPerSide * tilesPerSide;
  const materials = new Uint8Array(tileCount);
  const mossWeights = new Uint8Array(tileCount);
  const soilWeights = new Uint8Array(tileCount);
  const litterWeights = new Uint8Array(tileCount);
  const shades = new Uint8Array(tileCount);
  const snowMask = new Uint8Array(tileCount);
  const tintR = new Uint8Array(tileCount);
  const tintG = new Uint8Array(tileCount);
  const tintB = new Uint8Array(tileCount);
  const tintA = new Uint8Array(tileCount);
  const terrainIds = new Uint8Array(tileCount);
  const originX = cx * chunkSize;
  const originY = cy * chunkSize;
  const seed = zone.generator?.seed ?? 20261205;

  for (let ty = 0; ty < tilesPerSide; ty++) {
    for (let tx = 0; tx < tilesPerSide; tx++) {
      const index = ty * tilesPerSide + tx;
      const wx = originX + (tx + 0.5) * tileSize;
      const wy = originY + (ty + 0.5) * tileSize;

      const warpX =
        (fbm2D(wx * 0.0007 + 17, wy * 0.0007 - 23, seed + 3, 2) - 0.5) * 96 +
        (fbm2D(wx * 0.0038 + 71, wy * 0.0038 - 13, seed + 37, 2) - 0.5) * 28;
      const warpY =
        (fbm2D(wx * 0.0007 - 41, wy * 0.0007 + 59, seed + 11, 2) - 0.5) * 96 +
        (fbm2D(wx * 0.0038 - 31, wy * 0.0038 + 89, seed + 53, 2) - 0.5) * 28;

      const terrainId = sampleTerrainId(map, wx + warpX, wy + warpY) ?? 0;
      terrainIds[index] = terrainId;
      const entry = getTerrainEntry(map, terrainId);
      const material = entry?.material ?? 'base';

      if (material === 'moss') mossWeights[index] = 255;
      else if (material === 'soil') soilWeights[index] = 255;
      else if (material === 'litter') litterWeights[index] = 255;

      if (entry) {
        const rgb = hexToRgb(entry.color);
        tintR[index] = rgb.r;
        tintG[index] = rgb.g;
        tintB[index] = rgb.b;
        tintA[index] = clampByte(entry.colorStrength * 255);
      }

      // altura.raw only modulates soft shading; it never changes materials or
      // collision, so authored topography cannot pop between chunks.
      const height = sampleHeight(map, wx, wy) ?? 128;
      const relief =
        fbm2D(wx * 0.0022, wy * 0.0022, seed + 91, 2) - 0.5;
      shades[index] = clampByte(
        (0.86 + (height / 255) * 0.26 + relief * 0.06) * 128
      );
      snowMask[index] = 0;
    }
  }

  return {
    cx,
    cy,
    originX,
    originY,
    size: chunkSize,
    tileSize,
    tilesPerSide,
    materials,
    mossWeights,
    soilWeights,
    litterWeights,
    shades,
    snowMask,
    tintR,
    tintG,
    tintB,
    tintA,
    terrainIds,
    trees: [],
    props: [],
    obstacles: [],
  };
}

function isWallCell(map: FixedMapData, x: number, y: number): boolean {
  return (sampleDensity(map, x, y) ?? 0) >= map.rules.wallDensityThreshold;
}

/** A passable cell immediately outside the authored invisible wall band. */
function isWallFrontierCell(map: FixedMapData, x: number, y: number): boolean {
  if (isWallCell(map, x, y)) return false;
  const offset = map.blockSizePx;
  return (
    isWallCell(map, x - offset, y) ||
    isWallCell(map, x + offset, y) ||
    isWallCell(map, x, y - offset) ||
    isWallCell(map, x, y + offset)
  );
}

function canHostTree(map: FixedMapData, x: number, y: number): boolean {
  if (sampleZona(map, x, y) !== 1) return false;
  const terrainId = sampleTerrainId(map, x, y);
  if (terrainId === null) return false;
  const entry = getTerrainEntry(map, terrainId);
  if (!entry || entry.blocks) return false;
  // Ravines are empty (bridges included); their walls read as rock/air.
  if (isInRavine(map, x, y)) return false;
  return true;
}

function addWallTrees(
  config: FixedMapVegetationConfig,
  chunk: TerrainChunk
): ZoneTreeDef[] {
  const { zone, map, vegetation } = config;
  const generator = zone.generator;
  if (!generator) return [];
  const ppm = vegetation.scale.pixelsPerMeter;
  const seed = generator.seed + 17;
  const wallLattice: HexLatticeConfig = {
    spacingPx: metersToPixels(map.rules.wallSpacingM, ppm),
    jitterPx: metersToPixels(map.rules.wallJitterM, ppm),
    seed: seed + 1201,
  };
  const trunkRadiusPx = metersToPixels(vegetation.tree.trunkRadiusM, ppm);
  const trunkDiameterPx = metersToPixels(
    vegetation.tree.trunkVisualDiameterM,
    ppm
  );
  const canopyMinPx = metersToPixels(vegetation.tree.canopyDiameterM.min, ppm);
  const canopyMaxPx = metersToPixels(vegetation.tree.canopyDiameterM.max, ppm);
  const trees: ZoneTreeDef[] = [];

  forEachHexCellInRect(
    wallLattice,
    chunk.originX,
    chunk.originY,
    chunk.originX + chunk.size,
    chunk.originY + chunk.size,
    (cell) => {
      if (!isWallFrontierCell(map, cell.x, cell.y)) return;
      if (!canHostTree(map, cell.x, cell.y)) return;
      if (
        Math.hypot(cell.x - zone.spawn.x, cell.y - zone.spawn.y) <
        generator.authoredRadius
      ) {
        return;
      }

      const u = hash32(seed, cell.col, cell.row, 9301) / 4294967296;
      const sizeRank = sampleCanopySizeWeight(u);
      const canopyDiameter =
        canopyMinPx + sizeRank * (canopyMaxPx - canopyMinPx);
      const random = mulberry32(
        (seed ^ (cell.col * 374761393) ^ (cell.row * 668265263)) >>> 0
      );
      const variant =
        vegetation.tree.variants[
          Math.floor(random() * vegetation.tree.variants.length)
        ];
      trees.push({
        id: `wall_${chunk.cx}_${chunk.cy}_${cell.col}_${cell.row}`,
        variant,
        x: cell.x,
        y: cell.y,
        trunkRadius: trunkRadiusPx,
        trunkDiameter: trunkDiameterPx,
        canopyRadius: canopyDiameter / 2,
        canopyDiameter,
        seed: Math.floor(random() * 1_000_000_000),
        rotation: random() * Math.PI * 2,
        winterBare: random() < vegetation.tree.winterBareChance,
        kind: 'tree',
        blocksMovement: true,
        densityRank: 0,
        source: 'generated',
      });
    }
  );

  return trees;
}

/**
 * Adds density-scaled interior vegetation and a sparse visual tree row just
 * outside the authored high-density band. The band itself is an invisible,
 * walk-blocking frontier, not a dense wall of colliding tree trunks.
 */
export function populateFixedMapVegetation(
  config: FixedMapVegetationConfig,
  chunk: TerrainChunk
): ZoneTreeDef[] {
  const { zone, map, vegetation, collision, density } = config;
  const generated = generateVegetationForChunk(
    {
      zone,
      vegetation,
      collision,
      density,
      densityMultiplierAt: (x, y) => (sampleDensity(map, x, y) ?? 100) / 100,
    },
    chunk
  );

  const kept = generated.filter((tree) => {
    if (!canHostTree(map, tree.x, tree.y)) return false;
    // The invisible wall owns the high-density band and its immediate outer
    // edge; the dedicated sparse frontier row is generated separately.
    if (isWallCell(map, tree.x, tree.y) || isWallFrontierCell(map, tree.x, tree.y)) return false;
    return true;
  });

  chunk.trees = kept.concat(addWallTrees(config, chunk));
  return chunk.trees;
}
