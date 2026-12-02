"use client";

import { useState } from "react";
import type { Product } from "@/types";
import type { Order } from "@/store/ordersApi";
import type { EditLine } from "@/lib/orderEditing";
import { resolveOrderItem } from "@/lib/orderEditing";
import { useEditOrderMutation } from "@/store/ordersApi";
import { adminApi, useGetAdminProductsQuery } from "@/store/adminApi";
import { useDispatch } from "react-redux";
import { withSale } from "@/lib/sale";
import { apiError } from "@/store/apiError";

const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
function firstLine(product: Product): EditLine {
  const variant = product.variants?.find((item) => item.stock > 0) ?? product.variants?.[0];
  return { productId: product.id, color: variant?.color ?? product.color, size: variant?.size ?? "", quantity: 1 };
}

export function OrderItemsEditor({ order, onClose }: { order: Order; onClose: () => void }) {
  const { data: products, isLoading, isError, refetch } = useGetAdminProductsQuery({});
  if (isLoading) return <p className="py-4 text-sm">Loading products…</p>;
  if (isError || !products) return <div role="alert">Could not load products. <button onClick={() => refetch()}>Retry</button> <button onClick={onClose}>Cancel</button></div>;
  return <Editor order={order} products={products} onClose={onClose} />;
}

function Editor({ order, products, onClose }: { order: Order; products: Product[]; onClose: () => void }) {
  const dispatch = useDispatch();
  const [save, { isLoading }] = useEditOrderMutation();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<EditLine[]>(() => order.orderItems.map((item, originalIndex) => {
    return { originalIndex, productId: resolveOrderItem(item, products)?.id || item.productId, color: item.color || item.variant || "", size: item.size || "", quantity: item.quantity };
  }));
  const change = (index: number, next: Partial<EditLine>) => setLines((current) => current.map((line, i) => i === index ? { ...line, ...next } : line));
  return (
    <form className="space-y-5" onSubmit={async (event) => {
      event.preventDefault(); setError("");
      try {
        await save({ id: order._id, expectedUpdatedAt: order.updatedAt || order.createdAt, items: lines }).unwrap();
        dispatch(adminApi.util.invalidateTags(["AdminProduct"]));
        onClose();
      } catch (err) { setError(apiError(err, "Could not save order.")); }
    }}>
      <fieldset disabled={isLoading} className="space-y-4 disabled:opacity-60">
        {lines.map((line, index) => {
          const product = products.find((item) => item.id === line.productId);
          const original = line.originalIndex === undefined ? undefined : order.orderItems[line.originalIndex];
          const colors = [...new Set(product?.variants?.length ? product.variants.map((item) => item.color) : [product?.color || line.color])];
          if (!colors.includes(line.color)) colors.unshift(line.color);
          const sizes = [...new Set((product?.variants ?? []).filter((item) => item.color === line.color).map((item) => item.size))];
          if (!sizes.includes(line.size)) sizes.unshift(line.size);
          return <div key={index} className="rounded-xl border border-gray-200 p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <p className="text-sm font-medium">{product?.name || original?.name || "Product unavailable"}</p>
              <button type="button" onClick={() => setLines((current) => current.filter((_, i) => i !== index))} className="text-sm text-red-600">Remove</button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs text-gray-600">Color<select className={field} value={line.color} onChange={(e) => {
                const color = e.target.value;
                const variant = product?.variants?.find((item) => item.color === color && item.size === line.size) ?? product?.variants?.find((item) => item.color === color);
                change(index, { color, size: variant?.size ?? "" });
              }}>{colors.map((color) => <option key={color} value={color}>{color || "Default"}</option>)}</select></label>
              <label className="text-xs text-gray-600">Size<select className={field} value={line.size} onChange={(e) => change(index, { size: e.target.value })}>{sizes.map((size) => <option key={size} value={size}>{size || "One size"}</option>)}</select></label>
              <label className="text-xs text-gray-600">Quantity<input className={field} type="number" required min={1} max={9999} step={1} value={line.quantity} onChange={(e) => change(index, { quantity: Number(e.target.value) })} /></label>
            </div>
          </div>;
        })}
        <div className="rounded-xl border border-gray-200 p-4">
          <label className="mb-2 block text-sm font-semibold" htmlFor="order-product-search">Add product</label>
          <input id="order-product-search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, brand or color…" />
          <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
            {products.filter((p) => p.active !== false && `${p.name} ${p.brand || ""} ${p.color}`.toLowerCase().includes(search.toLowerCase())).map((p) => <button key={p.id} type="button" className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-3 text-left text-sm hover:bg-gray-50" onClick={() => { setLines((current) => [...current, firstLine(p)]); setSearch(""); }}><span>{p.name} · {p.color}</span><span className="shrink-0">Rs. {withSale(p).price.toLocaleString()} · Add +</span></button>)}
          </div>
        </div>
        <p className="text-xs text-gray-500">Existing items keep their booked price. Added products use the current price. Shipping and totals are recalculated; the existing discount amount is kept up to the new subtotal.</p>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={!lines.length} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{isLoading ? "Saving…" : "Save order"}</button>
          <button type="button" className="rounded-lg border border-gray-300 px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
