import type {
  CollisionCatalog,
  ShrubSpeciesId,
  TerrainDensityCatalog,
  VegetationCatalog,
  ZoneDef,
  ZoneTreeDef,
} from '../dataValidator';
import { fbm2D } from '../terrain/noise';
import { hash32, mulberry32 } from '../terrain/rng';
import type { TerrainChunk } from '../terrain/terrainTypes';
import { sampleTreeSnowCover } from '../treeRenderer';
import { baseDensityAt, metersToPixels } from './scale';

export interface VegetationHabitatContext {
  /** Returns desired tangential packing fraction (0..1) at `(x, y)` for 1x density, or null if disallowed. */
  targetPackingAt?: (x: number, y: number, radiusPx: number) => number | null;
  /** Returns water distance (m) or null. */
  waterDistanceMAt?: (x: number, y: number) => number | null;
  /** Returns beach/coast distance (m) or null. */
  beachCoastDistanceMAt?: (x: number, y: number) => number | null;
  /** Returns field/clearing distance (m) or null. */
  fieldDistanceMAt?: (x: number, y: number) => number | null;
  /** Returns windfall clearing proximity (0..1). */
  windfallFactorAt?: (x: number, y: number) => number;
  /** Returns terrain id on fixed maps, or null. */
  terrainIdAt?: (x: number, y: number) => number | null;
  /** Extra spatial exclusion check for generated trees/bushes. */
  isTreeAllowedAt?: (x: number, y: number, canopyRadiusPx: number) => boolean;
  isShrubAllowedAt?: (x: number, y: number, shrubRadiusPx: number) => boolean;
}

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
  habitat?: VegetationHabitatContext;
}

function spawnDistance(zone: ZoneDef, x: number, y: number): number {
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

function classifyCanopyTier(
  canopyDiameterPx: number,
  largeMinPx: number,
  mediumMinPx: number
): 0 | 1 | 2 {
  if (canopyDiameterPx >= largeMinPx) return 0; // >= 6 m
  if (canopyDiameterPx >= mediumMinPx) return 1; // 4–6 m
  return 2; // 3–4 m
}

/**
 * Evaluates the pairwise canopy spacing rule:
 * - Similar sizes: >= 0.9 * (r_i + r_j)
 * - Small (<= 5 m) under large (>= 6 m): small may overlap up to 35% of small radius
 *   with an absolute 0.85 * (r_i + r_j) safety floor.
 */
export function minCanopyPairDistancePx(
  rA: number,
  rB: number,
  ppm: number,
  canopySpacingFactor = 0.9,
  smallUnderLargeOverlapFactor = 0.35,
  largeMinDiameterM = 6,
  smallMaxDiameterM = 5
): number {
  const rSmall = Math.min(rA, rB);
  const rLarge = Math.max(rA, rB);
  const dSmall = rSmall * 2;
  const dLarge = rLarge * 2;
  const largeMinPx = largeMinDiameterM * ppm;
  const smallMaxPx = smallMaxDiameterM * ppm;

  if (dLarge >= largeMinPx && dSmall <= smallMaxPx) {
    return Math.max(
      (rA + rB) * 0.85,
      rLarge + (1 - smallUnderLargeOverlapFactor) * rSmall
    );
  }
  return (rA + rB) * canopySpacingFactor;
}

const PACKING_SATURATION = 0.66;

function packingToCandidatePassProb(
  desiredPacking: number,
  cellAreaM2: number
): number {
  if (desiredPacking <= 0) return 0;
  const clampedTarget = Math.min(0.64, Math.max(0, desiredPacking));
  const u = Math.min(0.96, clampedTarget / PACKING_SATURATION);
  // Compensates for 2D tangential RSA exclusion at higher coverage so
  // small/medium canopies remain available to tuck into pockets around large crowns.
  const offeredCoverage = clampedTarget * (1 + 2.6 * u * u + 3.2 * Math.pow(u, 4));
  const p = (offeredCoverage / 24.5) * cellAreaM2;
  return Math.max(0, Math.min(1, p));
}

function pickWeightedSpecies(
  weights: Array<[ShrubSpeciesId, number]>,
  roll: number
): ShrubSpeciesId {
  let total = 0;
  for (const [, w] of weights) total += w;
  if (total <= 0) return 'dwarf_birch';
  let acc = 0;
  const target = roll * total;
  for (const [sp, w] of weights) {
    acc += w;
    if (target <= acc) return sp;
  }
  return weights[weights.length - 1][0];
}

function speciesToFallbackVariant(species: ShrubSpeciesId): ZoneTreeDef['variant'] {
  switch (species) {
    case 'willow':
      return 'sage_conifer';
    case 'juniper':
      return 'spruce_teal';
    case 'bilberry':
      return 'emerald_pine';
    case 'cranberry':
      return 'olive_pine';
    default:
      return 'forest_pine';
  }
}

interface CandidateTree {
  tree: ZoneTreeDef;
  tier: 0 | 1 | 2;
  inBaseline: boolean;
  priority: number;
  col: number;
  row: number;
}

/**
 * Generates deterministic, tangentially packed boreal canopy trees and
 * habitat-aware shrubs/ground cover for a chunk + 1-chunk margin so seams
 * never pop or overlap across neighboring chunks.
 */
export function generateVegetationForChunk(
  config: VegetationGenerationConfig,
  chunk: TerrainChunk
): ZoneTreeDef[] {
  const { zone, vegetation, collision, density, densityMultiplierAt, habitat } =
    config;
  const generator = zone.generator;
  if (!generator) return [];

  const ppm = vegetation.scale.pixelsPerMeter;
  const seed = generator.seed;
  const clearingRadius = generator.authoredRadius;
  const maxMultiplier = Math.max(1, density.multiplier.max);

  const trunkRadiusPx = metersToPixels(vegetation.tree.trunkRadiusM, ppm);
  const trunkDiameterPx = metersToPixels(
    vegetation.tree.trunkVisualDiameterM,
    ppm
  );
  const canopyMinPx = metersToPixels(vegetation.tree.canopyDiameterM.min, ppm);
  const canopyMaxPx = metersToPixels(vegetation.tree.canopyDiameterM.max, ppm);
  const minGapPx = metersToPixels(collision.gaps.generationMinM, ppm);
  const spacingFactor = vegetation.tree.canopySpacingFactor ?? 0.9;
  const smallUnderLargeOverlap =
    vegetation.tree.smallUnderLargeOverlapFactor ?? 0.35;
  const largeMinDiameterM = vegetation.tree.largeMinDiameterM ?? 6;
  const smallMaxDiameterM = vegetation.tree.smallMaxDiameterM ?? 5;
  const largeMinPx = metersToPixels(largeMinDiameterM, ppm);
  const mediumMinPx = metersToPixels(4, ppm);

  // Full 1-chunk margin guarantees every neighbor within 320 px max canopy radius resolves identically across seams.
  const margin = Math.max(chunk.size, canopyMaxPx * 1.5);
  const minX = chunk.originX;
  const minY = chunk.originY;
  const maxX = chunk.originX + chunk.size;
  const maxY = chunk.originY + chunk.size;
  const queryMinX = minX - margin;
  const queryMinY = minY - margin;
  const queryMaxX = maxX + margin;
  const queryMaxY = maxY + margin;

  const nearbyAuthoredTrees = zone.trees.filter(
    (tree) =>
      tree.x >= queryMinX - canopyMaxPx &&
      tree.x <= queryMaxX + canopyMaxPx &&
      tree.y >= queryMinY - canopyMaxPx &&
      tree.y <= queryMaxY + canopyMaxPx
  );

  const spacingM = Math.max(0.8, vegetation.tree.lattice.spacingM);
  const spacingPx = metersToPixels(spacingM, ppm);
  const jitterPx = Math.min(
    spacingPx * 0.44,
    metersToPixels(vegetation.tree.lattice.jitterM, ppm)
  );
  const cellAreaM2 = spacingM * spacingM;

  const clearingFreq = density.clearingMask?.frequency ?? 0.00075;
  const clearingMinScale = density.clearingMask?.minScale ?? 0.72;
  const clearingMaxScale = density.clearingMask?.maxScale ?? 1.26;

  const densityConfig = {
    seed,
    forestBase: density.forest.base,
    fieldBase: density.field.base,
    frequency: density.noise.frequency,
    threshold: density.noise.threshold,
    variationFrequency: density.noise.variationFrequency,
  };

  const minCol = Math.floor(queryMinX / spacingPx) - 1;
  const maxCol = Math.ceil(queryMaxX / spacingPx) + 1;
  const minRow = Math.floor(queryMinY / spacingPx) - 1;
  const maxRow = Math.ceil(queryMaxY / spacingPx) + 1;

  const candidates: CandidateTree[] = [];

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const jx =
        ((hash32(seed, col, row, 1201) / 4294967296) * 2 - 1) * jitterPx;
      const jy =
        ((hash32(seed, col, row, 2407) / 4294967296) * 2 - 1) * jitterPx;
      const x = (col + 0.5) * spacingPx + jx;
      const y = (row + 0.5) * spacingPx + jy;

      if (x < queryMinX || x >= queryMaxX || y < queryMinY || y >= queryMaxY) {
        continue;
      }

      const uSize = hash32(seed, col, row, 5501) / 4294967296;
      const sizeRank = sampleCanopySizeWeight(uSize);
      const canopyDiameter =
        canopyMinPx + sizeRank * (canopyMaxPx - canopyMinPx);
      const canopyRadius = canopyDiameter / 2;

      if (
        x < canopyRadius ||
        y < canopyRadius ||
        x > zone.width - canopyRadius ||
        y > zone.height - canopyRadius
      ) {
        continue;
      }
      if (spawnDistance(zone, x, y) < clearingRadius) continue;
      if (isInsideWater(collision, x, y, canopyRadius + 8)) continue;
      if (habitat?.isTreeAllowedAt && !habitat.isTreeAllowedAt(x, y, canopyRadius)) {
        continue;
      }

      // Check authored collision / canopy clearance
      let blockedByAuthored = false;
      for (const authored of nearbyAuthoredTrees) {
        const dist = Math.hypot(x - authored.x, y - authored.y);
        if (
          authored.trunkRadius > 0 &&
          dist < trunkRadiusPx + authored.trunkRadius + minGapPx
        ) {
          blockedByAuthored = true;
          break;
        }
        if (authored.canopyRadius > 0) {
          const minPair = minCanopyPairDistancePx(
            canopyRadius,
            authored.canopyRadius,
            ppm,
            spacingFactor,
            smallUnderLargeOverlap,
            largeMinDiameterM,
            smallMaxDiameterM
          );
          if (dist < minPair) {
            blockedByAuthored = true;
            break;
          }
        }
      }
      if (blockedByAuthored) continue;

      const organicNoise = fbm2D(x * clearingFreq, y * clearingFreq, seed + 1409, 3);
      const organicMask =
        clearingMinScale + (clearingMaxScale - clearingMinScale) * organicNoise;

      let desiredPackingOne: number;
      if (habitat?.targetPackingAt) {
        const p = habitat.targetPackingAt(x, y, canopyRadius);
        if (p === null || p <= 0) continue;
        desiredPackingOne = p * organicMask;
      } else {
        const localScaleAt = densityMultiplierAt
          ? Math.max(0, densityMultiplierAt(x, y))
          : 1;
        const baseTreesPerHa = baseDensityAt(x, y, densityConfig);
        // Normalize test_zone trees/ha to packing targets (forest ~0.60, field ~0.06)
        const normalized = Math.min(0.66, (baseTreesPerHa * 28) / 10_000);
        desiredPackingOne = normalized * localScaleAt * organicMask;
      }

      const pOne = packingToCandidatePassProb(desiredPackingOne, cellAreaM2);
      if (pOne <= 0) continue;
      const pMax = Math.min(1, pOne * maxMultiplier);
      const cellRank = hash32(seed, col, row, 8821) / 4294967296;
      if (cellRank >= pMax) continue;

      const inBaseline = cellRank <= pOne;
      const densityRank = pMax > 0 ? cellRank / pMax : 0;

      const random = mulberry32(
        (seed ^ (col * 374761393) ^ (row * 668265263)) >>> 0
      );
      const variant =
        vegetation.tree.variants[
          Math.floor(random() * vegetation.tree.variants.length)
        ];
      const treeSeed = Math.floor(random() * 1_000_000_000);
      const rotation = random() * Math.PI * 2;
      const winterBare = random() < vegetation.tree.winterBareChance;
      const snowCover = sampleTreeSnowCover(random());

      const tree: ZoneTreeDef = {
        id: `gen_t_${col}_${row}`,
        variant,
        x,
        y,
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
      };

      candidates.push({
        tree,
        tier: classifyCanopyTier(canopyDiameter, largeMinPx, mediumMinPx),
        inBaseline,
        priority: hash32(seed, col, row, 7793),
        col,
        row,
      });
    }
  }

  // Resolve in strict acceptance order:
  // 1) Baseline (<= 1x) before bonus (> 1x .. 1.5x) so slider up never moves/blocks 1x trees
  // 2) Large (>= 6 m) -> Medium (4-6 m) -> Small (3-4 m)
  // 3) Deterministic cell priority hash
  candidates.sort(
    (a, b) =>
      Number(a.inBaseline === false) - Number(b.inBaseline === false) ||
      a.tier - b.tier ||
      b.priority - a.priority ||
      a.row - b.row ||
      a.col - b.col
  );

  const bucketSize = canopyMaxPx;
  const acceptedBuckets = new Map<string, ZoneTreeDef[]>();
  const acceptedAll: ZoneTreeDef[] = [];

  for (const cand of candidates) {
    const t = cand.tree;
    const bx = Math.floor(t.x / bucketSize);
    const by = Math.floor(t.y / bucketSize);
    let blocked = false;

    for (let dy = -1; dy <= 1 && !blocked; dy++) {
      for (let dx = -1; dx <= 1 && !blocked; dx++) {
        const bucket = acceptedBuckets.get(`${bx + dx}:${by + dy}`);
        if (!bucket) continue;
        for (const other of bucket) {
          const dist = Math.hypot(t.x - other.x, t.y - other.y);
          if (dist < t.trunkRadius + other.trunkRadius + minGapPx) {
            blocked = true;
            break;
          }
          const minPair = minCanopyPairDistancePx(
            t.canopyRadius,
            other.canopyRadius,
            ppm,
            spacingFactor,
            smallUnderLargeOverlap,
            largeMinDiameterM,
            smallMaxDiameterM
          );
          if (dist < minPair) {
            blocked = true;
            break;
          }
        }
      }
    }

    if (blocked) continue;
    acceptedAll.push(t);
    const key = `${bx}:${by}`;
    const bucket = acceptedBuckets.get(key);
    if (bucket) bucket.push(t);
    else acceptedBuckets.set(key, [t]);
  }

  // Keep only trees centered inside this chunk, sorted ascending by canopy radius then y
  const chunkTrees: ZoneTreeDef[] = [];
  for (const tree of acceptedAll) {
    if (tree.x >= minX && tree.x < maxX && tree.y >= minY && tree.y < maxY) {
      chunkTrees.push(tree);
    }
  }

  // --- Item 4: Habitat-driven shrubs & berry ground carpets (no collision) ---
  const bushSpacingM = Math.max(1.2, vegetation.bush.lattice.spacingM);
  const bushSpacingPx = metersToPixels(bushSpacingM, ppm);
  const bushJitterPx = Math.min(
    bushSpacingPx * 0.44,
    metersToPixels(vegetation.bush.lattice.jitterM, ppm)
  );
  const bushMinPx = metersToPixels(vegetation.bush.diameterM.min, ppm);
  const bushMaxPx = metersToPixels(vegetation.bush.diameterM.max, ppm);

  const bMinCol = Math.floor(minX / bushSpacingPx);
  const bMaxCol = Math.ceil(maxX / bushSpacingPx);
  const bMinRow = Math.floor(minY / bushSpacingPx);
  const bMaxRow = Math.ceil(maxY / bushSpacingPx);

  const tallShoreMinM = vegetation.bush.tallShoreMinM ?? 3;
  const tallShoreMaxM = vegetation.bush.tallShoreMaxM ?? 10;
  const beachNoVegMaxM = vegetation.bush.beachNoVegMaxM ?? 5;
  const beachShrubMaxM = vegetation.bush.beachShrubMaxM ?? 20;

  const shrubs: ZoneTreeDef[] = [];
  const covRadiusPx = metersToPixels(5, ppm);
  const covAreaPx2 = Math.PI * covRadiusPx * covRadiusPx;

  for (let row = bMinRow; row <= bMaxRow; row++) {
    for (let col = bMinCol; col <= bMaxCol; col++) {
      const jx =
        ((hash32(seed, col, row, 3307) / 4294967296) * 2 - 1) * bushJitterPx;
      const jy =
        ((hash32(seed, col, row, 4409) / 4294967296) * 2 - 1) * bushJitterPx;
      const x = (col + 0.5) * bushSpacingPx + jx;
      const y = (row + 0.5) * bushSpacingPx + jy;

      if (x < minX || x >= maxX || y < minY || y >= maxY) continue;

      const uSize = hash32(seed, col, row, 6607) / 4294967296;
      let bushDiameter = bushMinPx + uSize * (bushMaxPx - bushMinPx);
      let bushRadius = bushDiameter / 2;

      if (
        x < bushRadius ||
        y < bushRadius ||
        x > zone.width - bushRadius ||
        y > zone.height - bushRadius
      ) {
        continue;
      }
      if (spawnDistance(zone, x, y) < clearingRadius) continue;
      if (isInsideWater(collision, x, y, bushRadius + 4)) continue;
      if (habitat?.isShrubAllowedAt && !habitat.isShrubAllowedAt(x, y, bushRadius)) {
        continue;
      }

      // Compute local canopy coverage within 5 m
      const bx = Math.floor(x / bucketSize);
      const by = Math.floor(y / bucketSize);
      let coveredArea = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bucket = acceptedBuckets.get(`${bx + dx}:${by + dy}`);
          if (!bucket) continue;
          for (const tree of bucket) {
            const dist = Math.hypot(x - tree.x, y - tree.y);
            if (dist < tree.canopyRadius + covRadiusPx * 0.45) {
              coveredArea += Math.PI * tree.canopyRadius * tree.canopyRadius * 0.55;
            }
          }
        }
      }
      const localCanopyCoverage = Math.min(1, coveredArea / covAreaPx2);

      const terrainId = habitat?.terrainIdAt ? habitat.terrainIdAt(x, y) : null;
      const waterDistM = habitat?.waterDistanceMAt
        ? habitat.waterDistanceMAt(x, y)
        : null;
      const beachDistM = habitat?.beachCoastDistanceMAt
        ? habitat.beachCoastDistanceMAt(x, y)
        : null;
      const fieldDistM = habitat?.fieldDistanceMAt
        ? habitat.fieldDistanceMAt(x, y)
        : null;
      const windfallFactor = habitat?.windfallFactorAt
        ? habitat.windfallFactorAt(x, y)
        : 0;

      // Hard waterline & beach 0-5 m exclusions
      if (terrainId === 0 || terrainId === 1 || terrainId === 3 || terrainId === 4) {
        continue;
      }
      if (terrainId === 2) continue;
      if (waterDistM !== null && waterDistM < tallShoreMinM) continue;
      if (beachDistM !== null && beachDistM < beachNoVegMaxM) continue;

      // Inverse relationship with local canopy coverage + habitat modifiers
      let shrubOdds = 0.06 + (1 - localCanopyCoverage) * 0.19;
      let species: ShrubSpeciesId;
      const spRoll = hash32(seed, col, row, 9103) / 4294967296;

      if (
        beachDistM !== null &&
        beachDistM >= beachNoVegMaxM &&
        beachDistM < beachShrubMaxM
      ) {
        // 5-20 m beach band: low coastal shrubs & heath
        shrubOdds = 0.24;
        species = pickWeightedSpecies(
          [
            ['juniper', 0.52],
            ['dwarf_birch', 0.28],
            ['cranberry', 0.2],
          ],
          spRoll
        );
        bushDiameter = metersToPixels(0.9 + uSize * 0.7, ppm);
        bushRadius = bushDiameter / 2;
      } else if (
        waterDistM !== null &&
        waterDistM >= tallShoreMinM &&
        waterDistM < tallShoreMaxM
      ) {
        // 3-10 m river/lake shore: tall shrubs only (vidoeiro-anao, salgueiro)
        shrubOdds = 0.42;
        species = pickWeightedSpecies(
          [
            ['willow', 0.56],
            ['dwarf_birch', 0.44],
          ],
          spRoll
        );
        bushDiameter = metersToPixels(1.5 + uSize * 1.0, ppm);
        bushRadius = bushDiameter / 2;
      } else if (terrainId === 11) {
        // Burnt area: pioneer regrowth shrubs
        shrubOdds = 0.34;
        species = pickWeightedSpecies(
          [
            ['dwarf_birch', 0.45],
            ['bilberry', 0.32],
            ['juniper', 0.23],
          ],
          spRoll
        );
      } else if (windfallFactor > 0.05) {
        // Windfall clearings: abundant regrowth
        shrubOdds = Math.min(0.48, shrubOdds + 0.22 * windfallFactor + 0.08);
        species = pickWeightedSpecies(
          [
            ['dwarf_birch', 0.36],
            ['juniper', 0.24],
            ['bilberry', 0.28],
            ['cranberry', 0.12],
          ],
          spRoll
        );
      } else if (terrainId === 5) {
        // Peat bog margins
        shrubOdds = 0.34;
        species = pickWeightedSpecies(
          [
            ['cranberry', 0.38],
            ['willow', 0.26],
            ['dwarf_birch', 0.22],
            ['bilberry', 0.14],
          ],
          spRoll
        );
      } else if (terrainId === 9) {
        // Shallow-soil slopes
        shrubOdds = 0.30;
        species = pickWeightedSpecies(
          [
            ['juniper', 0.44],
            ['bilberry', 0.32],
            ['dwarf_birch', 0.24],
          ],
          spRoll
        );
      } else if (terrainId === 8) {
        // Closed taiga interior vs forest edge
        const isEdge = fieldDistM !== null && fieldDistM <= 14;
        shrubOdds = isEdge ? 0.30 : Math.max(0.05, shrubOdds * 0.58);
        species = isEdge
          ? pickWeightedSpecies(
              [
                ['dwarf_birch', 0.34],
                ['juniper', 0.28],
                ['bilberry', 0.26],
                ['cranberry', 0.12],
              ],
              spRoll
            )
          : pickWeightedSpecies(
              [
                ['bilberry', 0.46],
                ['cranberry', 0.28],
                ['juniper', 0.18],
                ['dwarf_birch', 0.08],
              ],
              spRoll
            );
      } else {
        // Mixed forest, field/clearing, ridge, or test_zone
        const isEdge = fieldDistM !== null && fieldDistM <= 14;
        if (isEdge) shrubOdds = Math.min(0.4, shrubOdds + 0.12);
        species = pickWeightedSpecies(
          [
            ['dwarf_birch', 0.3],
            ['juniper', 0.25],
            ['bilberry', 0.24],
            ['cranberry', 0.12],
            ['willow', 0.09],
          ],
          spRoll
        );
      }

      if (species === 'bilberry' || species === 'cranberry') {
        // Low ground-carpet patches
        bushDiameter = metersToPixels(0.85 + uSize * 0.75, ppm);
        bushRadius = bushDiameter / 2;
      }

      const localScaleAt = densityMultiplierAt
        ? Math.max(0.25, Math.min(1.5, densityMultiplierAt(x, y)))
        : 1;
      const finalProb = Math.min(0.72, shrubOdds * (0.75 + 0.25 * localScaleAt));
      const rank = hash32(seed, col, row, 7193) / 4294967296;
      if (rank >= finalProb) continue;

      const random = mulberry32(
        (seed ^ (col * 1597334677) ^ (row * 3812015801)) >>> 0
      );

      shrubs.push({
        id: `gen_b_${col}_${row}`,
        variant: speciesToFallbackVariant(species),
        species,
        x,
        y,
        trunkRadius: 0,
        trunkDiameter: 0,
        canopyRadius: bushRadius,
        canopyDiameter: bushDiameter,
        seed: Math.floor(random() * 1_000_000_000),
        rotation: random() * Math.PI * 2,
        winterBare: species === 'dwarf_birch' || species === 'willow',
        snowCover: sampleTreeSnowCover(random()),
        kind: 'bush',
        blocksMovement: vegetation.bush.blocksMovement,
        densityRank: rank / Math.max(0.01, finalProb),
        source: 'generated',
      });
    }
  }

  // Sort canopies strictly by ascending diameter, tie-broken by y then x
  // (small canopies always render underneath large canopies, never above them).
  chunkTrees.sort(
    (a, b) =>
      (a.canopyDiameter ?? a.canopyRadius * 2) -
        (b.canopyDiameter ?? b.canopyRadius * 2) ||
      a.y - b.y ||
      a.x - b.x
  );

  // Ground-carpet berries first, then low/tall shrubs, then trees ascending by radius
  shrubs.sort((a, b) => {
    const aCarpet = a.species === 'bilberry' || a.species === 'cranberry' ? 0 : 1;
    const bCarpet = b.species === 'bilberry' || b.species === 'cranberry' ? 0 : 1;
    return (
      aCarpet - bCarpet ||
      (a.canopyDiameter ?? a.canopyRadius * 2) -
        (b.canopyDiameter ?? b.canopyRadius * 2) ||
      a.y - b.y ||
      a.x - b.x
    );
  });

  return [...shrubs, ...chunkTrees];
}
