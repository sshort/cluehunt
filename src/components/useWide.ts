import { useEffect, useState } from 'react';

/** Whether the window is wide enough for side-by-side panels (the Builder's list and editor). */
export function useWide(minPx = 900): boolean {
  const query = `(min-width: ${minPx}px)`;
  const [wide, setWide] = useState(() => typeof matchMedia !== 'function' || matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    on();
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}
