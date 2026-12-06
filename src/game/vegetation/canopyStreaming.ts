import type { TreeSeasonId, ZoneTreeDef } from '../dataValidator';

/**
 * Pure (Phaser-free) rules for hybrid chunk-baked canopy streaming,
 * near-player canopy translucency, and distance LOD selection.
 */

export const CANOPY_SUBTILE_GRID = 2;
export const CANOPY_NEAR_ENTER_PAD_PX = 160;
export const CANOPY_NEAR_EXIT_PAD_PX = 220;
export const CANOPY_LOD_DISTANCE_PX = 800;
export const CANOPY_FADE_TRIGGER_PAD_FACTOR = 0.7;

export function isTreeFadeEligible(tree: Pick<ZoneTreeDef, 'kind' | 'trunkRadius'>): boolean {
  return tree.kind !== 'bush' && tree.trunkRadius > 0;
}

/**
 * Hysteresis check deciding whether a tree canopy should be drawn as an
 * individual pooled sprite (for smooth per-frame translucency near the player)
 * rather than baked into the static canopy sub-tile cache.
 *
 * The enter/exit radii stay well outside the fade radius so swapping between
 * baked sub-tile and pooled sprite always happens at alpha = 1.0 (zero pop).
 */
export function isTreeInNearCanopyPool(
  tree: Pick<ZoneTreeDef, 'x' | 'y' | 'canopyRadius' | 'kind' | 'trunkRadius'>,
  playerX: number,
  playerY: number,
  currentlyNear: boolean,
  enterPadPx = CANOPY_NEAR_ENTER_PAD_PX,
  exitPadPx = CANOPY_NEAR_EXIT_PAD_PX
): boolean {
  if (!isTreeFadeEligible(tree)) return false;
  const dist = Math.hypot(playerX - tree.x, playerY - tree.y);
  const threshold = tree.canopyRadius + (currentlyNear ? exitPadPx : enterPadPx);
  return dist <= threshold;
}

/**
 * Computes the target canopy alpha for a tree near the player (~3-4 m fade zone)
 * so the survivor never vanishes under dense stacked taiga canopies while trunks stay solid.
 */
export function computeCanopyTargetAlpha(
  tree: Pick<ZoneTreeDef, 'x' | 'y' | 'canopyRadius' | 'kind' | 'trunkRadius' | 'winterBare'>,
  playerX: number,
  playerY: number,
  season: TreeSeasonId,
  playerCollisionRadius: number
): number {
  if (!isTreeFadeEligible(tree)) return 1;
  const triggerRadius = Math.max(
    tree.canopyRadius + playerCollisionRadius * CANOPY_FADE_TRIGGER_PAD_FACTOR,
    130
  );
  const distance = Math.hypot(playerX - tree.x, playerY - tree.y);
  if (distance >= triggerRadius) {
    return 1;
  }
  // Smooth ease-out ramp over the outer 52 px so multi-tree canopies gently part around the player.
  const linearDepth = Math.min(1, Math.max(0.2, (triggerRadius - distance) / 52));
  const fadeDepth = linearDepth * (2 - linearDepth);
  const isBare =
    (season === 'winter' || season === 'winter_snow') && Boolean(tree.winterBare);
  const minAlpha = isBare ? 0.24 : 0.16;
  return 1 - (1 - minAlpha) * fadeDepth;
}

export function blendCanopyAlpha(
  currentAlpha: number,
  targetAlpha: number,
  deltaSeconds: number
): number {
  const dt = Math.min(0.05, Math.max(0.001, deltaSeconds));
  const factor = Math.min(1, dt * 10);
  const next = currentAlpha + (targetAlpha - currentAlpha) * factor;
  return Math.abs(targetAlpha - next) < 0.002 ? targetAlpha : next;
}

/**
 * Decides whether a static canopy sub-tile should bake trees with simplified
 * distance LOD textures based on camera focus distance and zoom.
 */
export function shouldUseCanopyLod(
  subTileCenterX: number,
  subTileCenterY: number,
  focusX: number,
  focusY: number,
  zoom: number,
  lodDistancePx = CANOPY_LOD_DISTANCE_PX
): boolean {
  const safeZoom = zoom > 0.1 ? zoom : 1;
  const dist = Math.hypot(subTileCenterX - focusX, subTileCenterY - focusY);
  return dist / safeZoom > lodDistancePx;
}

export function getSubTileBounds(
  chunkOriginX: number,
  chunkOriginY: number,
  chunkSize: number,
  sx: number,
  sy: number,
  grid = CANOPY_SUBTILE_GRID
): { originX: number; originY: number; size: number } {
  const size = chunkSize / grid;
  return {
    originX: chunkOriginX + sx * size,
    originY: chunkOriginY + sy * size,
    size,
  };
}
