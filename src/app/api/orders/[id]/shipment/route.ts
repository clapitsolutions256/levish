import { NextResponse } from "next/server";
import { isUuid } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { bookShipment, removeShipment, saveTrackingNumber } from "@/lib/shipments";
import { shipmentError } from "@/lib/flashipResponse";

type Params = { params: Promise<{ id: string }> };

const text = (value: unknown) => String(value ?? "").trim();

/** Books the order with Flaship ({ mode: "book", ... }) or attaches a CN booked elsewhere ({ mode: "link", trackingNumber }). */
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
      if (!/^[A-Za-z0-9-]{6,40}$/.test(cn)) return NextResponse.json({ error: "Enter the tracking number (CN) as Flaship shows it." }, { status: 400 });
      await saveTrackingNumber(id, cn, text(body.courierCode) || null);
      return NextResponse.json({ message: `CN ${cn} added to the order.`, trackingNumber: cn });
    }

    const form = {
      pickupId: Number(body.pickupId),
      courierCode: text(body.courierCode),
      serviceType: text(body.serviceType),
      city: text(body.city),
      weight: text(body.weight),
      codAmount: text(body.codAmount),
      productName: text(body.productName),
      instructions: text(body.instructions),
    };
    const missing = [
      !form.pickupId && "pickup address",
      !form.courierCode && "courier",
      !form.serviceType && "service",
      !form.city && "city",
      !(Number(form.weight) > 0) && "weight",
      !(Number(form.codAmount) >= 0 && form.codAmount !== "") && "COD amount",
      !form.productName && "product description",
    ].filter(Boolean);
    if (missing.length) return NextResponse.json({ error: `Fill in: ${missing.join(", ")}.` }, { status: 400 });

    const cn = await bookShipment(id, form);
    return NextResponse.json({ message: `Booked. CN ${cn}.`, trackingNumber: cn });
  } catch (err) {
    return shipmentError(err, "Couldn't book the parcel.");
  }
}

/** Takes the CN off the order; with ?cancel=1 the booking is cancelled at Flaship first. */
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
    return NextResponse.json({ message: cancel ? `Booking ${cn} cancelled at Flaship.` : `CN ${cn} removed from the order.` });
  } catch (err) {
    return shipmentError(err, "Couldn't remove the booking.");
  }
}
