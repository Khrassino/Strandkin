import type {
  InteractiveItemCatalogDef,
  InteractiveItemCategory,
  InventoryDataCatalog,
  LocalizedText,
} from './dataValidator';
import type { InventoryTransferPayload } from './interaction';

/**
 * Pure character-inventory domain model.
 *
 * The inventory owns capacity, stacking, transfer acceptance, removal and its
 * persistence shape. It has no Phaser, React or EventBus dependency so it can
 * be reused for future backpacks, pockets and shared stockpiles.
 */

export interface InventoryLimits {
  maxSlots: number;
  maxWeightKg: number;
  defaultStackLimit: number;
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
}

export interface InventoryHudItemSnapshot extends InventoryItemRecord {
  totalWeightKg: number;
}

export interface InventoryHudSnapshot {
  usedSlots: number;
  maxSlots: number;
  freeSlots: number;
  currentWeightKg: number;
  maxWeightKg: number;
  items: InventoryHudItemSnapshot[];
}

export type InventoryRefusalReason = 'slots' | 'weight' | 'invalid';

export interface InventoryAcceptance {
  acceptedQuantity: number;
  reason?: InventoryRefusalReason;
}

export interface InventorySaveItemRecord {
  instanceId: string;
  itemId: string;
  quantity: number;
}

/**
 * Persisted shape. Limits are stored so a future upgrade (larger backpack)
 * keeps the capacity it was saved with; older saves may omit them and fall
 * back to the catalog defaults.
 */
export interface InventorySaveState {
  maxSlots?: number;
  maxWeightKg?: number;
  defaultStackLimit?: number;
  items: InventorySaveItemRecord[];
}

export interface CharacterInventoryOptions {
  limits: InventoryDataCatalog;
  items: Record<string, InteractiveItemCatalogDef>;
  saveState?: InventorySaveState;
}

const WEIGHT_EPSILON = 1e-9;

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
      items.push({
        instanceId: record.instanceId,
        itemId: record.itemId,
        quantity: Math.floor(record.quantity),
      });
    }
  }

  const state: InventorySaveState = { items };
  if (positiveInteger(candidate.maxSlots)) state.maxSlots = candidate.maxSlots;
  if (positiveNumber(candidate.maxWeightKg)) {
    state.maxWeightKg = candidate.maxWeightKg;
  }
  if (positiveInteger(candidate.defaultStackLimit)) {
    state.defaultStackLimit = candidate.defaultStackLimit;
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
    items: state.items.map((entry) => ({ ...entry })),
  };
}

export class CharacterInventory {
  private readonly itemsCatalog: Record<string, InteractiveItemCatalogDef>;
  private limits: InventoryLimits;
  private readonly entries = new Map<string, InventoryItemRecord>();
  /** Prevents duplicated transfer events from adding items twice. */
  private readonly processedTransferIds = new Set<string>();

  constructor(options: CharacterInventoryOptions) {
    this.itemsCatalog = options.items;
    this.limits = inventoryLimitsFromCatalog(options.limits);
    if (options.saveState) {
      this.applySaveState(options.saveState);
    }
  }

  getLimits(): InventoryLimits {
    return { ...this.limits };
  }

  getUsedSlots(): number {
    return this.entries.size;
  }

  getTotalWeightKg(): number {
    let total = 0;
    for (const entry of this.entries.values()) {
      total += entry.unitWeightKg * entry.quantity;
    }
    return roundKg(total);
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

  getSnapshot(): InventoryHudSnapshot {
    const items = Array.from(this.entries.values(), (entry) => ({
      ...entry,
      name: { ...entry.name },
      description: { ...entry.description },
      totalWeightKg: roundKg(entry.unitWeightKg * entry.quantity),
    }));
    const currentWeightKg = this.getTotalWeightKg();
    const maxSlots = this.limits.maxSlots;
    return {
      usedSlots: items.length,
      maxSlots,
      freeSlots: Math.max(0, maxSlots - items.length),
      currentWeightKg,
      maxWeightKg: this.limits.maxWeightKg,
      items,
    };
  }

  private stackLimitFor(itemId: string): number {
    const def = this.itemsCatalog[itemId];
    const raw = def?.maxStack ?? this.limits.defaultStackLimit;
    return Math.max(1, Math.floor(raw));
  }

  private isDuplicateTransfer(payload: InventoryTransferPayload): boolean {
    if (payload.transferId.length > 0) {
      return this.processedTransferIds.has(payload.transferId);
    }
    // Legacy/standalone callers without a transfer id fall back to instance
    // identity so the same item cannot be inserted twice.
    return this.entries.has(payload.instanceId);
  }

  /**
   * Pure capacity query used by the interaction layer before removing an item
   * from its source container. Returns how many units of the transfer can be
   * stored right now without mutating the inventory.
   */
  canAccept(payload: InventoryTransferPayload): InventoryAcceptance {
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

    // A repeated event must be acknowledged without adding the item again.
    if (this.isDuplicateTransfer(payload)) {
      return { acceptedQuantity: requested };
    }

    const remainingWeight = this.limits.maxWeightKg - this.getTotalWeightKg();
    const freeSlots = Math.max(0, this.limits.maxSlots - this.entries.size);

    if (payload.stackable) {
      const stackLimit = this.stackLimitFor(payload.itemId);
      let slotCapacity = freeSlots * stackLimit;
      for (const entry of this.entries.values()) {
        if (entry.itemId === payload.itemId && entry.stackable) {
          slotCapacity += Math.max(0, entry.maxStack - entry.quantity);
        }
      }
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

    if (freeSlots <= 0) {
      return { acceptedQuantity: 0, reason: 'slots' };
    }
    const totalWeight = payload.unitWeightKg * requested;
    if (totalWeight > remainingWeight + WEIGHT_EPSILON) {
      return { acceptedQuantity: 0, reason: 'weight' };
    }
    return { acceptedQuantity: requested };
  }

  /**
   * Commits a transfer. The interaction layer must have used `canAccept`
   * first; this method is deterministic for the same capacity state and never
   * stores more than the accepted quantity.
   */
  addTransfer(payload: InventoryTransferPayload): InventoryAcceptance {
    const decision = this.canAccept(payload);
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
    const name = { ...payload.name };
    const description = { ...payload.description };

    if (!stackable) {
      const instanceId = this.uniqueInstanceId(payload.instanceId);
      this.entries.set(instanceId, {
        instanceId,
        itemId: payload.itemId,
        category: payload.category,
        name,
        description,
        quantity: accepted,
        unitWeightKg: payload.unitWeightKg,
        stackable: false,
        maxStack: 1,
      });
    } else {
      let remaining = accepted;

      // Fill compatible partial stacks first so items share slots.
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
        this.entries.set(instanceId, {
          instanceId,
          itemId: payload.itemId,
          category: payload.category,
          name: { ...name },
          description: { ...description },
          quantity,
          unitWeightKg: payload.unitWeightKg,
          stackable: true,
          maxStack: stackLimit,
        });
        remaining -= quantity;
        chunk += 1;
      }
    }

    if (payload.transferId.length > 0) {
      this.processedTransferIds.add(payload.transferId);
    }
    return { acceptedQuantity: accepted };
  }

  remove(instanceId: string, quantity = Number.POSITIVE_INFINITY): boolean {
    const entry = this.entries.get(instanceId);
    if (!entry) return false;
    const amount = Number.isFinite(quantity)
      ? Math.max(1, Math.floor(quantity))
      : entry.quantity;
    if (amount >= entry.quantity) {
      this.entries.delete(instanceId);
    } else {
      entry.quantity -= amount;
    }
    return true;
  }

  clear(): void {
    this.entries.clear();
    this.processedTransferIds.clear();
  }

  exportSaveState(): InventorySaveState {
    return {
      maxSlots: this.limits.maxSlots,
      maxWeightKg: this.limits.maxWeightKg,
      defaultStackLimit: this.limits.defaultStackLimit,
      items: Array.from(this.entries.values(), (entry) => ({
        instanceId: entry.instanceId,
        itemId: entry.itemId,
        quantity: entry.quantity,
      })),
    };
  }

  applySaveState(state: InventorySaveState | undefined): void {
    this.entries.clear();
    this.processedTransferIds.clear();
    if (!state) return;

    if (positiveInteger(state.maxSlots)) {
      this.limits.maxSlots = Math.max(1, state.maxSlots);
    }
    if (positiveNumber(state.maxWeightKg)) {
      this.limits.maxWeightKg = state.maxWeightKg;
    }
    if (positiveInteger(state.defaultStackLimit)) {
      this.limits.defaultStackLimit = Math.max(1, state.defaultStackLimit);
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

    if (stackable) {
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
      if (this.entries.size >= this.limits.maxSlots) return;
      const instanceId = this.uniqueInstanceId(saved.instanceId);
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
      });
    }
  }

  private uniqueInstanceId(preferred: string): string {
    if (!this.entries.has(preferred)) return preferred;
    let suffix = 2;
    while (this.entries.has(`${preferred}~${suffix}`)) {
      suffix += 1;
    }
    return `${preferred}~${suffix}`;
  }
}
