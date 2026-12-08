import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { bootstrapContentWithEvents, loadAndValidateContent } from './contentLoader';
import { ContentValidationError } from './dataValidator';
import { GameEventBus } from './events';
import { defaultBinaryFetcher } from './mapLoader';
import {
  createFetchQueue,
  parseRawBundle,
  parseRetryAfterMs,
  resilientFetch,
  singleFlight,
} from './netFetch';

function buildRawBundleFromMap(entries: Array<{ path: string; data: Buffer }>): ArrayBuffer {
  const manifest = entries.map((e) => ({ path: e.path, byteLength: e.data.byteLength }));
  const header = Buffer.from(JSON.stringify(manifest), 'utf-8');
  const size = Buffer.allocUnsafe(4);
  size.writeUInt32LE(header.byteLength, 0);
  const full = Buffer.concat([size, header, ...entries.map((e) => e.data)]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

test('resilientFetch retries HTTP 429 with Retry-After and recovers cleanly', async () => {
  const recordedDelays: number[] = [];
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls++;
    if (calls === 1) {
      return new Response('rate limited', {
        status: 429,
        headers: { 'Retry-After': '0.4' },
      });
    }
    if (calls === 2) {
      return new Response('still busy', { status: 503 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const res = await resilientFetch(
    '/data/test.json',
    { cache: 'no-store' },
    {
      fetchImpl: mockFetch,
      queue: createFetchQueue(2),
      baseDelayMs: 120,
      jitterRatio: 0,
      sleep: async (ms) => {
        recordedDelays.push(ms);
      },
    }
  );

  assert.equal(res.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(recordedDelays, [400, 240]);
});

test('resilientFetch does not retry non-retryable 404 responses', async () => {
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls++;
    return new Response('not found', { status: 404 });
  };

  const res = await resilientFetch(
    '/data/missing.json',
    undefined,
    {
      fetchImpl: mockFetch,
      queue: createFetchQueue(2),
      jitterRatio: 0,
      sleep: async () => {
        throw new Error('should not sleep on 404');
      },
    }
  );

  assert.equal(res.status, 404);
  assert.equal(calls, 1);
});

test('createFetchQueue enforces bounded concurrency across burst calls', async () => {
  const queue = createFetchQueue(2);
  let active = 0;
  let peak = 0;

  await Promise.all(
    Array.from({ length: 8 }, (_, idx) =>
      queue.run(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 15 + (idx % 3) * 5));
        active--;
      })
    )
  );

  assert.equal(peak, 2);
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.pendingCount, 0);
});

test('parseRetryAfterMs handles seconds, HTTP dates, and invalid values', () => {
  assert.equal(parseRetryAfterMs('2'), 2000);
  assert.equal(parseRetryAfterMs('0.25'), 250);
  assert.equal(parseRetryAfterMs(null), null);
  assert.equal(parseRetryAfterMs('invalid-header'), null);
  const futureIso = new Date(10_000).toUTCString();
  const parsedDateDelay = parseRetryAfterMs(futureIso, 7_500);
  assert.ok(parsedDateDelay !== null && parsedDateDelay >= 2000);
});

test('parseRawBundle unpacks concatenated raw files into independent slices', () => {
  const a = Buffer.from([1, 2, 3, 4]);
  const b = Buffer.from([10, 20, 30]);
  const packed = buildRawBundleFromMap([
    { path: 'data/maps/zona1/a.raw', data: a },
    { path: 'data/maps/zona1/b.raw', data: b },
  ]);

  const unpacked = parseRawBundle(packed);
  assert.equal(unpacked.size, 2);
  assert.deepEqual(Array.from(new Uint8Array(unpacked.get('data/maps/zona1/a.raw')!)), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(new Uint8Array(unpacked.get('data/maps/zona1/b.raw')!)), [10, 20, 30]);

  assert.throws(() => parseRawBundle(new ArrayBuffer(2)), /truncated/i);
});

test('singleFlight deduplicates concurrent in-flight calls without caching settled results', async () => {
  let executions = 0;
  const task = async () => {
    executions++;
    await new Promise((r) => setTimeout(r, 10));
    return executions;
  };

  const [r1, r2] = await Promise.all([
    singleFlight('test:key', task),
    singleFlight('test:key', task),
  ]);
  assert.equal(r1, 1);
  assert.equal(r2, 1);
  assert.equal(executions, 1);

  const r3 = await singleFlight('test:key', task);
  assert.equal(r3, 2);
  assert.equal(executions, 2);
});

test('loadAndValidateContent uses consolidated bundles and recovers from HTTP 429 cleanly', async () => {
  const dataRoot = path.resolve(process.cwd(), 'data');
  const jsonPaths = [
    'data/appearance.json',
    'data/traits.json',
    'data/presets.json',
    'data/zones.json',
    'data/vegetation.json',
    'data/collision.json',
    'data/terrain_density.json',
    'data/movement.json',
    'data/terrain_speed.json',
    'data/terrain_map.json',
    'data/interactions.json',
    'data/inventory.json',
    'data/maps/zona1/zona1.json',
    'data/maps/zona1/objects.json',
  ];
  const rawPaths = [
    'data/maps/zona1/terreno.raw',
    'data/maps/zona1/altura.raw',
    'data/maps/zona1/zona.raw',
    'data/maps/zona1/densidade.raw',
  ];

  const jsonFiles: Record<string, string> = {};
  for (const rel of jsonPaths) {
    jsonFiles[rel] = await fs.readFile(path.join(process.cwd(), rel), 'utf-8');
  }
  const jsonBundleBody = JSON.stringify({ files: jsonFiles });

  const rawEntries = await Promise.all(
    rawPaths.map(async (rel) => ({
      path: rel,
      data: await fs.readFile(path.join(dataRoot, '..', rel)),
    }))
  );
  const rawBundleBuffer = buildRawBundleFromMap(rawEntries);

  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  let jsonAttempts = 0;
  let rawAttempts = 0;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === '/data/_bundle.json') {
      jsonAttempts++;
      if (jsonAttempts <= 2) {
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '0' },
        });
      }
      return new Response(jsonBundleBody, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/data/_raw_bundle.bin') {
      rawAttempts++;
      if (rawAttempts === 1) {
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '0' },
        });
      }
      return new Response(rawBundleBuffer, {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    }
    return new Response('unexpected per-file request', { status: 404 });
  }) as typeof fetch;

  try {
    const bus = new GameEventBus();
    let loadedEventCount = 0;
    bus.on('content:loaded', () => {
      loadedEventCount++;
    });

    const registry = await bootstrapContentWithEvents(
      bus,
      undefined,
      defaultBinaryFetcher
    );

    assert.equal(loadedEventCount, 1);
    assert.ok(registry.maps.zona1);
    assert.equal(registry.maps.zona1.widthBlocks, 440);
    // Confirm only bundle endpoints were requested (no 17-file fan-out)
    assert.equal(
      requestedUrls.every((u) => u === '/data/_bundle.json' || u === '/data/_raw_bundle.bin'),
      true
    );
    assert.equal(jsonAttempts, 3);
    assert.equal(rawAttempts, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('loadAndValidateContent falls back to individual files on 404 bundle and preserves exact ContentValidationError reporting', async () => {
  const originalFetch = globalThis.fetch;
  const jsonFiles: Record<string, string> = {};
  const basePaths = [
    'data/appearance.json',
    'data/traits.json',
    'data/presets.json',
    'data/zones.json',
    'data/vegetation.json',
    'data/collision.json',
    'data/terrain_density.json',
    'data/movement.json',
    'data/terrain_speed.json',
    'data/terrain_map.json',
    'data/interactions.json',
    'data/inventory.json',
  ];
  for (const rel of basePaths) {
    jsonFiles[rel] = await fs.readFile(path.join(process.cwd(), rel), 'utf-8');
  }
  jsonFiles['data/terrain_map.json'] = '{ broken json ';

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/data/_bundle.json') {
      return new Response('missing', { status: 404 });
    }
    const rel = url.replace(/^\/+/, '');
    if (rel in jsonFiles) {
      return new Response(jsonFiles[rel], { status: 200 });
    }
    return new Response('missing', { status: 404 });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => loadAndValidateContent(),
      (err: unknown) => {
        assert.ok(err instanceof ContentValidationError);
        assert.equal(err.file, 'data/terrain_map.json');
        assert.equal(err.field, '(root)');
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
