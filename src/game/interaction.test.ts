import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createDefaultCharacterProfile } from './characterProfile';
import { loadAndValidateContent } from './contentLoader';
import {
  ContentValidationError,
  validateInteractionsCatalog,
} from './dataValidator';
import { GameEventBus, WorldInputEvent } from './events';
import {
  InteractionSystem,
  InventoryTransferPayload,
  createItemInstanceFromCatalog,
  populateInteractionSystemFromWorld,
  rollDeterministicLoot,
} from './interaction';
import { isFixedMapWalkable } from './mapLoader';
import {
  createInitialRunSave,
  loadSaveSlots,
  sanitizeGameRunSave,
  saveRunToSlot,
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

test('InteractionSystem registers, validates, and removes objects', () => {
  const system = new InteractionSystem();
  const created = system.register({
    id: 'obj_a',
    type: 'examinable',
    x: 100,
    y: 200,
    interactionRangePx: 90,
    label: { 'pt-BR': 'Placa', en: 'Sign' },
    description: { 'pt-BR': 'Uma placa antiga.', en: 'An old sign.' },
  });

  assert.equal(created.id, 'obj_a');
  assert.equal(system.has('obj_a'), true);
  assert.equal(system.getAll().length, 1);

  assert.throws(
    () =>
      system.register({
        id: 'obj_a',
        type: 'pickup',
        x: 0,
        y: 0,
        interactionRangePx: 80,
        label: { 'pt-BR': 'Dup', en: 'Dup' },
        description: { 'pt-BR': 'Dup', en: 'Dup' },
      }),
    /Duplicate/
  );

  assert.throws(
    () =>
      system.register({
        id: 'obj_bad_range',
        type: 'pickup',
        x: 0,
        y: 0,
        interactionRangePx: 0,
        label: { 'pt-BR': 'Bad', en: 'Bad' },
        description: { 'pt-BR': 'Bad', en: 'Bad' },
      }),
    /positive/
  );

  assert.equal(system.remove('obj_a'), true);
  assert.equal(system.has('obj_a'), false);
  assert.equal(system.remove('obj_a'), false);
});

test('detectObjectsInRange and resolveTargetObject resolve closest and facing-aligned target deterministically', () => {
  const system = new InteractionSystem({ facingTiebreakEpsilonPx: 16 });
  system.registerMany([
    {
      id: 'far_item',
      type: 'pickup',
      x: 500,
      y: 0,
      interactionRangePx: 100,
      label: { 'pt-BR': 'Longe', en: 'Far' },
      description: { 'pt-BR': 'Fora de alcance', en: 'Out of reach' },
    },
    {
      id: 'behind_close',
      type: 'container',
      x: -50,
      y: 0,
      interactionRangePx: 100,
      label: { 'pt-BR': 'Atrás', en: 'Behind' },
      description: { 'pt-BR': 'Caixa atrás', en: 'Crate behind' },
    },
    {
      id: 'front_slightly_further',
      type: 'pickup',
      x: 60,
      y: 0,
      interactionRangePx: 100,
      label: { 'pt-BR': 'Frente', en: 'Front' },
      description: { 'pt-BR': 'Item à frente', en: 'Item ahead' },
    },
  ]);

  // Facing right (angle 0): front object is within epsilon (60 <= 50 + 16) and directly in front
  const actorRight = { x: 0, y: 0, facingAngle: 0 };
  const detectedRight = system.detectObjectsInRange(actorRight);
  assert.deepEqual(
    detectedRight.map((d) => d.object.id),
    ['behind_close', 'front_slightly_further']
  );
  assert.equal(
    system.resolveTargetObject(actorRight)?.object.id,
    'front_slightly_further'
  );

  // Facing left (angle PI): behind_close is both closer and directly ahead
  const actorLeft = { x: 0, y: 0, facingAngle: Math.PI };
  assert.equal(
    system.resolveTargetObject(actorLeft)?.object.id,
    'behind_close'
  );

  // Farther separation beyond epsilon picks strictly closest object
  system.register({
    id: 'very_close_behind',
    type: 'examinable',
    x: -20,
    y: 0,
    interactionRangePx: 100,
    label: { 'pt-BR': 'Colado', en: 'Adjacent' },
    description: { 'pt-BR': 'Muito próximo', en: 'Very close' },
  });
  assert.equal(
    system.resolveTargetObject(actorRight)?.object.id,
    'very_close_behind'
  );
});

test('out-of-range objects return no actions and reject mutations cleanly', () => {
  const system = new InteractionSystem();
  system.register({
    id: 'crate_far',
    type: 'container',
    x: 400,
    y: 400,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Caixote', en: 'Crate' },
    description: { 'pt-BR': 'Caixote distante', en: 'Distant crate' },
  });

  const actor = { x: 0, y: 0, facingAngle: 0 };
  assert.deepEqual(system.getAvailableActions(actor, 'crate_far'), []);

  const outcome = system.performAction(actor, 'crate_far', 'open');
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'out_of_range');
  assert.equal(system.get('crate_far')?.state.open, false);
});

test('non-searchable containers support open, close, examine, and sequential item collection with inventory transfer payloads', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );

  const system = new InteractionSystem();
  const canteen = createItemInstanceFromCatalog(
    registry.interactions.items.metal_canteen,
    1,
    'inst_canteen'
  );
  const ration = createItemInstanceFromCatalog(
    registry.interactions.items.protein_ration,
    2,
    'inst_ration'
  );

  system.register({
    id: 'chest_1',
    type: 'container',
    x: 100,
    y: 100,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Mochila', en: 'Backpack' },
    description: { 'pt-BR': 'Mochila fechada.', en: 'Closed pack.' },
    examineText: { 'pt-BR': 'Zíper intacto.', en: 'Intact zipper.' },
    contents: [canteen, ration],
  });

  const actor = { x: 120, y: 100, facingAngle: Math.PI };

  // Closed container exposes open + examine, rejects collect
  assert.deepEqual(
    system.getAvailableActions(actor, 'chest_1').map((a) => a.action),
    ['open', 'examine']
  );
  const blockedCollect = system.performAction(actor, 'chest_1', 'collect');
  assert.equal(blockedCollect.ok, false);
  assert.equal(blockedCollect.reason, 'container_closed');

  // Examine updates examined flag
  const exam = system.performAction(actor, 'chest_1', 'examine');
  assert.equal(exam.ok, true);
  assert.equal(system.get('chest_1')?.state.examined, true);

  // Open reveals contents and changes actions
  const openOutcome = system.performAction(actor, 'chest_1', 'open');
  assert.equal(openOutcome.ok, true);
  assert.equal(system.get('chest_1')?.state.open, true);
  assert.deepEqual(
    system.getAvailableActions(actor, 'chest_1').map((a) => a.action),
    ['collect', 'close', 'examine']
  );

  // Double open rejected
  const dupOpen = system.performAction(actor, 'chest_1', 'open');
  assert.equal(dupOpen.ok, false);
  assert.equal(dupOpen.reason, 'action_unavailable');

  // Collect specific item (ration)
  const takeRation = system.performAction(
    actor,
    'chest_1',
    'collect',
    'inst_ration'
  );
  assert.equal(takeRation.ok, true);
  assert.equal(takeRation.transferredItems.length, 1);
  assert.equal(takeRation.transferredItems[0].itemId, 'protein_ration');
  assert.equal(takeRation.transferredItems[0].quantity, 2);
  assert.equal(takeRation.transferredItems[0].totalWeightKg, 0.56);
  assert.equal(system.get('chest_1')?.state.contents.length, 1);

  // Collect remaining item via default (first item)
  const takeCanteen = system.performAction(actor, 'chest_1', 'collect');
  assert.equal(takeCanteen.ok, true);
  assert.equal(takeCanteen.transferredItems[0].itemId, 'metal_canteen');
  assert.equal(system.get('chest_1')?.state.contents.length, 0);

  // Primary action when open & empty becomes close; collect fails with empty_container
  const emptyCollect = system.performAction(actor, 'chest_1', 'collect');
  assert.equal(emptyCollect.ok, false);
  assert.equal(emptyCollect.reason, 'empty_container');
  assert.deepEqual(
    system.getAvailableActions(actor, 'chest_1').map((a) => a.action),
    ['close', 'examine']
  );

  const closeOutcome = system.performAction(actor, 'chest_1', 'close');
  assert.equal(closeOutcome.ok, true);
  assert.equal(system.get('chest_1')?.state.open, false);

  // Consume transfer queue
  const queued = system.consumePendingTransfers();
  assert.equal(queued.length, 2);
  assert.equal(system.getPendingTransfers().length, 0);
});

test('searchable containers progressively uncover items over time and strictly block collecting undiscovered items', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );

  const system = new InteractionSystem();
  const bandage = createItemInstanceFromCatalog(
    registry.interactions.items.bandage_roll, // 0.75s
    1,
    'inst_bandage'
  );
  const ration = createItemInstanceFromCatalog(
    registry.interactions.items.protein_ration, // 0.90s
    1,
    'inst_ration'
  );
  const pouch = createItemInstanceFromCatalog(
    registry.interactions.items.first_aid_pouch, // 1.40s
    1,
    'inst_pouch'
  );

  system.register({
    id: 'pack_1',
    type: 'container',
    x: 100,
    y: 100,
    interactionRangePx: 96,
    label: { 'pt-BR': 'Mochila', en: 'Pack' },
    description: { 'pt-BR': 'Mochila.', en: 'Pack.' },
    searchable: true,
    requiresOpenToSearch: true,
    searchBaseDurationSec: 1.0,
    searchPerItemMultiplier: 1.0,
    emptySearchDurationSec: 1.4,
    minSearchDurationSec: 1.2,
    contents: [bandage, ration, pouch],
  });

  const actor = { x: 100, y: 110, facingAngle: -Math.PI / 2 };

  // Initially closed & unsearched; open reveals zero discovered contents
  assert.equal(system.performAction(actor, 'pack_1', 'open').ok, true);
  const snapBefore = system.getSnapshot(actor);
  assert.equal(snapBefore.target?.searchStatus, 'unsearched');
  assert.equal(snapBefore.target?.contents.length, 0);
  assert.equal(snapBefore.target?.undiscoveredCount, 3);
  assert.equal(snapBefore.target?.primaryAction, 'search');

  // Cannot collect undiscovered items even by explicit instanceId
  const blockedDefault = system.performAction(actor, 'pack_1', 'collect');
  assert.equal(blockedDefault.ok, false);
  assert.equal(blockedDefault.reason, 'item_undiscovered');
  const blockedExplicit = system.performAction(
    actor,
    'pack_1',
    'collect',
    'inst_pouch'
  );
  assert.equal(blockedExplicit.ok, false);
  assert.equal(blockedExplicit.reason, 'item_undiscovered');

  // Start searching
  assert.equal(system.performAction(actor, 'pack_1', 'search').ok, true);
  assert.equal(system.getSnapshot(actor).target?.primaryAction, 'pause_search');

  // Before first item reveal (1.0 + 0.75 = 1.75s): 1.2s reveals nothing yet
  const t1 = system.tickSearch(actor, 1.2);
  assert.equal(t1.revealedItems.length, 0);
  assert.equal(system.getSnapshot(actor).target?.contents.length, 0);

  // Advance +0.6s -> 1.8s reveals bandage_roll only
  const t2 = system.tickSearch(actor, 0.6);
  assert.equal(t2.revealedItems.length, 1);
  assert.equal(t2.revealedItems[0].item.instanceId, 'inst_bandage');
  assert.equal(system.getSnapshot(actor).target?.contents.length, 1);
  assert.equal(system.getSnapshot(actor).target?.undiscoveredCount, 2);

  // Undiscovered second item still rejected, discovered first item collectible mid-search
  assert.equal(
    system.performAction(actor, 'pack_1', 'collect', 'inst_ration').reason,
    'item_undiscovered'
  );
  assert.equal(
    system.performAction(actor, 'pack_1', 'collect', 'inst_bandage').ok,
    true
  );

  // Advance +1.0s -> 2.8s (> 2.65s) reveals ration; +1.3s -> 4.1s completes search and reveals pouch
  const t3 = system.tickSearch(actor, 1.0);
  assert.equal(t3.revealedItems.length, 1);
  assert.equal(t3.revealedItems[0].item.instanceId, 'inst_ration');

  const t4 = system.tickSearch(actor, 1.3);
  assert.equal(t4.revealedItems.length, 1);
  assert.equal(t4.revealedItems[0].item.instanceId, 'inst_pouch');
  assert.deepEqual(t4.completedObjectIds, ['pack_1']);
  assert.equal(system.getSnapshot(actor).target?.searchStatus, 'completed');
  assert.equal(system.getSnapshot(actor).target?.undiscoveredCount, 0);
  assert.equal(system.getSnapshot(actor).target?.contents.length, 2);
});

test('search interruptions (manual pause, close, out_of_range, world_event) preserve progress and resume deterministically', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );
  const system = new InteractionSystem({
    pauseOnOutOfRange: true,
    pauseOnClose: true,
  });

  system.register({
    id: 'case_1',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 90,
    label: { 'pt-BR': 'Mala', en: 'Case' },
    description: { 'pt-BR': 'Mala rígida.', en: 'Hard case.' },
    searchable: true,
    requiresOpenToSearch: true,
    searchBaseDurationSec: 1.0,
    searchPerItemMultiplier: 1.0,
    emptySearchDurationSec: 1.5,
    contents: [
      createItemInstanceFromCatalog(
        registry.interactions.items.water_bottle,
        1,
        'bottle_1'
      ),
      createItemInstanceFromCatalog(
        registry.interactions.items.canned_beans,
        1,
        'beans_1'
      ),
    ],
  });

  const nearActor = { x: 20, y: 0, facingAngle: Math.PI };
  system.performAction(nearActor, 'case_1', 'open');
  system.performAction(nearActor, 'case_1', 'search');

  // Reach 2.0s (> 1.0 + 0.95s bottle reveal, < 3.2s beans reveal)
  system.tickSearch(nearActor, 2.0);
  assert.equal(system.getSnapshot(nearActor).target?.contents.length, 1);

  // 1) Manual pause preserves 2.0s and discovered bottle
  assert.equal(
    system.performAction(nearActor, 'case_1', 'pause_search').ok,
    true
  );
  assert.equal(system.get('case_1')?.state.searchStatus, 'paused');
  const frozenTick = system.tickSearch(nearActor, 1.0);
  assert.equal(frozenTick.changed, false);
  assert.equal(system.get('case_1')?.state.searchProgressSec, 2.0);

  // Resume & close pauses automatically without losing discovered bottle
  assert.equal(system.performAction(nearActor, 'case_1', 'search').ok, true);
  assert.equal(system.performAction(nearActor, 'case_1', 'close').ok, true);
  assert.equal(system.get('case_1')?.state.searchStatus, 'paused');
  assert.equal(system.get('case_1')?.state.searchProgressSec, 2.0);

  // Open again, resume search, then walk out of range -> auto-pauses
  assert.equal(system.performAction(nearActor, 'case_1', 'open').ok, true);
  assert.equal(system.performAction(nearActor, 'case_1', 'search').ok, true);
  const farActor = { x: 180, y: 0, facingAngle: 0 };
  const outTick = system.tickSearch(farActor, 0.5);
  assert.deepEqual(outTick.pausedObjectIds, ['case_1']);
  assert.equal(system.get('case_1')?.state.searchStatus, 'paused');
  assert.equal(system.get('case_1')?.state.searchProgressSec, 2.0);

  // External pauseActiveSearches hook also pauses active searches
  assert.equal(system.performAction(nearActor, 'case_1', 'search').ok, true);
  assert.deepEqual(system.pauseActiveSearches('world_event'), ['case_1']);
  assert.equal(system.get('case_1')?.state.searchStatus, 'paused');

  // Resume & finish remaining 1.2s without duplicating bottle_1
  assert.equal(system.performAction(nearActor, 'case_1', 'search').ok, true);
  const finishTick = system.tickSearch(nearActor, 1.5);
  assert.deepEqual(finishTick.completedObjectIds, ['case_1']);
  assert.equal(system.getSnapshot(nearActor).target?.contents.length, 2);
});

test('empty searchable containers do not reveal emptiness early and complete cleanly', () => {
  const system = new InteractionSystem();
  system.register({
    id: 'empty_bag',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 90,
    label: { 'pt-BR': 'Mala vazia', en: 'Empty bag' },
    description: { 'pt-BR': 'Mala.', en: 'Bag.' },
    searchable: true,
    requiresOpenToSearch: true,
    emptySearchDurationSec: 1.8,
    minSearchDurationSec: 1.2,
    contents: [],
  });

  const actor = { x: 0, y: 0, facingAngle: 0 };
  system.performAction(actor, 'empty_bag', 'open');
  assert.equal(system.getSnapshot(actor).target?.searchStatus, 'unsearched');
  assert.equal(system.getSnapshot(actor).target?.primaryAction, 'search');

  system.performAction(actor, 'empty_bag', 'search');
  system.tickSearch(actor, 0.9);
  assert.equal(system.getSnapshot(actor).target?.searchStatus, 'searching');
  assert.equal(system.getSnapshot(actor).target?.searchProgressRatio, 0.5);

  system.tickSearch(actor, 0.95);
  const snapDone = system.getSnapshot(actor);
  assert.equal(snapDone.target?.searchStatus, 'completed');
  assert.equal(snapDone.target?.contents.length, 0);
  assert.equal(snapDone.target?.primaryAction, 'close');
});

test('wreckage containers skip open/close, vary search timing by container type, and support SearchModifierContext hooks', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const fixedMap = registry.maps?.zona1;
  assert.ok(fixedMap);

  const worldSys = new InteractionSystem();
  populateInteractionSystemFromWorld(worldSys, {
    zone: zona1,
    interactions: registry.interactions,
    fixedMap,
  });

  const fuselage = worldSys.get('zona1_part_0_fus')!;
  const wing = worldSys.get('zona1_part_1_wing')!;
  const emptySide = worldSys.get('zona1_bag_empty_side')!;
  assert.ok(fuselage);
  assert.ok(wing);
  assert.ok(emptySide);
  assert.equal(fuselage.state.requiresOpenToSearch, false);
  assert.equal(fuselage.state.open, true);
  assert.equal(fuselage.state.searchable, true);
  assert.equal(emptySide.state.contents.length, 0);
  assert.equal(emptySide.state.searchStatus, 'unsearched');

  // Fuselage does not accept open/close and exposes search directly as primary
  const fusActor = { x: fuselage.x + 20, y: fuselage.y, facingAngle: Math.PI };
  assert.equal(
    worldSys.performAction(fusActor, fuselage.id, 'open').reason,
    'action_unavailable'
  );
  assert.equal(
    worldSys.performAction(fusActor, fuselage.id, 'close').reason,
    'action_unavailable'
  );
  assert.deepEqual(
    worldSys.getAvailableActions(fusActor, fuselage.id).map((a) => a.action),
    ['search', 'examine']
  );

  // Backpack profile searches noticeably faster per item than large suitcase
  const packTmpl = registry.interactions.objectTemplates.mochila;
  const bigBagTmpl = registry.interactions.objectTemplates.mala_grande;
  assert.ok(packTmpl.searchProfile && bigBagTmpl.searchProfile);
  assert.ok(
    packTmpl.searchProfile.baseDurationSec <
      bigBagTmpl.searchProfile.baseDurationSec
  );
  assert.ok(
    packTmpl.searchProfile.perItemMultiplier <
      bigBagTmpl.searchProfile.perItemMultiplier
  );

  // Extensibility hook: speedMultiplier + discoveryConditionTag + searcherId
  const modSys = new InteractionSystem();
  modSys.register({
    id: 'locked_pack',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 100,
    label: { 'pt-BR': 'Mochila', en: 'Pack' },
    description: { 'pt-BR': 'Com bolso oculto.', en: 'Hidden pocket.' },
    searchable: true,
    requiresOpenToSearch: false,
    searchBaseDurationSec: 1.0,
    searchPerItemMultiplier: 1.0,
    emptySearchDurationSec: 1.0,
    contents: [
      createItemInstanceFromCatalog(
        registry.interactions.items.water_bottle,
        1,
        'norm_item'
      ),
      createItemInstanceFromCatalog(
        registry.interactions.items.field_compass,
        1,
        'secret_item',
        { discoveryConditionTag: 'trait_observador' }
      ),
    ],
  });

  const npcActor = { x: 10, y: 0, facingAngle: Math.PI, actorId: 'npc_alex' };
  modSys.performAction(npcActor, 'locked_pack', 'search');
  // At 2x speed, 1.5s elapsed ticks 3.0s progress -> finishes > (1.0 + 0.95 + 1.05 = 3.0s)
  // Without 'trait_observador', secret_item stays hidden even at completion!
  const doneNoTag = modSys.tickSearch(
    npcActor,
    1.5,
    { isPaused: false },
    { searchSpeedMultiplier: 2, searcherId: 'npc_alex' }
  );
  assert.deepEqual(doneNoTag.completedObjectIds, ['locked_pack']);
  assert.equal(modSys.getSnapshot(npcActor).target?.contents.length, 1);
});

test('collecting a loose pickup transfers its item and permanently removes it from the world', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );

  const system = new InteractionSystem();
  system.register({
    id: 'loose_compass',
    type: 'pickup',
    x: 200,
    y: 200,
    interactionRangePx: 84,
    label: { 'pt-BR': 'Bússola', en: 'Compass' },
    description: { 'pt-BR': 'No chão.', en: 'On the ground.' },
    contents: [
      createItemInstanceFromCatalog(
        registry.interactions.items.field_compass,
        1,
        'compass_1'
      ),
    ],
  });

  const actor = { x: 220, y: 200, facingAngle: Math.PI };
  assert.deepEqual(
    system.getAvailableActions(actor, 'loose_compass').map((a) => a.action),
    ['collect', 'examine']
  );
  assert.equal(
    system.performAction(actor, 'loose_compass', 'open').reason,
    'action_unavailable'
  );

  // Examining leaves pickup available in world
  assert.equal(system.performAction(actor, 'loose_compass', 'examine').ok, true);
  assert.equal(system.has('loose_compass'), true);

  // Collecting removes it logically & visually
  const collected = system.performAction(actor, 'loose_compass', 'collect');
  assert.equal(collected.ok, true);
  assert.equal(collected.objectRemoved, true);
  assert.equal(collected.transferredItems[0].itemId, 'field_compass');
  assert.equal(system.has('loose_compass'), false);
  assert.equal(system.detectObjectsInRange(actor).length, 0);
  assert.equal(system.getVisualEntries().length, 0);
  assert.equal(
    system.performAction(actor, 'loose_compass', 'collect').reason,
    'not_found'
  );
});

test('examinable objects reject open, close, and collect cleanly', () => {
  const system = new InteractionSystem();
  system.register({
    id: 'plaque_1',
    type: 'examinable',
    x: 50,
    y: 50,
    interactionRangePx: 110,
    label: { 'pt-BR': 'Placa', en: 'Plaque' },
    description: { 'pt-BR': 'Inscrição.', en: 'Inscription.' },
  });
  const actor = { x: 50, y: 70, facingAngle: -Math.PI / 2 };

  assert.deepEqual(
    system.getAvailableActions(actor, 'plaque_1').map((a) => a.action),
    ['examine']
  );
  assert.equal(
    system.performAction(actor, 'plaque_1', 'open').reason,
    'action_unavailable'
  );
  assert.equal(
    system.performAction(actor, 'plaque_1', 'close').reason,
    'action_unavailable'
  );
  assert.equal(
    system.performAction(actor, 'plaque_1', 'collect').reason,
    'action_unavailable'
  );
  assert.equal(system.performAction(actor, 'plaque_1', 'examine').ok, true);
});

test('deterministic loot generation and target selection produce identical results across runs', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );

  const rollA = rollDeterministicLoot(
    registry.interactions,
    'bagagem_aviao',
    'zona1_bag_0'
  );
  const rollB = rollDeterministicLoot(
    registry.interactions,
    'bagagem_aviao',
    'zona1_bag_0'
  );
  assert.deepEqual(rollA, rollB);
  assert.ok(rollA.length >= 1);
});

test('interaction persistence exports active/partial searches, saves to slots, preserves discovered items, and supports legacy saves', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );
  const profile = createDefaultCharacterProfile(registry);
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const fixedMap = registry.maps?.zona1;
  assert.ok(fixedMap);

  const sys1 = new InteractionSystem();
  populateInteractionSystemFromWorld(sys1, {
    zone: zona1,
    interactions: registry.interactions,
    fixedMap,
  });

  // Collect loose canteen
  const canteen = sys1.get('zona1_pickup_canteen')!;
  const takeCanteen = sys1.performAction(
    { x: canteen.x, y: canteen.y, facingAngle: 0 },
    canteen.id,
    'collect'
  );
  assert.equal(takeCanteen.ok, true);

  // Searchable bag (zona1_bag_2): open, reject premature collect, search partially, collect 1st discovered item
  const bag2 = sys1.get('zona1_bag_2')!;
  assert.ok(bag2.state.contents.length >= 2);
  assert.equal(bag2.state.searchable, true);
  assert.equal(bag2.state.searchStatus, 'unsearched');
  const initialCount = bag2.state.contents.length;
  const firstRevealAt = bag2.state.contents[0].revealTimeSec;
  const secondRevealAt = bag2.state.contents[1].revealTimeSec;
  const bagActor = { x: bag2.x, y: bag2.y, facingAngle: 0 };

  sys1.performAction(bagActor, bag2.id, 'examine');
  sys1.performAction(bagActor, bag2.id, 'open');
  assert.equal(
    sys1.performAction(
      bagActor,
      bag2.id,
      'collect',
      bag2.state.contents[0].instanceId
    ).reason,
    'item_undiscovered'
  );

  // Start searching and step past first item reveal, before second item reveal
  assert.equal(sys1.performAction(bagActor, bag2.id, 'search').ok, true);
  const stepSec = Math.min(
    secondRevealAt - 0.05,
    firstRevealAt + 0.05
  );
  sys1.tickSearch(bagActor, stepSec);
  assert.equal(sys1.getSnapshot(bagActor).target?.contents.length, 1);

  // Collect the discovered first item while search is still in progress
  const collectFirst = sys1.performAction(
    bagActor,
    bag2.id,
    'collect',
    bag2.state.contents[0].instanceId
  );
  assert.equal(collectFirst.ok, true);

  const save = createInitialRunSave(
    profile,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  save.interactions = sys1.exportSaveState();
  // Active search is saved normalized as 'paused'
  assert.equal(save.interactions.objects[bag2.id].searchStatus, 'paused');

  const storage = new MemoryStorage();
  const initialSlots = loadSaveSlots(storage, registry);
  saveRunToSlot(initialSlots, 1, save, storage, '2026-12-08T12:00:00Z');
  const reloadedSlots = loadSaveSlots(storage, registry);
  const loadedRun = reloadedSlots[0].runData!;
  assert.ok(loadedRun.interactions);

  const sys2 = new InteractionSystem();
  populateInteractionSystemFromWorld(sys2, {
    zone: zona1,
    interactions: registry.interactions,
    fixedMap,
    saveState: loadedRun.interactions,
  });

  assert.equal(sys2.has('zona1_pickup_canteen'), false);
  const restoredBag = sys2.get('zona1_bag_2')!;
  assert.equal(restoredBag.state.open, true);
  assert.equal(restoredBag.state.examined, true);
  assert.equal(restoredBag.state.searchStatus, 'paused');
  assert.ok(Math.abs(restoredBag.state.searchProgressSec - stepSec) < 0.002);
  assert.equal(restoredBag.state.contents.length, initialCount - 1);
  assert.equal(sys2.getSnapshot(bagActor).target?.contents.length, 0);

  // Resuming finishes remaining items without re-rolling
  assert.equal(sys2.performAction(bagActor, bag2.id, 'search').ok, true);
  sys2.tickSearch(bagActor, restoredBag.state.searchTotalSec);
  const finalSnap = sys2.getSnapshot(bagActor);
  assert.equal(finalSnap.target?.searchStatus, 'completed');
  assert.equal(finalSnap.target?.contents.length, initialCount - 1);

  // Legacy save without interactions sanitizes cleanly without throwing
  const legacyRaw = JSON.parse(JSON.stringify(save));
  delete legacyRaw.interactions;
  const sanitizedLegacy = sanitizeGameRunSave(legacyRaw, registry);
  assert.ok(sanitizedLegacy);
  assert.equal(sanitizedLegacy.interactions, undefined);
});

test('zona1 extra objects are walkable and createWorldSystemsBridge freezes WorldClock & container search on world:pauseChanged', async () => {
  const registry = await loadAndValidateContent(
    fsTextFetcher,
    fsBinaryFetcher
  );
  const fixedMap = registry.maps?.zona1;
  assert.ok(fixedMap);

  const canteenDef = registry.interactions.extraWorldObjects.zona1.find(
    (e) => e.id === 'zona1_pickup_canteen'
  )!;
  const aidDef = registry.interactions.extraWorldObjects.zona1.find(
    (e) => e.id === 'zona1_pickup_first_aid'
  )!;
  const emptyBagDef = registry.interactions.extraWorldObjects.zona1.find(
    (e) => e.id === 'zona1_bag_empty_side'
  )!;
  assert.equal(isFixedMapWalkable(fixedMap, canteenDef.x, canteenDef.y), true);
  assert.equal(isFixedMapWalkable(fixedMap, aidDef.x, aidDef.y), true);
  assert.equal(isFixedMapWalkable(fixedMap, emptyBagDef.x, emptyBagDef.y), true);

  const profile = createDefaultCharacterProfile(registry);
  const zona1 = registry.zones.zones.find((z) => z.id === 'zona1')!;
  const runSave = createInitialRunSave(
    profile,
    'normal',
    { death: 'last_save', itemsOnDeath: 'keep', saving: 'free' },
    zona1
  );
  // Place survivor beside canteen
  runSave.world.x = canteenDef.x - 40;
  runSave.world.y = canteenDef.y;

  const bus = new GameEventBus();
  const storage = new MemoryStorage();
  const snapshots: string[] = [];
  const transfers: InventoryTransferPayload[] = [];
  let visualEvents = 0;

  bus.on('interaction:stateUpdated', (snap) => {
    snapshots.push(snap.target?.id ?? 'none');
  });
  bus.on('interaction:itemTransferred', (transfer) => {
    transfers.push(transfer);
  });
  bus.on('interaction:worldObjectsChanged', () => {
    visualEvents += 1;
  });

  const bridge = createWorldSystemsBridge(bus, runSave, registry, storage);
  try {
    const stepInput: WorldInputEvent = {
      moveX: 0,
      moveY: 0,
      aimWorldX: canteenDef.x,
      aimWorldY: canteenDef.y,
      dt: 0.04,
    };
    bus.emit('world:input', stepInput);
    assert.equal(snapshots[snapshots.length - 1], 'zona1_pickup_canteen');

    // Trigger primary interaction (E): collect pickup
    bus.emit('interaction:primaryRequested', {});
    assert.equal(transfers.length, 1);
    assert.equal(transfers[0].itemId, 'metal_canteen');
    assert.equal(visualEvents, 1);
    assert.equal(snapshots[snapshots.length - 1], 'none');
    assert.ok(
      bridge
        .getRunSave()
        .interactions?.removedObjectIds.includes('zona1_pickup_canteen')
    );

    // Move directly onto fuselage and test live search + pause freeze
    const fus = bridge.getInteractionSystem().get('zona1_part_0_fus')!;
    const fusSave = {
      ...bridge.getRunSave(),
      world: {
        ...bridge.getRunSave().world,
        x: fus.x + 20,
        y: fus.y,
      },
    };
    const bridge2 = createWorldSystemsBridge(bus, fusSave, registry, storage);
    try {
      bus.emit('world:input', {
        moveX: 0,
        moveY: 0,
        aimWorldX: fus.x,
        aimWorldY: fus.y,
        dt: 0.05,
      });
      // Primary action on wreckage starts search directly
      bus.emit('interaction:primaryRequested', {});
      assert.equal(
        bridge2.getInteractionSystem().get('zona1_part_0_fus')?.state.searchStatus,
        'searching'
      );

      for (let i = 0; i < 10; i++) {
        bus.emit('world:input', {
          moveX: 0,
          moveY: 0,
          aimWorldX: fus.x,
          aimWorldY: fus.y,
          dt: 0.05,
        });
      }
      const clockBeforePause = bridge2.getWorldClock().getElapsedSeconds();
      const progBeforePause = bridge2
        .getInteractionSystem()
        .get('zona1_part_0_fus')!.state.searchProgressSec;
      assert.ok(progBeforePause > 0.4);

      // Pausing freezes WorldClock and search progress cleanly
      bus.emit('world:pauseChanged', { paused: true });
      for (let i = 0; i < 10; i++) {
        bus.emit('world:input', {
          moveX: 0,
          moveY: 0,
          aimWorldX: fus.x,
          aimWorldY: fus.y,
          dt: 0.05,
        });
      }
      assert.equal(
        bridge2.getWorldClock().getElapsedSeconds(),
        clockBeforePause
      );
      assert.equal(
        bridge2.getInteractionSystem().get('zona1_part_0_fus')!.state
          .searchProgressSec,
        progBeforePause
      );

      // Unpausing resumes cleanly
      bus.emit('world:pauseChanged', { paused: false });
      bus.emit('world:input', {
        moveX: 0,
        moveY: 0,
        aimWorldX: fus.x,
        aimWorldY: fus.y,
        dt: 0.05,
      });
      assert.ok(
        bridge2.getInteractionSystem().get('zona1_part_0_fus')!.state
          .searchProgressSec > progBeforePause
      );
    } finally {
      bridge2.dispose();
    }
  } finally {
    bridge.dispose();
  }
});

test('depositItem puts stacks back into an open container and merges compatible stacks', () => {
  const system = new InteractionSystem();
  system.register({
    id: 'crate_deposit',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 60,
    label: { 'pt-BR': 'Caixa', en: 'Crate' },
    description: { 'pt-BR': 'Uma caixa.', en: 'A crate.' },
    requiresOpenToSearch: true,
    searchable: false,
    contents: [],
  });
  const actor = { x: 0, y: 0, facingAngle: 0, actorId: 'player' };
  const bandage = {
    itemId: 'bandage_roll',
    category: 'medical' as const,
    name: { 'pt-BR': 'Atadura', en: 'Bandage' },
    description: { 'pt-BR': 'Gaze.', en: 'Gauze.' },
    quantity: 1,
    unitWeightKg: 0.12,
    stackable: true,
    maxStack: 5,
  };

  assert.equal(
    system.depositItem('crate_deposit', bandage, 1, actor).reason,
    'container_closed'
  );
  assert.equal(system.performAction(actor, 'crate_deposit', 'open').ok, true);
  assert.equal(
    system.depositItem('crate_deposit', bandage, 1, { ...actor, x: 100 }).reason,
    'out_of_range'
  );

  assert.equal(
    system.depositItem('crate_deposit', bandage, 2, actor).depositedQuantity,
    2
  );
  assert.equal(
    system.depositItem('crate_deposit', bandage, 1, actor).depositedQuantity,
    1
  );
  const contents = system.get('crate_deposit')!.state.contents;
  assert.equal(contents.length, 1);
  assert.equal(contents[0].quantity, 3);
  assert.equal(contents[0].discovered, true);

  const canteen = {
    itemId: 'metal_canteen',
    category: 'water' as const,
    name: { 'pt-BR': 'Cantil', en: 'Canteen' },
    description: { 'pt-BR': 'Água.', en: 'Water.' },
    quantity: 1,
    unitWeightKg: 0.45,
    stackable: false,
  };
  system.depositItem('crate_deposit', canteen, 1, actor);
  assert.equal(system.get('crate_deposit')!.state.contents.length, 2);
});

test('validateInteractionsCatalog reports file and field on invalid search configuration', async () => {
  const raw = JSON.parse(await fsTextFetcher('data/interactions.json'));

  const badDefaults = JSON.parse(JSON.stringify(raw));
  badDefaults.defaults.search.defaultItemRevealSec = 0;
  assert.throws(
    () => validateInteractionsCatalog(badDefaults),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/interactions.json' &&
      err.field === 'defaults.search.defaultItemRevealSec'
  );

  const badProfile = JSON.parse(JSON.stringify(raw));
  badProfile.objectTemplates.mochila.searchProfile.perItemMultiplier = -1;
  assert.throws(
    () => validateInteractionsCatalog(badProfile),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/interactions.json' &&
      err.field === 'objectTemplates.mochila.searchProfile.perItemMultiplier'
  );
});

test('depositItem never exceeds maxStack and splits remaining units into valid stacks', () => {
  const system = new InteractionSystem();
  system.register({
    id: 'crate_stack_limit',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 60,
    label: { 'pt-BR': 'Caixa', en: 'Crate' },
    description: { 'pt-BR': 'Uma caixa.', en: 'A crate.' },
    requiresOpenToSearch: false,
    searchable: false,
    contents: [{
      instanceId: 'existing_bandage',
      itemId: 'bandage_roll',
      category: 'medical',
      name: { 'pt-BR': 'Atadura', en: 'Bandage' },
      description: { 'pt-BR': 'Gaze.', en: 'Gauze.' },
      quantity: 4,
      unitWeightKg: 0.12,
      stackable: true,
      discovered: true,
      revealTimeSec: 0,
    }],
  });
  const bandage = {
    itemId: 'bandage_roll',
    category: 'medical' as const,
    name: { 'pt-BR': 'Atadura', en: 'Bandage' },
    description: { 'pt-BR': 'Gaze.', en: 'Gauze.' },
    quantity: 8,
    unitWeightKg: 0.12,
    stackable: true,
    maxStack: 5,
  };

  const outcome = system.depositItem(
    'crate_stack_limit',
    bandage,
    8,
    { x: 0, y: 0, facingAngle: 0, actorId: 'player' }
  );

  assert.equal(outcome.ok, true);
  assert.equal(outcome.depositedQuantity, 8);
  const stacks = system.get('crate_stack_limit')!.state.contents;
  assert.deepEqual(stacks.map((entry) => entry.quantity), [5, 5, 2]);
  assert.ok(stacks.every((entry) => entry.quantity <= 5));
});

test('containerGridSlots masks undiscovered items without leaking identity and supports focusSearchItem', () => {
  const system = new InteractionSystem();
  const actor = { x: 0, y: 0, facingAngle: 0, actorId: 'player' };
  system.register({
    id: 'search_grid_box',
    type: 'container',
    x: 0,
    y: 0,
    interactionRangePx: 80,
    label: { 'pt-BR': 'Caixa', en: 'Crate' },
    description: { 'pt-BR': 'Caixa.', en: 'Crate.' },
    searchable: true,
    requiresOpenToSearch: true,
    containerCols: 5,
    containerRows: 4,
    searchBaseDurationSec: 0.4,
    searchPerItemMultiplier: 1,
    contents: [
      {
        instanceId: 'hidden_first',
        itemId: 'bandage_roll',
        category: 'medical',
        name: { 'pt-BR': 'Atadura', en: 'Bandage' },
        description: { 'pt-BR': 'Gaze.', en: 'Gauze.' },
        quantity: 1,
        unitWeightKg: 0.12,
        stackable: true,
        gridWidth: 1,
        gridHeight: 1,
        discovered: false,
        revealTimeSec: 0,
        searchRevealSec: 1.0,
      },
      {
        instanceId: 'hidden_second',
        itemId: 'metal_canteen',
        category: 'water',
        name: { 'pt-BR': 'Cantil metálico', en: 'Metal canteen' },
        description: { 'pt-BR': 'Cantil.', en: 'Canteen.' },
        quantity: 1,
        unitWeightKg: 0.45,
        stackable: false,
        gridWidth: 1,
        gridHeight: 2,
        discovered: false,
        revealTimeSec: 0,
        searchRevealSec: 1.0,
      },
    ],
  });

  system.performAction(actor, 'search_grid_box', 'open');
  const beforeSnap = system.getSnapshot(actor);
  const slotsBefore = beforeSnap.target!.containerGridSlots;
  assert.equal(slotsBefore.length, 2);
  for (const slot of slotsBefore) {
    assert.equal(slot.discovered, false);
    assert.equal('itemId' in slot, false);
    assert.equal('name' in slot, false);
    assert.equal('description' in slot, false);
    assert.equal('unitWeightKg' in slot, false);
  }

  // Click second slot to prioritize its search
  assert.equal(
    system.focusSearchItem('search_grid_box', 'hidden_second', actor),
    true
  );
  const focusedSnap = system.getSnapshot(actor);
  assert.equal(focusedSnap.target!.activeSearchInstanceId, 'hidden_second');
  assert.equal(focusedSnap.target!.searchStatus, 'searching');

  // Tick enough time to reveal focused item (1.0s) without finishing first item (1.4s)
  system.tickSearch(actor, 1.1, { isPaused: false });
  const midSnap = system.getSnapshot(actor);
  const secondSlot = midSnap.target!.containerGridSlots.find(
    (s) => s.instanceId === 'hidden_second'
  )!;
  const firstSlot = midSnap.target!.containerGridSlots.find(
    (s) => s.instanceId === 'hidden_first'
  )!;
  assert.equal(secondSlot.discovered, true);
  if (secondSlot.discovered) {
    assert.equal(secondSlot.itemId, 'metal_canteen');
  }
  assert.equal(firstSlot.discovered, false);
  assert.equal(midSnap.target!.activeSearchInstanceId, 'hidden_first');
});

test('spawnDroppedPickup persists in dynamicObjects across export and restore', async () => {
  const registry = await loadAndValidateContent(fsTextFetcher, fsBinaryFetcher);
  const system1 = new InteractionSystem();
  const dropped = system1.spawnDroppedPickup({
    itemDef: registry.interactions.items.folding_knife,
    quantity: 1,
    x: 240,
    y: 360,
    angle: 0.7,
  });
  assert.equal(dropped.source, 'dropped');

  const saved = system1.exportSaveState();
  assert.equal(saved.dynamicObjects?.length, 1);

  const system2 = new InteractionSystem();
  system2.applySaveState(saved, registry.interactions.items);
  const restored = system2.get(dropped.id);
  assert.ok(restored);
  assert.equal(restored.x, 240);
  assert.equal(restored.y, 360);
  assert.equal(restored.state.contents[0].itemId, 'folding_knife');

  // Collecting a dropped pickup removes it cleanly without adding to removedIds
  const actor = { x: 240, y: 360, facingAngle: 0, actorId: 'player' };
  const outcome = system2.performAction(actor, dropped.id, 'collect');
  assert.equal(outcome.ok, true);
  assert.equal(outcome.objectRemoved, true);
  assert.equal(system2.exportSaveState().dynamicObjects?.length ?? 0, 0);
  assert.equal(system2.exportSaveState().removedObjectIds.includes(dropped.id), false);
});


