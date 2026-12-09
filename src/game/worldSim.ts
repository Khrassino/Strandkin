import { normalizeAngle } from './characterBody';
import {
  BodyWeightLevelId,
  CollisionCatalog,
  ConditioningLevelId,
  ContentRegistry,
  MovementCatalog,
  TerrainSpeedCatalog,
  TreeSeasonId,
  ZoneDef,
  ZoneObstacleDef,
} from './dataValidator';
import { GameEventBus, WorldInputEvent, WorldStateUpdatedEvent } from './events';
import {
  clampUnit,
  isMovementModeEnabled,
  resolveBodyWeightLevelDef,
  resolveConditioningLevelDef,
  resolveEffectiveStaminaDrainPerSecond,
  resolveMovementSpeedPxPerSecond,
  resolveStaminaDrainMultiplier,
  resolveTerrainSpeedMultiplier,
  selectMovementMode,
  stepStamina,
} from './movement';
import {
  InteractionOutcome,
  InteractionSystem,
  populateInteractionSystemFromWorld,
} from './interaction';
import { CharacterInventory, type InventoryPlacementRecord } from './inventory';
import {
  GameRunSave,
  SaveSlotRecord,
  loadSaveSlots,
  saveRunToSlot,
  switchSavePresetFlagsOnly,
} from './saves';
import { TerrainWorld, createTerrainWorld } from './terrain/terrainWorld';
import { WorldClock } from './worldClock';

export interface WorldPlayerState {
  zoneId: string;
  x: number;
  y: number;
  facingAngle: number;
  moving: boolean;
  squeezing: boolean;
  speedMultiplier: number;
  sidewaysAngle: number | null;
  stamina: number;
  staminaDrainRate: number;
  movementMode: 'idle' | 'walk' | 'lightRun' | 'intenseRun';
  exhausted: boolean;
  carryLoadRatio: number;
  conditioningLevel: ConditioningLevelId;
  bodyWeightLevel: BodyWeightLevelId;
}

export interface WorldSimulationConfig {
  collision?: CollisionCatalog;
  movement: MovementCatalog;
  terrainSpeed: TerrainSpeedCatalog;
  staminaDrainMultiplier?: number;
  carryLoadRatio?: number;
  conditioningLevel?: ConditioningLevelId;
  bodyWeightLevel?: BodyWeightLevelId;
  season?: TreeSeasonId;
  stamina?: number;
}

function resolveCircleVsRect(
  px: number,
  py: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): { x: number; y: number } {
  const closestX = Math.max(rx, Math.min(px, rx + rw));
  const closestY = Math.max(ry, Math.min(py, ry + rh));
  const dx = px - closestX;
  const dy = py - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: px, y: py };
  }

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: px + (dx / dist) * push,
      y: py + (dy / dist) * push,
    };
  }

  // Center is inside the rectangle — push out along shallowest axis
  const leftPen = px - rx;
  const rightPen = rx + rw - px;
  const topPen = py - ry;
  const bottomPen = ry + rh - py;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

  if (minPen === leftPen) return { x: rx - radius, y: py };
  if (minPen === rightPen) return { x: rx + rw + radius, y: py };
  if (minPen === topPen) return { x: px, y: ry - radius };
  return { x: px, y: ry + rh + radius };
}

function resolveCircleVsCircle(
  px: number,
  py: number,
  radius: number,
  cx: number,
  cy: number,
  cr: number
): { x: number; y: number } {
  const dx = px - cx;
  const dy = py - cy;
  const minDist = radius + cr;
  const distSq = dx * dx + dy * dy;

  if (distSq >= minDist * minDist) {
    return { x: px, y: py };
  }

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = minDist - dist;
    return {
      x: px + (dx / dist) * push,
      y: py + (dy / dist) * push,
    };
  }

  return { x: cx + minDist, y: cy };
}

/**
 * Treats a pair of trunks whose free gap is narrower than the body as one
 * capsule. Per-tree resolution alone can leave the body overlapping one trunk
 * while the other pushes it back, letting it squeeze through over several
 * frames. The capsule has no feasible centre line, so it blocks reliably.
 */
function resolveCircleVsSegment(
  px: number,
  py: number,
  radius: number,
  ax: number,
  ay: number,
  ra: number,
  bx: number,
  by: number,
  rb: number
): { x: number; y: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return resolveCircleVsCircle(
    px,
    py,
    radius,
    ax + abx * t,
    ay + aby * t,
    ra + (rb - ra) * t
  );
}

function resolveObstacleCollision(
  px: number,
  py: number,
  radius: number,
  obstacle: ZoneObstacleDef
): { x: number; y: number } {
  if (obstacle.kind === 'rect') {
    return resolveCircleVsRect(
      px,
      py,
      radius,
      obstacle.x,
      obstacle.y,
      obstacle.width,
      obstacle.height
    );
  }
  return resolveCircleVsCircle(px, py, radius, obstacle.x, obstacle.y, obstacle.radius);
}

export class WorldSimulation {
  private state: WorldPlayerState;
  private readonly zone: ZoneDef;
  private readonly terrain?: TerrainWorld;
  private readonly collision?: CollisionCatalog;
  private readonly movement: MovementCatalog;
  private readonly terrainSpeed: TerrainSpeedCatalog;
  private readonly initialStamina: number;
  private staminaDrainMultiplier: number;
  private season: TreeSeasonId;

  constructor(
    zone: ZoneDef,
    initial?: Partial<WorldPlayerState>,
    terrain?: TerrainWorld,
    config?: WorldSimulationConfig
  ) {
    this.zone = zone;
    this.terrain = terrain;
    const catalogs = config ?? terrain?.getCatalogs();
    if (!catalogs?.movement || !catalogs.terrainSpeed) {
      throw new Error(
        'WorldSimulation requires movement and terrainSpeed catalogs.'
      );
    }
    this.movement = catalogs.movement;
    this.terrainSpeed = catalogs.terrainSpeed;
    this.collision = config?.collision ?? terrain?.getCatalogs()?.collision;
    this.staminaDrainMultiplier = config?.staminaDrainMultiplier ?? 1;
    this.season = config?.season ?? zone.defaultSeason;
    this.initialStamina = config?.stamina ?? this.movement.stamina.max;
    this.state = {
      zoneId: zone.id,
      x: initial?.x ?? zone.spawn.x,
      y: initial?.y ?? zone.spawn.y,
      facingAngle: initial?.facingAngle ?? zone.spawn.facingAngle,
      moving: false,
      squeezing: false,
      speedMultiplier: 1,
      sidewaysAngle: null,
      stamina: this.initialStamina,
      staminaDrainRate: 0,
      movementMode: 'idle',
      exhausted: false,
      carryLoadRatio: clampUnit(config?.carryLoadRatio ?? 0),
      conditioningLevel: resolveConditioningLevelDef(
        config?.conditioningLevel,
        this.movement
      ).id,
      bodyWeightLevel: resolveBodyWeightLevelDef(
        config?.bodyWeightLevel,
        this.movement
      ).id,
    };
  }

  getState(): WorldPlayerState {
    return { ...this.state };
  }

  setSeason(season: TreeSeasonId): void {
    this.season = season;
  }

  setCarryLoadRatio(ratio: number): number {
    const clamped = clampUnit(ratio);
    this.state = { ...this.state, carryLoadRatio: clamped };
    return clamped;
  }

  setConditioningLevel(level: ConditioningLevelId): ConditioningLevelId {
    const resolved = resolveConditioningLevelDef(level, this.movement).id;
    this.state = { ...this.state, conditioningLevel: resolved };
    return resolved;
  }

  setBodyWeightLevel(level: BodyWeightLevelId): BodyWeightLevelId {
    const resolved = resolveBodyWeightLevelDef(level, this.movement).id;
    this.state = { ...this.state, bodyWeightLevel: resolved };
    return resolved;
  }

  setStaminaDrainMultiplier(multiplier: number): void {
    this.staminaDrainMultiplier = Math.max(0, multiplier);
  }

  /** Stamina is intentionally not persisted; a loaded run starts refreshed. */
  resetStamina(): void {
    this.state = {
      ...this.state,
      stamina: this.initialStamina,
      staminaDrainRate: 0,
      exhausted: false,
      movementMode: 'idle',
    };
  }

  step(input: WorldInputEvent): WorldStateUpdatedEvent {
    const dt = Math.max(0, Math.min(0.05, Number.isFinite(input.dt) ? input.dt : 0));

    let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
    let my = Number.isFinite(input.moveY) ? input.moveY : 0;
    const len = Math.hypot(mx, my);
    const moving = len > 0.01;
    if (len > 1) {
      mx /= len;
      my /= len;
    }

    const bodyRadius = this.zone.playerCollisionRadius;
    const ppm =
      this.terrain?.getCatalogs()?.vegetation.scale.pixelsPerMeter ??
      this.movement.scale.pixelsPerMeter;
    const passageRadius = this.collision
      ? this.collision.player.passageRadiusM * ppm
      : bodyRadius;
    const prePassage = this.terrain?.getVegetationPassageState(
      this.state.x,
      this.state.y,
      this.state.facingAngle
    );
    const passageMultiplier = prePassage?.speedMultiplier ?? 1;

    const movementMode = selectMovementMode({
      moving,
      runRequested: input.run === true,
      intenseRequested: input.intense === true,
      intenseEnabled: isMovementModeEnabled('intenseRun', this.movement),
      squeezing: prePassage?.squeezing ?? false,
      exhausted: this.state.exhausted,
    });

    const staminaDrainRate = resolveEffectiveStaminaDrainPerSecond({
      mode: movementMode,
      conditioningLevel: this.state.conditioningLevel,
      bodyWeightLevel: this.state.bodyWeightLevel,
      carryLoadRatio: this.state.carryLoadRatio,
      drainMultiplier: this.staminaDrainMultiplier,
      catalog: this.movement,
    });

    const staminaStep = stepStamina({
      stamina: this.state.stamina,
      exhausted: this.state.exhausted,
      mode: movementMode,
      moving,
      dt,
      drainMultiplier: this.staminaDrainMultiplier,
      conditioningLevel: this.state.conditioningLevel,
      bodyWeightLevel: this.state.bodyWeightLevel,
      carryLoadRatio: this.state.carryLoadRatio,
      catalog: this.movement,
    });

    const terrainMaterial = this.terrain?.getTerrainMaterialAt(
      this.state.x,
      this.state.y
    );
    const snowCover =
      this.terrain?.getSnowCoverAt(this.state.x, this.state.y, this.season) ?? 0;
    const fixedTerrainMultiplier =
      this.terrain?.getFixedSpeedMultiplierAt(this.state.x, this.state.y) ??
      null;
    const terrainMultiplier =
      fixedTerrainMultiplier ??
      (terrainMaterial
        ? resolveTerrainSpeedMultiplier(
            terrainMaterial,
            snowCover,
            this.terrainSpeed
          )
        : this.terrainSpeed.base);

    const speed = resolveMovementSpeedPxPerSecond({
      mode: movementMode,
      catalog: this.movement,
      terrainMultiplier,
      carryLoadRatio: this.state.carryLoadRatio,
      passageMultiplier,
      conditioningLevel: this.state.conditioningLevel,
      bodyWeightLevel: this.state.bodyWeightLevel,
    });

    let nextX = this.state.x + mx * speed * dt;
    let nextY = this.state.y + my * speed * dt;

    const obstacles = this.terrain
      ? this.terrain.queryObstaclesNear(nextX, nextY, bodyRadius)
      : this.zone.obstacles;
    for (const obstacle of obstacles) {
      const resolved = resolveObstacleCollision(nextX, nextY, bodyRadius, obstacle);
      nextX = resolved.x;
      nextY = resolved.y;
    }

    if (this.terrain) {
      for (const collider of this.terrain.queryPropCollidersNear(
        nextX,
        nextY,
        bodyRadius + 100
      )) {
        const resolved = resolveCircleVsCircle(
          nextX,
          nextY,
          bodyRadius,
          collider.x,
          collider.y,
          collider.radius
        );
        nextX = resolved.x;
        nextY = resolved.y;
      }

      for (const collider of this.terrain.queryWaterNear(
        nextX,
        nextY,
        bodyRadius
      )) {
        const resolved = resolveCircleVsCircle(
          nextX,
          nextY,
          bodyRadius,
          collider.x,
          collider.y,
          collider.radius
        );
        nextX = resolved.x;
        nextY = resolved.y;
      }

      for (const rect of this.terrain.getWaterRects()) {
        const resolved = resolveCircleVsRect(
          nextX,
          nextY,
          bodyRadius,
          rect.x,
          rect.y,
          rect.width,
          rect.height
        );
        nextX = resolved.x;
        nextY = resolved.y;
      }
    }

    const treeRadius = this.terrain ? passageRadius : bodyRadius;
    const treeCandidates = this.terrain
      ? this.terrain.queryTreesNear(nextX, nextY, treeRadius + 48)
      : this.zone.trees;
    // Several passes are required for a player squeezed between two trunks:
    // resolving one circle can push the body into its neighbour. Repeating the
    // pass makes opposing normals converge instead of letting the body slip
    // through the gap one frame at a time.
    for (let pass = 0; pass < 3; pass++) {
      for (const tree of treeCandidates) {
        if (tree.blocksMovement === false) continue;
        if (tree.trunkRadius <= 0) continue;
        const resolved = resolveCircleVsCircle(
          nextX,
          nextY,
          treeRadius,
          tree.x,
          tree.y,
          tree.trunkRadius
        );
        nextX = resolved.x;
        nextY = resolved.y;
      }
    }

    // Gaps narrower than the body are solid capsules. Only the nearest trunks
    // are considered, so this stays O(1) per frame in a dense forest.
    if (this.terrain && this.collision) {
      const solidGap = treeRadius * 2;
      const nearest = treeCandidates
        .filter((tree) => tree.blocksMovement !== false && tree.trunkRadius > 0)
        .map((tree) => ({
          tree,
          distance: Math.hypot(tree.x - nextX, tree.y - nextY),
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 16)
        .map((entry) => entry.tree);

      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < nearest.length; i++) {
          for (let j = i + 1; j < nearest.length; j++) {
            const a = nearest[i];
            const b = nearest[j];
            const centerDistance = Math.hypot(b.x - a.x, b.y - a.y);
            const gap = centerDistance - a.trunkRadius - b.trunkRadius;
            if (gap >= solidGap - 1e-6) continue;
            const resolved = resolveCircleVsSegment(
              nextX,
              nextY,
              treeRadius,
              a.x,
              a.y,
              a.trunkRadius,
              b.x,
              b.y,
              b.trunkRadius
            );
            nextX = resolved.x;
            nextY = resolved.y;
          }
        }
      }
    }

    if (this.terrain?.hasFixedMap()) {
      // Fallen logs are static capsules (radius 0.25 m, authored length/angle).
      for (const log of this.terrain.queryLogsNear(
        nextX,
        nextY,
        bodyRadius + 900
      )) {
        const halfX = Math.cos(log.angle) * (log.lengthPx / 2);
        const halfY = Math.sin(log.angle) * (log.lengthPx / 2);
        const resolved = resolveCircleVsSegment(
          nextX,
          nextY,
          bodyRadius,
          log.x - halfX,
          log.y - halfY,
          log.radiusPx,
          log.x + halfX,
          log.y + halfY,
          log.radiusPx
        );
        nextX = resolved.x;
        nextY = resolved.y;
      }

      // Authored grid safety net: outside the zone, sea/lake/bog and ravine
      // bands all block. Try an axis slide first so walls feel solid rather
      // than sticky.
      if (!this.terrain.isPositionWalkable(nextX, nextY, bodyRadius)) {
        const fromX = this.state.x;
        const fromY = this.state.y;
        const canSlideX = this.terrain.isPositionWalkable(
          nextX,
          fromY,
          bodyRadius
        );
        const canSlideY = this.terrain.isPositionWalkable(
          fromX,
          nextY,
          bodyRadius
        );
        if (canSlideX && !canSlideY) {
          nextY = fromY;
        } else if (canSlideY && !canSlideX) {
          nextX = fromX;
        } else {
          nextX = fromX;
          nextY = fromY;
        }
      }
    }

    nextX = Math.max(bodyRadius, Math.min(this.zone.width - bodyRadius, nextX));
    nextY = Math.max(bodyRadius, Math.min(this.zone.height - bodyRadius, nextY));

    let nextAngle = this.state.facingAngle;
    if (Number.isFinite(input.aimWorldX) && Number.isFinite(input.aimWorldY)) {
      const dx = input.aimWorldX - nextX;
      const dy = input.aimWorldY - nextY;
      if (dx * dx + dy * dy > 4) {
        nextAngle = normalizeAngle(Math.atan2(dy, dx));
      }
    }

    const postPassage = this.terrain?.getVegetationPassageState(
      nextX,
      nextY,
      nextAngle
    );
    const activePassage =
      postPassage?.squeezing
        ? postPassage
        : prePassage?.squeezing
          ? prePassage
          : postPassage;

    this.state = {
      zoneId: this.zone.id,
      x: nextX,
      y: nextY,
      facingAngle: nextAngle,
      moving,
      squeezing: activePassage?.squeezing ?? false,
      speedMultiplier: activePassage?.speedMultiplier ?? 1,
      sidewaysAngle: activePassage?.sidewaysAngle ?? null,
      stamina: staminaStep.stamina,
      staminaDrainRate,
      movementMode,
      exhausted: staminaStep.exhausted,
      carryLoadRatio: this.state.carryLoadRatio,
      conditioningLevel: this.state.conditioningLevel,
      bodyWeightLevel: this.state.bodyWeightLevel,
    };

    return this.getState();
  }
}

export interface WorldSystemsHandle {
  getRunSave: () => GameRunSave;
  getZone: () => ZoneDef;
  getTerrain: () => TerrainWorld;
  getInteractionSystem: () => InteractionSystem;
  getInventory: () => CharacterInventory;
  getWorldClock: () => WorldClock;
  dispose: () => void;
}

/**
 * Connects pure WorldSimulation, SaveSystem, and Preset flag switching via EventBus.
 * Systems never invoke each other directly outside event subscriptions.
 */
export function createWorldSystemsBridge(
  bus: GameEventBus,
  initialRunSave: GameRunSave,
  registry: ContentRegistry,
  storage?: Storage
): WorldSystemsHandle {
  const zone =
    registry.zones.zones.find((z) => z.id === initialRunSave.world.zoneId) ??
    registry.zones.zones.find((z) => z.id === registry.zones.defaultZoneId) ??
    registry.zones.zones[0];

  const initialSeason: TreeSeasonId =
    initialRunSave.world.season ?? zone.defaultSeason;
  const mapId =
    initialRunSave.world.mapId ?? (zone.mapId === 'zona1' ? 'zona1' : 'testes');
  const fixedMap =
    mapId === 'testes' ? undefined : registry.maps?.[mapId];

  let currentRunSave: GameRunSave = {
    ...initialRunSave,
    world: {
      zoneId: zone.id,
      mapId,
      x: initialRunSave.world.x,
      y: initialRunSave.world.y,
      facingAngle: initialRunSave.world.facingAngle,
      season: initialSeason,
    },
  };

  const terrain = createTerrainWorld(zone, {
    vegetation: registry.vegetation,
    collision: registry.collision,
    density: registry.terrainDensity,
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
    ...(fixedMap ? { fixedMap } : {}),
  });
  const createSimConfig = (flags: Record<string, unknown>) => ({
    collision: registry.collision,
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
    staminaDrainMultiplier: resolveStaminaDrainMultiplier(flags),
    season: initialSeason,
  });
  const sim = new WorldSimulation(
    zone,
    currentRunSave.world,
    terrain,
    createSimConfig(currentRunSave.character.flags)
  );

  const worldClock = new WorldClock();
  const inventory = new CharacterInventory({
    limits: registry.inventory,
    items: registry.interactions.items,
    saveState: currentRunSave.inventory,
  });
  let pendingCollectPlacement: InventoryPlacementRecord | undefined;
  const interactionSystem = new InteractionSystem({
    facingTiebreakEpsilonPx:
      registry.interactions.defaults.facingTiebreakEpsilonPx,
    pauseOnOutOfRange: registry.interactions.defaults.search.pauseOnOutOfRange,
    pauseOnClose: registry.interactions.defaults.search.pauseOnClose,
    defaultItemRevealSec:
      registry.interactions.defaults.search.defaultItemRevealSec,
    minSearchSec: registry.interactions.defaults.search.minSearchSec,
    // The inventory owns transfer capacity and commits the accepted units;
    // the interaction system keeps the remainder in its source container.
    resolveTransferAcceptance: (payload) =>
      inventory.addTransfer(payload, pendingCollectPlacement),
  });
  populateInteractionSystemFromWorld(interactionSystem, {
    zone,
    interactions: registry.interactions,
    fixedMap,
    saveState: currentRunSave.interactions,
  });

  let lastSnapshotKey = '';
  const buildActorContext = () => {
    const s = sim.getState();
    return { x: s.x, y: s.y, facingAngle: s.facingAngle, actorId: 'player' };
  };

  const emitInteractionSnapshot = (force = false) => {
    const snapshot = interactionSystem.getSnapshot(buildActorContext());
    const target = snapshot.target;
    const key = target
      ? `${target.id}|${target.open ? 1 : 0}|${target.examined ? 1 : 0}|${target.searchStatus}|${Math.floor(target.searchProgressSec * 20)}|${target.activeSearchInstanceId ?? ''}|${target.undiscoveredCount}|${Math.round(target.distancePx / 4)}|${target.contents.map((c) => `${c.instanceId}:${c.quantity}`).join(',')}|${target.containerGridSlots.map((s) => `${s.instanceId}:${s.discovered ? 1 : 0}:${Math.round(s.progressRatio * 20)}:${s.gridX},${s.gridY}`).join(',')}|${snapshot.nearbyIds.join(',')}|${snapshot.pendingTransferCount}`
      : `none|${snapshot.nearbyCount}|${snapshot.pendingTransferCount}`;
    if (!force && key === lastSnapshotKey) return;
    lastSnapshotKey = key;
    bus.emit('interaction:stateUpdated', snapshot);
  };

  const applyOutcomeSideEffects = (outcome: InteractionOutcome | null) => {
    if (!outcome) return;
    bus.emit('interaction:actionExecuted', outcome);
    if (!outcome.ok) {
      if (
        outcome.reason === 'inventory_full' ||
        outcome.reason === 'inventory_too_heavy'
      ) {
        bus.emit('inventory:transferRefused', {
          objectId: outcome.objectId,
          reason:
            outcome.reason === 'inventory_too_heavy' ? 'weight' : 'slots',
        });
      }
      return;
    }

    // The acceptance resolver already committed accepted units to the
    // inventory before the source was mutated. Emit feedback and persist the
    // resulting snapshot; never add the item a second time here.
    for (const transfer of outcome.transferredItems) {
      bus.emit('interaction:itemTransferred', transfer);
    }

    currentRunSave = {
      ...currentRunSave,
      interactions: interactionSystem.exportSaveState(),
      ...(outcome.transferredItems.length > 0
        ? { inventory: inventory.exportSaveState() }
        : {}),
    };

    if (outcome.transferredItems.length > 0) {
      bus.emit('inventory:stateUpdated', inventory.getSnapshot());
    }

    if (
      outcome.objectRemoved ||
      outcome.action === 'open' ||
      outcome.action === 'close' ||
      outcome.action === 'search' ||
      outcome.action === 'pause_search'
    ) {
      bus.emit('interaction:worldObjectsChanged', {
        objects: interactionSystem.getVisualEntries(),
      });
    }

    emitInteractionSnapshot(true);
  };

  const unsubPause = bus.on('world:pauseChanged', ({ paused }) => {
    worldClock.setPaused(paused);
  });

  const unsubInput = bus.on('world:input', (input) => {
    if (worldClock.isPaused()) return;
    const simDt = worldClock.advance(input.dt);
    const updated = sim.step(input);
    const actor = {
      x: updated.x,
      y: updated.y,
      facingAngle: updated.facingAngle,
      actorId: 'player',
    };
    const tickResult = interactionSystem.tickSearch(
      actor,
      simDt,
      { isPaused: worldClock.isPaused() },
      { searcherId: 'player', searchSpeedMultiplier: 1 }
    );

    currentRunSave = {
      ...currentRunSave,
      world: {
        ...currentRunSave.world,
        zoneId: updated.zoneId,
        x: updated.x,
        y: updated.y,
        facingAngle: updated.facingAngle,
      },
      ...(tickResult.revealedItems.length > 0 ||
      tickResult.completedObjectIds.length > 0 ||
      tickResult.pausedObjectIds.length > 0
        ? { interactions: interactionSystem.exportSaveState() }
        : {}),
    };

    bus.emit('world:stateUpdated', updated);

    if (tickResult.statusChanged) {
      bus.emit('interaction:worldObjectsChanged', {
        objects: interactionSystem.getVisualEntries(),
      });
    }
    emitInteractionSnapshot(
      tickResult.revealedItems.length > 0 || tickResult.statusChanged
    );
  });

  const unsubActionRequested = bus.on(
    'interaction:actionRequested',
    ({ objectId, action, itemInstanceId }) => {
      const outcome = interactionSystem.performAction(
        buildActorContext(),
        objectId,
        action,
        itemInstanceId
      );
      applyOutcomeSideEffects(outcome);
    }
  );

  const unsubPrimaryRequested = bus.on('interaction:primaryRequested', () => {
    const outcome = interactionSystem.performPrimaryAction(buildActorContext());
    applyOutcomeSideEffects(outcome);
  });

  const unsubDepositRequested = bus.on(
    'interaction:depositRequested',
    ({ objectId, instanceId, quantity, x, y, rotated, fromHand }) => {
      const record = fromHand
        ? inventory.getInHand()
        : inventory.getItem(instanceId);
      if (!record) return;
      const requested = Number.isFinite(quantity)
        ? Math.floor(quantity)
        : record.quantity;
      if (requested < 1) return;
      const amount = Math.min(record.quantity, requested);
      const outcome = interactionSystem.depositItem(
        objectId,
        { ...record, quantity: amount, preferredInstanceId: record.instanceId },
        amount,
        buildActorContext(),
        x !== undefined || y !== undefined || rotated !== undefined
          ? { x, y, rotated }
          : undefined
      );
      if (!outcome.ok) return;

      if (fromHand) {
        inventory.removeInHand(amount);
      } else {
        inventory.remove(instanceId, amount);
      }
      currentRunSave = {
        ...currentRunSave,
        interactions: interactionSystem.exportSaveState(),
        inventory: inventory.exportSaveState(),
      };
      bus.emit('inventory:stateUpdated', inventory.getSnapshot());
      emitInteractionSnapshot(true);
    }
  );

  const unsubCollectToPlacement = bus.on(
    'interaction:collectToPlacementRequested',
    ({ objectId, itemInstanceId, targetCompartmentId, x, y, rotated }) => {
      if (
        targetCompartmentId &&
        ((Number.isInteger(x) && Number.isInteger(y)) ||
          targetCompartmentId === 'in_hand' ||
          targetCompartmentId.startsWith('equip:'))
      ) {
        pendingCollectPlacement = {
          compartmentId: targetCompartmentId,
          x: Number.isInteger(x) ? x! : 0,
          y: Number.isInteger(y) ? y! : 0,
          rotated: Boolean(rotated),
        };
      } else {
        pendingCollectPlacement = undefined;
      }

      let outcome: InteractionOutcome | null = null;
      try {
        outcome = interactionSystem.performAction(
          buildActorContext(),
          objectId,
          'collect',
          itemInstanceId
        );
      } finally {
        pendingCollectPlacement = undefined;
      }
      applyOutcomeSideEffects(outcome);
    }
  );

  const unsubFocusSearchItem = bus.on(
    'interaction:focusSearchItemRequested',
    ({ objectId, itemInstanceId }) => {
      const focused = interactionSystem.focusSearchItem(
        objectId,
        itemInstanceId,
        buildActorContext()
      );
      if (!focused) return;
      currentRunSave = {
        ...currentRunSave,
        interactions: interactionSystem.exportSaveState(),
      };
      bus.emit('interaction:worldObjectsChanged', {
        objects: interactionSystem.getVisualEntries(),
      });
      emitInteractionSnapshot(true);
    }
  );

  const commitInventoryMutation = (
    action: string,
    result: ReturnType<CharacterInventory['moveOrMergeItem']>
  ) => {
    bus.emit('inventory:mutationFeedback', {
      ok: result.ok,
      action,
      ...(result.ok ? {} : { reason: result.reason }),
    });
    if (!result.ok) return;
    currentRunSave = {
      ...currentRunSave,
      inventory: inventory.exportSaveState(),
    };
    bus.emit('inventory:stateUpdated', inventory.getSnapshot());
  };

  const unsubInvMove = bus.on(
    'inventory:moveRequested',
    ({ instanceId, targetCompartmentId, x, y, rotated }) => {
      commitInventoryMutation(
        'move',
        inventory.moveOrMergeItem(instanceId, targetCompartmentId, x, y, rotated)
      );
    }
  );

  const unsubInvRotate = bus.on('inventory:rotateRequested', ({ instanceId }) => {
    commitInventoryMutation('rotate', inventory.rotateItemInGrid(instanceId));
  });

  const unsubInvSplit = bus.on(
    'inventory:splitRequested',
    ({ instanceId, quantity, targetCompartmentId, x, y, rotated }) => {
      commitInventoryMutation(
        'split',
        inventory.splitStack(instanceId, quantity, {
          compartmentId: targetCompartmentId,
          x,
          y,
          rotated,
        })
      );
    }
  );

  const unsubInvSort = bus.on(
    'inventory:sortCompartmentRequested',
    ({ compartmentId }) => {
      commitInventoryMutation('sort', inventory.sortCompartment(compartmentId));
    }
  );

  const unsubInvCompact = bus.on(
    'inventory:compactCompartmentRequested',
    ({ compartmentId }) => {
      commitInventoryMutation(
        'compact',
        inventory.compactCompartment(compartmentId)
      );
    }
  );

  const unsubInvEquip = bus.on(
    'inventory:equipRequested',
    ({ instanceId, targetSlot }) => {
      commitInventoryMutation(
        'equip',
        inventory.equipFromInventory(instanceId, targetSlot)
      );
    }
  );

  const unsubInvUnequip = bus.on(
    'inventory:unequipRequested',
    ({ slot, targetCompartmentId, x, y }) => {
      commitInventoryMutation(
        'unequip',
        inventory.unequipToInventory(slot, targetCompartmentId, x, y)
      );
    }
  );

  const unsubInvHold = bus.on('inventory:holdRequested', ({ instanceId }) => {
    commitInventoryMutation('hold', inventory.holdFromInventory(instanceId));
  });

  const unsubInvStowHand = bus.on(
    'inventory:stowHandRequested',
    ({ targetCompartmentId, x, y, rotated }) => {
      commitInventoryMutation(
        'stow',
        inventory.stowInHandToInventory(targetCompartmentId, x, y, rotated)
      );
    }
  );

  const unsubInvEquipHand = bus.on(
    'inventory:equipHandRequested',
    ({ targetSlot }) => {
      commitInventoryMutation(
        'equip_hand',
        inventory.equipFromInHand(targetSlot)
      );
    }
  );

  const unsubInvDrop = bus.on(
    'inventory:dropRequested',
    ({ instanceId, equipSlot, inHand, quantity }) => {
      const actor = buildActorContext();
      const dropOffsetPx = 28;
      const dropX = Math.max(
        24,
        Math.min(zone.width - 24, actor.x + Math.cos(actor.facingAngle) * dropOffsetPx)
      );
      const dropY = Math.max(
        24,
        Math.min(zone.height - 24, actor.y + Math.sin(actor.facingAngle) * dropOffsetPx)
      );

      if (inHand) {
        const hand = inventory.getInHand();
        if (!hand) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        const itemDef = registry.interactions.items[hand.itemId];
        if (!itemDef) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        const dropQty =
          quantity !== undefined && Number.isFinite(quantity) && quantity >= 1
            ? Math.min(hand.quantity, Math.floor(quantity))
            : hand.quantity;
        inventory.removeInHand(dropQty);
        interactionSystem.spawnDroppedPickup({
          itemDef,
          quantity: dropQty,
          x: dropX,
          y: dropY,
          angle: actor.facingAngle,
        });
      } else if (equipSlot) {
        const snap = inventory.getSnapshot();
        const existingGear = snap.equipped[equipSlot];
        if (!existingGear) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        const removedGear = inventory.removeEquipped(equipSlot);
        if (!removedGear) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'compartment_not_empty',
          });
          return;
        }
        const itemDef = registry.interactions.items[removedGear.itemId];
        if (!itemDef) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        interactionSystem.spawnDroppedPickup({
          itemDef,
          quantity: 1,
          x: dropX,
          y: dropY,
          angle: actor.facingAngle,
        });
      } else if (instanceId) {
        const record = inventory.getItem(instanceId);
        if (!record) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        const itemDef = registry.interactions.items[record.itemId];
        if (!itemDef) {
          bus.emit('inventory:mutationFeedback', {
            ok: false,
            action: 'drop',
            reason: 'not_found',
          });
          return;
        }
        const dropQty =
          quantity !== undefined && Number.isFinite(quantity) && quantity >= 1
            ? Math.min(record.quantity, Math.floor(quantity))
            : record.quantity;
        inventory.remove(instanceId, dropQty);
        interactionSystem.spawnDroppedPickup({
          itemDef,
          quantity: dropQty,
          x: dropX,
          y: dropY,
          angle: actor.facingAngle,
        });
      } else {
        return;
      }

      currentRunSave = {
        ...currentRunSave,
        interactions: interactionSystem.exportSaveState(),
        inventory: inventory.exportSaveState(),
      };
      bus.emit('inventory:mutationFeedback', { ok: true, action: 'drop' });
      bus.emit('inventory:stateUpdated', inventory.getSnapshot());
      bus.emit('interaction:worldObjectsChanged', {
        objects: interactionSystem.getVisualEntries(),
      });
      emitInteractionSnapshot(true);
    }
  );

  const unsubSeason = bus.on('world:seasonChanged', ({ season }) => {
    currentRunSave = {
      ...currentRunSave,
      world: { ...currentRunSave.world, season },
    };
    sim.setSeason(season);
  });

  const unsubCarryLoad = bus.on('world:carryLoadChangeRequested', ({ ratio }) => {
    sim.setCarryLoadRatio(ratio);
    bus.emit('world:stateUpdated', sim.getState());
  });

  const unsubConditioning = bus.on(
    'world:conditioningChangeRequested',
    ({ level }) => {
      sim.setConditioningLevel(level);
      bus.emit('world:stateUpdated', sim.getState());
    }
  );

  const unsubBodyWeight = bus.on(
    'world:bodyWeightChangeRequested',
    ({ level }) => {
      sim.setBodyWeightLevel(level);
      bus.emit('world:stateUpdated', sim.getState());
    }
  );

  const unsubSave = bus.on('save:requested', ({ slotIndex }) => {
    currentRunSave = {
      ...currentRunSave,
      interactions: interactionSystem.exportSaveState(),
      inventory: inventory.exportSaveState(),
    };
    const existingSlots: SaveSlotRecord[] = loadSaveSlots(storage, registry);
    const updatedAtIso = new Date().toISOString();
    const updatedSlots = saveRunToSlot(
      existingSlots,
      slotIndex,
      currentRunSave,
      storage,
      updatedAtIso
    );
    bus.emit('save:completed', {
      slotIndex,
      slots: updatedSlots,
      updatedAtIso,
      runSave: currentRunSave,
    });
  });

  const unsubPresetSwitch = bus.on('preset:switchRequested', ({ presetId }) => {
    const updated = switchSavePresetFlagsOnly(
      currentRunSave,
      presetId,
      registry.presets,
      registry.traits
    );
    currentRunSave = updated;
    sim.setStaminaDrainMultiplier(
      resolveStaminaDrainMultiplier(updated.character.flags)
    );
    bus.emit('preset:switched', {
      presetId: updated.character.presetId,
      flags: { ...updated.character.flags },
      runSave: updated,
    });
  });

  return {
    getRunSave: () => currentRunSave,
    getZone: () => zone,
    getTerrain: () => terrain,
    getInteractionSystem: () => interactionSystem,
    getInventory: () => inventory,
    getWorldClock: () => worldClock,
    dispose: () => {
      unsubPause();
      unsubInput();
      unsubActionRequested();
      unsubPrimaryRequested();
      unsubDepositRequested();
      unsubCollectToPlacement();
      unsubFocusSearchItem();
      unsubInvMove();
      unsubInvRotate();
      unsubInvSplit();
      unsubInvSort();
      unsubInvCompact();
      unsubInvEquip();
      unsubInvUnequip();
      unsubInvHold();
      unsubInvStowHand();
      unsubInvEquipHand();
      unsubInvDrop();
      unsubSeason();
      unsubCarryLoad();
      unsubConditioning();
      unsubBodyWeight();
      unsubSave();
      unsubPresetSwitch();
    },
  };
}
