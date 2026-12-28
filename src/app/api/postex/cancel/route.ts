import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { cancelOrder } from "@/lib/postex";
import { removeShipment } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

const CN = /^[A-Za-z0-9-]{6,40}$/;

/**
 * Cancels PostEx parcels by CN ({ trackingNumbers }). PostEx only cancels a parcel before pickup (Unbooked or Booked).
 * A parcel on a Levish order goes through the order, so the CN comes off it too; one made only on PostEx's portal goes
 * straight to PostEx. Each CN is answered on its own, so one refusal doesn't stop the rest.
 */
export async function POST(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const body = await request.json().catch(() => ({}));
  const list: unknown[] = Array.isArray(body.trackingNumbers) ? body.trackingNumbers : [];
  const cns = [...new Set(list.map((value) => String(value ?? "").trim()))];
  if (!cns.length || cns.length > 50 || !cns.every((cn) => CN.test(cn))) {
    return NextResponse.json({ error: "Choose the PostEx parcels to cancel (up to 50)." }, { status: 400 });
  }
  try {
    const { data, error } = await getSupabase().from("orders").select("id, courier_tracking, courier_code").in("courier_tracking", cns);
    if (error) throw error;
    const orderOf = new Map((data ?? []).filter((row) => row.courier_code === "postex").map((row) => [row.courier_tracking as string, row.id as string]));

    const results: { trackingNumber: string; ok: boolean; error?: string }[] = [];
    for (const cn of cns) {
      try {
        const orderId = orderOf.get(cn);
        if (orderId) await removeShipment(orderId, true);
        else await cancelOrder(cn);
        results.push({ trackingNumber: cn, ok: true });
      } catch (err) {
        results.push({ trackingNumber: cn, ok: false, error: err instanceof Error ? err.message : "PostEx refused." });
      }
    }
    return NextResponse.json({ results });
  } catch (err) {
    return shipmentError(err, "Couldn't cancel at PostEx.");
  }
}
