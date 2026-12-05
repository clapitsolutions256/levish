import { NEEDS_ADVICE, UNSOLD_STATUSES } from "@/lib/orderStatuses";
import { getSupabase } from "@/lib/supabase";

export type OrderItem = {
  productId?: string;
  color?: string;
  name: string;
  variant?: string;
  price: number;
  quantity: number;
  size?: string;
  image?: string;
};

type NoteRow = {
  id: string;
  text: string;
  created_at: string;
};

export type OrderRow = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  address: string;
  apartment: string;
  city: string;
  state: string;
  postal_code: string;
  phone: string;
  order_items: OrderItem[];
  subtotal: number;
  shipping: string;
  total: number;
  // Added by supabase/promo-codes.sql; older databases do not have them yet.
  promo_code?: string | null;
  discount?: number | null;
  payment_method: string;
  status: string;
  created_at: string;
  updated_at: string | null;
  order_notes?: NoteRow[] | null;
  // Added by supabase/flaship-shipments.sql.
  courier_tracking?: string | null;
  courier_code?: string | null;
  courier_status?: string | null;
  courier_live_status?: string | null;
  courier_events?: { status: string; time: string }[] | null;
  courier_booked_at?: string | null;
  courier_checked_at?: string | null;
};

const ORDER_SELECT = "*, order_notes(id, text, created_at)";

export function isUuid(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

export function toOrder(row: OrderRow) {
  const notes = [...(row.order_notes ?? [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  return {
    _id: row.id,
    contact: { email: row.email },
    deliveryAddress: {
      firstName: row.first_name,
      lastName: row.last_name,
      address: row.address,
      apartment: row.apartment,
      city: row.city,
      state: row.state,
      postalCode: row.postal_code,
      phone: row.phone,
    },
    orderItems: row.order_items ?? [],
    subtotal: Number(row.subtotal),
    shipping: row.shipping,
    total: Number(row.total),
    promoCode: row.promo_code || undefined,
    discount: Number(row.discount) || 0,
    paymentMethod: row.payment_method,
    status: row.status,
    shipment: row.courier_tracking
      ? {
          trackingNumber: row.courier_tracking,
          courierCode: row.courier_code ?? "",
          status: row.courier_status ?? "",
          liveStatus: row.courier_live_status ?? "",
          events: row.courier_events ?? [],
          bookedAt: row.courier_booked_at ?? null,
          checkedAt: row.courier_checked_at ?? null,
        }
      : null,
    notes: notes.map((note) => ({
      _id: note.id,
      text: note.text,
      createdAt: note.created_at,
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listOrders(filter?: { status?: string | null; search?: string | null }) {
  const supabase = getSupabase();
  let query = supabase.from("orders").select(ORDER_SELECT).order("created_at", { ascending: false });
  if (filter?.status === "undelivered") {
    // Not a status of its own: orders whose parcel the courier couldn't deliver and is waiting on us for.
    query = query.in("courier_status", NEEDS_ADVICE).not("status", "in", `(${UNSOLD_STATUSES.join(",")})`);
  } else if (filter?.status && filter.status !== "all") {
    query = query.eq("status", filter.status);
  }
  const search = filter?.search?.trim();
  if (search) {
    const safe = search.replace(/[%_,.()]/g, "");
    if (safe) {
      query = query.or(
        `email.ilike.%${safe}%,first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,phone.ilike.%${safe}%,city.ilike.%${safe}%`
      );
    }
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data as OrderRow[]).map(toOrder);
}

export async function withProductImages(items: OrderItem[]) {
  if (items.every((item) => item.image)) return items;
  const names = [...new Set(items.map((item) => item.name).filter(Boolean))];
  if (!names.length) return items;

  const supabase = getSupabase();
  const { data, error } = await supabase.from("products").select("name, color, image").in("name", names);
  if (error || !data) return items;

  return items.map((item) => {
    if (item.image) return item;
    const matches = data.filter((product) => product.name === item.name && product.image);
    const colored = matches.find((product) => item.variant && product.color === item.variant);
    const image = (colored || matches[0])?.image;
    return image ? { ...item, image } : item;
  });
}

export async function getOrder(id: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("orders").select(ORDER_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const order = toOrder(data as OrderRow);
  order.orderItems = await withProductImages(order.orderItems);
  return order;
}

/** A phone number reduced to its last 10 digits, so 0300 1234567, +923001234567 and 3001234567 match. */
export function phoneKey(phone?: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

/**
 * The customer's other orders, newest first: same phone number (most customers leave no email),
 * or the same email when there is one.
 */
export async function customerOrderHistory(id: string) {
  const supabase = getSupabase();
  const { data: row, error } = await supabase.from("orders").select("id, phone, email").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const phone = phoneKey(row.phone);
  const email = (row.email ?? "").trim().toLowerCase();
  if (!phone && !email) return [];
  // Narrow by the last four digits in the database, then match the whole number here: stored numbers
  // come with and without spaces and country code.
  const filters = [phone && `phone.ilike.%${phone.slice(-4)}`, email && `email.eq.${email.replace(/[,()]/g, "")}`].filter(Boolean);
  const { data, error: listError } = await supabase
    .from("orders")
    .select(ORDER_SELECT)
    .or(filters.join(","))
    .neq("id", id)
    .order("created_at", { ascending: false });
  if (listError) throw listError;
  return (data as OrderRow[])
    .filter((other) => (phone && phoneKey(other.phone) === phone) || (email && (other.email ?? "").trim().toLowerCase() === email))
    .map(toOrder);
}
