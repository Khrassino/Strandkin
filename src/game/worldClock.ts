export type WorldClockListener = (
  deltaSeconds: number,
  elapsedSeconds: number
) => void;

export interface WorldClockOptions {
  initialElapsedSeconds?: number;
  initialPaused?: boolean;
  maxStepSeconds?: number;
  timeScale?: number;
}

const DEFAULT_MAX_STEP_SECONDS = 0.05;

/**
 * Central, Phaser/DOM-free simulation clock driven exclusively by simulation
 * step deltas. Respects pause state and scales cleanly so timed mechanics
 * (container searching, future resting, crafting, eating, or NPC tasks) share
 * one deterministic timeline without parallel wall-clock timers.
 */
export class WorldClock {
  private elapsedSeconds: number;
  private paused: boolean;
  private maxStepSeconds: number;
  private timeScale: number;
  private readonly listeners = new Set<WorldClockListener>();

  constructor(options?: WorldClockOptions) {
    const initialElapsed = options?.initialElapsedSeconds ?? 0;
    this.elapsedSeconds =
      Number.isFinite(initialElapsed) && initialElapsed >= 0
        ? initialElapsed
        : 0;
    this.paused = Boolean(options?.initialPaused);
    const maxStep = options?.maxStepSeconds ?? DEFAULT_MAX_STEP_SECONDS;
    this.maxStepSeconds =
      Number.isFinite(maxStep) && maxStep > 0 ? maxStep : DEFAULT_MAX_STEP_SECONDS;
    const scale = options?.timeScale ?? 1;
    this.timeScale = Number.isFinite(scale) && scale >= 0 ? scale : 1;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
  }

  getElapsedSeconds(): number {
    return this.elapsedSeconds;
  }

  setElapsedSeconds(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    this.elapsedSeconds = seconds;
  }

  getTimeScale(): number {
    return this.timeScale;
  }

  setTimeScale(scale: number): void {
    if (!Number.isFinite(scale) || scale < 0) return;
    this.timeScale = scale;
  }

  subscribe(listener: WorldClockListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Advances simulation time by a frame delta (clamped to `maxStepSeconds`)
   * scaled by `timeScale`. Returns `0` and skips listeners when paused or when
   * `rawDt` is non-positive/invalid.
   */
  advance(rawDt: number): number {
    if (this.paused || !Number.isFinite(rawDt) || rawDt <= 0) {
      return 0;
    }
    const clampedDt = Math.min(this.maxStepSeconds, rawDt);
    const effectiveDt = clampedDt * this.timeScale;
    if (effectiveDt <= 0) {
      return 0;
    }
    this.elapsedSeconds += effectiveDt;
    for (const listener of Array.from(this.listeners)) {
      listener(effectiveDt, this.elapsedSeconds);
    }
    return effectiveDt;
  }
}
