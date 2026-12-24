import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { getSupabase } from "@/lib/supabase";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { paymentStatus } from "@/lib/postex";
import { POSTEX } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

/** Whether PostEx has paid out the parcel's COD yet, and when (PostEx parcels only). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  try {
    const { data, error } = await getSupabase().from("orders").select("courier_tracking, courier_code").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data?.courier_tracking || data.courier_code !== POSTEX) return NextResponse.json({ error: "Only PostEx parcels have a payment status." }, { status: 400 });
    const payment = await paymentStatus(data.courier_tracking);
    return NextResponse.json({
      settled: Boolean(payment?.settle),
      settlementDate: payment?.settlementDate || null,
      upfrontPaymentDate: payment?.upfrontPaymentDate || null,
      upfrontReceipt: payment?.cprNumber_1 || null,
      reservePaymentDate: payment?.reservePaymentDate || null,
      reserveReceipt: payment?.cprNumber_2 || null,
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get the payment status from PostEx.");
  }
}
