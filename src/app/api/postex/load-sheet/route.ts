import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { loadSheet } from "@/lib/postex";
import { pdfResponse, shipmentError } from "@/lib/shipmentResponse";

/** PostEx's load sheet for these CNs ({ trackingNumbers, pickupAddress? }): it books them for pickup, and the rider signs it. */
export async function POST(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const body = await request.json().catch(() => ({}));
  const cns = (Array.isArray(body.trackingNumbers) ? body.trackingNumbers : []).map((cn: unknown) => String(cn).trim()).filter(Boolean);
  if (!cns.length) return NextResponse.json({ error: "Choose at least one parcel." }, { status: 400 });
  try {
    const pickup = typeof body.pickupAddress === "string" && body.pickupAddress.trim() ? body.pickupAddress.trim() : undefined;
    return pdfResponse(await loadSheet(cns, pickup), `postex-load-sheet-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch (err) {
    return shipmentError(err, "Couldn't make the load sheet.");
  }
}
