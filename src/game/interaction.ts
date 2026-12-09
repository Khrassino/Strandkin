import {
  InteractionsDataCatalog,
  InteractiveItemCatalogDef,
  InteractiveItemCategory,
  InteractiveObjectKind,
  InteractiveObjectTemplateDef,
  LocalizedText,
  ObjectTemplateSearchProfileDef,
  ZoneDef,
} from './dataValidator';
import {
  reconcileBoard,
  type GridBoard,
  type GridItemShape,
} from './gridInventory';
import type { FixedMapData } from './mapValidator';
import { hash32, mulberry32 } from './terrain/rng';

export type InteractiveObjectType = InteractiveObjectKind;

export type InteractionActionType =
  | 'examine'
  | 'open'
  | 'close'
  | 'search'
  | 'pause_search'
  | 'collect';

export type SearchStatus =
  | 'not_searchable'
  | 'unsearched'
  | 'searching'
  | 'paused'
  | 'completed';

export type SearchInterruptionReason =
  | 'manual'
  | 'out_of_range'
  | 'closed'
  | 'world_pause'
  | 'world_event';

export type InteractionFailureReason =
  | 'not_found'
  | 'out_of_range'
  | 'action_unavailable'
  | 'container_closed'
  | 'empty_container'
  | 'item_not_found'
  | 'item_undiscovered'
  | 'inventory_full'
  | 'inventory_too_heavy'
  | 'invalid_deposit';

export interface SearchModifierContext {
  /** Multiplicative search speed hook (1.0 = baseline) prepared for future traits/skills/fatigue. */
  searchSpeedMultiplier?: number;
  /** Actor identifier performing the search ('player' by default, extensible to autonomous NPCs). */
  searcherId?: string;
  /** Optional unlocked condition tags required to uncover specialized items/compartments in the future. */
  unlockedConditionTags?: ReadonlySet<string>;
}

export interface InteractionActorContext {
  x: number;
  y: number;
  facingAngle: number;
  actorId?: string;
}

export interface InteractiveItemInstance {
  instanceId: string;
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  quantity: number;
  unitWeightKg: number;
  stackable: boolean;
  gridWidth?: number;
  gridHeight?: number;
  gridX?: number;
  gridY?: number;
  gridRotated?: boolean;
  /** Whether the player has already uncovered this item inside a searchable container. */
  discovered: boolean;
  /** Cumulative search time in seconds required to uncover this item inside the container. */
  revealTimeSec: number;
  /** Elapsed search progress specifically accrued toward this item (used when focused). */
  itemProgressSec?: number;
  /** Individual reveal duration in seconds for per-item search focus. */
  itemRevealDurationSec?: number;
  /** Base item reveal duration in seconds from catalog (used when computing search schedules). */
  searchRevealSec?: number;
  /** Optional future discovery condition tag (unused when undefined). */
  discoveryConditionTag?: string;
}

export interface InteractiveObjectState {
  open: boolean;
  examined: boolean;
  searchable: boolean;
  requiresOpenToSearch: boolean;
  searchStatus: SearchStatus;
  searchProgressSec: number;
  searchTotalSec: number;
  activeSearcherId: string | null;
  activeSearchInstanceId: string | null;
  containerCols: number;
  containerRows: number;
  contents: InteractiveItemInstance[];
  collected: boolean;
}

export interface InteractiveObjectDef {
  id: string;
  templateId?: string;
  type: InteractiveObjectType;
  visualKind: string;
  x: number;
  y: number;
  angle: number;
  interactionRangePx: number;
  priority: number;
  label: LocalizedText;
  description: LocalizedText;
  examineText: LocalizedText;
  source?:
    | 'map_luggage'
    | 'map_camp'
    | 'map_vehicle'
    | 'zone_obstacle'
    | 'extra'
    | 'dropped'
    | 'custom';
  state: InteractiveObjectState;
}

export interface DetectedInteractiveObject {
  object: InteractiveObjectDef;
  distancePx: number;
  facingDeltaRad: number;
}

export interface ContextualActionDef {
  action: InteractionActionType;
  isPrimary: boolean;
}

export interface InventoryTransferPayload {
  transferId: string;
  sourceObjectId: string;
  sourceObjectType: InteractiveObjectType;
  itemId: string;
  /** Stable identity of the item instance when it exists in the source. */
  instanceId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  quantity: number;
  unitWeightKg: number;
  totalWeightKg: number;
  stackable: boolean;
  sequence: number;
}

/** Item data required to put a character-inventory stack back into a container. */
export interface ContainerDepositItem {
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  quantity: number;
  unitWeightKg: number;
  stackable: boolean;
  maxStack?: number;
  preferredInstanceId?: string;
}

export interface ContainerDepositOutcome {
  ok: boolean;
  objectId: string;
  depositedQuantity: number;
  reason?: InteractionFailureReason;
}

export interface InteractionOutcome {
  ok: boolean;
  action: InteractionActionType;
  objectId: string;
  reason?: InteractionFailureReason;
  objectRemoved: boolean;
  examinedText?: LocalizedText;
  transferredItems: InventoryTransferPayload[];
}

export interface SearchTickResult {
  changed: boolean;
  statusChanged: boolean;
  revealedItems: Array<{
    objectId: string;
    item: InteractionHudItemSnapshot;
  }>;
  completedObjectIds: string[];
  pausedObjectIds: string[];
  activeObjectIds: string[];
}

export interface InteractionHudItemSnapshot {
  instanceId: string;
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  quantity: number;
  unitWeightKg: number;
  gridWidth: number;
  gridHeight: number;
  gridX: number;
  gridY: number;
  gridRotated: boolean;
}

export type ContainerSlotSearchState =
  | 'discovered'
  | 'searching'
  | 'paused'
  | 'queued';

export type ContainerGridSlotSnapshot =
  | {
      instanceId: string;
      discovered: true;
      gridX: number;
      gridY: number;
      gridWidth: number;
      gridHeight: number;
      gridRotated: boolean;
      searchState: 'discovered';
      progressRatio: 1;
      isFocused: boolean;
      itemId: string;
      category: InteractiveItemCategory;
      name: LocalizedText;
      description: LocalizedText;
      quantity: number;
      unitWeightKg: number;
    }
  | {
      instanceId: string;
      discovered: false;
      gridX: number;
      gridY: number;
      gridWidth: number;
      gridHeight: number;
      gridRotated: boolean;
      searchState: Exclude<ContainerSlotSearchState, 'discovered'>;
      progressRatio: number;
      isFocused: boolean;
    };

export interface InteractionHudTargetSnapshot {
  id: string;
  type: InteractiveObjectType;
  visualKind: string;
  x: number;
  y: number;
  distancePx: number;
  label: LocalizedText;
  description: LocalizedText;
  examineText: LocalizedText;
  open: boolean;
  examined: boolean;
  searchable: boolean;
  requiresOpenToSearch: boolean;
  searchStatus: SearchStatus;
  searchProgressSec: number;
  searchTotalSec: number;
  searchProgressRatio: number;
  activeSearchInstanceId: string | null;
  undiscoveredCount: number;
  containerCols: number;
  containerRows: number;
  /** Strictly only discovered items are exposed with metadata. */
  contents: InteractionHudItemSnapshot[];
  /** Unified container cells (discovered with metadata, undiscovered masked). */
  containerGridSlots: ContainerGridSlotSnapshot[];
  availableActions: InteractionActionType[];
  primaryAction: InteractionActionType | null;
}

export interface InteractionHudSnapshot {
  target: InteractionHudTargetSnapshot | null;
  nearbyCount: number;
  nearbyIds: string[];
  pendingTransferCount: number;
}

export interface InteractiveWorldVisualEntry {
  id: string;
  type: InteractiveObjectType;
  visualKind: string;
  x: number;
  y: number;
  angle: number;
  open: boolean;
  searchStatus: SearchStatus;
  source: InteractiveObjectDef['source'];
}

export interface InteractiveObjectPersistenceContentRecord {
  instanceId: string;
  itemId: string;
  quantity: number;
  discovered?: boolean;
  revealTimeSec?: number;
  itemProgressSec?: number;
  gridX?: number;
  gridY?: number;
  gridRotated?: boolean;
}

export interface InteractiveObjectPersistenceRecord {
  open: boolean;
  examined: boolean;
  searchStatus?: SearchStatus;
  searchProgressSec?: number;
  searchTotalSec?: number;
  activeSearchInstanceId?: string | null;
  contents: InteractiveObjectPersistenceContentRecord[];
}

export interface DynamicDroppedObjectRecord {
  id: string;
  visualKind: string;
  x: number;
  y: number;
  angle: number;
  contents: InteractiveObjectPersistenceContentRecord[];
}

export interface WorldInteractionSaveState {
  removedObjectIds: string[];
  objects: Record<string, InteractiveObjectPersistenceRecord>;
  dynamicObjects?: DynamicDroppedObjectRecord[];
}

export type InventoryTransferRefusalReason = 'slots' | 'weight' | 'invalid';

export interface TransferAcceptanceDecision {
  /** Units that can be accepted (0 = whole transfer refused). */
  acceptedQuantity: number;
  reason?: InventoryTransferRefusalReason;
}

/**
 * Capacity hook queried before an item is removed from its source. The
 * inventory layer owns this decision; the interaction system only applies the
 * accepted quantity so refused items stay where they are.
 */
export type TransferAcceptanceResolver = (
  payload: InventoryTransferPayload
) => TransferAcceptanceDecision;

export interface InteractionSystemConfig {
  facingTiebreakEpsilonPx?: number;
  pauseOnOutOfRange?: boolean;
  pauseOnClose?: boolean;
  defaultItemRevealSec?: number;
  minSearchSec?: number;
  resolveTransferAcceptance?: TransferAcceptanceResolver;
}

export interface RegisterInteractiveObjectInput {
  id: string;
  templateId?: string;
  type: InteractiveObjectType;
  visualKind?: string;
  x: number;
  y: number;
  angle?: number;
  interactionRangePx: number;
  priority?: number;
  label: LocalizedText;
  description: LocalizedText;
  examineText?: LocalizedText;
  source?: InteractiveObjectDef['source'];
  initialOpen?: boolean;
  initialExamined?: boolean;
  contents?: InteractiveItemInstance[];
  containerCols?: number;
  containerRows?: number;
  searchable?: boolean;
  requiresOpenToSearch?: boolean;
  searchBaseDurationSec?: number;
  searchPerItemMultiplier?: number;
  emptySearchDurationSec?: number;
  minSearchDurationSec?: number;
}

const DEFAULT_BASE_INSPECT_SEC = 1.1;
const DEFAULT_ITEM_REVEAL_SEC = 1.0;
const DEFAULT_EMPTY_SEARCH_SEC = 1.6;
const DEFAULT_MIN_SEARCH_SEC = 1.2;
const DEFAULT_CONTAINER_COLS = 6;
const DEFAULT_CONTAINER_ROWS = 4;

function wrapAngleDelta(deltaRad: number): number {
  let d = deltaRad;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function cloneItemInstance(
  item: InteractiveItemInstance
): InteractiveItemInstance {
  return {
    ...item,
    name: { ...item.name },
    description: { ...item.description },
  };
}

function cloneInteractiveObject(obj: InteractiveObjectDef): InteractiveObjectDef {
  return {
    ...obj,
    label: { ...obj.label },
    description: { ...obj.description },
    examineText: { ...obj.examineText },
    state: {
      open: obj.state.open,
      examined: obj.state.examined,
      searchable: obj.state.searchable,
      requiresOpenToSearch: obj.state.requiresOpenToSearch,
      searchStatus: obj.state.searchStatus,
      searchProgressSec: obj.state.searchProgressSec,
      searchTotalSec: obj.state.searchTotalSec,
      activeSearcherId: obj.state.activeSearcherId,
      activeSearchInstanceId: obj.state.activeSearchInstanceId,
      containerCols: obj.state.containerCols,
      containerRows: obj.state.containerRows,
      collected: obj.state.collected,
      contents: obj.state.contents.map(cloneItemInstance),
    },
  };
}

function reconcileContainerContentsGrid(
  contents: InteractiveItemInstance[],
  cols: number,
  rows: number
): { cols: number; rows: number } {
  const shapes: GridItemShape[] = contents.map((item) => ({
    uid: item.instanceId,
    width: Math.max(1, item.gridWidth ?? 1),
    height: Math.max(1, item.gridHeight ?? 1),
  }));

  const initialBoard: GridBoard = {
    cols: Math.max(1, cols),
    rows: Math.max(1, rows),
    placements: contents
      .filter(
        (item) =>
          Number.isInteger(item.gridX) &&
          Number.isInteger(item.gridY) &&
          (item.gridX as number) >= 0 &&
          (item.gridY as number) >= 0
      )
      .map((item) => ({
        uid: item.instanceId,
        x: item.gridX as number,
        y: item.gridY as number,
        rotated: Boolean(item.gridRotated),
      })),
  };

  let curRows = initialBoard.rows;
  let reconciled = reconcileBoard(initialBoard, shapes, initialBoard.cols, curRows);
  while (reconciled.unplacedUids.length > 0 && curRows < 16) {
    curRows += 1;
    reconciled = reconcileBoard(
      reconciled.board,
      shapes,
      initialBoard.cols,
      curRows
    );
  }

  const byUid = new Map(
    reconciled.board.placements.map((placement) => [placement.uid, placement])
  );
  for (const item of contents) {
    const pos = byUid.get(item.instanceId);
    if (pos) {
      item.gridX = pos.x;
      item.gridY = pos.y;
      item.gridRotated = pos.rotated;
    } else {
      item.gridX = 0;
      item.gridY = 0;
      item.gridRotated = false;
    }
  }
  return { cols: reconciled.board.cols, rows: reconciled.board.rows };
}

function toHudItem(item: InteractiveItemInstance): InteractionHudItemSnapshot {
  return {
    instanceId: item.instanceId,
    itemId: item.itemId,
    category: item.category,
    name: { ...item.name },
    description: { ...item.description },
    quantity: item.quantity,
    unitWeightKg: item.unitWeightKg,
    gridWidth: Math.max(1, item.gridWidth ?? 1),
    gridHeight: Math.max(1, item.gridHeight ?? 1),
    gridX: Math.max(0, item.gridX ?? 0),
    gridY: Math.max(0, item.gridY ?? 0),
    gridRotated: Boolean(item.gridRotated),
  };
}

export function createItemInstanceFromCatalog(
  itemDef: InteractiveItemCatalogDef,
  quantity = 1,
  instanceId?: string,
  options?: {
    discovered?: boolean;
    revealTimeSec?: number;
    discoveryConditionTag?: string;
    gridX?: number;
    gridY?: number;
    gridRotated?: boolean;
  }
): InteractiveItemInstance {
  return {
    instanceId: instanceId ?? `${itemDef.id}_1`,
    itemId: itemDef.id,
    category: itemDef.category,
    name: { ...itemDef.name },
    description: { ...itemDef.description },
    quantity: Math.max(1, Math.floor(quantity)),
    unitWeightKg: itemDef.weightKg,
    stackable: itemDef.stackable,
    gridWidth: Math.max(1, itemDef.gridWidth ?? 1),
    gridHeight: Math.max(1, itemDef.gridHeight ?? 1),
    ...(options?.gridX !== undefined ? { gridX: options.gridX } : {}),
    ...(options?.gridY !== undefined ? { gridY: options.gridY } : {}),
    ...(options?.gridRotated !== undefined
      ? { gridRotated: options.gridRotated }
      : {}),
    discovered: options?.discovered ?? true,
    revealTimeSec: options?.revealTimeSec ?? 0,
    ...(itemDef.searchRevealSec !== undefined
      ? { searchRevealSec: itemDef.searchRevealSec }
      : {}),
    ...(options?.discoveryConditionTag
      ? { discoveryConditionTag: options.discoveryConditionTag }
      : {}),
  };
}

export function rollDeterministicLoot(
  catalog: InteractionsDataCatalog,
  lootTableId: string | undefined,
  objectId: string
): InteractiveItemInstance[] {
  if (!lootTableId) return [];
  const entries = catalog.lootTables[lootTableId];
  if (!entries || entries.length === 0) return [];

  const rng = mulberry32(hash32(objectId.length, hashStr(objectId), 31337));
  const result: InteractiveItemInstance[] = [];
  entries.forEach((entry, idx) => {
    const roll = rng();
    if (roll > entry.chance) return;
    const itemDef = catalog.items[entry.itemId];
    if (!itemDef) return;
    const span = entry.maxQty - entry.minQty + 1;
    const qty = entry.minQty + Math.floor(rng() * span);
    result.push(
      createItemInstanceFromCatalog(
        itemDef,
        qty,
        `${objectId}_item_${idx}_${entry.itemId}`,
        { discovered: true, revealTimeSec: 0 }
      )
    );
  });
  return result;
}

function hashStr(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function buildSearchSchedule(
  contents: InteractiveItemInstance[],
  options: {
    baseDurationSec: number;
    perItemMultiplier: number;
    emptySearchDurationSec: number;
    minSearchDurationSec: number;
    defaultItemRevealSec: number;
  }
): { contents: InteractiveItemInstance[]; totalSec: number } {
  const base = Math.max(0, options.baseDurationSec);
  const perItemMult = Math.max(0.1, options.perItemMultiplier);
  const minTotal = Math.max(0.2, options.minSearchDurationSec);

  if (contents.length === 0) {
    return {
      contents: [],
      totalSec: Math.max(minTotal, options.emptySearchDurationSec),
    };
  }

  let cursor = base;
  const scheduled = contents.map((item, idx) => {
    const itemSec = Math.max(
      0.15,
      (item.searchRevealSec ?? options.defaultItemRevealSec) * perItemMult
    );
    const segmentSec = Math.round(((idx === 0 ? base : 0) + itemSec) * 1000) / 1000;
    cursor += itemSec;
    return {
      ...cloneItemInstance(item),
      discovered: item.discovered === true && item.revealTimeSec <= 0 ? false : Boolean(item.discovered),
      revealTimeSec: Math.round(cursor * 1000) / 1000,
      itemRevealDurationSec: segmentSec,
      itemProgressSec: 0,
    };
  });

  const totalSec = Math.max(minTotal, Math.round(cursor * 1000) / 1000);
  if (scheduled.length > 0 && scheduled[scheduled.length - 1].revealTimeSec > totalSec) {
    scheduled[scheduled.length - 1].revealTimeSec = totalSec;
  }

  return { contents: scheduled, totalSec };
}

export class InteractionSystem {
  private readonly objects = new Map<string, InteractiveObjectDef>();
  private readonly removedIds = new Set<string>();
  private readonly pendingTransfers: InventoryTransferPayload[] = [];
  private readonly facingTiebreakEpsilonPx: number;
  private readonly pauseOnOutOfRange: boolean;
  private readonly pauseOnClose: boolean;
  private readonly defaultItemRevealSec: number;
  private readonly minSearchSec: number;
  private readonly resolveTransferAcceptance?: TransferAcceptanceResolver;
  private transferSequence = 0;
  private depositSequence = 0;
  private dropSequence = 0;

  constructor(config?: InteractionSystemConfig) {
    this.facingTiebreakEpsilonPx = Math.max(
      0,
      config?.facingTiebreakEpsilonPx ?? 14
    );
    this.pauseOnOutOfRange = config?.pauseOnOutOfRange ?? true;
    this.pauseOnClose = config?.pauseOnClose ?? true;
    this.defaultItemRevealSec =
      config?.defaultItemRevealSec ?? DEFAULT_ITEM_REVEAL_SEC;
    this.minSearchSec = config?.minSearchSec ?? DEFAULT_MIN_SEARCH_SEC;
    this.resolveTransferAcceptance = config?.resolveTransferAcceptance;
  }

  register(input: RegisterInteractiveObjectInput): InteractiveObjectDef {
    const id = typeof input.id === 'string' ? input.id.trim() : '';
    if (!id) {
      throw new Error('Interactive object id must be a non-empty string.');
    }
    if (this.objects.has(id)) {
      throw new Error(`Duplicate interactive object id "${id}".`);
    }
    if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) {
      throw new Error(`Interactive object "${id}" has invalid coordinates.`);
    }
    if (
      !Number.isFinite(input.interactionRangePx) ||
      input.interactionRangePx <= 0
    ) {
      throw new Error(
        `Interactive object "${id}" must have a positive interactionRangePx.`
      );
    }

    const isContainer = input.type === 'container';
    const searchable = isContainer && Boolean(input.searchable);
    const requiresOpenToSearch = isContainer
      ? input.requiresOpenToSearch ?? true
      : false;
    const rawContents = (input.contents ?? []).map(cloneItemInstance);

    let finalContents = rawContents;
    let searchStatus: SearchStatus = 'not_searchable';
    let searchTotalSec = 0;

    if (searchable) {
      const schedule = buildSearchSchedule(rawContents, {
        baseDurationSec: input.searchBaseDurationSec ?? DEFAULT_BASE_INSPECT_SEC,
        perItemMultiplier: input.searchPerItemMultiplier ?? 1,
        emptySearchDurationSec:
          input.emptySearchDurationSec ?? DEFAULT_EMPTY_SEARCH_SEC,
        minSearchDurationSec: input.minSearchDurationSec ?? this.minSearchSec,
        defaultItemRevealSec: this.defaultItemRevealSec,
      });
      finalContents = schedule.contents.map((item) => ({
        ...item,
        discovered: false,
      }));
      searchStatus = 'unsearched';
      searchTotalSec = schedule.totalSec;
    } else {
      finalContents = rawContents.map((item) => ({
        ...item,
        discovered: true,
        revealTimeSec: 0,
      }));
    }

    const containerCols = Math.max(
      1,
      Math.floor(input.containerCols ?? DEFAULT_CONTAINER_COLS)
    );
    const containerRows = Math.max(
      1,
      Math.floor(input.containerRows ?? DEFAULT_CONTAINER_ROWS)
    );
    const syncedDims = isContainer
      ? reconcileContainerContentsGrid(
          finalContents,
          containerCols,
          containerRows
        )
      : { cols: containerCols, rows: containerRows };

    const initialOpen = isContainer
      ? requiresOpenToSearch
        ? Boolean(input.initialOpen)
        : true
      : false;

    const record: InteractiveObjectDef = {
      id,
      ...(input.templateId ? { templateId: input.templateId } : {}),
      type: input.type,
      visualKind: input.visualKind ?? input.type,
      x: input.x,
      y: input.y,
      angle: Number.isFinite(input.angle) ? (input.angle as number) : 0,
      interactionRangePx: input.interactionRangePx,
      priority: Number.isFinite(input.priority) ? (input.priority as number) : 1,
      label: { ...input.label },
      description: { ...input.description },
      examineText: { ...(input.examineText ?? input.description) },
      source: input.source ?? 'custom',
      state: {
        open: initialOpen,
        examined: Boolean(input.initialExamined),
        searchable,
        requiresOpenToSearch,
        searchStatus,
        searchProgressSec: 0,
        searchTotalSec,
        activeSearcherId: null,
        activeSearchInstanceId: null,
        containerCols: syncedDims.cols,
        containerRows: syncedDims.rows,
        contents: finalContents,
        collected: false,
      },
    };

    this.removedIds.delete(id);
    this.objects.set(id, record);
    return cloneInteractiveObject(record);
  }

  registerMany(inputs: readonly RegisterInteractiveObjectInput[]): void {
    for (const input of inputs) {
      this.register(input);
    }
  }

  remove(id: string, recordRemoved = false): boolean {
    const existed = this.objects.delete(id);
    if (recordRemoved) {
      this.removedIds.add(id);
    }
    return existed;
  }

  has(id: string): boolean {
    return this.objects.has(id);
  }

  get(id: string): InteractiveObjectDef | undefined {
    const found = this.objects.get(id);
    return found ? cloneInteractiveObject(found) : undefined;
  }

  getAll(): InteractiveObjectDef[] {
    return Array.from(this.objects.values(), cloneInteractiveObject);
  }

  getVisualEntries(): InteractiveWorldVisualEntry[] {
    return Array.from(this.objects.values())
      .filter((obj) => !obj.state.collected)
      .map((obj) => ({
        id: obj.id,
        type: obj.type,
        visualKind: obj.visualKind,
        x: obj.x,
        y: obj.y,
        angle: obj.angle,
        open: obj.state.open,
        searchStatus: obj.state.searchStatus,
        source: obj.source,
      }));
  }

  detectObjectsInRange(
    actor: InteractionActorContext
  ): DetectedInteractiveObject[] {
    const detected: DetectedInteractiveObject[] = [];
    for (const obj of this.objects.values()) {
      if (obj.state.collected) continue;
      const dx = obj.x - actor.x;
      const dy = obj.y - actor.y;
      const distancePx = Math.hypot(dx, dy);
      if (distancePx > obj.interactionRangePx) continue;
      const angleToObj = distancePx > 1e-4 ? Math.atan2(dy, dx) : actor.facingAngle;
      const facingDeltaRad = wrapAngleDelta(angleToObj - actor.facingAngle);
      detected.push({
        object: cloneInteractiveObject(obj),
        distancePx,
        facingDeltaRad,
      });
    }

    detected.sort((a, b) => {
      if (Math.abs(a.distancePx - b.distancePx) > 1e-6) {
        return a.distancePx - b.distancePx;
      }
      if (Math.abs(a.facingDeltaRad - b.facingDeltaRad) > 1e-6) {
        return a.facingDeltaRad - b.facingDeltaRad;
      }
      if (a.object.priority !== b.object.priority) {
        return b.object.priority - a.object.priority;
      }
      return a.object.id.localeCompare(b.object.id);
    });

    return detected;
  }

  resolveTargetObject(
    actor: InteractionActorContext
  ): DetectedInteractiveObject | null {
    const detected = this.detectObjectsInRange(actor);
    if (detected.length === 0) return null;
    if (detected.length === 1) return detected[0];

    const closestDist = detected[0].distancePx;
    const candidates = detected.filter(
      (entry) => entry.distancePx <= closestDist + this.facingTiebreakEpsilonPx
    );

    candidates.sort((a, b) => {
      const facingDiff = a.facingDeltaRad - b.facingDeltaRad;
      if (Math.abs(facingDiff) > 0.08) {
        return facingDiff;
      }
      const distDiff = a.distancePx - b.distancePx;
      if (Math.abs(distDiff) > 1e-6) {
        return distDiff;
      }
      if (a.object.priority !== b.object.priority) {
        return b.object.priority - a.object.priority;
      }
      return a.object.id.localeCompare(b.object.id);
    });

    return candidates[0];
  }

  getAvailableActions(
    actor: InteractionActorContext,
    objectId: string
  ): ContextualActionDef[] {
    const obj = this.objects.get(objectId);
    if (!obj || obj.state.collected) return [];
    const dist = Math.hypot(obj.x - actor.x, obj.y - actor.y);
    if (dist > obj.interactionRangePx) return [];

    if (obj.type === 'pickup') {
      return [
        { action: 'collect', isPrimary: true },
        { action: 'examine', isPrimary: false },
      ];
    }

    if (obj.type === 'container') {
      const discoveredCount = obj.state.contents.filter(
        (item) => item.discovered
      ).length;

      if (obj.state.requiresOpenToSearch && !obj.state.open) {
        return [
          { action: 'open', isPrimary: true },
          { action: 'examine', isPrimary: false },
        ];
      }

      if (obj.state.searchable) {
        const actions: ContextualActionDef[] = [];
        if (
          obj.state.searchStatus === 'unsearched' ||
          obj.state.searchStatus === 'paused'
        ) {
          actions.push({ action: 'search', isPrimary: true });
          if (discoveredCount > 0) {
            actions.push({ action: 'collect', isPrimary: false });
          }
        } else if (obj.state.searchStatus === 'searching') {
          actions.push({ action: 'pause_search', isPrimary: true });
          if (discoveredCount > 0) {
            actions.push({ action: 'collect', isPrimary: false });
          }
        } else {
          // completed
          if (discoveredCount > 0) {
            actions.push({ action: 'collect', isPrimary: true });
          }
        }

        if (obj.state.requiresOpenToSearch) {
          actions.push({
            action: 'close',
            isPrimary:
              obj.state.searchStatus === 'completed' && discoveredCount === 0,
          });
        }
        actions.push({
          action: 'examine',
          isPrimary:
            !obj.state.requiresOpenToSearch &&
            obj.state.searchStatus === 'completed' &&
            discoveredCount === 0,
        });
        return actions;
      }

      // Non-searchable container fallback
      const actions: ContextualActionDef[] = [
        { action: 'close', isPrimary: discoveredCount === 0 },
        { action: 'examine', isPrimary: false },
      ];
      if (discoveredCount > 0) {
        actions.unshift({ action: 'collect', isPrimary: true });
      }
      return actions;
    }

    return [{ action: 'examine', isPrimary: true }];
  }

  performAction(
    actor: InteractionActorContext,
    objectId: string,
    action: InteractionActionType,
    itemInstanceId?: string
  ): InteractionOutcome {
    const obj = this.objects.get(objectId);
    if (!obj || obj.state.collected) {
      return {
        ok: false,
        action,
        objectId,
        reason: 'not_found',
        objectRemoved: false,
        transferredItems: [],
      };
    }

    const dist = Math.hypot(obj.x - actor.x, obj.y - actor.y);
    if (dist > obj.interactionRangePx) {
      return {
        ok: false,
        action,
        objectId,
        reason: 'out_of_range',
        objectRemoved: false,
        transferredItems: [],
      };
    }

    if (action === 'examine') {
      obj.state.examined = true;
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        examinedText: { ...obj.examineText },
        transferredItems: [],
      };
    }

    if (action === 'open') {
      if (
        obj.type !== 'container' ||
        !obj.state.requiresOpenToSearch ||
        obj.state.open
      ) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'action_unavailable',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      obj.state.open = true;
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        transferredItems: [],
      };
    }

    if (action === 'close') {
      if (
        obj.type !== 'container' ||
        !obj.state.requiresOpenToSearch ||
        !obj.state.open
      ) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'action_unavailable',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      obj.state.open = false;
      if (this.pauseOnClose && obj.state.searchStatus === 'searching') {
        obj.state.searchStatus = 'paused';
        obj.state.activeSearcherId = null;
      }
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        transferredItems: [],
      };
    }

    if (action === 'search') {
      if (obj.type !== 'container' || !obj.state.searchable) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'action_unavailable',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      if (obj.state.requiresOpenToSearch && !obj.state.open) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'container_closed',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      if (
        obj.state.searchStatus === 'searching' ||
        obj.state.searchStatus === 'completed'
      ) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'action_unavailable',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      obj.state.searchStatus = 'searching';
      obj.state.activeSearcherId = actor.actorId ?? 'player';
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        transferredItems: [],
      };
    }

    if (action === 'pause_search') {
      if (
        obj.type !== 'container' ||
        !obj.state.searchable ||
        obj.state.searchStatus !== 'searching'
      ) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'action_unavailable',
          objectRemoved: false,
          transferredItems: [],
        };
      }
      obj.state.searchStatus = 'paused';
      obj.state.activeSearcherId = null;
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        transferredItems: [],
      };
    }

    // action === 'collect'
    if (obj.type === 'examinable') {
      return {
        ok: false,
        action,
        objectId,
        reason: 'action_unavailable',
        objectRemoved: false,
        transferredItems: [],
      };
    }

    if (obj.type === 'container') {
      if (obj.state.requiresOpenToSearch && !obj.state.open) {
        return {
          ok: false,
          action,
          objectId,
          reason: 'container_closed',
          objectRemoved: false,
          transferredItems: [],
        };
      }

      if (itemInstanceId) {
        const targetIndex = obj.state.contents.findIndex(
          (item) =>
            item.instanceId === itemInstanceId || item.itemId === itemInstanceId
        );
        if (targetIndex < 0) {
          return {
            ok: false,
            action,
            objectId,
            reason: 'item_not_found',
            objectRemoved: false,
            transferredItems: [],
          };
        }
        if (!obj.state.contents[targetIndex].discovered) {
          return {
            ok: false,
            action,
            objectId,
            reason: 'item_undiscovered',
            objectRemoved: false,
            transferredItems: [],
          };
        }
        const attempt = this.attemptCollect(obj, targetIndex);
        if (!attempt.ok) {
          return {
            ok: false,
            action,
            objectId,
            reason: attempt.reason,
            objectRemoved: false,
            transferredItems: [],
          };
        }
        return {
          ok: true,
          action,
          objectId,
          objectRemoved: false,
          transferredItems: [attempt.transfer],
        };
      }

      const firstDiscoveredIdx = obj.state.contents.findIndex(
        (item) => item.discovered
      );
      if (firstDiscoveredIdx < 0) {
        return {
          ok: false,
          action,
          objectId,
          reason:
            obj.state.contents.length > 0
              ? 'item_undiscovered'
              : 'empty_container',
          objectRemoved: false,
          transferredItems: [],
        };
      }

      const attempt = this.attemptCollect(obj, firstDiscoveredIdx);
      if (!attempt.ok) {
        return {
          ok: false,
          action,
          objectId,
          reason: attempt.reason,
          objectRemoved: false,
          transferredItems: [],
        };
      }
      return {
        ok: true,
        action,
        objectId,
        objectRemoved: false,
        transferredItems: [attempt.transfer],
      };
    }

    // obj.type === 'pickup'
    const transfers: InventoryTransferPayload[] = [];
    let lastReason: InteractionFailureReason = 'inventory_full';
    while (obj.state.contents.length > 0) {
      const attempt = this.attemptCollect(obj, 0);
      if (!attempt.ok) {
        lastReason = attempt.reason;
        break;
      }
      transfers.push(attempt.transfer);
    }

    if (transfers.length === 0) {
      return {
        ok: false,
        action,
        objectId,
        reason: lastReason,
        objectRemoved: false,
        transferredItems: [],
      };
    }

    const objectRemoved = obj.state.contents.length === 0;
    if (objectRemoved) {
      obj.state.collected = true;
      this.objects.delete(obj.id);
      if (obj.source !== 'dropped') {
        this.removedIds.add(obj.id);
      }
    }

    return {
      ok: true,
      action,
      objectId,
      objectRemoved,
      transferredItems: transfers,
    };
  }

  /**
   * Puts a stack from the character inventory back into an open container,
   * optionally targeting a specific grid cell inside the container.
   */
  depositItem(
    objectId: string,
    item: ContainerDepositItem,
    quantity: number,
    actor?: InteractionActorContext,
    placementHint?: { x?: number; y?: number; rotated?: boolean }
  ): ContainerDepositOutcome {
    const obj = this.objects.get(objectId);
    if (!obj || obj.state.collected) {
      return {
        ok: false,
        objectId,
        depositedQuantity: 0,
        reason: 'not_found',
      };
    }
    if (obj.type !== 'container') {
      return {
        ok: false,
        objectId,
        depositedQuantity: 0,
        reason: 'action_unavailable',
      };
    }
    if (actor) {
      const dist = Math.hypot(obj.x - actor.x, obj.y - actor.y);
      if (dist > obj.interactionRangePx) {
        return {
          ok: false,
          objectId,
          depositedQuantity: 0,
          reason: 'out_of_range',
        };
      }
    }
    if (obj.state.requiresOpenToSearch && !obj.state.open) {
      return {
        ok: false,
        objectId,
        depositedQuantity: 0,
        reason: 'container_closed',
      };
    }

    const amount = Number.isFinite(quantity) ? Math.floor(quantity) : 0;
    if (
      amount < 1 ||
      !item.itemId ||
      !Number.isFinite(item.unitWeightKg) ||
      item.unitWeightKg < 0
    ) {
      return {
        ok: false,
        objectId,
        depositedQuantity: 0,
        reason: 'invalid_deposit',
      };
    }

    const maxStack = item.stackable
      ? Math.max(1, Math.floor(item.maxStack ?? Number.MAX_SAFE_INTEGER))
      : 1;
    let remaining = amount;

    if (item.stackable) {
      for (const compatible of obj.state.contents) {
        if (remaining <= 0) break;
        if (compatible.itemId !== item.itemId || !compatible.stackable) continue;
        const space = Math.max(0, maxStack - compatible.quantity);
        if (space <= 0) continue;
        const accepted = Math.min(space, remaining);
        compatible.quantity += accepted;
        compatible.discovered = true;
        remaining -= accepted;
      }
      if (remaining <= 0) {
        return { ok: true, objectId, depositedQuantity: amount };
      }
    }

    this.depositSequence += 1;
    const baseId =
      item.preferredInstanceId ??
      `${objectId}__deposit_${this.depositSequence}_${item.itemId}`;
    let chunk = 0;
    while (remaining > 0) {
      const chunkQuantity = item.stackable
        ? Math.min(maxStack, remaining)
        : remaining;
      const preferredId = chunk === 0 ? baseId : `${baseId}~${chunk + 1}`;
      let instanceId = preferredId;
      let suffix = 2;
      while (obj.state.contents.some((entry) => entry.instanceId === instanceId)) {
        instanceId = `${preferredId}~${suffix}`;
        suffix += 1;
      }

      obj.state.contents.push({
        instanceId,
        itemId: item.itemId,
        category: item.category,
        name: { ...item.name },
        description: { ...item.description },
        quantity: chunkQuantity,
        unitWeightKg: item.unitWeightKg,
        stackable: item.stackable,
        ...(chunk === 0 && Number.isInteger(placementHint?.x)
          ? { gridX: placementHint!.x }
          : {}),
        ...(chunk === 0 && Number.isInteger(placementHint?.y)
          ? { gridY: placementHint!.y }
          : {}),
        ...(chunk === 0 && placementHint?.rotated !== undefined
          ? { gridRotated: placementHint.rotated }
          : {}),
        discovered: true,
        revealTimeSec: 0,
      });
      remaining -= chunkQuantity;
      chunk += 1;
    }

    const syncedDims = reconcileContainerContentsGrid(
      obj.state.contents,
      obj.state.containerCols,
      obj.state.containerRows
    );
    obj.state.containerCols = syncedDims.cols;
    obj.state.containerRows = syncedDims.rows;

    return { ok: true, objectId, depositedQuantity: amount };
  }

  /**
   * Spawns a dropped ground pickup at the given world position so discarded
   * inventory items remain physically inspectable, collectible, and saved.
   */
  spawnDroppedPickup(def: {
    id?: string;
    itemDef: InteractiveItemCatalogDef;
    quantity: number;
    x: number;
    y: number;
    angle?: number;
  }): InteractiveObjectDef {
    this.dropSequence += 1;
    const baseId =
      def.id ?? `dropped_${this.dropSequence}_${def.itemDef.id}`;
    let id = baseId;
    let suffix = 2;
    while (this.objects.has(id)) {
      id = `${baseId}~${suffix}`;
      suffix += 1;
    }
    const inst = createItemInstanceFromCatalog(
      def.itemDef,
      def.quantity,
      `${id}_item_0_${def.itemDef.id}`,
      { discovered: true, revealTimeSec: 0 }
    );
    return this.register({
      id,
      type: 'pickup',
      visualKind: def.itemDef.id,
      x: def.x,
      y: def.y,
      angle: def.angle ?? 0,
      interactionRangePx: 84,
      priority: 4,
      label: def.itemDef.name,
      description: def.itemDef.description,
      examineText: def.itemDef.description,
      source: 'dropped',
      contents: [inst],
    });
  }

  /**
   * Focuses search priority onto a specific undiscovered item inside a
   * searchable container (starting or resuming search if appropriate).
   */
  focusSearchItem(
    objectId: string,
    itemInstanceId: string,
    actor?: InteractionActorContext
  ): boolean {
    const obj = this.objects.get(objectId);
    if (!obj || obj.state.collected || !obj.state.searchable) return false;
    const item = obj.state.contents.find(
      (entry) => entry.instanceId === itemInstanceId
    );
    if (!item || item.discovered) return false;
    obj.state.activeSearchInstanceId = item.instanceId;

    if (
      actor &&
      obj.state.open &&
      (obj.state.searchStatus === 'unsearched' ||
        obj.state.searchStatus === 'paused')
    ) {
      const dist = Math.hypot(obj.x - actor.x, obj.y - actor.y);
      if (dist <= obj.interactionRangePx) {
        obj.state.searchStatus = 'searching';
        obj.state.activeSearcherId = actor.actorId ?? 'player';
      }
    }
    return true;
  }

  performPrimaryAction(actor: InteractionActorContext): InteractionOutcome | null {
    const resolved = this.resolveTargetObject(actor);
    if (!resolved) return null;
    const actions = this.getAvailableActions(actor, resolved.object.id);
    const primary = actions.find((a) => a.isPrimary) ?? actions[0];
    if (!primary) return null;
    return this.performAction(actor, resolved.object.id, primary.action);
  }

  /**
   * Interrupts active searches (preserving elapsed progress and discovered items).
   * Designed as an extensible interruption hook for movement, closing, world pause, or external events.
   */
  pauseActiveSearches(
    _reason: SearchInterruptionReason = 'manual',
    objectId?: string
  ): string[] {
    const pausedIds: string[] = [];
    for (const obj of this.objects.values()) {
      if (objectId && obj.id !== objectId) continue;
      if (obj.state.searchable && obj.state.searchStatus === 'searching') {
        obj.state.searchStatus = 'paused';
        obj.state.activeSearcherId = null;
        pausedIds.push(obj.id);
      }
    }
    return pausedIds;
  }

  /**
   * Advances active container searches using the central simulation clock delta.
   * Honors pause state, range checks, deterministic per-item reveal timing, and future search modifiers.
   */
  tickSearch(
    actor: InteractionActorContext,
    dt: number,
    options?: { isPaused?: boolean },
    modifiers?: SearchModifierContext
  ): SearchTickResult {
    const result: SearchTickResult = {
      changed: false,
      statusChanged: false,
      revealedItems: [],
      completedObjectIds: [],
      pausedObjectIds: [],
      activeObjectIds: [],
    };

    if (options?.isPaused || !Number.isFinite(dt) || dt <= 0) {
      return result;
    }

    const speedMultiplier = Math.max(
      0.1,
      modifiers?.searchSpeedMultiplier ?? 1
    );
    const actorId = modifiers?.searcherId ?? actor.actorId ?? 'player';

    for (const obj of this.objects.values()) {
      if (obj.state.collected || !obj.state.searchable) continue;
      if (obj.state.searchStatus !== 'searching') continue;

      if (obj.state.requiresOpenToSearch && !obj.state.open) {
        obj.state.searchStatus = 'paused';
        obj.state.activeSearcherId = null;
        result.pausedObjectIds.push(obj.id);
        result.changed = true;
        result.statusChanged = true;
        continue;
      }

      if (
        this.pauseOnOutOfRange &&
        (obj.state.activeSearcherId ?? 'player') === actorId
      ) {
        const dist = Math.hypot(obj.x - actor.x, obj.y - actor.y);
        if (dist > obj.interactionRangePx) {
          obj.state.searchStatus = 'paused';
          obj.state.activeSearcherId = null;
          result.pausedObjectIds.push(obj.id);
          result.changed = true;
          result.statusChanged = true;
          continue;
        }
      }

      result.activeObjectIds.push(obj.id);

      const stepDelta = dt * speedMultiplier;
      const nextProgress = Math.min(
        obj.state.searchTotalSec,
        obj.state.searchProgressSec + stepDelta
      );
      if (nextProgress !== obj.state.searchProgressSec) {
        obj.state.searchProgressSec = nextProgress;
        result.changed = true;
      }

      // Resolve currently focused undiscovered item (user-selected or first in order)
      const explicitTarget = obj.state.activeSearchInstanceId
        ? obj.state.contents.find(
            (item) =>
              item.instanceId === obj.state.activeSearchInstanceId &&
              !item.discovered &&
              (!item.discoveryConditionTag ||
                modifiers?.unlockedConditionTags?.has(item.discoveryConditionTag))
          )
        : undefined;
      const activeItem =
        explicitTarget ??
        obj.state.contents.find(
          (item) =>
            !item.discovered &&
            (!item.discoveryConditionTag ||
              modifiers?.unlockedConditionTags?.has(item.discoveryConditionTag))
        );

      if (activeItem && !explicitTarget) {
        obj.state.activeSearchInstanceId = activeItem.instanceId;
      }

      if (explicitTarget) {
        // Explicit player-prioritized item accrues progress directly until revealed
        const segDuration = Math.max(
          0.15,
          explicitTarget.itemRevealDurationSec ??
            explicitTarget.searchRevealSec ??
            this.defaultItemRevealSec
        );
        explicitTarget.itemProgressSec =
          (explicitTarget.itemProgressSec ?? 0) + stepDelta;
        if (explicitTarget.itemProgressSec + 1e-6 >= segDuration) {
          explicitTarget.discovered = true;
          obj.state.activeSearchInstanceId = null;
          result.revealedItems.push({
            objectId: obj.id,
            item: toHudItem(explicitTarget),
          });
          result.changed = true;
        }
      } else {
        // Sequential schedule reveals items deterministically by cumulative time
        let prevReveal = 0;
        for (const item of obj.state.contents) {
          if (item.discovered) {
            prevReveal = Math.max(prevReveal, item.revealTimeSec);
            continue;
          }
          if (
            item.discoveryConditionTag &&
            !modifiers?.unlockedConditionTags?.has(item.discoveryConditionTag)
          ) {
            prevReveal = Math.max(prevReveal, item.revealTimeSec);
            continue;
          }
          if (obj.state.searchProgressSec + 1e-6 >= item.revealTimeSec) {
            item.discovered = true;
            item.itemProgressSec =
              item.itemRevealDurationSec ??
              Math.max(0.15, item.revealTimeSec - prevReveal);
            if (obj.state.activeSearchInstanceId === item.instanceId) {
              obj.state.activeSearchInstanceId = null;
            }
            result.revealedItems.push({
              objectId: obj.id,
              item: toHudItem(item),
            });
            result.changed = true;
          } else {
            const span = Math.max(0.15, item.revealTimeSec - prevReveal);
            item.itemRevealDurationSec = span;
            item.itemProgressSec = Math.max(
              item.itemProgressSec ?? 0,
              Math.max(0, obj.state.searchProgressSec - prevReveal)
            );
            break;
          }
          prevReveal = Math.max(prevReveal, item.revealTimeSec);
        }
      }

      if (!obj.state.activeSearchInstanceId) {
        const nextFocus = obj.state.contents.find(
          (item) =>
            !item.discovered &&
            (!item.discoveryConditionTag ||
              modifiers?.unlockedConditionTags?.has(item.discoveryConditionTag))
        );
        obj.state.activeSearchInstanceId = nextFocus?.instanceId ?? null;
      }

      if (obj.state.searchProgressSec + 1e-6 >= obj.state.searchTotalSec) {
        obj.state.searchProgressSec = obj.state.searchTotalSec;
        obj.state.searchStatus = 'completed';
        obj.state.activeSearcherId = null;
        obj.state.activeSearchInstanceId = null;
        for (const item of obj.state.contents) {
          if (
            !item.discovered &&
            (!item.discoveryConditionTag ||
              modifiers?.unlockedConditionTags?.has(item.discoveryConditionTag))
          ) {
            item.discovered = true;
            result.revealedItems.push({
              objectId: obj.id,
              item: toHudItem(item),
            });
          }
        }
        result.completedObjectIds.push(obj.id);
        result.changed = true;
        result.statusChanged = true;
      }
    }

    return result;
  }

  getSnapshot(actor: InteractionActorContext): InteractionHudSnapshot {
    const nearby = this.detectObjectsInRange(actor);
    const target = this.resolveTargetObject(actor);
    if (!target) {
      return {
        target: null,
        nearbyCount: nearby.length,
        nearbyIds: nearby.map((n) => n.object.id),
        pendingTransferCount: this.pendingTransfers.length,
      };
    }

    const actions = this.getAvailableActions(actor, target.object.id);
    const primary = actions.find((a) => a.isPrimary)?.action ?? null;
    const state = target.object.state;
    const discoveredContents = state.contents
      .filter((item) => item.discovered)
      .map(toHudItem);
    const undiscoveredCount = state.contents.length - discoveredContents.length;
    const progressRatio =
      state.searchable && state.searchTotalSec > 0
        ? Math.max(
            0,
            Math.min(1, state.searchProgressSec / state.searchTotalSec)
          )
        : 0;

    const focusedUndiscovered =
      state.contents.find(
        (item) =>
          !item.discovered &&
          item.instanceId === state.activeSearchInstanceId
      ) ?? state.contents.find((item) => !item.discovered);

    const activeSearchInstanceId =
      state.searchable && state.searchStatus !== 'completed'
        ? focusedUndiscovered?.instanceId ?? null
        : null;

    let prevBoundary = 0;
    const containerGridSlots: ContainerGridSlotSnapshot[] = state.contents.map(
      (item) => {
        const gridWidth = Math.max(1, item.gridWidth ?? 1);
        const gridHeight = Math.max(1, item.gridHeight ?? 1);
        const gridX = Math.max(0, item.gridX ?? 0);
        const gridY = Math.max(0, item.gridY ?? 0);
        const gridRotated = Boolean(item.gridRotated);

        if (item.discovered) {
          prevBoundary = Math.max(prevBoundary, item.revealTimeSec);
          return {
            instanceId: item.instanceId,
            discovered: true,
            gridX,
            gridY,
            gridWidth,
            gridHeight,
            gridRotated,
            searchState: 'discovered',
            progressRatio: 1,
            isFocused: false,
            itemId: item.itemId,
            category: item.category,
            name: { ...item.name },
            description: { ...item.description },
            quantity: item.quantity,
            unitWeightKg: item.unitWeightKg,
          };
        }

        const isFocused = item.instanceId === activeSearchInstanceId;
        const span = Math.max(
          0.15,
          item.itemRevealDurationSec ??
            (item.revealTimeSec > prevBoundary
              ? item.revealTimeSec - prevBoundary
              : item.searchRevealSec ?? this.defaultItemRevealSec)
        );
        const elapsedOnItem =
          item.itemProgressSec ??
          Math.max(0, state.searchProgressSec - prevBoundary);
        const slotRatio = Math.max(0, Math.min(1, elapsedOnItem / span));
        prevBoundary = Math.max(prevBoundary, item.revealTimeSec);

        const searchState: Exclude<ContainerSlotSearchState, 'discovered'> =
          isFocused && state.searchStatus === 'searching'
            ? 'searching'
            : state.searchStatus === 'paused'
              ? 'paused'
              : 'queued';

        return {
          instanceId: item.instanceId,
          discovered: false,
          gridX,
          gridY,
          gridWidth,
          gridHeight,
          gridRotated,
          searchState,
          progressRatio: slotRatio,
          isFocused,
        };
      }
    );

    return {
      target: {
        id: target.object.id,
        type: target.object.type,
        visualKind: target.object.visualKind,
        x: target.object.x,
        y: target.object.y,
        distancePx: target.distancePx,
        label: { ...target.object.label },
        description: { ...target.object.description },
        examineText: { ...target.object.examineText },
        open: state.open,
        examined: state.examined,
        searchable: state.searchable,
        requiresOpenToSearch: state.requiresOpenToSearch,
        searchStatus: state.searchStatus,
        searchProgressSec: state.searchProgressSec,
        searchTotalSec: state.searchTotalSec,
        searchProgressRatio: progressRatio,
        activeSearchInstanceId,
        undiscoveredCount,
        containerCols: state.containerCols,
        containerRows: state.containerRows,
        contents: discoveredContents,
        containerGridSlots,
        availableActions: actions.map((a) => a.action),
        primaryAction: primary,
      },
      nearbyCount: nearby.length,
      nearbyIds: nearby.map((n) => n.object.id),
      pendingTransferCount: this.pendingTransfers.length,
    };
  }

  getPendingTransfers(): InventoryTransferPayload[] {
    return this.pendingTransfers.map((entry) => ({
      ...entry,
      name: { ...entry.name },
      description: { ...entry.description },
    }));
  }

  consumePendingTransfers(): InventoryTransferPayload[] {
    const out = this.getPendingTransfers();
    this.pendingTransfers.length = 0;
    return out;
  }

  exportSaveState(): WorldInteractionSaveState {
    const objects: Record<string, InteractiveObjectPersistenceRecord> = {};
    const dynamicObjects: DynamicDroppedObjectRecord[] = [];
    for (const obj of this.objects.values()) {
      if (obj.source === 'dropped' && !obj.state.collected) {
        dynamicObjects.push({
          id: obj.id,
          visualKind: obj.visualKind,
          x: obj.x,
          y: obj.y,
          angle: obj.angle,
          contents: obj.state.contents.map((item) => ({
            instanceId: item.instanceId,
            itemId: item.itemId,
            quantity: item.quantity,
            discovered: item.discovered,
            revealTimeSec: item.revealTimeSec,
          })),
        });
        continue;
      }
      const persistedSearchStatus: SearchStatus =
        obj.state.searchStatus === 'searching'
          ? 'paused'
          : obj.state.searchStatus;
      objects[obj.id] = {
        open: obj.state.open,
        examined: obj.state.examined,
        ...(obj.state.searchable
          ? {
              searchStatus: persistedSearchStatus,
              searchProgressSec:
                Math.round(obj.state.searchProgressSec * 1000) / 1000,
              searchTotalSec:
                Math.round(obj.state.searchTotalSec * 1000) / 1000,
              ...(obj.state.activeSearchInstanceId
                ? { activeSearchInstanceId: obj.state.activeSearchInstanceId }
                : {}),
            }
          : {}),
        contents: obj.state.contents.map((item) => ({
          instanceId: item.instanceId,
          itemId: item.itemId,
          quantity: item.quantity,
          discovered: item.discovered,
          revealTimeSec: item.revealTimeSec,
          ...(item.itemProgressSec !== undefined
            ? { itemProgressSec: Math.round(item.itemProgressSec * 1000) / 1000 }
            : {}),
          ...(item.gridX !== undefined ? { gridX: item.gridX } : {}),
          ...(item.gridY !== undefined ? { gridY: item.gridY } : {}),
          ...(item.gridRotated !== undefined
            ? { gridRotated: item.gridRotated }
            : {}),
        })),
      };
    }
    return {
      removedObjectIds: Array.from(this.removedIds).sort(),
      objects,
      ...(dynamicObjects.length > 0 ? { dynamicObjects } : {}),
    };
  }

  applySaveState(
    saveState: WorldInteractionSaveState | undefined,
    itemsCatalog: Record<string, InteractiveItemCatalogDef>
  ): void {
    if (!saveState) return;
    for (const removedId of saveState.removedObjectIds) {
      this.objects.delete(removedId);
      this.removedIds.add(removedId);
    }
    if (Array.isArray(saveState.dynamicObjects)) {
      for (const dyn of saveState.dynamicObjects) {
        if (!dyn || this.objects.has(dyn.id) || !Array.isArray(dyn.contents)) {
          continue;
        }
        const first = dyn.contents[0];
        const itemDef = first ? itemsCatalog[first.itemId] : undefined;
        if (!itemDef) continue;
        this.spawnDroppedPickup({
          id: dyn.id,
          itemDef,
          quantity: first.quantity,
          x: dyn.x,
          y: dyn.y,
          angle: dyn.angle,
        });
      }
    }
    for (const [id, saved] of Object.entries(saveState.objects)) {
      const target = this.objects.get(id);
      if (!target) continue;
      target.state.open =
        target.type === 'container'
          ? target.state.requiresOpenToSearch
            ? Boolean(saved.open)
            : true
          : false;
      target.state.examined = Boolean(saved.examined);

      const originalScheduleByInstance = new Map(
        target.state.contents.map((item) => [item.instanceId, item.revealTimeSec])
      );

      if (target.state.searchable) {
        const savedStatus = saved.searchStatus;
        if (savedStatus === 'searching' || savedStatus === 'paused') {
          target.state.searchStatus = 'paused';
        } else if (savedStatus === 'completed') {
          target.state.searchStatus = 'completed';
        } else {
          target.state.searchStatus = 'unsearched';
        }
        target.state.activeSearcherId = null;
        if (
          typeof saved.searchTotalSec === 'number' &&
          Number.isFinite(saved.searchTotalSec) &&
          saved.searchTotalSec > 0
        ) {
          target.state.searchTotalSec = saved.searchTotalSec;
        }
        if (
          typeof saved.searchProgressSec === 'number' &&
          Number.isFinite(saved.searchProgressSec) &&
          saved.searchProgressSec >= 0
        ) {
          target.state.searchProgressSec = Math.min(
            target.state.searchTotalSec,
            saved.searchProgressSec
          );
        }
        target.state.activeSearchInstanceId =
          typeof saved.activeSearchInstanceId === 'string'
            ? saved.activeSearchInstanceId
            : null;
      }

      let fallbackRevealCursor = DEFAULT_BASE_INSPECT_SEC;
      target.state.contents = saved.contents
        .map((entry) => {
          const itemDef = itemsCatalog[entry.itemId];
          if (!itemDef) return null;
          const presetReveal = originalScheduleByInstance.get(entry.instanceId);
          fallbackRevealCursor +=
            itemDef.searchRevealSec ?? this.defaultItemRevealSec;
          const revealTimeSec =
            typeof entry.revealTimeSec === 'number' &&
            Number.isFinite(entry.revealTimeSec)
              ? entry.revealTimeSec
              : presetReveal ?? fallbackRevealCursor;
          const discovered = target.state.searchable
            ? typeof entry.discovered === 'boolean'
              ? entry.discovered
              : target.state.searchStatus === 'completed'
            : true;
          const inst = createItemInstanceFromCatalog(
            itemDef,
            entry.quantity,
            entry.instanceId,
            {
              discovered,
              revealTimeSec,
              ...(entry.gridX !== undefined ? { gridX: entry.gridX } : {}),
              ...(entry.gridY !== undefined ? { gridY: entry.gridY } : {}),
              ...(entry.gridRotated !== undefined
                ? { gridRotated: entry.gridRotated }
                : {}),
            }
          );
          if (typeof entry.itemProgressSec === 'number') {
            inst.itemProgressSec = entry.itemProgressSec;
          }
          return inst;
        })
        .filter((item): item is InteractiveItemInstance => item !== null);
      if (target.type === 'container') {
        const syncedDims = reconcileContainerContentsGrid(
          target.state.contents,
          target.state.containerCols,
          target.state.containerRows
        );
        target.state.containerCols = syncedDims.cols;
        target.state.containerRows = syncedDims.rows;
      }
    }
  }

  /**
   * Attempts to move one source item (or part of a stack) into the destination.
   * The optional acceptance resolver is queried first; it may reserve/commit
   * capacity. Refused items stay in the source untouched.
   */
  private attemptCollect(
    source: InteractiveObjectDef,
    index: number
  ):
    | { ok: true; transfer: InventoryTransferPayload }
    | { ok: false; reason: InteractionFailureReason } {
    const item = source.state.contents[index];
    if (!item) {
      return { ok: false, reason: 'item_not_found' };
    }

    const candidate = this.createTransferPayload(
      source,
      item,
      item.quantity,
      item.instanceId
    );
    const decision = this.resolveTransferAcceptance
      ? this.resolveTransferAcceptance(candidate)
      : { acceptedQuantity: item.quantity };
    const accepted = Math.max(
      0,
      Math.min(
        item.quantity,
        Number.isFinite(decision.acceptedQuantity)
          ? Math.floor(decision.acceptedQuantity)
          : 0
      )
    );

    if (accepted <= 0) {
      return {
        ok: false,
        reason:
          decision.reason === 'weight'
            ? 'inventory_too_heavy'
            : 'inventory_full',
      };
    }

    if (accepted >= item.quantity) {
      source.state.contents.splice(index, 1);
      return { ok: true, transfer: this.enqueueTransfer(candidate) };
    }

    // Partial stack transfer: keep the remainder in the source and emit a
    // payload carrying only the accepted units.
    item.quantity -= accepted;
    const partial: InventoryTransferPayload = {
      ...candidate,
      quantity: accepted,
      totalWeightKg:
        Math.round(candidate.unitWeightKg * accepted * 1000) / 1000,
    };
    return { ok: true, transfer: this.enqueueTransfer(partial) };
  }

  private createTransferPayload(
    source: InteractiveObjectDef,
    item: InteractiveItemInstance,
    quantity: number,
    instanceId: string
  ): InventoryTransferPayload {
    this.transferSequence += 1;
    return {
      transferId: `transfer_${this.transferSequence}_${source.id}_${item.itemId}`,
      sourceObjectId: source.id,
      sourceObjectType: source.type,
      itemId: item.itemId,
      instanceId,
      category: item.category,
      name: { ...item.name },
      description: { ...item.description },
      quantity,
      unitWeightKg: item.unitWeightKg,
      totalWeightKg:
        Math.round(item.unitWeightKg * quantity * 1000) / 1000,
      stackable: item.stackable,
      sequence: this.transferSequence,
    };
  }

  private enqueueTransfer(
    payload: InventoryTransferPayload
  ): InventoryTransferPayload {
    const stored: InventoryTransferPayload = {
      ...payload,
      name: { ...payload.name },
      description: { ...payload.description },
    };
    this.pendingTransfers.push(stored);
    return {
      ...stored,
      name: { ...stored.name },
      description: { ...stored.description },
    };
  }
}

function defaultRangeForTemplate(
  template: InteractiveObjectTemplateDef,
  catalog: InteractionsDataCatalog
): number {
  if (template.interactionRangePx !== undefined) {
    return template.interactionRangePx;
  }
  if (template.type === 'pickup') return catalog.defaults.pickupRangePx;
  if (template.type === 'container') return catalog.defaults.containerRangePx;
  return catalog.defaults.examinableRangePx;
}

function buildInitialContentsFromTemplate(
  catalog: InteractionsDataCatalog,
  template: InteractiveObjectTemplateDef,
  objectId: string,
  override?: {
    lootTableId?: string;
    itemId?: string;
    quantity?: number;
  }
): InteractiveItemInstance[] {
  const itemId = override?.itemId ?? template.fixedItemId;
  if (itemId && catalog.items[itemId]) {
    const qty = override?.quantity ?? template.fixedQuantity ?? 1;
    return [
      createItemInstanceFromCatalog(
        catalog.items[itemId],
        qty,
        `${objectId}_item_0_${itemId}`,
        { discovered: !template.searchProfile?.searchable }
      ),
    ];
  }
  const lootTableId = override?.lootTableId ?? template.defaultLootTableId;
  return rollDeterministicLoot(catalog, lootTableId, objectId);
}

function searchConfigFromTemplate(
  template: InteractiveObjectTemplateDef,
  catalog: InteractionsDataCatalog
): Pick<
  RegisterInteractiveObjectInput,
  | 'searchable'
  | 'requiresOpenToSearch'
  | 'searchBaseDurationSec'
  | 'searchPerItemMultiplier'
  | 'emptySearchDurationSec'
  | 'minSearchDurationSec'
> {
  const sp: ObjectTemplateSearchProfileDef | undefined = template.searchProfile;
  if (!sp || !sp.searchable) {
    return { searchable: false };
  }
  return {
    searchable: true,
    requiresOpenToSearch: sp.requiresOpen,
    searchBaseDurationSec: sp.baseDurationSec,
    searchPerItemMultiplier: sp.perItemMultiplier,
    emptySearchDurationSec: sp.emptySearchSec,
    minSearchDurationSec: catalog.defaults.search.minSearchSec,
  };
}

function vehiclePartTemplateId(partType: string): string | null {
  if (partType === 'fus') return 'fuselagem_aviao';
  if (partType === 'wing') return 'asa_aviao';
  return null;
}

export function populateInteractionSystemFromWorld(
  system: InteractionSystem,
  options: {
    zone: ZoneDef;
    interactions: InteractionsDataCatalog;
    fixedMap?: FixedMapData;
    saveState?: WorldInteractionSaveState;
  }
): void {
  const { zone, interactions, fixedMap, saveState } = options;

  if (fixedMap) {
    fixedMap.luggage.forEach((bag, index) => {
      const template = interactions.objectTemplates[bag.type];
      if (!template) return;
      const id = bag.id ?? `${fixedMap.id}_bag_${index}`;
      system.register({
        id,
        templateId: template.id,
        type: template.type,
        visualKind: template.visualKind,
        x: bag.x,
        y: bag.y,
        angle: bag.angle,
        interactionRangePx: defaultRangeForTemplate(template, interactions),
        priority: template.priority ?? 2,
        label: template.label,
        description: template.description,
        examineText: template.examineText,
        source: 'map_luggage',
        initialOpen: template.initialOpen,
        containerCols: template.containerCols,
        containerRows: template.containerRows,
        ...searchConfigFromTemplate(template, interactions),
        contents: buildInitialContentsFromTemplate(interactions, template, id, {
          lootTableId: bag.loot,
        }),
      });
    });

    fixedMap.camp.forEach((element, index) => {
      const template = interactions.objectTemplates[element.type];
      if (!template) return;
      const id = element.id ?? `${fixedMap.id}_camp_${index}_${element.type}`;
      system.register({
        id,
        templateId: template.id,
        type: template.type,
        visualKind: template.visualKind,
        x: element.x,
        y: element.y,
        angle: 0,
        interactionRangePx: defaultRangeForTemplate(template, interactions),
        priority: template.priority ?? 1,
        label: template.label,
        description: template.description,
        examineText: template.examineText,
        source: 'map_camp',
        initialOpen: template.initialOpen,
        containerCols: template.containerCols,
        containerRows: template.containerRows,
        ...searchConfigFromTemplate(template, interactions),
        contents: buildInitialContentsFromTemplate(interactions, template, id),
      });
    });

    fixedMap.vehicleParts.forEach((part, index) => {
      const templateId = vehiclePartTemplateId(part.type);
      if (!templateId) return;
      const template = interactions.objectTemplates[templateId];
      if (!template) return;
      const id = `${fixedMap.id}_part_${index}_${part.type}`;
      system.register({
        id,
        templateId: template.id,
        type: template.type,
        visualKind: template.visualKind,
        x: part.x,
        y: part.y,
        angle: part.angle,
        interactionRangePx: defaultRangeForTemplate(template, interactions),
        priority: template.priority ?? 3,
        label: template.label,
        description: template.description,
        examineText: template.examineText,
        source: 'map_vehicle',
        initialOpen: template.initialOpen,
        containerCols: template.containerCols,
        containerRows: template.containerRows,
        ...searchConfigFromTemplate(template, interactions),
        contents: buildInitialContentsFromTemplate(interactions, template, id),
      });
    });
  }

  for (const obstacle of zone.obstacles) {
    if (obstacle.id === 'supply_crate_east') {
      const template = interactions.objectTemplates.supply_crate;
      if (!template) continue;
      const cx =
        obstacle.kind === 'rect'
          ? obstacle.x + obstacle.width / 2
          : obstacle.x;
      const cy =
        obstacle.kind === 'rect'
          ? obstacle.y + obstacle.height / 2
          : obstacle.y;
      system.register({
        id: obstacle.id,
        templateId: template.id,
        type: template.type,
        visualKind: template.visualKind,
        x: cx,
        y: cy,
        angle: 0,
        interactionRangePx: defaultRangeForTemplate(template, interactions),
        priority: template.priority ?? 3,
        label: obstacle.label,
        description: template.description,
        examineText: template.examineText,
        source: 'zone_obstacle',
        initialOpen: template.initialOpen,
        containerCols: template.containerCols,
        containerRows: template.containerRows,
        ...searchConfigFromTemplate(template, interactions),
        contents: buildInitialContentsFromTemplate(
          interactions,
          template,
          obstacle.id
        ),
      });
    }
  }

  const extras = interactions.extraWorldObjects[zone.id] ?? [];
  for (const extra of extras) {
    const template = interactions.objectTemplates[extra.templateId];
    if (!template) continue;
    system.register({
      id: extra.id,
      templateId: template.id,
      type: template.type,
      visualKind: template.visualKind,
      x: extra.x,
      y: extra.y,
      angle: extra.angle ?? 0,
      interactionRangePx: defaultRangeForTemplate(template, interactions),
      priority: template.priority ?? (template.type === 'pickup' ? 4 : 2),
      label: template.label,
      description: template.description,
      examineText: template.examineText,
      source: 'extra',
      initialOpen: template.initialOpen,
      containerCols: template.containerCols,
      containerRows: template.containerRows,
      ...searchConfigFromTemplate(template, interactions),
      contents: buildInitialContentsFromTemplate(
        interactions,
        template,
        extra.id,
        {
          lootTableId: extra.lootTableId,
          itemId: extra.itemId,
          quantity: extra.quantity,
        }
      ),
    });
  }

  system.applySaveState(saveState, interactions.items);
}
