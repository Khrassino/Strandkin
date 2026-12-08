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

export type TreeSpriteOverrideSource = CanvasImageSource;

const globalSpriteOverrides = new Map<string, TreeSpriteOverrideSource>();

export function registerTreeSpriteOverride(
  speciesOrVariant: string,
  source: TreeSpriteOverrideSource
): void {
  globalSpriteOverrides.set(speciesOrVariant, source);
}

export function unregisterTreeSpriteOverride(speciesOrVariant: string): void {
  globalSpriteOverrides.delete(speciesOrVariant);
}

export function clearTreeSpriteOverrides(): void {
  globalSpriteOverrides.clear();
}

const SHRUB_SPECIES_INDEX: Record<string, number> = {
  dwarf_birch: 1,
  willow: 2,
  juniper: 3,
  bilberry: 4,
  cranberry: 5,
};

/**
 * Shared tree/bush texture cache keyed by kind + variant/species + size bucket + season.
 * Includes a sprite override hook per species/variant for external asset packs.
 */
export class TreeTextureFactory {
  private readonly createdKeys = new Map<string, TreeSeasonId | null>();
  private readonly localSpriteOverrides = new Map<string, TreeSpriteOverrideSource>();

  constructor(private readonly scene: Phaser.Scene) {}

  setSpriteOverride(
    speciesOrVariant: string,
    source: TreeSpriteOverrideSource | null
  ): void {
    if (source) {
      this.localSpriteOverrides.set(speciesOrVariant, source);
    } else {
      this.localSpriteOverrides.delete(speciesOrVariant);
    }
  }

  private resolveSpriteOverride(tree: ZoneTreeDef): TreeSpriteOverrideSource | null {
    if (tree.species) {
      const hit =
        this.localSpriteOverrides.get(tree.species) ??
        globalSpriteOverrides.get(tree.species);
      if (hit) return hit;
    }
    return (
      this.localSpriteOverrides.get(tree.variant) ??
      globalSpriteOverrides.get(tree.variant) ??
      null
    );
  }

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
    const overrideSuffix = this.resolveSpriteOverride(tree) ? '-ovr' : '';
    if (isBush(tree)) {
      const speciesKey = tree.species ?? tree.variant;
      return `strandkin-bush-canopy-${speciesKey}-${bucket}-${season}${snowSuffix}${overrideSuffix}`;
    }
    const bare = isBareSeason(season, tree.winterBare) ? 'bare' : 'full';
    return `strandkin-tree-canopy-${tree.variant}-${bucket}-${season}-${bare}${snowSuffix}${overrideSuffix}`;
  }

  ensureCanopy(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const key = this.getCanopyKey(tree, season);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveCanopyBucket(tree);
    const bush = isBush(tree);
    const snowCover = this.resolveSnowCover(tree, season);
    const logicalSize = Math.ceil(bucket * (bush ? 2.5 : 2.7));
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
      const override = this.resolveSpriteOverride(tree);
      if (override) {
        const targetSpan = bucket * 2;
        const pad = (logicalSize - targetSpan) / 2;
        ctx.drawImage(override, pad, pad, targetSpan, targetSpan);
      } else {
        ctx.translate(logicalSize / 2, logicalSize / 2);
        const seed =
          1041 +
          bucket * 37 +
          (VARIANT_INDEX[tree.variant] ?? 0) * 977 +
          (tree.species ? (SHRUB_SPECIES_INDEX[tree.species] ?? 0) * 409 : 0) +
          (season === 'winter_snow' ? SNOW_COVER_INDEX[snowCover] * 313 : 0);
        if (bush) {
          renderBushCanopy(ctx, bucket, tree.variant, seed, {
            season,
            snowCover,
            species: tree.species,
          });
        } else {
          renderPineCanopy(ctx, bucket, tree.variant, seed, {
            season,
            winterBare: tree.winterBare,
            trunkRadius: this.resolveTrunkBucket(tree.trunkRadius),
            snowCover,
          });
        }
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
    const overrideSuffix = this.resolveSpriteOverride(tree) ? '-ovr' : '';
    if (isBush(tree)) {
      const speciesKey = tree.species ?? tree.variant;
      return `strandkin-bush-lod-${speciesKey}-${bucket}-${season}${snowSuffix}${overrideSuffix}`;
    }
    const bare = isBareSeason(season, tree.winterBare) ? 'bare' : 'full';
    return `strandkin-tree-lod-${tree.variant}-${bucket}-${season}-${bare}${snowSuffix}${overrideSuffix}`;
  }

  ensureLod(tree: ZoneTreeDef, season: TreeSeasonId): string {
    const key = this.getLodKey(tree, season);
    if (this.scene.textures.exists(key)) return key;

    const bucket = this.resolveCanopyBucket(tree);
    const snowCover = this.resolveSnowCover(tree, season);
    const logicalSize = Math.ceil(bucket * 2.15);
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
      const override = this.resolveSpriteOverride(tree);
      if (override) {
        ctx.save();
        ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
        const targetSpan = bucket * 2;
        const pad = (logicalSize - targetSpan) / 2;
        ctx.drawImage(override, pad, pad, targetSpan, targetSpan);
        ctx.restore();
        tex.refresh();
        this.createdKeys.set(key, season);
        return key;
      }

      const palette = SEASONAL_TREE_PALETTES[season][tree.variant];
      ctx.save();
      ctx.scale(TREE_BAKE_SCALE, TREE_BAKE_SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);

      // Soft ground contact shadow in LOD so dense forest retains depth
      const shadowGrad = ctx.createRadialGradient(
        -bucket * 0.04,
        bucket * 0.06,
        bucket * 0.2,
        -bucket * 0.04,
        bucket * 0.06,
        bucket * 1.06
      );
      shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
      shadowGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(-bucket * 0.04, bucket * 0.06, bucket * 1.06, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createRadialGradient(
        -bucket * 0.16,
        -bucket * 0.16,
        bucket * 0.08,
        0,
        0,
        bucket * 1.02
      );
      if (season === 'winter_snow' && snowCover === 'full') {
        grad.addColorStop(0, '#EAF2F9');
        grad.addColorStop(0.55, '#BFD2E2');
        grad.addColorStop(1, '#7992A8');
      } else if (season === 'winter_snow' && snowCover === 'almost_full') {
        grad.addColorStop(0, '#DCE8F2');
        grad.addColorStop(0.58, '#9EB4C7');
        grad.addColorStop(1, palette.shadow);
      } else {
        grad.addColorStop(0, palette.light);
        grad.addColorStop(0.55, palette.mid);
        grad.addColorStop(1, palette.shadow);
      }

      // Soft rounded conifer silhouette (eliminates jagged star points at distance)
      const fronds = 10;
      const traceConiferSilhouette = (rScale: number) => {
        const outerR = bucket * 0.98 * rScale;
        const innerR = bucket * 0.78 * rScale;
        const pts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < fronds; i++) {
          const aMid = (i / fronds) * Math.PI * 2;
          const aNext = ((i + 1) / fronds) * Math.PI * 2;
          const aTip = (aMid + aNext) * 0.5;
          pts.push({ x: Math.cos(aMid) * innerR, y: Math.sin(aMid) * innerR });
          pts.push({ x: Math.cos(aTip) * outerR, y: Math.sin(aTip) * outerR });
        }
        ctx.beginPath();
        const last = pts[pts.length - 1];
        ctx.moveTo((last.x + pts[0].x) * 0.5, (last.y + pts[0].y) * 0.5);
        for (let i = 0; i < pts.length; i++) {
          const curr = pts[i];
          const next = pts[(i + 1) % pts.length];
          ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
        }
        ctx.closePath();
      };

      traceConiferSilhouette(1.0);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(1, bucket * 0.018);
      ctx.strokeStyle = 'rgba(8, 12, 10, 0.45)';
      ctx.stroke();

      // Inner upper crown accent so distant crowns keep depth without heavy outline stacking
      ctx.save();
      ctx.rotate(0.32);
      traceConiferSilhouette(0.58);
      ctx.fillStyle =
        season === 'winter_snow' && (snowCover === 'full' || snowCover === 'almost_full')
          ? 'rgba(235, 244, 252, 0.42)'
          : `${palette.light}66`;
      ctx.fill();
      ctx.restore();

      ctx.restore();
      tex.refresh();
      this.createdKeys.set(key, season);
    }
    return key;
  }

  getSource(texKey: string): CanvasImageSource | null {
    if (!this.scene.textures.exists(texKey)) return null;
    const source = this.scene.textures.get(texKey).getSourceImage();
    return (source as CanvasImageSource | undefined) ?? null;
  }

  getTextureSize(texKey: string): { width: number; height: number } {
    if (!this.scene.textures.exists(texKey)) return { width: 0, height: 0 };
    const source = this.scene.textures.get(texKey).getSourceImage() as
      | HTMLImageElement
      | HTMLCanvasElement
      | undefined;
    return {
      width: source?.width ?? 0,
      height: source?.height ?? 0,
    };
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
