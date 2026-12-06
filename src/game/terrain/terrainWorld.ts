import { normalizeAngle } from '../characterBody';
import type {
  CollisionCatalog,
  MovementCatalog,
  TerrainDensityCatalog,
  TerrainSpeedCatalog,
  TreeSeasonId,
  VegetationCatalog,
  WaterBodyDef,
  ZoneDef,
  ZoneObstacleDef,
  ZonePropDef,
  ZoneTreeDef,
} from '../dataValidator';
import { generateChunk } from './chunkGenerator';
import {
  generateFixedMapChunk,
  populateFixedMapVegetation,
} from './fixedMapChunkGenerator';
import { chunkKey } from './rng';
import { SpatialHash } from './spatialHash';
import type {
  TerrainChunk,
  TerrainSeasonProfile,
  TerrainStats,
} from './terrainTypes';
import { TERRAIN_MATERIAL_NAMES, type TerrainMaterialName } from './terrainTypes';
import { computePathMap, type PathMapResult } from '../vegetation/pathMap';
import { generateVegetationForChunk } from '../vegetation/vegetationGenerator';
import type {
  CampElementDef,
  FallenLogDef,
  FixedMapData,
  LuggageDef,
  RavineBridgeDef,
  TerrainMapEntry,
  VehiclePartDef,
} from '../mapValidator';
import {
  getTerrainEntry,
  isFixedMapWalkable,
  sampleDensity,
  sampleTerrainId,
  sampleZona,
} from '../mapLoader';

const DEFAULT_CHUNK_SIZE = 512;

export interface StaticCircleCollider {
  id: string;
  x: number;
  y: number;
  radius: number;
  kind: 'prop' | 'water';
}

export interface TerrainCatalogs {
  vegetation: VegetationCatalog;
  collision: CollisionCatalog;
  density: TerrainDensityCatalog;
  movement: MovementCatalog;
  terrainSpeed: TerrainSpeedCatalog;
  /** Present for authored fixed maps; absent for the procedural test zone. */
  fixedMap?: FixedMapData;
}

export interface FixedMapInfo {
  mapId: string;
  blockX: number;
  blockY: number;
  metersX: number;
  metersY: number;
  terrainId: number;
  terrainName: TerrainMapEntry['name'];
  densityRaw: number;
  insideZone: boolean;
}

export interface FixedMapChunkDecor {
  logs: FallenLogDef[];
  bridges: RavineBridgeDef[];
  vehicleParts: VehiclePartDef[];
  luggage: LuggageDef[];
  camp: CampElementDef[];
}

const EMPTY_DECOR: FixedMapChunkDecor = {
  logs: [],
  bridges: [],
  vehicleParts: [],
  luggage: [],
  camp: [],
};

export interface VegetationPassageState {
  speedMultiplier: number;
  squeezing: boolean;
  sidewaysAngle: number | null;
}

function obstacleBounds(obstacle: ZoneObstacleDef): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  radius: number;
} {
  if (obstacle.kind === 'rect') {
    return {
      minX: obstacle.x,
      minY: obstacle.y,
      maxX: obstacle.x + obstacle.width,
      maxY: obstacle.y + obstacle.height,
      radius: Math.hypot(obstacle.width, obstacle.height) / 2,
    };
  }
  return {
    minX: obstacle.x - obstacle.radius,
    minY: obstacle.y - obstacle.radius,
    maxX: obstacle.x + obstacle.radius,
    maxY: obstacle.y + obstacle.radius,
    radius: obstacle.radius,
  };
}

/**
 * Unified, Phaser-free view of a zone's world:
 * - authored trees/props/obstacles are bucketed by chunk;
 * - generated chunk data is deterministic and cached lazily;
 * - collision queries only touch nearby chunks.
 *
 * The renderer and the simulation consume the same instance so visuals and
 * colliders can never disagree.
 */
export class TerrainWorld {
  readonly chunkSize: number;
  readonly hasGenerator: boolean;
  readonly seed: number;

  private readonly zone: ZoneDef;
  private readonly catalogs?: TerrainCatalogs;
  private readonly chunks = new Map<string, TerrainChunk>();
  private readonly authoredTreesByChunk = new Map<string, ZoneTreeDef[]>();
  private readonly authoredPropsByChunk = new Map<string, ZonePropDef[]>();
  private readonly obstaclesByChunk = new Map<string, ZoneObstacleDef[]>();
  private readonly staticTrees = new SpatialHash<ZoneTreeDef>(256);
  private readonly staticObstacles = new SpatialHash<ZoneObstacleDef>(384);
  private readonly propColliderHash = new SpatialHash<StaticCircleCollider>(256);
  private readonly propColliders: StaticCircleCollider[] = [];
  private readonly waterColliders: StaticCircleCollider[] = [];
  private readonly insertedColliderIds = new Set<string>();
  private readonly maxObstacleRadius: number;
  private readonly totalChunksX: number;
  private readonly totalChunksY: number;
  private readonly fixedMap?: FixedMapData;
  private readonly fixedLogsByChunk = new Map<string, FallenLogDef[]>();
  private readonly fixedBridgesByChunk = new Map<string, RavineBridgeDef[]>();
  private readonly fixedPartsByChunk = new Map<string, VehiclePartDef[]>();
  private readonly fixedLuggageByChunk = new Map<string, LuggageDef[]>();
  private readonly fixedCampByChunk = new Map<string, CampElementDef[]>();
  private readonly fixedLogHash = new SpatialHash<FallenLogDef>(256);
  private densityMultiplier: number;

  constructor(zone: ZoneDef, catalogs?: TerrainCatalogs) {
    this.zone = zone;
    this.catalogs = catalogs;
    this.fixedMap = catalogs?.fixedMap;
    this.hasGenerator = Boolean(zone.generator);
    this.seed = zone.generator?.seed ?? 0;
    this.chunkSize = zone.generator?.chunkSize ?? DEFAULT_CHUNK_SIZE;
    this.totalChunksX = Math.ceil(zone.width / this.chunkSize);
    this.totalChunksY = Math.ceil(zone.height / this.chunkSize);
    this.densityMultiplier = catalogs?.density.multiplier.default ?? 1;

    let maxObstacleRadius = 0;

    for (const tree of zone.trees) {
      const cx = Math.floor(tree.x / this.chunkSize);
      const cy = Math.floor(tree.y / this.chunkSize);
      this.pushToBucket(this.authoredTreesByChunk, chunkKey(cx, cy), tree);
      this.staticTrees.insert(tree.x, tree.y, tree.trunkRadius, tree);
    }

    for (const prop of zone.props) {
      const cx = Math.floor(prop.x / this.chunkSize);
      const cy = Math.floor(prop.y / this.chunkSize);
      this.pushToBucket(this.authoredPropsByChunk, chunkKey(cx, cy), prop);
      this.registerPropCollider(prop);
    }

    for (const obstacle of zone.obstacles) {
      const bounds = obstacleBounds(obstacle);
      maxObstacleRadius = Math.max(maxObstacleRadius, bounds.radius);
      this.staticObstacles.insert(
        obstacle.x + (obstacle.kind === 'rect' ? obstacle.width / 2 : 0),
        obstacle.y + (obstacle.kind === 'rect' ? obstacle.height / 2 : 0),
        bounds.radius,
        obstacle
      );

      const minCx = Math.floor(bounds.minX / this.chunkSize);
      const maxCx = Math.floor(bounds.maxX / this.chunkSize);
      const minCy = Math.floor(bounds.minY / this.chunkSize);
      const maxCy = Math.floor(bounds.maxY / this.chunkSize);
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          this.pushToBucket(this.obstaclesByChunk, chunkKey(cx, cy), obstacle);
        }
      }
    }

    this.maxObstacleRadius = maxObstacleRadius;

    const waterBodies = catalogs?.collision.water.bodies ?? [];
    for (let i = 0; i < waterBodies.length; i++) {
      const body = waterBodies[i];
      if (body.kind === 'circle') {
        this.waterColliders.push({
          id: `water_${i}`,
          x: body.x,
          y: body.y,
          radius: body.radius,
          kind: 'water',
        });
      }
    }

    if (this.fixedMap) {
      this.indexFixedMapDecor(this.fixedMap);
    }
  }

  private insertDecorIntoChunks<T>(
    target: Map<string, T[]>,
    item: T,
    x: number,
    y: number,
    radius: number
  ): void {
    const minCx = Math.floor((x - radius) / this.chunkSize);
    const maxCx = Math.floor((x + radius) / this.chunkSize);
    const minCy = Math.floor((y - radius) / this.chunkSize);
    const maxCy = Math.floor((y + radius) / this.chunkSize);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        this.pushToBucket(target, chunkKey(cx, cy), item);
      }
    }
  }

  private indexFixedMapDecor(map: FixedMapData): void {
    for (const log of map.logs) {
      const radius = log.lengthPx / 2 + log.radiusPx;
      this.insertDecorIntoChunks(this.fixedLogsByChunk, log, log.x, log.y, radius);
      this.fixedLogHash.insert(log.x, log.y, radius, log);
    }
    for (const ravine of map.ravinas) {
      for (const bridge of ravine.bridges) {
        this.insertDecorIntoChunks(
          this.fixedBridgesByChunk,
          bridge,
          bridge.x,
          bridge.y,
          bridge.lengthPx / 2
        );
      }
    }
    for (const part of map.vehicleParts) {
      this.insertDecorIntoChunks(this.fixedPartsByChunk, part, part.x, part.y, 340);
    }
    for (const bag of map.luggage) {
      this.insertDecorIntoChunks(this.fixedLuggageByChunk, bag, bag.x, bag.y, 64);
    }
    for (const element of map.camp) {
      this.insertDecorIntoChunks(this.fixedCampByChunk, element, element.x, element.y, 220);
    }
  }

  hasFixedMap(): boolean {
    return Boolean(this.fixedMap);
  }

  getFixedMap(): FixedMapData | undefined {
    return this.fixedMap;
  }

  getFixedChunkDecor(cx: number, cy: number): FixedMapChunkDecor {
    if (!this.fixedMap) return EMPTY_DECOR;
    const key = chunkKey(cx, cy);
    return {
      logs: this.fixedLogsByChunk.get(key) ?? [],
      bridges: this.fixedBridgesByChunk.get(key) ?? [],
      vehicleParts: this.fixedPartsByChunk.get(key) ?? [],
      luggage: this.fixedLuggageByChunk.get(key) ?? [],
      camp: this.fixedCampByChunk.get(key) ?? [],
    };
  }

  getFixedMapInfoAt(x: number, y: number): FixedMapInfo | null {
    const map = this.fixedMap;
    if (!map) return null;
    if (x < 0 || y < 0 || x >= map.widthPx || y >= map.heightPx) return null;
    const blockX = Math.floor(x / map.blockSizePx);
    const blockY = Math.floor(y / map.blockSizePx);
    const terrainId = sampleTerrainId(map, x, y) ?? 0;
    const entry = getTerrainEntry(map, terrainId);
    return {
      mapId: map.id,
      blockX,
      blockY,
      metersX: x / 40,
      metersY: y / 40,
      terrainId,
      terrainName: entry?.name ?? { 'pt-BR': '—', en: '—' },
      densityRaw: sampleDensity(map, x, y) ?? 0,
      insideZone: sampleZona(map, x, y) === 1,
    };
  }

  getFixedSpeedMultiplierAt(x: number, y: number): number | null {
    const map = this.fixedMap;
    if (!map) return null;
    const terrainId = sampleTerrainId(map, x, y);
    if (terrainId === null) return null;
    return getTerrainEntry(map, terrainId)?.speedMultiplier ?? null;
  }

  /**
   * Fixed-map safety net: outside `zona.raw === 1`, blocked terrain ids, and
   * ravine bands (except bridges) are impassable. Samples the body footprint so
   * the player cannot clip a blocked block with their centre.
   */
  isPositionWalkable(x: number, y: number, radiusPx: number): boolean {
    const map = this.fixedMap;
    if (!map) {
      return x >= 0 && y >= 0 && x <= this.zone.width && y <= this.zone.height;
    }
    if (!isFixedMapWalkable(map, x, y)) return false;
    const r = Math.max(1, radiusPx * 0.7);
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
      [r * 0.7071, r * 0.7071],
      [-r * 0.7071, r * 0.7071],
      [r * 0.7071, -r * 0.7071],
      [-r * 0.7071, -r * 0.7071],
    ];
    for (const [dx, dy] of offsets) {
      const sampleX = x + dx;
      const sampleY = y + dy;
      if (!isFixedMapWalkable(map, sampleX, sampleY)) return false;
      // The high-density frontier is now an invisible collision barrier.
      if ((sampleDensity(map, sampleX, sampleY) ?? 0) >= map.rules.wallDensityThreshold) return false;
    }
    return true;
  }

  queryLogsNear(x: number, y: number, radius: number): FallenLogDef[] {
    if (!this.fixedMap) return [];
    return this.fixedLogHash.query(x, y, radius);
  }

  private pushToBucket<T>(map: Map<string, T[]>, key: string, item: T): void {
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(key, [item]);
    }
  }

  private registerPropCollider(prop: ZonePropDef): void {
    const collision = this.catalogs?.collision;
    const vegetation = this.catalogs?.vegetation;
    if (!collision || !vegetation) return;
    const blocking = collision.blockingProps[prop.sprite];
    if (!blocking) return;

    const id = `prop_${prop.id}`;
    if (this.insertedColliderIds.has(id)) return;
    this.insertedColliderIds.add(id);

    const radius =
      blocking.radiusM * vegetation.scale.pixelsPerMeter * prop.scale;
    const collider: StaticCircleCollider = {
      id,
      x: prop.x,
      y: prop.y,
      radius,
      kind: 'prop',
    };
    this.propColliders.push(collider);
    this.propColliderHash.insert(prop.x, prop.y, radius, collider);
  }

  getZone(): ZoneDef {
    return this.zone;
  }

  getCatalogs(): TerrainCatalogs | undefined {
    return this.catalogs;
  }

  get totalChunks(): number {
    return this.totalChunksX * this.totalChunksY;
  }

  get chunkCountX(): number {
    return this.totalChunksX;
  }

  get chunkCountY(): number {
    return this.totalChunksY;
  }

  getDensityMultiplier(): number {
    return this.densityMultiplier;
  }

  getMaxDensityMultiplier(): number {
    return this.catalogs?.density.multiplier.max ?? 1;
  }

  setDensityMultiplier(multiplier: number): number {
    const min = this.catalogs?.density.multiplier.min ?? 1;
    const max = this.catalogs?.density.multiplier.max ?? 1;
    this.densityMultiplier = Math.max(min, Math.min(max, multiplier));
    return this.densityMultiplier;
  }

  isTreeActive(tree: ZoneTreeDef, multiplier = this.densityMultiplier): boolean {
    if (tree.densityRank === undefined) return true;
    const max = this.getMaxDensityMultiplier();
    if (max <= 0) return true;
    return tree.densityRank <= multiplier / max + 1e-9;
  }

  isInside(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.totalChunksX && cy < this.totalChunksY;
  }

  getChunk(cx: number, cy: number): TerrainChunk | null {
    if (!this.isInside(cx, cy)) return null;

    const key = chunkKey(cx, cy);
    const cached = this.chunks.get(key);
    if (cached) return cached;

    let chunk: TerrainChunk;

    if (this.fixedMap) {
      chunk = generateFixedMapChunk(
        this.fixedMap,
        this.zone,
        cx,
        cy,
        this.chunkSize,
        this.zone.generator?.tileSize ?? 16
      );
      if (this.catalogs) {
        populateFixedMapVegetation(
          {
            zone: this.zone,
            map: this.fixedMap,
            vegetation: this.catalogs.vegetation,
            collision: this.catalogs.collision,
            density: this.catalogs.density,
          },
          chunk
        );
      }
    } else {
      chunk = generateChunk(
        this.zone,
        cx,
        cy,
        this.chunkSize,
        this.zone.generator?.tileSize,
        {
          skipTrees: Boolean(this.catalogs && this.zone.generator),
          waterBodies: this.catalogs?.collision.water.bodies,
        }
      );

      if (this.catalogs && this.zone.generator) {
        chunk.trees = generateVegetationForChunk(
          {
            zone: this.zone,
            vegetation: this.catalogs.vegetation,
            collision: this.catalogs.collision,
            density: this.catalogs.density,
          },
          chunk
        );
      }
    }

    const authoredTrees = this.authoredTreesByChunk.get(key);
    if (authoredTrees) chunk.trees.push(...authoredTrees);

    const authoredProps = this.authoredPropsByChunk.get(key);
    if (authoredProps) chunk.props.push(...authoredProps);

    const obstacles = this.obstaclesByChunk.get(key);
    if (obstacles) chunk.obstacles.push(...obstacles);

    for (const prop of chunk.props) {
      if (prop.id.startsWith('gen_')) {
        this.registerPropCollider(prop);
      }
    }

    this.chunks.set(key, chunk);
    return chunk;
  }

  getChunkAt(x: number, y: number): TerrainChunk | null {
    return this.getChunk(
      Math.floor(x / this.chunkSize),
      Math.floor(y / this.chunkSize)
    );
  }

  /** Samples the per-tile ground material under a world position. */
  getTerrainMaterialAt(x: number, y: number): TerrainMaterialName | null {
    const chunk = this.getChunkAt(x, y);
    if (!chunk) return null;
    const tx = Math.max(
      0,
      Math.min(
        chunk.tilesPerSide - 1,
        Math.floor((x - chunk.originX) / chunk.tileSize)
      )
    );
    const ty = Math.max(
      0,
      Math.min(
        chunk.tilesPerSide - 1,
        Math.floor((y - chunk.originY) / chunk.tileSize)
      )
    );
    return TERRAIN_MATERIAL_NAMES[
      chunk.materials[ty * chunk.tilesPerSide + tx] as 0 | 1 | 2 | 3
    ];
  }

  /** Effective snow coverage (0..1) after applying the season snow cover. */
  getSnowCoverAt(x: number, y: number, season: TreeSeasonId): number {
    const chunk = this.getChunkAt(x, y);
    if (!chunk) return 0;
    const tx = Math.max(
      0,
      Math.min(
        chunk.tilesPerSide - 1,
        Math.floor((x - chunk.originX) / chunk.tileSize)
      )
    );
    const ty = Math.max(
      0,
      Math.min(
        chunk.tilesPerSide - 1,
        Math.floor((y - chunk.originY) / chunk.tileSize)
      )
    );
    const tileSnow = chunk.snowMask[ty * chunk.tilesPerSide + tx] / 255;
    return tileSnow * this.getSeasonProfile(season).snowCover;
  }

  /** Returns candidate trees whose collision trunk can reach the query circle. */
  queryTreesNear(
    x: number,
    y: number,
    radius: number,
    multiplier = this.densityMultiplier
  ): ZoneTreeDef[] {
    const found = new Map<string, ZoneTreeDef>();

    for (const tree of this.staticTrees.query(x, y, radius)) {
      if (!this.isTreeActive(tree, multiplier)) continue;
      found.set(tree.id, tree);
    }

    const minCx = Math.floor((x - radius) / this.chunkSize);
    const maxCx = Math.floor((x + radius) / this.chunkSize);
    const minCy = Math.floor((y - radius) / this.chunkSize);
    const maxCy = Math.floor((y + radius) / this.chunkSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const chunk = this.getChunk(cx, cy);
        if (!chunk) continue;
        for (const tree of chunk.trees) {
          if (found.has(tree.id)) continue;
          if (!this.isTreeActive(tree, multiplier)) continue;
          if (Math.hypot(tree.x - x, tree.y - y) <= radius + tree.trunkRadius) {
            found.set(tree.id, tree);
          }
        }
      }
    }

    return Array.from(found.values());
  }

  queryObstaclesNear(x: number, y: number, radius: number): ZoneObstacleDef[] {
    return this.staticObstacles.query(x, y, radius + this.maxObstacleRadius);
  }

  queryPropCollidersNear(
    x: number,
    y: number,
    radius: number
  ): StaticCircleCollider[] {
    return this.propColliderHash.query(x, y, radius);
  }

  queryWaterNear(
    x: number,
    y: number,
    radius: number
  ): StaticCircleCollider[] {
    const water = this.catalogs?.collision.water;
    if (!water?.blocks) return [];
    const found: StaticCircleCollider[] = [];
    for (const collider of this.waterColliders) {
      if (
        Math.hypot(collider.x - x, collider.y - y) <=
        radius + collider.radius
      ) {
        found.push(collider);
      }
    }
    return found;
  }

  getWaterRects(): Array<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    const water = this.catalogs?.collision.water;
    if (water && !water.blocks) return [];
    const bodies = water?.bodies ?? [];
    return bodies
      .filter((body) => body.kind === 'rect')
      .map((body) => ({
        x: body.x,
        y: body.y,
        width: body.width,
        height: body.height,
      }));
  }

  getWaterBodies(): WaterBodyDef[] {
    return this.catalogs?.collision.water.bodies ?? [];
  }

  getWaterCircles(): StaticCircleCollider[] {
    return this.waterColliders;
  }

  /**
   * Local passage state when the player is squeezing through a gap whose free
   * space is between the difficult and normal thresholds. Returns the halved
   * speed and a sideways torso angle aligned with the narrow chest-to-back axis.
   */
  getVegetationPassageState(
    x: number,
    y: number,
    facingAngle = 0
  ): VegetationPassageState {
    const collision = this.catalogs?.collision;
    const vegetation = this.catalogs?.vegetation;
    if (!collision || !vegetation) {
      return { speedMultiplier: 1, squeezing: false, sidewaysAngle: null };
    }

    const ppm = vegetation.scale.pixelsPerMeter;
    const difficultMin = collision.gaps.difficultMinM * ppm;
    const normalMin = collision.gaps.normalMinM * ppm;
    const passageRadius = collision.player.passageRadiusM * ppm;
    const maxTrunk = vegetation.tree.trunkRadiusM * ppm;

    const candidates = this.queryTreesNear(
      x,
      y,
      normalMin + maxTrunk * 2 + passageRadius * 2 + 24,
      this.densityMultiplier
    )
      .filter(
        (tree) => tree.blocksMovement !== false && tree.trunkRadius > 0
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)
      )
      .slice(0, 12);

    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      for (let j = i + 1; j < candidates.length; j++) {
        const b = candidates[j];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby;
        if (len2 <= 0) continue;
        const centerDistance = Math.sqrt(len2);
        const gap = centerDistance - a.trunkRadius - b.trunkRadius;
        if (gap < difficultMin || gap >= normalMin) continue;

        const t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
        if (t < 0 || t > 1) continue;
        const projectedX = a.x + abx * t;
        const projectedY = a.y + aby * t;
        const perpendicular = Math.hypot(x - projectedX, y - projectedY);
        if (perpendicular <= gap / 2 + passageRadius + 2) {
          const lineAngle = normalizeAngle(Math.atan2(aby, abx));
          const oppositeAngle = normalizeAngle(lineAngle + Math.PI);
          const diffPrimary = Math.abs(normalizeAngle(lineAngle - facingAngle));
          const diffOpposite = Math.abs(
            normalizeAngle(oppositeAngle - facingAngle)
          );
          const sidewaysAngle =
            diffPrimary <= diffOpposite ? lineAngle : oppositeAngle;
          return {
            speedMultiplier: collision.gaps.difficultSpeedMultiplier,
            squeezing: true,
            sidewaysAngle,
          };
        }
      }
    }

    return { speedMultiplier: 1, squeezing: false, sidewaysAngle: null };
  }

  /**
   * Local speed penalty when the player is squeezing through a gap whose free
   * space is between the difficult and normal thresholds.
   */
  getVegetationSpeedMultiplier(x: number, y: number): number {
    return this.getVegetationPassageState(x, y).speedMultiplier;
  }

  getAllTrees(multiplier = this.densityMultiplier): ZoneTreeDef[] {
    const trees: ZoneTreeDef[] = [];
    for (let cy = 0; cy < this.totalChunksY; cy++) {
      for (let cx = 0; cx < this.totalChunksX; cx++) {
        const chunk = this.getChunk(cx, cy);
        if (!chunk) continue;
        for (const tree of chunk.trees) {
          if (this.isTreeActive(tree, multiplier)) {
            trees.push(tree);
          }
        }
      }
    }
    return trees;
  }

  computePathMap(
    multiplier = this.densityMultiplier,
    gridPxOverride?: number
  ): PathMapResult {
    if (this.fixedMap) {
      // A 1760 x 1440 m grid at 0.1 m would allocate ~254 M cells. The fixed
      // map is rendered/streamed chunk by chunk, so the debug path map is not
      // generated for it.
      const gridPx = gridPxOverride ?? 160;
      return {
        cols: 1,
        rows: 1,
        gridPx,
        state: new Uint8Array([0]),
        reachableCells: 0,
        walkableCells: 0,
        totalCells: 0,
        percentageOfWalkable: 0,
        percentageOfWorld: 0,
      };
    }
    const collision = this.catalogs?.collision;
    const vegetation = this.catalogs?.vegetation;
    const ppm = vegetation?.scale.pixelsPerMeter ?? 40;
    const gridPx =
      gridPxOverride ??
      (collision ? collision.pathfinding.gridM * ppm : 4);
    const bodyRadiusPx = collision
      ? collision.pathfinding.bodyRadiusM * ppm
      : this.zone.playerCollisionRadius;
    const waterBlocks = collision?.water.blocks ?? true;
    const circles = waterBlocks
      ? [...this.propColliders, ...this.waterColliders]
      : this.propColliders;

    return computePathMap({
      worldWidth: this.zone.width,
      worldHeight: this.zone.height,
      spawnX: this.zone.spawn.x,
      spawnY: this.zone.spawn.y,
      gridPx,
      bodyRadiusPx,
      trees: this.getAllTrees(multiplier),
      circles,
      rects: waterBlocks ? this.getWaterRects() : [],
      obstacles: this.zone.obstacles,
    });
  }

  getSeasonProfile(season: TreeSeasonId): TerrainSeasonProfile {
    const generator = this.zone.generator;
    if (generator) {
      return {
        id: season,
        palette: generator.seasonPalettes[season],
        snowCover: generator.snowCover[season] ?? 0,
      };
    }

    return {
      id: season,
      palette: {
        base: this.zone.palette.ground,
        accent: this.zone.palette.groundAccent,
        moss: this.zone.palette.ground,
        soil: this.zone.palette.ground,
        litter: this.zone.palette.groundAccent,
        snow: '#E7EEF3',
      },
      snowCover: 0,
    };
  }

  getAccentRadius(): number {
    return this.zone.generator?.clearingRadius ?? 290;
  }

  getStats(): TerrainStats {
    return {
      generatedChunks: this.chunks.size,
      authoredTrees: this.zone.trees.length,
      authoredProps: this.zone.props.length,
      authoredObstacles: this.zone.obstacles.length,
      generatorEnabled: this.hasGenerator,
      seed: this.seed,
    };
  }
}

export function createTerrainWorld(
  zone: ZoneDef,
  catalogs?: TerrainCatalogs
): TerrainWorld {
  return new TerrainWorld(zone, catalogs);
}
