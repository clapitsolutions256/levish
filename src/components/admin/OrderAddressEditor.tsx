"use client";

import { useState } from "react";
import type { Order } from "@/store/ordersApi";
import { useEditOrderAddressMutation } from "@/store/ordersApi";
import { apiError } from "@/store/apiError";

const field = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
type Address = Order["deliveryAddress"];
const FIELDS: { key: keyof Address; label: string; required?: boolean; wide?: boolean; type?: string }[] = [
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name" },
  { key: "phone", label: "Phone", required: true, type: "tel" },
  { key: "city", label: "City", required: true },
  { key: "address", label: "Address", required: true, wide: true },
  { key: "apartment", label: "Apartment, area or landmark", wide: true },
  { key: "state", label: "Province" },
  { key: "postalCode", label: "Postal code" },
];

export function OrderAddressEditor({ order, onClose }: { order: Order; onClose: () => void }) {
  const [save, { isLoading }] = useEditOrderAddressMutation();
  const [error, setError] = useState("");
  const [address, setAddress] = useState<Address>(() => ({ ...order.deliveryAddress }));
  return (
    <form className="space-y-4" onSubmit={async (event) => {
      event.preventDefault(); setError("");
      try {
        await save({ id: order._id, expectedUpdatedAt: order.updatedAt || order.createdAt, deliveryAddress: address }).unwrap();
        onClose();
      } catch (err) { setError(apiError(err, "Could not save the address.")); }
    }}>
      <fieldset disabled={isLoading} className="grid grid-cols-1 gap-3 sm:grid-cols-2 disabled:opacity-60">
        {FIELDS.map(({ key, label, required, wide, type }) => (
          <label key={key} className={`text-xs text-gray-600 ${wide ? "sm:col-span-2" : ""}`}>
            {label}{required && " *"}
            <input className={field} type={type ?? "text"} required={required} value={address[key] ?? ""}
              onChange={(e) => setAddress((current) => ({ ...current, [key]: e.target.value }))} />
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" disabled={isLoading} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{isLoading ? "Saving…" : "Save address"}</button>
        <button type="button" className="rounded-lg border border-gray-300 px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
