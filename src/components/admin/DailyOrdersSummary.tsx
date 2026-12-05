"use client";

import { useMemo, useState } from "react";
import { ORDER_STATUSES, UNSOLD_STATUSES, orderStatusLabel } from "@/lib/orderStatuses";
import { statusTone } from "@/components/admin/StatusBadge";
import { dayKey, formatDayLabel } from "@/components/admin/OrdersCalendar";

type DayRow = { day: string; count: number; value: number; byStatus: Record<string, number> };

const PAGE = 14;

function formatPrice(price: number) {
  return `Rs. ${price.toLocaleString()}`;
}

/**
 * One row per day: how many orders came in that day, and where each of them stands now
 * (pending, confirmed, booked, shipped, delivered, returned, cancelled). Every number opens those orders.
 */
export function DailyOrdersSummary({
  orders,
  selectedDay,
  statusFilter,
  onPick,
}: {
  orders: { createdAt: string; total: number; status: string }[];
  selectedDay: string | null;
  statusFilter: string;
  /** Show one day's orders, optionally only one status ("all" for every status). */
  onPick: (day: string, status: string) => void;
}) {
  const [shown, setShown] = useState(PAGE);

  const rows = useMemo(() => {
    const map = new Map<string, DayRow>();
    for (const order of orders) {
      const day = dayKey(order.createdAt);
      const row = map.get(day) ?? { day, count: 0, value: 0, byStatus: {} };
      row.count += 1;
      row.byStatus[order.status] = (row.byStatus[order.status] ?? 0) + 1;
      if (!UNSOLD_STATUSES.includes(order.status)) row.value += Number(order.total) || 0;
      map.set(day, row);
    }
    return [...map.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  }, [orders]);

  const visible = rows.slice(0, shown);
  const today = dayKey(new Date());

  if (!rows.length) return null;

  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <h2 className="text-base font-bold text-gray-900">Day by day</h2>
        <p className="text-xs text-gray-400">Orders are counted on the day they came in, by where they stand now. Tap a number to see those orders.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
              <th className="px-4 py-2.5">Day</th>
              <th className="px-3 py-2.5 text-center">Orders</th>
              {ORDER_STATUSES.map((status) => (
                <th key={status} className="px-3 py-2.5 text-center">
                  {orderStatusLabel(status)}
                </th>
              ))}
              <th className="px-4 py-2.5 text-right">Sale value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {visible.map((row) => {
              const isSelected = row.day === selectedDay;
              return (
                <tr key={row.day} className={isSelected ? "bg-amber-50/60" : "hover:bg-gray-50/60"}>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => onPick(row.day, "all")}
                      className="font-semibold text-gray-900 hover:text-[var(--accent)] hover:underline"
                    >
                      {formatDayLabel(row.day)}
                    </button>
                    {row.day === today ? <span className="ml-2 rounded-full bg-gray-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">Today</span> : null}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => onPick(row.day, "all")}
                      className={`min-w-8 rounded-full px-2 py-0.5 font-bold ${
                        isSelected && statusFilter === "all" ? "bg-[var(--accent)] text-white" : "bg-gray-100 text-gray-900 hover:bg-gray-200"
                      }`}
                    >
                      {row.count}
                    </button>
                  </td>
                  {ORDER_STATUSES.map((status) => {
                    const count = row.byStatus[status] ?? 0;
                    const active = isSelected && statusFilter === status;
                    return (
                      <td key={status} className="px-3 py-2.5 text-center">
                        {count ? (
                          <button
                            type="button"
                            onClick={() => onPick(row.day, status)}
                            aria-label={`${count} ${orderStatusLabel(status)} on ${formatDayLabel(row.day)}`}
                            className={`min-w-8 rounded-full px-2 py-0.5 text-xs font-semibold transition ${statusTone(status)} ${
                              active ? "ring-2 ring-[var(--accent)] ring-offset-1" : "hover:brightness-95"
                            }`}
                          >
                            {count}
                          </button>
                        ) : (
                          <span className="text-gray-300">–</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-gray-900">{formatPrice(row.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > shown ? (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="w-full border-t border-gray-100 py-2.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
        >
          Show earlier days ({rows.length - shown} more)
        </button>
      ) : null}
    </div>
  );
}
