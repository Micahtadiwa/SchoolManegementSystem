import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './ScrollableNav.module.css';

/**
 * A horizontal row of section links (a module's tabs) that may be wider than
 * the page. When it overflows, left / right buttons sit beside the row (on
 * larger screens; phones swipe) and are disabled at each end; the mouse wheel
 * scrolls it sideways, and the current page's link is scrolled into view.
 *
 * navClassName: the module's own `.nav` style (flex row, border, hidden scrollbar).
 */
export default function ScrollableNav({ label, className, navClassName, children }) {
  const ref = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false, overflow: false });
  const { pathname } = useLocation();

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    const overflow = el.scrollWidth > el.clientWidth + 1;
    setEdges((e) => (e.left === left && e.right === right && e.overflow === overflow ? e : { left, right, overflow }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    // A vertical mouse wheel scrolls the row sideways while it can move that way.
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      const canMove = e.deltaY > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 1;
      if (!canMove) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('scroll', measure);
      el.removeEventListener('wheel', onWheel);
      ro?.disconnect();
    };
  }, [measure]);

  // Keep the current section's link visible (e.g. "Settings" at the far end).
  useLayoutEffect(() => {
    const el = ref.current;
    const active = el?.querySelector('[aria-current="page"]');
    if (!el || !active) return;
    const pad = 8;
    const start = active.offsetLeft - el.offsetLeft;
    const end = start + active.offsetWidth;
    if (start < el.scrollLeft + pad) el.scrollLeft = Math.max(0, start - pad);
    else if (end > el.scrollLeft + el.clientWidth - pad) el.scrollLeft = end - el.clientWidth + pad;
    measure();
  }, [pathname, measure]);

  const scrollBy = (dir) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.7), behavior: 'smooth' });
  };

  return (
    <div className={cx(styles.wrap, edges.overflow && styles.overflowing, className)}>
      <button
        type="button"
        className={cx(styles.arrow, styles.left)}
        onClick={() => scrollBy(-1)}
        aria-label={`Scroll ${label ?? 'sections'} left`}
        disabled={!edges.left}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <nav ref={ref} className={cx(navClassName, styles.nav)} aria-label={label}>
        {children}
      </nav>
      <button
        type="button"
        className={cx(styles.arrow, styles.right)}
        onClick={() => scrollBy(1)}
        aria-label={`Scroll ${label ?? 'sections'} right`}
        disabled={!edges.right}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
