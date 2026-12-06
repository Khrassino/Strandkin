import { clampUnit } from './movement';

export interface FatigueTargetInput {
  /** Current stamina normalized in 0..1 (`stamina / max`). */
  staminaRatio: number;
  /** Current live stamina consumption rate in units/second. */
  drainRatePerSecond: number;
}

export interface FatigueVisualState {
  intensity: number;
  vignetteOpacity: number;
  secondaryVignetteOpacity: number;
  saturation: number;
  brightness: number;
  vignetteScale: number;
}

export const FATIGUE_VISUAL_CONFIG = {
  onsetStaminaRatio: 0.76,
  criticalStaminaRatio: 0.30,
  exertionOnsetStaminaRatio: 0.92,
  exertionReferenceDrainPerSecond: 7.5,
  exertionIntensityBoost: 0.14,
  exertionPreFatigueMax: 0.03,
  mildCurvePower: 1.25,
  criticalCurvePower: 1.35,
  mildWeight: 0.42,
  criticalWeight: 0.58,
  tauIncreaseSeconds: 0.42,
  tauDecreaseSeconds: 0.95,
  maxVignetteOpacity: 0.86,
  maxSecondaryVignetteOpacity: 0.48,
  maxDesaturation: 0.62,
  maxBaseDimming: 0.13,
  luminosityOscillationAmplitude: 0.075,
  vignetteBreathAmplitude: 0.075,
  primaryBreathHz: 0.32,
  secondaryBreathHz: 0.19,
} as const;

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes continuous target fatigue intensity (0..1) from stamina level and
 * discreetly modulates it by current stamina consumption speed.
 * Always continuous across exhaustion thresholds with no abrupt jumps.
 */
export function computeTargetFatigueIntensity(
  input: FatigueTargetInput
): number {
  const ratio = clampUnit(input.staminaRatio);
  const drain = Number.isFinite(input.drainRatePerSecond)
    ? Math.max(0, input.drainRatePerSecond)
    : 0;

  const mildRamp = smoothstep(
    FATIGUE_VISUAL_CONFIG.onsetStaminaRatio,
    0,
    ratio
  );
  const criticalRamp = smoothstep(
    FATIGUE_VISUAL_CONFIG.criticalStaminaRatio,
    0,
    ratio
  );
  const baseIntensity =
    (mildRamp > 0
      ? FATIGUE_VISUAL_CONFIG.mildWeight *
        Math.pow(mildRamp, FATIGUE_VISUAL_CONFIG.mildCurvePower)
      : 0) +
    (criticalRamp > 0
      ? FATIGUE_VISUAL_CONFIG.criticalWeight *
        Math.pow(criticalRamp, FATIGUE_VISUAL_CONFIG.criticalCurvePower)
      : 0);

  const exertionFactor = clampUnit(
    drain / FATIGUE_VISUAL_CONFIG.exertionReferenceDrainPerSecond
  );
  const exertionWindow = smoothstep(
    FATIGUE_VISUAL_CONFIG.exertionOnsetStaminaRatio,
    0.55,
    ratio
  );

  const rawIntensity =
    baseIntensity * (1 + FATIGUE_VISUAL_CONFIG.exertionIntensityBoost * exertionFactor) +
    FATIGUE_VISUAL_CONFIG.exertionPreFatigueMax * exertionFactor * exertionWindow;

  return clampUnit(rawIntensity);
}

/**
 * Frame-rate-independent exponential smoothing for fatigue transitions.
 * Recovery decays more gradually than onset so visual restoration feels natural.
 */
export function stepFatigueIntensity(
  current: number,
  target: number,
  dtSeconds: number
): number {
  const safeCurrent = clampUnit(current);
  const safeTarget = clampUnit(target);
  const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSeconds) ? dtSeconds : 0));

  if (safeTarget === 0 && safeCurrent < 0.001) {
    return 0;
  }

  const tau =
    safeTarget >= safeCurrent
      ? FATIGUE_VISUAL_CONFIG.tauIncreaseSeconds
      : FATIGUE_VISUAL_CONFIG.tauDecreaseSeconds;
  const alpha = 1 - Math.exp(-dt / Math.max(0.01, tau));
  const next = safeCurrent + (safeTarget - safeCurrent) * alpha;
  return safeTarget === 0 && next < 0.001 ? 0 : clampUnit(next);
}

/**
 * Converts smoothed fatigue intensity and continuous elapsed time into subtle
 * vignette opacity, desaturation, and slow respiratory luminosity oscillation.
 */
export function evaluateFatigueVisualState(input: {
  intensity: number;
  timeSeconds: number;
  reducedMotion?: boolean;
}): FatigueVisualState {
  const intensity = clampUnit(input.intensity);
  if (intensity <= 0.0005) {
    return {
      intensity: 0,
      vignetteOpacity: 0,
      secondaryVignetteOpacity: 0,
      saturation: 1,
      brightness: 1,
      vignetteScale: 1,
    };
  }

  const severeCurve = clampUnit(
    0.55 * intensity + 0.45 * Math.pow(intensity, 1.75)
  );
  const time = Number.isFinite(input.timeSeconds) ? input.timeSeconds : 0;
  const breathWave = input.reducedMotion
    ? 0
    : 0.72 * Math.sin(time * Math.PI * 2 * FATIGUE_VISUAL_CONFIG.primaryBreathHz) +
      0.28 *
        Math.sin(
          time * Math.PI * 2 * FATIGUE_VISUAL_CONFIG.secondaryBreathHz + 1.15
        );

  const vignetteOpacity = clampUnit(
    severeCurve * FATIGUE_VISUAL_CONFIG.maxVignetteOpacity +
      breathWave * FATIGUE_VISUAL_CONFIG.vignetteBreathAmplitude * severeCurve
  );
  const secondaryVignetteOpacity = clampUnit(
    severeCurve * FATIGUE_VISUAL_CONFIG.maxSecondaryVignetteOpacity -
      breathWave * (FATIGUE_VISUAL_CONFIG.vignetteBreathAmplitude * 0.65) * severeCurve
  );
  const saturation = Math.max(
    1 - FATIGUE_VISUAL_CONFIG.maxDesaturation,
    1 - severeCurve * FATIGUE_VISUAL_CONFIG.maxDesaturation
  );
  const brightness = Math.max(
    0.74,
    1 -
      severeCurve * FATIGUE_VISUAL_CONFIG.maxBaseDimming +
      breathWave * FATIGUE_VISUAL_CONFIG.luminosityOscillationAmplitude * severeCurve
  );
  const vignetteScale =
    1.04 -
    severeCurve * 0.12 -
    breathWave * 0.014 * severeCurve;

  return {
    intensity,
    vignetteOpacity,
    secondaryVignetteOpacity,
    saturation,
    brightness,
    vignetteScale,
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number): number {
  return (
    0.62 * valueNoise2D(x, y, seed) +
    0.26 * valueNoise2D(x * 2.07 + 3.1, y * 2.07 - 1.9, seed + 13) +
    0.12 * valueNoise2D(x * 4.13 - 2.4, y * 4.13 + 5.7, seed + 29)
  );
}

export interface OrganicVignetteOptions {
  width: number;
  height: number;
  seed?: number;
  color?: readonly [number, number, number];
  innerClearRadius?: number;
  outerEdgeRadius?: number;
  centerOffsetX?: number;
  centerOffsetY?: number;
}

/**
 * Generates an organic irregular radial vignette RGBA buffer.
 * Center stays clear so gameplay entities remain crisp, while peripheral edges
 * vary subtly via multi-octave spatial FBM and angular harmonic lobes.
 */
export function generateOrganicVignetteRgba(
  options: OrganicVignetteOptions
): Uint8ClampedArray {
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  const seed = options.seed ?? 17;
  const [rCol, gCol, bCol] = options.color ?? [6, 7, 9];
  const innerClearRadius = options.innerClearRadius ?? 0.50;
  const outerEdgeRadius = options.outerEdgeRadius ?? 1.22;
  const offsetX = options.centerOffsetX ?? 0;
  const offsetY = options.centerOffsetY ?? 0;

  const rgba = new Uint8ClampedArray(width * height * 4);
  const invW = width > 1 ? 2 / (width - 1) : 0;
  const invH = height > 1 ? 2 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const ny = y * invH - 1 - offsetY;
    for (let x = 0; x < width; x++) {
      const nx = x * invW - 1 - offsetX;
      const baseDist = Math.hypot(nx * 0.90, ny * 1.04);
      const theta = Math.atan2(ny, nx);

      const angularIrregularity =
        0.048 * Math.sin(theta * 3 + seed * 0.41) +
        0.032 * Math.cos(theta * 5 - seed * 0.73) +
        0.020 * Math.sin(theta * 7 + seed * 1.17);
      const spatialNoise =
        (fbm2D(nx * 2.15 + 4.2, ny * 2.15 - 2.6, seed) - 0.5) * 0.17;

      // Subtle localized density variation in the periphery only (never in the clear center)
      const edgeWeight = smoothstep(innerClearRadius, outerEdgeRadius, baseDist);
      const modulatedDist =
        baseDist + (angularIrregularity + spatialNoise) * (0.35 + 0.65 * edgeWeight);

      const radial = smoothstep(innerClearRadius, outerEdgeRadius, modulatedDist);
      const microTexture =
        0.92 +
        0.16 * (fbm2D(nx * 4.4 - 1.3, ny * 4.4 + 3.8, seed + 51) - 0.5);
      const alphaFloat = clampUnit(Math.pow(radial, 1.35) * microTexture);

      const idx = (y * width + x) * 4;
      rgba[idx] = rCol;
      rgba[idx + 1] = gCol;
      rgba[idx + 2] = bCol;
      rgba[idx + 3] = Math.round(alphaFloat * 255);
    }
  }

  return rgba;
}
