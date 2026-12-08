import * as Phaser from 'phaser';
import type {
  TreeSeasonId,
  ZoneDef,
  ZoneObstacleDef,
  ZonePropDef,
  ZoneTreeDef,
} from '../game/dataValidator';
import {
  DEFAULT_DEBUG_LAYER_VISIBILITY,
  type DebugLayerVisibility,
} from '../game/events';
import {
  getPropDebugCategory,
  resolveSeasonalPropSpriteId,
} from '../game/propSprites';
import { fbm2D } from '../game/terrain/noise';
import { hash32, mulberry32 } from '../game/terrain/rng';
import type {
  TerrainChunk,
  TerrainSeasonProfile,
} from '../game/terrain/terrainTypes';
import type { TerrainWorld } from '../game/terrain/terrainWorld';
import {
  CANOPY_SUBTILE_GRID,
  blendCanopyAlpha,
  computeCanopyTargetAlpha,
  getSubTileBounds,
  isTreeFadeEligible,
  isTreeInNearCanopyPool,
  shouldUseCanopyLod,
} from '../game/vegetation/canopyStreaming';
import { drawFixedMapDecor } from './FixedMapDecorRenderer';
import { PropTextureFactory } from './PropTextureFactory';
import { TreeTextureFactory } from './TreeTextureFactory';

const DEPTH_GROUND = 0;
const DEPTH_TRUNK = 5;
const DEPTH_PROP_MID = 6;
const DEPTH_CANOPY = 30;
const DEPTH_CANOPY_NEAR = 31;

const GROUND_BLEED = 1;
const REBAKE_BUDGET_PER_FRAME = 2;
const CANOPY_REBAKE_BUDGET_PER_FRAME = 8;

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

interface NearCanopySprite {
  def: ZoneTreeDef;
  sprite: Phaser.GameObjects.Image;
  alpha: number;
}

interface CanopySubTile {
  sx: number;
  sy: number;
  originX: number;
  originY: number;
  size: number;
  image: Phaser.GameObjects.Image;
  texKey: string;
  inView: boolean;
  lod: boolean;
  dirty: boolean;
  nearDirty: boolean;
  /** Trees whose (x, y) trunk center falls inside this sub-tile. */
  centerTrees: ZoneTreeDef[];
}

interface PropVisual {
  def: ZonePropDef;
  sprite: Phaser.GameObjects.Image;
  inView: boolean;
}

interface ChunkVisual {
  cx: number;
  cy: number;
  ground: Phaser.GameObjects.Image;
  groundKey: string;
  groundInView: boolean;
  under: Phaser.GameObjects.Image;
  underKey: string;
  underInView: boolean;
  subTiles: CanopySubTile[];
  centerTreesCount: number;
  centerBushesCount: number;
  props: PropVisual[];
}

export interface TerrainRendererStats {
  chunksLoaded: number;
  totalChunks: number;
  groundTextures: number;
  treeSprites: number;
  propSprites: number;
  visibleTrees: number;
  visibleBushes: number;
  visibleProps: number;
  visibleObjects: number;
  bakeQueue: number;
  lastBakeMs: number;
  drawCalls: number;
  lodTrees: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return {
    r: Math.round(a.r + (b.r - a.r) * clamped),
    g: Math.round(a.g + (b.g - a.g) * clamped),
    b: Math.round(a.b + (b.b - a.b) * clamped),
  };
}

function rgbaCss(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function shadeRgb(
  rgb: { r: number; g: number; b: number },
  factor: number
): { r: number; g: number; b: number } {
  const f = factor < 0.2 ? 0.2 : factor > 1.8 ? 1.8 : factor;
  return {
    r: Math.min(255, Math.round(rgb.r * f)),
    g: Math.min(255, Math.round(rgb.g * f)),
    b: Math.min(255, Math.round(rgb.b * f)),
  };
}

function rgbaFromHex(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/** Small separable box blur used to feather authored 4 m block edges. */
function boxBlur(
  source: Float32Array,
  size: number,
  radius: number
): Float32Array {
  const horizontal = new Float32Array(source.length);
  const output = new Float32Array(source.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let total = 0;
      let count = 0;
      for (let dx = -radius; dx <= radius; dx++) {
        const sx = x + dx;
        if (sx < 0 || sx >= size) continue;
        total += source[y * size + sx];
        count++;
      }
      horizontal[y * size + x] = total / count;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let total = 0;
      let count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const sy = y + dy;
        if (sy < 0 || sy >= size) continue;
        total += horizontal[sy * size + x];
        count++;
      }
      output[y * size + x] = total / count;
    }
  }
  return output;
}

function sampleBilinear(
  grid: Float32Array,
  gridSize: number,
  gx: number,
  gy: number
): number {
  const cx = gx < 0 ? 0 : gx > gridSize - 1.001 ? gridSize - 1.001 : gx;
  const cy = gy < 0 ? 0 : gy > gridSize - 1.001 ? gridSize - 1.001 : gy;
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const tx = cx - x0;
  const ty = cy - y0;
  const row0 = y0 * gridSize;
  const row1 = (y0 + 1) * gridSize;
  const v00 = grid[row0 + x0];
  const v10 = grid[row0 + x0 + 1];
  const v01 = grid[row1 + x0];
  const v11 = grid[row1 + x0 + 1];
  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

/**
 * Chunk-streamed terrain/decoration renderer.
 *
 * - Ground layers, decals, burnt earth, water shorelines, and fixed-map decor
 *   are baked into 1 texture per chunk (`DEPTH_GROUND`).
 * - Tree/bush ground shadows, tree trunks, and bushes are baked into 1 static
 *   under-canopy texture per chunk (`DEPTH_TRUNK`), eliminating ~1,600 sprites.
 * - Elevated tree canopies use 2x2 (`256x256`) cached sub-tile textures with
 *   distance LOD (`lodTrees`), while only canopies right around the player use
 *   a reusable sprite pool (`CanopySpritePool`) for smooth translucency.
 */
export class TerrainChunkRenderer {
  private readonly propFactory: PropTextureFactory;
  private readonly treeFactory: TreeTextureFactory;
  private readonly chunkSize: number;
  private readonly totalChunks: number;
  private readonly loaded = new Map<string, ChunkVisual>();
  private readonly pendingGroundRebake = new Map<string, ChunkVisual>();
  private readonly pendingUnderRebake = new Map<string, ChunkVisual>();
  private readonly createdChunkTextureKeys = new Set<string>();
  private readonly nearSprites = new Map<string, NearCanopySprite>();
  private readonly freeSpritePool: Phaser.GameObjects.Image[] = [];

  private scratchBaseCanvas: HTMLCanvasElement | null = null;
  private scratchWaterCanvas: HTMLCanvasElement | null = null;

  private season: TreeSeasonId;
  private keyCounter = 0;
  private lastBakeMs = 0;
  private densityMultiplier: number;
  private pathMapVisible = false;
  private pathMapImage: Phaser.GameObjects.Image | null = null;
  private pathMapKey: string | null = null;
  private pathMapDensity: number | null = null;
  private lastReachablePercent = 0;
  private lastCamera: Phaser.Cameras.Scene2D.Camera | null = null;
  private lastFocusX = 0;
  private lastFocusY = 0;
  private lastZoom = 1;
  private debugVisibility: DebugLayerVisibility = {
    ...DEFAULT_DEBUG_LAYER_VISIBILITY,
  };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly zone: ZoneDef,
    private readonly terrain: TerrainWorld,
    initialSeason: TreeSeasonId
  ) {
    this.season = initialSeason;
    this.propFactory = new PropTextureFactory(scene);
    this.treeFactory = new TreeTextureFactory(scene);
    this.chunkSize = terrain.chunkSize;
    this.totalChunks = terrain.totalChunks;
    this.densityMultiplier = terrain.getDensityMultiplier();
  }

  getSeason(): TreeSeasonId {
    return this.season;
  }

  setSeason(season: TreeSeasonId): void {
    this.season = season;

    for (const entry of this.nearSprites.values()) {
      const canopyKey = this.treeFactory.ensureCanopy(entry.def, this.season);
      if (this.scene.textures.exists(canopyKey) && entry.sprite.texture.key !== canopyKey) {
        entry.sprite.setTexture(canopyKey);
      }
    }

    for (const visual of this.loaded.values()) {
      this.updateChunkPropsSeason(visual);
      const key = this.chunkKey(visual.cx, visual.cy);
      this.pendingGroundRebake.set(key, visual);
      this.pendingUnderRebake.set(key, visual);
      for (const sub of visual.subTiles) {
        sub.dirty = true;
      }
    }

    // Flush visible under/subTiles quickly, or queue smoothly within budget.
    if (this.lastCamera) {
      this.updateNearCanopyPool(
        this.lastCamera.scrollX + this.lastCamera.width / (2 * Math.max(0.1, this.lastCamera.zoom)),
        this.lastCamera.scrollY + this.lastCamera.height / (2 * Math.max(0.1, this.lastCamera.zoom))
      );
      this.updateCameraVisibility(this.lastCamera);
    }

    // Drop prototypes for seasons no longer on screen.
    this.treeFactory.retainSeason(season);
  }

  getDebugVisibility(): DebugLayerVisibility {
    return { ...this.debugVisibility };
  }

  setDebugVisibility(
    patch: Partial<DebugLayerVisibility>
  ): DebugLayerVisibility {
    const next: DebugLayerVisibility = {
      ...this.debugVisibility,
      ...patch,
    };
    const groundChanged =
      next.rocks !== this.debugVisibility.rocks ||
      next.grass !== this.debugVisibility.grass ||
      next.logs !== this.debugVisibility.logs;
    const underChanged =
      next.trees !== this.debugVisibility.trees ||
      next.bushes !== this.debugVisibility.bushes;

    this.debugVisibility = next;

    if (groundChanged) {
      for (const [key, visual] of this.loaded) {
        if (visual.groundInView) {
          this.rebakeChunkGround(visual);
          this.pendingGroundRebake.delete(key);
        } else {
          this.pendingGroundRebake.set(key, visual);
        }
      }
    }

    if (underChanged) {
      for (const [key, visual] of this.loaded) {
        if (visual.underInView) {
          this.rebakeChunkUnder(visual);
          this.pendingUnderRebake.delete(key);
        } else {
          this.pendingUnderRebake.set(key, visual);
        }
      }
    }

    if (this.lastCamera) {
      this.updateCameraVisibility(this.lastCamera);
    }

    return this.getDebugVisibility();
  }

  update(
    camera: Phaser.Cameras.Scene2D.Camera,
    playerX: number,
    playerY: number,
    deltaSeconds: number
  ): void {
    this.lastCamera = camera;
    const zoom = camera.zoom > 0 ? camera.zoom : 1;
    const viewWidth = camera.width / zoom;
    const viewHeight = camera.height / zoom;
    // scrollX/Y is the authoritative top-left world position; worldView is only
    // refreshed during preRender and is stale on the first frame.
    const viewX = camera.scrollX;
    const viewY = camera.scrollY;
    const focusX = viewX + viewWidth / 2;
    const focusY = viewY + viewHeight / 2;
    this.lastFocusX = focusX;
    this.lastFocusY = focusY;
    this.lastZoom = zoom;

    const pad = 240;
    const minCx = Math.max(0, Math.floor((viewX - pad) / this.chunkSize));
    const maxCx = Math.min(
      this.terrain.chunkCountX - 1,
      Math.floor((viewX + viewWidth + pad) / this.chunkSize)
    );
    const minCy = Math.max(0, Math.floor((viewY - pad) / this.chunkSize));
    const maxCy = Math.min(
      this.terrain.chunkCountY - 1,
      Math.floor((viewY + viewHeight + pad) / this.chunkSize)
    );

    const desired = new Set<string>();
    const newlyLoadedChunks: ChunkVisual[] = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.chunkKey(cx, cy);
        desired.add(key);
        if (!this.loaded.has(key)) {
          const visual = this.loadChunk(cx, cy, focusX, focusY, zoom);
          if (visual) newlyLoadedChunks.push(visual);
        }
      }
    }

    for (const [key, visual] of this.loaded) {
      if (!desired.has(key)) {
        this.unloadChunk(visual);
        this.loaded.delete(key);
        this.pendingGroundRebake.delete(key);
        this.pendingUnderRebake.delete(key);
      }
    }

    this.updateNearCanopyPool(playerX, playerY);

    // Bake newly loaded sub-tiles only after nearSprites is populated so
    // initial frames never need an immediate rebake or texture swap.
    for (const visual of newlyLoadedChunks) {
      const chunk = this.terrain.getChunk(visual.cx, visual.cy);
      if (!chunk) continue;
      for (const sub of visual.subTiles) {
        const texKey = this.bakeCanopySubTile(chunk, sub);
        sub.texKey = texKey;
        sub.dirty = false;
        sub.nearDirty = false;
        sub.image = this.scene.add
          .image(sub.originX, sub.originY, texKey)
          .setOrigin(0, 0)
          .setDepth(DEPTH_CANOPY)
          .setVisible(this.debugVisibility.trees);
      }
    }

    this.processGroundRebakeQueue();
    this.processUnderRebakeQueue();
    this.updateCameraVisibility(camera);
    this.updateSubTileLodsAndBake(focusX, focusY, zoom);
    this.updateCanopyFade(playerX, playerY, deltaSeconds);
  }

  private processGroundRebakeQueue(): void {
    let processed = 0;
    for (const onlyVisible of [true, false]) {
      if (processed >= REBAKE_BUDGET_PER_FRAME) break;
      for (const [key, visual] of this.pendingGroundRebake) {
        if (processed >= REBAKE_BUDGET_PER_FRAME) break;
        if (!this.loaded.has(key)) {
          this.pendingGroundRebake.delete(key);
          continue;
        }
        if (onlyVisible && !visual.groundInView) continue;
        this.rebakeChunkGround(visual);
        this.pendingGroundRebake.delete(key);
        processed++;
      }
    }
  }

  private processUnderRebakeQueue(): void {
    let processed = 0;
    for (const onlyVisible of [true, false]) {
      if (processed >= REBAKE_BUDGET_PER_FRAME) break;
      for (const [key, visual] of this.pendingUnderRebake) {
        if (processed >= REBAKE_BUDGET_PER_FRAME) break;
        if (!this.loaded.has(key)) {
          this.pendingUnderRebake.delete(key);
          continue;
        }
        if (onlyVisible && !visual.underInView) continue;
        this.rebakeChunkUnder(visual);
        this.pendingUnderRebake.delete(key);
        processed++;
      }
    }
  }

  private chunkKey(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private createManagedCanvasTexture(
    key: string,
    width: number,
    height: number
  ): Phaser.Textures.CanvasTexture | null {
    const tex = this.scene.textures.createCanvas(key, width, height);
    if (tex) {
      this.createdChunkTextureKeys.add(key);
    }
    return tex;
  }

  private removeManagedTexture(key: string): void {
    if (this.createdChunkTextureKeys.has(key)) {
      this.createdChunkTextureKeys.delete(key);
      if (this.scene.textures.exists(key)) {
        this.scene.textures.remove(key);
      }
    }
  }

  private loadChunk(
    cx: number,
    cy: number,
    focusX: number,
    focusY: number,
    zoom: number
  ): ChunkVisual | null {
    const chunk = this.terrain.getChunk(cx, cy);
    if (!chunk) return null;

    const groundKey = this.bakeChunkGround(chunk);
    const ground = this.scene.add
      .image(
        chunk.originX - GROUND_BLEED,
        chunk.originY - GROUND_BLEED,
        groundKey
      )
      .setOrigin(0, 0)
      .setDepth(DEPTH_GROUND);

    const underKey = this.bakeChunkUnder(chunk);
    const under = this.scene.add
      .image(
        chunk.originX - GROUND_BLEED,
        chunk.originY - GROUND_BLEED,
        underKey
      )
      .setOrigin(0, 0)
      .setDepth(DEPTH_TRUNK);

    let centerTreesCount = 0;
    let centerBushesCount = 0;
    for (const def of chunk.trees) {
      if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
      if (def.kind === 'bush' || def.trunkRadius <= 0) {
        centerBushesCount++;
      } else {
        centerTreesCount++;
      }
    }

    const subTiles: CanopySubTile[] = [];
    for (let sy = 0; sy < CANOPY_SUBTILE_GRID; sy++) {
      for (let sx = 0; sx < CANOPY_SUBTILE_GRID; sx++) {
        const bounds = getSubTileBounds(
          chunk.originX,
          chunk.originY,
          this.chunkSize,
          sx,
          sy
        );
        const centerTrees: ZoneTreeDef[] = [];
        for (const def of chunk.trees) {
          if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
          if (!isTreeFadeEligible(def)) continue;
          if (
            def.x >= bounds.originX &&
            def.x < bounds.originX + bounds.size &&
            def.y >= bounds.originY &&
            def.y < bounds.originY + bounds.size
          ) {
            centerTrees.push(def);
          }
        }
        const lod = shouldUseCanopyLod(
          bounds.originX + bounds.size / 2,
          bounds.originY + bounds.size / 2,
          focusX,
          focusY,
          zoom
        );
        const subTile: CanopySubTile = {
          sx,
          sy,
          originX: bounds.originX,
          originY: bounds.originY,
          size: bounds.size,
          image: null as unknown as Phaser.GameObjects.Image,
          texKey: '',
          inView: true,
          lod,
          dirty: true,
          nearDirty: false,
          centerTrees,
        };
        subTiles.push(subTile);
      }
    }

    const props: PropVisual[] = [];
    for (const def of chunk.props) {
      if (def.layer !== 'mid') continue;
      const spriteId = resolveSeasonalPropSpriteId(
        def.sprite,
        def.seasonSprites,
        this.season
      );
      const texKey = this.propFactory.ensure(spriteId);
      if (!texKey || !this.scene.textures.exists(texKey)) continue;

      const sprite = this.scene.add
        .image(def.x, def.y, texKey)
        .setScale(def.scale)
        .setRotation(def.rotation)
        .setDepth(DEPTH_PROP_MID);

      props.push({ def, sprite, inView: true });
    }

    const visual: ChunkVisual = {
      cx,
      cy,
      ground,
      groundKey,
      groundInView: true,
      under,
      underKey,
      underInView: true,
      subTiles,
      centerTreesCount,
      centerBushesCount,
      props,
    };
    this.loaded.set(this.chunkKey(cx, cy), visual);
    return visual;
  }

  private acquirePoolSprite(def: ZoneTreeDef, texKey: string): Phaser.GameObjects.Image {
    const recycled = this.freeSpritePool.pop();
    const scale = this.treeFactory.getCanopyScale(def);
    const depth =
      DEPTH_CANOPY_NEAR +
      (def.canopyDiameter ?? def.canopyRadius * 2) / 10000 +
      def.y / 1e8;
    if (recycled) {
      recycled
        .setTexture(texKey)
        .setPosition(def.x, def.y)
        .setScale(scale)
        .setRotation(def.rotation)
        .setDepth(depth)
        .setAlpha(1)
        .setActive(true)
        .setVisible(this.debugVisibility.trees);
      return recycled;
    }
    return this.scene.add
      .image(def.x, def.y, texKey)
      .setScale(scale)
      .setRotation(def.rotation)
      .setDepth(depth)
      .setVisible(this.debugVisibility.trees);
  }

  private releasePoolSprite(sprite: Phaser.GameObjects.Image): void {
    sprite.setVisible(false);
    sprite.setActive(false);
    if (this.scene.textures.exists('__DEFAULT')) {
      sprite.setTexture('__DEFAULT');
    }
    this.freeSpritePool.push(sprite);
  }

  private markSubTilesIntersectingTreeNearDirty(def: ZoneTreeDef): void {
    const pad = def.canopyRadius * 1.4 + 8;
    const minX = def.x - pad;
    const maxX = def.x + pad;
    const minY = def.y - pad;
    const maxY = def.y + pad;

    for (const visual of this.loaded.values()) {
      const originX = visual.cx * this.chunkSize;
      const originY = visual.cy * this.chunkSize;
      if (
        originX + this.chunkSize < minX ||
        originX > maxX ||
        originY + this.chunkSize < minY ||
        originY > maxY
      ) {
        continue;
      }
      for (const sub of visual.subTiles) {
        if (
          sub.originX + sub.size < minX ||
          sub.originX > maxX ||
          sub.originY + sub.size < minY ||
          sub.originY > maxY
        ) {
          continue;
        }
        sub.nearDirty = true;
        sub.dirty = true;
      }
    }
  }

  private updateNearCanopyPool(playerX: number, playerY: number): void {
    const nextNearIds = new Set<string>();
    const activeDefs = new Map<string, ZoneTreeDef>();

    for (const visual of this.loaded.values()) {
      const originX = visual.cx * this.chunkSize;
      const originY = visual.cy * this.chunkSize;
      // Quick chunk reject (max canopy + exit pad ~400 px)
      if (
        playerX < originX - 420 ||
        playerX > originX + this.chunkSize + 420 ||
        playerY < originY - 420 ||
        playerY > originY + this.chunkSize + 420
      ) {
        continue;
      }
      const chunk = this.terrain.getChunk(visual.cx, visual.cy);
      if (!chunk) continue;
      for (const def of chunk.trees) {
        if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
        if (!isTreeFadeEligible(def)) continue;
        const currentlyNear = this.nearSprites.has(def.id);
        if (isTreeInNearCanopyPool(def, playerX, playerY, currentlyNear)) {
          nextNearIds.add(def.id);
          activeDefs.set(def.id, def);
        }
      }
    }

    // Release trees that moved outside exit radius or unloaded
    for (const [id, entry] of this.nearSprites) {
      if (!nextNearIds.has(id)) {
        this.releasePoolSprite(entry.sprite);
        this.nearSprites.delete(id);
        this.markSubTilesIntersectingTreeNearDirty(entry.def);
      }
    }

    // Acquire pooled sprites for trees entering the near ring
    for (const [id, def] of activeDefs) {
      const existing = this.nearSprites.get(id);
      if (existing) {
        existing.sprite.setVisible(this.debugVisibility.trees);
        continue;
      }
      const canopyKey = this.treeFactory.ensureCanopy(def, this.season);
      if (!this.scene.textures.exists(canopyKey)) continue;
      const sprite = this.acquirePoolSprite(def, canopyKey);
      this.nearSprites.set(id, { def, sprite, alpha: 1 });
      this.markSubTilesIntersectingTreeNearDirty(def);
    }
  }

  private markSubTilesIntersectingBoundsDirty(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    for (const visual of this.loaded.values()) {
      const originX = visual.cx * this.chunkSize;
      const originY = visual.cy * this.chunkSize;
      if (
        originX + this.chunkSize < minX ||
        originX > maxX ||
        originY + this.chunkSize < minY ||
        originY > maxY
      ) {
        continue;
      }
      for (const sub of visual.subTiles) {
        if (
          sub.originX + sub.size < minX ||
          sub.originX > maxX ||
          sub.originY + sub.size < minY ||
          sub.originY > maxY
        ) {
          continue;
        }
        sub.dirty = true;
      }
    }
  }

  private isTreeCanopyLod(def: ZoneTreeDef): boolean {
    const subSize = this.chunkSize / CANOPY_SUBTILE_GRID;
    const cx = Math.floor(def.x / this.chunkSize);
    const cy = Math.floor(def.y / this.chunkSize);
    const visual = this.loaded.get(this.chunkKey(cx, cy));
    if (visual) {
      const sx = Math.max(
        0,
        Math.min(
          CANOPY_SUBTILE_GRID - 1,
          Math.floor((def.x - cx * this.chunkSize) / subSize)
        )
      );
      const sy = Math.max(
        0,
        Math.min(
          CANOPY_SUBTILE_GRID - 1,
          Math.floor((def.y - cy * this.chunkSize) / subSize)
        )
      );
      const ownerSub = visual.subTiles[sy * CANOPY_SUBTILE_GRID + sx];
      if (ownerSub) {
        return ownerSub.lod;
      }
    }
    const ownerOriginX = Math.floor(def.x / subSize) * subSize;
    const ownerOriginY = Math.floor(def.y / subSize) * subSize;
    return shouldUseCanopyLod(
      ownerOriginX + subSize / 2,
      ownerOriginY + subSize / 2,
      this.lastFocusX,
      this.lastFocusY,
      this.lastZoom
    );
  }

  private updateSubTileLodsAndBake(
    focusX: number,
    focusY: number,
    zoom: number
  ): void {
    this.lastFocusX = focusX;
    this.lastFocusY = focusY;
    this.lastZoom = zoom;

    const lodFlippedSubs: CanopySubTile[] = [];
    // Pass 1: update LOD state for all sub-tiles before baking any so neighbors agree
    for (const visual of this.loaded.values()) {
      for (const sub of visual.subTiles) {
        const wantLod = shouldUseCanopyLod(
          sub.originX + sub.size / 2,
          sub.originY + sub.size / 2,
          focusX,
          focusY,
          zoom
        );
        if (sub.lod !== wantLod) {
          sub.lod = wantLod;
          sub.dirty = true;
          lodFlippedSubs.push(sub);
        }
      }
    }

    for (const sub of lodFlippedSubs) {
      const pad = 180;
      this.markSubTilesIntersectingBoundsDirty(
        sub.originX - pad,
        sub.originY - pad,
        sub.originX + sub.size + pad,
        sub.originY + sub.size + pad
      );
    }

    // Flush all nearDirty sub-tiles in view immediately so pooled swaps have 0 lag/seams.
    for (const visual of this.loaded.values()) {
      const chunk = this.terrain.getChunk(visual.cx, visual.cy);
      if (!chunk) continue;
      for (const sub of visual.subTiles) {
        if (sub.nearDirty && sub.inView) {
          this.rebakeCanopySubTile(chunk, sub);
        }
      }
    }

    // Pass 2: rebake dirty LOD / season sub-tiles within per-frame budget
    let baked = 0;
    for (const onlyVisible of [true, false]) {
      if (baked >= CANOPY_REBAKE_BUDGET_PER_FRAME) break;
      for (const visual of this.loaded.values()) {
        if (baked >= CANOPY_REBAKE_BUDGET_PER_FRAME) break;
        const chunk = this.terrain.getChunk(visual.cx, visual.cy);
        if (!chunk) continue;
        for (const sub of visual.subTiles) {
          if (baked >= CANOPY_REBAKE_BUDGET_PER_FRAME) break;
          if (!sub.dirty) continue;
          if (onlyVisible && !sub.inView) continue;
          this.rebakeCanopySubTile(chunk, sub);
          baked++;
        }
      }
    }
  }

  private rebakeCanopySubTile(chunk: TerrainChunk, sub: CanopySubTile): void {
    const nextKey = this.bakeCanopySubTile(chunk, sub, sub.texKey || undefined);
    sub.dirty = false;
    sub.nearDirty = false;
    if (nextKey !== sub.texKey) {
      const prevKey = sub.texKey;
      sub.texKey = nextKey;
      sub.image?.setTexture(nextKey);
      if (prevKey) {
        this.removeManagedTexture(prevKey);
      }
    }
  }

  private bakeCanopySubTile(
    chunk: TerrainChunk,
    sub: CanopySubTile,
    reuseKey?: string
  ): string {
    let key = reuseKey ?? '';
    let texture: Phaser.Textures.CanvasTexture | null = null;
    if (key && this.scene.textures.exists(key)) {
      texture = this.scene.textures.get(key) as Phaser.Textures.CanvasTexture;
    } else {
      key = `strandkin-canopy-sub-${this.zone.id}-${chunk.cx}-${chunk.cy}-${sub.sx}-${sub.sy}-${this.keyCounter++}`;
      texture = this.createManagedCanvasTexture(key, sub.size, sub.size);
    }
    if (!texture) return key;

    const ctx = texture.context;
    ctx.clearRect(0, 0, sub.size, sub.size);

    const minX = sub.originX;
    const minY = sub.originY;
    const maxX = minX + sub.size;
    const maxY = minY + sub.size;

    const treesToDraw: ZoneTreeDef[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbour = this.terrain.getChunk(chunk.cx + dx, chunk.cy + dy);
        if (!neighbour) continue;

        for (const def of neighbour.trees) {
          if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
          if (!isTreeFadeEligible(def)) continue;
          if (this.nearSprites.has(def.id)) continue;

          const pad = def.canopyRadius * 1.4 + 8;
          if (
            def.x + pad < minX ||
            def.x - pad > maxX ||
            def.y + pad < minY ||
            def.y - pad > maxY
          ) {
            continue;
          }
          treesToDraw.push(def);
        }
      }
    }

    // Deterministic world-space painter's order ensures adjacent sub-tiles/chunks
    // never reverse overlap order along chunk boundaries.
    treesToDraw.sort((a, b) => (a.canopyDiameter ?? a.canopyRadius * 2) - (b.canopyDiameter ?? b.canopyRadius * 2) || a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    for (const def of treesToDraw) {
      const treeLod = this.isTreeCanopyLod(def);
      const texKey = treeLod
        ? this.treeFactory.ensureLod(def, this.season)
        : this.treeFactory.ensureCanopy(def, this.season);
      const source = this.treeFactory.getSource(texKey);
      const texSize = this.treeFactory.getTextureSize(texKey);
      if (!source || texSize.width <= 0 || texSize.height <= 0) continue;

      const scale = this.treeFactory.getCanopyScale(def);
      ctx.save();
      ctx.translate(def.x - minX, def.y - minY);
      if (!treeLod && def.rotation !== 0) {
        ctx.rotate(def.rotation);
      }
      ctx.scale(scale, scale);
      ctx.drawImage(
        source,
        -texSize.width / 2,
        -texSize.height / 2,
        texSize.width,
        texSize.height
      );
      ctx.restore();
    }

    texture.refresh();
    return key;
  }

  private bakeChunkUnder(chunk: TerrainChunk): string {
    const textureSize = this.chunkSize + GROUND_BLEED * 2;
    const key = `strandkin-under-${this.zone.id}-${chunk.cx}-${chunk.cy}-${this.season}-${this.keyCounter++}`;
    const texture = this.createManagedCanvasTexture(key, textureSize, textureSize);
    if (!texture) return key;

    const ctx = texture.context;
    ctx.clearRect(0, 0, textureSize, textureSize);

    const visibleTrees: Array<{ def: ZoneTreeDef; isBush: boolean }> = [];
    const margin = 220;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbour = this.terrain.getChunk(chunk.cx + dx, chunk.cy + dy);
        if (!neighbour) continue;
        for (const def of neighbour.trees) {
          if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
          const isBush = def.kind === 'bush' || def.trunkRadius <= 0;
          if (isBush && !this.debugVisibility.bushes) continue;
          if (!isBush && !this.debugVisibility.trees) continue;
          if (
            def.x + margin < chunk.originX ||
            def.x - margin > chunk.originX + this.chunkSize ||
            def.y + margin < chunk.originY ||
            def.y - margin > chunk.originY + this.chunkSize
          ) {
            continue;
          }
          visibleTrees.push({ def, isBush });
        }
      }
    }

    // Pass 1: Tree and bush ground shadows
    for (const { def, isBush } of visibleTrees) {
      const shadowKey = this.treeFactory.ensureShadow(def, this.season);
      const source = this.treeFactory.getSource(shadowKey);
      const texSize = this.treeFactory.getTextureSize(shadowKey);
      if (!source || texSize.width <= 0 || texSize.height <= 0) continue;

      const scale = this.treeFactory.getCanopyScale(def);
      const shadowOffset = (isBush ? 3.5 : 6) * (def.canopyRadius / 94);
      const lx = GROUND_BLEED + def.x - shadowOffset - chunk.originX;
      const ly = GROUND_BLEED + def.y + shadowOffset * 1.3 - chunk.originY;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(scale, scale);
      ctx.drawImage(
        source,
        -texSize.width / 2,
        -texSize.height / 2,
        texSize.width,
        texSize.height
      );
      ctx.restore();
    }

    // Pass 2: Tree trunks (solid trunks stay crisp underneath player/canopy)
    for (const { def, isBush } of visibleTrees) {
      if (isBush || def.trunkRadius <= 0) continue;
      const trunkKey = this.treeFactory.ensureTrunk(def);
      const source = this.treeFactory.getSource(trunkKey);
      const texSize = this.treeFactory.getTextureSize(trunkKey);
      if (!source || texSize.width <= 0 || texSize.height <= 0) continue;

      const scale = this.treeFactory.getTrunkScale(def);
      const lx = GROUND_BLEED + def.x - chunk.originX;
      const ly = GROUND_BLEED + def.y - chunk.originY;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(scale, scale);
      ctx.drawImage(
        source,
        -texSize.width / 2,
        -texSize.height / 2,
        texSize.width,
        texSize.height
      );
      ctx.restore();
    }

    // Pass 3: Bushes baked directly into under-layer (never fade and sit under canopy/player)
    for (const { def, isBush } of visibleTrees) {
      if (!isBush) continue;
      const canopyKey = this.treeFactory.ensureCanopy(def, this.season);
      const source = this.treeFactory.getSource(canopyKey);
      const texSize = this.treeFactory.getTextureSize(canopyKey);
      if (!source || texSize.width <= 0 || texSize.height <= 0) continue;

      const scale = this.treeFactory.getCanopyScale(def);
      const lx = GROUND_BLEED + def.x - chunk.originX;
      const ly = GROUND_BLEED + def.y - chunk.originY;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(def.rotation);
      ctx.scale(scale, scale);
      ctx.drawImage(
        source,
        -texSize.width / 2,
        -texSize.height / 2,
        texSize.width,
        texSize.height
      );
      ctx.restore();
    }

    texture.refresh();
    return key;
  }

  private rebakeChunkUnder(visual: ChunkVisual): void {
    const chunk = this.terrain.getChunk(visual.cx, visual.cy);
    if (!chunk) return;
    const prevKey = visual.underKey;
    const nextKey = this.bakeChunkUnder(chunk);
    visual.under.setTexture(nextKey);
    visual.underKey = nextKey;
    this.removeManagedTexture(prevKey);
  }

  setDensityMultiplier(multiplier: number): number {
    const next = this.terrain.setDensityMultiplier(multiplier);
    if (Math.abs(next - this.densityMultiplier) < 1e-6) return next;
    this.densityMultiplier = next;

    // Clear near pool cleanly so it refreshes against the new tree set
    for (const entry of this.nearSprites.values()) {
      this.releasePoolSprite(entry.sprite);
    }
    this.nearSprites.clear();

    for (const visual of this.loaded.values()) {
      const chunk = this.terrain.getChunk(visual.cx, visual.cy);
      if (!chunk) continue;

      let centerTreesCount = 0;
      let centerBushesCount = 0;
      for (const def of chunk.trees) {
        if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
        if (def.kind === 'bush' || def.trunkRadius <= 0) {
          centerBushesCount++;
        } else {
          centerTreesCount++;
        }
      }
      visual.centerTreesCount = centerTreesCount;
      visual.centerBushesCount = centerBushesCount;

      for (const sub of visual.subTiles) {
        const centerTrees: ZoneTreeDef[] = [];
        for (const def of chunk.trees) {
          if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
          if (!isTreeFadeEligible(def)) continue;
          if (
            def.x >= sub.originX &&
            def.x < sub.originX + sub.size &&
            def.y >= sub.originY &&
            def.y < sub.originY + sub.size
          ) {
            centerTrees.push(def);
          }
        }
        sub.centerTrees = centerTrees;
        sub.dirty = true;
      }

      if (visual.underInView) {
        this.rebakeChunkUnder(visual);
      } else {
        this.pendingUnderRebake.set(this.chunkKey(visual.cx, visual.cy), visual);
      }
    }

    if (this.lastCamera) {
      const zoom = this.lastCamera.zoom > 0 ? this.lastCamera.zoom : 1;
      const focusX = this.lastCamera.scrollX + this.lastCamera.width / (2 * zoom);
      const focusY = this.lastCamera.scrollY + this.lastCamera.height / (2 * zoom);
      this.updateCameraVisibility(this.lastCamera);
      this.updateSubTileLodsAndBake(focusX, focusY, zoom);
    }

    if (this.pathMapVisible) this.rebuildPathMap();
    return next;
  }

  getDensityMultiplier(): number {
    return this.densityMultiplier;
  }

  setPathMapVisible(visible: boolean): void {
    this.pathMapVisible = visible;
    if (!visible) {
      this.pathMapImage?.setVisible(false);
      return;
    }
    if (
      !this.pathMapImage ||
      this.pathMapDensity === null ||
      Math.abs(this.pathMapDensity - this.densityMultiplier) > 1e-6
    ) {
      this.rebuildPathMap();
    }
    this.pathMapImage?.setVisible(true);
  }

  isPathMapVisible(): boolean {
    return this.pathMapVisible;
  }

  getLastReachablePercent(): number {
    return this.lastReachablePercent;
  }

  private rebuildPathMap(): void {
    const gridPx = 16;
    const result = this.terrain.computePathMap(this.densityMultiplier, gridPx);
    this.pathMapDensity = this.densityMultiplier;
    this.lastReachablePercent = result.percentageOfWalkable;
    const key = `strandkin-path-${this.zone.id}-${this.keyCounter++}`;
    const texture = this.scene.textures.createCanvas(
      key,
      result.cols,
      result.rows
    );
    if (!texture) return;

    const imageData = texture.context.createImageData(result.cols, result.rows);
    const data = imageData.data;
    for (let i = 0; i < result.state.length; i++) {
      const state = result.state[i];
      const offset = i * 4;
      if (state === 1) {
        data[offset] = 190;
        data[offset + 1] = 58;
        data[offset + 2] = 46;
        data[offset + 3] = 210;
      } else if (state === 2) {
        data[offset] = 72;
        data[offset + 1] = 168;
        data[offset + 2] = 92;
        data[offset + 3] = 105;
      } else {
        data[offset] = 150;
        data[offset + 1] = 150;
        data[offset + 2] = 150;
        data[offset + 3] = 70;
      }
    }
    texture.context.putImageData(imageData, 0, 0);
    texture.refresh();

    if (this.pathMapImage) {
      this.pathMapImage.destroy();
    }
    if (this.pathMapKey && this.scene.textures.exists(this.pathMapKey)) {
      this.scene.textures.remove(this.pathMapKey);
    }

    this.pathMapKey = key;
    this.pathMapImage = this.scene.add
      .image(0, 0, key)
      .setOrigin(0, 0)
      .setDepth(60)
      .setAlpha(0.6)
      .setVisible(this.pathMapVisible);
    this.pathMapImage.setScale(
      this.zone.width / result.cols,
      this.zone.height / result.rows
    );
  }

  private updateCameraVisibility(camera: Phaser.Cameras.Scene2D.Camera): void {
    const zoom = camera.zoom > 0 ? camera.zoom : 1;
    const viewLeft = camera.scrollX;
    const viewTop = camera.scrollY;
    const viewRight = viewLeft + camera.width / zoom;
    const viewBottom = viewTop + camera.height / zoom;

    for (const visual of this.loaded.values()) {
      const originX = visual.cx * this.chunkSize;
      const originY = visual.cy * this.chunkSize;
      const chunkRight = originX + this.chunkSize;
      const chunkBottom = originY + this.chunkSize;

      const groundInView =
        chunkRight + GROUND_BLEED >= viewLeft &&
        originX - GROUND_BLEED <= viewRight &&
        chunkBottom + GROUND_BLEED >= viewTop &&
        originY - GROUND_BLEED <= viewBottom;
      visual.groundInView = groundInView;
      visual.ground.setVisible(groundInView);

      visual.underInView =
        groundInView &&
        (this.debugVisibility.trees || this.debugVisibility.bushes);
      visual.under.setVisible(visual.underInView);

      for (const sub of visual.subTiles) {
        const subInView =
          sub.originX + sub.size >= viewLeft &&
          sub.originX <= viewRight &&
          sub.originY + sub.size >= viewTop &&
          sub.originY <= viewBottom;
        sub.inView = subInView;
        sub.image.setVisible(subInView && this.debugVisibility.trees);
      }

      const contentInView =
        chunkRight + 240 >= viewLeft &&
        originX - 240 <= viewRight &&
        chunkBottom + 240 >= viewTop &&
        originY - 240 <= viewBottom;

      for (const prop of visual.props) {
        if (!contentInView) {
          prop.inView = false;
          prop.sprite.setVisible(false);
          continue;
        }
        const categoryVisible =
          this.debugVisibility[getPropDebugCategory(prop.def.sprite)];
        if (!categoryVisible) {
          prop.inView = false;
          prop.sprite.setVisible(false);
          continue;
        }
        const margin = 64;
        const inView =
          prop.def.x + margin >= viewLeft &&
          prop.def.x - margin <= viewRight &&
          prop.def.y + margin >= viewTop &&
          prop.def.y - margin <= viewBottom;
        prop.inView = inView;
        prop.sprite.setVisible(inView);
      }
    }

    for (const entry of this.nearSprites.values()) {
      const margin = entry.def.canopyRadius * 1.25 + 24;
      const inView =
        this.debugVisibility.trees &&
        entry.def.x + margin >= viewLeft &&
        entry.def.x - margin <= viewRight &&
        entry.def.y + margin >= viewTop &&
        entry.def.y - margin <= viewBottom;
      entry.sprite.setVisible(inView);
    }
  }

  private unloadChunk(visual: ChunkVisual): void {
    for (const sub of visual.subTiles) {
      sub.image.destroy();
      this.removeManagedTexture(sub.texKey);
    }
    for (const prop of visual.props) {
      prop.sprite.destroy();
    }
    visual.under.destroy();
    this.removeManagedTexture(visual.underKey);
    visual.ground.destroy();
    this.removeManagedTexture(visual.groundKey);
  }

  private updateChunkPropsSeason(visual: ChunkVisual): void {
    for (const prop of visual.props) {
      const spriteId = resolveSeasonalPropSpriteId(
        prop.def.sprite,
        prop.def.seasonSprites,
        this.season
      );
      const texKey = this.propFactory.ensure(spriteId);
      if (texKey && prop.sprite.texture.key !== texKey) {
        prop.sprite.setTexture(texKey);
      }
    }
  }

  private rebakeChunkGround(visual: ChunkVisual): void {
    const chunk = this.terrain.getChunk(visual.cx, visual.cy);
    if (!chunk) return;

    const nextKey = this.bakeChunkGround(chunk);
    const previousKey = visual.groundKey;
    visual.ground.setTexture(nextKey);
    visual.groundKey = nextKey;
    this.removeManagedTexture(previousKey);
  }

  private bakeChunkGround(chunk: TerrainChunk): string {
    const startedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const profile = this.terrain.getSeasonProfile(this.season);
    const palette = profile.palette;
    const textureSize = this.chunkSize + GROUND_BLEED * 2;
    const localOffset = GROUND_BLEED;
    const key = `strandkin-ground-${this.zone.id}-${chunk.cx}-${chunk.cy}-${this.season}-${this.keyCounter++}`;

    const texture = this.createManagedCanvasTexture(
      key,
      textureSize,
      textureSize
    );
    if (!texture) {
      this.lastBakeMs = 0;
      return key;
    }

    const ctx = texture.context;
    ctx.clearRect(0, 0, textureSize, textureSize);

    const baseRgb = hexToRgb(palette.base);
    const mossRgb = hexToRgb(palette.moss);
    const soilRgb = hexToRgb(palette.soil);
    const litterRgb = hexToRgb(palette.litter);
    const snowRgb = hexToRgb(palette.snow);

    this.paintMaterialBase(
      ctx,
      chunk,
      profile,
      baseRgb,
      mossRgb,
      soilRgb,
      litterRgb,
      snowRgb
    );

    this.paintTonalPatches(ctx, chunk, textureSize);

    if (this.terrain.hasFixedMap()) {
      this.paintFixedMapBurntWashedLayers(ctx, chunk, textureSize);
      this.paintFixedMapWaterAndShores(ctx, chunk, profile, textureSize);
    }

    // Spawn clearing accent, softly blended across chunk boundaries.
    const accentRadius = this.terrain.getAccentRadius() + 210;
    const spawn = this.zone.spawn;
    const accentX = localOffset + spawn.x - chunk.originX;
    const accentY = localOffset + spawn.y - chunk.originY;
    if (
      accentX + accentRadius > 0 &&
      accentY + accentRadius > 0 &&
      accentX - accentRadius < textureSize &&
      accentY - accentRadius < textureSize
    ) {
      const gradient = ctx.createRadialGradient(
        accentX,
        accentY,
        0,
        accentX,
        accentY,
        accentRadius
      );
      gradient.addColorStop(0, rgbaFromHex(palette.accent, 0.56));
      gradient.addColorStop(0.55, rgbaFromHex(palette.accent, 0.24));
      gradient.addColorStop(1, rgbaFromHex(palette.accent, 0));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, textureSize, textureSize);
    }

    this.paintGroundDetail(ctx, chunk, profile);
    this.paintGrain(ctx, chunk);

    if (!this.terrain.hasFixedMap()) {
      ctx.strokeStyle = rgbaFromHex(this.zone.palette.grid, 0.5);
      ctx.lineWidth = 1;
      const gridStep = 160;
      const firstGridX = Math.ceil(chunk.originX / gridStep) * gridStep;
      const firstGridY = Math.ceil(chunk.originY / gridStep) * gridStep;
      for (let gx = firstGridX; gx <= chunk.originX + this.chunkSize; gx += gridStep) {
        const lx = localOffset + gx - chunk.originX + 0.5;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, textureSize);
        ctx.stroke();
      }
      for (let gy = firstGridY; gy <= chunk.originY + this.chunkSize; gy += gridStep) {
        const ly = localOffset + gy - chunk.originY + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(textureSize, ly);
        ctx.stroke();
      }
    }

    this.drawWaterBodies(ctx, chunk, localOffset, textureSize);

    if (this.terrain.hasFixedMap()) {
      drawFixedMapDecor(
        ctx,
        this.terrain.getFixedChunkDecor(chunk.cx, chunk.cy),
        {
          originX: chunk.originX,
          originY: chunk.originY,
          localOffset,
          textureSize,
          season: this.season,
          showLogs: this.debugVisibility.logs,
          skipInteractiveContainers: true,
        }
      );
    }

    for (const obstacle of chunk.obstacles) {
      this.drawObstacle(ctx, obstacle, chunk, localOffset);
    }

    this.drawGroundDecals(ctx, chunk, localOffset, textureSize);

    // World perimeter.
    ctx.strokeStyle = this.zone.palette.border;
    ctx.lineWidth = 3;
    if (chunk.originX <= 0) {
      ctx.beginPath();
      ctx.moveTo(localOffset + 1.5, 0);
      ctx.lineTo(localOffset + 1.5, textureSize);
      ctx.stroke();
    }
    if (chunk.originY <= 0) {
      ctx.beginPath();
      ctx.moveTo(0, localOffset + 1.5);
      ctx.lineTo(textureSize, localOffset + 1.5);
      ctx.stroke();
    }
    if (chunk.originX + this.chunkSize >= this.zone.width) {
      const lx = localOffset + this.zone.width - chunk.originX - 1.5;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, textureSize);
      ctx.stroke();
    }
    if (chunk.originY + this.chunkSize >= this.zone.height) {
      const ly = localOffset + this.zone.height - chunk.originY - 1.5;
      ctx.beginPath();
      ctx.moveTo(0, ly);
      ctx.lineTo(textureSize, ly);
      ctx.stroke();
    }

    texture.refresh();

    const finishedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastBakeMs = finishedAt - startedAt;
    return key;
  }

  private getScratchCanvas(
    slot: 'base' | 'water',
    width: number,
    height: number
  ): HTMLCanvasElement {
    let canvas = slot === 'base' ? this.scratchBaseCanvas : this.scratchWaterCanvas;
    if (!canvas) {
      canvas = document.createElement('canvas');
      if (slot === 'base') this.scratchBaseCanvas = canvas;
      else this.scratchWaterCanvas = canvas;
    }
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    return canvas;
  }

  /**
   * Paints continuous multi-layer material weights into a low-res buffer with a
   * 2-tile neighbour margin, applies a gentle 3x3 kernel filter to erase grid
   * faceting, and upscales smoothly onto the chunk texture.
   */
  private paintMaterialBase(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    profile: TerrainSeasonProfile,
    baseRgb: Rgb,
    mossRgb: Rgb,
    soilRgb: Rgb,
    litterRgb: Rgb,
    snowRgb: Rgb
  ): void {
    const tilesPerSide = chunk.tilesPerSide;
    const margin = 2;
    const sourceSize = tilesPerSide + margin * 2;
    const tileCanvas = this.getScratchCanvas('base', sourceSize, sourceSize);
    const tileCtx = tileCanvas.getContext('2d');
    if (!tileCtx) return;

    const totalTilesX = this.terrain.chunkCountX * tilesPerSide;
    const totalTilesY = this.terrain.chunkCountY * tilesPerSide;
    const pixelCount = sourceSize * sourceSize;
    const rawR = new Float32Array(pixelCount);
    const rawG = new Float32Array(pixelCount);
    const rawB = new Float32Array(pixelCount);
    const seed = this.terrain.seed || 20261205;

    const ashRgb: Rgb = { r: 88, g: 85, b: 79 };
    const charRgb: Rgb = { r: 22, g: 19, b: 17 };
    const scorchRgb: Rgb = { r: 44, g: 33, b: 24 };

    for (let ty = -margin; ty < tilesPerSide + margin; ty++) {
      for (let tx = -margin; tx < tilesPerSide + margin; tx++) {
        let gx = chunk.cx * tilesPerSide + tx;
        let gy = chunk.cy * tilesPerSide + ty;
        if (gx < 0) gx = 0;
        else if (gx >= totalTilesX) gx = totalTilesX - 1;
        if (gy < 0) gy = 0;
        else if (gy >= totalTilesY) gy = totalTilesY - 1;

        const cx = Math.floor(gx / tilesPerSide);
        const cy = Math.floor(gy / tilesPerSide);
        const neighbour = this.terrain.getChunk(cx, cy);
        let pixel = baseRgb;

        if (neighbour) {
          const index =
            (gy - cy * tilesPerSide) * tilesPerSide + (gx - cx * tilesPerSide);
          const mossW = (neighbour.mossWeights[index] ?? 0) / 255;
          const soilW = (neighbour.soilWeights[index] ?? 0) / 255;
          const litterW = (neighbour.litterWeights[index] ?? 0) / 255;

          pixel = mixRgb(baseRgb, litterRgb, litterW * 0.86);
          pixel = mixRgb(pixel, soilRgb, soilW * 0.88);
          pixel = mixRgb(pixel, mossRgb, mossW * 0.88);

          const terrainId = neighbour.terrainIds?.[index];
          if (terrainId === 11) {
            // 3(a) Burnt area: charred earth, soot pockets, and wind-drifted pale wood ash
            const wx = (gx + 0.5) * chunk.tileSize;
            const wy = (gy + 0.5) * chunk.tileSize;
            const ashDrift = fbm2D(wx * 0.0085, wy * 0.0085, seed + 211, 2);
            const sootPatch = fbm2D(wx * 0.022, wy * 0.022, seed + 317, 2);
            let burntPixel = mixRgb(scorchRgb, charRgb, Math.min(1, sootPatch * 1.3));
            if (ashDrift > 0.52) {
              burntPixel = mixRgb(
                burntPixel,
                ashRgb,
                Math.min(0.75, (ashDrift - 0.52) * 1.9)
              );
            }
            pixel = mixRgb(pixel, burntPixel, 0.86);
          } else {
            const tintAlpha = (neighbour.tintA?.[index] ?? 0) / 255;
            if (tintAlpha > 0.001) {
              pixel = mixRgb(
                pixel,
                {
                  r: neighbour.tintR?.[index] ?? 0,
                  g: neighbour.tintG?.[index] ?? 0,
                  b: neighbour.tintB?.[index] ?? 0,
                },
                tintAlpha
              );
            }
          }

          const shade = (neighbour.shades[index] ?? 128) / 128;
          pixel = shadeRgb(pixel, shade);

          const snowAmount =
            (profile.snowCover * (neighbour.snowMask[index] ?? 0)) / 255;
          if (snowAmount > 0.01) {
            pixel = mixRgb(pixel, snowRgb, snowAmount * 0.9);
          }
        }

        const idx = (ty + margin) * sourceSize + (tx + margin);
        rawR[idx] = pixel.r;
        rawG[idx] = pixel.g;
        rawB[idx] = pixel.b;
      }
    }

    const smoothR = this.terrain.hasFixedMap()
      ? boxBlur(rawR, sourceSize, 2)
      : rawR;
    const smoothG = this.terrain.hasFixedMap()
      ? boxBlur(rawG, sourceSize, 2)
      : rawG;
    const smoothB = this.terrain.hasFixedMap()
      ? boxBlur(rawB, sourceSize, 2)
      : rawB;

    const image = tileCtx.createImageData(sourceSize, sourceSize);
    const data = image.data;
    for (let y = 0; y < sourceSize; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y1 = y;
      const y2 = y + 1 < sourceSize ? y + 1 : sourceSize - 1;
      for (let x = 0; x < sourceSize; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x;
        const x2 = x + 1 < sourceSize ? x + 1 : sourceSize - 1;

        const r =
          (smoothR[y0 * sourceSize + x0] +
            smoothR[y0 * sourceSize + x1] * 2 +
            smoothR[y0 * sourceSize + x2] +
            smoothR[y1 * sourceSize + x0] * 2 +
            smoothR[y1 * sourceSize + x1] * 4 +
            smoothR[y1 * sourceSize + x2] * 2 +
            smoothR[y2 * sourceSize + x0] +
            smoothR[y2 * sourceSize + x1] * 2 +
            smoothR[y2 * sourceSize + x2]) /
          16;
        const g =
          (smoothG[y0 * sourceSize + x0] +
            smoothG[y0 * sourceSize + x1] * 2 +
            smoothG[y0 * sourceSize + x2] +
            smoothG[y1 * sourceSize + x0] * 2 +
            smoothG[y1 * sourceSize + x1] * 4 +
            smoothG[y1 * sourceSize + x2] * 2 +
            smoothG[y2 * sourceSize + x0] +
            smoothG[y2 * sourceSize + x1] * 2 +
            smoothG[y2 * sourceSize + x2]) /
          16;
        const b =
          (smoothB[y0 * sourceSize + x0] +
            smoothB[y0 * sourceSize + x1] * 2 +
            smoothB[y0 * sourceSize + x2] +
            smoothB[y1 * sourceSize + x0] * 2 +
            smoothB[y1 * sourceSize + x1] * 4 +
            smoothB[y1 * sourceSize + x2] * 2 +
            smoothB[y2 * sourceSize + x0] +
            smoothB[y2 * sourceSize + x1] * 2 +
            smoothB[y2 * sourceSize + x2]) /
          16;

        const offset = (y * sourceSize + x) * 4;
        data[offset] = Math.round(r);
        data[offset + 1] = Math.round(g);
        data[offset + 2] = Math.round(b);
        data[offset + 3] = 255;
      }
    }

    tileCtx.putImageData(image, 0, 0);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const span = chunk.size + margin * 2 * chunk.tileSize;
    ctx.drawImage(
      tileCanvas,
      GROUND_BLEED - margin * chunk.tileSize,
      GROUND_BLEED - margin * chunk.tileSize,
      span,
      span
    );
  }

  /**
   * 3(d): Renders realistic top-down boreal water shorelines, translucent tannin
   * shallows, deep peat lake & sea gradients, bog pools, ripples, and shore sedge
   * directly from the fixed map's terrainIds grid.
   */
  private paintFixedMapWaterAndShores(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    _profile: TerrainSeasonProfile,
    textureSize: number
  ): void {
    const tilesPerSide = chunk.tilesPerSide;
    const margin = 2;
    const sourceSize = tilesPerSide + margin * 2;
    const totalTilesX = this.terrain.chunkCountX * tilesPerSide;
    const totalTilesY = this.terrain.chunkCountY * tilesPerSide;
    const pixelCount = sourceSize * sourceSize;

    const rawWater = new Float32Array(pixelCount);
    const rawDeep = new Float32Array(pixelCount);
    const rawBog = new Float32Array(pixelCount);
    let hasWaterOrBog = false;

    for (let ty = -margin; ty < tilesPerSide + margin; ty++) {
      for (let tx = -margin; tx < tilesPerSide + margin; tx++) {
        let gx = chunk.cx * tilesPerSide + tx;
        let gy = chunk.cy * tilesPerSide + ty;
        if (gx < 0) gx = 0;
        else if (gx >= totalTilesX) gx = totalTilesX - 1;
        if (gy < 0) gy = 0;
        else if (gy >= totalTilesY) gy = totalTilesY - 1;

        const cx = Math.floor(gx / tilesPerSide);
        const cy = Math.floor(gy / tilesPerSide);
        const neighbour = this.terrain.getChunk(cx, cy);
        const idx = (ty + margin) * sourceSize + (tx + margin);
        if (!neighbour?.terrainIds) continue;

        const tileIdx =
          (gy - cy * tilesPerSide) * tilesPerSide + (gx - cx * tilesPerSide);
        const id = neighbour.terrainIds[tileIdx];

        if (id === 0 || id === 4) {
          rawWater[idx] = 1;
          rawDeep[idx] = id === 4 ? 1 : 0.85;
          hasWaterOrBog = true;
        } else if (id === 1 || id === 3) {
          rawWater[idx] = id === 3 ? 0.85 : 0.72;
          rawDeep[idx] = 0.15;
          hasWaterOrBog = true;
        } else if (id === 5) {
          rawBog[idx] = 1;
          hasWaterOrBog = true;
        }
      }
    }

    if (!hasWaterOrBog) return;

    const waterBlur = boxBlur(rawWater, sourceSize, 2);
    const deepBlur = boxBlur(rawDeep, sourceSize, 2);
    const bogBlur = boxBlur(rawBog, sourceSize, 2);

    const frozen = this.season === 'winter' || this.season === 'winter_snow';
    const subRes = 4; // 4 px per world tile (128x128 over chunk) -> fast & silky shorelines
    const bufSize = tilesPerSide * subRes + 2;
    const waterCanvas = this.getScratchCanvas('water', bufSize, bufSize);
    const waterCtx = waterCanvas.getContext('2d');
    if (!waterCtx) return;

    const img = waterCtx.createImageData(bufSize, bufSize);
    const data = img.data;
    const seed = this.terrain.seed || 20261205;

    const wetBank: Rgb = frozen ? { r: 58, g: 64, b: 68 } : { r: 32, g: 28, b: 22 };
    const shallowTint: Rgb = frozen ? { r: 102, g: 132, b: 150 } : { r: 28, g: 56, b: 56 };
    const midTint: Rgb = frozen ? { r: 126, g: 156, b: 174 } : { r: 16, g: 37, b: 42 };
    const deepTint: Rgb = frozen ? { r: 148, g: 178, b: 196 } : { r: 9, g: 23, b: 29 };
    const bogPool: Rgb = frozen ? { r: 104, g: 126, b: 140 } : { r: 22, g: 34, b: 27 };

    for (let py = 0; py < bufSize; py++) {
      const gx = margin - 0.25;
      const gy = margin + py / subRes - 0.125;
      for (let px = 0; px < bufSize; px++) {
        const sx = gx + px / subRes;
        const wx = chunk.originX + (sx - margin) * chunk.tileSize;
        const wy = chunk.originY + (gy - margin) * chunk.tileSize;

        const wBase = sampleBilinear(waterBlur, sourceSize, sx, gy);
        const dBase = sampleBilinear(deepBlur, sourceSize, sx, gy);
        const bBase = sampleBilinear(bogBlur, sourceSize, sx, gy);

        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;

        if (wBase > 0.08) {
          const shoreNoise = (fbm2D(wx * 0.015, wy * 0.015, seed + 409, 2) - 0.5) * 0.18;
          const w = wBase + shoreNoise;
          if (w > 0.14) {
            if (w < 0.34) {
              const t = (w - 0.14) / 0.2;
              const bankMix = mixRgb(wetBank, shallowTint, t * 0.45);
              r = bankMix.r;
              g = bankMix.g;
              b = bankMix.b;
              a = Math.round((0.35 + t * 0.45) * 255);
            } else if (w < 0.56) {
              const t = (w - 0.34) / 0.22;
              const col = mixRgb(shallowTint, midTint, t);
              r = col.r;
              g = col.g;
              b = col.b;
              a = Math.round((0.8 + t * 0.18) * 255);
            } else {
              const depthT = Math.min(1, dBase * 1.15);
              const col = mixRgb(midTint, deepTint, depthT);
              r = col.r;
              g = col.g;
              b = col.b;
              a = 252;
            }
          }
        } else if (bBase > 0.3) {
          // Organic dark peat-bog pools in depressed bog hollows
          const bogNoise = fbm2D(wx * 0.018, wy * 0.018, seed + 523, 2);
          if (bogNoise > 0.57 && bBase > 0.48) {
            const poolStrength = Math.min(1, (bogNoise - 0.57) * 5.2);
            const col = mixRgb(wetBank, bogPool, poolStrength);
            r = col.r;
            g = col.g;
            b = col.b;
            a = Math.round((0.45 + poolStrength * 0.45) * 255);
          }
        }

        const off = (py * bufSize + px) * 4;
        data[off] = r;
        data[off + 1] = g;
        data[off + 2] = b;
        data[off + 3] = a;
      }
    }

    waterCtx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      waterCanvas,
      0,
      0,
      bufSize,
      bufSize,
      GROUND_BLEED - 2,
      GROUND_BLEED - 2,
      chunk.size + 4,
      chunk.size + 4
    );

    // Subtle surface ripples / ice hairline highlights & organic shoreline reeds
    const random = mulberry32(hash32(chunk.cx, chunk.cy, 8821));
    ctx.lineCap = 'round';

    for (let ty = 0; ty < tilesPerSide; ty++) {
      for (let tx = 0; tx < tilesPerSide; tx++) {
        const idx = (ty + margin) * sourceSize + (tx + margin);
        const wVal = waterBlur[idx];
        const bVal = bogBlur[idx];
        const lx = GROUND_BLEED + (tx + 0.5) * chunk.tileSize;
        const ly = GROUND_BLEED + (ty + 0.5) * chunk.tileSize;
        if (lx < -12 || ly < -12 || lx > textureSize + 12 || ly > textureSize + 12) continue;

        if (wVal > 0.56 && random() < 0.24) {
          const rx = lx + (random() - 0.5) * 12;
          const ry = ly + (random() - 0.5) * 10;
          const len = 7 + random() * 14;
          ctx.strokeStyle = frozen
            ? `rgba(225, 242, 252, ${0.14 + random() * 0.16})`
            : `rgba(140, 185, 200, ${0.07 + random() * 0.08})`;
          ctx.lineWidth = frozen ? 1.1 : 1.3;
          ctx.beginPath();
          ctx.moveTo(rx - len * 0.5, ry);
          ctx.quadraticCurveTo(rx, ry - (frozen ? 0 : 1.5), rx + len * 0.5, ry + (frozen ? (random() - 0.5) * 4 : 0));
          ctx.stroke();
        } else if ((wVal > 0.18 && wVal < 0.42) || (bVal > 0.45 && random() < 0.16)) {
          // Shore sedge / reed tufts & wet shoreline pebbles
          if (random() < 0.36) {
            const tx0 = lx + (random() - 0.5) * 14;
            const ty0 = ly + (random() - 0.5) * 14;
            const reedCol = frozen
              ? 'rgba(130, 122, 100, 0.42)'
              : 'rgba(66, 84, 46, 0.54)';
            ctx.strokeStyle = reedCol;
            ctx.lineWidth = 1.1;
            const blades = 2 + Math.floor(random() * 3);
            for (let b = 0; b < blades; b++) {
              const ang = -Math.PI / 2 + (random() - 0.5) * 0.85;
              const blen = 4 + random() * 5;
              ctx.beginPath();
              ctx.moveTo(tx0 + (b - 1) * 1.5, ty0);
              ctx.lineTo(tx0 + Math.cos(ang) * blen, ty0 + Math.sin(ang) * blen);
              ctx.stroke();
            }
          } else if (random() < 0.22) {
            ctx.fillStyle = 'rgba(26, 28, 28, 0.42)';
            ctx.beginPath();
            ctx.ellipse(
              lx + (random() - 0.5) * 12,
              ly + (random() - 0.5) * 12,
              2 + random() * 2,
              1.4 + random() * 1.2,
              random() * Math.PI,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }
      }
    }

    ctx.restore();
  }

  /**
   * 3(a): Adds soft radial soot clouds, wind-blown ash drifts, and scorch streaks
   * across burnt tiles (terrain 11) without crisp repetitive spots.
   */
  private paintFixedMapBurntWashedLayers(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    textureSize: number
  ): void {
    const ids = chunk.terrainIds;
    if (!ids) return;

    let burntCount = 0;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] === 11) burntCount++;
    }
    if (burntCount === 0) return;

    const tilesPerSide = chunk.tilesPerSide;
    ctx.save();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ncx = chunk.cx + dx;
        const ncy = chunk.cy + dy;
        const neighbour = this.terrain.getChunk(ncx, ncy);
        if (!neighbour?.terrainIds) continue;

        for (let i = 0; i < 12; i++) {
          const rRng = mulberry32(hash32(ncx, ncy, 11093 + i * 97));
          const worldX = ncx * chunk.size + rRng() * chunk.size;
          const worldY = ncy * chunk.size + rRng() * chunk.size;
          const r = 65 + rRng() * 115;
          const stretch = 0.45 + rRng() * 0.35;
          const angle = 0.35 + (rRng() - 0.5) * 0.5;
          const isAsh = rRng() < 0.38;
          const a = isAsh ? 0.045 + rRng() * 0.05 : 0.08 + rRng() * 0.08;

          const tx = Math.min(tilesPerSide - 1, Math.max(0, Math.floor((worldX - ncx * chunk.size) / chunk.tileSize)));
          const ty = Math.min(tilesPerSide - 1, Math.max(0, Math.floor((worldY - ncy * chunk.size) / chunk.tileSize)));
          if (neighbour.terrainIds[ty * tilesPerSide + tx] !== 11) continue;

          const lx = GROUND_BLEED + worldX - chunk.originX;
          const ly = GROUND_BLEED + worldY - chunk.originY;
          if (lx + r < 0 || ly + r < 0 || lx - r > textureSize || ly - r > textureSize) continue;

          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(angle);
          ctx.scale(1, stretch);
          const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          if (isAsh) {
            grad.addColorStop(0, `rgba(110, 106, 98, ${a})`);
            grad.addColorStop(0.55, `rgba(82, 78, 72, ${a * 0.45})`);
            grad.addColorStop(1, 'rgba(82, 78, 72, 0)');
          } else {
            grad.addColorStop(0, `rgba(13, 10, 9, ${a})`);
            grad.addColorStop(0.6, `rgba(21, 17, 14, ${a * 0.45})`);
            grad.addColorStop(1, 'rgba(21, 17, 14, 0)');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(-r, -r, r * 2, r * 2);
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  private paintTonalPatches(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    textureSize: number
  ): void {
    const palette = this.terrain.getSeasonProfile(this.season).palette;
    const colors: Rgb[] = [
      hexToRgb(palette.moss),
      hexToRgb(palette.soil),
      hexToRgb(palette.litter),
      hexToRgb(palette.accent),
    ];

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ncx = chunk.cx + dx;
        const ncy = chunk.cy + dy;
        const random = mulberry32(hash32(ncx, ncy, 771));
        for (let i = 0; i < 4; i++) {
          const worldX = ncx * chunk.size + random() * chunk.size;
          const worldY = ncy * chunk.size + random() * chunk.size;
          const radius = 140 + random() * 210;
          const color = colors[Math.floor(random() * colors.length)];
          const lx = GROUND_BLEED + worldX - chunk.originX;
          const ly = GROUND_BLEED + worldY - chunk.originY;
          if (
            lx + radius < 0 ||
            ly + radius < 0 ||
            lx - radius > textureSize ||
            ly - radius > textureSize
          ) {
            continue;
          }
          const gradient = ctx.createRadialGradient(lx, ly, 0, lx, ly, radius);
          gradient.addColorStop(0, rgbaCss(color, 0.085));
          gradient.addColorStop(0.55, rgbaCss(color, 0.035));
          gradient.addColorStop(1, rgbaCss(color, 0));
          ctx.fillStyle = gradient;
          ctx.fillRect(lx - radius, ly - radius, radius * 2, radius * 2);
        }
      }
    }
  }

  private paintGroundDetail(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    profile: TerrainSeasonProfile
  ): void {
    const palette = profile.palette;
    const mossLit = mixRgb(hexToRgb(palette.moss), WHITE, 0.28);
    const mossDark = shadeRgb(hexToRgb(palette.moss), 0.74);
    const soilLit = mixRgb(hexToRgb(palette.soil), WHITE, 0.22);
    const soilDark = shadeRgb(hexToRgb(palette.soil), 0.72);
    const litterLit = mixRgb(hexToRgb(palette.litter), WHITE, 0.24);
    const random = mulberry32(hash32(chunk.cx, chunk.cy, 3571));
    const tileSize = chunk.tileSize;
    const tilesPerSide = chunk.tilesPerSide;

    for (let ty = 0; ty < tilesPerSide; ty++) {
      for (let tx = 0; tx < tilesPerSide; tx++) {
        const index = ty * tilesPerSide + tx;
        const terrainId = chunk.terrainIds?.[index];

        // Skip floor grass/litter flecks over open water tiles
        if (terrainId === 0 || terrainId === 1 || terrainId === 3 || terrainId === 4) {
          continue;
        }

        const x = GROUND_BLEED + tx * tileSize + random() * tileSize;
        const y = GROUND_BLEED + ty * tileSize + random() * tileSize;

        // 3(a) Burnt soil micro-detail: fine charcoal/ash grit and sparse clustered charred splinters
        if (terrainId === 11) {
          const wx = chunk.originX + tx * tileSize;
          const wy = chunk.originY + ty * tileSize;
          const cluster = fbm2D(wx * 0.015, wy * 0.015, 7919, 2);

          if (cluster > 0.45 && random() < 0.42) {
            ctx.fillStyle = `rgba(11, 9, 8, ${0.28 + random() * 0.24})`;
            ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1 + Math.floor(random() * 2));
          } else if (cluster < 0.44 && random() < 0.24) {
            ctx.fillStyle = `rgba(118, 114, 106, ${0.14 + random() * 0.12})`;
            ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1);
          }
          if (cluster > 0.56 && random() < 0.14) {
            const ang = (cluster - 0.5) * Math.PI * 2 + (random() - 0.5) * 0.7;
            const len = 6 + random() * 9;
            ctx.strokeStyle = 'rgba(13, 10, 9, 0.56)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(136, 132, 124, 0.24)';
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(x + 0.5, y + 0.5);
            ctx.lineTo(x + Math.cos(ang) * len * 0.75 + 0.5, y + Math.sin(ang) * len * 0.75 + 0.5);
            ctx.stroke();
          }
          continue;
        }

        const mossW = (chunk.mossWeights[index] ?? 0) / 255;
        const soilW = (chunk.soilWeights[index] ?? 0) / 255;
        const litterW = (chunk.litterWeights[index] ?? 0) / 255;
        const snowAmount =
          (profile.snowCover * (chunk.snowMask[index] ?? 0)) / 255;
        const exposed = 1 - Math.min(1, snowAmount * 1.25);

        if (snowAmount > 0.35) {
          if (random() < 0.2) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.04 + random() * 0.06})`;
            ctx.fillRect(x, y, 1, 1);
          }
          if (random() < 0.05) {
            ctx.fillStyle = 'rgba(30, 46, 56, 0.055)';
            ctx.fillRect(x, y, 2, 1);
          }
          if (exposed < 0.25) continue;
        }

        if (mossW > 0.35 && random() < mossW * 0.58 * exposed) {
          ctx.fillStyle = rgbaCss(random() < 0.5 ? mossLit : mossDark, 0.14 * mossW);
          for (let dot = 0; dot < 3; dot++) {
            ctx.fillRect(
              x + (random() - 0.5) * 9,
              y + (random() - 0.5) * 9,
              1,
              1
            );
          }
        } else if (soilW > 0.35 && random() < soilW * 0.42 * exposed) {
          ctx.fillStyle = rgbaCss(soilLit, 0.18 * soilW);
          ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1);
          ctx.fillStyle = rgbaCss(soilDark, 0.16 * soilW);
          ctx.fillRect(x + random() * 4 - 2, y + 1, 2, 1);
        } else if (litterW > 0.35 && random() < litterW * 0.48 * exposed) {
          const angle = random() * Math.PI;
          const length = 3 + random() * 4;
          ctx.strokeStyle = rgbaCss(litterLit, 0.19 * litterW);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(
            x + Math.cos(angle) * length,
            y + Math.sin(angle) * length
          );
          ctx.stroke();
        } else if (random() < 0.3 * exposed) {
          ctx.strokeStyle = rgbaCss(random() < 0.5 ? mossLit : mossDark, 0.16);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (random() - 0.5) * 3, y - 2 - random() * 2);
          ctx.stroke();
        }
      }
    }
  }

  private paintGrain(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk
  ): void {
    const random = mulberry32(hash32(chunk.cx, chunk.cy, 551));
    for (let i = 0; i < 700; i++) {
      const x = GROUND_BLEED + random() * chunk.size;
      const y = GROUND_BLEED + random() * chunk.size;
      const bright = random() > 0.5;
      const alpha = 0.02 + random() * 0.03;
      ctx.fillStyle = bright
        ? `rgba(255, 255, 255, ${alpha})`
        : `rgba(0, 0, 0, ${alpha * 1.5})`;
      ctx.fillRect(x, y, 1 + Math.floor(random() * 2), 1);
    }
  }

  private drawWaterBodies(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    localOffset: number,
    textureSize: number
  ): void {
    const bodies = this.terrain.getWaterBodies();
    if (bodies.length === 0) return;

    const frozen = this.season === 'winter' || this.season === 'winter_snow';
    const bankColor = frozen ? '#4C5A62' : '#2C3326';
    const shallowColor = frozen ? '#6C8FA3' : '#234A59';
    const deepColor = frozen ? '#8CB2C6' : '#183745';
    const highlightColor = frozen
      ? 'rgba(226, 240, 248, 0.34)'
      : 'rgba(138, 198, 214, 0.22)';

    for (const body of bodies) {
      if (body.kind === 'circle') {
        const lx = localOffset + body.x - chunk.originX;
        const ly = localOffset + body.y - chunk.originY;
        const r = body.radius;
        if (
          lx + r + 16 < 0 ||
          ly + r + 16 < 0 ||
          lx - r - 16 > textureSize ||
          ly - r - 16 > textureSize
        ) {
          continue;
        }
        ctx.save();
        ctx.fillStyle = bankColor;
        ctx.beginPath();
        ctx.arc(lx, ly, r + 5, 0, Math.PI * 2);
        ctx.fill();

        const grad = ctx.createRadialGradient(lx - r * 0.2, ly - r * 0.2, r * 0.15, lx, ly, r);
        grad.addColorStop(0, deepColor);
        grad.addColorStop(0.75, shallowColor);
        grad.addColorStop(1, bankColor);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = highlightColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(lx - r * 0.12, ly - r * 0.12, r * 0.62, 0.4, Math.PI * 1.15);
        ctx.stroke();
        ctx.restore();
      } else {
        const lx = localOffset + body.x - chunk.originX;
        const ly = localOffset + body.y - chunk.originY;
        if (
          lx + body.width + 16 < 0 ||
          ly + body.height + 16 < 0 ||
          lx - 16 > textureSize ||
          ly - 16 > textureSize
        ) {
          continue;
        }
        ctx.save();
        ctx.fillStyle = bankColor;
        ctx.fillRect(lx - 4, ly - 4, body.width + 8, body.height + 8);
        ctx.fillStyle = deepColor;
        ctx.fillRect(lx, ly, body.width, body.height);
        ctx.strokeStyle = highlightColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(lx + 4, ly + 4, Math.max(2, body.width - 8), Math.max(2, body.height - 8));
        ctx.restore();
      }
    }
  }

  private drawObstacle(
    ctx: CanvasRenderingContext2D,
    obstacle: ZoneObstacleDef,
    chunk: TerrainChunk,
    localOffset: number
  ): void {
    const x = localOffset + obstacle.x - chunk.originX;
    const y = localOffset + obstacle.y - chunk.originY;

    ctx.save();
    ctx.fillStyle = obstacle.color;
    ctx.strokeStyle = obstacle.stroke;
    ctx.lineWidth = 3;
    if (obstacle.kind === 'rect') {
      ctx.fillRect(x, y, obstacle.width, obstacle.height);
      ctx.strokeRect(x, y, obstacle.width, obstacle.height);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, obstacle.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGroundDecals(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    localOffset: number,
    textureSize: number
  ): void {
    const margin = 180;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbour = this.terrain.getChunk(chunk.cx + dx, chunk.cy + dy);
        if (!neighbour) continue;

        for (const prop of neighbour.props) {
          if (prop.layer !== 'ground') continue;
          if (!this.debugVisibility[getPropDebugCategory(prop.sprite)]) {
            continue;
          }
          if (
            prop.x + margin < chunk.originX ||
            prop.x - margin > chunk.originX + this.chunkSize ||
            prop.y + margin < chunk.originY ||
            prop.y - margin > chunk.originY + this.chunkSize
          ) {
            continue;
          }

          const spriteId = resolveSeasonalPropSpriteId(
            prop.sprite,
            prop.seasonSprites,
            this.season
          );
          const texKey = this.propFactory.ensure(spriteId);
          if (!texKey) continue;
          const source = this.propFactory.getSource(texKey);
          const size = this.propFactory.getTextureSize(texKey);
          if (!source || size.width <= 0 || size.height <= 0) continue;

          const localX = localOffset + prop.x - chunk.originX;
          const localY = localOffset + prop.y - chunk.originY;
          if (
            localX + margin < 0 ||
            localY + margin < 0 ||
            localX - margin > textureSize ||
            localY - margin > textureSize
          ) {
            continue;
          }

          ctx.save();
          ctx.translate(localX, localY);
          ctx.rotate(prop.rotation);
          ctx.scale(prop.scale, prop.scale);
          ctx.drawImage(
            source,
            -size.width / 2,
            -size.height / 2,
            size.width,
            size.height
          );
          ctx.restore();
        }
      }
    }
  }

  private updateCanopyFade(
    playerX: number,
    playerY: number,
    deltaSeconds: number
  ): void {
    for (const entry of this.nearSprites.values()) {
      const targetAlpha = computeCanopyTargetAlpha(
        entry.def,
        playerX,
        playerY,
        this.season,
        this.zone.playerCollisionRadius
      );
      entry.alpha = blendCanopyAlpha(entry.alpha, targetAlpha, deltaSeconds);
      entry.sprite.setAlpha(entry.alpha);
    }
  }

  getStats(): TerrainRendererStats {
    let visibleGround = 0;
    let visibleUnder = 0;
    let visibleSubTiles = 0;
    let propSprites = 0;
    let visibleTrees = 0;
    let visibleBushes = 0;
    let visibleProps = 0;
    let lodTrees = 0;
    let dirtySubTiles = 0;

    for (const visual of this.loaded.values()) {
      if (visual.groundInView) visibleGround++;
      if (visual.underInView) {
        visibleUnder++;
        if (this.debugVisibility.bushes) {
          visibleBushes += visual.centerBushesCount;
        }
      }

      for (const sub of visual.subTiles) {
        if (sub.dirty) dirtySubTiles++;
        if (!sub.inView || !this.debugVisibility.trees) continue;
        visibleSubTiles++;
        const centerCount = sub.centerTrees.length;
        visibleTrees += centerCount;
        if (sub.lod) {
          for (const tree of sub.centerTrees) {
            if (!this.nearSprites.has(tree.id)) {
              lodTrees++;
            }
          }
        }
      }

      for (const prop of visual.props) {
        if (!prop.inView) continue;
        visibleProps++;
        propSprites++;
      }
    }

    let visibleNearSprites = 0;
    if (this.debugVisibility.trees) {
      for (const entry of this.nearSprites.values()) {
        if (entry.sprite.visible) visibleNearSprites++;
      }
    }

    const totalTreeSprites = visibleSubTiles + visibleUnder + visibleNearSprites;

    return {
      chunksLoaded: this.loaded.size,
      totalChunks: this.totalChunks,
      groundTextures: this.createdChunkTextureKeys.size,
      treeSprites: totalTreeSprites,
      propSprites,
      visibleTrees,
      visibleBushes,
      visibleProps,
      visibleObjects: visibleTrees + visibleBushes + visibleProps,
      bakeQueue:
        this.pendingGroundRebake.size +
        this.pendingUnderRebake.size +
        dirtySubTiles,
      lastBakeMs: this.lastBakeMs,
      drawCalls:
        visibleGround +
        totalTreeSprites +
        propSprites +
        (this.pathMapVisible && this.pathMapImage ? 1 : 0),
      lodTrees,
    };
  }

  getTreeTextureCount(): number {
    return this.treeFactory.cacheSize;
  }

  getPropTextureCount(): number {
    return this.propFactory.cacheSize;
  }

  destroy(): void {
    for (const visual of this.loaded.values()) {
      this.unloadChunk(visual);
    }
    this.loaded.clear();
    this.pendingGroundRebake.clear();
    this.pendingUnderRebake.clear();

    for (const entry of this.nearSprites.values()) {
      entry.sprite.destroy();
    }
    this.nearSprites.clear();

    for (const sprite of this.freeSpritePool) {
      sprite.destroy();
    }
    this.freeSpritePool.length = 0;

    for (const key of this.createdChunkTextureKeys) {
      if (this.scene.textures.exists(key)) {
        this.scene.textures.remove(key);
      }
    }
    this.createdChunkTextureKeys.clear();

    this.pathMapImage?.destroy();
    this.pathMapImage = null;
    if (this.pathMapKey && this.scene.textures.exists(this.pathMapKey)) {
      this.scene.textures.remove(this.pathMapKey);
    }
    this.pathMapKey = null;

    this.propFactory.destroy();
    this.treeFactory.destroy();
  }
}
