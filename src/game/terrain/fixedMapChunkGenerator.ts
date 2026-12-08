import type {
  CollisionCatalog,
  TerrainDensityCatalog,
  VegetationCatalog,
  ZoneDef,
  ZoneTreeDef,
} from '../dataValidator';
import type { FixedMapData } from '../mapValidator';
import {
  getBeachCoastDistanceM,
  getFieldDistanceM,
  getTerrainEntry,
  getWaterDistanceM,
  getWindfallClearingFactor,
  isCanopyCircleAllowedOnFixedMap,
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
import {
  generateVegetationForChunk,
  minCanopyPairDistancePx,
  sampleCanopySizeWeight,
} from '../vegetation/vegetationGenerator';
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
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
      const relief = fbm2D(wx * 0.0022, wy * 0.0022, seed + 91, 2) - 0.5;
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

function canHostTreePoint(map: FixedMapData, x: number, y: number): boolean {
  if (sampleZona(map, x, y) !== 1) return false;
  const terrainId = sampleTerrainId(map, x, y);
  if (terrainId === null) return false;
  const entry = getTerrainEntry(map, terrainId);
  if (!entry || entry.blocks || !entry.hostsTrees) return false;
  if (isInRavine(map, x, y)) return false;
  return true;
}

function addWallTrees(
  config: FixedMapVegetationConfig,
  chunk: TerrainChunk,
  existingTrees: ZoneTreeDef[]
): ZoneTreeDef[] {
  const { zone, map, vegetation, collision } = config;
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
  const minGapPx = metersToPixels(collision.gaps.generationMinM, ppm);
  const tallShoreMaxM = vegetation.bush.tallShoreMaxM ?? 10;
  const beachShrubMaxM = vegetation.bush.beachShrubMaxM ?? 20;
  const trees: ZoneTreeDef[] = [];

  forEachHexCellInRect(
    wallLattice,
    chunk.originX,
    chunk.originY,
    chunk.originX + chunk.size,
    chunk.originY + chunk.size,
    (cell) => {
      if (!isWallFrontierCell(map, cell.x, cell.y)) return;
      if (!canHostTreePoint(map, cell.x, cell.y)) return;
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
      const canopyRadius = canopyDiameter / 2;

      if (!isCanopyCircleAllowedOnFixedMap(map, cell.x, cell.y, canopyRadius)) {
        return;
      }
      if (getWaterDistanceM(map, cell.x, cell.y) < tallShoreMaxM) return;
      if (getBeachCoastDistanceM(map, cell.x, cell.y) < beachShrubMaxM) return;

      for (const other of existingTrees) {
        const dist = Math.hypot(cell.x - other.x, cell.y - other.y);
        if (other.trunkRadius > 0 && dist < trunkRadiusPx + other.trunkRadius + minGapPx) {
          return;
        }
        const minPair = minCanopyPairDistancePx(
          canopyRadius,
          other.canopyRadius,
          ppm,
          vegetation.tree.canopySpacingFactor ?? 0.9,
          vegetation.tree.smallUnderLargeOverlapFactor ?? 0.35,
          vegetation.tree.largeMinDiameterM ?? 6,
          vegetation.tree.smallMaxDiameterM ?? 5
        );
        if (dist < minPair) return;
      }
      for (const other of trees) {
        const dist = Math.hypot(cell.x - other.x, cell.y - other.y);
        if (dist < trunkRadiusPx + other.trunkRadius + minGapPx) return;
        const minPair = minCanopyPairDistancePx(
          canopyRadius,
          other.canopyRadius,
          ppm,
          vegetation.tree.canopySpacingFactor ?? 0.9,
          vegetation.tree.smallUnderLargeOverlapFactor ?? 0.35,
          vegetation.tree.largeMinDiameterM ?? 6,
          vegetation.tree.smallMaxDiameterM ?? 5
        );
        if (dist < minPair) return;
      }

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
        canopyRadius,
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

const DEFAULT_PACKING_FRACTIONS: Record<number, number> = {
  5: 0.14, // Turfeira
  6: 0.02, // Campo/clareira
  7: 0.35, // Floresta mista
  8: 0.6, // Taiga fechada
  9: 0.08, // Encosta
  10: 0.05, // Cume
  11: 0.1, // Area queimada
};

/**
 * Adds terrain-driven tangential canopy packing, natural shore/beach/forest-edge
 * gradients, habitat shrubs & berry ground carpets, and the frontier visual row.
 */
export function populateFixedMapVegetation(
  config: FixedMapVegetationConfig,
  chunk: TerrainChunk
): ZoneTreeDef[] {
  const { zone, map, vegetation, collision, density } = config;
  const ppm = vegetation.scale.pixelsPerMeter;
  const tallShoreMaxM = vegetation.bush.tallShoreMaxM ?? 10;
  const beachNoVegMaxM = vegetation.bush.beachNoVegMaxM ?? 5;
  const beachShrubMaxM = vegetation.bush.beachShrubMaxM ?? 20;
  const edgeFadeMinM = density.forestEdgeFade?.minM ?? 8;
  const edgeFadeMaxM = density.forestEdgeFade?.maxM ?? 15;
  const edgeFactor = density.forestEdgeFade?.edgeFactor ?? 0.3;

  const fuselage = map.vehicleParts.find((part) => part.type === 'fus') ?? null;

  const generated = generateVegetationForChunk(
    {
      zone,
      vegetation,
      collision,
      density,
      densityMultiplierAt: (x, y) => (sampleDensity(map, x, y) ?? 100) / 100,
      habitat: {
        terrainIdAt: (x, y) => sampleTerrainId(map, x, y),
        waterDistanceMAt: (x, y) => getWaterDistanceM(map, x, y),
        beachCoastDistanceMAt: (x, y) => getBeachCoastDistanceM(map, x, y),
        fieldDistanceMAt: (x, y) => getFieldDistanceM(map, x, y),
        windfallFactorAt: (x, y) => getWindfallClearingFactor(map, x, y),
        isTreeAllowedAt: (x, y, canopyRadiusPx) => {
          if (!canHostTreePoint(map, x, y)) return false;
          if (!isCanopyCircleAllowedOnFixedMap(map, x, y, canopyRadiusPx)) {
            return false;
          }
          // < 3 m from waterline & 3-10 m river/lake shore (shrubs only)
          const waterDistM = getWaterDistanceM(map, x, y);
          if (waterDistM < tallShoreMaxM) return false;
          if (waterDistM - canopyRadiusPx / ppm < 3) return false;
          // Beach: 0-5 m pebbles/moss, 5-20 m low shrubs, trees only from >= 20 m
          if (getBeachCoastDistanceM(map, x, y) < beachShrubMaxM) return false;
          // Invisible border band owned separately
          if (isWallCell(map, x, y) || isWallFrontierCell(map, x, y)) return false;
          // Keep trunks clear of fuselage cabin
          if (fuselage && Math.hypot(x - fuselage.x, y - fuselage.y) < 3.2 * ppm) {
            return false;
          }
          return true;
        },
        isShrubAllowedAt: (x, y, shrubRadiusPx) => {
          if (sampleZona(map, x, y) !== 1) return false;
          if (isInRavine(map, x, y)) return false;
          if (isWallCell(map, x, y)) return false;
          const tid = sampleTerrainId(map, x, y);
          if (tid === null) return false;
          const entry = getTerrainEntry(map, tid);
          if (!entry || entry.blocks || !entry.hostsTrees) return false;
          if (getWaterDistanceM(map, x, y) < 3) return false;
          if (getBeachCoastDistanceM(map, x, y) < beachNoVegMaxM) return false;
          if (!isCanopyCircleAllowedOnFixedMap(map, x, y, shrubRadiusPx)) {
            return false;
          }
          if (fuselage && Math.hypot(x - fuselage.x, y - fuselage.y) < 2.5 * ppm) {
            return false;
          }
          return true;
        },
        targetPackingAt: (x, y) => {
          const tid = sampleTerrainId(map, x, y);
          if (tid === null) return null;
          const entry = getTerrainEntry(map, tid);
          if (!entry || !entry.hostsTrees) return null;

          let basePack =
            density.packing?.[String(tid)] ??
            DEFAULT_PACKING_FRACTIONS[tid] ??
            0;
          if (basePack <= 0) return 0;

          // Modulate by authored density grid (without letting clearings exceed cap)
          const rawDens = sampleDensity(map, x, y) ?? 100;
          const densScale = Math.max(0.08, Math.min(1.5, rawDens / 100));
          basePack *= densScale;

          // Forest edge fade: 100% -> 30% smoothly across 8-15 m bordering campo/clareira
          if (tid === 7 || tid === 8 || tid === 5) {
            const fieldDistM = getFieldDistanceM(map, x, y);
            const fadeDistM = edgeFadeMinM + ((tid === 8 ? 1 : 0.65) * (edgeFadeMaxM - edgeFadeMinM));
            if (fieldDistM < fadeDistM) {
              const t = smoothstep(0, fadeDistM, fieldDistM);
              basePack *= edgeFactor + (1 - edgeFactor) * t;
            }
          }

          return basePack;
        },
      },
    },
    chunk
  );

  const wallTrees = addWallTrees(
    config,
    chunk,
    generated.filter((item) => item.kind === 'tree')
  );
  const combined = generated.concat(wallTrees);

  combined.sort((a, b) => {
    const aIsBush = a.kind === 'bush';
    const bIsBush = b.kind === 'bush';
    if (aIsBush !== bIsBush) return aIsBush ? -1 : 1;
    if (aIsBush && bIsBush) {
      const aCarpet = a.species === 'bilberry' || a.species === 'cranberry' ? 0 : 1;
      const bCarpet = b.species === 'bilberry' || b.species === 'cranberry' ? 0 : 1;
      if (aCarpet !== bCarpet) return aCarpet - bCarpet;
    }
    return (
      (a.canopyDiameter ?? a.canopyRadius * 2) -
        (b.canopyDiameter ?? b.canopyRadius * 2) ||
      a.y - b.y ||
      a.x - b.x
    );
  });

  chunk.trees = combined;
  return chunk.trees;
}
