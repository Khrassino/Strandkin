import { RefObject, useEffect, useRef } from 'react';
import { GameEventBus } from '../game/events';
import {
  computeTargetFatigueIntensity,
  evaluateFatigueVisualState,
  generateOrganicVignetteRgba,
  OrganicVignetteOptions,
  stepFatigueIntensity,
} from '../game/fatigueEffect';

interface FatiguePostProcessOverlayProps {
  bus: GameEventBus;
  maxStamina: number;
  paused: boolean;
  targetRef: RefObject<HTMLDivElement | null>;
}

const VIGNETTE_BUFFER_WIDTH = 480;
const VIGNETTE_BUFFER_HEIGHT = 270;

function paintOrganicVignetteLayer(
  canvas: HTMLCanvasElement,
  options: Omit<OrganicVignetteOptions, 'width' | 'height'>
): void {
  canvas.width = VIGNETTE_BUFFER_WIDTH;
  canvas.height = VIGNETTE_BUFFER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rgba = generateOrganicVignetteRgba({
    width: VIGNETTE_BUFFER_WIDTH,
    height: VIGNETTE_BUFFER_HEIGHT,
    ...options,
  });
  const imageData = ctx.createImageData(
    VIGNETTE_BUFFER_WIDTH,
    VIGNETTE_BUFFER_HEIGHT
  );
  imageData.data.set(rgba);
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Camera-independent procedural fatigue post-processing layer.
 * Combines:
 *  1) Pre-baked organic irregular peripheral vignette canvases (zero per-frame noise loops)
 *  2) Smooth progressive desaturation applied strictly to the game canvas wrapper
 *  3) Slow respiratory luminosity oscillation without jarring flashes
 */
export function FatiguePostProcessOverlay({
  bus,
  maxStamina,
  paused,
  targetRef,
}: FatiguePostProcessOverlayProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const primaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const secondaryCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const staminaRef = useRef(maxStamina);
  const drainRateRef = useRef(0);
  const pausedRef = useRef(paused);
  const maxStaminaRef = useRef(Math.max(1, maxStamina));
  const intensityRef = useRef(0);
  const oscTimeRef = useRef(0);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    maxStaminaRef.current = Math.max(1, maxStamina);
  }, [maxStamina]);

  useEffect(() => {
    const primary = primaryCanvasRef.current;
    const secondary = secondaryCanvasRef.current;
    if (primary) {
      paintOrganicVignetteLayer(primary, {
        seed: 17,
        color: [5, 6, 8],
        innerClearRadius: 0.44,
        outerEdgeRadius: 1.06,
      });
    }
    if (secondary) {
      paintOrganicVignetteLayer(secondary, {
        seed: 73,
        color: [8, 9, 11],
        innerClearRadius: 0.48,
        outerEdgeRadius: 1.02,
        centerOffsetX: 0.04,
        centerOffsetY: -0.03,
      });
    }

    const unsubState = bus.on('world:stateUpdated', (state) => {
      staminaRef.current = state.stamina;
      drainRateRef.current = state.staminaDrainRate;
    });

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery?.matches ?? false;
    const handleMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
    };
    motionQuery?.addEventListener('change', handleMotionChange);

    let rafId = 0;
    let lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let lastAttrUpdateTs = 0;
    let lastFilterString = '';

    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - lastTs) / 1000));
      lastTs = now;

      if (!pausedRef.current) {
        oscTimeRef.current += dt;
        const target = computeTargetFatigueIntensity({
          staminaRatio: staminaRef.current / maxStaminaRef.current,
          drainRatePerSecond: drainRateRef.current,
        });
        intensityRef.current = stepFatigueIntensity(
          intensityRef.current,
          target,
          dt
        );
      }

      const visual = evaluateFatigueVisualState({
        intensity: intensityRef.current,
        timeSeconds: oscTimeRef.current,
        reducedMotion,
      });

      const targetEl = targetRef.current;
      const primaryEl = primaryCanvasRef.current;
      const secondaryEl = secondaryCanvasRef.current;

      if (visual.intensity <= 0.0005) {
        if (targetEl && lastFilterString !== '') {
          targetEl.style.filter = '';
          lastFilterString = '';
        }
        if (primaryEl && primaryEl.style.opacity !== '0') {
          primaryEl.style.opacity = '0';
          primaryEl.style.transform = 'scale(1)';
        }
        if (secondaryEl && secondaryEl.style.opacity !== '0') {
          secondaryEl.style.opacity = '0';
        }
      } else {
        const nextFilter = `saturate(${visual.saturation.toFixed(3)}) brightness(${visual.brightness.toFixed(3)})`;
        if (targetEl && nextFilter !== lastFilterString) {
          targetEl.style.filter = nextFilter;
          lastFilterString = nextFilter;
        }
        if (primaryEl) {
          primaryEl.style.opacity = visual.vignetteOpacity.toFixed(3);
          primaryEl.style.transform = `scale(${visual.vignetteScale.toFixed(4)})`;
        }
        if (secondaryEl) {
          secondaryEl.style.opacity = visual.secondaryVignetteOpacity.toFixed(3);
          secondaryEl.style.transform = `scale(${(visual.vignetteScale * 0.985).toFixed(4)})`;
        }
      }

      if (
        wrapperRef.current &&
        (now - lastAttrUpdateTs >= 100 || visual.intensity === 0)
      ) {
        lastAttrUpdateTs = now;
        wrapperRef.current.dataset.fatigueIntensity = visual.intensity.toFixed(3);
        wrapperRef.current.dataset.fatigueSaturation = visual.saturation.toFixed(3);
        wrapperRef.current.dataset.fatigueBrightness = visual.brightness.toFixed(3);
        wrapperRef.current.dataset.fatigueVignette = visual.vignetteOpacity.toFixed(3);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    const currentTarget = targetRef.current;

    return () => {
      window.cancelAnimationFrame(rafId);
      unsubState();
      motionQuery?.removeEventListener('change', handleMotionChange);
      if (currentTarget) {
        currentTarget.style.filter = '';
      }
    };
  }, [bus, targetRef]);

  return (
    <div
      ref={wrapperRef}
      data-testid="fatigue-overlay"
      data-fatigue-intensity="0.000"
      data-fatigue-saturation="1.000"
      data-fatigue-brightness="1.000"
      data-fatigue-vignette="0.000"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <canvas
        ref={primaryCanvasRef}
        className="pointer-events-none absolute -left-[8%] -top-[8%] h-[116%] w-[116%] opacity-0 will-change-transform"
      />
      <canvas
        ref={secondaryCanvasRef}
        className="pointer-events-none absolute -left-[8%] -top-[8%] h-[116%] w-[116%] opacity-0 will-change-transform"
      />
    </div>
  );
}
