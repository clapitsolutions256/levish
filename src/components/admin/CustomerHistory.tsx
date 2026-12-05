"use client";

import Link from "next/link";
import { useGetOrderHistoryQuery } from "@/store/ordersApi";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { courierStatusLabel, orderStatusLabel } from "@/lib/orderStatuses";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** How a customer's past orders ended, worst news first, e.g. "1 returned · 2 delivered". */
function outcome(orders: { status: string }[]) {
  const order = ["returned", "cancelled", "delivered", "shipped", "processing", "confirmed", "pending"];
  const counts = new Map<string, number>();
  for (const o of orders) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
  return order
    .filter((status) => counts.get(status))
    .map((status) => `${counts.get(status)} ${orderStatusLabel(status).toLowerCase()}`)
    .join(" · ");
}

/** The same customer's other orders (matched by phone number, or email), shown inside an order. */
export function CustomerHistory({ orderId }: { orderId: string }) {
  const { data: orders, isLoading, error } = useGetOrderHistoryQuery(orderId);
  const risky = orders?.some((o) => o.status === "returned" || o.status === "cancelled");

  return (
    <div id="customer-history" className="bg-white rounded-xl border border-gray-200 p-6 mb-6 scroll-mt-4">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wider">
          Customer&apos;s order history
          {orders?.length ? <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-white">{orders.length} before</span> : null}
        </h2>
        {orders?.length ? (
          <p className={`text-xs font-semibold ${risky ? "text-red-600" : "text-green-700"}`}>{outcome(orders)}</p>
        ) : null}
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400">Looking for this customer&apos;s other orders…</p>
      ) : error ? (
        <p className="text-sm text-red-600">Couldn&apos;t load this customer&apos;s other orders.</p>
      ) : !orders?.length ? (
        <p className="text-sm text-gray-500">First order from this customer: no other orders with this phone number.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                <th className="py-2 pr-4">Order</th>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Items</th>
                <th className="py-2 pr-4">City</th>
                <th className="py-2 pr-4">Total</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {orders.map((o) => (
                <tr key={o._id} className="align-top">
                  <td className="py-2.5 pr-4">
                    <Link href={`/admin/orders/${o._id}`} className="font-mono font-semibold text-amber-600 hover:underline">
                      #{o._id.slice(-6)}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-gray-500">{formatDate(o.createdAt)}</td>
                  <td className="py-2.5 pr-4 text-gray-700">
                    {o.orderItems.map((item, i) => (
                      <p key={i}>
                        {item.name}
                        {item.variant || item.size ? <span className="text-gray-400"> ({[item.variant, item.size].filter(Boolean).join(", ")})</span> : null}
                        {item.quantity > 1 ? <span className="text-gray-400"> × {item.quantity}</span> : null}
                      </p>
                    ))}
                  </td>
                  <td className="py-2.5 pr-4 text-gray-600">{o.deliveryAddress.city}</td>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-semibold text-gray-900">Rs. {Number(o.total).toLocaleString()}</td>
                  <td className="py-2.5">
                    <StatusBadge status={o.status} />
                    {o.shipment?.status ? <p className="mt-1 text-[11px] text-gray-400">{courierStatusLabel(o.shipment.status)}</p> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
