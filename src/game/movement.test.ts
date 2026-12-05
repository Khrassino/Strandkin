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
  resolveModeSpeedPxPerSecond,
  resolveMovementSpeedPxPerSecond,
  resolveStaminaDrainMultiplier,
  resolveTerrainSpeedMultiplier,
  selectMovementMode,
  stepStamina,
} from './movement';
import { WorldSimulation } from './worldSim';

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
    Math.abs(resolveModeSpeedPxPerSecond('walk', movement) - 72.2) < 0.1
  );
  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('lightRun', movement) - 111.1) < 0.1
  );
  assert.ok(
    Math.abs(resolveModeSpeedPxPerSecond('intenseRun', movement) - 111.1) < 0.1
  );
  assert.equal(movement.modes.intenseRun.enabled, false);
});

test('walking 100 m takes 55.4 s ± 1 s at 6.5 km/h (72.2 px/s)', async () => {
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
    Math.abs(elapsed - 55.4) <= 1,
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
  assert.ok(Math.abs(light.getState().stamina - 90) < 0.05);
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
  assert.ok(Math.abs(walk.getState().stamina - 60) < 0.05);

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
  assert.ok(Math.abs(idle.getState().stamina - 70) < 0.05);
});

test('a full 100 stamina bar empties in 100 s of light running', async () => {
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
    Math.abs(elapsed - 100) <= 0.1,
    `light run lasted ${elapsed.toFixed(2)} s`
  );
  assert.equal(sim.getState().stamina, 0);
  assert.equal(sim.getState().exhausted, true);
  assert.equal(sim.step(input).movementMode, 'walk');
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
  // 10 s at lightRun (111.11 px/s = 1111.1 px, 1.0/s -> 90 stamina), not intenseRun (3.5/s -> 65 stamina).
  assert.ok(Math.abs(state.x - startX - 1111.11) < 1);
  assert.ok(Math.abs(state.stamina - 90) < 0.05);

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
    exhaustedDistance < 72.3 * 0.05 * 1.05,
    'exhausted player must move at walking speed'
  );

  // Walk regeneration is 2.5/s, so 0 -> 25 takes 10 s (200 steps).
  for (let i = 0; i < 198; i++) sim.step(runInput);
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
  assert.ok(Math.abs(squeezed - 36.11) < 0.5);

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
  assert.ok(Math.abs(fine.stamina - 91.5) < 0.05);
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
      idleRegenPerSecond: 5,
      walkRegenPerSecond: 2.5,
    },
    modes: {
      walk: { speedKmh: 4, staminaCostPerSecond: 0 },
      lightRun: { speedKmh: 6.5, staminaCostPerSecond: 0.8 },
      intenseRun: { speedKmh: 10, staminaCostPerSecond: 3.5 },
    },
    carryLoad: { minSpeedMultiplier: 0.6, fullLoadSpeedPenalty: 0.4 },
  };

  const badWalk = structuredClone(baseMovement);
  badWalk.modes.walk.staminaCostPerSecond = 1;
  assert.throws(
    () => validateMovementCatalog(badWalk, 'data/movement.json'),
    (err: unknown) =>
      err instanceof ContentValidationError &&
      err.file === 'data/movement.json' &&
      err.field === 'modes.walk.staminaCostPerSecond'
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
