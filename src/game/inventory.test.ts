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

test('equipment starting compartments omit unequipped backpack and enforce compartment_not_empty', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const inv = new CharacterInventory({
    limits: registry.inventory,
    items: registry.interactions.items,
  });

  const initial = inv.getSnapshot();
  assert.equal(initial.equipped.backpack, undefined);
  assert.equal(
    initial.compartments.some((c) => c.ownerSlot === 'backpack'),
    false
  );
  assert.ok(initial.compartments.some((c) => c.ownerSlot === 'torso'));
  assert.ok(initial.compartments.some((c) => c.ownerSlot === 'legs'));

  const backpackDef = registry.interactions.items.field_backpack;
  const acceptBp = inv.addTransfer({
    transferId: 'bp_pickup_1',
    sourceObjectId: 'ground',
    sourceObjectType: 'pickup',
    itemId: backpackDef.id,
    instanceId: 'bp_inst_1',
    category: backpackDef.category,
    name: { ...backpackDef.name },
    description: { ...backpackDef.description },
    quantity: 1,
    unitWeightKg: backpackDef.weightKg,
    totalWeightKg: backpackDef.weightKg,
    stackable: false,
    sequence: 1,
  });
  assert.equal(acceptBp.acceptedQuantity, 1);

  // When 2x3 backpack doesn't fit in 2x2 pockets and backpack slot is empty, it auto-equips
  const afterEquip = inv.getSnapshot();
  assert.equal(afterEquip.equipped.backpack?.itemId, 'field_backpack');
  assert.equal(afterEquip.compartments[0].ownerSlot, 'backpack');
  assert.ok(afterEquip.maxSlots > initial.maxSlots);

  // Picking up an empty wool_hat stores it in pockets, then equipFromInventory equips it
  const hatDef = registry.interactions.items.wool_hat;
  assert.equal(
    inv.addTransfer({
      transferId: 'hat_pickup_1',
      sourceObjectId: 'crate',
      sourceObjectType: 'container',
      itemId: hatDef.id,
      instanceId: 'hat_inst_1',
      category: hatDef.category,
      name: { ...hatDef.name },
      description: { ...hatDef.description },
      quantity: 1,
      unitWeightKg: hatDef.weightKg,
      totalWeightKg: hatDef.weightKg,
      stackable: false,
      sequence: 1,
    }).acceptedQuantity,
    1
  );
  assert.equal(inv.equipFromInventory('hat_inst_1', 'head').ok, true);
  assert.equal(inv.getSnapshot().equipped.head?.itemId, 'wool_hat');

  const bandageDef = registry.interactions.items.bandage_roll;
  inv.addTransfer(
    {
      transferId: 'bandage_in_bp',
      sourceObjectId: 'crate',
      sourceObjectType: 'container',
      itemId: bandageDef.id,
      instanceId: 'bandage_bp_1',
      category: bandageDef.category,
      name: { ...bandageDef.name },
      description: { ...bandageDef.description },
      quantity: 2,
      unitWeightKg: bandageDef.weightKg,
      totalWeightKg: bandageDef.weightKg * 2,
      stackable: true,
      sequence: 2,
    },
    { compartmentId: afterEquip.compartments[0].id, x: 0, y: 0, rotated: false }
  );

  // Cannot unequip or drop backpack while its compartment contains items
  assert.deepEqual(inv.unequipToInventory('backpack'), {
    ok: false,
    reason: 'compartment_not_empty',
  });
  assert.equal(inv.removeEquipped('backpack'), null);

  // Move bandage out to torso pocket; hat unequips into torso pocket, empty backpack cannot fit in 2x2 pockets so must be dropped (removeEquipped)
  const torsoComp = afterEquip.compartments.find((c) => c.ownerSlot === 'torso')!;
  const legsComp = afterEquip.compartments.find((c) => c.ownerSlot === 'legs')!;
  const moved = inv.moveOrMergeItem('bandage_bp_1', torsoComp.id, 0, 0, false);
  assert.equal(moved.ok, true);
  assert.equal(inv.unequipToInventory('head', legsComp.id, 0, 0).ok, true);
  assert.equal(inv.getSnapshot().equipped.head, undefined);
  assert.deepEqual(inv.unequipToInventory('backpack'), {
    ok: false,
    reason: 'slots',
  });
  const removedBp = inv.removeEquipped('backpack');
  assert.equal(removedBp?.itemId, 'field_backpack');
  assert.equal(inv.getSnapshot().equipped.backpack, undefined);
  assert.equal(
    inv.getSnapshot().compartments.some((c) => c.ownerSlot === 'backpack'),
    false
  );
});

test('moveOrMergeItem, splitStack, compactCompartment, sortCompartment and spatial save round-trip work', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const inv = new CharacterInventory({
    limits: registry.inventory,
    items: registry.interactions.items,
  });

  const bandageDef = registry.interactions.items.bandage_roll;
  const canteenDef = registry.interactions.items.metal_canteen;
  const jacketComp = inv
    .getSnapshot()
    .compartments.find((c) => c.ownerSlot === 'torso')!;

  inv.addTransfer(
    {
      transferId: 'split_src_1',
      sourceObjectId: 'crate',
      sourceObjectType: 'container',
      itemId: bandageDef.id,
      instanceId: 'bandages_a',
      category: bandageDef.category,
      name: { ...bandageDef.name },
      description: { ...bandageDef.description },
      quantity: 4,
      unitWeightKg: bandageDef.weightKg,
      totalWeightKg: bandageDef.weightKg * 4,
      stackable: true,
      sequence: 1,
    },
    { compartmentId: jacketComp.id, x: 1, y: 1, rotated: false }
  );

  const splitRes = inv.splitStack('bandages_a', 1, {
    compartmentId: jacketComp.id,
    x: 0,
    y: 0,
    rotated: false,
  });
  assert.equal(splitRes.ok, true);
  const splitId = splitRes.ok ? splitRes.createdInstanceId! : '';
  assert.equal(inv.getItem('bandages_a')?.quantity, 3);
  assert.equal(inv.getItem(splitId)?.quantity, 1);

  // Merge split stack back onto bandages_a
  const mergeRes = inv.moveOrMergeItem(splitId, jacketComp.id, 1, 1, false);
  assert.deepEqual(mergeRes, { ok: true, merged: true });
  assert.equal(inv.getItem('bandages_a')?.quantity, 4);
  assert.equal(inv.getItem(splitId), undefined);

  // Add second item at bottom-right and compact toward top-left
  inv.addTransfer(
    {
      transferId: 'canteen_1',
      sourceObjectId: 'crate',
      sourceObjectType: 'container',
      itemId: canteenDef.id,
      instanceId: 'canteen_x',
      category: canteenDef.category,
      name: { ...canteenDef.name },
      description: { ...canteenDef.description },
      quantity: 1,
      unitWeightKg: canteenDef.weightKg,
      totalWeightKg: canteenDef.weightKg,
      stackable: false,
      sequence: 2,
    },
    { compartmentId: jacketComp.id, x: 2, y: 0, rotated: false }
  );
  assert.equal(inv.compactCompartment(jacketComp.id).ok, true);
  assert.equal(inv.sortCompartment(jacketComp.id).ok, true);

  // Save/load preserves exact placements and equipment
  const saved = inv.exportSaveState();
  const sanitized = sanitizeInventorySaveState(JSON.parse(JSON.stringify(saved)));
  assert.ok(sanitized);
  const reloaded = new CharacterInventory({
    limits: registry.inventory,
    items: registry.interactions.items,
    saveState: sanitized,
  });
  assert.deepEqual(
    reloaded.getPlacement('bandages_a'),
    inv.getPlacement('bandages_a')
  );
  assert.deepEqual(
    reloaded.getPlacement('canteen_x'),
    inv.getPlacement('canteen_x')
  );
  assert.equal(
    reloaded.getSnapshot().equipped.torso?.itemId,
    inv.getSnapshot().equipped.torso?.itemId
  );
});

test('inventory:dropRequested spawns persistent ground pickup and collectToPlacementRequested targets chosen pocket', async () => {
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
  const storage = new MemoryStorage();
  const bridge = createWorldSystemsBridge(bus, runSave, registry, storage);
  try {
    const inv = bridge.getInventory();
    const system = bridge.getInteractionSystem();
    const canteenDef = registry.interactions.items.metal_canteen;
    const jacketComp = inv
      .getSnapshot()
      .compartments.find((c) => c.ownerSlot === 'torso')!;

    system.register({
      id: 'crate_drop_test',
      type: 'container',
      x: runSave.world.x,
      y: runSave.world.y,
      interactionRangePx: 200,
      label: { 'pt-BR': 'Caixa', en: 'Crate' },
      description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
      requiresOpenToSearch: false,
      searchable: false,
      contents: [
        createItemInstanceFromCatalog(canteenDef, 1, 'crate_canteen_1', {
          discovered: true,
        }),
      ],
    });

    // Collect directly into chosen compartment & coordinate
    bus.emit('interaction:collectToPlacementRequested', {
      objectId: 'crate_drop_test',
      itemInstanceId: 'crate_canteen_1',
      targetCompartmentId: jacketComp.id,
      x: 1,
      y: 0,
      rotated: false,
    });
    assert.deepEqual(inv.getPlacement('crate_canteen_1'), {
      compartmentId: jacketComp.id,
      x: 1,
      y: 0,
      rotated: false,
    });

    // Drop to world ground
    bus.emit('inventory:dropRequested', { instanceId: 'crate_canteen_1' });
    assert.equal(inv.getSnapshot().usedSlots, 0);
    const dropped = system
      .getAll()
      .filter((obj) => obj.source === 'dropped' && obj.type === 'pickup');
    assert.equal(dropped.length, 1);
    assert.equal(dropped[0].state.contents[0].itemId, 'metal_canteen');

    // Save and reload in fresh bridge -> dropped pickup still exists in world
    bus.emit('save:requested', { slotIndex: 1 });
    const reloadedRun = loadSaveSlots(storage, registry)[0].runData!;
    assert.equal(reloadedRun.interactions?.dynamicObjects?.length, 1);

    const bus2 = new GameEventBus();
    const bridge2 = createWorldSystemsBridge(bus2, reloadedRun, registry, storage);
    try {
      const restoredDrop = bridge2
        .getInteractionSystem()
        .getAll()
        .find((obj) => obj.source === 'dropped');
      assert.ok(restoredDrop);
      assert.equal(restoredDrop.state.contents[0].itemId, 'metal_canteen');
    } finally {
      bridge2.dispose();
    }
  } finally {
    bridge.dispose();
  }
});

test('inHand slot holds, stacks, swaps, equips, drops, counts weight, and round-trips through saves', async () => {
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
  const storage = new MemoryStorage();
  const bridge = createWorldSystemsBridge(bus, runSave, registry, storage);
  try {
    const inv = bridge.getInventory();
    const system = bridge.getInteractionSystem();
    const canteenDef = registry.interactions.items.metal_canteen;
    const bandageDef = registry.interactions.items.bandage_roll;
    const hatDef = registry.interactions.items.wool_hat;

    system.register({
      id: 'hand_test_crate',
      type: 'container',
      x: runSave.world.x,
      y: runSave.world.y,
      interactionRangePx: 250,
      label: { 'pt-BR': 'Caixa', en: 'Crate' },
      description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
      requiresOpenToSearch: false,
      searchable: false,
      contents: [
        createItemInstanceFromCatalog(canteenDef, 1, 'hand_canteen', {
          discovered: true,
        }),
        createItemInstanceFromCatalog(hatDef, 1, 'hand_hat', {
          discovered: true,
        }),
        createItemInstanceFromCatalog(bandageDef, 2, 'hand_bandage', {
          discovered: true,
        }),
      ],
    });

    const baseWeight = inv.getTotalWeightKg();

    // Collect directly to in_hand
    bus.emit('interaction:collectToPlacementRequested', {
      objectId: 'hand_test_crate',
      itemInstanceId: 'hand_hat',
      targetCompartmentId: 'in_hand',
      x: 0,
      y: 0,
      rotated: false,
    });
    assert.equal(inv.getInHand()?.itemId, 'wool_hat');
    assert.ok(Math.abs(inv.getTotalWeightKg() - (baseWeight + hatDef.weightKg)) < 1e-6);

    // Equip directly from in_hand
    bus.emit('inventory:equipHandRequested', { targetSlot: 'head' });
    assert.equal(inv.getInHand(), null);
    assert.equal(inv.getSnapshot().equipped.head?.itemId, 'wool_hat');

    // Collect canteen to pockets, then move to hand, then deposit back from hand
    bus.emit('interaction:collectToPlacementRequested', {
      objectId: 'hand_test_crate',
      itemInstanceId: 'hand_canteen',
    });
    bus.emit('inventory:holdRequested', { instanceId: 'hand_canteen' });
    assert.equal(inv.getInHand()?.itemId, 'metal_canteen');
    assert.equal(inv.getSnapshot().usedSlots, 0);

    // Stow to pockets & hold bandage to swap canteen back to pockets cleanly
    bus.emit('interaction:collectToPlacementRequested', {
      objectId: 'hand_test_crate',
      itemInstanceId: 'hand_bandage',
    });
    bus.emit('inventory:holdRequested', { instanceId: 'hand_bandage' });
    assert.equal(inv.getInHand()?.itemId, 'bandage_roll');
    assert.equal(inv.getSnapshot().items[0].itemId, 'metal_canteen');

    // Save/load preserves inHand item
    bus.emit('save:requested', { slotIndex: 1 });
    const savedRun = loadSaveSlots(storage, registry)[0].runData!;
    assert.equal(savedRun.inventory?.inHand?.itemId, 'bandage_roll');

    const bus2 = new GameEventBus();
    const bridge2 = createWorldSystemsBridge(bus2, savedRun, registry, storage);
    try {
      const inv2 = bridge2.getInventory();
      assert.equal(inv2.getInHand()?.itemId, 'bandage_roll');
      assert.equal(inv2.getInHand()?.quantity, 2);

      // Stow from hand, then hold again and drop from hand
      bus2.emit('inventory:stowHandRequested', {});
      assert.equal(inv2.getInHand(), null);
      assert.equal(inv2.getSnapshot().usedSlots, 2);

      bus2.emit('inventory:holdRequested', { instanceId: 'hand_bandage' });
      bus2.emit('inventory:dropRequested', { inHand: true });
      assert.equal(inv2.getInHand(), null);
      assert.ok(
        bridge2
          .getInteractionSystem()
          .getAll()
          .some((obj) => obj.source === 'dropped' && obj.state.contents[0]?.itemId === 'bandage_roll')
      );
    } finally {
      bridge2.dispose();
    }
  } finally {
    bridge.dispose();
  }
});


