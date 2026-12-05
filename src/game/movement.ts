import type {
  LocomotionModeId,
  MovementCatalog,
  MovementModeDef,
  MovementModeId,
  TerrainSpeedCatalog,
} from './dataValidator';
import type { TerrainMaterialName } from './terrain/terrainTypes';

export const LOCOMOTION_MODE_IDS: readonly LocomotionModeId[] = [
  'walk',
  'lightRun',
  'intenseRun',
];

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** Converts km/h into world pixels/second using the movement catalog scale. */
export function kmhToPixelsPerSecond(
  speedKmh: number,
  pixelsPerMeter: number
): number {
  return (speedKmh / 3.6) * pixelsPerMeter;
}

export function resolveModeSpeedPxPerSecond(
  mode: MovementModeId,
  catalog: MovementCatalog
): number {
  if (mode === 'idle') return 0;
  return kmhToPixelsPerSecond(
    catalog.modes[mode].speedKmh,
    catalog.scale.pixelsPerMeter
  );
}

export function resolveModeDef(
  mode: MovementModeId,
  catalog: MovementCatalog
): MovementModeDef | null {
  return mode === 'idle' ? null : catalog.modes[mode];
}

export function isMovementModeEnabled(
  mode: MovementModeId,
  catalog: MovementCatalog
): boolean {
  if (mode === 'idle') return true;
  return catalog.modes[mode].enabled !== false;
}

/**
 * `v × max(minMultiplier, 1 − fullLoadPenalty × c/cmax)` with c/cmax being the
 * normalized 0..1 carry-load ratio.
 */
export function resolveCarryLoadSpeedMultiplier(
  carryLoadRatio: number,
  catalog: MovementCatalog
): number {
  const ratio = clampUnit(carryLoadRatio);
  return Math.max(
    catalog.carryLoad.minSpeedMultiplier,
    1 - catalog.carryLoad.fullLoadSpeedPenalty * ratio
  );
}

export function resolveTerrainSpeedMultiplier(
  material: TerrainMaterialName,
  snowCover: number,
  catalog: TerrainSpeedCatalog
): number {
  if (snowCover >= catalog.snowCoverThreshold) {
    return catalog.snow;
  }
  return catalog[material] ?? catalog.base;
}

export interface MovementModeSelectionInput {
  moving: boolean;
  runRequested: boolean;
  intenseRequested: boolean;
  squeezing: boolean;
  exhausted: boolean;
  intenseEnabled?: boolean;
}

/**
 * Shift requests a light run, Shift+Space an intense run (when enabled).
 * Squeezing and exhaustion always force a walk, regardless of held keys.
 */
export function selectMovementMode(
  input: MovementModeSelectionInput
): MovementModeId {
  if (!input.moving) return 'idle';
  if (!input.runRequested || input.squeezing || input.exhausted) {
    return 'walk';
  }
  return input.intenseRequested && input.intenseEnabled !== false
    ? 'intenseRun'
    : 'lightRun';
}

export interface StaminaStepInput {
  stamina: number;
  exhausted: boolean;
  mode: MovementModeId;
  moving: boolean;
  dt: number;
  drainMultiplier: number;
  catalog: MovementCatalog;
}

export interface StaminaStepResult {
  stamina: number;
  exhausted: boolean;
}

/**
 * Advances stamina for one frame. Running spends stamina, walking/idling
 * regenerates. Once stamina reaches zero the player is exhausted and cannot
 * run again until it climbs back to `exhaustedUntil`.
 */
export function stepStamina(input: StaminaStepInput): StaminaStepResult {
  const { catalog } = input;
  const dt = Math.max(0, input.dt);
  const modeDef = resolveModeDef(input.mode, catalog);
  const drainMultiplier = Math.max(0, input.drainMultiplier);
  const drain = (modeDef?.staminaCostPerSecond ?? 0) * drainMultiplier;

  let stamina = input.stamina;
  let exhausted = input.exhausted;

  if (drain > 0) {
    stamina = Math.max(0, stamina - drain * dt);
    if (stamina <= 0) {
      stamina = 0;
      exhausted = true;
    }
  } else {
    const regen = input.moving
      ? catalog.stamina.walkRegenPerSecond
      : catalog.stamina.idleRegenPerSecond;
    stamina = Math.min(catalog.stamina.max, stamina + regen * dt);
  }

  if (exhausted && stamina >= catalog.stamina.exhaustedUntil) {
    exhausted = false;
  }

  return { stamina, exhausted };
}

export interface MovementSpeedInput {
  mode: MovementModeId;
  catalog: MovementCatalog;
  terrainMultiplier: number;
  carryLoadRatio: number;
  passageMultiplier: number;
}

export function resolveMovementSpeedPxPerSecond(
  input: MovementSpeedInput
): number {
  const base = resolveModeSpeedPxPerSecond(input.mode, input.catalog);
  const collisionMultiplier = Math.max(0, input.passageMultiplier);
  return (
    base *
    Math.max(0, input.terrainMultiplier) *
    resolveCarryLoadSpeedMultiplier(input.carryLoadRatio, input.catalog) *
    collisionMultiplier
  );
}

/** Reads the trait multiplier without baking any balance value into code. */
export function resolveStaminaDrainMultiplier(flags?: {
  [key: string]: unknown;
}): number {
  const raw = flags?.odds_stamina_drain;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  return 1;
}
