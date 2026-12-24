import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { getSupabase } from "@/lib/supabase";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { labelsPdf } from "@/lib/flaship";
import { airwayBills } from "@/lib/postex";
import { POSTEX } from "@/lib/shipments";
import { pdfResponse, shipmentError } from "@/lib/shipmentResponse";

/** The courier's own label for the order's CN as a PDF: PostEx's airway bill, or Flaship's label for older parcels (?paper=thermal for a label printer). */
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
    const cn = data?.courier_tracking as string | null | undefined;
    if (!cn) return NextResponse.json({ error: "This order hasn't been booked with a courier yet." }, { status: 400 });
    if (data?.courier_code === POSTEX) return pdfResponse(await airwayBills([cn]), `airway-bill-${cn}.pdf`);
    const paper = new URL(request.url).searchParams.get("paper") === "thermal" ? "thermal" : "a4";
    return pdfResponse(await labelsPdf([cn], paper), `label-${cn}.pdf`);
  } catch (err) {
    return shipmentError(err, "Couldn't get the courier label.");
  }
}
