import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { getSupabase } from "@/lib/supabase";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { labelsPdf } from "@/lib/flaship";
import { shipmentError } from "@/lib/flashipResponse";

/** The courier's own label for the order's CN, from Flaship, as a PDF. ?paper=thermal for a label printer. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  try {
    const { data, error } = await getSupabase().from("orders").select("courier_tracking").eq("id", id).maybeSingle();
    if (error) throw error;
    const cn = data?.courier_tracking as string | null | undefined;
    if (!cn) return NextResponse.json({ error: "This order hasn't been booked with a courier yet." }, { status: 400 });
    const paper = new URL(request.url).searchParams.get("paper") === "thermal" ? "thermal" : "a4";
    const pdf = await labelsPdf([cn], paper);
    return new NextResponse(pdf, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="label-${cn}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get the courier label.");
  }
}
