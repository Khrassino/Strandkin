import type { TreeSeasonId, ZoneTreeDef } from '../dataValidator';

/**
 * Pure (Phaser-free) rules for hybrid chunk-baked canopy streaming,
 * near-player canopy translucency, and distance LOD selection.
 */

export const CANOPY_SUBTILE_GRID = 2;
export const CANOPY_NEAR_ENTER_PAD_PX = 160;
export const CANOPY_NEAR_EXIT_PAD_PX = 220;
export const CANOPY_LOD_DISTANCE_PX = 760;
export const CANOPY_FADE_RADIUS_PX = 120;
export const CANOPY_FADE_MIN_ALPHA = 0.45;
export const CANOPY_FADE_TRANSITION_SECONDS = 0.2;

export function isTreeFadeEligible(tree: Pick<ZoneTreeDef, 'kind' | 'trunkRadius'>): boolean {
  return tree.kind !== 'bush' && tree.trunkRadius > 0;
}

/**
 * Hysteresis check deciding whether a tree canopy should be drawn as an
 * individual pooled sprite (for smooth per-frame translucency near the player)
 * rather than baked into the static canopy sub-tile cache.
 *
 * The enter/exit radii stay well outside the 120 px fade radius so swapping
 * between baked sub-tile and pooled sprite always happens at alpha = 1.0 (zero pop).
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
 * Computes the target canopy alpha for trees within 3 m (120 px) of the player,
 * fading canopies to alpha = 0.45 while trunks remain solid.
 */
export function computeCanopyTargetAlpha(
  tree: Pick<ZoneTreeDef, 'x' | 'y' | 'canopyRadius' | 'kind' | 'trunkRadius' | 'winterBare'>,
  playerX: number,
  playerY: number,
  _season: TreeSeasonId,
  _playerCollisionRadius: number
): number {
  if (!isTreeFadeEligible(tree)) return 1;
  const distance = Math.hypot(playerX - tree.x, playerY - tree.y);
  return distance < CANOPY_FADE_RADIUS_PX ? CANOPY_FADE_MIN_ALPHA : 1;
}

export function blendCanopyAlpha(
  currentAlpha: number,
  targetAlpha: number,
  deltaSeconds: number
): number {
  const dt = Math.min(0.05, Math.max(0.001, deltaSeconds));
  const ratePerSecond =
    (1 - CANOPY_FADE_MIN_ALPHA) / CANOPY_FADE_TRANSITION_SECONDS;
  const maxStep = ratePerSecond * dt;
  const diff = targetAlpha - currentAlpha;
  if (Math.abs(diff) <= maxStep) {
    return targetAlpha;
  }
  return currentAlpha + Math.sign(diff) * maxStep;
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
