import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createDefaultCharacterProfile } from './characterProfile';
import { loadAndValidateContent } from './contentLoader';
import type {
  InteractiveItemCatalogDef,
  InventoryDataCatalog,
} from './dataValidator';
import { GameEventBus, type WorldInputEvent } from './events';
import {
  InteractionSystem,
  createItemInstanceFromCatalog,
  type InventoryTransferPayload,
} from './interaction';
import {
  CharacterInventory,
  sanitizeInventorySaveState,
} from './inventory';
import {
  createInitialRunSave,
  loadSaveSlots,
  sanitizeGameRunSave,
} from './saves';
import { createWorldSystemsBridge } from './worldSim';

const fsTextFetcher = async (relPath: string): Promise<string> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  return fs.readFile(fullPath, 'utf-8');
};

const fsBinaryFetcher = async (relPath: string): Promise<ArrayBuffer> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  const buffer = await fs.readFile(fullPath);
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
};

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

function itemDef(
  id: string,
  weightKg: number,
  stackable: boolean,
  maxStack?: number
): InteractiveItemCatalogDef {
  return {
    id,
    category: stackable ? 'food' : 'tool',
    name: { 'pt-BR': id, en: id },
    description: { 'pt-BR': `${id} desc`, en: `${id} desc` },
    weightKg,
    stackable,
    ...(maxStack === undefined ? {} : { maxStack }),
  };
}

const CATALOG: Record<string, InteractiveItemCatalogDef> = {
  bottle: itemDef('bottle', 0.25, true),
  ration: itemDef('ration', 0.5, true, 2),
  canteen: itemDef('canteen', 0.5, false),
  compass: itemDef('compass', 0.2, false),
};

const LIMITS: InventoryDataCatalog = {
  maxSlots: 4,
  maxWeightKg: 10,
  defaultStackLimit: 3,
};

let transferCounter = 0;

function makeTransfer(
  itemId: string,
  quantity: number,
  instanceId: string
): InventoryTransferPayload {
  const def = CATALOG[itemId];
  transferCounter += 1;
  return {
    transferId: `test_transfer_${transferCounter}`,
    sourceObjectId: 'source',
    sourceObjectType: 'container',
    itemId,
    instanceId,
    category: def.category,
    name: { ...def.name },
    description: { ...def.description },
    quantity,
    unitWeightKg: def.weightKg,
    totalWeightKg: Math.round(def.weightKg * quantity * 1000) / 1000,
    stackable: def.stackable,
    sequence: transferCounter,
  };
}

function makeInventory(
  limits: InventoryDataCatalog = LIMITS,
  saveState?: ReturnType<CharacterInventory['exportSaveState']>
): CharacterInventory {
  return new CharacterInventory({
    limits,
    items: CATALOG,
    saveState,
  });
}

test('stackable items share slots up to the stack limit and preserve the first instance id', () => {
  const inventory = makeInventory();
  assert.equal(inventory.addTransfer(makeTransfer('bottle', 2, 'bottle_a')).acceptedQuantity, 2);
  assert.equal(inventory.addTransfer(makeTransfer('bottle', 2, 'bottle_b')).acceptedQuantity, 2);

  const snapshot = inventory.getSnapshot();
  assert.equal(snapshot.usedSlots, 2);
  assert.equal(snapshot.items[0].quantity, 3);
  assert.equal(snapshot.items[0].instanceId, 'bottle_a');
  assert.equal(snapshot.items[1].quantity, 1);
  assert.equal(snapshot.currentWeightKg, 1);
});

test('non-stackable items occupy individual slots even with the same item id', () => {
  const inventory = makeInventory();
  inventory.addTransfer(makeTransfer('canteen', 1, 'canteen_a'));
  inventory.addTransfer(makeTransfer('canteen', 1, 'canteen_b'));

  const snapshot = inventory.getSnapshot();
  assert.equal(snapshot.usedSlots, 2);
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.items[0].quantity, 1);
  assert.equal(snapshot.items[1].quantity, 1);
});

test('refuses transfers beyond slot capacity without changing the inventory', () => {
  const inventory = makeInventory({ ...LIMITS, maxSlots: 2 });
  inventory.addTransfer(makeTransfer('canteen', 1, 'canteen_a'));
  inventory.addTransfer(makeTransfer('canteen', 1, 'canteen_b'));
  const before = inventory.getSnapshot();

  const refused = inventory.addTransfer(makeTransfer('compass', 1, 'compass_a'));
  assert.equal(refused.acceptedQuantity, 0);
  assert.equal(refused.reason, 'slots');
  assert.deepEqual(inventory.getSnapshot(), before);
});

test('refuses transfers beyond the weight capacity and leaves no partial residue on full refusal', () => {
  const inventory = makeInventory({
    maxSlots: 10,
    maxWeightKg: 1,
    defaultStackLimit: 10,
  });
  const first = inventory.addTransfer(makeTransfer('bottle', 3, 'bottle_a'));
  assert.equal(first.acceptedQuantity, 3);
  assert.equal(inventory.getTotalWeightKg(), 0.75);

  const refused = inventory.addTransfer(makeTransfer('bottle', 2, 'bottle_b'));
  assert.equal(refused.acceptedQuantity, 1);
  assert.equal(inventory.getTotalWeightKg(), 1);
  assert.equal(inventory.getSnapshot().items[0].quantity, 4);

  const fullyRefused = inventory.addTransfer(makeTransfer('bottle', 1, 'bottle_c'));
  assert.equal(fullyRefused.acceptedQuantity, 0);
  assert.equal(fullyRefused.reason, 'weight');
  assert.equal(inventory.getSnapshot().usedSlots, 1);
});

test('accepts a partial quantity when only part of a stack fits', () => {
  const inventory = makeInventory({
    maxSlots: 10,
    maxWeightKg: 0.8,
    defaultStackLimit: 10,
  });
  const decision = inventory.canAccept(makeTransfer('bottle', 5, 'bottle_a'));
  assert.equal(decision.acceptedQuantity, 3);

  const result = inventory.addTransfer(makeTransfer('bottle', 5, 'bottle_a'));
  assert.equal(result.acceptedQuantity, 3);
  assert.equal(inventory.getSnapshot().items[0].quantity, 3);
  assert.equal(inventory.getTotalWeightKg(), 0.75);
});

test('removes units and recomputes weight and free slots immediately', () => {
  const inventory = makeInventory();
  inventory.addTransfer(makeTransfer('bottle', 3, 'bottle_a'));
  assert.equal(inventory.getTotalWeightKg(), 0.75);
  assert.equal(inventory.getSnapshot().freeSlots, 3);

  assert.equal(inventory.remove('bottle_a', 1), true);
  assert.equal(inventory.getSnapshot().items[0].quantity, 2);
  assert.equal(inventory.getTotalWeightKg(), 0.5);
  assert.equal(inventory.remove('bottle_a', 10), true);
  assert.equal(inventory.getSnapshot().usedSlots, 0);
  assert.equal(inventory.getTotalWeightKg(), 0);
  assert.equal(inventory.remove('missing'), false);
});

test('is idempotent for duplicate transfer events and instance ids', () => {
  const inventory = makeInventory();
  const transfer = makeTransfer('canteen', 1, 'canteen_a');
  inventory.addTransfer(transfer);
  const duplicate = inventory.addTransfer(transfer);
  assert.equal(duplicate.acceptedQuantity, 1);
  assert.equal(inventory.getSnapshot().usedSlots, 1);
  assert.equal(inventory.getSnapshot().items[0].quantity, 1);
});

test('save/load round-trip preserves items, instance ids, quantities and limits', () => {
  const inventory = makeInventory();
  inventory.addTransfer(makeTransfer('bottle', 2, 'bottle_a'));
  inventory.addTransfer(makeTransfer('canteen', 1, 'canteen_a'));
  const state = inventory.exportSaveState();
  assert.equal(state.maxSlots, LIMITS.maxSlots);
  assert.equal(state.maxWeightKg, LIMITS.maxWeightKg);
  assert.equal(state.defaultStackLimit, LIMITS.defaultStackLimit);
  assert.equal(state.items.length, 2);

  const loaded = makeInventory(
    { maxSlots: 1, maxWeightKg: 1, defaultStackLimit: 1 },
    state
  );
  assert.deepEqual(loaded.getSnapshot(), inventory.getSnapshot());
  assert.deepEqual(loaded.exportSaveState(), state);
});

test('old saves without inventory load as an empty inventory with default limits', () => {
  const inventory = makeInventory(LIMITS, undefined);
  const snapshot = inventory.getSnapshot();
  assert.equal(snapshot.usedSlots, 0);
  assert.equal(snapshot.maxSlots, LIMITS.maxSlots);
  assert.equal(snapshot.maxWeightKg, LIMITS.maxWeightKg);
  assert.deepEqual(snapshot.items, []);
});

test('sanitizer rejects malformed entries and prevents duplicated instance ids on load', () => {
  const sanitized = sanitizeInventorySaveState({
    maxSlots: -1,
    maxWeightKg: 'nope',
    defaultStackLimit: 0,
    items: [
      { instanceId: '', itemId: 'bottle', quantity: 1 },
      { instanceId: 'ok', itemId: 'bottle', quantity: 2.7 },
      { instanceId: 'ok', itemId: 'bottle', quantity: 3 },
      { instanceId: 'missing_item', itemId: 'ghost', quantity: 1 },
    ],
  });
  assert.ok(sanitized);
  assert.equal(sanitized.maxSlots, undefined);
  assert.equal(sanitized.maxWeightKg, undefined);
  assert.equal(sanitized.defaultStackLimit, undefined);
  assert.deepEqual(sanitized.items, [
    { instanceId: 'ok', itemId: 'bottle', quantity: 2 },
    { instanceId: 'missing_item', itemId: 'ghost', quantity: 1 },
  ]);

  const loaded = makeInventory(
    LIMITS,
    sanitizeInventorySaveState({
      items: [
        { instanceId: 'same', itemId: 'bottle', quantity: 2 },
        { instanceId: 'same', itemId: 'bottle', quantity: 3 },
        { instanceId: 'ghost', itemId: 'ghost', quantity: 1 },
      ],
    })
  );
  assert.equal(loaded.getSnapshot().usedSlots, 1);
  assert.equal(loaded.getSnapshot().items[0].quantity, 2);
});

test('InteractionSystem collects into an inventory only when capacity is available', () => {
  const inventory = makeInventory({ ...LIMITS, maxSlots: 2, maxWeightKg: 10 });
  const system = new InteractionSystem({
    resolveTransferAcceptance: (payload) => inventory.addTransfer(payload),
  });
  const canteenDef = CATALOG.canteen;
  const compassDef = CATALOG.compass;
  system.register({
    id: 'crate',
    type: 'container',
    x: 100,
    y: 100,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Caixa', en: 'Crate' },
    description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
    contents: [
      createItemInstanceFromCatalog(canteenDef, 1, 'inst_canteen'),
      createItemInstanceFromCatalog(compassDef, 1, 'inst_compass'),
    ],
  });
  const actor = { x: 100, y: 100, facingAngle: 0 };
  system.performAction(actor, 'crate', 'open');

  const first = system.performAction(actor, 'crate', 'collect', 'inst_canteen');
  assert.equal(first.ok, true);
  assert.equal(first.transferredItems[0].instanceId, 'inst_canteen');
  assert.equal(inventory.getSnapshot().items[0].instanceId, 'inst_canteen');

  const second = system.performAction(actor, 'crate', 'collect', 'inst_compass');
  assert.equal(second.ok, true);
  assert.equal(system.get('crate')?.state.contents.length, 0);
  assert.equal(inventory.getSnapshot().usedSlots, 2);

  // Third item cannot fit: the object stays in the container and the source
  // item is not removed.
  system.register({
    id: 'crate_full',
    type: 'container',
    x: 100,
    y: 100,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Caixa', en: 'Crate' },
    description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
    contents: [createItemInstanceFromCatalog(CATALOG.bottle, 1, 'inst_bottle')],
  });
  system.performAction(actor, 'crate_full', 'open');
  const refused = system.performAction(actor, 'crate_full', 'collect');
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'inventory_full');
  assert.equal(system.get('crate_full')?.state.contents.length, 1);
  assert.equal(inventory.getSnapshot().usedSlots, 2);
});

test('InteractionSystem refuses by weight without discarding the source item', () => {
  const inventory = makeInventory({
    maxSlots: 10,
    maxWeightKg: 0.1,
    defaultStackLimit: 10,
  });
  const system = new InteractionSystem({
    resolveTransferAcceptance: (payload) => inventory.addTransfer(payload),
  });
  system.register({
    id: 'pickup',
    type: 'pickup',
    x: 100,
    y: 100,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Cantil', en: 'Canteen' },
    description: { 'pt-BR': 'Cantil.', en: 'Canteen.' },
    contents: [createItemInstanceFromCatalog(CATALOG.canteen, 1, 'inst_canteen')],
  });
  const outcome = system.performAction(
    { x: 100, y: 100, facingAngle: 0 },
    'pickup',
    'collect'
  );
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'inventory_too_heavy');
  assert.equal(system.has('pickup'), true);
  assert.equal(system.get('pickup')?.state.contents[0].instanceId, 'inst_canteen');
  assert.equal(inventory.getSnapshot().usedSlots, 0);
});

test('real crash-site container transfers into the world inventory and survives save/load', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const profile = createDefaultCharacterProfile(registry);
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const bagDef = registry.maps?.zona1?.luggage.find((bag) => bag.id === 'zona1_bag_2');
  assert.ok(bagDef, 'expected the authored zona1 bag');

  const runSave = createInitialRunSave(
    profile,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  runSave.world.x = bagDef.x + 10;
  runSave.world.y = bagDef.y;

  const bus = new GameEventBus();
  const storage = new MemoryStorage();
  const bridge = createWorldSystemsBridge(bus, runSave, registry, storage);
  try {
    const step: WorldInputEvent = {
      moveX: 0,
      moveY: 0,
      aimWorldX: bagDef.x,
      aimWorldY: bagDef.y,
      dt: 0.05,
    };
    bus.emit('world:input', step);

    const system = bridge.getInteractionSystem();
    bus.emit('interaction:actionRequested', {
      objectId: 'zona1_bag_2',
      action: 'open',
    });
    assert.equal(system.get('zona1_bag_2')?.state.open, true);

    bus.emit('interaction:actionRequested', {
      objectId: 'zona1_bag_2',
      action: 'search',
    });
    for (let i = 0; i < 300; i++) {
      bus.emit('world:input', step);
    }
    const searched = system.get('zona1_bag_2')!;
    assert.equal(searched.state.searchStatus, 'completed');
    const first = searched.state.contents.find((item) => item.discovered);
    assert.ok(first, 'search should discover at least one item');
    const beforeCount = searched.state.contents.length;

    bus.emit('interaction:actionRequested', {
      objectId: 'zona1_bag_2',
      action: 'collect',
      itemInstanceId: first.instanceId,
    });

    const inventory = bridge.getInventory();
    const snapshot = inventory.getSnapshot();
    assert.equal(snapshot.usedSlots, 1);
    assert.equal(snapshot.items[0].instanceId, first.instanceId);
    assert.equal(snapshot.items[0].itemId, first.itemId);
    assert.equal(system.get('zona1_bag_2')?.state.contents.length, beforeCount - 1);

    bus.emit('save:requested', { slotIndex: 1 });
    const slots = loadSaveSlots(storage, registry);
    const savedRun = slots[0].runData!;
    assert.ok(savedRun.inventory);
    assert.equal(savedRun.inventory!.items[0].instanceId, first.instanceId);

    const reloaded = new CharacterInventory({
      limits: registry.inventory,
      items: registry.interactions.items,
      saveState: savedRun.inventory,
    });
    assert.deepEqual(reloaded.getSnapshot(), snapshot);

    // Old saves without the optional inventory field remain compatible.
    const legacy = JSON.parse(JSON.stringify(savedRun)) as Record<string, unknown>;
    delete legacy.inventory;
    const sanitizedLegacy = sanitizeGameRunSave(legacy, registry);
    assert.ok(sanitizedLegacy);
    assert.equal(sanitizedLegacy.inventory, undefined);
    const legacyInventory = new CharacterInventory({
      limits: registry.inventory,
      items: registry.interactions.items,
      saveState: sanitizedLegacy.inventory,
    });
    assert.equal(legacyInventory.getSnapshot().usedSlots, 0);
  } finally {
    bridge.dispose();
  }
});

test('deposit request moves a backpack stack back into the source container', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const profile = createDefaultCharacterProfile(registry);
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const runSave = createInitialRunSave(
    profile,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  const bus = new GameEventBus();
  const bridge = createWorldSystemsBridge(bus, runSave, registry);
  try {
    const system = bridge.getInteractionSystem();
    const canteenDef = registry.interactions.items.metal_canteen;
    system.register({
      id: 'deposit_test_container',
      type: 'container',
      x: runSave.world.x,
      y: runSave.world.y,
      interactionRangePx: 500,
      label: { 'pt-BR': 'Caixa de teste', en: 'Test crate' },
      description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
      requiresOpenToSearch: true,
      initialOpen: true,
      searchable: false,
      contents: [
        createItemInstanceFromCatalog(
          canteenDef,
          1,
          'deposit_test_canteen',
          { discovered: true }
        ),
      ],
    });

    bus.emit('interaction:actionRequested', {
      objectId: 'deposit_test_container',
      action: 'collect',
      itemInstanceId: 'deposit_test_canteen',
    });
    assert.equal(bridge.getInventory().getSnapshot().usedSlots, 1);

    bus.emit('interaction:depositRequested', {
      objectId: 'deposit_test_container',
      instanceId: 'deposit_test_canteen',
      quantity: 1,
    });
    assert.equal(bridge.getInventory().getSnapshot().usedSlots, 0);
    const contents = system.get('deposit_test_container')!.state.contents;
    assert.equal(contents.length, 1);
    assert.equal(contents[0].itemId, 'metal_canteen');
    assert.equal(contents[0].quantity, 1);
    assert.equal(contents[0].discovered, true);
  } finally {
    bridge.dispose();
  }
});

test('real pickup is refused when the inventory is full and collected after a slot opens', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const profile = createDefaultCharacterProfile(registry);
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const canteenDef = registry.interactions.extraWorldObjects.zona1.find(
    (entry) => entry.id === 'zona1_pickup_canteen'
  )!;

  const runSave = createInitialRunSave(
    profile,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  runSave.world.x = canteenDef.x - 40;
  runSave.world.y = canteenDef.y;

  const bus = new GameEventBus();
  const refusals: string[] = [];
  bus.on('inventory:transferRefused', ({ reason }) => {
    refusals.push(reason);
  });
  const bridge = createWorldSystemsBridge(bus, runSave, registry);
  try {
    const inventory = bridge.getInventory();
    const canteenItem = registry.interactions.items.metal_canteen;
    for (let i = 0; i < registry.inventory.maxSlots; i++) {
      inventory.addTransfer({
        transferId: `fill_${i}`,
        sourceObjectId: 'test',
        sourceObjectType: 'container',
        itemId: canteenItem.id,
        instanceId: `fill_instance_${i}`,
        category: canteenItem.category,
        name: { ...canteenItem.name },
        description: { ...canteenItem.description },
        quantity: 1,
        unitWeightKg: canteenItem.weightKg,
        totalWeightKg: canteenItem.weightKg,
        stackable: false,
        sequence: i,
      });
    }
    assert.equal(inventory.getSnapshot().usedSlots, registry.inventory.maxSlots);

    bus.emit('world:input', {
      moveX: 0,
      moveY: 0,
      aimWorldX: canteenDef.x,
      aimWorldY: canteenDef.y,
      dt: 0.05,
    });
    bus.emit('interaction:primaryRequested', {});
    assert.equal(refusals[0], 'slots');
    assert.equal(bridge.getInteractionSystem().has('zona1_pickup_canteen'), true);
    assert.equal(inventory.getSnapshot().usedSlots, registry.inventory.maxSlots);

    inventory.remove('fill_instance_0');
    bus.emit('interaction:primaryRequested', {});
    assert.equal(bridge.getInteractionSystem().has('zona1_pickup_canteen'), false);
    assert.equal(inventory.getSnapshot().usedSlots, registry.inventory.maxSlots);
    assert.equal(
      inventory.getSnapshot().items.some((item) => item.itemId === 'metal_canteen'),
      true
    );
  } finally {
    bridge.dispose();
  }
});
