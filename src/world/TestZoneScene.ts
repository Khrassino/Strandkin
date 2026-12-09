import * as Phaser from 'phaser';
import { computeBodyDimensions, lerpAngle } from '../game/characterBody';
import { CharacterProfile } from '../game/characterProfile';
import {
  renderHeadLayer,
  renderTorsoAndHandsLayer,
  resolveSkinPalette,
} from '../game/characterRenderer';
import {
  AppearanceDataCatalog,
  TreeSeasonId,
  ZoneDef,
} from '../game/dataValidator';
import { GameEventBus, WorldStateUpdatedEvent } from '../game/events';
import type { InteractiveWorldVisualEntry } from '../game/interaction';
import { isMovementModeEnabled } from '../game/movement';
import { PROP_SPRITE_SHEET_PATH } from '../game/propSprites';
import type { TerrainWorld } from '../game/terrain/terrainWorld';
import { InteractiveObjectRenderer } from './InteractiveObjectRenderer';
import { PROP_SHEET_TEXTURE_KEY } from './PropTextureFactory';
import { TerrainChunkRenderer } from './TerrainChunkRenderer';

const TORSO_TEX_KEY = 'strandkin-player-torso';
const HEAD_TEX_KEY = 'strandkin-player-head';
const WORLD_SPRITE_SCALE = 0.56;
const STATS_INTERVAL_SECONDS = 0.5;

export interface TestZoneSceneConfig {
  bus: GameEventBus;
  zone: ZoneDef;
  profile: CharacterProfile;
  appearanceCatalog: AppearanceDataCatalog;
  initialPosition: { x: number; y: number; facingAngle: number };
  terrain: TerrainWorld;
  initialSeason?: TreeSeasonId;
  initialInteractiveObjects?: InteractiveWorldVisualEntry[];
}

export class TestZoneScene extends Phaser.Scene {
  private readonly cfg: TestZoneSceneConfig;
  private torsoSprite!: Phaser.GameObjects.Image;
  private headSprite!: Phaser.GameObjects.Image;
  private shadowEllipse!: Phaser.GameObjects.Ellipse;
  private cameraTarget!: Phaser.GameObjects.Rectangle;
  private terrainRenderer!: TerrainChunkRenderer;
  private interactiveRenderer!: InteractiveObjectRenderer;

  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
  };

  private inputEnabled = true;
  private inventoryOpen = false;
  private currentSeason: TreeSeasonId;
  private currentX: number;
  private currentY: number;
  private headAngle: number;
  private bodyAngle: number;
  private squeezing = false;
  private sidewaysAngle: number | null = null;
  private readonly dims: ReturnType<typeof computeBodyDimensions>;
  private statsAccumulator = 0;
  private lastFrameMs = 0;
  private unsubState: (() => void) | null = null;
  private unsubSeason: (() => void) | null = null;
  private unsubDensity: (() => void) | null = null;
  private unsubPathMap: (() => void) | null = null;
  private unsubDebugVisibility: (() => void) | null = null;
  private unsubInteractionState: (() => void) | null = null;
  private unsubInteractionWorld: (() => void) | null = null;
  private interactQueued = false;
  private onInteractKeyDown: ((event: KeyboardEvent) => void) | null = null;

  constructor(cfg: TestZoneSceneConfig) {
    super({ key: 'TestZoneScene' });
    this.cfg = cfg;
    this.currentSeason = cfg.initialSeason ?? cfg.zone.defaultSeason;
    this.currentX = cfg.initialPosition.x;
    this.currentY = cfg.initialPosition.y;
    this.headAngle = cfg.initialPosition.facingAngle;
    this.bodyAngle = cfg.initialPosition.facingAngle;
    this.dims = computeBodyDimensions(cfg.profile.body);
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
  }

  setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
  }

  preload(): void {
    if (!this.textures.exists(PROP_SHEET_TEXTURE_KEY)) {
      this.load.image(PROP_SHEET_TEXTURE_KEY, PROP_SPRITE_SHEET_PATH);
    }
  }

  private bakeCharacterTextures(): void {
    if (this.textures.exists(TORSO_TEX_KEY)) {
      this.textures.remove(TORSO_TEX_KEY);
    }
    if (this.textures.exists(HEAD_TEX_KEY)) {
      this.textures.remove(HEAD_TEX_KEY);
    }

    const skin = resolveSkinPalette(
      this.cfg.profile.appearance,
      this.cfg.appearanceCatalog
    );

    const torsoTex = this.textures.createCanvas(TORSO_TEX_KEY, 240, 240);
    if (torsoTex) {
      const ctx = torsoTex.context;
      ctx.clearRect(0, 0, 240, 240);
      ctx.save();
      ctx.translate(120, 120);
      renderTorsoAndHandsLayer(ctx, this.dims, skin);
      ctx.restore();
      torsoTex.refresh();
    }

    const headTex = this.textures.createCanvas(HEAD_TEX_KEY, 180, 180);
    if (headTex) {
      const ctx = headTex.context;
      ctx.clearRect(0, 0, 180, 180);
      ctx.save();
      ctx.translate(90, 90);
      renderHeadLayer(
        ctx,
        this.dims,
        skin,
        0,
        this.cfg.profile.appearance,
        this.cfg.appearanceCatalog
      );
      ctx.restore();
      headTex.refresh();
    }
  }

  private emitStats(): void {
    const rendererStats = this.terrainRenderer.getStats();
    const terrainStats = this.cfg.terrain.getStats();
    const mapInfo = this.cfg.terrain.getFixedMapInfoAt(
      this.currentX,
      this.currentY
    );
    this.cfg.bus.emit('world:statsUpdated', {
      zoneId: this.cfg.zone.id,
      fps: Math.round(this.game.loop.actualFps * 10) / 10,
      frameMs: Math.round(this.lastFrameMs * 100) / 100,
      drawCalls: rendererStats.drawCalls,
      chunksLoaded: rendererStats.chunksLoaded,
      totalChunks: rendererStats.totalChunks,
      groundTextures:
        rendererStats.groundTextures +
        this.terrainRenderer.getTreeTextureCount() +
        this.terrainRenderer.getPropTextureCount(),
      treeSprites: rendererStats.treeSprites,
      propSprites: rendererStats.propSprites,
      visibleTrees: rendererStats.visibleTrees,
      visibleBushes: rendererStats.visibleBushes,
      visibleProps: rendererStats.visibleProps,
      visibleObjects: rendererStats.visibleObjects,
      lodTrees: rendererStats.lodTrees,
      bakeQueue: rendererStats.bakeQueue,
      lastBakeMs: Math.round(rendererStats.lastBakeMs * 10) / 10,
      generatedChunks: terrainStats.generatedChunks,
      season: this.currentSeason,
      densityMultiplier: this.terrainRenderer.getDensityMultiplier(),
      maxDensityMultiplier: this.cfg.terrain.getMaxDensityMultiplier(),
      pathMapVisible: this.terrainRenderer.isPathMapVisible(),
      reachablePercent:
        Math.round(this.terrainRenderer.getLastReachablePercent() * 10) / 10,
      debugVisibility: this.terrainRenderer.getDebugVisibility(),
      ...(mapInfo
        ? {
            mapId: mapInfo.mapId,
            mapBlockX: mapInfo.blockX,
            mapBlockY: mapInfo.blockY,
            mapMetersX: mapInfo.metersX,
            mapMetersY: mapInfo.metersY,
            terrainId: mapInfo.terrainId,
            terrainName: mapInfo.terrainName,
            densityRaw: mapInfo.densityRaw,
            insideZone: mapInfo.insideZone,
          }
        : {}),
    });
  }

  create(): void {
    const { zone } = this.cfg;

    this.input.setDefaultCursor('crosshair');
    this.bakeCharacterTextures();

    const groundRadius =
      Math.max(this.dims.shadowRadiusX, this.dims.shadowRadiusY) *
      WORLD_SPRITE_SCALE *
      2;
    this.shadowEllipse = this.add
      .ellipse(
        this.currentX,
        this.currentY + 3,
        groundRadius,
        groundRadius,
        0x000000,
        0.28
      )
      .setDepth(9);

    this.torsoSprite = this.add
      .image(this.currentX, this.currentY, TORSO_TEX_KEY)
      .setScale(WORLD_SPRITE_SCALE)
      .setDepth(10);

    this.headSprite = this.add
      .image(this.currentX, this.currentY, HEAD_TEX_KEY)
      .setScale(WORLD_SPRITE_SCALE)
      .setDepth(20);

    this.cameraTarget = this.add
      .rectangle(this.currentX, this.currentY, 2, 2, 0x000000, 0)
      .setVisible(false);

    this.cameras.main.setBounds(0, 0, zone.width, zone.height);
    this.cameras.main.startFollow(this.cameraTarget, true, 0.16, 0.16);
    this.cameras.main.centerOn(this.currentX, this.currentY);

    this.terrainRenderer = new TerrainChunkRenderer(
      this,
      zone,
      this.cfg.terrain,
      this.currentSeason
    );
    this.terrainRenderer.update(
      this.cameras.main,
      this.currentX,
      this.currentY,
      0.016
    );

    this.interactiveRenderer = new InteractiveObjectRenderer(
      this,
      this.cfg.initialInteractiveObjects ?? [],
      this.currentSeason
    );

    if (this.input.keyboard) {
      this.keys = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        E: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
        SHIFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
        SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      };
      this.onInteractKeyDown = (event: KeyboardEvent) => {
        if (!this.inputEnabled || event.repeat) return;
        this.interactQueued = true;
      };
      this.input.keyboard.on('keydown-E', this.onInteractKeyDown);
    }

    this.unsubState = this.cfg.bus.on(
      'world:stateUpdated',
      (state: WorldStateUpdatedEvent) => {
        this.currentX = state.x;
        this.currentY = state.y;
        this.headAngle = state.facingAngle;
        this.squeezing = state.squeezing;
        this.sidewaysAngle = state.sidewaysAngle;
      }
    );

    this.unsubSeason = this.cfg.bus.on(
      'world:seasonChangeRequested',
      ({ season }) => {
        this.applySeason(season);
      }
    );

    this.unsubDensity = this.cfg.bus.on(
      'world:densityChangeRequested',
      ({ multiplier }) => {
        this.terrainRenderer.setDensityMultiplier(multiplier);
        this.emitStats();
      }
    );

    this.unsubPathMap = this.cfg.bus.on(
      'world:pathMapToggleRequested',
      ({ visible }) => {
        this.terrainRenderer.setPathMapVisible(visible);
        this.emitStats();
      }
    );

    this.unsubDebugVisibility = this.cfg.bus.on(
      'world:debugVisibilityChangeRequested',
      ({ visibility }) => {
        this.terrainRenderer.setDebugVisibility(visibility);
        this.emitStats();
      }
    );

    this.unsubInteractionState = this.cfg.bus.on(
      'interaction:stateUpdated',
      (snapshot) => {
        this.interactiveRenderer.setTarget(snapshot.target);
      }
    );

    this.unsubInteractionWorld = this.cfg.bus.on(
      'interaction:worldObjectsChanged',
      ({ objects }) => {
        this.interactiveRenderer.setEntries(objects);
      }
    );

    this.syncVisualTransforms(0.016);
    this.emitStats();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubState?.();
      this.unsubState = null;
      this.unsubSeason?.();
      this.unsubSeason = null;
      this.unsubDensity?.();
      this.unsubDensity = null;
      this.unsubPathMap?.();
      this.unsubPathMap = null;
      this.unsubDebugVisibility?.();
      this.unsubDebugVisibility = null;
      this.unsubInteractionState?.();
      this.unsubInteractionState = null;
      this.unsubInteractionWorld?.();
      this.unsubInteractionWorld = null;
      if (this.onInteractKeyDown) {
        this.input.keyboard?.off('keydown-E', this.onInteractKeyDown);
        this.onInteractKeyDown = null;
      }
      this.interactQueued = false;
      this.interactiveRenderer?.destroy();
      this.terrainRenderer?.destroy();
    });
  }

  private applySeason(season: TreeSeasonId): void {
    if (season === this.currentSeason) return;
    this.currentSeason = season;
    this.terrainRenderer.setSeason(season);
    this.interactiveRenderer.setSeason(season);
    this.cfg.bus.emit('world:seasonChanged', { season });
    this.emitStats();
  }

  private syncVisualTransforms(dt: number): void {
    const targetBodyAngle =
      this.squeezing && this.sidewaysAngle !== null
        ? this.sidewaysAngle
        : this.headAngle;
    const turnSpeed = this.squeezing ? 14 : 8;
    this.bodyAngle = lerpAngle(
      this.bodyAngle,
      targetBodyAngle,
      Math.min(1, dt * turnSpeed)
    );
    const bodyRot = this.bodyAngle - Math.PI / 2;
    const headRot = this.headAngle - Math.PI / 2;

    this.shadowEllipse.setPosition(this.currentX, this.currentY + 3);
    this.torsoSprite.setPosition(this.currentX, this.currentY).setRotation(bodyRot);

    const neckOffset = this.dims.headCenterY * WORLD_SPRITE_SCALE;
    const headX = this.currentX - Math.sin(bodyRot) * neckOffset;
    const headY = this.currentY + Math.cos(bodyRot) * neckOffset;
    this.headSprite.setPosition(headX, headY).setRotation(headRot);

    this.cameraTarget.setPosition(this.currentX, this.currentY);
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(0.05, Math.max(0.001, delta / 1000));
    this.lastFrameMs = delta;

    if (this.inputEnabled && this.keys) {
      if (this.inventoryOpen) {
        this.interactQueued = false;
        this.cfg.bus.emit('world:input', {
          moveX: 0,
          moveY: 0,
          aimWorldX: this.currentX + Math.cos(this.headAngle) * 80,
          aimWorldY: this.currentY + Math.sin(this.headAngle) * 80,
          dt,
          run: false,
          intense: false,
        });
      } else {
        let moveX = 0;
        let moveY = 0;
        if (this.keys.A.isDown) moveX -= 1;
        if (this.keys.D.isDown) moveX += 1;
        if (this.keys.W.isDown) moveY -= 1;
        if (this.keys.S.isDown) moveY += 1;

        const pointer = this.input.activePointer;
        const worldPt = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
        const aimWorldX = Number.isFinite(worldPt?.x) ? worldPt.x : this.currentX;
        const aimWorldY = Number.isFinite(worldPt?.y) ? worldPt.y : this.currentY + 80;

        const movementCatalog = this.cfg.terrain.getCatalogs()?.movement;
        const intenseEnabled = movementCatalog
          ? isMovementModeEnabled('intenseRun', movementCatalog)
          : true;

        this.cfg.bus.emit('world:input', {
          moveX,
          moveY,
          aimWorldX,
          aimWorldY,
          dt,
          run: this.keys.SHIFT.isDown,
          intense:
            intenseEnabled && this.keys.SHIFT.isDown && this.keys.SPACE.isDown,
        });

        if (this.interactQueued || Phaser.Input.Keyboard.JustDown(this.keys.E)) {
          this.interactQueued = false;
          this.cfg.bus.emit('interaction:primaryRequested', {});
        }
      }
    }

    this.syncVisualTransforms(dt);
    this.terrainRenderer.update(
      this.cameras.main,
      this.currentX,
      this.currentY,
      dt
    );

    this.statsAccumulator += Math.min(0.5, Math.max(0.001, delta / 1000));
    if (this.statsAccumulator >= STATS_INTERVAL_SECONDS) {
      this.statsAccumulator = 0;
      this.emitStats();
    }
  }
}
