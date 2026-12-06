import * as Phaser from 'phaser';
import type { TreeSeasonId, TreeSnowCover, ZoneTreeDef } from '../game/dataValidator';
import {
  SEASONAL_TREE_PALETTES,
  renderBushCanopy,
  renderBushGroundShadow,
  renderPineCanopy,
  renderTreeGroundShadow,
  renderWoodTrunk,
  resolveTreeSnowCover,
} from '../game/treeRenderer';
import { hash32 } from '../game/terrain/rng';

const TREE_BAKE_SCALE = 1;
const CANOPY_BUCKETS = [64, 96, 128, 160] as const;
const BUSH_BUCKETS = [24, 32, 40] as const;
const TRUNK_BUCKETS = [12, 20, 30, 36] as const;

const VARIANT_INDEX: Record<string, number> = {
  forest_pine: 0,
  olive_pine: 1,
  spruce_teal: 2,
  sage_conifer: 3,
  emerald_pine: 4,
};

const SNOW_COVER_INDEX: Record<TreeSnowCover, number> = {
  partial: 0,
  heavy: 1,
  almost_full: 2,
  full: 3,
};

function resolveBucket(radius: number, buckets: readonly number[]): number {
  for (const bucket of buckets) {
    if (radius <= bucket) return bucket;
  }
  return buckets[buckets.length - 1];
}

function isBareSeason(season: TreeSeasonId, winterBare: boolean): boolean {
  return (season === 'winter' || season === 'winter_snow') && winterBare;
}

function isBush(tree: ZoneTreeDef): boolean {
  return tree.kind === 'bush';
}

/**
 * Shared tree/bush texture cache keyed by kind + variant + size bucket + season.
 * A generated forest of hundreds of trees reuses a handful of prototypes
 * instead of allocating one high-resolution texture per tree id.
 */
export class TreeTextureFactory {
  private readonly createdKeys = new Map<string, TreeSeasonId | null>();

  constructor(private readonly scene: Phaser.Scene) {}

  resolveCanopyBucket(tree: ZoneTreeDef): number {
    return resolveBucket(
      tree.canopyRadius,
      isBush(tree) ? BUSH_BUCKETS : CANOPY_BUCKETS
    );
  }

  resolveTrunkBucket(radius: number): number {
    return resolveBucket(radius, TRUNK_BUCKETS);
  }

  resolveSnowCover(tree: ZoneTreeDef, season: TreeSeasonId): TreeSnowCover {
    if (season !== 'winter_snow') return 'partial';
    return resolveTreeSnowCover(tree.seed, tree.snowCover);
  }

  getCanopyKey(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const bucket = this.resolveCanopyBucket(tree);
    const snowSuffix =
      season === 'winter_snow' ? `-${this.resolveSnowCover(tree, season)}` : '';
    if (isBush(tree)) {
      return `strandkin-bush-canopy-${tree.variant}-${bucket}-${season}${snowSuffix}`;
    }
    const bare = isBareSeason(season, tree.winterBare) ? 'bare' : 'full';
    return `strandkin-tree-canopy-${tree.variant}-${bucket}-${season}-${bare}${snowSuffix}`;
  }

  ensureCanopy(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const key = this.getCanopyKey(tree, season);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveCanopyBucket(tree);
    const bush = isBush(tree);
    const snowCover = this.resolveSnowCover(tree, season);
    const logicalSize = Math.ceil(bucket * (bush ? 2.4 : 2.45));
    const tex = this.scene.textures.createCanvas(
      key,
      logicalSize * TREE_BAKE_SCALE,
      logicalSize * TREE_BAKE_SCALE
    );
    if (tex) {
      const ctx = tex.context;
      ctx.clearRect(0, 0, logicalSize * TREE_BAKE_SCALE, logicalSize * TREE_BAKE_SCALE);
      ctx.save();
      ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      const seed =
        1041 +
        bucket * 37 +
        (VARIANT_INDEX[tree.variant] ?? 0) * 977 +
        (season === 'winter_snow' ? SNOW_COVER_INDEX[snowCover] * 313 : 0);
      if (bush) {
        renderBushCanopy(ctx, bucket, tree.variant, seed, {
          season,
          snowCover,
        });
      } else {
        renderPineCanopy(ctx, bucket, tree.variant, seed, {
          season,
          winterBare: tree.winterBare,
          trunkRadius: this.resolveTrunkBucket(tree.trunkRadius),
          snowCover,
        });
      }
      ctx.restore();
      tex.refresh();
      this.createdKeys.set(key, season);
    }
    return key;
  }

  getShadowKey(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const bucket = this.resolveCanopyBucket(tree);
    if (isBush(tree)) {
      return `strandkin-bush-shadow-${bucket}`;
    }
    const bare = isBareSeason(season, tree.winterBare) ? 'bare' : 'full';
    return `strandkin-tree-shadow-${bucket}-${bare}`;
  }

  ensureShadow(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const key = this.getShadowKey(tree, season);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveCanopyBucket(tree);
    const bush = isBush(tree);
    const bare = isBareSeason(season, tree.winterBare);
    const logicalSize = Math.ceil(bucket * 2.6);
    const tex = this.scene.textures.createCanvas(
      key,
      logicalSize * TREE_BAKE_SCALE,
      logicalSize * TREE_BAKE_SCALE
    );
    if (tex) {
      const ctx = tex.context;
      ctx.clearRect(0, 0, logicalSize * TREE_BAKE_SCALE, logicalSize * TREE_BAKE_SCALE);
      ctx.save();
      ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      if (bush) {
        renderBushGroundShadow(ctx, bucket);
      } else {
        renderTreeGroundShadow(ctx, bucket, bare);
      }
      ctx.restore();
      tex.refresh();
      // Shadows only depend on bucket + bare/full, so a single prototype is
      // shared by every season and must never be evicted with one season.
      this.createdKeys.set(key, null);
    }
    return key;
  }

  getTrunkKey(tree: ZoneTreeDef): string {
    const bucket = this.resolveTrunkBucket(tree.trunkRadius);
    return `strandkin-tree-trunk-${tree.variant}-${bucket}`;
  }

  ensureTrunk(tree: ZoneTreeDef): string {
    const key = this.getTrunkKey(tree);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveTrunkBucket(tree.trunkRadius);
    const logicalSize = Math.ceil(bucket * 3.4);
    const tex = this.scene.textures.createCanvas(
      key,
      logicalSize * TREE_BAKE_SCALE,
      logicalSize * TREE_BAKE_SCALE
    );
    if (tex) {
      const ctx = tex.context;
      ctx.clearRect(0, 0, logicalSize * TREE_BAKE_SCALE, logicalSize * TREE_BAKE_SCALE);
      ctx.save();
      ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      const seed = hash32(VARIANT_INDEX[tree.variant] ?? 0, bucket, 8419);
      renderWoodTrunk(ctx, bucket, seed);
      ctx.restore();
      tex.refresh();
      // Trunks are season-independent, so they survive season switches.
      this.createdKeys.set(key, null);
    }
    return key;
  }

  /** Scale to convert a bucket-baked texture back to the tree's runtime size. */
  getCanopyScale(tree: ZoneTreeDef): number {
    return tree.canopyRadius / this.resolveCanopyBucket(tree);
  }

  getTrunkScale(tree: ZoneTreeDef): number {
    return tree.trunkRadius / this.resolveTrunkBucket(tree.trunkRadius);
  }

  /**
   * Flat average-colour canopy used when the tree is far from the camera.
   * No shadow, no outline: a single filled circle per bucket/season/variant.
   */
  getLodKey(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const bucket = this.resolveCanopyBucket(tree);
    const snowSuffix =
      season === 'winter_snow' ? `-${this.resolveSnowCover(tree, season)}` : '';
    if (isBush(tree)) {
      return `strandkin-bush-lod-${tree.variant}-${bucket}-${season}${snowSuffix}`;
    }
    const bare = isBareSeason(season, tree.winterBare) ? 'bare' : 'full';
    return `strandkin-tree-lod-${tree.variant}-${bucket}-${season}-${bare}${snowSuffix}`;
  }

  ensureLod(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const key = this.getLodKey(tree, season);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveCanopyBucket(tree);
    const snowCover = this.resolveSnowCover(tree, season);
    const logicalSize = Math.ceil(bucket * 2.1);
    const tex = this.scene.textures.createCanvas(
      key,
      logicalSize * TREE_BAKE_SCALE,
      logicalSize * TREE_BAKE_SCALE
    );
    if (tex) {
      const ctx = tex.context;
      ctx.clearRect(
        0,
        0,
        logicalSize * TREE_BAKE_SCALE,
        logicalSize * TREE_BAKE_SCALE
      );
      const palette = SEASONAL_TREE_PALETTES[season][tree.variant];
      ctx.save();
      ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      ctx.fillStyle =
        season === 'winter_snow' && snowCover === 'full'
          ? '#D0E0ED'
          : season === 'winter_snow' && snowCover === 'almost_full'
            ? '#B4C7D7'
            : palette.mid;
      ctx.beginPath();
      ctx.arc(0, 0, bucket, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      tex.refresh();
      this.createdKeys.set(key, season);
    }
    return key;
  }

  get cacheSize(): number {
    return this.createdKeys.size;
  }

  /**
   * Drops seasonal prototypes that are no longer displayed. Without this, a
   * player cycling through all five seasons would keep every baked canopy in
   * memory at once (~10 MB per season at display resolution).
   *
   * Textures still referenced by a live game object are kept: removing a
   * CanvasTexture destroys its frames, and a stale frame crashes Phaser's
   * Canvas renderer. They are retried on the next season change.
   */
  retainSeason(season: TreeSeasonId): void {
    for (const [key, keySeason] of this.createdKeys) {
      if (keySeason === null || keySeason === season) continue;
      if (this.isTextureInUse(key)) {
        console.warn(
          `[strandkin] keeping seasonal texture still referenced by a sprite: ${key}`
        );
        continue;
      }
      if (this.scene.textures.exists(key)) {
        this.scene.textures.remove(key);
      }
      this.createdKeys.delete(key);
    }
  }

  private isTextureInUse(key: string): boolean {
    for (const child of this.scene.children.list) {
      const texture = (child as unknown as { texture?: { key?: string } })
        .texture;
      if (texture?.key === key) return true;
    }
    return false;
  }

  destroy(): void {
    for (const key of this.createdKeys.keys()) {
      if (this.scene.textures.exists(key)) {
        this.scene.textures.remove(key);
      }
    }
    this.createdKeys.clear();
  }
}
