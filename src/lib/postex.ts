// PostEx (api.postex.pk) books, tracks and settles Levish's COD parcels. Every call sends the merchant's
// token in a `token` header; it lives in POSTEX_API_TOKEN on the server only. The endpoints follow
// PostEx's "Merchant API Integration Guide" v4.1.9; the section numbers below are the guide's.

const BASE = "https://api.postex.pk/services/integration/api/order";

export class PostexError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

export function postexConfigured() {
  return Boolean(process.env.POSTEX_API_TOKEN?.trim());
}

/** PostEx's statuses, exactly as its portal shows them (3.15). The admin shows these words as they are. */
export const POSTEX_STATUSES = [
  "Unbooked",
  "Booked",
  "Picked By PostEx",
  "En-Route to PostEx warehouse",
  "PostEx WareHouse",
  "Out For Delivery",
  "Attempted",
  "Delivery Under Review",
  "Transferred",
  "In Stock",
  "Delivery En-Route",
  "Delivered",
  "Out For Return",
  "Returned",
  "Un-Assigned By Me",
  "Expired",
] as const;

/** The status ids List Orders filters by (3.16); 0 lists every order. */
export const POSTEX_STATUS_IDS: Record<string, number> = {
  Unbooked: 1,
  Booked: 2,
  "PostEx WareHouse": 3,
  "Out For Delivery": 4,
  Delivered: 5,
  Returned: 6,
  "Un-Assigned By Me": 7,
  Expired: 8,
  "Delivery Under Review": 9,
  "Picked By PostEx": 15,
  "Out For Return": 16,
  Attempted: 17,
  "En-Route to PostEx warehouse": 18,
};

const statusKey = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
const KNOWN = new Map(POSTEX_STATUSES.map((status) => [statusKey(status), status]));

/** A status in PostEx's own spelling ("UnBooked" → "Unbooked"); unknown wording is kept as it came. */
export function postexStatus(value?: string | null) {
  const text = String(value ?? "").trim();
  return KNOWN.get(statusKey(text)) ?? text;
}

type Envelope<T> = { statusCode?: string | number; statusMessage?: string; dist?: T; message?: string; error?: string };

async function request(path: string, init: RequestInit & { base?: string } = {}) {
  const token = process.env.POSTEX_API_TOKEN?.trim();
  if (!token) throw new PostexError("PostEx isn't connected yet: POSTEX_API_TOKEN is not set on the server.", 503);
  const { base = BASE, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...rest,
      headers: { token, Accept: "application/json", ...(rest.body ? { "Content-Type": "application/json" } : {}), ...rest.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    throw new PostexError(`Couldn't reach PostEx (${err instanceof Error ? err.message : "network error"}).`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new PostexError("PostEx refused the token. Check POSTEX_API_TOKEN against the token in PostEx's merchant portal.", 502);
  }
  return response;
}

/** Calls PostEx and returns `dist`. PostEx can answer HTTP 200 with statusCode 400 inside, so both are checked. */
async function call<T>(path: string, init: RequestInit & { base?: string } = {}): Promise<T> {
  const response = await request(path, init);
  const body = (await response.json().catch(() => null)) as Envelope<T> | null;
  const code = Number(body?.statusCode ?? response.status);
  if (!response.ok || (Number.isFinite(code) && code >= 400)) {
    const message = body?.statusMessage || body?.message || body?.error || `PostEx answered ${response.status}.`;
    if (!body) console.warn("PostEx error with no body:", path, response.status);
    throw new PostexError(message, response.status === 404 || code === 404 ? 404 : response.status >= 500 ? 502 : 400);
  }
  return (body?.dist ?? (body as unknown)) as T;
}

/** For the PDFs (load sheet, airway bills): bytes when PostEx sends a PDF, its message when it doesn't. */
async function pdf(path: string, init: RequestInit = {}) {
  const response = await request(path, { ...init, headers: { Accept: "application/pdf, application/json", ...init.headers } });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || type.includes("json")) {
    const body = (await response.json().catch(() => null)) as Envelope<unknown> | null;
    throw new PostexError(body?.statusMessage || body?.message || `PostEx couldn't make the PDF (${response.status}).`, 400);
  }
  return response.arrayBuffer();
}

// 3.1 Operational cities ---------------------------------------------------------------------------

export type PostexCity = { operationalCityName: string; countryName?: string; isPickupCity?: boolean | string; isDeliveryCity?: boolean | string };

const yes = (value: unknown) => value === true || String(value).toLowerCase() === "true";

export async function operationalCities(type?: "Pickup" | "Delivery") {
  const query = type ? `?operationalCityType=${type}` : "";
  const cities = await call<PostexCity[]>(`/v2/get-operational-city${query}`);
  return (cities ?? []).map((city) => ({
    name: city.operationalCityName,
    pickup: yes(city.isPickupCity),
    delivery: yes(city.isDeliveryCity),
  }));
}

// 3.2 / 3.3 Pickup addresses -----------------------------------------------------------------------

export type PostexAddress = {
  addressCode: string;
  address: string;
  cityName: string;
  contactPersonName: string;
  phone1: string;
  phone2?: string;
  addressType?: string;
};

export async function pickupAddresses(cityName?: string) {
  const query = cityName ? `?cityName=${encodeURIComponent(cityName)}` : "";
  return (await call<PostexAddress[]>(`/v1/get-merchant-address${query}`)) ?? [];
}

export type NewPostexAddress = {
  address: string;
  /** 1 = return address, 2 = pickup address. */
  addressTypeId: 1 | 2;
  cityName: string;
  contactPersonName: string;
  phone1: string;
  phone2: string;
  phone3?: string;
  wareHouseManagerName?: string;
};

export function createPickupAddress(input: NewPostexAddress) {
  return call<unknown>("/v2/create-merchant-address", { method: "POST", body: JSON.stringify(input) });
}

// 3.4 Order types ----------------------------------------------------------------------------------

export async function orderTypes() {
  const types = await call<string[]>("/v1/get-order-types");
  return Array.isArray(types) && types.length ? types : ["Normal", "Reversed", "Replacement"];
}

// 3.5 Create order ---------------------------------------------------------------------------------

export type PostexOrderInput = {
  orderRefNumber: string;
  invoicePayment: string;
  orderDetail?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  transactionNotes?: string;
  cityName: string;
  invoiceDivision: number;
  items: number;
  pickupAddressCode?: string;
  storeAddressCode?: string;
  orderType: string;
};

export type PostexCreated = { trackingNumber: string; orderStatus?: string; orderDate?: string };

export function createOrder(input: PostexOrderInput) {
  return call<PostexCreated>("/v3/create-order", { method: "POST", body: JSON.stringify(input) });
}

// 3.6 / 3.8 / 3.9 / 3.16 Orders and tracking -------------------------------------------------------

export type PostexHistory = { transactionStatusMessage: string; transactionStatusMessageCode?: string; modifiedDatetime?: string; updatedAt?: string };

export type PostexOrder = {
  trackingNumber: string;
  orderRefNumber?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  cityName?: string;
  invoicePayment?: number;
  orderDetail?: string;
  transactionStatus?: string;
  transactionDate?: string;
  orderPickupDate?: string;
  orderDeliveryDate?: string;
  transactionFee?: number;
  transactionTax?: number;
  reversalFee?: number;
  reversalTax?: number;
  upfrontPayment?: number;
  reservePayment?: number;
  balancePayment?: number;
  merchantName?: string;
  transactionNotes?: string;
  items?: number;
  invoiceDivision?: number;
  transactionStatusHistory?: PostexHistory[];
};

export function trackOrder(trackingNumber: string) {
  return call<PostexOrder>(`/v1/track-order/${encodeURIComponent(trackingNumber)}`);
}

/** Several CNs in one call (3.9). The guide shows a body on a GET, which browsers and fetch can't send, so the CNs go in the query. */
export async function trackOrders(trackingNumbers: string[]) {
  const query = new URLSearchParams({ TrackingNumbers: trackingNumbers.join(",") });
  const rows = await call<{ trackingNumber: string; trackingResponse?: PostexOrder; message?: string }[]>(`/v1/track-bulk-order?${query}`);
  return (rows ?? []).filter((row) => row.trackingResponse).map((row) => ({ ...row.trackingResponse!, trackingNumber: row.trackingResponse!.trackingNumber || row.trackingNumber }));
}

export async function unbookedOrders(startDate: string, endDate: string, cityName?: string) {
  const query = new URLSearchParams({ startDate, endDate, ...(cityName ? { cityName } : {}) });
  return (await call<PostexOrder[]>(`/v2/get-unbooked-orders?${query}`)) ?? [];
}

/** Orders at PostEx created between two dates (yyyy-mm-dd), all of them or only one status. */
export async function listOrders(fromDate: string, toDate: string, orderStatusID = 0) {
  // The live API names these orderStatusId, startDate and endDate (the guide says orderStatusID, fromDate, toDate).
  const query = new URLSearchParams({ orderStatusId: String(orderStatusID), startDate: fromDate, endDate: toDate });
  const rows = await call<({ trackingResponse?: PostexOrder } & PostexOrder)[]>(`/v1/get-all-order?${query}`);
  return (rows ?? []).map((row) => (row.trackingResponse ? { ...row.trackingResponse, trackingNumber: row.trackingResponse.trackingNumber || row.trackingNumber } : row));
}

// 3.15 Order statuses ------------------------------------------------------------------------------

export async function orderStatuses() {
  const statuses = await call<string[]>("/v1/get-order-status");
  // The live list has placeholders in two names ("En-Route to {14} warehouse"); {14} is PostEx.
  return Array.isArray(statuses) && statuses.length ? statuses.map((status) => postexStatus(status.replace(/\{\d+\}/g, "PostEx"))) : [...POSTEX_STATUSES];
}

// 3.7 Load sheet, 3.10 airway bills ----------------------------------------------------------------

/** The pickup sheet the PostEx rider signs; booking the parcels on it for pickup. */
export function loadSheet(trackingNumbers: string[], pickupAddress?: string) {
  return pdf("/v2/generate-load-sheet", { method: "POST", body: JSON.stringify({ trackingNumbers, ...(pickupAddress ? { pickupAddress } : {}) }) });
}

/** Airway bills to stick on the parcels; PostEx makes at most 10 per PDF. */
export function airwayBills(trackingNumbers: string[]) {
  if (trackingNumbers.length > 10) throw new PostexError("PostEx prints at most 10 airway bills at a time.", 400);
  return pdf(`/v1/get-invoice?trackingNumbers=${trackingNumbers.map(encodeURIComponent).join(",")}`);
}

// 3.11 / 3.12 Shipper advice -----------------------------------------------------------------------

// The guide spells these two with "service" (no s), which answers 404; "services" works. The guide's spelling stays as a fallback.
const ADVICE_BASES = [BASE, "https://api.postex.pk/service/integration/api/order"];

async function adviceCall<T>(path: string, init: RequestInit = {}) {
  let last: unknown;
  for (const base of ADVICE_BASES) {
    try {
      return await call<T>(path, { ...init, base });
    } catch (err) {
      last = err;
      if (!(err instanceof PostexError) || err.status !== 404) throw err;
    }
  }
  throw last;
}

/** 1 asks PostEx to return the parcel, 2 to try delivering it again. */
export function saveShipperAdvice(trackingNumber: string, statusId: 1 | 2, remarks: string) {
  return adviceCall<unknown>("/v2/save-shipper-advice", { method: "PUT", body: JSON.stringify({ trackingNumber, statusId, remarks }) });
}

/** One remark on a parcel: the courier's ("CNA", "REFUSED TO RECEIVE", by the delivering courier's name) or ours (by LEVISH). */
export type PostexAdvice = { remarks: string; remarksDate: string; username?: string };

export async function shipperAdvice(trackingNumber: string) {
  // The live API sends a flat list of remarks; the guide shows them nested under trackingResponse. Both are read.
  const rows = await adviceCall<(PostexAdvice & { trackingResponse?: PostexAdvice[] })[]>(`/v1/get-shipper-advice/${encodeURIComponent(trackingNumber)}`);
  return (Array.isArray(rows) ? rows : []).flatMap((row) => (row.trackingResponse ? row.trackingResponse : row.remarks !== undefined ? [row] : []));
}

// 3.13 Cancel, 3.14 payment ------------------------------------------------------------------------

export function cancelOrder(trackingNumber: string) {
  return call<unknown>("/v1/cancel-order", { method: "PUT", body: JSON.stringify({ trackingNumber }) });
}

export type PostexPayment = {
  orderRefNumber?: string;
  trackingNumber: string;
  settle: boolean;
  settlementDate?: string;
  upfrontPaymentDate?: string;
  cprNumber_1?: string;
  reservePaymentDate?: string;
  cprNumber_2?: string;
};

export function paymentStatus(trackingNumber: string) {
  return call<PostexPayment>(`/v1/payment-status/${encodeURIComponent(trackingNumber)}`);
}
