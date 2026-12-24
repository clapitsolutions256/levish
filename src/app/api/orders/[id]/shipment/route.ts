import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { POSTEX, bookShipment, removeShipment, saveTrackingNumber } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

type Params = { params: Promise<{ id: string }> };

const text = (value: unknown) => String(value ?? "").trim();

/** Books the order with PostEx ({ mode: "book", ... }) or attaches a CN booked elsewhere ({ mode: "link", trackingNumber }). */
export async function POST(request: Request, { params }: Params) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const body = await request.json().catch(() => ({}));

  try {
    if (body.mode === "link") {
      const cn = text(body.trackingNumber);
      if (!/^[A-Za-z0-9-]{6,40}$/.test(cn)) return NextResponse.json({ error: "Enter the tracking number (CN) as PostEx shows it." }, { status: 400 });
      await saveTrackingNumber(id, cn, text(body.courierCode) || POSTEX);
      return NextResponse.json({ message: `CN ${cn} added to the order.`, trackingNumber: cn });
    }

    const form = {
      city: text(body.city),
      codAmount: text(body.codAmount),
      orderDetail: text(body.orderDetail),
      orderType: text(body.orderType) || "Normal",
      pickupAddressCode: text(body.pickupAddressCode),
      items: Math.floor(Number(body.items) || 0),
      invoiceDivision: Math.floor(Number(body.invoiceDivision) || 1),
      notes: text(body.notes),
    };
    const missing = [
      !form.city && "city",
      !(Number(form.codAmount) >= 0 && form.codAmount !== "") && "COD amount",
      !form.orderDetail && "order detail",
    ].filter(Boolean);
    if (missing.length) return NextResponse.json({ error: `Fill in: ${missing.join(", ")}.` }, { status: 400 });

    const cn = await bookShipment(id, form);
    return NextResponse.json({ message: `Booked with PostEx. CN ${cn}.`, trackingNumber: cn });
  } catch (err) {
    return shipmentError(err, "Couldn't book the parcel.");
  }
}

/** Takes the CN off the order; with ?cancel=1 the booking is cancelled with its courier first. */
export async function DELETE(request: Request, { params }: Params) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
  const cancel = new URL(request.url).searchParams.get("cancel") === "1";
  try {
    const cn = await removeShipment(id, cancel);
    if (!cn) return NextResponse.json({ error: "This order has no courier booking." }, { status: 404 });
    return NextResponse.json({ message: cancel ? `Booking ${cn} cancelled with the courier.` : `CN ${cn} removed from the order.` });
  } catch (err) {
    return shipmentError(err, "Couldn't remove the booking.");
  }
}
