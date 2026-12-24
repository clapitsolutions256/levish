import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { saveShipperAdvice } from "@/lib/postex";
import { adviseShipment } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

/**
 * Retry or return for a PostEx parcel by its CN ({ trackingNumber, action, remarks }). A parcel on a Levish order
 * goes through the order (so the order gets a note); one booked only on PostEx's portal goes straight to PostEx.
 */
export async function POST(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const body = await request.json().catch(() => ({}));
  const cn = String(body.trackingNumber ?? "").trim();
  const action = body.action;
  if (!/^[A-Za-z0-9-]{6,40}$/.test(cn)) return NextResponse.json({ error: "Enter the PostEx tracking number." }, { status: 400 });
  if (action !== "REATTEMPT" && action !== "RETURN") return NextResponse.json({ error: "Choose retry or return." }, { status: 400 });
  const remarks = typeof body.remarks === "string" ? body.remarks.trim().slice(0, 450) : "";
  try {
    const { data, error } = await getSupabase().from("orders").select("id, courier_code").eq("courier_tracking", cn).maybeSingle();
    if (error) throw error;
    if (data?.id && data.courier_code === "postex") {
      return NextResponse.json({ message: await adviseShipment(data.id as string, { action, remarks }) });
    }
    await saveShipperAdvice(cn, action === "RETURN" ? 1 : 2, remarks || (action === "REATTEMPT" ? "Please try delivering again" : "Please return to shipper"));
    return NextResponse.json({ message: action === "REATTEMPT" ? "Re-attempt sent to PostEx." : "Return sent to PostEx." });
  } catch (err) {
    return shipmentError(err, "Couldn't send it to PostEx.");
  }
}
