/**
 * Rest timer between sets (FR-15, Could). Pure in-app countdown: no background
 * notifications (out of scope). The clock is injectable so tests can use Jest fake timers
 * or a manual clock.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface RestTimerOptions {
  /** Current time in ms (default Date.now). */
  now?: () => number;
  /** Re-computation interval in ms (default 250 so the display never lags a full second). */
  tickMs?: number;
}

export interface RestTimer {
  /** Whole seconds left (rounded up); 0 when not running. */
  remaining: number;
  running: boolean;
  /** Start (or restart) a countdown of `seconds`. Values <= 0 do nothing. */
  start: (seconds: number) => void;
  /** Add (or with a negative value remove) time from a running countdown. */
  addSeconds: (seconds: number) => void;
  /** Stop the countdown. */
  skip: () => void;
}

export function useRestTimer({ now = Date.now, tickMs = 250 }: RestTimerOptions = {}): RestTimer {
  const nowRef = useRef(now);
  nowRef.current = now;
  const [endAt, setEndAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (endAt === null) return;
    const update = () => {
      const left = Math.max(0, Math.ceil((endAt - nowRef.current()) / 1000));
      setRemaining(left);
      if (left === 0) setEndAt(null);
    };
    update();
    const id = setInterval(update, tickMs);
    return () => clearInterval(id);
  }, [endAt, tickMs]);

  const start = useCallback((seconds: number) => {
    if (!(seconds > 0)) return;
    setRemaining(Math.ceil(seconds));
    setEndAt(nowRef.current() + seconds * 1000);
  }, []);
  const addSeconds = useCallback((seconds: number) => {
    setEndAt((e) => (e === null ? e : Math.max(nowRef.current(), e + seconds * 1000)));
  }, []);
  const skip = useCallback(() => {
    setEndAt(null);
    setRemaining(0);
  }, []);

  return { remaining, running: endAt !== null, start, addSeconds, skip };
}
