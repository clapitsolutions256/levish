import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { refreshShipment } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

/** Checks the order's parcel with its courier now, instead of waiting for the next sync. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  try {
    const moved = await refreshShipment(id);
    return NextResponse.json({ message: moved ? `Tracking updated. Order is now ${moved}.` : "Tracking updated." });
  } catch (err) {
    return shipmentError(err, "Couldn't check the tracking.");
  }
}
