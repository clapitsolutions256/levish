"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export interface CityOption {
  name: string;
  count: number;
}

/** A dropdown of the cities orders came from, with a search box; picking one shows only that city's orders. */
export function CityFilter({
  cities,
  value,
  onChange,
}: {
  cities: CityOption[];
  value: string | null;
  onChange: (city: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? cities.filter((city) => city.name.toLowerCase().includes(q)) : cities;
  }, [cities, query]);

  // Close when clicking anywhere else.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      input.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (city: string | null) => {
    onChange(city);
    setOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) pick(matches[active].name);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={box} className="relative">
      <div
        className={`flex items-center rounded-lg border bg-white text-sm transition-colors ${
          value ? "border-[var(--accent)]" : "border-gray-200"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex items-center gap-1.5 py-2.5 pl-3 pr-2 font-medium text-gray-700"
        >
          <svg className="h-4 w-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span className={value ? "text-gray-900" : ""}>{value ?? "All cities"}</span>
          <svg className={`h-3.5 w-3.5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="mr-1.5 rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-label="Show all cities"
            title="Show all cities"
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        ) : null}
      </div>

      {open ? (
        // Solid, not the admin's see-through glass, so the buttons behind don't show through the list.
        <div className="absolute left-0 z-30 mt-1 w-72 rounded-xl border border-gray-200 bg-white shadow-lg" style={{ backgroundColor: "rgba(255, 255, 255, 0.97)" }}>
          <div className="border-b border-gray-100 p-2">
            <input
              ref={input}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Search city…"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            />
          </div>
          <ul ref={list} role="listbox" className="max-h-72 overflow-y-auto py-1">
            {!query ? (
              <li>
                <button
                  type="button"
                  onClick={() => pick(null)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 ${
                    value === null ? "font-semibold text-[var(--accent)]" : "text-gray-700"
                  }`}
                >
                  All cities
                </button>
              </li>
            ) : null}
            {matches.length === 0 ? (
              <li className="px-3 py-3 text-sm text-gray-400">No city matches “{query}”</li>
            ) : (
              matches.map((city, i) => (
                <li key={city.name} data-index={i} role="option" aria-selected={value === city.name}>
                  <button
                    type="button"
                    onClick={() => pick(city.name)}
                    onMouseEnter={() => setActive(i)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${
                      i === active ? "bg-amber-50" : ""
                    } ${value === city.name ? "font-semibold text-[var(--accent)]" : "text-gray-700"}`}
                  >
                    <span>{city.name}</span>
                    <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">{city.count}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
