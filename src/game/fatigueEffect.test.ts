import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTargetFatigueIntensity,
  evaluateFatigueVisualState,
  FATIGUE_VISUAL_CONFIG,
  generateOrganicVignetteRgba,
  stepFatigueIntensity,
} from './fatigueEffect';

test('fatigue intensity is zero when rested, escalates aggressively at very low stamina, and peaks at lower limit', () => {
  const rested = computeTargetFatigueIntensity({
    staminaRatio: 1,
    drainRatePerSecond: 0,
  });
  assert.equal(rested, 0);

  const highStamina = computeTargetFatigueIntensity({
    staminaRatio: 0.8,
    drainRatePerSecond: 0,
  });
  assert.equal(highStamina, 0);

  const mid = computeTargetFatigueIntensity({
    staminaRatio: 0.45,
    drainRatePerSecond: 0,
  });
  const low = computeTargetFatigueIntensity({
    staminaRatio: 0.25,
    drainRatePerSecond: 0,
  });
  const veryLow = computeTargetFatigueIntensity({
    staminaRatio: 0.12,
    drainRatePerSecond: 0,
  });
  const empty = computeTargetFatigueIntensity({
    staminaRatio: 0,
    drainRatePerSecond: 0,
  });

  assert.ok(mid > 0 && mid < low);
  assert.ok(low < veryLow);
  assert.ok(veryLow > 0.6 && veryLow < empty);
  assert.equal(empty, 1);

  // Continuous across exhaustion threshold (no sudden step between 0.251 and 0.249)
  const aboveExhausted = computeTargetFatigueIntensity({
    staminaRatio: 0.251,
    drainRatePerSecond: 0,
  });
  const belowExhausted = computeTargetFatigueIntensity({
    staminaRatio: 0.249,
    drainRatePerSecond: 0,
  });
  assert.ok(Math.abs(belowExhausted - aboveExhausted) < 0.01);

  // Higher consumption rate discreetly increases fatigue intensity
  const slowDrain = computeTargetFatigueIntensity({
    staminaRatio: 0.35,
    drainRatePerSecond: 1.0,
  });
  const heavyDrain = computeTargetFatigueIntensity({
    staminaRatio: 0.35,
    drainRatePerSecond: 7.0,
  });
  assert.ok(heavyDrain > slowDrain);
  assert.ok(heavyDrain - slowDrain < 0.2);
});

test('fatigue intensity interpolates smoothly and recovers fully back to zero', () => {
  let intensity = 0;
  for (let i = 0; i < 60; i++) {
    intensity = stepFatigueIntensity(intensity, 0.8, 1 / 60);
  }
  assert.ok(intensity > 0.55 && intensity < 0.8);

  // Recovery decays more smoothly/gradually than onset and settles cleanly at 0
  let recovered = intensity;
  for (let i = 0; i < 600; i++) {
    recovered = stepFatigueIntensity(recovered, 0, 1 / 60);
  }
  assert.equal(recovered, 0);

  // Framerate independence between 60 Hz and 30 Hz
  let fine = 0;
  let coarse = 0;
  for (let i = 0; i < 120; i++) fine = stepFatigueIntensity(fine, 0.7, 1 / 120);
  for (let i = 0; i < 30; i++) coarse = stepFatigueIntensity(coarse, 0.7, 1 / 30);
  assert.ok(Math.abs(fine - coarse) < 0.02);
});

test('visual fatigue state escalates prominently at very low stamina and hits strongest bounds at lower limit', () => {
  const calm = evaluateFatigueVisualState({ intensity: 0, timeSeconds: 1.2 });
  assert.equal(calm.vignetteOpacity, 0);
  assert.equal(calm.saturation, 1);
  assert.equal(calm.brightness, 1);

  const moderate = evaluateFatigueVisualState({ intensity: 0.35, timeSeconds: 0 });
  const veryLow = evaluateFatigueVisualState({ intensity: 0.75, timeSeconds: 0 });
  const lowerLimit = evaluateFatigueVisualState({ intensity: 1.0, timeSeconds: 0 });

  assert.ok(veryLow.vignetteOpacity > moderate.vignetteOpacity + 0.2);
  assert.ok(lowerLimit.vignetteOpacity > veryLow.vignetteOpacity + 0.15);
  assert.ok(veryLow.saturation < moderate.saturation - 0.12);
  assert.ok(lowerLimit.saturation < veryLow.saturation - 0.1);
  assert.ok(lowerLimit.saturation >= 0.35, 'environment must remain readable at 0 stamina');

  let minB = Infinity;
  let maxB = -Infinity;
  for (let t = 0; t <= 8; t += 0.05) {
    const state = evaluateFatigueVisualState({ intensity: 1.0, timeSeconds: t });
    minB = Math.min(minB, state.brightness);
    maxB = Math.max(maxB, state.brightness);
    assert.ok(
      state.saturation >= 1 - FATIGUE_VISUAL_CONFIG.maxDesaturation - 1e-6,
      'desaturation must preserve scene legibility'
    );
    assert.ok(
      state.vignetteOpacity > 0.72 && state.vignetteOpacity <= 0.95,
      'lower-limit vignette must be strong while keeping peripheral texture'
    );
  }
  // Distinct yet smooth luminosity breathing without extreme flashes
  assert.ok(maxB - minB > 0.10 && maxB - minB < 0.20);

  // Reduced motion disables luminosity oscillation
  const rmA = evaluateFatigueVisualState({
    intensity: 0.9,
    timeSeconds: 0.5,
    reducedMotion: true,
  });
  const rmB = evaluateFatigueVisualState({
    intensity: 0.9,
    timeSeconds: 2.1,
    reducedMotion: true,
  });
  assert.equal(rmA.brightness, rmB.brightness);
});

test('organic vignette generator keeps center clear and produces non-circular peripheral irregularity', () => {
  const width = 120;
  const height = 80;
  const rgba = generateOrganicVignetteRgba({ width, height, seed: 17 });
  assert.equal(rgba.length, width * height * 4);

  const alphaAt = (x: number, y: number) => rgba[(y * width + x) * 4 + 3];

  // Center of viewport must stay completely clear
  assert.equal(alphaAt(Math.floor(width / 2), Math.floor(height / 2)), 0);

  // Corners must have strong peripheral falloff
  assert.ok(alphaAt(0, 0) > 180);
  assert.ok(alphaAt(width - 1, height - 1) > 180);

  // Sample a ring around ~76% radius across multiple angles to verify organic irregularity
  const ringAlphas: number[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const x = Math.round(((Math.cos(angle) * 0.76 + 1) * 0.5) * (width - 1));
    const y = Math.round(((Math.sin(angle) * 0.76 + 1) * 0.5) * (height - 1));
    ringAlphas.push(alphaAt(x, y));
  }
  const minRing = Math.min(...ringAlphas);
  const maxRing = Math.max(...ringAlphas);
  assert.ok(
    maxRing - minRing >= 15,
    `expected organic variation along ring, got spread ${maxRing - minRing}`
  );
});
