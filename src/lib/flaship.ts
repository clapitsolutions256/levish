// Flaship (partners.flaship.pk) books parcels with the couriers and tracks them. Its Integration API
// takes the business's key in an X-API-KEY header; the key lives in FLASHIP_API_KEY on the server only.

const BASE = "https://partners.flaship.pk/api/integration";

export class FlashipError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

export function flashipConfigured() {
  return Boolean(process.env.FLASHIP_API_KEY?.trim());
}

/** Flaship's own words for what went wrong, from whichever field its error body uses. */
function errorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const data = body as Record<string, unknown>;
  for (const key of ["message", "error", "detail", "errors"]) {
    const value = data[key];
    if (!value) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(String).join(" ");
    if (typeof value === "object") {
      return Object.entries(value as Record<string, unknown>)
        .map(([field, problem]) => `${field}: ${Array.isArray(problem) ? problem.join(" ") : String(problem)}`)
        .join("; ");
    }
  }
  // Field errors can also come back at the top level, as a list ({"consignee_city": ["..."]})
  // or as one line ({"pickup_id": "Active pickup not found for this merchant company."}).
  const fields = Object.entries(data).filter(
    ([key, value]) => key !== "success" && (Array.isArray(value) || (typeof value === "string" && value.trim()))
  );
  if (fields.length) {
    return fields.map(([field, problem]) => `${field}: ${Array.isArray(problem) ? problem.map(String).join(" ") : problem}`).join("; ");
  }
  return fallback;
}

async function request(path: string, init: RequestInit = {}) {
  const key = process.env.FLASHIP_API_KEY?.trim();
  if (!key) throw new FlashipError("Flaship isn't connected yet: FLASHIP_API_KEY is not set on the server.", 503);
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { "X-API-KEY": key, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    throw new FlashipError(`Couldn't reach Flaship (${err instanceof Error ? err.message : "network error"}).`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new FlashipError("Flaship refused the API key. Check FLASHIP_API_KEY and that API access is on in Flaship.", 502);
  }
  return response;
}

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || (body && body.success === false)) {
    const fallback = `Flaship answered ${response.status}.`;
    const message = errorMessage(body, fallback);
    // An answer we can't read is logged whole, so the next one can be read.
    if (message === fallback) console.warn("Flaship error body:", path, JSON.stringify(body)?.slice(0, 1000));
    throw new FlashipError(message, response.status >= 500 ? 502 : 400);
  }
  return body as T;
}

export type FlashipPickup = { id: number; is_default?: boolean; name: string; city?: string; address?: string };
export type FlashipCourier = { code: string; name: string; display_name?: string };
export type FlashipCatalog = {
  pickups: FlashipPickup[];
  couriers: FlashipCourier[];
  rate_cards: Record<string, string[]>;
  service_types: string[];
};
export type FlashipCity = { id: number; name: string; normalized_name?: string; couriers?: { code: string }[] };

export type FlashipBookingInput = {
  pickup_id: number;
  courier_code: string;
  service_type: string;
  product_name: string;
  net_weight: string;
  pieces?: number;
  quantity?: number;
  cod_amount: string;
  consignee_name: string;
  consignee_phone_primary: string;
  consignee_phone_secondary?: string;
  consignee_address: string;
  consignee_city: string;
  special_instruction?: string;
  external_ref_no?: string;
};

export type FlashipBooking = { tracking_number: string; courier_code: string; status: string; external_ref_no?: string };
export type FlashipTracking = {
  tracking_number: string;
  status: string;
  live_courier_status?: string | null;
  tracking?: { status: string; time: string }[];
  message?: string | null;
};

// Pickups, couriers and cities change rarely; keep them for an hour.
let catalogCache: { at: number; catalog: FlashipCatalog; cities: FlashipCity[] } | null = null;

export async function getCatalog() {
  if (catalogCache && Date.now() - catalogCache.at < 60 * 60 * 1000) return catalogCache;
  const [catalog, cities] = await Promise.all([
    json<FlashipCatalog>("/catalog/"),
    json<{ cities: FlashipCity[] }>("/cities/").then((body) => body.cities ?? []),
  ]);
  catalogCache = { at: Date.now(), catalog, cities };
  return catalogCache;
}

export function createBooking(input: FlashipBookingInput) {
  return json<FlashipBooking>("/bookings/", { method: "POST", body: JSON.stringify(input) });
}

export function trackShipment(trackingNumber: string) {
  return json<FlashipTracking>(`/orders/${encodeURIComponent(trackingNumber)}/tracking/`);
}

export function cancelShipment(trackingNumber: string) {
  return json<{ status: string; message?: string }>(`/orders/${encodeURIComponent(trackingNumber)}/cancel/`, { method: "POST", body: "{}" });
}

/** The courier's printable label for these CNs, as a PDF. */
export async function labelsPdf(trackingNumbers: string[], paper: "a4" | "thermal" = "a4") {
  const params = new URLSearchParams({ tracking_numbers: trackingNumbers.join(","), paper, per_page: "2" });
  const response = await request(`/labels/download/?${params}`);
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.includes("pdf")) {
    const body = await response.json().catch(() => null);
    throw new FlashipError(errorMessage(body, `Flaship couldn't make the label (${response.status}).`), 400);
  }
  return response.arrayBuffer();
}

export type FlashipAdvice = "REATTEMPT" | "RETURN" | "HOLD";

// The courier only takes advice on a parcel once it has opened a ticket for it (it shows in the
// advice queue). Advice sent before that is recorded at Flaship as failed and answered "Unsuccessful".

export type FlashipAdviceCheck = {
  eligible: boolean;
  in_queue: boolean;
  shipper_advice_submitted: boolean;
  courier_reason: string | null;
  message: string;
};

/** Whether the courier is waiting for advice on this parcel right now. */
export function checkAdvice(trackingNumber: string) {
  return json<FlashipAdviceCheck>(`/advice/check/?tracking_number=${encodeURIComponent(trackingNumber)}`);
}

export type FlashipAdviceQueueItem = { tracking_number: string; courier_reason: string | null; shipper_advice_submitted: boolean };
export type FlashipAdviceHistoryItem = {
  tracking_number: string;
  status: string;
  remarks: string | null;
  api_success: boolean;
  created_at: string;
};

/** Parcels the couriers are waiting on us for, and the advice already sent (newest first). */
export async function adviceQueue() {
  const [pending, history] = await Promise.all([
    json<{ results: FlashipAdviceQueueItem[] }>("/advice/pending/"),
    json<{ results: FlashipAdviceHistoryItem[] }>("/advice/history/"),
  ]);
  return { pending: pending.results ?? [], history: history.results ?? [] };
}

/** Tells the courier what to do with a parcel it couldn't deliver: try again, send it back, or hold it. */
export function submitAdvice(
  trackingNumber: string,
  advice: { status: FlashipAdvice; reason?: string; remarks?: string; address?: string; phone?: string }
) {
  return json<{ success?: boolean; message?: string }>("/advice/", {
    method: "POST",
    body: JSON.stringify({ tracking_number: trackingNumber, ...advice }),
  });
}
