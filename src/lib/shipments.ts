import { getSupabase } from "@/lib/supabase";
import { setOrdersStatus } from "@/lib/orderStatus";
import { createBooking, cancelShipment, checkAdvice, submitAdvice, trackShipment, FlashipError, flashipConfigured, type FlashipTracking } from "@/lib/flaship";

// An order booked with Flaship keeps its CN and courier status. Tracking it moves the order's own
// status forward (never back, and never out of cancelled), so the admin stops updating it by hand.

const SHIPPING_FLOW = ["pending", "confirmed", "processing", "shipped", "delivered"];

/** The order status a courier status means, or null when it says nothing about the order. */
export function orderStatusFor(courierStatus: string) {
  switch (courierStatus) {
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
const FINAL = ["DELIVERED", "RETURN_RECEIVED", "CANCELLED", "DELETED"];

type ShipmentRow = { id: string; status: string; courier_tracking: string; courier_status: string | null };

/** Saves what Flaship says about a parcel and moves the order on. Returns the order's new status, if it changed. */
async function applyTracking(row: ShipmentRow, tracking: FlashipTracking) {
  const now = new Date().toISOString();
  const status = currentCourierStatus(String(tracking.status || row.courier_status || "").toUpperCase(), tracking.live_courier_status);
  const { error } = await getSupabase()
    .from("orders")
    .update({
      courier_status: status || null,
      courier_live_status: tracking.live_courier_status ?? null,
      courier_events: tracking.tracking ?? [],
      courier_checked_at: now,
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
    .select("id, status, courier_tracking, courier_status")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  return data as ShipmentRow | null;
}

/** Checks one order's parcel with Flaship now. */
export async function refreshShipment(orderId: string) {
  const row = await shipmentRow(orderId);
  if (!row?.courier_tracking) throw new FlashipError("This order hasn't been booked with a courier yet.", 400);
  return applyTracking(row, await trackShipment(row.courier_tracking));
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
  pickupId: number;
  courierCode: string;
  serviceType: string;
  city: string;
  weight: string;
  codAmount: string;
  productName: string;
  instructions?: string;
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

/** Books the order's parcel with Flaship and keeps the CN on the order. */
export async function bookShipment(orderId: string, form: BookingForm) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("id, first_name, last_name, phone, address, apartment, state, order_items, courier_tracking")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  const order = data as OrderForBooking | null;
  if (!order) throw new FlashipError("Order not found.", 404);
  if (order.courier_tracking) throw new FlashipError(`Already booked under CN ${order.courier_tracking}.`, 409);

  const quantity = (order.order_items ?? []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const parcel = {
    pickup_id: form.pickupId,
    courier_code: form.courierCode,
    service_type: form.serviceType,
    product_name: form.productName.slice(0, 250),
    net_weight: form.weight,
    pieces: 1,
    quantity: quantity || undefined,
    cod_amount: form.codAmount,
    consignee_name: `${order.first_name} ${order.last_name}`.trim(),
    consignee_phone_primary: localPhone(order.phone),
    consignee_address: [order.address, order.apartment, order.state].filter(Boolean).join(", "),
    consignee_city: form.city,
    special_instruction: form.instructions?.trim() || undefined,
  };
  // Flaship books every shop's parcels through the same courier accounts, so a bare order number
  // ("721740") can already be taken by another shop. "LV" marks it as Levish's; if the courier
  // still has it (a cancelled booking keeps its reference), one retry adds a short suffix.
  const reference = `LV${order.id.slice(-6).toUpperCase()}`;
  let booking;
  try {
    booking = await createBooking({ ...parcel, external_ref_no: reference });
  } catch (err) {
    if (!(err instanceof FlashipError) || !/reference.*already exists/i.test(err.message)) throw err;
    booking = await createBooking({ ...parcel, external_ref_no: `${reference}-${Date.now().toString(36).slice(-4).toUpperCase()}` });
  }
  if (!booking?.tracking_number) throw new FlashipError("Flaship booked the parcel but sent no tracking number. Check Flaship's orders page.");

  return saveTrackingNumber(order.id, booking.tracking_number, booking.courier_code || form.courierCode, booking.status || "BOOKED");
}

/** Attaches a CN to the order (from a booking here, or one made on Flaship's site) and checks it once. */
export async function saveTrackingNumber(orderId: string, trackingNumber: string, courierCode: string | null, courierStatus = "BOOKED") {
  const cn = trackingNumber.trim();
  const now = new Date().toISOString();
  const { error } = await getSupabase()
    .from("orders")
    .update({
      courier_tracking: cn,
      courier_code: courierCode,
      courier_status: courierStatus,
      courier_live_status: null,
      courier_events: [],
      courier_booked_at: now,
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

/** Cancels the booking at Flaship (when cancelBooking) and takes the CN off the order. */
export async function removeShipment(orderId: string, cancelBooking: boolean) {
  const row = await shipmentRow(orderId);
  if (!row?.courier_tracking) return null;
  if (cancelBooking) await cancelShipment(row.courier_tracking);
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
  if (!row?.courier_tracking) throw new FlashipError("This order hasn't been booked with a courier yet.", 400);
  const remarks = form.remarks?.trim() || undefined;
  const address = form.action === "REATTEMPT" ? form.address?.trim() || undefined : undefined;
  const phone = form.action === "REATTEMPT" && form.phone?.trim() ? localPhone(form.phone) : undefined;

  // Sent before the courier asks, it only comes back "Unsuccessful"; say why instead.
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

  const what = form.action === "REATTEMPT" ? "Re-attempt" : "Return";
  const details = [remarks && `remarks: ${remarks}`, address && `new address: ${address}`, phone && `new phone: ${phone}`].filter(Boolean).join("; ");
  // A record of what was asked, so nobody sends it twice or wonders later why the parcel came back.
  const { error } = await getSupabase()
    .from("order_notes")
    .insert({ order_id: orderId, text: `${what} requested from the courier for CN ${row.courier_tracking}${details ? ` (${details})` : ""}.` });
  if (error) console.warn("Couldn't note the courier advice:", error.message);

  await refreshShipment(orderId).catch(() => null);
  return result?.message || (form.action === "REATTEMPT" ? "Re-attempt sent to the courier." : "Return sent to the courier.");
}

// One sync at a time per server, and not more often than every few minutes.
let running: Promise<{ checked: number; moved: number }> | null = null;
let lastSync = 0;

/** Checks every parcel still on its way and moves its order on. */
export function syncShipments({ minGapMs = 5 * 60 * 1000 } = {}) {
  if (!flashipConfigured()) return Promise.resolve({ checked: 0, moved: 0 });
  if (running) return running;
  if (Date.now() - lastSync < minGapMs) return Promise.resolve({ checked: 0, moved: 0 });
  lastSync = Date.now();
  running = (async () => {
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await getSupabase()
      .from("orders")
      .select("id, status, courier_tracking, courier_status, courier_checked_at")
      .not("courier_tracking", "is", null)
      .neq("status", "cancelled")
      .gte("courier_booked_at", since)
      .limit(500);
    if (error) throw error;
    // A parcel that has reached the end is still checked once, so its order catches up with it.
    const rows = ((data ?? []) as (ShipmentRow & { courier_checked_at: string | null })[]).filter(
      (row) => !row.courier_checked_at || !FINAL.includes(row.courier_status ?? "")
    );
    let moved = 0;
    // A few at a time, so Flaship isn't hit with every parcel at once.
    for (let i = 0; i < rows.length; i += 4) {
      const results = await Promise.allSettled(rows.slice(i, i + 4).map(async (row) => applyTracking(row, await trackShipment(row.courier_tracking))));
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
