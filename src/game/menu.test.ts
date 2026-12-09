import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTY_DATA,
  getDifficultyData,
  isValidDifficultyId,
} from '../data/difficulties';
import {
  getDefaultRulesForDifficulty,
  getIrreversibleSelectedRules,
  isCustomRules,
} from '../data/rules';
import { LOCALE_TEXTS } from '../i18n/texts';
import {
  DEFAULT_SETTINGS,
  clampSensitivity,
  clampVolume,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from './settings';
import { clearSaveSlot, createEmptySlots, sanitizeSaveSlots } from './saves';
import {
  DEFAULT_CHARACTER_BODY,
  clampBodyStat,
  computeBodyDimensions,
  lerpAngle,
  loadCharacterBody,
  sanitizeCharacterBodyConfig,
  saveCharacterBody,
} from './characterBody';

test('difficulty data preserves numeric percentages, threat multipliers, wounds, hidden sanity, and event times', () => {
  assert.equal(DIFFICULTY_DATA.length, 3);
  const normal = getDifficultyData('normal');
  const punitivo = getDifficultyData('punitivo');
  const severo = getDifficultyData('severo');

  assert.equal(normal.supplyScarcityPercent, 80);
  assert.equal(punitivo.supplyScarcityPercent, 50);
  assert.equal(severo.supplyScarcityPercent, 30);

  assert.equal(normal.threatAggressionMultiplier, 1.0);
  assert.equal(punitivo.threatAggressionMultiplier, 1.4);
  assert.equal(severo.threatAggressionMultiplier, 1.8);

  assert.ok(
    normal.woundsAndInfection.progressionSpeedMultiplier <
      punitivo.woundsAndInfection.progressionSpeedMultiplier
  );
  assert.ok(
    punitivo.woundsAndInfection.progressionSpeedMultiplier <
      severo.woundsAndInfection.progressionSpeedMultiplier
  );
  assert.equal(normal.woundsAndInfection.requiresSpecificTreatment, true);
  assert.equal(severo.woundsAndInfection.requiresSpecificTreatment, true);

  assert.equal(normal.sanity.systemImplemented, false);
  assert.ok(normal.sanity.decayRateMultiplier < severo.sanity.decayRateMultiplier);

  assert.ok(normal.events.preparationTimeSeconds > punitivo.events.preparationTimeSeconds);
  assert.ok(punitivo.events.preparationTimeSeconds > severo.events.preparationTimeSeconds);

  assert.equal(isValidDifficultyId('severo'), true);
  assert.equal(isValidDifficultyId('invalid'), false);
});

test('additional rules detect Personalizado/Custom changes and irreversible options', () => {
  const normalDefaults = getDefaultRulesForDifficulty('normal');
  assert.equal(isCustomRules('normal', normalDefaults), false);
  assert.equal(getIrreversibleSelectedRules(normalDefaults).length, 0);

  const customizedNormal = { ...normalDefaults, itemsOnDeath: 'drop_on_body' as const };
  assert.equal(isCustomRules('normal', customizedNormal), true);

  const severoDefaults = getDefaultRulesForDifficulty('severo');
  assert.equal(isCustomRules('severo', severoDefaults), false);
  const severoIrreversible = getIrreversibleSelectedRules(severoDefaults);
  assert.equal(severoIrreversible.length, 2);
  assert.deepEqual(
    severoIrreversible.map((r) => r.id),
    ['permanent', 'auto_single']
  );

  const onlyAutoSave = { ...normalDefaults, saving: 'auto_single' as const };
  assert.equal(getIrreversibleSelectedRules(onlyAutoSave).length, 1);
});

test('bilingual texts exist cleanly in both pt-BR and en', () => {
  for (const locale of ['pt-BR', 'en'] as const) {
    const bundle = LOCALE_TEXTS[locale];
    assert.ok(bundle.menu.newGame.length > 0);
    assert.ok(bundle.difficulty.continueDirect.length > 0);
    assert.ok(bundle.difficulty.rows.mental.length > 0);
    assert.ok(bundle.difficulty.rowTooltips.supplies.length > 0);
    assert.ok(bundle.difficulty.rowTooltips.threats.length > 0);
    assert.ok(bundle.difficulty.rowTooltips.health.length > 0);
    assert.ok(bundle.difficulty.rowTooltips.mental.length > 0);
    assert.ok(bundle.difficulty.rowTooltips.events.length > 0);
    assert.ok(bundle.difficulty.rowTooltipAlerts.health.includes('(!)'));
    assert.ok(bundle.difficulty.rowTooltipAlerts.events.includes('(!)'));
    assert.ok(bundle.difficulty.presets.normal.tableMetrics.supplies.includes('80%'));
    assert.ok(bundle.difficulty.presets.punitivo.tableMetrics.supplies.includes('50%'));
    assert.ok(bundle.difficulty.presets.severo.tableMetrics.supplies.includes('30%'));
    assert.ok(!bundle.difficulty.presets.normal.tableValues.supplies.includes('%'));
    assert.ok(bundle.difficulty.presets.normal.description.length > 0);
    assert.ok(bundle.difficulty.presets.punitivo.description.length > 0);
    assert.ok(bundle.difficulty.presets.severo.description.length > 0);
    assert.ok(bundle.rules.irreversibleBadge.length > 0);
    assert.ok(bundle.rules.categories.death.options.permanent.label.length > 0);
    assert.ok(bundle.rules.categories.saving.options.auto_single.label.length > 0);
    assert.ok(bundle.character.sliders.shoulderSize.length > 0);
    assert.equal(bundle.character.sliders.breastSize, bundle.character.sliders.chestSize);
    assert.ok(bundle.character.portraitFrameTitle.length > 0);
  }
});

test('settings clamp values, persist language, and round-trip cleanly through storage', () => {
  assert.equal(clampVolume(-20), 0);
  assert.equal(clampVolume(150), 100);
  assert.equal(clampSensitivity(0.1), 0.4);
  assert.equal(clampSensitivity(5.5), 2.0);

  const sanitized = sanitizeSettings({
    language: 'en',
    masterVolume: 200,
    filmGrain: false,
    mouseSensitivity: 1.34,
    inventoryLayout: 'docked',
  });
  assert.equal(sanitized.language, 'en');
  assert.equal(sanitized.masterVolume, 100);
  assert.equal(sanitized.filmGrain, false);
  assert.equal(sanitized.mouseSensitivity, 1.3);
  assert.equal(sanitized.sfxVolume, DEFAULT_SETTINGS.sfxVolume);
  assert.equal(sanitized.inventoryLayout, 'docked');
  assert.equal(
    sanitizeSettings({ inventoryLayout: 'invalid' as never }).inventoryLayout,
    'classic'
  );

  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  saveSettings(
    {
      ...DEFAULT_SETTINGS,
      language: 'en',
      masterVolume: 42,
      reducedMotion: true,
      inventoryLayout: 'docked',
    },
    mockStorage
  );
  const loaded = loadSettings(mockStorage);
  assert.equal(loaded.language, 'en');
  assert.equal(loaded.masterVolume, 42);
  assert.equal(loaded.reducedMotion, true);
  assert.equal(loaded.inventoryLayout, 'docked');
});

test('save slots initialize empty and sanitize or clear entries safely', () => {
  const empty = createEmptySlots();
  assert.equal(empty.length, 3);
  assert.equal(empty.every((s) => !s.occupied), true);

  const sanitized = sanitizeSaveSlots([
    {
      slotIndex: 1,
      occupied: true,
      survivorName: 'Arthur',
      difficulty: 'severo',
      daysSurvived: 4,
      updatedAtIso: '2026-12-02T05:00:00Z',
    },
  ]);

  assert.equal(sanitized[0].occupied, true);
  assert.equal(sanitized[0].survivorName, 'Arthur');
  assert.equal(sanitized[0].difficulty, 'severo');
  assert.equal(sanitized[1].occupied, false);

  const cleared = clearSaveSlot(sanitized, 1);
  assert.equal(cleared[0].occupied, false);
  assert.equal(cleared[0].survivorName, null);
});

test('character body config clamps sliders, distinguishes male vs female anatomy, and keeps safe hand clearance', () => {
  assert.equal(clampBodyStat(-10), 0);
  assert.equal(clampBodyStat(140), 100);
  assert.equal(clampBodyStat(Number.NaN, 50), 50);

  const clean = sanitizeCharacterBodyConfig({
    bodyType: 'female',
    shoulderSize: 120,
    breastSize: -5,
  });
  assert.equal(clean.bodyType, 'female');
  assert.equal(clean.shoulderSize, 100);
  assert.equal(clean.breastSize, 0);
  assert.equal(clean.headSize, DEFAULT_CHARACTER_BODY.headSize);

  const maleDims = computeBodyDimensions({ ...DEFAULT_CHARACTER_BODY, bodyType: 'male' });
  const femaleDims = computeBodyDimensions({ ...DEFAULT_CHARACTER_BODY, bodyType: 'female' });

  // Male base has squarer/wider shoulders and fuller jaw than female base
  assert.ok(maleDims.shoulderHalf > femaleDims.shoulderHalf);
  assert.ok(maleDims.jawWidthRatio > femaleDims.jawWidthRatio);
  assert.ok(maleDims.chestContourDepth > 0);
  assert.equal(maleDims.breastLobeDepth, 0);

  // Female base has prominent breast lobes and narrower waist/shoulder silhouette
  assert.ok(femaleDims.breastLobeDepth > 0);
  assert.equal(femaleDims.chestContourDepth, 0);

  // Increasing breastSize increases female breast projection; chestSize increases male pec depth
  const largerBreasts = computeBodyDimensions({
    ...DEFAULT_CHARACTER_BODY,
    bodyType: 'female',
    breastSize: 95,
  });
  assert.ok(largerBreasts.breastLobeDepth > femaleDims.breastLobeDepth);

  const largerChest = computeBodyDimensions({
    ...DEFAULT_CHARACTER_BODY,
    bodyType: 'male',
    chestSize: 95,
  });
  assert.ok(largerChest.chestContourDepth > maleDims.chestContourDepth);

  // Wide torso with narrow shoulders never clips floating hands into the ribcage
  const wideTorso = computeBodyDimensions({
    ...DEFAULT_CHARACTER_BODY,
    bodyType: 'male',
    shoulderSize: 0,
    torsoWidth: 100,
    handSize: 100,
  });
  assert.ok(wideTorso.shoulderHalf > wideTorso.waistHalf);
  assert.ok(wideTorso.handOffsetX > wideTorso.waistHalf + 15);

  // Angle interpolation takes shortest wrap-around path
  const lerped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(lerped) - Math.PI) < 0.05);

  // Storage round-trip
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };
  saveCharacterBody({ ...DEFAULT_CHARACTER_BODY, bodyType: 'female', headSize: 72 }, mockStorage);
  const loaded = loadCharacterBody(mockStorage);
  assert.equal(loaded.bodyType, 'female');
  assert.equal(loaded.headSize, 72);
});
