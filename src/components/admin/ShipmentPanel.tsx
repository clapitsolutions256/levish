"use client";

import { useMemo, useState } from "react";
import {
  useBookShipmentMutation,
  useGetFlashipOptionsQuery,
  useRefreshShipmentMutation,
  useRemoveShipmentMutation,
  useAdviseShipmentMutation,
  useGetFlashipAdviceQuery,
  type Order,
} from "@/store/ordersApi";
import { apiError } from "@/store/apiError";
import { API_BASE_URL } from "@/lib/config";
import { courierStatusLabel, NEEDS_ADVICE } from "@/lib/orderStatuses";

const field = "w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30";
const label = "block text-xs font-medium text-gray-500 mb-1";

const cityKey = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");

const statusTone: Record<string, string> = {
  DELIVERED: "bg-green-100 text-green-800",
  OUT_FOR_DELIVERY: "bg-teal-100 text-teal-800",
  IN_TRANSIT: "bg-purple-100 text-purple-800",
  BOOKED: "bg-indigo-100 text-indigo-800",
  UNDELIVERED: "bg-orange-100 text-orange-800",
  SHIPPER_ADVISE: "bg-orange-100 text-orange-800",
  RETURN_IN_TRANSIT: "bg-red-100 text-red-800",
  RETURN_RECEIVED: "bg-red-100 text-red-800",
  CANCELLED: "bg-gray-100 text-gray-700",
};

// Flaship's event times are already Pakistan time, without a zone ("2026-11-25 15:00:00").
function toDate(value: string) {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}+05:00`);
}

function when(value: string | null | undefined) {
  if (!value) return "";
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-PK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
}

/** The courier booking for an order: book it with Flaship, or follow the parcel once booked. */
export function ShipmentPanel({ order }: { order: Order }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
      <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wider mb-4">Courier (Flaship)</h2>
      {order.shipment ? <Tracking order={order} /> : <BookingForm order={order} />}
    </div>
  );
}

function Tracking({ order }: { order: Order }) {
  const shipment = order.shipment!;
  const { data: options } = useGetFlashipOptionsQuery();
  const [refresh, { isLoading: refreshing }] = useRefreshShipmentMutation();
  const [remove, { isLoading: removing }] = useRemoveShipmentMutation();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"" | "cancel" | "unlink">("");
  const [labelling, setLabelling] = useState(false);
  const courier = options?.couriers?.find((item) => item.code === shipment.courierCode)?.name || shipment.courierCode.toUpperCase();
  // Newest first, whatever order the courier listed them in.
  const events = [...shipment.events].sort((a, b) => String(b.time).localeCompare(String(a.time)));

  const run = async (action: () => Promise<{ message: string }>) => {
    setMessage("");
    setError("");
    try {
      setMessage((await action()).message);
    } catch (err) {
      setError(apiError(err, "Something went wrong."));
    }
  };

  const openLabel = async (paper: "a4" | "thermal") => {
    setLabelling(true);
    setError("");
    // Opened first, so the browser treats it as the click's own window and doesn't block it.
    const tab = window.open("", "_blank");
    try {
      const response = await fetch(`${API_BASE_URL}/orders/${order._id}/shipment/label?paper=${paper}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("admin_token") ?? ""}` },
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Couldn't get the label.");
      const url = URL.createObjectURL(await response.blob());
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      setError(err instanceof Error ? err.message : "Couldn't get the label.");
    } finally {
      setLabelling(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <div>
          <span className="text-gray-400">CN </span>
          <span className="font-mono font-semibold text-gray-900">{shipment.trackingNumber}</span>
        </div>
        <div>
          <span className="text-gray-400">Courier </span>
          <span className="font-medium text-gray-900">{courier}</span>
        </div>
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusTone[shipment.status] ?? "bg-gray-100 text-gray-800"}`}>
          {courierStatusLabel(shipment.status) || "Waiting for first check"}
        </span>
      </div>
      {shipment.liveStatus ? <p className="mt-2 text-sm text-gray-600">Courier says: {shipment.liveStatus}</p> : null}

      {events.length ? (
        <ol className="mt-4 space-y-2 border-l-2 border-gray-100 pl-4">
          {events.map((event, index) => (
            <li key={`${event.time}-${index}`} className="relative text-sm">
              <span className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ${index === 0 ? "bg-[var(--accent)]" : "bg-gray-300"}`} />
              <span className={index === 0 ? "font-medium text-gray-900" : "text-gray-600"}>{courierStatusLabel(event.status)}</span>
              <span className="ml-2 text-xs text-gray-400">{when(event.time)}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {NEEDS_ADVICE.includes(shipment.status) ? <Advice order={order} /> : null}

      <p className="mt-3 text-xs text-gray-400">
        {shipment.checkedAt ? `Last checked ${when(shipment.checkedAt)}. ` : "Not checked yet. "}
        Checked by itself every 20 minutes; the order status follows the parcel.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          onClick={() => run(() => refresh(order._id).unwrap())}
          disabled={refreshing}
          className="px-4 py-2 text-sm font-medium text-white bg-[var(--accent)] rounded-lg hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {refreshing ? "Checking…" : "Check tracking now"}
        </button>
        <button onClick={() => openLabel("a4")} disabled={labelling} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
          {labelling ? "Preparing…" : "Courier label (A4)"}
        </button>
        <button onClick={() => openLabel("thermal")} disabled={labelling} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
          Thermal label
        </button>
        {confirm ? (
          <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
            <span className="text-sm text-red-700">
              {confirm === "cancel" ? "Cancel this booking at Flaship?" : "Remove the CN from this order? The booking stays at Flaship."}
            </span>
            <button
              onClick={() => run(() => remove({ id: order._id, cancel: confirm === "cancel" }).unwrap()).then(() => setConfirm(""))}
              disabled={removing}
              className="px-3 py-1 text-xs font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50"
            >
              {removing ? "Working…" : "Yes"}
            </button>
            <button onClick={() => setConfirm("")} className="px-3 py-1 text-xs font-semibold text-gray-700 bg-white rounded-lg border border-gray-200">
              No
            </button>
          </div>
        ) : (
          <>
            {shipment.status === "BOOKED" ? (
              <button onClick={() => setConfirm("cancel")} className="px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg">
                Cancel booking
              </button>
            ) : null}
            <button onClick={() => setConfirm("unlink")} className="px-3 py-2 text-sm text-gray-500 hover:bg-gray-50 rounded-lg">
              Remove CN
            </button>
          </>
        )}
      </div>
      {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

/** The courier couldn't deliver: send it out again (optionally to a corrected address or phone), or have it brought back. */
export function Advice({ order, compact = false }: { order: Order; compact?: boolean }) {
  const [advise, { isLoading }] = useAdviseShipmentMutation();
  const [action, setAction] = useState<"" | "REATTEMPT" | "RETURN">("");
  const [remarks, setRemarks] = useState("");
  // Filled with what the parcel was booked to; only sent to the courier if it's changed.
  const bookedAddress = [order.deliveryAddress.address, order.deliveryAddress.apartment, order.deliveryAddress.state].filter(Boolean).join(", ");
  const bookedPhone = order.deliveryAddress.phone ?? "";
  const [address, setAddress] = useState(bookedAddress);
  const [phone, setPhone] = useState(bookedPhone);
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");

  const send = async () => {
    if (!action) return;
    setError("");
    try {
      const result = await advise({
        id: order._id,
        action,
        remarks,
        address: address.trim() !== bookedAddress.trim() ? address : "",
        phone: phone.replace(/\D/g, "") !== bookedPhone.replace(/\D/g, "") ? phone : "",
      }).unwrap();
      setSent(result.message);
      setAction("");
    } catch (err) {
      setError(apiError(err, "Couldn't send it to the courier."));
    }
  };

  // Only parcels in the courier's advice queue can take a re-attempt or return.
  const { data: queue, isError: queueUnknown } = useGetFlashipAdviceQuery(undefined, { pollingInterval: 5 * 60 * 1000 });
  const cn = order.shipment?.trackingNumber ?? "";
  const ticket = queue?.pending.find((item) => item.trackingNumber === cn);
  const last = queue?.last[cn];
  const box = compact ? "" : "mt-4 ";

  if (sent) {
    return (
      <div className={`${box}rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800`}>
        {sent} The status updates here once the courier acts on it.
      </div>
    );
  }

  if (!queue && !queueUnknown) {
    return <div className={`${box}rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500`}>Checking with the courier…</div>;
  }

  if (queue && !ticket) {
    // Not waiting on us: either advice already went in, or the courier hasn't opened a ticket yet.
    const sentOk = last?.ok;
    return (
      <div className={`${box}rounded-lg border px-4 py-3 text-sm ${sentOk ? "border-green-200 bg-green-50 text-green-800" : "border-gray-200 bg-gray-50 text-gray-600"}`}>
        <p className="font-medium">Courier says: {order.shipment?.liveStatus || courierStatusLabel(order.shipment?.status)}</p>
        <p className="mt-0.5 text-xs">
          {sentOk
            ? `${last.status === "RETURN" ? "Return" : "Re-attempt"} sent to the courier on ${when(last.at)}${last.remarks ? ` ("${last.remarks}")` : ""}. Waiting for the courier to act on it.`
            : "The courier hasn't asked for advice on this parcel yet, so a re-attempt or return can't be sent right now. It usually tries again by itself; the buttons appear here once it asks."}
          {last && !last.ok ? ` An earlier ${last.status === "RETURN" ? "return" : "re-attempt"} sent on ${when(last.at)} was not accepted.` : ""}
        </p>
      </div>
    );
  }

  return (
    <div className={`${box}rounded-lg border border-orange-200 bg-orange-50 p-4`}>
      <p className="text-sm font-semibold text-orange-900">
        The courier is waiting for your advice{ticket?.reason ? `: ${ticket.reason}` : order.shipment?.liveStatus ? `: ${order.shipment.liveStatus}` : "."}
      </p>
      <p className="mt-0.5 text-xs text-orange-800">Call the customer first, then send it out again or have it returned.</p>

      {!action ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setAction("REATTEMPT")} className="px-4 py-2 text-sm font-medium text-white bg-[var(--accent)] rounded-lg hover:bg-[var(--accent-hover)]">
            Re-attempt delivery
          </button>
          <button onClick={() => setAction("RETURN")} className="px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50">
            Return to me
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {action === "REATTEMPT" ? (
            <>
              <div>
                <label className={label}>Address ({order.deliveryAddress.city}) — change it if the customer gave a better one</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className={field} />
              </div>
              <div>
                <label className={label}>Phone for the rider — change it if the customer gave another number</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={field} />
              </div>
            </>
          ) : (
            <p className="text-sm text-red-700">The parcel will come back to your pickup address. This can&apos;t be undone from here.</p>
          )}
          <div>
            <label className={label}>Note for the courier (optional)</label>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={action === "REATTEMPT" ? "e.g. Customer confirmed, call before coming, near the main bazaar" : "e.g. Customer refused / duplicate parcel"}
              maxLength={250}
              className={field}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={send}
              disabled={isLoading}
              className={`px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-50 ${action === "RETURN" ? "bg-red-500 hover:bg-red-600" : "bg-[var(--accent)] hover:bg-[var(--accent-hover)]"}`}
            >
              {isLoading ? "Sending…" : action === "RETURN" ? "Yes, return it" : "Send re-attempt"}
            </button>
            <button onClick={() => setAction("")} disabled={isLoading} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg">
              Back
            </button>
          </div>
        </div>
      )}
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

function BookingForm({ order }: { order: Order }) {
  const { data: options, isLoading, error: optionsError } = useGetFlashipOptionsQuery();
  const [book, { isLoading: booking }] = useBookShipmentMutation();
  const [error, setError] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkCn, setLinkCn] = useState("");

  const items = order.orderItems
    .map((item) => `${item.name}${[item.variant, item.size].filter(Boolean).length ? ` (${[item.variant, item.size].filter(Boolean).join(", ")})` : ""}${item.quantity > 1 ? ` x${item.quantity}` : ""}`)
    .join(", ");
  const matchedCity = useMemo(() => {
    const key = cityKey(order.deliveryAddress.city);
    return options?.cities?.find((city) => cityKey(city.name) === key)?.name ?? "";
  }, [options, order.deliveryAddress.city]);

  const defaults = useMemo(() => {
    const couriers = options?.couriers ?? [];
    const courier = couriers.find((item) => item.code === "mnp") ?? couriers[0];
    return {
      pickupId: String(options?.pickups?.find((pickup) => pickup.isDefault)?.id ?? options?.pickups?.[0]?.id ?? ""),
      courierCode: courier?.code ?? "",
      serviceType: courier?.services.includes("overnight") ? "overnight" : (courier?.services[0] ?? ""),
    };
  }, [options]);

  const [form, setForm] = useState<Record<string, string>>({});
  const value = (key: string, fallback: string) => form[key] ?? fallback;
  const set = (key: string) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const courierCode = value("courierCode", defaults.courierCode);
  const services = options?.couriers?.find((item) => item.code === courierCode)?.services ?? [];
  const serviceType = services.includes(value("serviceType", defaults.serviceType)) ? value("serviceType", defaults.serviceType) : (services[0] ?? "");
  const city = value("city", matchedCity || order.deliveryAddress.city);
  const knownCity = options?.cities?.find((item) => item.name === city);
  const courierServesCity = !knownCity || !knownCity.couriers.length || knownCity.couriers.includes(courierCode);

  if (isLoading) return <p className="text-sm text-gray-400">Loading Flaship…</p>;
  if (optionsError) return <p className="text-sm text-red-600">{apiError(optionsError, "Couldn't reach Flaship.")}</p>;
  if (!options?.configured) {
    return (
      <p className="text-sm text-gray-600">
        Flaship isn&apos;t connected yet. Turn on API key access in Flaship (My Business), then set it on the server as <code className="font-mono">FLASHIP_API_KEY</code>.
      </p>
    );
  }

  const submit = async () => {
    setError("");
    try {
      await book({
        id: order._id,
        mode: "book",
        pickupId: Number(value("pickupId", defaults.pickupId)),
        courierCode,
        serviceType,
        city,
        weight: value("weight", "0.5"),
        codAmount: value("codAmount", order.paymentMethod === "cod" || !order.paymentMethod ? String(order.total) : "0"),
        productName: value("productName", items),
        instructions: value("instructions", ""),
      }).unwrap();
    } catch (err) {
      setError(apiError(err, "Couldn't book the parcel."));
    }
  };

  const link = async () => {
    setError("");
    try {
      await book({ id: order._id, mode: "link", trackingNumber: linkCn, courierCode }).unwrap();
    } catch (err) {
      setError(apiError(err, "Couldn't add the CN."));
    }
  };

  if (order.status === "cancelled") return <p className="text-sm text-gray-500">This order is cancelled, so it can&apos;t be booked.</p>;

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className={label}>Courier</label>
          <select className={field} value={courierCode} onChange={set("courierCode")}>
            {options.couriers?.map((courier) => (
              <option key={courier.code} value={courier.code}>
                {courier.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Service</label>
          <select className={field} value={serviceType} onChange={set("serviceType")}>
            {services.map((service) => (
              <option key={service} value={service}>
                {service.charAt(0).toUpperCase() + service.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>Pickup from</label>
          <select className={field} value={value("pickupId", defaults.pickupId)} onChange={set("pickupId")}>
            {options.pickups?.map((pickup) => (
              <option key={pickup.id} value={pickup.id}>
                {pickup.name}
                {pickup.city ? `, ${pickup.city}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label}>City (Flaship spelling)</label>
          <input className={field} list={`flaship-cities-${order._id}`} value={city} onChange={set("city")} />
          <datalist id={`flaship-cities-${order._id}`}>
            {options.cities?.map((item) => <option key={item.name} value={item.name} />)}
          </datalist>
        </div>
        <div>
          <label className={label}>Weight (kg)</label>
          <input className={field} inputMode="decimal" value={value("weight", "0.5")} onChange={set("weight")} />
        </div>
        <div>
          <label className={label}>COD amount (Rs.)</label>
          <input
            className={field}
            inputMode="numeric"
            value={value("codAmount", order.paymentMethod === "cod" || !order.paymentMethod ? String(order.total) : "0")}
            onChange={set("codAmount")}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={label}>Product description</label>
          <input className={field} value={value("productName", items)} onChange={set("productName")} />
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <label className={label}>Instructions for the rider (optional)</label>
          <input className={field} value={value("instructions", "")} onChange={set("instructions")} placeholder="e.g. Call before delivery" />
        </div>
      </div>
      {!knownCity ? (
        <p className="mt-2 text-xs text-amber-700">&ldquo;{city}&rdquo; isn&apos;t in Flaship&apos;s city list. Pick the nearest city from the list.</p>
      ) : !courierServesCity ? (
        <p className="mt-2 text-xs text-amber-700">This courier doesn&apos;t list {city}. Try another courier.</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={submit}
          disabled={booking}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[var(--accent)] rounded-lg hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {booking ? "Booking…" : "Book with Flaship"}
        </button>
        <span className="text-xs text-gray-400">
          Sent: {order.deliveryAddress.firstName} {order.deliveryAddress.lastName}, {order.deliveryAddress.phone}, the address above, reference LV{order._id.slice(-6).toUpperCase()}.
        </span>
      </div>

      <div className="mt-4 border-t border-gray-100 pt-3">
        {linking ? (
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${field} max-w-xs font-mono`} placeholder="Tracking number (CN)" value={linkCn} onChange={(event) => setLinkCn(event.target.value)} />
            <button onClick={link} disabled={booking || !linkCn.trim()} className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
              Add CN
            </button>
            <button onClick={() => setLinking(false)} className="px-3 py-2 text-sm text-gray-500">
              Cancel
            </button>
          </div>
        ) : (
          <button onClick={() => setLinking(true)} className="text-sm text-gray-500 hover:text-[var(--accent)]">
            Already booked on Flaship&apos;s site? Add its CN
          </button>
        )}
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
