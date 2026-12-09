import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

interface ScrollIndicatorRailProps {
  scrollRef: RefObject<HTMLElement | null>;
  side: 'left' | 'right';
  ariaLabel?: string;
}

interface ScrollMetrics {
  overflows: boolean;
  thumbHeightRatio: number;
  scrollRatio: number;
}

const EMPTY_METRICS: ScrollMetrics = {
  overflows: false,
  thumbHeightRatio: 1,
  scrollRatio: 0,
};

export function ScrollIndicatorRail({
  scrollRef,
  side,
  ariaLabel,
}: ScrollIndicatorRailProps) {
  const [metrics, setMetrics] = useState<ScrollMetrics>(EMPTY_METRICS);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setMetrics(EMPTY_METRICS);
      return;
    }
    const { scrollHeight, clientHeight, scrollTop } = el;
    const maxScroll = scrollHeight - clientHeight;
    if (maxScroll <= 2 || clientHeight <= 0) {
      setMetrics((prev) => (prev.overflows ? EMPTY_METRICS : prev));
      return;
    }
    const thumbHeightRatio = Math.max(0.14, Math.min(1, clientHeight / scrollHeight));
    const scrollRatio = Math.max(0, Math.min(1, scrollTop / maxScroll));
    setMetrics((prev) => {
      if (
        prev.overflows &&
        Math.abs(prev.thumbHeightRatio - thumbHeightRatio) < 0.005 &&
        Math.abs(prev.scrollRatio - scrollRatio) < 0.005
      ) {
        return prev;
      }
      return { overflows: true, thumbHeightRatio, scrollRatio };
    });
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    measure();
    const raf = window.requestAnimationFrame(measure);
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(el);
      if (el.firstElementChild) {
        resizeObserver.observe(el.firstElementChild);
      }
    }

    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(el, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(raf);
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
    };
  }, [measure, scrollRef]);

  const scrollToPointerY = useCallback(
    (clientY: number) => {
      const el = scrollRef.current;
      const track = trackRef.current;
      if (!el || !track) return;
      const rect = track.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      el.scrollTop = ratio * Math.max(0, el.scrollHeight - el.clientHeight);
    },
    [scrollRef]
  );

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      if (!draggingRef.current) return;
      scrollToPointerY(event.clientY);
    };
    const onPointerUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [scrollToPointerY]);

  if (!metrics.overflows) return null;

  const thumbHeightPct = metrics.thumbHeightRatio * 100;
  const thumbTopPct = (100 - thumbHeightPct) * metrics.scrollRatio;

  return (
    <div
      ref={trackRef}
      role="scrollbar"
      aria-label={ariaLabel}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(metrics.scrollRatio * 100)}
      data-testid={`scroll-rail-${side}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        draggingRef.current = true;
        scrollToPointerY(event.clientY);
      }}
      className={`pointer-events-auto hidden md:block absolute top-14 bottom-4 w-2 cursor-pointer py-0.5 ${
        side === 'left' ? '-left-3' : '-right-3'
      }`}
    >
      <div className="relative mx-auto h-full w-[4px] bg-white/[0.08]">
        <div
          className="absolute inset-x-0 bg-[#C8BFA8]/60 transition-[background-color] duration-150 hover:bg-[#E6E2D8]/80"
          style={{
            height: `${thumbHeightPct}%`,
            top: `${thumbTopPct}%`,
          }}
        />
      </div>
    </div>
  );
}
