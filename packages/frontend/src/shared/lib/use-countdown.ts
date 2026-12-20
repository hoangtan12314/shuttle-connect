import { useEffect, useState } from 'react';

/** Counts whole seconds down to 0, from mount and again after restart(). */
export function useCountdown(seconds: number) {
  const [secondsLeft, setSecondsLeft] = useState(seconds);
  const running = secondsLeft > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(
      () => setSecondsLeft((left) => Math.max(left - 1, 0)),
      1000,
    );
    return () => clearInterval(timer);
  }, [running]);
  return { secondsLeft, restart: () => setSecondsLeft(seconds) };
}
