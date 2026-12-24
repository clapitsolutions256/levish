import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { postexStatus, trackOrder, trackOrders } from "@/lib/postex";
import { shipmentError } from "@/lib/shipmentResponse";

/** Tracks several PostEx CNs at once ({ trackingNumbers }), in bulk, or one by one if the bulk call fails. */
export async function POST(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const body = await request.json().catch(() => ({}));
  const cns: string[] = (Array.isArray(body.trackingNumbers) ? body.trackingNumbers : []).map((cn: unknown) => String(cn).trim()).filter(Boolean).slice(0, 50);
  if (!cns.length) return NextResponse.json({ error: "Enter at least one CN." }, { status: 400 });
  try {
    let rows;
    try {
      rows = await trackOrders(cns);
    } catch {
      rows = (await Promise.allSettled(cns.map((cn) => trackOrder(cn)))).flatMap((result) => (result.status === "fulfilled" && result.value ? [result.value] : []));
    }
    return NextResponse.json({
      results: rows.map((row) => ({
        trackingNumber: row.trackingNumber,
        status: postexStatus(row.transactionStatus),
        customer: row.customerName ?? "",
        city: row.cityName ?? "",
        amount: Number(row.invoicePayment) || 0,
        latest: row.transactionStatusHistory?.at(-1)?.transactionStatusMessage ?? "",
      })),
    });
  } catch (err) {
    return shipmentError(err, "Couldn't track the parcels.");
  }
}
