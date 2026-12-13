import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

/** Renders a long list in batches as the user scrolls, so big libraries open quickly. */
export function IncrementalList<T>({ items, render, step = 200 }: { items: T[]; render: (item: T, index: number, all: T[]) => ReactNode; step?: number }) {
  const [limit, setLimit] = useState(step);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) setLimit((l) => l + step);
    }, { rootMargin: '1200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, step, items.length]);
  return (
    <>
      {items.slice(0, limit).map((item, i) => (
        <Fragment key={i}>{render(item, i, items)}</Fragment>
      ))}
      {limit < items.length && <div ref={sentinel} className="list-sentinel" aria-hidden="true" />}
    </>
  );
}
