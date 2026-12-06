import type {
  CollisionCatalog,
  TerrainDensityCatalog,
  VegetationCatalog,
  ZoneDef,
  ZoneTreeDef,
} from '../dataValidator';
import { hash32, mulberry32 } from '../terrain/rng';
import type { TerrainChunk } from '../terrain/terrainTypes';
import { sampleTreeSnowCover } from '../treeRenderer';
import { forEachHexCellInRect } from './hexLattice';
import {
  baseDensityAt,
  hexLatticeDensityPerHectare,
  metersToPixels,
} from './scale';

export interface VegetationGenerationConfig {
  zone: ZoneDef;
  vegetation: VegetationCatalog;
  collision: CollisionCatalog;
  density: TerrainDensityCatalog;
  /**
   * Optional per-position density scale (1 = catalog baseline). Fixed maps use
   * `densidade.raw / 100`; the test zone leaves it undefined.
   */
  densityMultiplierAt?: (x: number, y: number) => number;
}

function spawnDistance(
  zone: ZoneDef,
  x: number,
  y: number
): number {
  return Math.hypot(x - zone.spawn.x, y - zone.spawn.y);
}

function isInsideWater(
  collision: CollisionCatalog,
  x: number,
  y: number,
  margin: number
): boolean {
  for (const body of collision.water.bodies) {
    if (body.kind === 'circle') {
      if (Math.hypot(x - body.x, y - body.y) < body.radius + margin) {
        return true;
      }
    } else {
      if (
        x >= body.x - margin &&
        x <= body.x + body.width + margin &&
        y >= body.y - margin &&
        y <= body.y + body.height + margin
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Maps a uniform random value u in [0, 1) to a canopy size weight in [0, 1]:
 * - ~8% saplings (0.00 - 0.20 -> 3.0 - 4.0 m, 120 - 160 px)
 * - ~60% common large trees with rich variation (0.20 - 0.62 -> 4.0 - 6.1 m, 160 - 244 px)
 * - ~20% tall mature trees (0.62 - 0.82 -> 6.1 - 7.1 m, 244 - 284 px)
 * - ~12% rare towering giants (0.82 - 1.00 -> 7.1 - 8.0 m, 284 - 320 px)
 */
export function sampleCanopySizeWeight(u: number): number {
  const clamped = u <= 0 ? 0 : u >= 1 ? 0.999999 : u;
  if (clamped < 0.08) {
    return (clamped / 0.08) * 0.2;
  }
  if (clamped < 0.68) {
    return 0.2 + ((clamped - 0.08) / 0.6) * 0.42;
  }
  if (clamped < 0.88) {
    return 0.62 + ((clamped - 0.68) / 0.2) * 0.2;
  }
  return 0.82 + ((clamped - 0.88) / 0.12) * 0.18;
}

/**
 * Generates the *maximum density* vegetation set for a chunk. Each tree stores
 * a `densityRank` in [0, 1]; the runtime multiplier selects a nested subset
 * (`rank <= multiplier / maxMultiplier`). Lower multipliers therefore never
 * move or regenerate trees, and all five seasons share the same layout.
 */
export function generateVegetationForChunk(
  config: VegetationGenerationConfig,
  chunk: TerrainChunk
): ZoneTreeDef[] {
  const { zone, vegetation, collision, density, densityMultiplierAt } = config;
  const generator = zone.generator;
  if (!generator) return [];

  const ppm = vegetation.scale.pixelsPerMeter;
  const seed = generator.seed;
  const clearingRadius = generator.authoredRadius;
  const maxMultiplier = density.multiplier.max;

  const trunkRadiusPx = metersToPixels(vegetation.tree.trunkRadiusM, ppm);
  const trunkDiameterPx = metersToPixels(
    vegetation.tree.trunkVisualDiameterM,
    ppm
  );
  const canopyMinPx = metersToPixels(vegetation.tree.canopyDiameterM.min, ppm);
  const canopyMaxPx = metersToPixels(vegetation.tree.canopyDiameterM.max, ppm);
  const minAuthoredGapPx = metersToPixels(collision.gaps.generationMinM, ppm);

  const canopyOverlapTolerancePx = metersToPixels(vegetation.tree.canopyOverlapToleranceM ?? 0.15, ppm);
  const nearbyAuthoredTrees = zone.trees.filter(
    (tree) =>
      tree.x >= chunk.originX - canopyMaxPx * 2 &&
      tree.x <= chunk.originX + chunk.size + canopyMaxPx * 2 &&
      tree.y >= chunk.originY - canopyMaxPx * 2 &&
      tree.y <= chunk.originY + chunk.size + canopyMaxPx * 2
  );

  const treeSpacingPx = metersToPixels(vegetation.tree.lattice.spacingM, ppm);
  const treeJitterPx = metersToPixels(vegetation.tree.lattice.jitterM, ppm);
  const treeLattice = {
    spacingPx: treeSpacingPx,
    jitterPx: treeJitterPx,
    seed: seed + 501,
  };
  const treeMaxDensity = hexLatticeDensityPerHectare(treeSpacingPx, ppm);

  const densityConfig = {
    seed,
    forestBase: density.forest.base,
    fieldBase: density.field.base,
    frequency: density.noise.frequency,
    threshold: density.noise.threshold,
    variationFrequency: density.noise.variationFrequency,
  };

  const trees: ZoneTreeDef[] = [];
  const minX = chunk.originX;
  const minY = chunk.originY;
  const maxX = chunk.originX + chunk.size;
  const maxY = chunk.originY + chunk.size;

  forEachHexCellInRect(treeLattice, minX - canopyMaxPx * 2, minY - canopyMaxPx * 2, maxX + canopyMaxPx * 2, maxY + canopyMaxPx * 2, (cell) => {
    const u = hash32(seed, cell.col, cell.row, 5501) / 4294967296;
    const sizeRank = sampleCanopySizeWeight(u);
    const canopyDiameter =
      canopyMinPx + sizeRank * (canopyMaxPx - canopyMinPx);
    const canopyRadius = canopyDiameter / 2;
    const edge = canopyRadius;
    if (
      cell.x < edge ||
      cell.y < edge ||
      cell.x > zone.width - edge ||
      cell.y > zone.height - edge
    ) {
      return;
    }
    if (spawnDistance(zone, cell.x, cell.y) < clearingRadius) return;
    if (isInsideWater(collision, cell.x, cell.y, trunkRadiusPx + 8)) return;
    for (const authored of nearbyAuthoredTrees) {
      if (authored.trunkRadius > 0 && Math.hypot(cell.x - authored.x, cell.y - authored.y) < trunkRadiusPx + authored.trunkRadius + minAuthoredGapPx) return;
      const authoredCanopyRadius = authored.canopyRadius;
      const authoredCanopyDiameter = authored.canopyDiameter ?? authoredCanopyRadius * 2;
      // Preserve hand-authored layout as the winner only for equivalent-sized
      // crowns; different-sized crowns may overlap and are layered by size.
      if (
        authoredCanopyRadius > 0 &&
        Math.abs(authoredCanopyDiameter - canopyDiameter) <= metersToPixels(0.25, ppm) &&
        Math.hypot(cell.x - authored.x, cell.y - authored.y) <
          canopyRadius + authoredCanopyRadius - canopyOverlapTolerancePx
      ) return;
    }

    const localScaleAt = densityMultiplierAt
      ? Math.max(0, densityMultiplierAt(cell.x, cell.y))
      : 1;
    const targetMax =
      baseDensityAt(cell.x, cell.y, densityConfig) *
      maxMultiplier *
      localScaleAt;
    const pMax = Math.min(1, targetMax / treeMaxDensity);
    if (pMax <= 0 || cell.rank >= pMax) return;

    // Fixed maps place exactly what their density grid asks for; the authored
    // grid already encodes the thinning, so the debug multiplier must not hide
    // the placed trees at its default value.
    const densityRank = densityMultiplierAt
      ? cell.rank / maxMultiplier
      : pMax > 0
        ? cell.rank / pMax
        : 0;
    const random = mulberry32(
      (seed ^ (cell.col * 374761393) ^ (cell.row * 668265263)) >>> 0
    );
    const variant =
      vegetation.tree.variants[
        Math.floor(random() * vegetation.tree.variants.length)
      ];
    const treeSeed = Math.floor(random() * 1_000_000_000);
    const rotation = random() * Math.PI * 2;
    const winterBare = random() < vegetation.tree.winterBareChance;
    const snowCover = sampleTreeSnowCover(random());

    trees.push({
      id: `gen_${chunk.cx}_${chunk.cy}_t_${cell.col}_${cell.row}`,
      variant,
      x: cell.x,
      y: cell.y,
      trunkRadius: trunkRadiusPx,
      trunkDiameter: trunkDiameterPx,
      canopyRadius,
      canopyDiameter,
      seed: treeSeed,
      rotation,
      winterBare,
      snowCover,
      kind: 'tree',
      blocksMovement: true,
      densityRank,
      source: 'generated',
    });
  });

  // Resolve only near-equal crown conflicts. Different-sized trees may
  // overlap naturally; their visual hierarchy is handled by canopy rendering.
  // A spatial hash keeps this deterministic check local instead of O(n²).
  const allTreeCandidates = trees.slice();
  const canopyBucketSize = canopyMaxPx;
  const canopyBuckets = new Map<string, ZoneTreeDef[]>();
  for (const candidate of allTreeCandidates) {
    const key = `${Math.floor(candidate.x / canopyBucketSize)}:${Math.floor(candidate.y / canopyBucketSize)}`;
    const bucket = canopyBuckets.get(key);
    if (bucket) bucket.push(candidate);
    else canopyBuckets.set(key, [candidate]);
  }
  const authoredCanopyBuckets = new Map<string, ZoneTreeDef[]>();
  for (const authored of nearbyAuthoredTrees) {
    const key = `${Math.floor(authored.x / canopyBucketSize)}:${Math.floor(authored.y / canopyBucketSize)}`;
    const bucket = authoredCanopyBuckets.get(key);
    if (bucket) bucket.push(authored);
    else authoredCanopyBuckets.set(key, [authored]);
  }
  const equivalentSizeTolerancePx = metersToPixels(0.5, ppm);
  const canopySpacingFactor = vegetation.tree.canopySpacingFactor ?? 0.9;
  const candidatePriority = (tree: ZoneTreeDef) =>
    hash32(seed, Math.round(tree.x), Math.round(tree.y), 7793);
  // Placement priority is independent of size so the size distribution
  // remains representative; canopy size controls draw order, not spawn odds.
  const orderedCandidates = allTreeCandidates.slice().sort((a, b) =>
    candidatePriority(b) - candidatePriority(a) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  const acceptedTrees: ZoneTreeDef[] = [];
  const acceptedCanopyBuckets = new Map<string, ZoneTreeDef[]>();
  for (const candidate of orderedCandidates) {
    const bx = Math.floor(candidate.x / canopyBucketSize);
    const by = Math.floor(candidate.y / canopyBucketSize);
    let blocked = false;
    for (let dy = -1; dy <= 1 && !blocked; dy++) {
      for (let dx = -1; dx <= 1 && !blocked; dx++) {
        const bucket = acceptedCanopyBuckets.get(`${bx + dx}:${by + dy}`);
        if (!bucket) continue;
        for (const other of bucket) {
          const candidateSize = candidate.canopyDiameter ?? candidate.canopyRadius * 2;
          const otherSize = other.canopyDiameter ?? other.canopyRadius * 2;
          const equivalentSize = Math.abs(otherSize - candidateSize) <= equivalentSizeTolerancePx;
          const spacingFactor = equivalentSize ? 1 : canopySpacingFactor;
          const minDistance =
            (candidate.canopyRadius + other.canopyRadius) * spacingFactor -
            canopyOverlapTolerancePx;
          if (Math.hypot(candidate.x - other.x, candidate.y - other.y) < minDistance) {
            blocked = true;
            break;
          }
        }
      }
    }
    if (blocked) continue;
    acceptedTrees.push(candidate);
    const key = `${bx}:${by}`;
    const bucket = acceptedCanopyBuckets.get(key);
    if (bucket) bucket.push(candidate);
    else acceptedCanopyBuckets.set(key, [candidate]);
  }
  const acceptedTreeSet = new Set(acceptedTrees);
  trees.length = 0;
  for (const tree of acceptedTrees) {
    if (tree.x >= minX && tree.x < maxX && tree.y >= minY && tree.y < maxY) trees.push(tree);
  }

  const bushSpacingPx = metersToPixels(vegetation.bush.lattice.spacingM, ppm);
  const bushJitterPx = metersToPixels(vegetation.bush.lattice.jitterM, ppm);
  const bushLattice = {
    spacingPx: bushSpacingPx,
    jitterPx: bushJitterPx,
    seed: seed + 733,
  };
  const bushMaxDensity = hexLatticeDensityPerHectare(bushSpacingPx, ppm);
  const bushMinPx = metersToPixels(vegetation.bush.diameterM.min, ppm);
  const bushMaxPx = metersToPixels(vegetation.bush.diameterM.max, ppm);

  forEachHexCellInRect(bushLattice, minX, minY, maxX, maxY, (cell) => {
    const sizeRank = hash32(seed, cell.col, cell.row, 6607) / 4294967296;
    const bushDiameter = bushMinPx + sizeRank * (bushMaxPx - bushMinPx);
    const bushRadius = bushDiameter / 2;
    const edge = bushRadius;
    if (
      cell.x < edge ||
      cell.y < edge ||
      cell.x > zone.width - edge ||
      cell.y > zone.height - edge
    ) {
      return;
    }
    if (spawnDistance(zone, cell.x, cell.y) < clearingRadius) return;
    if (isInsideWater(collision, cell.x, cell.y, bushRadius + 4)) return;
    const bushBucketX = Math.floor(cell.x / canopyBucketSize);
    const bushBucketY = Math.floor(cell.y / canopyBucketSize);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const generatedBucket = canopyBuckets.get(`${bushBucketX + dx}:${bushBucketY + dy}`);
        if (generatedBucket) {
          for (const tree of generatedBucket) {
            if (!acceptedTreeSet.has(tree)) continue;
            if (Math.hypot(cell.x - tree.x, cell.y - tree.y) <
              tree.canopyRadius + bushRadius - canopyOverlapTolerancePx) return;
          }
        }
        const authoredBucket = authoredCanopyBuckets.get(`${bushBucketX + dx}:${bushBucketY + dy}`);
        if (authoredBucket) {
          for (const tree of authoredBucket) {
            if (Math.hypot(cell.x - tree.x, cell.y - tree.y) <
              tree.canopyRadius + bushRadius - canopyOverlapTolerancePx) return;
          }
        }
      }
    }

    const localScaleAt = densityMultiplierAt
      ? Math.max(0, densityMultiplierAt(cell.x, cell.y))
      : 1;
    const targetMax =
      baseDensityAt(cell.x, cell.y, densityConfig) *
      density.bushRatio *
      maxMultiplier *
      localScaleAt;
    const pMax = Math.min(1, targetMax / bushMaxDensity);
    if (pMax <= 0 || cell.rank >= pMax) return;

    const densityRank = densityMultiplierAt
      ? cell.rank / maxMultiplier
      : pMax > 0
        ? cell.rank / pMax
        : 0;
    const random = mulberry32(
      (seed ^ (cell.col * 1597334677) ^ (cell.row * 3812015801)) >>> 0
    );
    const variant =
      vegetation.tree.variants[
        Math.floor(random() * vegetation.tree.variants.length)
      ];

    const snowCover = sampleTreeSnowCover(random());

    trees.push({
      id: `gen_${chunk.cx}_${chunk.cy}_b_${cell.col}_${cell.row}`,
      variant,
      x: cell.x,
      y: cell.y,
      trunkRadius: 0,
      trunkDiameter: 0,
      canopyRadius: bushRadius,
      canopyDiameter: bushDiameter,
      seed: Math.floor(random() * 1_000_000_000),
      rotation: random() * Math.PI * 2,
      winterBare: false,
      snowCover,
      kind: 'bush',
      blocksMovement: vegetation.bush.blocksMovement,
      densityRank,
      source: 'generated',
    });
  });

  return trees;
}
