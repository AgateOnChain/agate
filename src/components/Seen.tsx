"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Marks its element with `data-seen` once it has come into view, so that a motif can play once when it is
 * first looked at. The stylesheets hide nothing that carries a word or a number before that.
 */
export function Seen({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 0.25 },
    );
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={className} data-seen={seen ? "" : undefined}>
      {children}
    </div>
  );
}
