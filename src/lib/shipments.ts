import { getSupabase } from "@/lib/supabase";
import { setOrdersStatus } from "@/lib/orderStatus";
import { cancelShipment, checkAdvice, submitAdvice, trackShipment, FlashipError, flashipConfigured } from "@/lib/flaship";
import {
  cancelOrder,
  createOrder,
  postexConfigured,
  postexStatus,
  saveShipperAdvice,
  trackOrder,
  trackOrders,
  PostexError,
  type PostexOrder,
} from "@/lib/postex";

// New parcels are booked with PostEx; the order keeps its CN (courier_code "postex") and PostEx's own
// status words ("Out For Delivery"). Parcels booked earlier through Flaship (courier_code mnp, leopard...)
// are still tracked through Flaship until they arrive or come back; nothing new is booked there.
// Tracking moves the order's own status forward (never back, and never out of cancelled).

export const POSTEX = "postex";
const isPostex = (courierCode?: string | null) => courierCode === POSTEX;

const SHIPPING_FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"];

/** The order status a courier status means (PostEx's words or Flaship's codes), or null when it says nothing. */
export function orderStatusFor(courierStatus: string) {
  switch (courierStatus) {
    // PostEx
    case "Unbooked":
    case "Booked":
      return "processing";
    case "Picked By PostEx":
    case "En-Route to PostEx warehouse":
    case "PostEx WareHouse":
    case "Transferred":
    case "In Stock":
    case "Delivery En-Route":
    case "Out For Delivery":
    case "Attempted":
    case "Delivery Under Review":
      return "shipped";
    case "Delivered":
      return "delivered";
    case "Out For Return":
    case "Returned":
      return "returned";
    // Flaship
    case "BOOKED":
      return "processing";
    case "IN_TRANSIT":
    case "OUT_FOR_DELIVERY":
    case "UNDELIVERED":
    case "SHIPPER_ADVISE":
      return "shipped";
    case "DELIVERED":
      return "delivered";
    case "RETURN_IN_TRANSIT":
    case "RETURN_RECEIVED":
      return "returned";
    default:
      return null;
  }
}

function nextStatus(current: string, courierStatus: string) {
  const target = orderStatusFor(courierStatus);
  if (!target || target === current || current === "cancelled") return null;
  if (target === "returned") return current === "returned" ? null : target;
  if (current === "returned") return null;
  return SHIPPING_FLOW.indexOf(target) > SHIPPING_FLOW.indexOf(current) ? target : null;
}

// Flaship's status field can lag the courier's latest update: a parcel stays IN_TRANSIT or
// SHIPPER_ADVISE while the courier already says "Shipment is Out for Delivery." Flaship's own app
// shows the courier's update, so the admin reads it the same way. Only moves a parcel forward, and
// never reads a return from the words (an "Advice: Return" is a request, not a parcel on its way back).
export function currentCourierStatus(status: string, live?: string | null) {
  const text = (live ?? "").toLowerCase();
  if (!text || ["DELIVERED", "RETURN_IN_TRANSIT", "RETURN_RECEIVED", "CANCELLED", "DELETED"].includes(status)) return status;
  if (/returned to shipper/.test(text)) return "RETURN_RECEIVED";
  if (/\bdelivered\b/.test(text) && !/undelivered|not delivered/.test(text)) return "DELIVERED";
  if (/out for delivery/.test(text) && status !== "OUT_FOR_DELIVERY") return "OUT_FOR_DELIVERY";
  if (/undelivered|refused/.test(text) && ["BOOKED", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(status)) return "UNDELIVERED";
  return status;
}

// Once a parcel reaches one of these (and has been checked) it won't change again, so it isn't checked any more.
const FINAL = ["DELIVERED", "RETURN_RECEIVED", "CANCELLED", "DELETED", "Delivered", "Returned", "Un-Assigned By Me", "Expired"];

type ShipmentRow = { id: string; status: string; courier_tracking: string; courier_code: string | null; courier_status: string | null };
type Tracked = { status: string; live: string | null; events: { status: string; time: string }[] };

/** What PostEx's tracking says, in the shape the order keeps. */
function fromPostex(order: PostexOrder): Tracked {
  const history = order.transactionStatusHistory ?? [];
  return {
    status: postexStatus(order.transactionStatus) || postexStatus(history.at(-1)?.transactionStatusMessage),
    // The latest history line carries the detail (e.g. "Attempt Made: customer not responding").
    live: history.at(-1)?.transactionStatusMessage ?? null,
    events: history.map((event) => ({ status: event.transactionStatusMessage, time: event.modifiedDatetime ?? event.updatedAt ?? "" })),
  };
}

async function track(row: ShipmentRow): Promise<Tracked> {
  if (isPostex(row.courier_code)) return fromPostex(await trackOrder(row.courier_tracking));
  const tracking = await trackShipment(row.courier_tracking);
  return {
    status: currentCourierStatus(String(tracking.status || row.courier_status || "").toUpperCase(), tracking.live_courier_status),
    live: tracking.live_courier_status ?? null,
    events: tracking.tracking ?? [],
  };
}

/** Saves what the courier says about a parcel and moves the order on. Returns the order's new status, if it changed. */
async function applyTracking(row: ShipmentRow, tracked: Tracked) {
  const status = tracked.status || row.courier_status || "";
  const { error } = await getSupabase()
    .from("orders")
    .update({
      courier_status: status || null,
      courier_live_status: tracked.live,
      courier_events: tracked.events,
      courier_checked_at: new Date().toISOString(),
    })
    .eq("id", row.id);
  if (error) throw error;
  const next = nextStatus(row.status, status);
  if (next) await setOrdersStatus([row.id], next);
  return next;
}

async function shipmentRow(orderId: string) {
  const { data, error } = await getSupabase()
    .from("orders")
    .select("id, status, courier_tracking, courier_code, courier_status")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  return data as ShipmentRow | null;
}

/** Checks one order's parcel with its courier now. */
export async function refreshShipment(orderId: string) {
  const row = await shipmentRow(orderId);
  if (!row?.courier_tracking) throw new PostexError("This order hasn't been booked with a courier yet.", 400);
  return applyTracking(row, await track(row));
}

/** "03001234567" from any way a Pakistani mobile number was typed. */
export function localPhone(value: string) {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = digits.slice(4);
  else if (digits.startsWith("92") && digits.length >= 12) digits = digits.slice(2);
  if (!digits.startsWith("0")) digits = `0${digits}`;
  return digits;
}

export type BookingForm = {
  city: string;
  codAmount: string;
  orderDetail: string;
  orderType: string;
  pickupAddressCode?: string;
  items?: number;
  invoiceDivision?: number;
  notes?: string;
};

type OrderForBooking = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  address: string;
  apartment: string;
  state: string;
  order_items: { quantity?: number }[] | null;
  courier_tracking: string | null;
};

/** The reference PostEx keeps for the order, the same one the admin shows: LV + the order id's last 6. */
export function bookingReference(orderId: string) {
  return `LV${orderId.slice(-6).toUpperCase()}`;
}

/** Creates the order at PostEx and keeps the CN on the order. */
export async function bookShipment(orderId: string, form: BookingForm) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("id, first_name, last_name, phone, address, apartment, state, order_items, courier_tracking")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  const order = data as OrderForBooking | null;
  if (!order) throw new PostexError("Order not found.", 404);
  if (order.courier_tracking) throw new PostexError(`Already booked under CN ${order.courier_tracking}.`, 409);

  const pieces = (order.order_items ?? []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) || 1;
  const created = await createOrder({
    orderRefNumber: bookingReference(order.id),
    invoicePayment: form.codAmount,
    orderDetail: form.orderDetail.slice(0, 500),
    customerName: `${order.first_name} ${order.last_name}`.trim(),
    customerPhone: localPhone(order.phone),
    deliveryAddress: [order.address, order.apartment, order.state].filter(Boolean).join(", "),
    transactionNotes: form.notes?.trim() || undefined,
    cityName: form.city,
    invoiceDivision: form.invoiceDivision && form.invoiceDivision > 0 ? form.invoiceDivision : 1,
    items: form.items && form.items > 0 ? form.items : pieces,
    pickupAddressCode: form.pickupAddressCode || undefined,
    orderType: form.orderType || "Normal",
  });
  if (!created?.trackingNumber) throw new PostexError("PostEx took the order but sent no tracking number. Check PostEx's portal.");

  return saveTrackingNumber(order.id, created.trackingNumber, POSTEX, postexStatus(created.orderStatus) || "Unbooked");
}

/** Attaches a CN to the order (from a booking here, or one made on the courier's own site) and checks it once. */
export async function saveTrackingNumber(orderId: string, trackingNumber: string, courierCode: string | null, courierStatus = "Unbooked") {
  const cn = trackingNumber.trim();
  const { error } = await getSupabase()
    .from("orders")
    .update({
      courier_tracking: cn,
      courier_code: courierCode,
      courier_status: courierStatus,
      courier_live_status: null,
      courier_events: [],
      courier_booked_at: new Date().toISOString(),
      courier_checked_at: null,
    })
    .eq("id", orderId);
  if (error) throw error;
  try {
    await refreshShipment(orderId);
  } catch (err) {
    // The CN is saved; the first check can wait for the next sync (a fresh booking may not be trackable yet).
    console.warn("First tracking check failed:", cn, err instanceof Error ? err.message : err);
    const row = await shipmentRow(orderId);
    const next = row && nextStatus(row.status, courierStatus);
    if (next) await setOrdersStatus([orderId], next);
  }
  return cn;
}

/** Cancels the booking with its courier (when cancelBooking) and takes the CN off the order. */
export async function removeShipment(orderId: string, cancelBooking: boolean) {
  const row = await shipmentRow(orderId);
  if (!row?.courier_tracking) return null;
  if (cancelBooking) {
    if (isPostex(row.courier_code)) await cancelOrder(row.courier_tracking);
    else await cancelShipment(row.courier_tracking);
  }
  const { error } = await getSupabase()
    .from("orders")
    .update({
      courier_tracking: null,
      courier_code: null,
      courier_status: null,
      courier_live_status: null,
      courier_events: [],
      courier_booked_at: null,
      courier_checked_at: null,
    })
    .eq("id", orderId);
  if (error) throw error;
  return row.courier_tracking;
}

export type AdviceForm = { action: "REATTEMPT" | "RETURN"; remarks?: string; address?: string; phone?: string };

/** Sends the courier a re-attempt or return for an undelivered parcel, and notes it on the order. */
export async function adviseShipment(orderId: string, form: AdviceForm) {
  const row = await shipmentRow(orderId);
  if (!row?.courier_tracking) throw new PostexError("This order hasn't been booked with a courier yet.", 400);
  const remarks = form.remarks?.trim() || undefined;
  const address = form.action === "REATTEMPT" ? form.address?.trim() || undefined : undefined;
  const phone = form.action === "REATTEMPT" && form.phone?.trim() ? localPhone(form.phone) : undefined;
  let message: string;

  if (isPostex(row.courier_code)) {
    // PostEx takes remarks only, so a corrected address or number goes to the rider inside them.
    const text = [
      remarks || (form.action === "REATTEMPT" ? "Please try delivering again" : "Please return to shipper"),
      address && `New address: ${address}`,
      phone && `New phone: ${phone}`,
    ]
      .filter(Boolean)
      .join(". ");
    await saveShipperAdvice(row.courier_tracking, form.action === "RETURN" ? 1 : 2, text.slice(0, 500));
    message = form.action === "REATTEMPT" ? "Re-attempt sent to PostEx." : "Return sent to PostEx.";
  } else {
    // Flaship: sent before the courier asks, it only comes back "Unsuccessful"; say why instead.
    const check = await checkAdvice(row.courier_tracking);
    if (check.shipper_advice_submitted) throw new FlashipError("Advice for this parcel has already been sent to the courier.", 409);
    if (!check.eligible) {
      throw new FlashipError(
        "The courier hasn't asked for advice on this parcel yet, so it can't take a re-attempt or return right now. It usually tries again by itself; the buttons work once it opens a ticket.",
        409
      );
    }
    const result = await submitAdvice(row.courier_tracking, {
      status: form.action,
      // What Flaship's own advice screen sends for a re-attempt; the courier accepts it.
      reason: form.action === "REATTEMPT" ? "customer_requested" : undefined,
      remarks: remarks || (form.action === "REATTEMPT" ? "Re-attempt delivery" : "Return to shipper"),
      address,
      phone,
    });
    message = result?.message || (form.action === "REATTEMPT" ? "Re-attempt sent to the courier." : "Return sent to the courier.");
  }

  const what = form.action === "REATTEMPT" ? "Re-attempt" : "Return";
  const details = [remarks && `remarks: ${remarks}`, address && `new address: ${address}`, phone && `new phone: ${phone}`].filter(Boolean).join("; ");
  // A record of what was asked, so nobody sends it twice or wonders later why the parcel came back.
  const { error } = await getSupabase()
    .from("order_notes")
    .insert({ order_id: orderId, text: `${what} requested from the courier for CN ${row.courier_tracking}${details ? ` (${details})` : ""}.` });
  if (error) console.warn("Couldn't note the courier advice:", error.message);

  await refreshShipment(orderId).catch(() => null);
  return message;
}

// One sync at a time per server, and not more often than every few minutes.
let running: Promise<{ checked: number; moved: number }> | null = null;
let lastSync = 0;

/** PostEx parcels: in bulk (3.9) when PostEx answers that way, one by one when it doesn't. */
async function trackPostex(rows: ShipmentRow[]) {
  const found = new Map<string, Tracked>();
  for (let i = 0; i < rows.length; i += 20) {
    const batch = rows.slice(i, i + 20).map((row) => row.courier_tracking);
    try {
      for (const order of await trackOrders(batch)) found.set(order.trackingNumber, fromPostex(order));
    } catch (err) {
      console.warn("PostEx bulk tracking failed, checking one by one:", err instanceof Error ? err.message : err);
      break;
    }
  }
  return found;
}

/** Checks every parcel still on its way and moves its order on. */
export function syncShipments({ minGapMs = 5 * 60 * 1000 } = {}) {
  if (!postexConfigured() && !flashipConfigured()) return Promise.resolve({ checked: 0, moved: 0 });
  if (running) return running;
  if (Date.now() - lastSync < minGapMs) return Promise.resolve({ checked: 0, moved: 0 });
  lastSync = Date.now();
  running = (async () => {
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await getSupabase()
      .from("orders")
      .select("id, status, courier_tracking, courier_code, courier_status, courier_checked_at")
      .not("courier_tracking", "is", null)
      .neq("status", "cancelled")
      .gte("courier_booked_at", since)
      .limit(500);
    if (error) throw error;
    // A parcel that has reached the end is still checked once, so its order catches up with it.
    const rows = ((data ?? []) as (ShipmentRow & { courier_checked_at: string | null })[])
      .filter((row) => !row.courier_checked_at || !FINAL.includes(row.courier_status ?? ""))
      .filter((row) => (isPostex(row.courier_code) ? postexConfigured() : flashipConfigured()));

    const bulk = await trackPostex(rows.filter((row) => isPostex(row.courier_code)));
    let moved = 0;
    // A few at a time, so the couriers aren't hit with every parcel at once.
    for (let i = 0; i < rows.length; i += 4) {
      const results = await Promise.allSettled(
        rows.slice(i, i + 4).map(async (row) => applyTracking(row, bulk.get(row.courier_tracking) ?? (await track(row))))
      );
      for (const [index, result] of results.entries()) {
        if (result.status === "fulfilled" && result.value) moved++;
        if (result.status === "rejected") console.warn("Tracking check failed:", rows[i + index].courier_tracking, result.reason?.message ?? result.reason);
      }
    }
    return { checked: rows.length, moved };
  })().finally(() => {
    running = null;
  });
  return running;
}
