import { useEffect, useRef, useState } from 'react';

export interface UseCountUpOptions {
  duration?: number;
  delay?: number;
  decimals?: number;
}

export function useCountUp(target: number, opts: UseCountUpOptions = {}): string {
  const { duration = 1100, delay = 0, decimals } = opts;
  const [display, setDisplay] = useState<string>('0');
  const rafRef = useRef<number | null>(null);
  const fromRef = useRef<number>(0);

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const dp = decimals ?? (Number.isInteger(target) ? 0 : 1);
    const format = (v: number) =>
      dp > 0 ? v.toFixed(dp) : Math.round(v).toLocaleString();

    if (reduced) {
      setDisplay(format(target));
      return;
    }

    const from = fromRef.current;
    let start: number | null = null;

    function tick(ts: number) {
      if (start === null) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = from + (target - from) * eased;
      setDisplay(format(val));
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    }

    const timeout = setTimeout(() => {
      rafRef.current = requestAnimationFrame(tick);
    }, delay);

    return () => {
      clearTimeout(timeout);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration, delay, decimals, reduced]);

  return display;
}
