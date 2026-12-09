import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoPlaceAll,
  canPlace,
  checkPlacement,
  compactBoard,
  createEmptyBoard,
  effectiveGridSize,
  getPlacementAtWithItems,
  listValidOrigins,
  placeItem,
  reconcileBoard,
  rotateItem,
  sortAndPackBoard,
  type GridBoard,
  type GridItemShape,
} from './gridInventory';

const ITEMS: GridItemShape[] = [
  { uid: 'canteen', width: 1, height: 2 },
  { uid: 'ration', width: 2, height: 1 },
  { uid: 'kit', width: 2, height: 2 },
  { uid: 'flashlight', width: 1, height: 2 },
  { uid: 'compass', width: 1, height: 1 },
];

test('effectiveGridSize swaps dimensions when rotated', () => {
  assert.deepEqual(effectiveGridSize({ width: 2, height: 3 }, false), {
    width: 2,
    height: 3,
  });
  assert.deepEqual(effectiveGridSize({ width: 2, height: 3 }, true), {
    width: 3,
    height: 2,
  });
});

test('placeItem enforces bounds and prevents overlapping footprints', () => {
  const board = createEmptyBoard(4, 4);
  const first = placeItem(board, ITEMS, 'kit', 0, 0, false);
  assert.ok(first);
  assert.equal(canPlace(first, ITEMS, 'canteen', 1, 1, false), false);
  assert.equal(
    checkPlacement(first, ITEMS, 'canteen', 4, 0, false).ok,
    false
  );
  assert.equal(canPlace(first, ITEMS, 'canteen', 2, 0, false), true);

  const second = placeItem(first, ITEMS, 'canteen', 2, 0, false);
  assert.ok(second);
  const at = getPlacementAtWithItems(second, ITEMS, 2, 1);
  assert.equal(at?.uid, 'canteen');
  assert.equal(getPlacementAtWithItems(second, ITEMS, 3, 3), undefined);
});

test('rotation succeeds in place or is refused when the rotated footprint cannot fit', () => {
  const board = createEmptyBoard(3, 3);
  const placed = placeItem(board, ITEMS, 'kit', 0, 0, false);
  assert.ok(placed);
  const rotated = rotateItem(placed, ITEMS, 'kit');
  assert.ok(rotated);
  assert.equal(rotated.placements[0].rotated, true);

  const edge = placeItem(board, ITEMS, 'canteen', 2, 0, false);
  assert.ok(edge);
  // 1x2 at x=2 cannot rotate to 2x1 because the anchor would overflow.
  assert.equal(rotateItem(edge, ITEMS, 'canteen'), null);
});

test('listValidOrigins reports only positions where the full footprint fits', () => {
  const board = createEmptyBoard(3, 2);
  const origins = listValidOrigins(board, ITEMS, 'kit', false);
  assert.equal(origins.has('0,0'), true);
  assert.equal(origins.has('1,0'), true);
  assert.equal(origins.has('2,0'), false);
  assert.equal(origins.has('0,1'), false);
});

test('autoPlaceAll packs every item without overlap when the board has room', () => {
  const result = autoPlaceAll(ITEMS, 6, 5);
  assert.deepEqual(result.unplacedUids, []);
  assert.equal(result.board.placements.length, ITEMS.length);

  const occupied = new Set<string>();
  for (const placement of result.board.placements) {
    const item = ITEMS.find((entry) => entry.uid === placement.uid)!;
    const size = effectiveGridSize(item, placement.rotated);
    for (let dy = 0; dy < size.height; dy += 1) {
      for (let dx = 0; dx < size.width; dx += 1) {
        const key = `${placement.x + dx},${placement.y + dy}`;
        assert.equal(occupied.has(key), false, `overlap at ${key}`);
        occupied.add(key);
      }
    }
  }
});

test('autoPlaceAll reports items that do not fit instead of overlapping', () => {
  const result = autoPlaceAll(ITEMS, 2, 2);
  assert.equal(result.board.placements.length, 1);
  assert.equal(result.unplacedUids.length, ITEMS.length - 1);
});

test('reconcileBoard keeps valid placements, drops stale uids and adds new items', () => {
  const initial = placeItem(
    createEmptyBoard(6, 5),
    ITEMS,
    'compass',
    5,
    4,
    false
  );
  assert.ok(initial);

  const nextItems = ITEMS.filter((item) => item.uid !== 'flashlight').concat({
    uid: 'notebook',
    width: 1,
    height: 2,
  });
  const before = { ...initial, placements: [...initial.placements] };
  const result = reconcileBoard(initial, nextItems, 6, 5);

  assert.equal(result.changed, true);
  assert.equal(before.placements[0].uid, 'compass');
  const compass = result.board.placements.find(
    (placement) => placement.uid === 'compass'
  );
  assert.deepEqual(compass, { uid: 'compass', x: 5, y: 4, rotated: false });
  assert.equal(
    result.board.placements.some((placement) => placement.uid === 'flashlight'),
    false
  );
  assert.equal(
    result.board.placements.some((placement) => placement.uid === 'notebook'),
    true
  );
});

test('reconcileBoard repairs invalid overlapping layouts', () => {
  const broken: GridBoard = {
    cols: 4,
    rows: 4,
    placements: [
      { uid: 'kit', x: 0, y: 0, rotated: false },
      { uid: 'ration', x: 1, y: 0, rotated: false },
      { uid: 'compass', x: 9, y: 9, rotated: false },
    ],
  };
  const result = reconcileBoard(broken, ITEMS, 4, 4);
  assert.equal(result.board.placements.length, 5);
  const occupied = new Set<string>();
  for (const placement of result.board.placements) {
    const item = ITEMS.find((entry) => entry.uid === placement.uid)!;
    const size = effectiveGridSize(item, placement.rotated);
    for (let dy = 0; dy < size.height; dy += 1) {
      for (let dx = 0; dx < size.width; dx += 1) {
        const key = `${placement.x + dx},${placement.y + dy}`;
        assert.equal(occupied.has(key), false, `overlap at ${key}`);
        occupied.add(key);
      }
    }
  }
});

test('compactBoard packs scattered items toward top-left without overlaps', () => {
  let board = createEmptyBoard(5, 4);
  board = placeItem(board, ITEMS, 'compass', 4, 3, false)!;
  board = placeItem(board, ITEMS, 'kit', 2, 1, false)!;
  board = placeItem(board, ITEMS, 'canteen', 0, 2, false)!;

  const subset = ITEMS.filter((i) =>
    ['compass', 'kit', 'canteen'].includes(i.uid)
  );
  const compacted = compactBoard(board, subset);
  assert.equal(compacted.placements.length, 3);
  for (const p of compacted.placements) {
    assert.ok(p.y <= 1, `expected item ${p.uid} compacted near top, got y=${p.y}`);
  }
  const occupied = new Set<string>();
  for (const placement of compacted.placements) {
    const item = subset.find((entry) => entry.uid === placement.uid)!;
    const size = effectiveGridSize(item, placement.rotated);
    for (let dy = 0; dy < size.height; dy += 1) {
      for (let dx = 0; dx < size.width; dx += 1) {
        const key = `${placement.x + dx},${placement.y + dy}`;
        assert.equal(occupied.has(key), false, `overlap at ${key}`);
        occupied.add(key);
      }
    }
  }
});

test('sortAndPackBoard orders items deterministically and packs without overlaps', () => {
  const board = createEmptyBoard(5, 5);
  const sorted = sortAndPackBoard(board, ITEMS, (a, b) =>
    a.uid.localeCompare(b.uid)
  );
  assert.equal(sorted.placements.length, ITEMS.length);
  assert.equal(sorted.placements[0].uid, 'canteen');
  assert.deepEqual(
    { x: sorted.placements[0].x, y: sorted.placements[0].y },
    { x: 0, y: 0 }
  );

  const occupied = new Set<string>();
  for (const placement of sorted.placements) {
    const item = ITEMS.find((entry) => entry.uid === placement.uid)!;
    const size = effectiveGridSize(item, placement.rotated);
    for (let dy = 0; dy < size.height; dy += 1) {
      for (let dx = 0; dx < size.width; dx += 1) {
        const key = `${placement.x + dx},${placement.y + dy}`;
        assert.equal(occupied.has(key), false, `overlap at ${key}`);
        occupied.add(key);
      }
    }
  }
});

