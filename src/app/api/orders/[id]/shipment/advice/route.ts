import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { adviseShipment } from "@/lib/shipments";
import { shipmentError } from "@/lib/flashipResponse";

/** Re-attempt or return for a parcel the courier couldn't deliver. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (action !== "REATTEMPT" && action !== "RETURN") {
    return NextResponse.json({ error: "Choose re-attempt or return." }, { status: 400 });
  }
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : undefined);
  try {
    const message = await adviseShipment(id, {
      action,
      remarks: text(body.remarks, 250),
      address: text(body.address, 300),
      phone: text(body.phone, 20),
    });
    return NextResponse.json({ message });
  } catch (err) {
    return shipmentError(err, "Couldn't send the advice to the courier.");
  }
}
