import type {
  BodyWeightLevelDef,
  BodyWeightLevelId,
  ConditioningLevelDef,
  ConditioningLevelId,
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

/**
 * Carry load also increases stamina drain linearly from `1.0` (0% load)
 * up to `1 + fullLoadStaminaDrainBonus` at maximum supported weight (`1.0`).
 */
export function resolveCarryLoadStaminaDrainMultiplier(
  carryLoadRatio: number,
  catalog: MovementCatalog
): number {
  const ratio = clampUnit(carryLoadRatio);
  return 1 + catalog.carryLoad.fullLoadStaminaDrainBonus * ratio;
}

export function resolveConditioningLevelDef(
  levelId: ConditioningLevelId | undefined,
  catalog: MovementCatalog
): ConditioningLevelDef {
  const { levels, defaultLevelId } = catalog.conditioning;
  return (
    (levelId ? levels.find((entry) => entry.id === levelId) : undefined) ??
    levels.find((entry) => entry.id === defaultLevelId) ??
    levels[0]
  );
}

export function resolveBodyWeightLevelDef(
  levelId: BodyWeightLevelId | undefined,
  catalog: MovementCatalog
): BodyWeightLevelDef {
  const { levels, defaultLevelId } = catalog.bodyWeight;
  return (
    (levelId ? levels.find((entry) => entry.id === levelId) : undefined) ??
    levels.find((entry) => entry.id === defaultLevelId) ??
    levels[0]
  );
}

export function resolveConditioningStaminaMultiplier(
  levelId: ConditioningLevelId | undefined,
  catalog: MovementCatalog
): number {
  const normalDef = resolveConditioningLevelDef(
    catalog.conditioning.defaultLevelId,
    catalog
  );
  const selectedDef = resolveConditioningLevelDef(levelId, catalog);
  return normalDef.staminaCostPerSecond > 0
    ? selectedDef.staminaCostPerSecond / normalDef.staminaCostPerSecond
    : 1;
}

export function resolveConditioningRunSpeedMultiplier(
  levelId: ConditioningLevelId | undefined,
  catalog: MovementCatalog
): number {
  return resolveConditioningLevelDef(levelId, catalog).runSpeedMultiplier;
}

export function resolveBodyWeightStaminaMultiplier(
  levelId: BodyWeightLevelId | undefined,
  catalog: MovementCatalog
): number {
  return resolveBodyWeightLevelDef(levelId, catalog).staminaDrainMultiplier;
}

export function resolveConditioningRegenMultiplier(
  levelId: ConditioningLevelId | undefined,
  catalog: MovementCatalog
): number {
  return resolveConditioningLevelDef(levelId, catalog).staminaRegenMultiplier;
}

export function resolveBodyWeightRegenMultiplier(
  levelId: BodyWeightLevelId | undefined,
  catalog: MovementCatalog
): number {
  return resolveBodyWeightLevelDef(levelId, catalog).staminaRegenMultiplier;
}

/**
 * Resolves base mode speed in km/h before terrain/load/passage multipliers.
 * Running modes derive base speed from the active body-weight level and apply
 * conditioning's run speed multiplier; walking speed stays at its configured base.
 */
export function resolveModeEffectiveBaseSpeedKmh(
  mode: MovementModeId,
  catalog: MovementCatalog,
  conditioningLevel?: ConditioningLevelId,
  bodyWeightLevel?: BodyWeightLevelId
): number {
  if (mode === 'idle') return 0;
  if (mode === 'walk') return catalog.modes.walk.speedKmh;

  const modeDef = catalog.modes[mode];
  const defaultWeightDef = resolveBodyWeightLevelDef(
    catalog.bodyWeight.defaultLevelId,
    catalog
  );
  const selectedWeightDef = resolveBodyWeightLevelDef(bodyWeightLevel, catalog);
  const conditioningRunMultiplier = resolveConditioningRunSpeedMultiplier(
    conditioningLevel,
    catalog
  );

  let baseRunKmh = modeDef.speedKmh;
  if (mode === 'lightRun') {
    baseRunKmh =
      modeDef.speedKmh === defaultWeightDef.runBaseSpeedKmh ||
      defaultWeightDef.runBaseSpeedKmh <= 0
        ? selectedWeightDef.runBaseSpeedKmh
        : selectedWeightDef.runBaseSpeedKmh *
          (modeDef.speedKmh / defaultWeightDef.runBaseSpeedKmh);
  } else if (defaultWeightDef.runBaseSpeedKmh > 0) {
    baseRunKmh =
      modeDef.speedKmh *
      (selectedWeightDef.runBaseSpeedKmh / defaultWeightDef.runBaseSpeedKmh);
  }

  return baseRunKmh * conditioningRunMultiplier;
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

export interface EffectiveStaminaDrainInput {
  mode: MovementModeId;
  conditioningLevel?: ConditioningLevelId;
  bodyWeightLevel?: BodyWeightLevelId;
  carryLoadRatio?: number;
  drainMultiplier?: number;
  catalog: MovementCatalog;
}

export function resolveEffectiveStaminaDrainPerSecond(
  input: EffectiveStaminaDrainInput
): number {
  const { catalog } = input;
  const modeDef = resolveModeDef(input.mode, catalog);
  if (!modeDef || modeDef.staminaCostPerSecond <= 0) return 0;

  const selectedDef = resolveConditioningLevelDef(input.conditioningLevel, catalog);
  const normalDef = resolveConditioningLevelDef(
    catalog.conditioning.defaultLevelId,
    catalog
  );
  const weightMultiplier = resolveBodyWeightStaminaMultiplier(
    input.bodyWeightLevel,
    catalog
  );
  const carryLoadMultiplier = resolveCarryLoadStaminaDrainMultiplier(
    input.carryLoadRatio ?? 0,
    catalog
  );
  const traitMultiplier = Math.max(0, input.drainMultiplier ?? 1);

  if (input.mode === 'lightRun') {
    const modeScaling =
      normalDef.staminaCostPerSecond > 0
        ? modeDef.staminaCostPerSecond / normalDef.staminaCostPerSecond
        : 1;
    return (
      selectedDef.staminaCostPerSecond *
      modeScaling *
      weightMultiplier *
      carryLoadMultiplier *
      traitMultiplier
    );
  }

  const conditioningMultiplier = resolveConditioningStaminaMultiplier(
    input.conditioningLevel,
    catalog
  );
  return (
    modeDef.staminaCostPerSecond *
    conditioningMultiplier *
    weightMultiplier *
    carryLoadMultiplier *
    traitMultiplier
  );
}

export interface EffectiveStaminaRegenInput {
  moving: boolean;
  conditioningLevel?: ConditioningLevelId;
  bodyWeightLevel?: BodyWeightLevelId;
  catalog: MovementCatalog;
}

/**
 * Resolves stamina regeneration per second. Standing completely still recovers
 * faster than walking, and both rates scale with conditioning and body weight.
 */
export function resolveEffectiveStaminaRegenPerSecond(
  input: EffectiveStaminaRegenInput
): number {
  const { catalog } = input;
  const baseRegen = input.moving
    ? catalog.stamina.walkRegenPerSecond
    : catalog.stamina.idleRegenPerSecond;
  return (
    baseRegen *
    resolveConditioningRegenMultiplier(input.conditioningLevel, catalog) *
    resolveBodyWeightRegenMultiplier(input.bodyWeightLevel, catalog)
  );
}

export interface StaminaStepInput {
  stamina: number;
  exhausted: boolean;
  mode: MovementModeId;
  moving: boolean;
  dt: number;
  drainMultiplier: number;
  conditioningLevel?: ConditioningLevelId;
  bodyWeightLevel?: BodyWeightLevelId;
  carryLoadRatio?: number;
  catalog: MovementCatalog;
}

export interface StaminaStepResult {
  stamina: number;
  exhausted: boolean;
}

/**
 * Advances stamina for one frame. Running spends stamina (scaled by
 * conditioning, body weight, carry load, and traits), while walking/idling regenerates
 * (idle faster than walking, both scaled by conditioning and body weight).
 * Once stamina reaches zero the player is exhausted and cannot run again
 * until it climbs back to `exhaustedUntil`.
 */
export function stepStamina(input: StaminaStepInput): StaminaStepResult {
  const { catalog } = input;
  const dt = Math.max(0, input.dt);
  const drain = resolveEffectiveStaminaDrainPerSecond({
    mode: input.mode,
    conditioningLevel: input.conditioningLevel,
    bodyWeightLevel: input.bodyWeightLevel,
    carryLoadRatio: input.carryLoadRatio,
    drainMultiplier: input.drainMultiplier,
    catalog,
  });

  let stamina = input.stamina;
  let exhausted = input.exhausted;

  if (drain > 0) {
    stamina = Math.max(0, stamina - drain * dt);
    if (stamina <= 0) {
      stamina = 0;
      exhausted = true;
    }
  } else {
    const regen = resolveEffectiveStaminaRegenPerSecond({
      moving: input.moving && input.mode !== 'idle',
      conditioningLevel: input.conditioningLevel,
      bodyWeightLevel: input.bodyWeightLevel,
      catalog,
    });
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
  conditioningLevel?: ConditioningLevelId;
  bodyWeightLevel?: BodyWeightLevelId;
}

export function resolveMovementSpeedPxPerSecond(
  input: MovementSpeedInput
): number {
  const baseKmh = resolveModeEffectiveBaseSpeedKmh(
    input.mode,
    input.catalog,
    input.conditioningLevel,
    input.bodyWeightLevel
  );
  const base = kmhToPixelsPerSecond(
    baseKmh,
    input.catalog.scale.pixelsPerMeter
  );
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
