"use client";

import { useEffect, useState } from "react";

/** A number from a text, the same every time for the same text (FNV-1a). */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Today's date in Pakistan, e.g. "2026-12-08", so the numbers change at midnight there. */
function pakistanDay() {
  return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * "4,327+ people viewed this in the last 7 days" and "412+ orders in the last 24 hours".
 * Each product gets its own numbers, which stay the same all day and change the next day:
 * views 2,000 to 10,000, orders 200 to 600.
 * Worked out in the browser, so a cached page still shows today's numbers.
 */
/**
 * "● LIVE 509 people watching right now": a number of its own for each product and day
 * (150 to 600) that moves up and down a little every few seconds while the page is open.
 */
function LiveWatching({ productId }: { productId: string }) {
  const [watching, setWatching] = useState<number | null>(null);

  useEffect(() => {
    const base = 150 + (hash(`${productId}|${pakistanDay()}|live`) % 451);
    const low = Math.round(base * 0.8);
    const high = Math.round(base * 1.2);
    setWatching(base);
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setWatching((current) => {
        const next = (current ?? base) + Math.floor(Math.random() * 15) - 6;
        return Math.min(high, Math.max(low, next));
      });
      timer = setTimeout(tick, 2500 + Math.random() * 3500);
    };
    timer = setTimeout(tick, 2500 + Math.random() * 3500);
    return () => clearTimeout(timer);
  }, [productId]);

  if (watching === null) return null;
  return (
    <p className="flex items-center gap-2 text-[var(--foreground)]">
      <svg className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12z" />
        <circle cx="12" cy="12" r="3" strokeWidth={1.8} />
      </svg>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3f8f5a] opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[#3f8f5a]" />
      </span>
      <span className="text-xs font-bold tracking-wider text-[#2f7a48]">LIVE</span>
      <span>
        <strong className="font-semibold tabular-nums">{watching.toLocaleString("en-US")}</strong> people watching right now
      </span>
    </p>
  );
}

export function ProductPopularity({ productId }: { productId: string }) {
  const [numbers, setNumbers] = useState<{ views: number; orders: number } | null>(null);

  useEffect(() => {
    const day = pakistanDay();
    setNumbers({
      views: 2000 + (hash(`${productId}|${day}|views`) % 8001),
      orders: 200 + (hash(`${productId}|${day}|orders`) % 401),
    });
  }, [productId]);

  return (
    // Same height before and after the numbers appear, so nothing below jumps.
    <div className="mt-3 min-h-[4.5rem] space-y-1 text-sm">
      {numbers ? (
        <>
          <LiveWatching productId={productId} />
          <p className="flex items-center gap-2 text-[var(--foreground)]">
            <svg className="h-4 w-4 shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12z" />
              <circle cx="12" cy="12" r="3" strokeWidth={1.8} />
            </svg>
            <span>
              <strong className="font-semibold">{numbers.views.toLocaleString("en-US")}+</strong> people viewed this in the last 7 days
            </span>
          </p>
          <p className="flex items-center gap-2 text-[var(--foreground)]">
            <svg className="h-4 w-4 shrink-0 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 21c-4 0-7-2.7-7-6.5 0-3 2-5.2 3.5-6.8.4 1.7 1.3 2.8 2.5 3.3C11 7.5 12.5 4.5 15 3c-.3 2.5.7 4.3 2 5.8 1.2 1.4 2 3 2 5.2C19 18.3 16 21 12 21z" />
            </svg>
            <span>
              <strong className="font-semibold">{numbers.orders.toLocaleString("en-US")}+</strong> orders in the last 24 hours
            </span>
          </p>
        </>
      ) : null}
    </div>
  );
}
