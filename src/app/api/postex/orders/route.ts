import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { POSTEX_STATUS_IDS, listOrders, postexStatus, unbookedOrders, type PostexOrder } from "@/lib/postex";
import { shipmentError } from "@/lib/shipmentResponse";

const isDate = (value: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));

/**
 * Orders at PostEx created between ?from= and ?to= (yyyy-mm-dd), optionally one ?status= in PostEx's words,
 * or ?unbooked=1 for the ones still waiting for a load sheet. Each row says which Levish order it is.
 */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isDate(from) || !isDate(to)) return NextResponse.json({ error: "Choose the dates." }, { status: 400 });
  const status = params.get("status") ?? "";
  try {
    const rows: PostexOrder[] =
      params.get("unbooked") === "1" ? await unbookedOrders(from!, to!) : await listOrders(from!, to!, status ? (POSTEX_STATUS_IDS[postexStatus(status)] ?? 0) : 0);

    // Match each CN to its order here, so the admin can open it.
    const cns = rows.map((row) => row.trackingNumber).filter(Boolean);
    const linked = new Map<string, string>();
    for (let i = 0; i < cns.length; i += 200) {
      const { data, error } = await getSupabase().from("orders").select("id, courier_tracking").in("courier_tracking", cns.slice(i, i + 200));
      if (error) throw error;
      for (const row of data ?? []) linked.set(row.courier_tracking as string, row.id as string);
    }

    return NextResponse.json({
      orders: rows.map((row) => ({
        trackingNumber: row.trackingNumber,
        reference: row.orderRefNumber ?? "",
        customer: row.customerName ?? "",
        phone: row.customerPhone ?? "",
        city: row.cityName ?? "",
        amount: Number(row.invoicePayment) || 0,
        status: postexStatus(row.transactionStatus),
        date: row.transactionDate ?? "",
        fee: (Number(row.transactionFee) || 0) + (Number(row.transactionTax) || 0),
        orderId: linked.get(row.trackingNumber) ?? null,
      })),
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get the orders from PostEx.");
  }
}
