import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { adviceQueue } from "@/lib/flaship";
import { shipmentError } from "@/lib/shipmentResponse";

/** Which parcels the couriers are waiting on us for, and the last advice sent for each parcel. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  try {
    const { pending, history } = await adviceQueue();
    const last: Record<string, { status: string; ok: boolean; at: string; remarks: string }> = {};
    for (const item of history) {
      // Newest first: the first one seen for a parcel is its latest.
      if (!last[item.tracking_number]) {
        last[item.tracking_number] = { status: item.status, ok: item.api_success, at: item.created_at, remarks: item.remarks ?? "" };
      }
    }
    return NextResponse.json({
      pending: pending.filter((item) => !item.shipper_advice_submitted).map((item) => ({ trackingNumber: item.tracking_number, reason: item.courier_reason ?? "" })),
      last,
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get the courier's advice queue.");
  }
}
