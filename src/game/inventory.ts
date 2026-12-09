import {
  EQUIPMENT_SLOT_IDS,
  type EquipmentSlotId,
  type InteractiveItemCatalogDef,
  type InteractiveItemCategory,
  type InventoryDataCatalog,
  type ItemCompartmentDef,
  type LocalizedText,
} from './dataValidator';
import {
  checkPlacement,
  compactBoard,
  createEmptyBoard,
  findFirstFit,
  getPlacementAtWithItems,
  sortAndPackBoard,
  type GridBoard,
  type GridItemShape,
  type GridPlacement,
} from './gridInventory';
import type { InventoryTransferPayload } from './interaction';

/**
 * Pure character-inventory domain model.
 *
 * Owns carried item records, dynamic compartments provided by equipped gear
 * (backpack + garments), exact spatial placements, stacking/splitting, sorting/
 * compacting, equipment swapping, and serialization.
 */

export interface InventoryLimits {
  maxSlots: number;
  maxWeightKg: number;
  defaultStackLimit: number;
  startingEquipped?: Partial<Record<EquipmentSlotId, string>>;
}

export interface InventoryItemRecord {
  instanceId: string;
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  quantity: number;
  unitWeightKg: number;
  stackable: boolean;
  maxStack: number;
  gridWidth: number;
  gridHeight: number;
  equipSlot?: EquipmentSlotId;
  hasCompartments: boolean;
}

export interface InventoryHudItemSnapshot extends InventoryItemRecord {
  totalWeightKg: number;
}

export interface InventoryPlacementRecord {
  compartmentId: string;
  x: number;
  y: number;
  rotated: boolean;
}

export interface InventoryCompartmentSnapshot {
  id: string;
  label: LocalizedText;
  ownerSlot?: EquipmentSlotId;
  gearItemId?: string;
  cols: number;
  rows: number;
  allowedCategories?: InteractiveItemCategory[];
  board: GridBoard;
}

export interface InventoryEquippedSlotSnapshot {
  slot: EquipmentSlotId;
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  weightKg: number;
  gridWidth: number;
  gridHeight: number;
  compartments: ItemCompartmentDef[];
}

export interface InventoryHudSnapshot {
  usedSlots: number;
  maxSlots: number;
  freeSlots: number;
  currentWeightKg: number;
  maxWeightKg: number;
  items: InventoryHudItemSnapshot[];
  equipped: Partial<Record<EquipmentSlotId, InventoryEquippedSlotSnapshot>>;
  inHand: InventoryHudItemSnapshot | null;
  compartments: InventoryCompartmentSnapshot[];
  placements: Record<string, InventoryPlacementRecord>;
}

export type InventoryRefusalReason = 'slots' | 'weight' | 'invalid';

export type InventoryMutationReason =
  | 'not_found'
  | 'invalid_compartment'
  | 'incompatible_category'
  | 'out_of_bounds'
  | 'occupied'
  | 'weight'
  | 'slots'
  | 'not_equippable'
  | 'slot_mismatch'
  | 'compartment_not_empty'
  | 'invalid_quantity';

export type InventoryMutationResult =
  | { ok: true; merged?: boolean; createdInstanceId?: string }
  | { ok: false; reason: InventoryMutationReason };

export interface InventoryAcceptance {
  acceptedQuantity: number;
  reason?: InventoryRefusalReason;
}

export interface InventorySaveItemRecord {
  instanceId: string;
  itemId: string;
  quantity: number;
  compartmentId?: string;
  x?: number;
  y?: number;
  rotated?: boolean;
}

/**
 * Persisted shape. Keeps backward compatibility with saves written before
 * equipment or explicit compartment coordinates existed.
 */
export interface InventorySaveState {
  maxSlots?: number;
  maxWeightKg?: number;
  defaultStackLimit?: number;
  equipped?: Partial<Record<EquipmentSlotId, string>>;
  inHand?: InventorySaveItemRecord;
  items: InventorySaveItemRecord[];
}

export interface CharacterInventoryOptions {
  limits: InventoryDataCatalog;
  items: Record<string, InteractiveItemCatalogDef>;
  saveState?: InventorySaveState;
}

interface CompartmentDescriptor {
  id: string;
  label: LocalizedText;
  ownerSlot?: EquipmentSlotId;
  gearItemId?: string;
  cols: number;
  rows: number;
  allowedCategories?: InteractiveItemCategory[];
}

const WEIGHT_EPSILON = 1e-9;

const GARMENT_COMPARTMENT_ORDER: readonly EquipmentSlotId[] = [
  'torso',
  'legs',
  'head',
  'glasses',
  'scarf',
  'hands',
  'feet',
];

const DEFAULT_IMPLICIT_COMPARTMENT_LABEL: LocalizedText = {
  'pt-BR': 'Compartimento',
  en: 'Compartment',
};

function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function positiveInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value > 0
  );
}

function nonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  );
}

function positiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function inventoryLimitsFromCatalog(
  catalog: InventoryDataCatalog
): InventoryLimits {
  return {
    maxSlots: Math.max(1, Math.floor(catalog.maxSlots)),
    maxWeightKg: Math.max(0.001, catalog.maxWeightKg),
    defaultStackLimit: Math.max(1, Math.floor(catalog.defaultStackLimit)),
    ...(catalog.startingEquipped
      ? { startingEquipped: { ...catalog.startingEquipped } }
      : {}),
  };
}

export function sanitizeInventorySaveState(
  raw: unknown
): InventorySaveState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;

  const items: InventorySaveItemRecord[] = [];
  const seenInstanceIds = new Set<string>();
  if (Array.isArray(candidate.items)) {
    for (const entry of candidate.items) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as Record<string, unknown>;
      if (
        typeof record.instanceId !== 'string' ||
        record.instanceId.trim().length === 0 ||
        typeof record.itemId !== 'string' ||
        record.itemId.trim().length === 0 ||
        typeof record.quantity !== 'number' ||
        !Number.isFinite(record.quantity) ||
        record.quantity < 1
      ) {
        continue;
      }
      if (seenInstanceIds.has(record.instanceId)) continue;
      seenInstanceIds.add(record.instanceId);

      const cleanItem: InventorySaveItemRecord = {
        instanceId: record.instanceId,
        itemId: record.itemId,
        quantity: Math.floor(record.quantity),
      };
      if (
        typeof record.compartmentId === 'string' &&
        record.compartmentId.trim().length > 0
      ) {
        cleanItem.compartmentId = record.compartmentId;
      }
      if (nonNegativeInteger(record.x)) {
        cleanItem.x = record.x;
      }
      if (nonNegativeInteger(record.y)) {
        cleanItem.y = record.y;
      }
      if (typeof record.rotated === 'boolean') {
        cleanItem.rotated = record.rotated;
      }
      items.push(cleanItem);
    }
  }

  let equipped: Partial<Record<EquipmentSlotId, string>> | undefined;
  if (
    candidate.equipped &&
    typeof candidate.equipped === 'object' &&
    !Array.isArray(candidate.equipped)
  ) {
    const rawEq = candidate.equipped as Record<string, unknown>;
    const sanitizedEq: Partial<Record<EquipmentSlotId, string>> = {};
    for (const slot of EQUIPMENT_SLOT_IDS) {
      const val = rawEq[slot];
      if (typeof val === 'string' && val.trim().length > 0) {
        sanitizedEq[slot] = val;
      }
    }
    equipped = sanitizedEq;
  }

  const state: InventorySaveState = { items };
  if (positiveInteger(candidate.maxSlots)) state.maxSlots = candidate.maxSlots;
  if (positiveNumber(candidate.maxWeightKg)) {
    state.maxWeightKg = candidate.maxWeightKg;
  }
  if (positiveInteger(candidate.defaultStackLimit)) {
    state.defaultStackLimit = candidate.defaultStackLimit;
  }
  if (equipped !== undefined) {
    state.equipped = equipped;
  }
  if (
    candidate.inHand &&
    typeof candidate.inHand === 'object' &&
    !Array.isArray(candidate.inHand)
  ) {
    const rawHand = candidate.inHand as Record<string, unknown>;
    if (
      typeof rawHand.instanceId === 'string' &&
      rawHand.instanceId.trim().length > 0 &&
      typeof rawHand.itemId === 'string' &&
      rawHand.itemId.trim().length > 0 &&
      typeof rawHand.quantity === 'number' &&
      Number.isFinite(rawHand.quantity) &&
      rawHand.quantity >= 1
    ) {
      state.inHand = {
        instanceId: rawHand.instanceId,
        itemId: rawHand.itemId,
        quantity: Math.floor(rawHand.quantity),
      };
    }
  }
  return state;
}

export function cloneInventorySaveState(
  state: InventorySaveState | undefined
): InventorySaveState | undefined {
  if (!state) return undefined;
  return {
    ...(state.maxSlots !== undefined ? { maxSlots: state.maxSlots } : {}),
    ...(state.maxWeightKg !== undefined
      ? { maxWeightKg: state.maxWeightKg }
      : {}),
    ...(state.defaultStackLimit !== undefined
      ? { defaultStackLimit: state.defaultStackLimit }
      : {}),
    ...(state.equipped !== undefined
      ? { equipped: { ...state.equipped } }
      : {}),
    ...(state.inHand ? { inHand: { ...state.inHand } } : {}),
    items: state.items.map((entry) => ({ ...entry })),
  };
}

export class CharacterInventory {
  private readonly itemsCatalog: Record<string, InteractiveItemCatalogDef>;
  private limits: InventoryLimits;
  private readonly hasConfiguredGearSystem: boolean;
  private readonly entries = new Map<string, InventoryItemRecord>();
  private readonly placements = new Map<string, InventoryPlacementRecord>();
  private readonly equipped = new Map<EquipmentSlotId, InteractiveItemCatalogDef>();
  private inHand: InventoryItemRecord | null = null;
  /** Prevents duplicated transfer events from adding items twice. */
  private readonly processedTransferIds = new Set<string>();

  constructor(options: CharacterInventoryOptions) {
    this.itemsCatalog = options.items;
    this.limits = inventoryLimitsFromCatalog(options.limits);
    this.hasConfiguredGearSystem = Boolean(
      options.limits.startingEquipped || options.saveState?.equipped
    );
    if (options.saveState) {
      this.applySaveState(options.saveState);
    } else {
      this.applyDefaultStartingEquipped();
    }
  }

  private applyDefaultStartingEquipped(): void {
    this.equipped.clear();
    const starting = this.limits.startingEquipped;
    if (!starting) return;
    for (const slot of EQUIPMENT_SLOT_IDS) {
      const itemId = starting[slot];
      if (!itemId) continue;
      const def = this.itemsCatalog[itemId];
      if (!def || def.equipSlot !== slot) continue;
      this.equipped.set(slot, def);
    }
  }

  private getActiveCompartmentDescriptors(
    overrideEquipped?: Map<EquipmentSlotId, InteractiveItemCatalogDef>
  ): CompartmentDescriptor[] {
    const eqMap = overrideEquipped ?? this.equipped;
    const descriptors: CompartmentDescriptor[] = [];

    const backpack = eqMap.get('backpack');
    if (backpack?.compartments) {
      for (const comp of backpack.compartments) {
        descriptors.push({
          id: `backpack:${comp.id}`,
          label: { ...comp.label },
          ownerSlot: 'backpack',
          gearItemId: backpack.id,
          cols: comp.cols,
          rows: comp.rows,
          ...(comp.allowedCategories
            ? { allowedCategories: [...comp.allowedCategories] }
            : {}),
        });
      }
    }

    for (const slot of GARMENT_COMPARTMENT_ORDER) {
      const gear = eqMap.get(slot);
      if (!gear?.compartments) continue;
      for (const comp of gear.compartments) {
        descriptors.push({
          id: `${slot}:${comp.id}`,
          label: { ...comp.label },
          ownerSlot: slot,
          gearItemId: gear.id,
          cols: comp.cols,
          rows: comp.rows,
          ...(comp.allowedCategories
            ? { allowedCategories: [...comp.allowedCategories] }
            : {}),
        });
      }
    }

    // Legacy / standalone unit tests without startingEquipped use one implicit grid.
    if (
      descriptors.length === 0 &&
      !this.hasConfiguredGearSystem &&
      eqMap.size === 0
    ) {
      descriptors.push({
        id: 'default',
        label: { ...DEFAULT_IMPLICIT_COMPARTMENT_LABEL },
        cols: Math.max(6, this.limits.maxSlots),
        rows: 5,
      });
    }

    return descriptors;
  }

  private effectiveMaxSlots(): number {
    if (!this.hasConfiguredGearSystem) {
      return this.limits.maxSlots;
    }
    const backpack = this.equipped.get('backpack');
    let backpackCapacityBonus = 0;
    if (backpack?.compartments) {
      for (const comp of backpack.compartments) {
        backpackCapacityBonus += comp.cols * comp.rows;
      }
    }
    return this.limits.maxSlots + backpackCapacityBonus;
  }

  private buildBoardForCompartment(
    comp: CompartmentDescriptor,
    excludeInstanceId?: string
  ): { board: GridBoard; items: GridItemShape[] } {
    const compItems: GridItemShape[] = [];
    const compPlacements: GridPlacement[] = [];

    for (const entry of this.entries.values()) {
      if (entry.instanceId === excludeInstanceId) continue;
      const pos = this.placements.get(entry.instanceId);
      if (!pos || pos.compartmentId !== comp.id) continue;
      compItems.push({
        uid: entry.instanceId,
        width: entry.gridWidth,
        height: entry.gridHeight,
      });
      compPlacements.push({
        uid: entry.instanceId,
        x: pos.x,
        y: pos.y,
        rotated: pos.rotated,
      });
    }

    return {
      board: { cols: comp.cols, rows: comp.rows, placements: compPlacements },
      items: compItems,
    };
  }

  private canCompartmentHoldCategory(
    comp: CompartmentDescriptor,
    category: InteractiveItemCategory
  ): boolean {
    if (!comp.allowedCategories || comp.allowedCategories.length === 0) {
      return true;
    }
    return comp.allowedCategories.includes(category);
  }

  private findFirstFitInCompartments(
    category: InteractiveItemCategory,
    width: number,
    height: number,
    instanceId = '__probe__',
    excludeInstanceId?: string,
    preferredCompartmentId?: string,
    descriptorsOverride?: CompartmentDescriptor[]
  ): InventoryPlacementRecord | null {
    const descriptors =
      descriptorsOverride ?? this.getActiveCompartmentDescriptors();
    const ordered = preferredCompartmentId
      ? [
          ...descriptors.filter((d) => d.id === preferredCompartmentId),
          ...descriptors.filter((d) => d.id !== preferredCompartmentId),
        ]
      : descriptors;

    for (const comp of ordered) {
      if (!this.canCompartmentHoldCategory(comp, category)) continue;
      const { board, items } = this.buildBoardForCompartment(
        comp,
        excludeInstanceId
      );
      const probeItems: GridItemShape[] = [
        ...items,
        { uid: instanceId, width, height },
      ];
      const fit =
        findFirstFit(board, probeItems, instanceId, false, excludeInstanceId) ??
        (width !== height
          ? findFirstFit(board, probeItems, instanceId, true, excludeInstanceId)
          : null);
      if (fit) {
        return {
          compartmentId: comp.id,
          x: fit.x,
          y: fit.y,
          rotated: fit.rotated,
        };
      }
    }
    return null;
  }

  private countAvailablePhysicalSlotsForUnits(
    itemId: string,
    category: InteractiveItemCategory,
    width: number,
    height: number,
    unitsNeeded: number,
    stackable: boolean,
    stackLimit: number
  ): number {
    if (unitsNeeded <= 0) return 0;
    const descriptors = this.getActiveCompartmentDescriptors();
    let remaining = unitsNeeded;
    let storable = 0;

    // Simulate greedy grid packing per item footprint without mutating live placements.
    const virtualBoards = new Map<
      string,
      { board: GridBoard; items: GridItemShape[] }
    >();
    for (const comp of descriptors) {
      virtualBoards.set(comp.id, this.buildBoardForCompartment(comp));
    }

    let probeCounter = 0;
    while (remaining > 0) {
      probeCounter += 1;
      const probeUid = `__cap_${itemId}_${probeCounter}`;
      let placed = false;
      for (const comp of descriptors) {
        if (!this.canCompartmentHoldCategory(comp, category)) continue;
        const bundle = virtualBoards.get(comp.id)!;
        const nextItems: GridItemShape[] = [
          ...bundle.items,
          { uid: probeUid, width, height },
        ];
        const fit =
          findFirstFit(bundle.board, nextItems, probeUid, false) ??
          (width !== height
            ? findFirstFit(bundle.board, nextItems, probeUid, true)
            : null);
        if (fit) {
          bundle.items = nextItems;
          bundle.board = {
            ...bundle.board,
            placements: [
              ...bundle.board.placements,
              { uid: probeUid, x: fit.x, y: fit.y, rotated: fit.rotated },
            ],
          };
          const chunk = stackable ? Math.min(stackLimit, remaining) : 1;
          storable += chunk;
          remaining -= chunk;
          placed = true;
          break;
        }
      }
      if (!placed) break;
    }

    return storable;
  }

  getLimits(): InventoryLimits {
    return { ...this.limits };
  }

  getUsedSlots(): number {
    return this.entries.size;
  }

  getTotalWeightKg(): number {
    let total = 0;
    for (const gear of this.equipped.values()) {
      total += gear.weightKg;
    }
    if (this.inHand) {
      total += this.inHand.unitWeightKg * this.inHand.quantity;
    }
    for (const entry of this.entries.values()) {
      total += entry.unitWeightKg * entry.quantity;
    }
    return roundKg(total);
  }

  getInHand(): InventoryHudItemSnapshot | null {
    if (!this.inHand) return null;
    return {
      ...this.inHand,
      name: { ...this.inHand.name },
      description: { ...this.inHand.description },
      totalWeightKg: roundKg(this.inHand.unitWeightKg * this.inHand.quantity),
    };
  }

  getItem(instanceId: string): InventoryItemRecord | undefined {
    const entry = this.entries.get(instanceId);
    return entry
      ? { ...entry, name: { ...entry.name }, description: { ...entry.description } }
      : undefined;
  }

  getItems(): InventoryItemRecord[] {
    return Array.from(this.entries.values(), (entry) => ({
      ...entry,
      name: { ...entry.name },
      description: { ...entry.description },
    }));
  }

  getPlacement(instanceId: string): InventoryPlacementRecord | undefined {
    const pos = this.placements.get(instanceId);
    return pos ? { ...pos } : undefined;
  }

  getSnapshot(): InventoryHudSnapshot {
    const items = Array.from(this.entries.values(), (entry) => ({
      ...entry,
      name: { ...entry.name },
      description: { ...entry.description },
      totalWeightKg: roundKg(entry.unitWeightKg * entry.quantity),
    }));
    const currentWeightKg = this.getTotalWeightKg();
    const maxSlots = this.effectiveMaxSlots();

    const equipped: Partial<
      Record<EquipmentSlotId, InventoryEquippedSlotSnapshot>
    > = {};
    for (const [slot, def] of this.equipped.entries()) {
      equipped[slot] = {
        slot,
        itemId: def.id,
        category: def.category,
        name: { ...def.name },
        description: { ...def.description },
        weightKg: def.weightKg,
        gridWidth: Math.max(1, def.gridWidth ?? 1),
        gridHeight: Math.max(1, def.gridHeight ?? 1),
        compartments: (def.compartments ?? []).map((comp) => ({
          ...comp,
          label: { ...comp.label },
          ...(comp.allowedCategories
            ? { allowedCategories: [...comp.allowedCategories] }
            : {}),
        })),
      };
    }

    const compartments: InventoryCompartmentSnapshot[] =
      this.getActiveCompartmentDescriptors().map((desc) => {
        const { board } = this.buildBoardForCompartment(desc);
        return {
          id: desc.id,
          label: { ...desc.label },
          ...(desc.ownerSlot ? { ownerSlot: desc.ownerSlot } : {}),
          ...(desc.gearItemId ? { gearItemId: desc.gearItemId } : {}),
          cols: desc.cols,
          rows: desc.rows,
          ...(desc.allowedCategories
            ? { allowedCategories: [...desc.allowedCategories] }
            : {}),
          board,
        };
      });

    const placements: Record<string, InventoryPlacementRecord> = {};
    for (const [uid, pos] of this.placements.entries()) {
      placements[uid] = { ...pos };
    }

    return {
      usedSlots: items.length,
      maxSlots,
      freeSlots: Math.max(0, maxSlots - items.length),
      currentWeightKg,
      maxWeightKg: this.limits.maxWeightKg,
      items,
      equipped,
      inHand: this.getInHand(),
      compartments,
      placements,
    };
  }

  private stackLimitFor(itemId: string): number {
    const def = this.itemsCatalog[itemId];
    const raw = def?.maxStack ?? this.limits.defaultStackLimit;
    return Math.max(1, Math.floor(raw));
  }

  private dimensionsFor(itemId: string): { width: number; height: number } {
    const def = this.itemsCatalog[itemId];
    return {
      width: Math.max(1, Math.floor(def?.gridWidth ?? 1)),
      height: Math.max(1, Math.floor(def?.gridHeight ?? 1)),
    };
  }

  private isDuplicateTransfer(payload: InventoryTransferPayload): boolean {
    if (payload.transferId.length > 0) {
      return this.processedTransferIds.has(payload.transferId);
    }
    return this.entries.has(payload.instanceId);
  }

  /**
   * Pure capacity query used by the interaction layer before removing an item
   * from its source container.
   */
  canAccept(
    payload: InventoryTransferPayload,
    placementHint?: InventoryPlacementRecord
  ): InventoryAcceptance {
    const requested = Number.isFinite(payload.quantity)
      ? Math.floor(payload.quantity)
      : 0;
    if (
      !payload.itemId ||
      !Number.isFinite(payload.unitWeightKg) ||
      payload.unitWeightKg < 0 ||
      requested < 1
    ) {
      return { acceptedQuantity: 0, reason: 'invalid' };
    }

    if (this.isDuplicateTransfer(payload)) {
      return { acceptedQuantity: requested };
    }

    const remainingWeight = this.limits.maxWeightKg - this.getTotalWeightKg();
    if (placementHint?.compartmentId === 'in_hand') {
      const weightCapacity =
        payload.unitWeightKg > 0
          ? Math.floor((remainingWeight + WEIGHT_EPSILON) / payload.unitWeightKg)
          : requested;
      if (weightCapacity < 1) {
        return { acceptedQuantity: 0, reason: 'weight' };
      }
      if (!this.inHand) {
        const accepted = payload.stackable
          ? Math.min(requested, this.stackLimitFor(payload.itemId), weightCapacity)
          : Math.min(requested, 1, weightCapacity);
        return accepted > 0
          ? { acceptedQuantity: accepted }
          : { acceptedQuantity: 0, reason: 'weight' };
      }
      if (
        payload.stackable &&
        this.inHand.itemId === payload.itemId &&
        this.inHand.stackable &&
        this.inHand.quantity < this.inHand.maxStack
      ) {
        const room = this.inHand.maxStack - this.inHand.quantity;
        const accepted = Math.min(requested, room, weightCapacity);
        return accepted > 0
          ? { acceptedQuantity: accepted }
          : { acceptedQuantity: 0, reason: 'slots' };
      }
      // If hand holds another item, allow swap if current hand item fits in compartments.
      const prev = this.inHand;
      const canStowPrev =
        this.entries.size < this.effectiveMaxSlots() &&
        Boolean(
          this.findFirstFitInCompartments(
            prev.category,
            prev.gridWidth,
            prev.gridHeight,
            prev.instanceId
          )
        );
      if (canStowPrev) {
        const accepted = payload.stackable
          ? Math.min(requested, this.stackLimitFor(payload.itemId), weightCapacity)
          : Math.min(requested, 1, weightCapacity);
        return accepted > 0
          ? { acceptedQuantity: accepted }
          : { acceptedQuantity: 0, reason: 'weight' };
      }
      return { acceptedQuantity: 0, reason: 'slots' };
    }

    const maxSlots = this.effectiveMaxSlots();
    const freeSlots = Math.max(0, maxSlots - this.entries.size);
    const { width, height } = this.dimensionsFor(payload.itemId);

    if (payload.stackable) {
      const stackLimit = this.stackLimitFor(payload.itemId);
      let existingStackRoom = 0;
      for (const entry of this.entries.values()) {
        if (entry.itemId === payload.itemId && entry.stackable) {
          existingStackRoom += Math.max(0, entry.maxStack - entry.quantity);
        }
      }

      const maxNewUnitsFromSlots = freeSlots * stackLimit;
      const unitsNeedingNewSlots = Math.max(
        0,
        Math.min(requested - existingStackRoom, maxNewUnitsFromSlots)
      );
      const physicalNewUnits = this.countAvailablePhysicalSlotsForUnits(
        payload.itemId,
        payload.category,
        width,
        height,
        unitsNeedingNewSlots,
        true,
        stackLimit
      );
      const slotCapacity = Math.min(requested, existingStackRoom + physicalNewUnits);

      const weightCapacity =
        payload.unitWeightKg > 0
          ? Math.floor((remainingWeight + WEIGHT_EPSILON) / payload.unitWeightKg)
          : requested;
      const accepted = Math.max(
        0,
        Math.min(requested, slotCapacity, weightCapacity)
      );
      if (accepted > 0) return { acceptedQuantity: accepted };
      return {
        acceptedQuantity: 0,
        reason: slotCapacity <= 0 ? 'slots' : 'weight',
      };
    }

    const def = this.itemsCatalog[payload.itemId];
    const canDirectEquip = Boolean(
      this.hasConfiguredGearSystem &&
        def?.equipSlot &&
        !this.equipped.has(def.equipSlot)
    );

    if (freeSlots <= 0) {
      if (canDirectEquip) {
        const totalWeight = payload.unitWeightKg * requested;
        if (totalWeight > remainingWeight + WEIGHT_EPSILON) {
          return { acceptedQuantity: 0, reason: 'weight' };
        }
        return { acceptedQuantity: requested };
      }
      return { acceptedQuantity: 0, reason: 'slots' };
    }
    const fit = this.findFirstFitInCompartments(
      payload.category,
      width,
      height
    );
    if (!fit) {
      if (canDirectEquip) {
        const totalWeight = payload.unitWeightKg * requested;
        if (totalWeight > remainingWeight + WEIGHT_EPSILON) {
          return { acceptedQuantity: 0, reason: 'weight' };
        }
        return { acceptedQuantity: requested };
      }
      return { acceptedQuantity: 0, reason: 'slots' };
    }
    const totalWeight = payload.unitWeightKg * requested;
    if (totalWeight > remainingWeight + WEIGHT_EPSILON) {
      return { acceptedQuantity: 0, reason: 'weight' };
    }
    return { acceptedQuantity: requested };
  }

  /**
   * Commits a transfer. Places items automatically into the first fitting
   * compartment (or an optional explicit compartment/coords when valid).
   */
  addTransfer(
    payload: InventoryTransferPayload,
    placementHint?: InventoryPlacementRecord
  ): InventoryAcceptance {
    const decision = this.canAccept(payload, placementHint);
    if (decision.acceptedQuantity <= 0) return decision;
    if (this.isDuplicateTransfer(payload)) {
      if (payload.transferId.length > 0) {
        this.processedTransferIds.add(payload.transferId);
      }
      return decision;
    }

    const accepted = Math.min(
      Math.floor(payload.quantity),
      decision.acceptedQuantity
    );
    const def = this.itemsCatalog[payload.itemId];
    const stackable = Boolean(def?.stackable ?? payload.stackable);
    const stackLimit = this.stackLimitFor(payload.itemId);
    const { width, height } = this.dimensionsFor(payload.itemId);
    const name = { ...payload.name };
    const description = { ...payload.description };

    if (placementHint?.compartmentId === 'in_hand') {
      if (
        this.inHand &&
        stackable &&
        this.inHand.itemId === payload.itemId &&
        this.inHand.stackable &&
        this.inHand.quantity < this.inHand.maxStack
      ) {
        const room = this.inHand.maxStack - this.inHand.quantity;
        const added = Math.min(room, accepted);
        this.inHand.quantity += added;
      } else {
        if (this.inHand) {
          const prev = this.inHand;
          const prevFit = this.findFirstFitInCompartments(
            prev.category,
            prev.gridWidth,
            prev.gridHeight,
            prev.instanceId
          );
          if (prevFit) {
            this.entries.set(prev.instanceId, prev);
            this.placements.set(prev.instanceId, prevFit);
            this.inHand = null;
          }
        }
        if (!this.inHand) {
          const instanceId = this.uniqueInstanceId(payload.instanceId);
          this.inHand = {
            instanceId,
            itemId: payload.itemId,
            category: payload.category,
            name,
            description,
            quantity: accepted,
            unitWeightKg: payload.unitWeightKg,
            stackable,
            maxStack: stackable ? stackLimit : 1,
            gridWidth: width,
            gridHeight: height,
            ...(def?.equipSlot ? { equipSlot: def.equipSlot } : {}),
            hasCompartments: Boolean(
              def?.compartments && def.compartments.length > 0
            ),
          };
        }
      }
      if (payload.transferId.length > 0) {
        this.processedTransferIds.add(payload.transferId);
      }
      return { acceptedQuantity: accepted };
    }

    const placeRecord = (
      record: InventoryItemRecord,
      preferredHint?: InventoryPlacementRecord
    ): boolean => {
      if (preferredHint) {
        const comp = this.getActiveCompartmentDescriptors().find(
          (c) => c.id === preferredHint.compartmentId
        );
        if (comp && this.canCompartmentHoldCategory(comp, record.category)) {
          const { board, items } = this.buildBoardForCompartment(comp);
          const check = checkPlacement(
            board,
            [
              ...items,
              {
                uid: record.instanceId,
                width: record.gridWidth,
                height: record.gridHeight,
              },
            ],
            record.instanceId,
            preferredHint.x,
            preferredHint.y,
            preferredHint.rotated
          );
          if (check.ok) {
            this.entries.set(record.instanceId, record);
            this.placements.set(record.instanceId, { ...preferredHint });
            return true;
          }
        }
      }
      const fit = this.findFirstFitInCompartments(
        record.category,
        record.gridWidth,
        record.gridHeight,
        record.instanceId,
        undefined,
        preferredHint?.compartmentId
      );
      if (!fit) return false;
      this.entries.set(record.instanceId, record);
      this.placements.set(record.instanceId, fit);
      return true;
    };

    if (!stackable) {
      const explicitEquip =
        def?.equipSlot &&
        placementHint?.compartmentId === `equip:${def.equipSlot}` &&
        !this.equipped.has(def.equipSlot);
      if (explicitEquip && def?.equipSlot) {
        this.equipped.set(def.equipSlot, def);
      } else {
        const instanceId = this.uniqueInstanceId(payload.instanceId);
        const created: InventoryItemRecord = {
          instanceId,
          itemId: payload.itemId,
          category: payload.category,
          name,
          description,
          quantity: accepted,
          unitWeightKg: payload.unitWeightKg,
          stackable: false,
          maxStack: 1,
          gridWidth: width,
          gridHeight: height,
          ...(def?.equipSlot ? { equipSlot: def.equipSlot } : {}),
          hasCompartments: Boolean(
            def?.compartments && def.compartments.length > 0
          ),
        };
        const placed = placeRecord(created, placementHint);
        if (
          !placed &&
          this.hasConfiguredGearSystem &&
          def?.equipSlot &&
          !this.equipped.has(def.equipSlot)
        ) {
          this.equipped.set(def.equipSlot, def);
        }
      }
    } else {
      let remaining = accepted;

      for (const entry of this.entries.values()) {
        if (remaining <= 0) break;
        if (entry.itemId !== payload.itemId || !entry.stackable) continue;
        const space = Math.max(0, entry.maxStack - entry.quantity);
        if (space <= 0) continue;
        const amount = Math.min(space, remaining);
        entry.quantity += amount;
        remaining -= amount;
      }

      let chunk = 0;
      while (remaining > 0) {
        const quantity = Math.min(stackLimit, remaining);
        const preferredId =
          chunk === 0 ? payload.instanceId : `${payload.instanceId}~${chunk + 1}`;
        const instanceId = this.uniqueInstanceId(preferredId);
        const created: InventoryItemRecord = {
          instanceId,
          itemId: payload.itemId,
          category: payload.category,
          name: { ...name },
          description: { ...description },
          quantity,
          unitWeightKg: payload.unitWeightKg,
          stackable: true,
          maxStack: stackLimit,
          gridWidth: width,
          gridHeight: height,
          ...(def?.equipSlot ? { equipSlot: def.equipSlot } : {}),
          hasCompartments: Boolean(
            def?.compartments && def.compartments.length > 0
          ),
        };
        const placed = placeRecord(created, chunk === 0 ? placementHint : undefined);
        if (!placed) break;
        remaining -= quantity;
        chunk += 1;
      }
    }

    if (payload.transferId.length > 0) {
      this.processedTransferIds.add(payload.transferId);
    }
    return { acceptedQuantity: accepted };
  }

  /**
   * Moves an item to target coordinates in any active compartment, or merges
   * into a compatible partial stack occupying the target cell.
   */
  moveOrMergeItem(
    instanceId: string,
    targetCompartmentId: string,
    x: number,
    y: number,
    rotated: boolean
  ): InventoryMutationResult {
    const entry = this.entries.get(instanceId);
    if (!entry) return { ok: false, reason: 'not_found' };

    const comp = this.getActiveCompartmentDescriptors().find(
      (c) => c.id === targetCompartmentId
    );
    if (!comp) return { ok: false, reason: 'invalid_compartment' };
    if (!this.canCompartmentHoldCategory(comp, entry.category)) {
      return { ok: false, reason: 'incompatible_category' };
    }

    const { board, items } = this.buildBoardForCompartment(comp, instanceId);

    // If the target origin cell hits an existing compatible partial stack, merge!
    const occupantPlacement = getPlacementAtWithItems(board, items, x, y);
    if (occupantPlacement) {
      const targetEntry = this.entries.get(occupantPlacement.uid);
      if (
        targetEntry &&
        targetEntry.itemId === entry.itemId &&
        targetEntry.stackable &&
        targetEntry.quantity < targetEntry.maxStack
      ) {
        const room = targetEntry.maxStack - targetEntry.quantity;
        const moved = Math.min(room, entry.quantity);
        targetEntry.quantity += moved;
        entry.quantity -= moved;
        if (entry.quantity <= 0) {
          this.entries.delete(instanceId);
          this.placements.delete(instanceId);
        }
        return { ok: true, merged: true };
      }
      return { ok: false, reason: 'occupied' };
    }

    const check = checkPlacement(
      board,
      [
        ...items,
        {
          uid: entry.instanceId,
          width: entry.gridWidth,
          height: entry.gridHeight,
        },
      ],
      entry.instanceId,
      x,
      y,
      rotated,
      instanceId
    );
    if (!check.ok) {
      return {
        ok: false,
        reason: check.reason === 'out_of_bounds' ? 'out_of_bounds' : 'occupied',
      };
    }

    this.placements.set(instanceId, {
      compartmentId: comp.id,
      x,
      y,
      rotated,
    });
    return { ok: true };
  }

  rotateItemInGrid(instanceId: string): InventoryMutationResult {
    const pos = this.placements.get(instanceId);
    if (!pos) return { ok: false, reason: 'not_found' };
    return this.moveOrMergeItem(
      instanceId,
      pos.compartmentId,
      pos.x,
      pos.y,
      !pos.rotated
    );
  }

  splitStack(
    instanceId: string,
    splitQuantity: number,
    target?: { compartmentId?: string; x?: number; y?: number; rotated?: boolean }
  ): InventoryMutationResult {
    const entry = this.entries.get(instanceId);
    if (!entry) return { ok: false, reason: 'not_found' };
    const qty = Math.floor(splitQuantity);
    if (!entry.stackable || qty < 1 || qty >= entry.quantity) {
      return { ok: false, reason: 'invalid_quantity' };
    }
    if (this.entries.size >= this.effectiveMaxSlots()) {
      return { ok: false, reason: 'slots' };
    }

    const sourcePlacement = this.placements.get(instanceId);
    const newId = this.uniqueInstanceId(`${instanceId}~split`);
    let placement: InventoryPlacementRecord | null = null;

    if (
      target?.compartmentId &&
      Number.isInteger(target.x) &&
      Number.isInteger(target.y)
    ) {
      const comp = this.getActiveCompartmentDescriptors().find(
        (c) => c.id === target.compartmentId
      );
      if (!comp) return { ok: false, reason: 'invalid_compartment' };
      if (!this.canCompartmentHoldCategory(comp, entry.category)) {
        return { ok: false, reason: 'incompatible_category' };
      }
      const { board, items } = this.buildBoardForCompartment(comp);
      const rot = Boolean(target.rotated ?? sourcePlacement?.rotated);
      const check = checkPlacement(
        board,
        [...items, { uid: newId, width: entry.gridWidth, height: entry.gridHeight }],
        newId,
        target.x!,
        target.y!,
        rot
      );
      if (!check.ok) {
        return {
          ok: false,
          reason: check.reason === 'out_of_bounds' ? 'out_of_bounds' : 'occupied',
        };
      }
      placement = { compartmentId: comp.id, x: target.x!, y: target.y!, rotated: rot };
    } else {
      placement = this.findFirstFitInCompartments(
        entry.category,
        entry.gridWidth,
        entry.gridHeight,
        newId,
        undefined,
        target?.compartmentId ?? sourcePlacement?.compartmentId
      );
    }

    if (!placement) {
      return { ok: false, reason: 'slots' };
    }

    entry.quantity -= qty;
    this.entries.set(newId, {
      ...entry,
      instanceId: newId,
      name: { ...entry.name },
      description: { ...entry.description },
      quantity: qty,
    });
    this.placements.set(newId, placement);
    return { ok: true, createdInstanceId: newId };
  }

  sortCompartment(compartmentId: string): InventoryMutationResult {
    const comp = this.getActiveCompartmentDescriptors().find(
      (c) => c.id === compartmentId
    );
    if (!comp) return { ok: false, reason: 'invalid_compartment' };

    const { board, items } = this.buildBoardForCompartment(comp);
    if (items.length === 0) return { ok: true };

    const richItems = items.map((shape) => ({
      ...shape,
      record: this.entries.get(shape.uid)!,
    }));
    const sortedBoard = sortAndPackBoard(board, richItems, (a, b) => {
      const catCmp = a.record.category.localeCompare(b.record.category);
      if (catCmp !== 0) return catCmp;
      const itemCmp = a.record.itemId.localeCompare(b.record.itemId);
      if (itemCmp !== 0) return itemCmp;
      return b.record.quantity - a.record.quantity;
    });

    for (const p of sortedBoard.placements) {
      this.placements.set(p.uid, {
        compartmentId: comp.id,
        x: p.x,
        y: p.y,
        rotated: p.rotated,
      });
    }
    return { ok: true };
  }

  compactCompartment(compartmentId: string): InventoryMutationResult {
    const comp = this.getActiveCompartmentDescriptors().find(
      (c) => c.id === compartmentId
    );
    if (!comp) return { ok: false, reason: 'invalid_compartment' };

    const { board, items } = this.buildBoardForCompartment(comp);
    if (items.length === 0) return { ok: true };

    const compacted = compactBoard(board, items);
    for (const p of compacted.placements) {
      this.placements.set(p.uid, {
        compartmentId: comp.id,
        x: p.x,
        y: p.y,
        rotated: p.rotated,
      });
    }
    return { ok: true };
  }

  private hasItemsInsideEquippedSlot(slot: EquipmentSlotId): boolean {
    const prefix = `${slot}:`;
    for (const pos of this.placements.values()) {
      if (pos.compartmentId.startsWith(prefix)) {
        return true;
      }
    }
    return false;
  }

  equipFromInventory(
    instanceId: string,
    targetSlot?: EquipmentSlotId
  ): InventoryMutationResult {
    const entry = this.entries.get(instanceId);
    if (!entry) return { ok: false, reason: 'not_found' };
    const def = this.itemsCatalog[entry.itemId];
    if (!def?.equipSlot) return { ok: false, reason: 'not_equippable' };
    if (targetSlot && targetSlot !== def.equipSlot) {
      return { ok: false, reason: 'slot_mismatch' };
    }

    const slot = def.equipSlot;
    const previousGear = this.equipped.get(slot);
    if (previousGear && this.hasItemsInsideEquippedSlot(slot)) {
      return { ok: false, reason: 'compartment_not_empty' };
    }

    const oldPlacement = this.placements.get(instanceId);

    // Check if equipping inside an item's own compartment (impossible here since
    // it's not equipped yet) and build next equipped map to validate where oldGear lands.
    const nextEquipped = new Map(this.equipped);
    nextEquipped.set(slot, def);
    const nextDescriptors = this.getActiveCompartmentDescriptors(nextEquipped);

    if (previousGear) {
      // Remove incoming item temporarily to verify if previousGear can fit cleanly.
      this.entries.delete(instanceId);
      this.placements.delete(instanceId);

      const prevW = Math.max(1, previousGear.gridWidth ?? 1);
      const prevH = Math.max(1, previousGear.gridHeight ?? 1);
      const prevInstanceId = this.uniqueInstanceId(`unequip_${previousGear.id}`);
      const fit = this.findFirstFitInCompartments(
        previousGear.category,
        prevW,
        prevH,
        prevInstanceId,
        undefined,
        oldPlacement?.compartmentId,
        nextDescriptors
      );

      if (!fit) {
        // Restore atomically on failure.
        this.entries.set(instanceId, entry);
        if (oldPlacement) this.placements.set(instanceId, oldPlacement);
        return { ok: false, reason: 'slots' };
      }

      this.equipped.set(slot, def);
      this.entries.set(prevInstanceId, {
        instanceId: prevInstanceId,
        itemId: previousGear.id,
        category: previousGear.category,
        name: { ...previousGear.name },
        description: { ...previousGear.description },
        quantity: 1,
        unitWeightKg: previousGear.weightKg,
        stackable: false,
        maxStack: 1,
        gridWidth: prevW,
        gridHeight: prevH,
        equipSlot: previousGear.equipSlot,
        hasCompartments: Boolean(
          previousGear.compartments && previousGear.compartments.length > 0
        ),
      });
      this.placements.set(prevInstanceId, fit);
      return { ok: true };
    }

    this.entries.delete(instanceId);
    this.placements.delete(instanceId);
    this.equipped.set(slot, def);
    return { ok: true };
  }

  unequipToInventory(
    slot: EquipmentSlotId,
    targetCompartmentId?: string,
    x?: number,
    y?: number
  ): InventoryMutationResult {
    const gear = this.equipped.get(slot);
    if (!gear) return { ok: false, reason: 'not_found' };
    if (this.hasItemsInsideEquippedSlot(slot)) {
      return { ok: false, reason: 'compartment_not_empty' };
    }

    const nextEquipped = new Map(this.equipped);
    nextEquipped.delete(slot);
    const nextDescriptors = this.getActiveCompartmentDescriptors(nextEquipped);
    if (nextDescriptors.length === 0) {
      return { ok: false, reason: 'slots' };
    }

    // Also respect maxSlots after losing backpack capacity if unequipping backpack.
    const nextMaxSlots = this.hasConfiguredGearSystem
      ? this.limits.maxSlots +
        (() => {
          const bp = nextEquipped.get('backpack');
          if (!bp?.compartments) return 0;
          return bp.compartments.reduce((acc, c) => acc + c.cols * c.rows, 0);
        })()
      : this.limits.maxSlots;
    if (this.entries.size + 1 > nextMaxSlots) {
      return { ok: false, reason: 'slots' };
    }

    const w = Math.max(1, gear.gridWidth ?? 1);
    const h = Math.max(1, gear.gridHeight ?? 1);
    const instanceId = this.uniqueInstanceId(`unequip_${gear.id}`);
    let fit: InventoryPlacementRecord | null = null;

    if (
      targetCompartmentId &&
      Number.isInteger(x) &&
      Number.isInteger(y)
    ) {
      const comp = nextDescriptors.find((c) => c.id === targetCompartmentId);
      if (!comp) return { ok: false, reason: 'invalid_compartment' };
      if (!this.canCompartmentHoldCategory(comp, gear.category)) {
        return { ok: false, reason: 'incompatible_category' };
      }
      const { board, items } = this.buildBoardForCompartment(comp);
      const check = checkPlacement(
        board,
        [...items, { uid: instanceId, width: w, height: h }],
        instanceId,
        x!,
        y!,
        false
      );
      if (!check.ok) {
        return {
          ok: false,
          reason: check.reason === 'out_of_bounds' ? 'out_of_bounds' : 'occupied',
        };
      }
      fit = { compartmentId: comp.id, x: x!, y: y!, rotated: false };
    } else {
      fit = this.findFirstFitInCompartments(
        gear.category,
        w,
        h,
        instanceId,
        undefined,
        targetCompartmentId,
        nextDescriptors
      );
    }

    if (!fit) {
      return { ok: false, reason: 'slots' };
    }

    this.equipped.delete(slot);
    this.entries.set(instanceId, {
      instanceId,
      itemId: gear.id,
      category: gear.category,
      name: { ...gear.name },
      description: { ...gear.description },
      quantity: 1,
      unitWeightKg: gear.weightKg,
      stackable: false,
      maxStack: 1,
      gridWidth: w,
      gridHeight: h,
      equipSlot: gear.equipSlot,
      hasCompartments: Boolean(
        gear.compartments && gear.compartments.length > 0
      ),
    });
    this.placements.set(instanceId, fit);
    return { ok: true, createdInstanceId: instanceId };
  }

  remove(instanceId: string, quantity = Number.POSITIVE_INFINITY): boolean {
    const entry = this.entries.get(instanceId);
    if (!entry) return false;
    const amount = Number.isFinite(quantity)
      ? Math.max(1, Math.floor(quantity))
      : entry.quantity;
    if (amount >= entry.quantity) {
      this.entries.delete(instanceId);
      this.placements.delete(instanceId);
    } else {
      entry.quantity -= amount;
    }
    return true;
  }

  removeEquipped(slot: EquipmentSlotId): InventoryEquippedSlotSnapshot | null {
    const gear = this.equipped.get(slot);
    if (!gear || this.hasItemsInsideEquippedSlot(slot)) return null;
    this.equipped.delete(slot);
    return {
      slot,
      itemId: gear.id,
      category: gear.category,
      name: { ...gear.name },
      description: { ...gear.description },
      weightKg: gear.weightKg,
      gridWidth: Math.max(1, gear.gridWidth ?? 1),
      gridHeight: Math.max(1, gear.gridHeight ?? 1),
      compartments: [],
    };
  }

  holdFromInventory(instanceId: string): InventoryMutationResult {
    const entry = this.entries.get(instanceId);
    if (!entry) return { ok: false, reason: 'not_found' };
    const oldPos = this.placements.get(instanceId);

    if (
      this.inHand &&
      entry.stackable &&
      this.inHand.itemId === entry.itemId &&
      this.inHand.stackable &&
      this.inHand.quantity < this.inHand.maxStack
    ) {
      const room = this.inHand.maxStack - this.inHand.quantity;
      const moved = Math.min(room, entry.quantity);
      this.inHand.quantity += moved;
      entry.quantity -= moved;
      if (entry.quantity <= 0) {
        this.entries.delete(instanceId);
        this.placements.delete(instanceId);
      }
      return { ok: true, merged: true };
    }

    if (!this.inHand) {
      this.entries.delete(instanceId);
      this.placements.delete(instanceId);
      this.inHand = entry;
      return { ok: true };
    }

    const prevHand = this.inHand;
    this.entries.delete(instanceId);
    this.placements.delete(instanceId);

    const fit = this.findFirstFitInCompartments(
      prevHand.category,
      prevHand.gridWidth,
      prevHand.gridHeight,
      prevHand.instanceId,
      undefined,
      oldPos?.compartmentId
    );
    if (!fit) {
      this.entries.set(instanceId, entry);
      if (oldPos) this.placements.set(instanceId, oldPos);
      return { ok: false, reason: 'slots' };
    }

    this.entries.set(prevHand.instanceId, prevHand);
    this.placements.set(prevHand.instanceId, fit);
    this.inHand = entry;
    return { ok: true };
  }

  stowInHandToInventory(
    targetCompartmentId?: string,
    x?: number,
    y?: number,
    rotated = false
  ): InventoryMutationResult {
    const hand = this.inHand;
    if (!hand) return { ok: false, reason: 'not_found' };

    if (
      targetCompartmentId &&
      Number.isInteger(x) &&
      Number.isInteger(y)
    ) {
      const comp = this.getActiveCompartmentDescriptors().find(
        (c) => c.id === targetCompartmentId
      );
      if (!comp) return { ok: false, reason: 'invalid_compartment' };
      if (!this.canCompartmentHoldCategory(comp, hand.category)) {
        return { ok: false, reason: 'incompatible_category' };
      }

      const { board, items } = this.buildBoardForCompartment(comp);
      const occupantPlacement = getPlacementAtWithItems(board, items, x!, y!);
      if (occupantPlacement) {
        const targetEntry = this.entries.get(occupantPlacement.uid);
        if (
          targetEntry &&
          targetEntry.itemId === hand.itemId &&
          targetEntry.stackable &&
          targetEntry.quantity < targetEntry.maxStack
        ) {
          const room = targetEntry.maxStack - targetEntry.quantity;
          const moved = Math.min(room, hand.quantity);
          targetEntry.quantity += moved;
          hand.quantity -= moved;
          if (hand.quantity <= 0) {
            this.inHand = null;
          }
          return { ok: true, merged: true };
        }
        return { ok: false, reason: 'occupied' };
      }

      if (this.entries.size >= this.effectiveMaxSlots()) {
        return { ok: false, reason: 'slots' };
      }

      const check = checkPlacement(
        board,
        [
          ...items,
          {
            uid: hand.instanceId,
            width: hand.gridWidth,
            height: hand.gridHeight,
          },
        ],
        hand.instanceId,
        x!,
        y!,
        rotated
      );
      if (!check.ok) {
        return {
          ok: false,
          reason: check.reason === 'out_of_bounds' ? 'out_of_bounds' : 'occupied',
        };
      }

      this.inHand = null;
      this.entries.set(hand.instanceId, hand);
      this.placements.set(hand.instanceId, {
        compartmentId: comp.id,
        x: x!,
        y: y!,
        rotated,
      });
      return { ok: true };
    }

    if (hand.stackable) {
      let mergedAny = false;
      for (const entry of this.entries.values()) {
        if (hand.quantity <= 0) break;
        if (entry.itemId !== hand.itemId || !entry.stackable) continue;
        const space = Math.max(0, entry.maxStack - entry.quantity);
        if (space <= 0) continue;
        const moved = Math.min(space, hand.quantity);
        entry.quantity += moved;
        hand.quantity -= moved;
        mergedAny = true;
      }
      if (hand.quantity <= 0) {
        this.inHand = null;
        return { ok: true, merged: true };
      }
      if (mergedAny && this.entries.size >= this.effectiveMaxSlots()) {
        return { ok: true, merged: true };
      }
    }

    if (this.entries.size >= this.effectiveMaxSlots()) {
      return { ok: false, reason: 'slots' };
    }

    const fit = this.findFirstFitInCompartments(
      hand.category,
      hand.gridWidth,
      hand.gridHeight,
      hand.instanceId,
      undefined,
      targetCompartmentId
    );
    if (!fit) {
      return { ok: false, reason: 'slots' };
    }

    this.inHand = null;
    this.entries.set(hand.instanceId, hand);
    this.placements.set(hand.instanceId, fit);
    return { ok: true };
  }

  equipFromInHand(targetSlot?: EquipmentSlotId): InventoryMutationResult {
    const hand = this.inHand;
    if (!hand) return { ok: false, reason: 'not_found' };
    const def = this.itemsCatalog[hand.itemId];
    if (!def?.equipSlot) return { ok: false, reason: 'not_equippable' };
    if (targetSlot && targetSlot !== def.equipSlot) {
      return { ok: false, reason: 'slot_mismatch' };
    }

    const slot = def.equipSlot;
    const previousGear = this.equipped.get(slot);
    if (previousGear && this.hasItemsInsideEquippedSlot(slot)) {
      return { ok: false, reason: 'compartment_not_empty' };
    }

    this.inHand = null;
    this.equipped.set(slot, def);

    if (previousGear) {
      const prevW = Math.max(1, previousGear.gridWidth ?? 1);
      const prevH = Math.max(1, previousGear.gridHeight ?? 1);
      const prevInstanceId = this.uniqueInstanceId(`unequip_${previousGear.id}`);
      const prevRecord: InventoryItemRecord = {
        instanceId: prevInstanceId,
        itemId: previousGear.id,
        category: previousGear.category,
        name: { ...previousGear.name },
        description: { ...previousGear.description },
        quantity: 1,
        unitWeightKg: previousGear.weightKg,
        stackable: false,
        maxStack: 1,
        gridWidth: prevW,
        gridHeight: prevH,
        equipSlot: previousGear.equipSlot,
        hasCompartments: Boolean(
          previousGear.compartments && previousGear.compartments.length > 0
        ),
      };
      const fit =
        this.entries.size < this.effectiveMaxSlots()
          ? this.findFirstFitInCompartments(
              prevRecord.category,
              prevRecord.gridWidth,
              prevRecord.gridHeight,
              prevRecord.instanceId
            )
          : null;
      if (fit) {
        this.entries.set(prevRecord.instanceId, prevRecord);
        this.placements.set(prevRecord.instanceId, fit);
      } else {
        this.inHand = prevRecord;
      }
    }

    return { ok: true };
  }

  removeInHand(quantity = Number.POSITIVE_INFINITY): InventoryItemRecord | null {
    const hand = this.inHand;
    if (!hand) return null;
    const amount = Number.isFinite(quantity)
      ? Math.max(1, Math.floor(quantity))
      : hand.quantity;
    if (amount >= hand.quantity) {
      this.inHand = null;
      return { ...hand, name: { ...hand.name }, description: { ...hand.description } };
    }
    hand.quantity -= amount;
    return {
      ...hand,
      name: { ...hand.name },
      description: { ...hand.description },
      quantity: amount,
    };
  }

  clear(): void {
    this.entries.clear();
    this.placements.clear();
    this.inHand = null;
    this.processedTransferIds.clear();
  }

  exportSaveState(): InventorySaveState {
    const equippedOut: Partial<Record<EquipmentSlotId, string>> = {};
    for (const [slot, def] of this.equipped.entries()) {
      equippedOut[slot] = def.id;
    }
    const includeEquipped =
      this.hasConfiguredGearSystem || this.equipped.size > 0;

    return {
      maxSlots: this.limits.maxSlots,
      maxWeightKg: this.limits.maxWeightKg,
      defaultStackLimit: this.limits.defaultStackLimit,
      ...(includeEquipped ? { equipped: equippedOut } : {}),
      ...(this.inHand
        ? {
            inHand: {
              instanceId: this.inHand.instanceId,
              itemId: this.inHand.itemId,
              quantity: this.inHand.quantity,
            },
          }
        : {}),
      items: Array.from(this.entries.values(), (entry) => {
        const pos = this.placements.get(entry.instanceId);
        return {
          instanceId: entry.instanceId,
          itemId: entry.itemId,
          quantity: entry.quantity,
          ...(pos
            ? {
                compartmentId: pos.compartmentId,
                x: pos.x,
                y: pos.y,
                rotated: pos.rotated,
              }
            : {}),
        };
      }),
    };
  }

  applySaveState(state: InventorySaveState | undefined): void {
    this.entries.clear();
    this.placements.clear();
    this.inHand = null;
    this.processedTransferIds.clear();

    if (!state) {
      this.applyDefaultStartingEquipped();
      return;
    }

    if (positiveInteger(state.maxSlots)) {
      this.limits.maxSlots = Math.max(1, state.maxSlots);
    }
    if (positiveNumber(state.maxWeightKg)) {
      this.limits.maxWeightKg = state.maxWeightKg;
    }
    if (positiveInteger(state.defaultStackLimit)) {
      this.limits.defaultStackLimit = Math.max(1, state.defaultStackLimit);
    }

    if (state.equipped !== undefined) {
      this.equipped.clear();
      for (const slot of EQUIPMENT_SLOT_IDS) {
        const itemId = state.equipped[slot];
        if (!itemId) continue;
        const def = this.itemsCatalog[itemId];
        if (!def || def.equipSlot !== slot) continue;
        this.equipped.set(slot, def);
      }
    } else {
      this.applyDefaultStartingEquipped();
    }

    if (state.inHand) {
      const def = this.itemsCatalog[state.inHand.itemId];
      if (def && positiveInteger(state.inHand.quantity)) {
        const stackable = def.stackable;
        const stackLimit = this.stackLimitFor(state.inHand.itemId);
        const { width, height } = this.dimensionsFor(state.inHand.itemId);
        const qty = stackable
          ? Math.min(Math.floor(state.inHand.quantity), stackLimit)
          : 1;
        const remainingWeight = this.limits.maxWeightKg - this.getTotalWeightKg();
        const weightCap =
          def.weightKg > 0
            ? Math.floor((remainingWeight + WEIGHT_EPSILON) / def.weightKg)
            : qty;
        const finalQty = Math.min(qty, weightCap);
        if (finalQty >= 1) {
          this.inHand = {
            instanceId: state.inHand.instanceId,
            itemId: def.id,
            category: def.category,
            name: { ...def.name },
            description: { ...def.description },
            quantity: finalQty,
            unitWeightKg: def.weightKg,
            stackable,
            maxStack: stackable ? stackLimit : 1,
            gridWidth: width,
            gridHeight: height,
            ...(def.equipSlot ? { equipSlot: def.equipSlot } : {}),
            hasCompartments: Boolean(
              def.compartments && def.compartments.length > 0
            ),
          };
        }
      }
    }

    for (const saved of state.items) {
      this.insertLoadedItem(saved);
    }
  }

  private insertLoadedItem(saved: InventorySaveItemRecord): void {
    if (!saved || typeof saved.itemId !== 'string') return;
    const def = this.itemsCatalog[saved.itemId];
    if (!def) return;
    if (typeof saved.instanceId !== 'string' || saved.instanceId.length === 0) {
      return;
    }
    if (this.entries.has(saved.instanceId)) return;
    if (!positiveInteger(saved.quantity)) return;

    const stackable = def.stackable;
    const stackLimit = this.stackLimitFor(saved.itemId);
    const { width, height } = this.dimensionsFor(saved.itemId);
    let remaining = stackable
      ? Math.min(Math.floor(saved.quantity), stackLimit)
      : Math.floor(saved.quantity);
    if (remaining < 1) return;

    const remainingWeight = this.limits.maxWeightKg - this.getTotalWeightKg();
    const weightCapacity =
      def.weightKg > 0
        ? Math.floor((remainingWeight + WEIGHT_EPSILON) / def.weightKg)
        : remaining;
    if (weightCapacity < 1) return;
    remaining = Math.min(remaining, weightCapacity);

    // Only auto-merge on load when the save record had no explicit placement;
    // when explicit coordinates exist, keep separate split stacks at their coordinates.
    if (stackable && !saved.compartmentId) {
      for (const entry of this.entries.values()) {
        if (remaining <= 0) break;
        if (entry.itemId !== saved.itemId || !entry.stackable) continue;
        const space = Math.max(0, entry.maxStack - entry.quantity);
        if (space <= 0) continue;
        const amount = Math.min(space, remaining);
        entry.quantity += amount;
        remaining -= amount;
      }
    }

    if (remaining > 0) {
      if (this.entries.size >= this.effectiveMaxSlots()) return;
      const instanceId = this.uniqueInstanceId(saved.instanceId);
      const descriptors = this.getActiveCompartmentDescriptors();

      let placement: InventoryPlacementRecord | null = null;
      if (
        saved.compartmentId &&
        nonNegativeInteger(saved.x) &&
        nonNegativeInteger(saved.y)
      ) {
        const comp = descriptors.find((c) => c.id === saved.compartmentId);
        if (comp && this.canCompartmentHoldCategory(comp, def.category)) {
          const { board, items } = this.buildBoardForCompartment(comp);
          const rot = Boolean(saved.rotated);
          if (
            checkPlacement(
              board,
              [...items, { uid: instanceId, width, height }],
              instanceId,
              saved.x,
              saved.y,
              rot
            ).ok
          ) {
            placement = {
              compartmentId: comp.id,
              x: saved.x,
              y: saved.y,
              rotated: rot,
            };
          }
        }
      }

      if (!placement) {
        placement = this.findFirstFitInCompartments(
          def.category,
          width,
          height,
          instanceId,
          undefined,
          saved.compartmentId
        );
      }

      if (!placement) return;

      this.entries.set(instanceId, {
        instanceId,
        itemId: def.id,
        category: def.category,
        name: { ...def.name },
        description: { ...def.description },
        quantity: remaining,
        unitWeightKg: def.weightKg,
        stackable,
        maxStack: stackable ? stackLimit : 1,
        gridWidth: width,
        gridHeight: height,
        ...(def.equipSlot ? { equipSlot: def.equipSlot } : {}),
        hasCompartments: Boolean(
          def.compartments && def.compartments.length > 0
        ),
      });
      this.placements.set(instanceId, placement);
    }
  }

  private uniqueInstanceId(preferred: string): string {
    const isTaken = (id: string) =>
      this.entries.has(id) || this.inHand?.instanceId === id;
    if (!isTaken(preferred)) return preferred;
    let suffix = 2;
    while (isTaken(`${preferred}~${suffix}`)) {
      suffix += 1;
    }
    return `${preferred}~${suffix}`;
  }
}

