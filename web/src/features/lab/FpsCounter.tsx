import { useEffect, useRef } from 'react';

/** Live frames-per-second readout. Updated imperatively so it never re-renders React. */
export function FpsCounter() {
  const valueRef = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    let frames = 0;
    let windowStart = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      frames += 1;
      const elapsed = now - windowStart;
      if (elapsed >= 500) {
        if (valueRef.current)
          valueRef.current.textContent = String(Math.round((frames * 1000) / elapsed));
        frames = 0;
        windowStart = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <span data-testid="lab-fps">
      <output ref={valueRef} aria-live="off">
        –
      </output>{' '}
      fps
    </span>
  );
}
