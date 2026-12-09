import {
  BodyWeightLevelId,
  ConditioningLevelId,
  ContentRegistry,
  ContentValidationErrorPayload,
  EquipmentSlotId,
  LocalizedText,
  MovementModeId,
  PresetFlagValue,
  TreeSeasonId,
} from './dataValidator';
import type { CharacterProfile } from './characterProfile';
import type {
  InteractionActionType,
  InteractionHudSnapshot,
  InteractionOutcome,
  InteractiveWorldVisualEntry,
  InventoryTransferPayload,
} from './interaction';
import type {
  InventoryHudSnapshot,
  InventoryMutationReason,
  InventoryRefusalReason,
} from './inventory';
import type { GameRunSave, SaveSlotRecord } from './saves';

export interface WorldInputEvent {
  moveX: number;
  moveY: number;
  aimWorldX: number;
  aimWorldY: number;
  dt: number;
  /** Shift: light run. */
  run?: boolean;
  /** Shift + Space: intense run. */
  intense?: boolean;
}

export interface WorldStateUpdatedEvent {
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
  movementMode: MovementModeId;
  exhausted: boolean;
  carryLoadRatio: number;
  conditioningLevel: ConditioningLevelId;
  bodyWeightLevel: BodyWeightLevelId;
}

export interface DebugLayerVisibility {
  trees: boolean;
  bushes: boolean;
  rocks: boolean;
  grass: boolean;
  logs: boolean;
}

export const DEFAULT_DEBUG_LAYER_VISIBILITY: DebugLayerVisibility = {
  trees: true,
  bushes: true,
  rocks: true,
  grass: true,
  logs: true,
};

export interface WorldStatsUpdatedEvent {
  zoneId: string;
  fps: number;
  frameMs: number;
  drawCalls: number;
  chunksLoaded: number;
  totalChunks: number;
  groundTextures: number;
  treeSprites: number;
  propSprites: number;
  visibleTrees: number;
  visibleBushes: number;
  visibleProps: number;
  visibleObjects: number;
  lodTrees: number;
  bakeQueue: number;
  lastBakeMs: number;
  generatedChunks: number;
  season: TreeSeasonId;
  densityMultiplier: number;
  maxDensityMultiplier: number;
  pathMapVisible: boolean;
  reachablePercent: number;
  debugVisibility: DebugLayerVisibility;
  /** Fixed-map debug info (absent on the procedural test zone). */
  mapId?: string;
  mapBlockX?: number;
  mapBlockY?: number;
  mapMetersX?: number;
  mapMetersY?: number;
  terrainId?: number;
  terrainName?: LocalizedText;
  densityRaw?: number;
  insideZone?: boolean;
}

export interface GameEventMap {
  'content:loaded': { registry: ContentRegistry };
  'content:error': ContentValidationErrorPayload;
  'character:updated': { profile: CharacterProfile };
  'world:enterRequested': { runSave: GameRunSave; activeSlotIndex: number | null };
  'world:input': WorldInputEvent;
  'world:stateUpdated': WorldStateUpdatedEvent;
  'world:statsUpdated': WorldStatsUpdatedEvent;
  'world:seasonChangeRequested': { season: TreeSeasonId };
  'world:seasonChanged': { season: TreeSeasonId };
  'world:densityChangeRequested': { multiplier: number };
  'world:pathMapToggleRequested': { visible: boolean };
  'world:debugVisibilityChangeRequested': { visibility: Partial<DebugLayerVisibility> };
  'world:carryLoadChangeRequested': { ratio: number };
  'world:conditioningChangeRequested': { level: ConditioningLevelId };
  'world:bodyWeightChangeRequested': { level: BodyWeightLevelId };
  'world:pauseChanged': { paused: boolean };
  'save:requested': { slotIndex: number };
  'save:completed': {
    slotIndex: number;
    slots: SaveSlotRecord[];
    updatedAtIso: string;
    runSave: GameRunSave;
  };
  'preset:switchRequested': { presetId: string };
  'preset:switched': {
    presetId: string;
    flags: Record<string, PresetFlagValue>;
    runSave: GameRunSave;
  };
  'interaction:stateUpdated': InteractionHudSnapshot;
  'interaction:actionRequested': {
    objectId: string;
    action: InteractionActionType;
    itemInstanceId?: string;
  };
  'interaction:primaryRequested': Record<string, never>;
  'interaction:depositRequested': {
    objectId: string;
    instanceId: string;
    quantity: number;
    x?: number;
    y?: number;
    rotated?: boolean;
    fromHand?: boolean;
  };
  'interaction:collectToPlacementRequested': {
    objectId: string;
    itemInstanceId: string;
    targetCompartmentId?: string;
    x?: number;
    y?: number;
    rotated?: boolean;
  };
  'interaction:focusSearchItemRequested': {
    objectId: string;
    itemInstanceId: string;
  };
  'interaction:actionExecuted': InteractionOutcome;
  'interaction:itemTransferred': InventoryTransferPayload;
  'interaction:worldObjectsChanged': {
    objects: InteractiveWorldVisualEntry[];
  };
  'inventory:stateUpdated': InventoryHudSnapshot;
  'inventory:moveRequested': {
    instanceId: string;
    targetCompartmentId: string;
    x: number;
    y: number;
    rotated: boolean;
  };
  'inventory:rotateRequested': {
    instanceId: string;
  };
  'inventory:splitRequested': {
    instanceId: string;
    quantity: number;
    targetCompartmentId?: string;
    x?: number;
    y?: number;
    rotated?: boolean;
  };
  'inventory:sortCompartmentRequested': {
    compartmentId: string;
  };
  'inventory:compactCompartmentRequested': {
    compartmentId: string;
  };
  'inventory:equipRequested': {
    instanceId: string;
    targetSlot?: EquipmentSlotId;
  };
  'inventory:unequipRequested': {
    slot: EquipmentSlotId;
    targetCompartmentId?: string;
    x?: number;
    y?: number;
  };
  'inventory:holdRequested': {
    instanceId: string;
  };
  'inventory:stowHandRequested': {
    targetCompartmentId?: string;
    x?: number;
    y?: number;
    rotated?: boolean;
  };
  'inventory:equipHandRequested': {
    targetSlot?: EquipmentSlotId;
  };
  'inventory:dropRequested': {
    instanceId?: string;
    equipSlot?: EquipmentSlotId;
    inHand?: boolean;
    quantity?: number;
  };
  'inventory:mutationFeedback': {
    ok: boolean;
    action: string;
    reason?: InventoryMutationReason;
  };
  'inventory:transferRefused': {
    objectId: string;
    reason: InventoryRefusalReason;
  };
  'world:exitToMenu': Record<string, never>;
}

export type GameEventName = keyof GameEventMap;
export type GameEventHandler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

export class GameEventBus {
  private listeners = new Map<GameEventName, Set<GameEventHandler<never>>>();

  on<K extends GameEventName>(event: K, handler: GameEventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as GameEventHandler<never>);
    return () => this.off(event, handler);
  }

  off<K extends GameEventName>(event: K, handler: GameEventHandler<K>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as GameEventHandler<never>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of Array.from(set)) {
      (listener as GameEventHandler<K>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const gameEventBus = new GameEventBus();
