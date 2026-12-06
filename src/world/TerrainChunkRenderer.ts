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
import { hash32, mulberry32 } from '../game/terrain/rng';
import {
  TERRAIN_MATERIAL,
  type TerrainChunk,
  type TerrainMaterialId,
  type TerrainSeasonProfile,
} from '../game/terrain/terrainTypes';
import type { TerrainWorld } from '../game/terrain/terrainWorld';
import { PropTextureFactory } from './PropTextureFactory';
import { TreeTextureFactory } from './TreeTextureFactory';

const DEPTH_GROUND = 0;
const DEPTH_TREE_SHADOW = 4;
const DEPTH_TRUNK = 5;
const DEPTH_PROP_MID = 6;
const DEPTH_BUSH = 8;
const DEPTH_CANOPY = 30;

const GROUND_BLEED = 1;
const REBAKE_BUDGET_PER_FRAME = 2;

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

interface TreeVisual {
  def: ZoneTreeDef;
  shadow: Phaser.GameObjects.Image;
  trunk: Phaser.GameObjects.Image | null;
  canopy: Phaser.GameObjects.Image;
  alpha: number;
  inView: boolean;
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
  trees: TreeVisual[];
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

/**
 * Chunk-streamed terrain/decoration renderer.
 *
 * Ground layers and ground decals are baked once per chunk into a single
 * texture (1 drawImage per chunk per frame). Mid props are culled with their
 * chunk. Trees reuse variant/season/size texture prototypes.
 */
export class TerrainChunkRenderer {
  private readonly propFactory: PropTextureFactory;
  private readonly treeFactory: TreeTextureFactory;
  private readonly chunkSize: number;
  private readonly totalChunks: number;
  private readonly loaded = new Map<string, ChunkVisual>();
  private readonly pendingRebake = new Map<string, ChunkVisual>();
  private readonly createdGroundKeys = new Set<string>();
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

    for (const visual of this.loaded.values()) {
      this.updateChunkSeason(visual);
      this.pendingRebake.set(this.chunkKey(visual.cx, visual.cy), visual);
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
      next.grass !== this.debugVisibility.grass;

    this.debugVisibility = next;

    if (groundChanged) {
      for (const [key, visual] of this.loaded) {
        if (visual.groundInView) {
          this.rebakeChunkGround(visual);
          this.pendingRebake.delete(key);
        } else {
          this.pendingRebake.set(key, visual);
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

    const pad = 240;
    const minCx = Math.max(
      0,
      Math.floor((viewX - pad) / this.chunkSize)
    );
    const maxCx = Math.min(
      this.terrain.chunkCountX - 1,
      Math.floor((viewX + viewWidth + pad) / this.chunkSize)
    );
    const minCy = Math.max(
      0,
      Math.floor((viewY - pad) / this.chunkSize)
    );
    const maxCy = Math.min(
      this.terrain.chunkCountY - 1,
      Math.floor((viewY + viewHeight + pad) / this.chunkSize)
    );

    const desired = new Set<string>();
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = this.chunkKey(cx, cy);
        desired.add(key);
        if (!this.loaded.has(key)) {
          this.loadChunk(cx, cy);
        }
      }
    }

    for (const [key, visual] of this.loaded) {
      if (!desired.has(key)) {
        this.unloadChunk(visual);
        this.loaded.delete(key);
        this.pendingRebake.delete(key);
      }
    }

    let processed = 0;
    for (const onlyVisible of [true, false]) {
      if (processed >= REBAKE_BUDGET_PER_FRAME) break;
      for (const [key, visual] of this.pendingRebake) {
        if (processed >= REBAKE_BUDGET_PER_FRAME) break;
        if (!this.loaded.has(key)) {
          this.pendingRebake.delete(key);
          continue;
        }
        if (onlyVisible && !visual.groundInView) continue;
        this.rebakeChunkGround(visual);
        this.pendingRebake.delete(key);
        processed++;
      }
    }

    this.updateCameraVisibility(camera);
    this.updateCanopyFade(playerX, playerY, deltaSeconds);
  }

  private chunkKey(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private loadChunk(cx: number, cy: number): void {
    const chunk = this.terrain.getChunk(cx, cy);
    if (!chunk) return;

    const groundKey = this.bakeChunkGround(chunk);
    const ground = this.scene.add
      .image(
        chunk.originX - GROUND_BLEED,
        chunk.originY - GROUND_BLEED,
        groundKey
      )
      .setOrigin(0, 0)
      .setDepth(DEPTH_GROUND);

    const trees = this.buildTreeVisuals(chunk);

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

    this.loaded.set(this.chunkKey(cx, cy), {
      cx,
      cy,
      ground,
      groundKey,
      groundInView: true,
      trees,
      props,
    });
  }

  private buildTreeVisuals(chunk: TerrainChunk | null): TreeVisual[] {
    if (!chunk) return [];
    const trees: TreeVisual[] = [];

    for (const def of chunk.trees) {
      if (!this.terrain.isTreeActive(def, this.densityMultiplier)) continue;
      const isBush = def.kind === 'bush' || def.trunkRadius <= 0;
      const canopyKey = this.treeFactory.ensureCanopy(def, this.season);
      const shadowKey = this.treeFactory.ensureShadow(def, this.season);
      const trunkKey = isBush ? null : this.treeFactory.ensureTrunk(def);
      if (
        !this.scene.textures.exists(canopyKey) ||
        !this.scene.textures.exists(shadowKey) ||
        (trunkKey && !this.scene.textures.exists(trunkKey))
      ) {
        continue;
      }

      const scale = this.treeFactory.getCanopyScale(def);
      const shadowOffset = (isBush ? 3.5 : 6) * (def.canopyRadius / 94);

      const shadow = this.scene.add
        .image(def.x - shadowOffset, def.y + shadowOffset * 1.3, shadowKey)
        .setScale(scale)
        .setDepth(DEPTH_TREE_SHADOW);

      const trunk = trunkKey
        ? this.scene.add
            .image(def.x, def.y, trunkKey)
            .setScale(this.treeFactory.getTrunkScale(def))
            .setDepth(DEPTH_TRUNK)
        : null;

      const canopy = this.scene.add
        .image(def.x, def.y, canopyKey)
        .setScale(scale)
        .setRotation(def.rotation)
        .setDepth(isBush ? DEPTH_BUSH : DEPTH_CANOPY);

      trees.push({
        def,
        shadow,
        trunk,
        canopy,
        alpha: 1,
        inView: true,
      });
    }

    return trees;
  }

  private destroyTreeVisual(tree: TreeVisual): void {
    tree.shadow.destroy();
    tree.trunk?.destroy();
    tree.canopy.destroy();
  }

  setDensityMultiplier(multiplier: number): number {
    const next = this.terrain.setDensityMultiplier(multiplier);
    if (Math.abs(next - this.densityMultiplier) < 1e-6) return next;
    this.densityMultiplier = next;

    for (const visual of this.loaded.values()) {
      for (const tree of visual.trees) {
        this.destroyTreeVisual(tree);
      }
      visual.trees = this.buildTreeVisuals(
        this.terrain.getChunk(visual.cx, visual.cy)
      );
    }

    if (this.lastCamera) {
      this.updateCameraVisibility(this.lastCamera);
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
    // 16 px = 0.4 m per pixel; divides 12288 cleanly (768x768) with zero scaling drift.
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
        // Blocking trunk/prop/obstacle.
        data[offset] = 190;
        data[offset + 1] = 58;
        data[offset + 2] = 46;
        data[offset + 3] = 210;
      } else if (state === 2) {
        // Reachable from spawn.
        data[offset] = 72;
        data[offset + 1] = 168;
        data[offset + 2] = 92;
        data[offset + 3] = 105;
      } else {
        // Walkable but cut off from spawn.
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

      const contentInView =
        chunkRight + 240 >= viewLeft &&
        originX - 240 <= viewRight &&
        chunkBottom + 240 >= viewTop &&
        originY - 240 <= viewBottom;

      if (!contentInView) {
        for (const tree of visual.trees) {
          tree.inView = false;
          tree.canopy.setVisible(false);
          tree.trunk?.setVisible(false);
          tree.shadow.setVisible(false);
        }
        for (const prop of visual.props) {
          prop.inView = false;
          prop.sprite.setVisible(false);
        }
        continue;
      }

      for (const tree of visual.trees) {
        const categoryVisible =
          tree.def.kind === 'bush'
            ? this.debugVisibility.bushes
            : this.debugVisibility.trees;
        if (!categoryVisible) {
          tree.inView = false;
          tree.canopy.setVisible(false);
          tree.trunk?.setVisible(false);
          tree.shadow.setVisible(false);
          continue;
        }
        const margin = tree.def.canopyRadius * 1.25 + 24;
        const inView =
          tree.def.x + margin >= viewLeft &&
          tree.def.x - margin <= viewRight &&
          tree.def.y + margin >= viewTop &&
          tree.def.y - margin <= viewBottom;
        tree.inView = inView;
        tree.canopy.setVisible(inView);
        tree.trunk?.setVisible(inView);
        tree.shadow.setVisible(inView);
      }

      for (const prop of visual.props) {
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
  }

  private unloadChunk(visual: ChunkVisual): void {
    for (const tree of visual.trees) {
      this.destroyTreeVisual(tree);
    }
    for (const prop of visual.props) {
      prop.sprite.destroy();
    }
    visual.ground.destroy();
    if (this.createdGroundKeys.has(visual.groundKey)) {
      this.createdGroundKeys.delete(visual.groundKey);
      if (this.scene.textures.exists(visual.groundKey)) {
        this.scene.textures.remove(visual.groundKey);
      }
    }
  }

  private updateChunkSeason(visual: ChunkVisual): void {
    for (const tree of visual.trees) {
      const canopyKey = this.treeFactory.ensureCanopy(tree.def, this.season);
      if (tree.canopy.texture.key !== canopyKey) {
        tree.canopy.setTexture(canopyKey);
      }
      const shadowKey = this.treeFactory.ensureShadow(tree.def, this.season);
      if (tree.shadow.texture.key !== shadowKey) {
        tree.shadow.setTexture(shadowKey);
      }
    }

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

    if (this.createdGroundKeys.has(previousKey)) {
      this.createdGroundKeys.delete(previousKey);
      if (this.scene.textures.exists(previousKey)) {
        this.scene.textures.remove(previousKey);
      }
    }
  }

  private bakeChunkGround(chunk: TerrainChunk): string {
    const startedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const profile = this.terrain.getSeasonProfile(this.season);
    const palette = profile.palette;
    const textureSize = this.chunkSize + GROUND_BLEED * 2;
    const localOffset = GROUND_BLEED;
    const key = `strandkin-ground-${this.zone.id}-${chunk.cx}-${chunk.cy}-${this.season}-${this.keyCounter++}`;

    const texture = this.scene.textures.createCanvas(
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

    // Paint continuous multi-layer material weights with a 2-tile neighbour
    // margin + 3x3 smoothing filter, then upscale smoothly so transitions have
    // soft organic gradients instead of hard polygonal edges or chunk seams.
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

    // Broad, low-alpha colour drift sampled across neighbouring chunks so patches never clip at seams.
    this.paintTonalPatches(ctx, chunk, textureSize);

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

    // Small material-specific marks restore crispness lost to smoothing.
    this.paintGroundDetail(ctx, chunk, profile);
    this.paintGrain(ctx, chunk);

    // 4 m metric grid (160 px), baked once per chunk (no per-frame geometry
    // cost). Fixed maps skip it: the authored 4 m blocks must never read as
    // visible squares.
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

    // Water bodies (ponds/rivers) baked into ground texture.
    this.drawWaterBodies(ctx, chunk, localOffset, textureSize);

    // Fixed-map authored decor: fallen logs, ravine bridges, crash site and the
    // abandoned camp. Drawn in code with coloured placeholders (no loot or
    // interaction yet).
    this.drawFixedMapDecor(ctx, chunk, localOffset, textureSize);

    // Authored obstacles are static, so bake them into the ground texture.
    for (const obstacle of chunk.obstacles) {
      this.drawObstacle(ctx, obstacle, chunk, localOffset);
    }

    // Ground decals from this chunk and its neighbours: drawing in world space
    // means decals crossing chunk borders are never clipped.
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
    this.createdGroundKeys.add(key);

    const finishedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastBakeMs = finishedAt - startedAt;
    return key;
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
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = sourceSize;
    tileCanvas.height = sourceSize;
    const tileCtx = tileCanvas.getContext('2d');
    if (!tileCtx) return;

    const totalTilesX = this.terrain.chunkCountX * tilesPerSide;
    const totalTilesY = this.terrain.chunkCountY * tilesPerSide;
    const pixelCount = sourceSize * sourceSize;
    const rawR = new Float32Array(pixelCount);
    const rawG = new Float32Array(pixelCount);
    const rawB = new Float32Array(pixelCount);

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

          // Smooth sequential layering: base -> litter -> soil -> moss.
          pixel = mixRgb(baseRgb, litterRgb, litterW * 0.86);
          pixel = mixRgb(pixel, soilRgb, soilW * 0.88);
          pixel = mixRgb(pixel, mossRgb, mossW * 0.88);

          // Fixed-map tint: authored terrain ids (beach, dark lake, burnt
          // ground) reuse the four floor shaders but keep their own colour.
          const tintAlpha = (neighbour.tintA?.[index] ?? 0) / 255;
          if (tintAlpha > 0.001) {
            pixel = mixRgb(pixel, {
              r: neighbour.tintR?.[index] ?? 0,
              g: neighbour.tintG?.[index] ?? 0,
              b: neighbour.tintB?.[index] ?? 0,
            }, tintAlpha);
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

    // Fixed maps sample authored 4 m blocks: an extra 5x5 box pass feathers the
    // block edges over roughly 2 m so they never read as a visible square grid.
    const smoothR = this.terrain.hasFixedMap()
      ? boxBlur(rawR, sourceSize, 2)
      : rawR;
    const smoothG = this.terrain.hasFixedMap()
      ? boxBlur(rawG, sourceSize, 2)
      : rawG;
    const smoothB = this.terrain.hasFixedMap()
      ? boxBlur(rawB, sourceSize, 2)
      : rawB;

    // 3x3 tent smoothing ([1,2,1] separable) removes diagonal bilinear faceting
    // across neighbouring tiles while preserving seamless chunk borders.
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
        const mossW = (chunk.mossWeights[index] ?? 0) / 255;
        const soilW = (chunk.soilWeights[index] ?? 0) / 255;
        const litterW = (chunk.litterWeights[index] ?? 0) / 255;
        const snowAmount =
          (profile.snowCover * (chunk.snowMask[index] ?? 0)) / 255;
        const exposed = 1 - Math.min(1, snowAmount * 1.25);
        const x = GROUND_BLEED + tx * tileSize + random() * tileSize;
        const y = GROUND_BLEED + ty * tileSize + random() * tileSize;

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

  /**
   * Bakes the fixed map's static decor into the ground texture. Everything is a
   * code-drawn placeholder for now; collision for logs comes from the capsule
   * query in the simulation, and bridges from the ravine walkability test.
   */
  private drawFixedMapDecor(
    ctx: CanvasRenderingContext2D,
    chunk: TerrainChunk,
    localOffset: number,
    textureSize: number
  ): void {
    if (!this.terrain.hasFixedMap()) return;
    const decor = this.terrain.getFixedChunkDecor(chunk.cx, chunk.cy);
    const margin = 360;

    const toLocalX = (x: number) => localOffset + x - chunk.originX;
    const toLocalY = (y: number) => localOffset + y - chunk.originY;
    const visible = (x: number, y: number, radius: number) =>
      x + radius + margin > 0 &&
      y + radius + margin > 0 &&
      x - radius - margin < textureSize &&
      y - radius - margin < textureSize;

    for (const bridge of decor.bridges) {
      const x = toLocalX(bridge.x);
      const y = toLocalY(bridge.y);
      const radius = bridge.lengthPx;
      if (!visible(x, y, radius)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bridge.angle + Math.PI / 2);
      const halfW = bridge.lengthPx / 2;
      const halfH = bridge.widthPx / 2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(-halfW + 4, -halfH + 5, bridge.lengthPx, bridge.widthPx);
      ctx.fillStyle = '#5B4127';
      ctx.fillRect(-halfW, -halfH, bridge.lengthPx, bridge.widthPx);
      ctx.strokeStyle = '#3A2817';
      ctx.lineWidth = 2;
      for (let px = -halfW + 6; px < halfW; px += 13) {
        ctx.beginPath();
        ctx.moveTo(px, -halfH);
        ctx.lineTo(px, halfH);
        ctx.stroke();
      }
      ctx.strokeStyle = '#7A5A36';
      ctx.lineWidth = 3;
      ctx.strokeRect(-halfW, -halfH, bridge.lengthPx, bridge.widthPx);
      ctx.restore();
    }

    for (const log of decor.logs) {
      const x = toLocalX(log.x);
      const y = toLocalY(log.y);
      const radius = log.lengthPx / 2 + log.radiusPx;
      if (!visible(x, y, radius)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(log.angle);
      const halfLen = log.lengthPx / 2;
      const r = log.radiusPx;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(4, 6, halfLen + r, r + 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4B3520';
      ctx.beginPath();
      ctx.moveTo(-halfLen, -r);
      ctx.lineTo(halfLen, -r);
      ctx.arc(halfLen, 0, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-halfLen, r);
      ctx.arc(-halfLen, 0, r, Math.PI / 2, -Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2E2013';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfLen + r, 0);
      ctx.lineTo(halfLen - r, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(84, 112, 58, 0.5)';
      ctx.beginPath();
      ctx.ellipse(-halfLen * 0.2, -r * 0.4, halfLen * 0.4, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const part of decor.vehicleParts) {
      const x = toLocalX(part.x);
      const y = toLocalY(part.y);
      const radius = 300;
      if (!visible(x, y, radius)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(part.angle);
      if (part.type === 'fus') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.ellipse(6, 8, 250, 58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7C8085';
        ctx.beginPath();
        ctx.moveTo(-230, -40);
        ctx.quadraticCurveTo(-260, 0, -230, 40);
        ctx.lineTo(180, 46);
        ctx.quadraticCurveTo(250, 22, 270, 0);
        ctx.quadraticCurveTo(250, -22, 180, -46);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5A5E63';
        ctx.fillRect(-80, -18, 150, 36);
        ctx.fillStyle = '#2B2620';
        ctx.beginPath();
        ctx.ellipse(120, 0, 42, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (part.type === 'wing') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.fillRect(-160, 6, 330, 22);
        ctx.fillStyle = '#6C7075';
        ctx.beginPath();
        ctx.moveTo(-170, 0);
        ctx.lineTo(150, -26);
        ctx.lineTo(170, 8);
        ctx.lineTo(-150, 22);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#3A332B';
        ctx.fillRect(-18, -10, 36, 20);
        ctx.fillStyle = '#55504A';
        ctx.fillRect(-12, -5, 18, 9);
      }
      ctx.restore();
    }

    for (const bag of decor.luggage) {
      const x = toLocalX(bag.x);
      const y = toLocalY(bag.y);
      if (!visible(x, y, 60)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bag.angle);
      const big = bag.type === 'mala_grande';
      const w = big ? 46 : 34;
      const h = big ? 30 : 24;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
      ctx.fillStyle = big ? '#3B4A63' : '#5B3A33';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = '#22252A';
      ctx.lineWidth = 2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = 'rgba(220, 210, 185, 0.45)';
      ctx.fillRect(-w / 2 + 4, -2, w - 8, 4);
      ctx.restore();
    }

    for (const element of decor.camp) {
      const x = toLocalX(element.x);
      const y = toLocalY(element.y);
      if (!visible(x, y, 180)) continue;
      ctx.save();
      ctx.translate(x, y);
      if (element.type.startsWith('barraca')) {
        const w = 150;
        const h = 110;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, h / 2 + 4);
        ctx.lineTo(w / 2 + 4, h / 2 + 4);
        ctx.lineTo(4, -h / 2 + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle =
          element.type === 'barraca_de_pe_rasgada' ? '#5F6448' : '#4C5238';
        ctx.beginPath();
        ctx.moveTo(-w / 2, h / 2);
        ctx.lineTo(w / 2, h / 2);
        ctx.lineTo(0, -h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#2F3322';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (element.type === 'fogueira_antiga') {
        ctx.fillStyle = '#23231F';
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5A5142';
        ctx.lineWidth = 6;
        for (let i = 0; i < 7; i++) {
          const angle = (i / 7) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * 34, Math.sin(angle) * 34, 7, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (element.type === 'caixotes') {
        ctx.fillStyle = '#5A4026';
        ctx.fillRect(-46, -34, 92, 68);
        ctx.strokeStyle = '#2F2113';
        ctx.lineWidth = 3;
        ctx.strokeRect(-46, -34, 92, 68);
        ctx.beginPath();
        ctx.moveTo(-46, -34);
        ctx.lineTo(46, 34);
        ctx.moveTo(46, -34);
        ctx.lineTo(-46, 34);
        ctx.stroke();
      } else if (element.type === 'placa_vardenia') {
        ctx.fillStyle = '#8C8678';
        ctx.fillRect(-42, -6, 84, 12);
        ctx.fillStyle = '#4A4438';
        ctx.fillRect(-48, -14, 6, 34);
      } else if (element.type === 'latrina') {
        ctx.fillStyle = '#4C4234';
        ctx.fillRect(-26, -30, 52, 60);
        ctx.strokeStyle = '#2A241B';
        ctx.lineWidth = 3;
        ctx.strokeRect(-26, -30, 52, 60);
      } else {
        ctx.fillStyle = '#4E4638';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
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
    const dt = Math.min(0.05, Math.max(0.001, deltaSeconds));
    const fadeBlend = Math.min(1, dt * 10);
    const triggerPad = this.zone.playerCollisionRadius * 0.7;

    for (const visual of this.loaded.values()) {
      for (const tree of visual.trees) {
        if (tree.def.kind === 'bush') {
          tree.canopy.setAlpha(1);
          continue;
        }
        const distance = Math.hypot(playerX - tree.def.x, playerY - tree.def.y);
        const isUnderCanopy = distance < tree.def.canopyRadius + triggerPad;
        const isBare =
          (this.season === 'winter' || this.season === 'winter_snow') &&
          tree.def.winterBare;
        const targetAlpha = isUnderCanopy ? (isBare ? 0.42 : 0.34) : 1;
        tree.alpha += (targetAlpha - tree.alpha) * fadeBlend;
        tree.canopy.setAlpha(tree.alpha);
      }
    }
  }

  getStats(): TerrainRendererStats {
    let visibleGround = 0;
    let treeSprites = 0;
    let propSprites = 0;
    let visibleTrees = 0;
    let visibleBushes = 0;
    let visibleProps = 0;
    const lodTrees = 0;

    for (const visual of this.loaded.values()) {
      if (visual.groundInView) visibleGround++;
      for (const tree of visual.trees) {
        if (!tree.inView) continue;
        if (tree.def.kind === 'bush') visibleBushes++;
        else visibleTrees++;
        const trunkCount = tree.trunk ? 1 : 0;
        treeSprites += trunkCount + 2;
      }
      for (const prop of visual.props) {
        if (!prop.inView) continue;
        visibleProps++;
        propSprites++;
      }
    }

    return {
      chunksLoaded: this.loaded.size,
      totalChunks: this.totalChunks,
      groundTextures: this.loaded.size,
      treeSprites,
      propSprites,
      visibleTrees,
      visibleBushes,
      visibleProps,
      visibleObjects: visibleTrees + visibleBushes + visibleProps,
      bakeQueue: this.pendingRebake.size,
      lastBakeMs: this.lastBakeMs,
      drawCalls:
        visibleGround +
        treeSprites +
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
    this.pendingRebake.clear();
    this.createdGroundKeys.clear();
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
