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
import { generateVegetationForChunk } from '../vegetation/vegetationGenerator';
import { fbm2D } from './noise';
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

/**
 * Adds density-scaled vegetation right up to the invisible high-density
 * frontier. Normal canopy spacing and tree-size variation continue through
 * the approach area; only trunks inside the blocked band are omitted.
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
    // Keep ordinary generated trees on the passable side right up to the
    // invisible barrier. Their crowns may naturally overhang the blocked band.
    if (isWallCell(map, tree.x, tree.y)) return false;
    return true;
  });

  chunk.trees = kept;
  return chunk.trees;
}
