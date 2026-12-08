export const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504]);

export interface FetchQueue {
  run<T>(task: () => Promise<T>): Promise<T>;
  readonly activeCount: number;
  readonly pendingCount: number;
}

export function createFetchQueue(maxConcurrent = 2): FetchQueue {
  const limit = Math.max(1, Math.floor(maxConcurrent));
  let active = 0;
  const waiters: Array<() => void> = [];

  const acquire = (): Promise<void> => {
    if (active < limit) {
      active++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      waiters.push(() => {
        active++;
        resolve();
      });
    });
  };

  const release = (): void => {
    active = Math.max(0, active - 1);
    const next = waiters.shift();
    if (next) {
      next();
    }
  };

  return {
    get activeCount() {
      return active;
    },
    get pendingCount() {
      return waiters.length;
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      await acquire();
      try {
        return await task();
      } finally {
        release();
      }
    },
  };
}

export const defaultDataFetchQueue = createFetchQueue(2);

export function parseRetryAfterMs(
  headerValue: string | null,
  nowMs: number = Date.now()
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds) && numericSeconds >= 0) {
    return Math.ceil(numericSeconds * 1000);
  }

  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    return Math.max(0, parsedDateMs - nowMs);
  }

  return null;
}

export interface ResilientFetchOptions {
  fetchImpl?: typeof fetch;
  queue?: FetchQueue;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function computeRetryDelayMs(
  attempt: number,
  retryAfterHeader: string | null,
  baseDelayMs: number,
  maxDelayMs: number,
  jitterRatio: number
): number {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) {
    return Math.min(Math.max(retryAfterMs, 100), 15_000);
  }
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  const jitter =
    jitterRatio > 0 ? Math.round(exponential * jitterRatio * Math.random()) : 0;
  return exponential + jitter;
}

/**
 * Queues network requests through a bounded concurrency limiter and retries
 * transient rate-limit / gateway errors (429, 502, 503, 504) with exponential
 * backoff and Retry-After support.
 */
export async function resilientFetch(
  input: string,
  init?: RequestInit,
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const queue = options.queue ?? defaultDataFetchQueue;
  const maxRetries = options.maxRetries ?? 6;
  const baseDelayMs = options.baseDelayMs ?? 350;
  const maxDelayMs = options.maxDelayMs ?? 6000;
  const jitterRatio = options.jitterRatio ?? 0.15;
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await queue.run(() => fetchImpl(input, init));
      if (
        response.ok ||
        !RETRYABLE_STATUS_CODES.has(response.status) ||
        attempt === maxRetries ||
        init?.signal?.aborted
      ) {
        return response;
      }

      const delayMs = computeRetryDelayMs(
        attempt,
        response.headers.get('retry-after'),
        baseDelayMs,
        maxDelayMs,
        jitterRatio
      );
      await response.body?.cancel?.().catch(() => {});
      await sleep(delayMs);
    } catch (err) {
      if (attempt === maxRetries || init?.signal?.aborted) {
        throw err;
      }
      const delayMs = computeRetryDelayMs(
        attempt,
        null,
        baseDelayMs,
        maxDelayMs,
        jitterRatio
      );
      await sleep(delayMs);
    }
  }

  // Unreachable, satisfies control-flow narrowing
  throw new Error(`Failed to fetch ${input}`);
}

const inFlightRequests = new Map<string, Promise<unknown>>();

/**
 * Shares an active in-flight promise by key (e.g. preventing duplicate requests
 * under React StrictMode or concurrent callers) without caching settled results.
 */
export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const promise = fn().finally(() => {
    if (inFlightRequests.get(key) === promise) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export interface RawBundleEntryMeta {
  path: string;
  byteLength: number;
}

export function parseRawBundle(buffer: ArrayBuffer): Map<string, ArrayBuffer> {
  if (buffer.byteLength < 4) {
    throw new Error('Raw bundle header is truncated.');
  }
  const view = new DataView(buffer);
  const headerByteLength = view.getUint32(0, true);
  if (headerByteLength <= 0 || 4 + headerByteLength > buffer.byteLength) {
    throw new Error('Raw bundle header length is invalid.');
  }
  const headerBytes = new Uint8Array(buffer, 4, headerByteLength);
  const headerText = new TextDecoder().decode(headerBytes);
  const entries = JSON.parse(headerText) as unknown;
  if (!Array.isArray(entries)) {
    throw new Error('Raw bundle manifest must be an array.');
  }

  const files = new Map<string, ArrayBuffer>();
  let offset = 4 + headerByteLength;
  for (const item of entries) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as RawBundleEntryMeta).path !== 'string' ||
      typeof (item as RawBundleEntryMeta).byteLength !== 'number' ||
      !Number.isInteger((item as RawBundleEntryMeta).byteLength) ||
      (item as RawBundleEntryMeta).byteLength < 0
    ) {
      throw new Error('Invalid raw bundle entry descriptor.');
    }
    const { path, byteLength } = item as RawBundleEntryMeta;
    if (offset + byteLength > buffer.byteLength) {
      throw new Error(`Raw bundle payload truncated for ${path}.`);
    }
    files.set(path, buffer.slice(offset, offset + byteLength));
    offset += byteLength;
  }
  return files;
}
