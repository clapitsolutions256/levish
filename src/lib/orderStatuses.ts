// The order statuses, in the order an order moves through them. Safe to import in the browser.

export const ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "returned", "cancelled"] as const;

/** Statuses that don't count as a sale: no revenue, no pieces sold. */
export const UNSOLD_STATUSES = ["cancelled", "returned"];

/** Flaship's shipment statuses, as the admin reads them. */
export const COURIER_STATUS_LABELS: Record<string, string> = {
  BOOKED: "Booked",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  UNDELIVERED: "Undelivered",
  SHIPPER_ADVISE: "Shipper advice needed",
  RETURN_IN_TRANSIT: "Returning",
  RETURN_RECEIVED: "Returned to you",
  CANCELLED: "Booking cancelled",
  DELETED: "Booking deleted",
};

/** Parcel statuses where the courier waits for us to say re-attempt or return. */
export const NEEDS_ADVICE = ["UNDELIVERED", "SHIPPER_ADVISE"];

/** A status code as words; tracking events already come in the courier's own words and stay as they are. */
export function courierStatusLabel(status?: string | null) {
  if (!status) return "";
  if (COURIER_STATUS_LABELS[status]) return COURIER_STATUS_LABELS[status];
  return /^[A-Z_]+$/.test(status) ? status.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) : status;
}
