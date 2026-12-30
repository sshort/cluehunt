// A row of tabs that slides sideways when it doesn't fit (phones), instead of wrapping onto more
// lines. It opens with the current tab in view, and fades at an edge that has more beyond it.
import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

export function SideTabs({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const row = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const fade = () => {
    const el = row.current;
    if (!el) return;
    el.toggleAttribute('data-before', el.scrollLeft > 4);
    el.toggleAttribute('data-after', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('.active');
    // Only this row moves: scrollIntoView would move the page too.
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
  }, [pathname]);
  useEffect(() => {
    fade();
    window.addEventListener('resize', fade);
    return () => window.removeEventListener('resize', fade);
  });
  return <nav ref={row} aria-label={label} className={`side-tabs ${className}`} onScroll={fade}>{children}</nav>;
}
