"use client";

import { Fragment, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useGetOrdersQuery,
  useUpdateOrderStatusMutation,
  useDeleteOrderMutation,
  useBulkUpdateStatusMutation,
  useLazyExportOrdersQuery,
} from "@/store/ordersApi";
import { StatusBadge, statusTone } from "@/components/admin/StatusBadge";
import { NEEDS_ADVICE, ORDER_STATUSES, UNSOLD_STATUSES, courierStatusLabel, orderStatusLabel } from "@/lib/orderStatuses";
import type { Order } from "@/store/ordersApi";
import { Advice } from "@/components/admin/ShipmentPanel";
import { dayKey, formatDayLabel, shiftDay } from "@/components/admin/OrdersCalendar";
import { CityFilter } from "@/components/admin/CityFilter";
import { cityGroup } from "@/lib/cities";

function formatPrice(price: number) {
  return `Rs. ${price.toLocaleString()}`;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// "undelivered" isn't an order status: it's shipped orders whose parcel the courier couldn't deliver
// and is waiting on us to re-attempt or return. It sits right after "shipped".
const ALL_STATUSES = ["all", ...ORDER_STATUSES.flatMap((status) => (status === "shipped" ? [status, "undelivered"] : [status]))];
const STATUS_OPTIONS = ORDER_STATUSES;

function matchesStatus(order: Order, status: string) {
  if (status === "all") return true;
  if (status === "undelivered") {
    return Boolean(order.shipment && NEEDS_ADVICE.includes(order.shipment.status)) && !UNSOLD_STATUSES.includes(order.status);
  }
  return order.status === status;
}

export default function OrdersPage() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") || "all";

  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  // Date picker: ?date=YYYY-MM-DD opens the page on one day's orders.
  const initialDay = searchParams.get("date");
  const [selectedDay, setSelectedDay] = useState<string | null>(initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) ? initialDay : null);
  const today = dayKey(new Date());
  // City dropdown: ?city=Karachi opens the page on one city's orders.
  const [selectedCity, setSelectedCity] = useState<string | null>(searchParams.get("city"));

  const undeliveredTab = statusFilter === "undelivered";
  // Every order (matching the search) comes down once; status and day are picked here, so the tab counts,
  // the day-by-day table and the list below always agree.
  const { data: allOrders, isLoading, isFetching } = useGetOrdersQuery(
    { status: "all", search: debouncedSearch },
    { refetchOnMountOrArgChange: true }
  );
  // Filters stack: day, then city, then status. The city dropdown lists the chosen day's cities,
  // and the status tabs count the chosen day and city.
  const dayOrders = useMemo(
    () => (selectedDay ? allOrders?.filter((order) => dayKey(order.createdAt) === selectedDay) : allOrders),
    [allOrders, selectedDay]
  );
  const cityOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of dayOrders ?? []) {
      const city = cityGroup(order.deliveryAddress.city);
      counts.set(city, (counts.get(city) ?? 0) + 1);
    }
    if (selectedCity && !counts.has(selectedCity)) counts.set(selectedCity, 0);
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [dayOrders, selectedCity]);
  const placeOrders = useMemo(
    () => (selectedCity ? dayOrders?.filter((order) => cityGroup(order.deliveryAddress.city) === selectedCity) : dayOrders),
    [dayOrders, selectedCity]
  );
  const orders = useMemo(() => placeOrders?.filter((order) => matchesStatus(order, statusFilter)), [placeOrders, statusFilter]);
  const countFor = (status: string) => placeOrders?.filter((order) => matchesStatus(order, status)).length;
  const dayTotal = orders?.reduce((sum, order) => sum + (Number(order.total) || 0), 0) ?? 0;
  const pickDay = (day: string | null) => {
    setSelectedDay(day);
    setSelectedOrders(new Set());
  };
  const pickCity = (city: string | null) => {
    setSelectedCity(city);
    setSelectedOrders(new Set());
  };
  const setStatus = (status: string) => {
    setStatusFilter(status);
    setSelectedOrders(new Set());
  };

  const [updateStatus, { isLoading: isUpdating }] = useUpdateOrderStatusMutation();
  const [deleteOrder, { isLoading: isDeleting }] = useDeleteOrderMutation();
  const [bulkUpdateStatus, { isLoading: isBulkUpdating }] = useBulkUpdateStatusMutation();
  const [exportOrders] = useLazyExportOrdersQuery();

  const handleSearch = useCallback((value: string) => {
    setSearch(value);
    const timeout = setTimeout(() => setDebouncedSearch(value), 400);
    return () => clearTimeout(timeout);
  }, []);

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    await updateStatus({ id: orderId, status: newStatus });
  };

  const handleDelete = async (orderId: string) => {
    await deleteOrder(orderId);
    setDeleteConfirm(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (!orders) return;
    if (selectedOrders.size === orders.length) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(orders.map((o) => o._id)));
    }
  };

  const handleBulkUpdate = async () => {
    if (!bulkStatus || selectedOrders.size === 0) return;
    await bulkUpdateStatus({ orderIds: Array.from(selectedOrders), status: bulkStatus });
    setSelectedOrders(new Set());
    setBulkStatus("");
  };

  const handleExport = async () => {
    const csv = await exportOrders({ status: statusFilter }).unwrap();
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "orders.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 lg:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
          <p className="text-sm text-gray-500 mt-1">Manage and track all customer orders</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1">
            <label className="flex items-center gap-1.5 pl-2 text-sm font-medium text-gray-700">
              <svg className="w-4 h-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="sr-only">Orders on date</span>
              <input
                type="date"
                value={selectedDay ?? ""}
                max={today}
                onChange={(e) => pickDay(e.target.value || null)}
                className="rounded-md border-0 bg-transparent px-1 py-1 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </label>
            {[
              { label: "Today", day: today },
              { label: "Yesterday", day: shiftDay(today, -1) },
            ].map(({ label, day }) => (
              <button
                key={label}
                type="button"
                onClick={() => pickDay(day)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  selectedDay === day ? "bg-[var(--accent)] text-white" : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <svg className="w-4 h-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export CSV
          </button>
          <div className="text-sm text-gray-500 bg-white px-4 py-2 rounded-lg border border-gray-200">
            {orders?.length || 0} order{(orders?.length || 0) !== 1 ? "s" : ""}
          </div>
        </div>
      </div>

      <div className="flex flex-col 2xl:flex-row gap-3 mb-4">
        <div className="flex flex-col sm:flex-row gap-2 flex-1 w-full 2xl:max-w-2xl">
        <CityFilter cities={cityOptions} value={selectedCity} onChange={pickCity} />
        <div className="relative flex-1 w-full max-w-md">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search by name, email, phone, city…"
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ALL_STATUSES.map((s) => {
            const count = countFor(s);
            const alert = s === "undelivered" && Boolean(count);
            return (
              <button
                key={s}
                onClick={() => setStatus(s)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  statusFilter === s
                    ? "bg-[var(--accent)] text-white"
                    : alert
                      ? "bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100"
                      : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
                }`}
              >
                {orderStatusLabel(s)}
                {count !== undefined ? (
                  <span
                    className={`min-w-5 rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                      statusFilter === s ? "bg-white/25 text-white" : alert ? "bg-orange-500 text-white" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay || selectedCity ? (
        <div className="flex flex-wrap items-center gap-3 mb-4 p-3 bg-white border border-gray-200 rounded-xl">
          {selectedDay ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => pickDay(shiftDay(selectedDay, -1))}
              className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100"
              aria-label="Previous day"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <span className="text-sm font-bold text-gray-900">{formatDayLabel(selectedDay)}</span>
            <button
              type="button"
              onClick={() => pickDay(shiftDay(selectedDay, 1))}
              disabled={selectedDay >= today}
              className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 disabled:opacity-30"
              aria-label="Next day"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
          ) : null}
          {selectedCity ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
              {selectedCity}
              <button type="button" onClick={() => pickCity(null)} className="rounded-full p-0.5 hover:bg-[var(--accent)]/20" aria-label={`Remove ${selectedCity} filter`}>
                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </span>
          ) : null}
          <span className="text-sm text-gray-600">
            <strong className="text-gray-900">{orders?.length ?? 0}</strong>{statusFilter !== "all" ? ` ${orderStatusLabel(statusFilter).toLowerCase()}` : ""} order{(orders?.length ?? 0) === 1 ? "" : "s"} ·{" "}
            <strong className="text-gray-900">{formatPrice(dayTotal)}</strong>
          </span>
          <div className="ml-auto flex items-center gap-2">
            {statusFilter !== "all" ? (
              <button
                type="button"
                onClick={() => setStatus("all")}
                className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                All statuses
              </button>
            ) : null}
            {selectedDay ? (
              <button
                type="button"
                onClick={() => pickDay(null)}
                className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                Show all days
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {selectedOrders.size > 0 && (
        <div className="flex items-center gap-3 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
          <span className="text-sm font-medium text-amber-800">
            {selectedOrders.size} selected
          </span>
          <select
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
            className="text-sm rounded-lg border border-amber-300 bg-white px-2 py-1.5 focus:outline-none"
          >
            <option value="">Set status…</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{orderStatusLabel(s)}</option>
            ))}
          </select>
          <button
            onClick={handleBulkUpdate}
            disabled={!bulkStatus || isBulkUpdating}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors"
          >
            {isBulkUpdating ? "Updating…" : "Apply"}
          </button>
          <button
            onClick={() => setSelectedOrders(new Set())}
            className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-white rounded-lg border border-gray-200 hover:bg-gray-50"
          >
            Clear
          </button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-gray-400">Loading orders…</div>
        ) : !orders || orders.length === 0 ? (
          <div className="p-12 text-center">
            <svg className="w-12 h-12 text-[var(--accent)] mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <p className="text-gray-500 font-medium">No orders found</p>
            <p className="text-sm text-gray-400 mt-1">{selectedCity && selectedDay ? `No orders from ${selectedCity} on this day` : selectedDay ? "No orders on this day" : selectedCity ? `No orders from ${selectedCity}` : "Try adjusting your filters"}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50/80">
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={orders.length > 0 && selectedOrders.size === orders.length}
                      onChange={toggleSelectAll}
                      className="rounded border-gray-300"
                    />
                  </th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((order) => (
                  <Fragment key={order._id}>
                  <tr
                    className={`hover:bg-amber-50/30 transition-colors ${isFetching ? "opacity-60" : ""} ${
                      selectedOrders.has(order._id) ? "bg-amber-50/40" : ""
                    }`}
                  >
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selectedOrders.has(order._id)}
                        onChange={() => toggleSelect(order._id)}
                        className="rounded border-gray-300"
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <Link href={`/admin/orders/${order._id}`} className="text-sm font-mono text-amber-600 hover:underline font-semibold">
                        #{order._id.slice(-6)}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-sm font-medium text-gray-900">
                        {order.deliveryAddress.firstName} {order.deliveryAddress.lastName}
                      </p>
                      <p className="text-xs text-gray-400">{order.contact.email}</p>
                    </td>
                    <td className="px-4 py-3.5 text-sm text-gray-600">{order.deliveryAddress.city}</td>
                    <td className="px-4 py-3.5 text-sm text-gray-600">{order.orderItems.length}</td>
                    <td className="px-4 py-3.5 text-sm font-semibold text-gray-900">{formatPrice(order.total)}</td>
                    <td className="px-4 py-3.5">
                      <select
                        value={order.status}
                        disabled={isUpdating}
                        onChange={(e) => handleStatusChange(order._id, e.target.value)}
                        data-status-picker
                        className={`text-xs font-semibold capitalize rounded-full border border-transparent px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-500/30 cursor-pointer ${statusTone(order.status)}`}
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s} className="bg-white text-gray-900">{orderStatusLabel(s)}</option>
                        ))}
                      </select>
                      {order.shipment ? (
                        <p className="mt-1 text-[11px] text-gray-400 whitespace-nowrap" title={`CN ${order.shipment.trackingNumber}`}>
                          {/* Once advice is sent the courier says so ("Advice: Re-Attempt"), as Flaship's app does. */}
                          {(order.shipment.status === "SHIPPER_ADVISE" && /^advice:/i.test(order.shipment.liveStatus) ? order.shipment.liveStatus : courierStatusLabel(order.shipment.status)) || "Booked"} · {order.shipment.courierCode.toUpperCase()}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-gray-500 whitespace-nowrap">{formatDate(order.createdAt)}</td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/admin/orders/${order._id}`}
                          className="p-1.5 rounded-lg text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-colors"
                          title="View details"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </Link>
                        {deleteConfirm === order._id ? (
                          <div className="flex items-center gap-1">
                            <button onClick={() => handleDelete(order._id)} disabled={isDeleting} className="px-2 py-1 text-xs font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600">Confirm</button>
                            <button onClick={() => setDeleteConfirm(null)} className="px-2 py-1 text-xs font-semibold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200">Cancel</button>
                          </div>
                        ) : (
                          <button onClick={() => setDeleteConfirm(order._id)} className="p-1.5 rounded-lg text-[var(--accent)] hover:text-red-500 hover:bg-red-50 transition-colors" title="Delete order">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {undeliveredTab && order.shipment ? (
                    // The courier's reason and the re-attempt / return choice, right under the order.
                    <tr className="border-t-0">
                      <td />
                      <td colSpan={8} className="px-4 pb-4 pt-0">
                        <Advice order={order} compact />
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
