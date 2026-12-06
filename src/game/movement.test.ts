import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_FILE_PATHS, loadAndValidateContent } from './contentLoader';
import {
  ContentValidationError,
  validateMovementCatalog,
  validateTerrainSpeedCatalog,
} from './dataValidator';
import {
  kmhToPixelsPerSecond,
  resolveCarryLoadSpeedMultiplier,
  resolveCarryLoadStaminaDrainMultiplier,
  resolveEffectiveStaminaDrainPerSecond,
  resolveEffectiveStaminaRegenPerSecond,
  resolveModeEffectiveBaseSpeedKmh,
  resolveModeSpeedPxPerSecond,
  resolveMovementSpeedPxPerSecond,
  resolveStaminaDrainMultiplier,
  resolveTerrainSpeedMultiplier,
  selectMovementMode,
  stepStamina,
} from './movement';
import { GameEventBus } from './events';
import { createDefaultCharacterProfile } from './characterProfile';
import { createInitialRunSave } from './saves';
import { getDefaultRulesForDifficulty } from '../data/rules';
import { WorldSimulation, createWorldSystemsBridge } from './worldSim';

const fsTextFetcher = async (relPath: string): Promise<string> => {
  const fullPath = path.resolve(process.cwd(), relPath);
  return fs.readFile(fullPath, 'utf-8');
};

let registryPromise: ReturnType<typeof loadAndValidateContent> | null = null;
function getRegistry() {
  if (!registryPromise) {
    registryPromise = loadAndValidateContent(fsTextFetcher);
  }
  return registryPromise;
}

async function fixtures() {
  const registry = await getRegistry();
  const zone = registry.zones.zones[0];
  return { registry, zone };
}

function simConfig(registry: Awaited<ReturnType<typeof getRegistry>>) {
  return {
    movement: registry.movement,
    terrainSpeed: registry.terrainSpeed,
  };
}

test('movement.json defines km/h to px/s scale and exact mode speeds', async () => {
  const { registry } = await fixtures();
  const { movement } = registry;

  assert.equal(movement.scale.pixelsPerMeter, 40);
  assert.ok(Math.abs(kmhToPixelsPerSecond(1, 40) - 11.11) < 0.01);

  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('walk', movement) - 94.4) < 0.1
  );
  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('lightRun', movement) - 155.6) < 0.1
  );
  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('intenseRun', movement) - 111.1) < 0.1
  );
  assert.equal(movement.modes.intenseRun.enabled, false);
  assert.equal(movement.modes.lightRun.staminaCostPerSecond, 2.5);
  assert.equal(movement.carryLoad.fullLoadStaminaDrainBonus, 0.5);
  assert.equal(movement.conditioning.defaultLevelId, 'normal');
  assert.deepEqual(
    movement.conditioning.levels.map((l) => [
      l.level,
      l.label['pt-BR'],
      l.staminaCostPerSecond,
      l.runSpeedMultiplier,
      l.staminaRegenMultiplier,
    ]),
    [
      [1, 'Sedentário', 5.0, 0.8, 0.6],
      [2, 'Fora de forma', 3.5, 0.9, 0.8],
      [3, 'Normal', 2.5, 1.0, 1.0],
      [4, 'Ativo', 1.5, 1.1, 1.2],
      [5, 'Atlético', 1.0, 1.2, 1.4],
    ]
  );
  assert.equal(movement.bodyWeight.defaultLevelId, 'eutrophic');
  assert.deepEqual(
    movement.bodyWeight.levels.map((w) => [
      w.level,
      w.label['pt-BR'],
      w.runBaseSpeedKmh,
      w.staminaDrainMultiplier,
      w.staminaRegenMultiplier,
    ]),
    [
      [1, 'Esquelético', 15, 0.8, 1.2],
      [2, 'Magro', 14.5, 0.9, 1.1],
      [3, 'Eutrófico', 14, 1.0, 1.0],
      [4, 'Sobrepeso', 13.5, 1.2, 0.9],
      [5, 'Obeso', 13, 1.4, 0.8],
    ]
  );
});

test('walking 100 m takes 42.4 s ± 1 s at 8.5 km/h (94.4 px/s)', async () => {
  const { registry, zone } = await fixtures();
  const sim = new WorldSimulation(
    zone,
    { x: 300, y: 300, facingAngle: 0 },
    undefined,
    simConfig(registry)
  );

  const startX = sim.getState().x;
  let elapsed = 0;
  let state = sim.getState();
  while (state.x - startX < 4000 && elapsed < 90) {
    state = sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 5000,
      aimWorldY: 300,
      dt: 1 / 60,
    });
    elapsed += 1 / 60;
  }

  assert.ok(state.x - startX >= 4000);
  assert.ok(
    Math.abs(elapsed - 42.4) <= 1,
    `100 m walk took ${elapsed.toFixed(2)} s`
  );
});

test('running drains stamina and walking/idling regenerates it', async () => {
  const { registry, zone } = await fixtures();
  const config = simConfig(registry);

  const light = new WorldSimulation(zone, undefined, undefined, config);
  for (let i = 0; i < 200; i++) {
    light.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 5000,
      aimWorldY: zone.spawn.y,
      dt: 0.05,
      run: true,
    });
  }
  assert.ok(Math.abs(light.getState().stamina - 75) < 0.05);
  assert.equal(light.getState().movementMode, 'lightRun');

  const walk = new WorldSimulation(zone, undefined, undefined, {
    ...config,
    stamina: 50,
  });
  for (let i = 0; i < 80; i++) {
    walk.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 5000,
      aimWorldY: zone.spawn.y,
      dt: 0.05,
    });
  }
  assert.ok(Math.abs(walk.getState().stamina - 54) < 0.05);

  const idle = new WorldSimulation(zone, undefined, undefined, {
    ...config,
    stamina: 50,
  });
  for (let i = 0; i < 80; i++) {
    idle.step({
      moveX: 0,
      moveY: 0,
      aimWorldX: zone.spawn.x,
      aimWorldY: zone.spawn.y,
      dt: 0.05,
    });
  }
  assert.ok(Math.abs(idle.getState().stamina - 58) < 0.05);
});

test('a full 100 stamina bar empties in 40 s of light running at Normal conditioning', async () => {
  const { registry, zone } = await fixtures();
  const sim = new WorldSimulation(
    zone,
    { x: 300, y: 300, facingAngle: 0 },
    undefined,
    simConfig(registry)
  );

  const input = {
    moveX: 1,
    moveY: 0,
    aimWorldX: 5000,
    aimWorldY: 300,
    dt: 0.05,
    run: true,
  };

  let elapsed = 0;
  for (let i = 0; i < 3000; i++) {
    const state = sim.step(input);
    elapsed += input.dt;
    if (state.exhausted) break;
  }

  assert.ok(
    Math.abs(elapsed - 40) <= 0.1,
    `light run lasted ${elapsed.toFixed(2)} s`
  );
  assert.equal(sim.getState().stamina, 0);
  assert.equal(sim.getState().exhausted, true);
  assert.equal(sim.step(input).movementMode, 'walk');
});

test('conditioning levels scale running stamina drain (5.0 to 1.0/s) and run speed (0.8x to 1.2x)', async () => {
  const { registry, zone } = await fixtures();
  const expected = [
    ['sedentary', 5.0, 50, 0.8],
    ['out_of_shape', 3.5, 65, 0.9],
    ['normal', 2.5, 75, 1.0],
    ['active', 1.5, 85, 1.1],
    ['athletic', 1.0, 90, 1.2],
  ] as const;

  for (const [levelId, expectedRate, expectedRemaining, expectedSpeedMult] of expected) {
    assert.equal(
      resolveEffectiveStaminaDrainPerSecond({
        mode: 'lightRun',
        conditioningLevel: levelId,
        carryLoadRatio: 0,
        drainMultiplier: 1,
        catalog: registry.movement,
      }),
      expectedRate
    );
    assert.ok(
      Math.abs(
        resolveModeEffectiveBaseSpeedKmh('lightRun', registry.movement, levelId, 'eutrophic') -
          14 * expectedSpeedMult
      ) < 1e-9
    );
    assert.equal(
      resolveModeEffectiveBaseSpeedKmh('walk', registry.movement, levelId, 'eutrophic'),
      8.5
    );

    const sim = new WorldSimulation(
      zone,
      { x: 300, y: 300, facingAngle: 0 },
      undefined,
      { ...simConfig(registry), conditioningLevel: levelId }
    );
    const startX = sim.getState().x;
    for (let i = 0; i < 200; i++) {
      sim.step({
        moveX: 1,
        moveY: 0,
        aimWorldX: 5000,
        aimWorldY: 300,
        dt: 0.05,
        run: true,
      });
    }
    assert.ok(
      Math.abs(sim.getState().stamina - expectedRemaining) < 0.05,
      `level ${levelId} left ${sim.getState().stamina}`
    );
    const expectedDist = kmhToPixelsPerSecond(14 * expectedSpeedMult, 40) * 10;
    assert.ok(
      Math.abs(sim.getState().x - startX - expectedDist) < 0.5,
      `level ${levelId} distance ${sim.getState().x - startX}`
    );
  }

  const bus = new GameEventBus();
  const profile = createDefaultCharacterProfile(registry, 'pt-BR');
  const runSave = createInitialRunSave(
    profile,
    'normal',
    getDefaultRulesForDifficulty('normal'),
    zone
  );
  const bridge = createWorldSystemsBridge(bus, runSave, registry);
  let latestLevel = 'normal';
  let latestWeight = 'eutrophic';
  bus.on('world:stateUpdated', (s) => {
    latestLevel = s.conditioningLevel;
    latestWeight = s.bodyWeightLevel;
  });
  bus.emit('world:conditioningChangeRequested', { level: 'athletic' });
  bus.emit('world:bodyWeightChangeRequested', { level: 'obese' });
  assert.equal(latestLevel, 'athletic');
  assert.equal(latestWeight, 'obese');
  bridge.dispose();
});

test('body weight levels define run base speed (15 to 13 km/h) and scale stamina drain', async () => {
  const { registry, zone } = await fixtures();
  const expected = [
    ['skeletal', 15, 0.8],
    ['lean', 14.5, 0.9],
    ['eutrophic', 14, 1.0],
    ['overweight', 13.5, 1.2],
    ['obese', 13, 1.4],
  ] as const;

  for (const [weightId, expectedBaseKmh, expectedDrainMult] of expected) {
    assert.equal(
      resolveModeEffectiveBaseSpeedKmh('lightRun', registry.movement, 'normal', weightId),
      expectedBaseKmh
    );
    assert.equal(
      resolveEffectiveStaminaDrainPerSecond({
        mode: 'lightRun',
        conditioningLevel: 'normal',
        bodyWeightLevel: weightId,
        carryLoadRatio: 0,
        drainMultiplier: 1,
        catalog: registry.movement,
      }),
      2.5 * expectedDrainMult
    );

    const sim = new WorldSimulation(
      zone,
      { x: 300, y: 300, facingAngle: 0 },
      undefined,
      { ...simConfig(registry), conditioningLevel: 'normal', bodyWeightLevel: weightId }
    );
    const startX = sim.getState().x;
    for (let i = 0; i < 200; i++) {
      sim.step({
        moveX: 1,
        moveY: 0,
        aimWorldX: 5000,
        aimWorldY: 300,
        dt: 0.05,
        run: true,
      });
    }
    const expectedDist = kmhToPixelsPerSecond(expectedBaseKmh, 40) * 10;
    assert.ok(Math.abs(sim.getState().x - startX - expectedDist) < 0.5);
    assert.ok(Math.abs(sim.getState().stamina - (100 - 2.5 * expectedDrainMult * 10)) < 0.05);
  }
});

test('conditioning and body weight scale stamina recovery, and standing still recovers faster than walking', async () => {
  const { registry, zone } = await fixtures();
  const { movement } = registry;

  const cases = [
    ['sedentary', 'obese', 0.6 * 0.8],
    ['normal', 'eutrophic', 1.0 * 1.0],
    ['athletic', 'skeletal', 1.4 * 1.2],
  ] as const;

  for (const [condId, weightId, mult] of cases) {
    const idleRate = resolveEffectiveStaminaRegenPerSecond({
      moving: false,
      conditioningLevel: condId,
      bodyWeightLevel: weightId,
      catalog: movement,
    });
    const walkRate = resolveEffectiveStaminaRegenPerSecond({
      moving: true,
      conditioningLevel: condId,
      bodyWeightLevel: weightId,
      catalog: movement,
    });
    assert.ok(Math.abs(idleRate - movement.stamina.idleRegenPerSecond * mult) < 1e-9);
    assert.ok(Math.abs(walkRate - movement.stamina.walkRegenPerSecond * mult) < 1e-9);
    assert.ok(idleRate > walkRate, 'standing still must recover faster than walking');

    const idleSim = new WorldSimulation(zone, undefined, undefined, {
      ...simConfig(registry),
      stamina: 20,
      conditioningLevel: condId,
      bodyWeightLevel: weightId,
    });
    const walkSim = new WorldSimulation(zone, undefined, undefined, {
      ...simConfig(registry),
      stamina: 20,
      conditioningLevel: condId,
      bodyWeightLevel: weightId,
    });
    for (let i = 0; i < 80; i++) {
      idleSim.step({
        moveX: 0,
        moveY: 0,
        aimWorldX: zone.spawn.x,
        aimWorldY: zone.spawn.y,
        dt: 0.05,
      });
      walkSim.step({
        moveX: 1,
        moveY: 0,
        aimWorldX: 5000,
        aimWorldY: zone.spawn.y,
        dt: 0.05,
      });
    }
    assert.ok(
      Math.abs(idleSim.getState().stamina - (20 + idleRate * 4)) < 0.05
    );
    assert.ok(
      Math.abs(walkSim.getState().stamina - (20 + walkRate * 4)) < 0.05
    );
    assert.ok(idleSim.getState().stamina > walkSim.getState().stamina);
  }
});

test('carry load increases stamina drain linearly with supported weight while walk stays free', async () => {
  const { registry, zone } = await fixtures();
  const { movement } = registry;

  const mult0 = resolveCarryLoadStaminaDrainMultiplier(0, movement);
  const mult50 = resolveCarryLoadStaminaDrainMultiplier(0.5, movement);
  const mult100 = resolveCarryLoadStaminaDrainMultiplier(1, movement);
  assert.equal(mult0, 1);
  assert.equal(mult50, 1.25);
  assert.equal(mult100, 1.5);
  assert.ok(Math.abs((mult50 - mult0) - (mult100 - mult50)) < 1e-9);
  assert.equal(resolveCarryLoadStaminaDrainMultiplier(3, movement), 1.5);

  const sim = new WorldSimulation(
    zone,
    { x: 300, y: 300, facingAngle: 0 },
    undefined,
    { ...simConfig(registry), conditioningLevel: 'normal', carryLoadRatio: 1 }
  );
  for (let i = 0; i < 200; i++) {
    sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 5000,
      aimWorldY: 300,
      dt: 0.05,
      run: true,
    });
  }
  // Normal (2.5/s) * full carry load (1.5x) = 3.75/s -> 10 s drains 37.5 -> 62.5 left.
  assert.ok(Math.abs(sim.getState().stamina - 62.5) < 0.05);

  // Walking even at full carry load still regenerates stamina.
  const beforeWalk = sim.getState().stamina;
  sim.step({
    moveX: 1,
    moveY: 0,
    aimWorldX: 5000,
    aimWorldY: 300,
    dt: 0.05,
    run: false,
  });
  assert.ok(sim.getState().stamina > beforeWalk);
});

test('disabled intenseRun is ignored by selection and simulation', async () => {
  const { registry, zone } = await fixtures();
  assert.equal(registry.movement.modes.intenseRun.enabled, false);

  assert.equal(
    selectMovementMode({
      moving: true,
      runRequested: true,
      intenseRequested: true,
      intenseEnabled: false,
      squeezing: false,
      exhausted: false,
    }),
    'lightRun'
  );
  assert.equal(
    selectMovementMode({
      moving: true,
      runRequested: false,
      intenseRequested: true,
      intenseEnabled: false,
      squeezing: false,
      exhausted: false,
    }),
    'walk'
  );

  const sim = new WorldSimulation(
    zone,
    { x: 300, y: 300, facingAngle: 0 },
    undefined,
    simConfig(registry)
  );
  const startX = sim.getState().x;
  let state = sim.getState();
  for (let i = 0; i < 200; i++) {
    state = sim.step({
      moveX: 1,
      moveY: 0,
      aimWorldX: 5000,
      aimWorldY: 300,
      dt: 0.05,
      run: true,
      intense: true,
    });
  }

  assert.equal(state.movementMode, 'lightRun');
  // 10 s at lightRun (155.56 px/s = 1555.6 px, 2.5/s -> 75 stamina), not intenseRun (3.5/s -> 65 stamina).
  assert.ok(Math.abs(state.x - startX - 1555.56) < 1);
  assert.ok(Math.abs(state.stamina - 75) < 0.05);

  const walkOnly = sim.step({
    moveX: 1,
    moveY: 0,
    aimWorldX: 5000,
    aimWorldY: 300,
    dt: 0.05,
    run: false,
    intense: true,
  });
  assert.equal(walkOnly.movementMode, 'walk');
});

test('exhaustion at 0 stamina forces a walk until the recovery threshold', async () => {
  const { registry, zone } = await fixtures();
  const sim = new WorldSimulation(zone, undefined, undefined, {
    ...simConfig(registry),
    stamina: 5,
  });

  const runInput = {
    moveX: 1,
    moveY: 0,
    aimWorldX: 5000,
    aimWorldY: zone.spawn.y,
    dt: 0.05,
    run: true,
  };

  for (let i = 0; i < 200; i++) {
    sim.step(runInput);
    if (sim.getState().exhausted) break;
  }
  let state = sim.getState();
  assert.equal(state.stamina, 0);
  assert.equal(state.exhausted, true);

  const before = state.x;
  const firstWalkStep = sim.step(runInput);
  assert.equal(firstWalkStep.movementMode, 'walk');
  const exhaustedDistance = firstWalkStep.x - before;
  assert.ok(
    exhaustedDistance < 94.5 * 0.05 * 1.05,
    'exhausted player must move at walking speed'
  );

  // Walk regeneration is 1.0/s, so 0 -> 25 takes 25 s (500 steps).
  for (let i = 0; i < 498; i++) sim.step(runInput);
  state = sim.getState();
  assert.equal(state.exhausted, true);
  assert.ok(state.stamina < 25);

  for (let i = 0; i < 1; i++) sim.step(runInput);
  state = sim.getState();
  assert.equal(state.exhausted, false);
  assert.ok(state.stamina >= 25);

  state = sim.step(runInput);
  assert.equal(state.movementMode, 'lightRun');
});

test('terrain, carry load, squeezing and traits scale movement as configured', async () => {
  const { registry } = await fixtures();
  const { movement, terrainSpeed } = registry;

  assert.equal(
    resolveTerrainSpeedMultiplier('base', 0, terrainSpeed),
    terrainSpeed.base
  );
  assert.equal(
    resolveTerrainSpeedMultiplier('moss', 0, terrainSpeed),
    terrainSpeed.moss
  );
  assert.equal(
    resolveTerrainSpeedMultiplier('soil', 0, terrainSpeed),
    terrainSpeed.soil
  );
  assert.equal(
    resolveTerrainSpeedMultiplier('litter', 0, terrainSpeed),
    terrainSpeed.litter
  );
  assert.equal(
    resolveTerrainSpeedMultiplier('base', 1, terrainSpeed),
    terrainSpeed.snow
  );
  assert.equal(
    resolveTerrainSpeedMultiplier('moss', 0.2, terrainSpeed),
    terrainSpeed.moss
  );

  assert.equal(resolveCarryLoadSpeedMultiplier(0, movement), 1);
  assert.ok(Math.abs(resolveCarryLoadSpeedMultiplier(0.5, movement) - 0.8) < 1e-9);
  assert.ok(Math.abs(resolveCarryLoadSpeedMultiplier(1, movement) - 0.6) < 1e-9);
  assert.equal(resolveCarryLoadSpeedMultiplier(4, movement), 0.6);

  const squeezed = resolveMovementSpeedPxPerSecond({
    mode: 'walk',
    catalog: movement,
    terrainMultiplier: 1,
    carryLoadRatio: 0,
    passageMultiplier: 0.5,
  });
  assert.ok(Math.abs(squeezed - 47.22) < 0.5);

  assert.equal(
    selectMovementMode({
      moving: true,
      runRequested: true,
      intenseRequested: true,
      squeezing: true,
      exhausted: false,
    }),
    'walk',
    'squeezing must prevent running'
  );
  assert.equal(
    selectMovementMode({
      moving: true,
      runRequested: true,
      intenseRequested: true,
      squeezing: false,
      exhausted: true,
    }),
    'walk'
  );

  assert.equal(resolveStaminaDrainMultiplier(undefined), 1);
  assert.equal(
    resolveStaminaDrainMultiplier({ odds_stamina_drain: 0.85 }),
    0.85
  );
  assert.equal(
    resolveStaminaDrainMultiplier({ odds_stamina_drain: 1.2 }),
    1.2
  );
});

test('stamina drain respects odds_stamina_drain and is framerate independent', async () => {
  const { registry, zone } = await fixtures();
  const config = { ...simConfig(registry), staminaDrainMultiplier: 0.85 };

  const simulate = (dt: number) => {
    const sim = new WorldSimulation(
      zone,
      { x: 300, y: 300, facingAngle: 0 },
      undefined,
      config
    );
    let state = sim.getState();
    const steps = Math.round(10 / dt);
    for (let i = 0; i < steps; i++) {
      state = sim.step({
        moveX: 1,
        moveY: 0,
        aimWorldX: 5000,
        aimWorldY: 300,
        dt,
        run: true,
      });
    }
    return state;
  };

  const fine = simulate(1 / 120);
  const coarse = simulate(1 / 30);
  // 10 s at Normal (2.5/s) * 0.85 trait = 21.25 drain -> 78.75 stamina.
  assert.ok(Math.abs(fine.stamina - 78.75) < 0.05);
  assert.ok(Math.abs(fine.stamina - coarse.stamina) < 0.01);
  assert.ok(Math.abs(fine.x - coarse.x) < 0.1);
});

test('editing movement.json values changes behaviour without code changes', async () => {
  const raw = JSON.parse(await fsTextFetcher(DATA_FILE_PATHS.movement));
  const faster = validateMovementCatalog(raw, DATA_FILE_PATHS.movement);
  faster.modes.walk.speedKmh = 8;
  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('walk', faster) - 88.89) < 0.01
  );
});

test('movement and terrain speed validators report file and field', () => {
  const baseMovement = {
    scale: { pixelsPerMeter: 40 },
    stamina: {
      max: 100,
      exhaustedUntil: 25,
      idleRegenPerSecond: 2,
      walkRegenPerSecond: 1,
    },
    modes: {
      walk: { speedKmh: 4, staminaCostPerSecond: 0 },
      lightRun: { speedKmh: 6.5, staminaCostPerSecond: 0.8 },
      intenseRun: { speedKmh: 10, staminaCostPerSecond: 3.5 },
    },
    carryLoad: {
      minSpeedMultiplier: 0.6,
      fullLoadSpeedPenalty: 0.4,
      fullLoadStaminaDrainBonus: 0.5,
    },
    conditioning: {
      defaultLevelId: 'normal' as const,
      levels: [
        {
          id: 'sedentary' as const,
          level: 1,
          label: { 'pt-BR': 'Sedentário', en: 'Sedentary' },
          staminaCostPerSecond: 5.0,
          runSpeedMultiplier: 0.8,
          staminaRegenMultiplier: 0.6,
        },
        {
          id: 'out_of_shape' as const,
          level: 2,
          label: { 'pt-BR': 'Fora de forma', en: 'Out of shape' },
          staminaCostPerSecond: 3.5,
          runSpeedMultiplier: 0.9,
          staminaRegenMultiplier: 0.8,
        },
        {
          id: 'normal' as const,
          level: 3,
          label: { 'pt-BR': 'Normal', en: 'Normal' },
          staminaCostPerSecond: 2.5,
          runSpeedMultiplier: 1.0,
          staminaRegenMultiplier: 1.0,
        },
        {
          id: 'active' as const,
          level: 4,
          label: { 'pt-BR': 'Ativo', en: 'Active' },
          staminaCostPerSecond: 1.5,
          runSpeedMultiplier: 1.1,
          staminaRegenMultiplier: 1.2,
        },
        {
          id: 'athletic' as const,
          level: 5,
          label: { 'pt-BR': 'Atlético', en: 'Athletic' },
          staminaCostPerSecond: 1.0,
          runSpeedMultiplier: 1.2,
          staminaRegenMultiplier: 1.4,
        },
      ],
    },
    bodyWeight: {
      defaultLevelId: 'eutrophic' as const,
      levels: [
        {
          id: 'skeletal' as const,
          level: 1,
          label: { 'pt-BR': 'Esquelético', en: 'Skeletal' },
          runBaseSpeedKmh: 15,
          staminaDrainMultiplier: 0.8,
          staminaRegenMultiplier: 1.2,
        },
        {
          id: 'lean' as const,
          level: 2,
          label: { 'pt-BR': 'Magro', en: 'Lean' },
          runBaseSpeedKmh: 14.5,
          staminaDrainMultiplier: 0.9,
          staminaRegenMultiplier: 1.1,
        },
        {
          id: 'eutrophic' as const,
          level: 3,
          label: { 'pt-BR': 'Eutrófico', en: 'Eutrophic' },
          runBaseSpeedKmh: 14,
          staminaDrainMultiplier: 1.0,
          staminaRegenMultiplier: 1.0,
        },
        {
          id: 'overweight' as const,
          level: 4,
          label: { 'pt-BR': 'Sobrepeso', en: 'Overweight' },
          runBaseSpeedKmh: 13.5,
          staminaDrainMultiplier: 1.2,
          staminaRegenMultiplier: 0.9,
        },
        {
          id: 'obese' as const,
          level: 5,
          label: { 'pt-BR': 'Obeso', en: 'Obese' },
          runBaseSpeedKmh: 13,
          staminaDrainMultiplier: 1.4,
          staminaRegenMultiplier: 0.8,
        },
      ],
    },
  };

  const badRegenOrder = structuredClone(baseMovement);
  badRegenOrder.stamina.idleRegenPerSecond = 0.8;
  assert.throws(
    () => validateMovementCatalog(badRegenOrder, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'stamina.idleRegenPerSecond'
  );

  const badWalk = structuredClone(baseMovement);
  badWalk.modes.walk.staminaCostPerSecond = 1;
  assert.throws(
    () => validateMovementCatalog(badWalk, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'modes.walk.staminaCostPerSecond'
  );

  const badConditioningDefault = structuredClone(baseMovement) as Record<
    string,
    unknown
  >;
  (badConditioningDefault.conditioning as Record<string, unknown>).defaultLevelId =
    'missing_level';
  assert.throws(
    () => validateMovementCatalog(badConditioningDefault, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'conditioning.defaultLevelId'
  );

  const badBodyWeightDefault = structuredClone(baseMovement) as Record<
    string,
    unknown
  >;
  (badBodyWeightDefault.bodyWeight as Record<string, unknown>).defaultLevelId =
    'missing_weight';
  assert.throws(
    () => validateMovementCatalog(badBodyWeightDefault, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'bodyWeight.defaultLevelId'
  );

  assert.throws(
    () =>
      validateTerrainSpeedCatalog(
        { base: 1, moss: 0.95, soil: 0.9, litter: 0.9, snow: 0.75, snowCoverThreshold: 2 },
        'data/terrain_speed.json'
      ),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/terrain_speed.json' &&
      err.field === 'snowCoverThreshold'
  );

  const badEnabled = structuredClone(baseMovement) as Record<string, unknown>;
  (badEnabled.modes as Record<string, Record<string, unknown>>).intenseRun.enabled =
    'no';
  assert.throws(
    () => validateMovementCatalog(badEnabled, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'modes.intenseRun.enabled'
  );

  const step = stepStamina({
    stamina: 100,
    exhausted: false,
    mode: 'lightRun',
    moving: true,
    dt: 1,
    drainMultiplier: 1,
    catalog: baseMovement,
  });
  assert.ok(Math.abs(step.stamina - 99.2) < 1e-9);
});
