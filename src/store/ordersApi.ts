import { createApi } from "@reduxjs/toolkit/query/react";
import { adminBaseQuery } from "./baseQuery";

export interface OrderItem {
  productId?: string;
  color?: string;
  name: string;
  variant: string;
  price: number;
  quantity: number;
  size?: string;
  image?: string;
}

export interface OrderNote {
  _id: string;
  text: string;
  createdAt: string;
}

export interface Order {
  _id: string;
  contact: { email: string };
  deliveryAddress: {
    firstName: string;
    lastName: string;
    address: string;
    apartment?: string;
    city: string;
    state?: string;
    postalCode?: string;
    phone: string;
  };
  orderItems: OrderItem[];
  subtotal: number;
  shipping: string;
  total: number;
  discount?: number;
  promoCode?: string;
  paymentMethod?: string;
  status: string;
  shipment?: Shipment | null;
  notes?: OrderNote[];
  createdAt: string;
  updatedAt?: string;
}

export interface Shipment {
  trackingNumber: string;
  courierCode: string;
  /** PostEx's status as PostEx writes it ("Out For Delivery"), or Flaship's code (IN_TRANSIT) for older parcels. */
  status: string;
  /** The courier's own wording of the latest status. */
  liveStatus: string;
  events: { status: string; time: string }[];
  bookedAt: string | null;
  checkedAt: string | null;
}

/** Parcels a courier is waiting on us for, and the last advice sent per parcel (by CN). */
export interface FlashipAdviceState {
  pending: { trackingNumber: string; reason: string }[];
  last: Record<string, { status: string; ok: boolean; at: string; remarks: string }>;
}

export interface FlashipOptions {
  configured: boolean;
  pickups?: { id: number; name: string; city: string; isDefault: boolean }[];
  couriers?: { code: string; name: string; services: string[] }[];
  cities?: { name: string; couriers: string[] }[];
}

export interface PostexOptions {
  configured: boolean;
  cities?: string[];
  pickupCities?: string[];
  addresses?: { code: string; address: string; city: string; contact: string; phone: string; type: string }[];
  orderTypes?: string[];
  statuses?: string[];
}

export interface PostexOrderRow {
  trackingNumber: string;
  reference: string;
  customer: string;
  phone: string;
  city: string;
  amount: number;
  status: string;
  date: string;
  fee: number;
  orderId: string | null;
}

export interface PostexParcel {
  trackingNumber: string;
  reference: string;
  status: string;
  customer: string;
  phone: string;
  address: string;
  city: string;
  detail: string;
  notes: string;
  amount: number;
  items: number;
  packets: number;
  fee: number;
  tax: number;
  reversalFee: number;
  weight: number;
  bookedAt: string;
  pickedAt: string;
  deliveredAt: string;
  pickupAddress: string;
  history: { status: string; time: string }[];
  payment: { settled: boolean; settlementDate: string | null; upfrontPaymentDate: string | null; reservePaymentDate: string | null } | null;
  advice: { remarks: string; at: string; by: string }[];
  orderId: string | null;
}

export interface PostexPaymentTotal {
  parcels: number;
  cod: number;
  /** PostEx's delivery charges and tax on these parcels. */
  charges: number;
}

export interface PostexPayments {
  /** What PostEx has paid out, after its charges. */
  received: number;
  /** The same money by payment day (yyyy-mm-dd, empty when PostEx gave no date), newest first. */
  payouts: { date: string; parcels: number; amount: number }[];
  pending: PostexPaymentTotal;
  settled: PostexPaymentTotal;
  /** Charges on returned parcels PostEx hasn't settled yet. */
  returnCharges: number;
  /** Parcels whose payment status PostEx didn't give; they are in neither total. */
  unknown: number;
}

export interface PostexPaymentState {
  settled: boolean;
  settlementDate: string | null;
  upfrontPaymentDate: string | null;
  upfrontReceipt: string | null;
  reservePaymentDate: string | null;
  reserveReceipt: string | null;
}

export interface BookShipmentInput {
  id: string;
  mode: "book" | "link";
  trackingNumber?: string;
  courierCode?: string;
  city?: string;
  codAmount?: string;
  orderDetail?: string;
  orderType?: string;
  pickupAddressCode?: string;
  items?: number;
  invoiceDivision?: number;
  notes?: string;
}

export interface OrderStats {
  totalOrders: number;
  revenue: number;
  statusCounts: Record<string, number>;
  /** Orders whose parcel the courier couldn't deliver and is waiting on us for. */
  undelivered?: number;
}

export interface Customer {
  _id: string;
  firstName: string;
  lastName: string;
  phone: string;
  city: string;
  totalOrders: number;
  totalSpent: number;
  lastOrder: string;
}

export interface CustomerDetail {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  city: string;
  state?: string;
  postalCode?: string;
  totalOrders: number;
  totalSpent: number;
  orders: Order[];
}

export interface LatestOrder {
  _id: string;
  name: string;
  city: string;
  total: number;
  createdAt: string;
}

export interface InventoryProductRow {
  id: string;
  name: string;
  image: string;
  qty: number;
  revenue: number;
  recentQty: number;
  recentRevenue: number;
  stockLeft: number | null;
}

export interface InventoryAnalytics {
  summary: {
    totalProducts: number;
    activeProducts: number;
    untrackedProducts: number;
    unitsInStock: number;
    stockValue: number;
    outOfStock: number;
    lowStock: number;
    unitsSold: number;
    unitsSoldRecent: number;
  };
  lowStockLimit: number;
  recentDays: number;
  hotSelling: InventoryProductRow[];
  slowMovers: { id: string; name: string; image: string; stock: number }[];
  outOfStock: { id: string; name: string; image: string; active: boolean }[];
  lowStock: { id: string; name: string; image: string; color: string; size: string; stock: number }[];
  byType: { name: string; sold: number; revenue: number; inStock: number }[];
}

export interface AnalyticsData {
  daily: { _id: string; revenue: number; orders: number }[];
  topProducts: { _id: string; totalQty: number; totalRevenue: number }[];
  topCities: { _id: string; orders: number; revenue: number }[];
}

export const ordersApi = createApi({
  reducerPath: "ordersApi",
  baseQuery: adminBaseQuery,
  tagTypes: ["Order", "Stats", "Customer", "Analytics", "Advice", "PostexOptions", "PostexOrders"],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  keepUnusedDataFor: 120,
  endpoints: (builder) => ({
    getOrders: builder.query<Order[], { status?: string; search?: string }>({
      query: ({ status, search } = {}) => {
        const params = new URLSearchParams();
        if (status && status !== "all") params.set("status", status);
        if (search) params.set("search", search);
        return `/orders?${params.toString()}`;
      },
      providesTags: ["Order"],
    }),
    getOrder: builder.query<Order, string>({
      query: (id) => `/orders/${id}`,
      providesTags: (_result, _err, id) => [{ type: "Order", id }],
    }),
    /** The same customer's other orders (same phone, or email), newest first. */
    getOrderHistory: builder.query<Order[], string>({
      query: (id) => `/orders/${id}/history`,
      providesTags: ["Order"],
    }),
    getLatestOrders: builder.query<LatestOrder[], void>({
      query: () => "/orders/latest",
    }),
    getStats: builder.query<OrderStats, void>({
      query: () => "/orders/stats",
      providesTags: ["Stats"],
    }),
    updateOrderStatus: builder.mutation<
      { message: string; status: string },
      { id: string; status: string }
    >({
      query: ({ id, status }) => ({
        url: `/orders/${id}/status`,
        method: "PATCH",
        body: { status },
      }),
      invalidatesTags: ["Order", "Stats"],
    }),
    deleteOrder: builder.mutation<{ message: string }, string>({
      query: (id) => ({
        url: `/orders/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Order", "Stats", "Customer", "Analytics"],
    }),
    editOrder: builder.mutation<{ message: string }, { id: string; expectedUpdatedAt: string; items: { productId?: string; originalIndex?: number; color: string; size: string; quantity: number }[] }>({
      query: ({ id, ...body }) => ({ url: `/orders/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Order", "Stats", "Customer", "Analytics"],
    }),
    editOrderAddress: builder.mutation<{ message: string }, { id: string; expectedUpdatedAt: string; deliveryAddress: Order["deliveryAddress"] }>({
      query: ({ id, ...body }) => ({ url: `/orders/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Order", "Customer"],
    }),

    addOrderNote: builder.mutation<
      { message: string; note: OrderNote },
      { id: string; note: string }
    >({
      query: ({ id, note }) => ({
        url: `/orders/${id}/notes`,
        method: "POST",
        body: { note },
      }),
      invalidatesTags: (_res, _err, { id }) => [{ type: "Order", id }],
    }),
    deleteOrderNote: builder.mutation<
      { message: string },
      { orderId: string; noteId: string }
    >({
      query: ({ orderId, noteId }) => ({
        url: `/orders/${orderId}/notes/${noteId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_res, _err, { orderId }) => [
        { type: "Order", id: orderId },
      ],
    }),

    bulkUpdateStatus: builder.mutation<
      { message: string; modifiedCount: number },
      { orderIds: string[]; status: string }
    >({
      query: (body) => ({
        url: "/orders/bulk-status",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Order", "Stats"],
    }),

    getFlashipOptions: builder.query<FlashipOptions, void>({
      query: () => "/flaship/options",
      keepUnusedDataFor: 3600,
    }),
    getPostexOptions: builder.query<PostexOptions, void>({
      query: () => "/postex/options",
      providesTags: ["PostexOptions"],
      keepUnusedDataFor: 3600,
    }),
    addPostexAddress: builder.mutation<
      { message: string },
      { address: string; addressTypeId: 1 | 2; cityName: string; contactPersonName: string; phone1: string; phone2?: string; phone3?: string; wareHouseManagerName?: string }
    >({
      query: (body) => ({ url: "/postex/addresses", method: "POST", body }),
      invalidatesTags: ["PostexOptions"],
    }),
    getPostexOrders: builder.query<{ orders: PostexOrderRow[] }, { from: string; to: string; status?: string; unbooked?: boolean }>({
      query: ({ from, to, status, unbooked }) => {
        const params = new URLSearchParams({ from, to });
        if (status) params.set("status", status);
        if (unbooked) params.set("unbooked", "1");
        return `/postex/orders?${params}`;
      },
      providesTags: ["PostexOrders"],
    }),
    getPostexPayments: builder.query<PostexPayments, void>({
      query: () => "/postex/payments",
      providesTags: ["PostexOrders"],
    }),
    getPostexParcel: builder.query<PostexParcel, string>({
      query: (cn) => `/postex/parcel?cn=${encodeURIComponent(cn)}`,
      providesTags: ["Advice"],
    }),
    postexAdvice: builder.mutation<{ message: string }, { trackingNumber: string; action: "REATTEMPT" | "RETURN"; remarks?: string }>({
      query: (body) => ({ url: "/postex/advice", method: "POST", body }),
      invalidatesTags: ["Advice", "Order", "PostexOrders"],
    }),
    cancelPostex: builder.mutation<{ results: { trackingNumber: string; ok: boolean; error?: string }[] }, string[]>({
      query: (trackingNumbers) => ({ url: "/postex/cancel", method: "POST", body: { trackingNumbers } }),
      invalidatesTags: ["Advice", "Order", "Stats", "PostexOrders"],
    }),
    trackPostex: builder.mutation<{ results: { trackingNumber: string; status: string; customer: string; city: string; amount: number; latest: string }[] }, string[]>({
      query: (trackingNumbers) => ({ url: "/postex/track", method: "POST", body: { trackingNumbers } }),
    }),
    getShipmentPayment: builder.query<PostexPaymentState, string>({
      query: (id) => `/orders/${id}/shipment/payment`,
    }),
    getShipmentAdvice: builder.query<{ advice: { remarks: string; at: string; by: string }[] }, string>({
      query: (id) => `/orders/${id}/shipment/advice`,
      providesTags: ["Advice"],
    }),
    bookShipment: builder.mutation<{ message: string; trackingNumber: string }, BookShipmentInput>({
      query: ({ id, ...body }) => ({ url: `/orders/${id}/shipment`, method: "POST", body }),
      invalidatesTags: ["Order", "Stats", "PostexOrders"],
    }),
    refreshShipment: builder.mutation<{ message: string }, string>({
      query: (id) => ({ url: `/orders/${id}/shipment/refresh`, method: "POST" }),
      invalidatesTags: ["Order", "Stats"],
    }),
    getFlashipAdvice: builder.query<FlashipAdviceState, void>({
      query: () => "/flaship/advice",
      providesTags: ["Advice"],
    }),
    adviseShipment: builder.mutation<{ message: string }, { id: string; action: "REATTEMPT" | "RETURN"; remarks?: string; address?: string; phone?: string }>({
      query: ({ id, ...body }) => ({ url: `/orders/${id}/shipment/advice`, method: "POST", body }),
      invalidatesTags: ["Order", "Stats", "Advice"],
    }),
    removeShipment: builder.mutation<{ message: string }, { id: string; cancel: boolean }>({
      query: ({ id, cancel }) => ({ url: `/orders/${id}/shipment${cancel ? "?cancel=1" : ""}`, method: "DELETE" }),
      invalidatesTags: ["Order", "PostexOrders"],
    }),

    getCustomers: builder.query<Customer[], { search?: string }>({
      query: ({ search } = {}) => {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        return `/customers?${params.toString()}`;
      },
      providesTags: ["Customer"],
    }),
    getCustomer: builder.query<CustomerDetail, string>({
      query: (email) => `/customers/${encodeURIComponent(email)}`,
      providesTags: ["Customer"],
    }),

    getAnalytics: builder.query<AnalyticsData, void>({
      query: () => "/analytics/revenue",
      providesTags: ["Analytics"],
    }),
    getInventoryAnalytics: builder.query<InventoryAnalytics, void>({
      query: () => "/analytics/inventory",
      providesTags: ["Analytics"],
    }),
    exportOrders: builder.query<string, { status?: string }>({
      query: ({ status } = {}) => ({
        url: `/orders/export${status && status !== "all" ? `?status=${encodeURIComponent(status)}` : ""}`,
        responseHandler: "text",
      }),
    }),
  }),
});

export const {
  useGetOrdersQuery,
  useGetOrderQuery,
  useGetOrderHistoryQuery,
  useEditOrderMutation,
  useEditOrderAddressMutation,
  useGetStatsQuery,
  useGetLatestOrdersQuery,
  useUpdateOrderStatusMutation,
  useDeleteOrderMutation,
  useAddOrderNoteMutation,
  useDeleteOrderNoteMutation,
  useBulkUpdateStatusMutation,
  useGetFlashipOptionsQuery,
  useGetPostexOptionsQuery,
  useAddPostexAddressMutation,
  useGetPostexOrdersQuery,
  useTrackPostexMutation,
  useGetPostexPaymentsQuery,
  useGetPostexParcelQuery,
  usePostexAdviceMutation,
  useCancelPostexMutation,
  useGetShipmentPaymentQuery,
  useGetShipmentAdviceQuery,
  useBookShipmentMutation,
  useRefreshShipmentMutation,
  useRemoveShipmentMutation,
  useAdviseShipmentMutation,
  useGetFlashipAdviceQuery,
  useGetCustomersQuery,
  useGetCustomerQuery,
  useGetAnalyticsQuery,
  useGetInventoryAnalyticsQuery,
  useLazyExportOrdersQuery,
} = ordersApi;
