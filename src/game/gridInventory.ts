/**
 * Pure spatial-grid inventory helpers.
 *
 * This module is intentionally presentation-agnostic: it only knows about
 * rectangular item footprints, placements and board bounds. The React layer
 * uses it for the visual inventory prototype while `CharacterInventory`
 * remains the authoritative owner of capacity, weight and stacks.
 */

export interface GridItemShape {
  /** Stable instance identity (matches the inventory/container instance id). */
  uid: string;
  /** Footprint width in grid cells. */
  width: number;
  /** Footprint height in grid cells. */
  height: number;
}

export interface GridPlacement {
  uid: string;
  x: number;
  y: number;
  /** Rotated 90 degrees: width and height are swapped while rendering. */
  rotated: boolean;
}

export interface GridBoard {
  cols: number;
  rows: number;
  placements: GridPlacement[];
}

export interface GridSize {
  width: number;
  height: number;
}

export type GridPlacementReason =
  | 'out_of_bounds'
  | 'occupied'
  | 'unknown_item'
  | 'duplicate_item';

export type GridPlacementCheck =
  | { ok: true }
  | { ok: false; reason: GridPlacementReason };

export interface GridReconcileResult {
  board: GridBoard;
  unplacedUids: string[];
  changed: boolean;
}

function clampInt(value: number, min: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.floor(value));
}

function normalizeShape(item: GridItemShape): GridItemShape {
  return {
    uid: item.uid,
    width: clampInt(item.width, 1),
    height: clampInt(item.height, 1),
  };
}

export function createEmptyBoard(cols: number, rows: number): GridBoard {
  return {
    cols: clampInt(cols, 1),
    rows: clampInt(rows, 1),
    placements: [],
  };
}

export function effectiveGridSize(
  item: Pick<GridItemShape, 'width' | 'height'>,
  rotated: boolean
): GridSize {
  const width = clampInt(item.width, 1);
  const height = clampInt(item.height, 1);
  return rotated ? { width: height, height: width } : { width, height };
}

export function placementKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function getPlacement(
  board: GridBoard,
  uid: string
): GridPlacement | undefined {
  return board.placements.find((placement) => placement.uid === uid);
}

export function getPlacementAtWithItems(
  board: GridBoard,
  items: readonly GridItemShape[],
  x: number,
  y: number
): GridPlacement | undefined {
  const byUid = new Map(items.map((item) => [item.uid, normalizeShape(item)]));
  return board.placements.find((placement) => {
    const item = byUid.get(placement.uid);
    if (!item) return false;
    const size = effectiveGridSize(item, placement.rotated);
    return (
      x >= placement.x &&
      y >= placement.y &&
      x < placement.x + size.width &&
      y < placement.y + size.height
    );
  });
}

function buildOccupancy(
  board: GridBoard,
  items: readonly GridItemShape[],
  excludeUid?: string
): Set<string> {
  const byUid = new Map(items.map((item) => [item.uid, normalizeShape(item)]));
  const occupied = new Set<string>();
  for (const placement of board.placements) {
    if (placement.uid === excludeUid) continue;
    const item = byUid.get(placement.uid);
    if (!item) continue;
    const size = effectiveGridSize(item, placement.rotated);
    for (let dy = 0; dy < size.height; dy += 1) {
      for (let dx = 0; dx < size.width; dx += 1) {
        occupied.add(placementKey(placement.x + dx, placement.y + dy));
      }
    }
  }
  return occupied;
}

export function checkPlacement(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string,
  x: number,
  y: number,
  rotated: boolean,
  excludeUid: string | undefined = uid
): GridPlacementCheck {
  const item = items.find((entry) => entry.uid === uid);
  if (!item) return { ok: false, reason: 'unknown_item' };

  const normalized = normalizeShape(item);
  const size = effectiveGridSize(normalized, rotated);
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x + size.width > board.cols ||
    y + size.height > board.rows
  ) {
    return { ok: false, reason: 'out_of_bounds' };
  }

  const occupied = buildOccupancy(board, items, excludeUid);
  for (let dy = 0; dy < size.height; dy += 1) {
    for (let dx = 0; dx < size.width; dx += 1) {
      if (occupied.has(placementKey(x + dx, y + dy))) {
        return { ok: false, reason: 'occupied' };
      }
    }
  }
  return { ok: true };
}

export function canPlace(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string,
  x: number,
  y: number,
  rotated: boolean,
  excludeUid: string | undefined = uid
): boolean {
  return checkPlacement(board, items, uid, x, y, rotated, excludeUid).ok;
}

export function placeItem(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string,
  x: number,
  y: number,
  rotated: boolean
): GridBoard | null {
  if (!checkPlacement(board, items, uid, x, y, rotated).ok) return null;
  const nextPlacements = board.placements.filter(
    (placement) => placement.uid !== uid
  );
  nextPlacements.push({ uid, x, y, rotated });
  return { ...board, placements: nextPlacements };
}

export function rotateItem(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string
): GridBoard | null {
  const placement = getPlacement(board, uid);
  if (!placement) return null;
  return placeItem(
    board,
    items,
    uid,
    placement.x,
    placement.y,
    !placement.rotated
  );
}

export function findFirstFit(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string,
  rotated = false,
  excludeUid: string | undefined = uid
): { x: number; y: number; rotated: boolean } | null {
  const item = items.find((entry) => entry.uid === uid);
  if (!item) return null;
  for (let y = 0; y < board.rows; y += 1) {
    for (let x = 0; x < board.cols; x += 1) {
      if (checkPlacement(board, items, uid, x, y, rotated, excludeUid).ok) {
        return { x, y, rotated };
      }
    }
  }
  return null;
}

/**
 * Deterministically packs every item into the board using largest-area first
 * to reduce fragmentation. Items that cannot fit are reported as unplaced.
 */
export function autoPlaceAll(
  items: readonly GridItemShape[],
  cols: number,
  rows: number
): GridReconcileResult {
  const board = createEmptyBoard(cols, rows);
  const ordered = items
    .map((item, index) => ({ item: normalizeShape(item), index }))
    .sort((a, b) => {
      const areaA = a.item.width * a.item.height;
      const areaB = b.item.width * b.item.height;
      if (areaA !== areaB) return areaB - areaA;
      return a.index - b.index;
    });

  const placements: GridPlacement[] = [];
  const unplacedUids: string[] = [];
  for (const { item } of ordered) {
    const probeBoard: GridBoard = { ...board, placements };
    const fit = findFirstFit(probeBoard, ordered.map((entry) => entry.item), item.uid);
    if (!fit) {
      unplacedUids.push(item.uid);
      continue;
    }
    placements.push({ uid: item.uid, ...fit });
  }

  return {
    board: { ...board, placements },
    unplacedUids,
    changed: true,
  };
}

function boardsEqual(a: GridBoard, b: GridBoard): boolean {
  if (a.cols !== b.cols || a.rows !== b.rows) return false;
  if (a.placements.length !== b.placements.length) return false;
  for (let index = 0; index < a.placements.length; index += 1) {
    const left = a.placements[index];
    const right = b.placements[index];
    if (
      left.uid !== right.uid ||
      left.x !== right.x ||
      left.y !== right.y ||
      left.rotated !== right.rotated
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Keeps every still-valid placement, removes stale uids and auto-places new
 * items. Invalid/overlapping saved layouts are repaired instead of throwing,
 * which keeps the UI resilient when inventory snapshots change underneath it.
 */
export function reconcileBoard(
  previous: GridBoard,
  items: readonly GridItemShape[],
  cols = previous.cols,
  rows = previous.rows
): GridReconcileResult {
  const normalized = items.map(normalizeShape);
  const byUid = new Map(normalized.map((item) => [item.uid, item]));
  const board = createEmptyBoard(cols, rows);
  const placements: GridPlacement[] = [];
  const placed = new Set<string>();
  const unplacedUids: string[] = [];

  for (const placement of previous.placements) {
    const item = byUid.get(placement.uid);
    if (!item || placed.has(placement.uid)) continue;
    if (placements.some((entry) => entry.uid === placement.uid)) continue;
    const probe: GridBoard = { ...board, placements };
    if (
      checkPlacement(
        probe,
        normalized,
        placement.uid,
        placement.x,
        placement.y,
        placement.rotated
      ).ok
    ) {
      placements.push({ ...placement });
      placed.add(placement.uid);
    }
  }

  for (const item of normalized) {
    if (placed.has(item.uid)) continue;
    const probe: GridBoard = { ...board, placements };
    const fit = findFirstFit(probe, normalized, item.uid);
    if (!fit) {
      unplacedUids.push(item.uid);
      continue;
    }
    placements.push({ uid: item.uid, ...fit });
    placed.add(item.uid);
  }

  const next: GridBoard = { ...board, placements };
  if (boardsEqual(previous, next) && unplacedUids.length === 0) {
    return {
      board: previous,
      unplacedUids,
      changed: false,
    };
  }

  return {
    board: next,
    unplacedUids,
    changed: true,
  };
}

/** Returns every top-left cell where the item can currently be placed. */
export function listValidOrigins(
  board: GridBoard,
  items: readonly GridItemShape[],
  uid: string,
  rotated: boolean
): Set<string> {
  const origins = new Set<string>();
  for (let y = 0; y < board.rows; y += 1) {
    for (let x = 0; x < board.cols; x += 1) {
      if (checkPlacement(board, items, uid, x, y, rotated).ok) {
        origins.add(placementKey(x, y));
      }
    }
  }
  return origins;
}

/**
 * Packs existing placements toward the top-left of a single compartment board
 * while preserving relative top-to-bottom, left-to-right reading order.
 */
export function compactBoard(
  board: GridBoard,
  items: readonly GridItemShape[]
): GridBoard {
  const normalized = items.map(normalizeShape);
  const byUid = new Map(normalized.map((item) => [item.uid, item]));
  const existing = [...board.placements]
    .filter((placement) => byUid.has(placement.uid))
    .sort((a, b) => {
      if (a.y !== b.y) return a.y - b.y;
      if (a.x !== b.x) return a.x - b.x;
      return a.uid.localeCompare(b.uid);
    });

  const orderedUids = new Set(existing.map((entry) => entry.uid));
  for (const item of normalized) {
    if (!orderedUids.has(item.uid)) {
      existing.push({ uid: item.uid, x: 0, y: 0, rotated: false });
    }
  }

  const placements: GridPlacement[] = [];
  for (const entry of existing) {
    const item = byUid.get(entry.uid);
    if (!item) continue;
    const probe: GridBoard = { cols: board.cols, rows: board.rows, placements };
    const preferredFit = findFirstFit(probe, normalized, item.uid, entry.rotated);
    const alternateFit =
      !preferredFit && item.width !== item.height
        ? findFirstFit(probe, normalized, item.uid, !entry.rotated)
        : null;
    const fit = preferredFit ?? alternateFit;
    if (fit) {
      placements.push({ uid: item.uid, ...fit });
    }
  }

  if (placements.length < normalized.length) {
    return autoPlaceAll(normalized, board.cols, board.rows).board;
  }

  return {
    cols: board.cols,
    rows: board.rows,
    placements,
  };
}

/**
 * Sorts items deterministically inside a single compartment and packs them
 * toward the top-left without overlaps or dropped items.
 */
export function sortAndPackBoard<T extends GridItemShape>(
  board: GridBoard,
  items: readonly T[],
  compareFn: (a: T, b: T) => number
): GridBoard {
  const sorted = [...items].sort((a, b) => {
    const cmp = compareFn(a, b);
    if (cmp !== 0) return cmp;
    const areaA = clampInt(a.width, 1) * clampInt(a.height, 1);
    const areaB = clampInt(b.width, 1) * clampInt(b.height, 1);
    if (areaA !== areaB) return areaB - areaA;
    return a.uid.localeCompare(b.uid);
  });

  const normalized = sorted.map(normalizeShape);
  const placements: GridPlacement[] = [];
  for (const item of normalized) {
    const probe: GridBoard = { cols: board.cols, rows: board.rows, placements };
    const fit =
      findFirstFit(probe, normalized, item.uid, false) ??
      (item.width !== item.height
        ? findFirstFit(probe, normalized, item.uid, true)
        : null);
    if (fit) {
      placements.push({ uid: item.uid, ...fit });
    }
  }

  if (placements.length < normalized.length) {
    return autoPlaceAll(normalized, board.cols, board.rows).board;
  }

  return {
    cols: board.cols,
    rows: board.rows,
    placements,
  };
}
