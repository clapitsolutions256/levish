import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { paymentStatus, postexStatus, shipperAdvice, trackOrder } from "@/lib/postex";
import { shipmentError } from "@/lib/shipmentResponse";

const CN = /^[A-Za-z0-9-]{6,40}$/;

/** Everything PostEx knows about one parcel (?cn=): details, history, payment and advice, plus its Levish order if it has one. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const cn = (new URL(request.url).searchParams.get("cn") ?? "").trim();
  if (!CN.test(cn)) return NextResponse.json({ error: "Enter the PostEx tracking number." }, { status: 400 });
  try {
    // Payment and advice are extras: the details still show if PostEx can't answer those.
    const [order, payment, advice, linked] = await Promise.all([
      trackOrder(cn),
      paymentStatus(cn).catch(() => null),
      shipperAdvice(cn).catch(() => []),
      getSupabase().from("orders").select("id").eq("courier_tracking", cn).maybeSingle(),
    ]);
    if (linked.error) throw linked.error;
    const number = (value: unknown) => Number(value) || 0;
    return NextResponse.json({
      trackingNumber: order.trackingNumber || cn,
      reference: order.orderRefNumber ?? "",
      status: postexStatus(order.transactionStatus),
      customer: order.customerName ?? "",
      phone: order.customerPhone ?? "",
      address: order.deliveryAddress ?? "",
      city: order.cityName ?? "",
      detail: order.orderDetail ?? "",
      notes: order.transactionNotes ?? "",
      amount: number(order.invoicePayment),
      items: number(order.items),
      packets: number(order.invoiceDivision),
      fee: number(order.transactionFee),
      tax: number(order.transactionTax),
      reversalFee: number(order.reversalFee) + number(order.reversalTax),
      weight: number((order as { actualWeight?: number }).actualWeight) || number((order as { bookingWeight?: number }).bookingWeight),
      bookedAt: order.transactionDate ?? "",
      pickedAt: order.orderPickupDate ?? "",
      deliveredAt: order.orderDeliveryDate ?? "",
      pickupAddress: (order as { pickupAddress?: string }).pickupAddress ?? "",
      history: (order.transactionStatusHistory ?? []).map((event) => ({ status: event.transactionStatusMessage, time: event.updatedAt ?? event.modifiedDatetime ?? "" })),
      payment: payment
        ? { settled: Boolean(payment.settle), settlementDate: payment.settlementDate || null, upfrontPaymentDate: payment.upfrontPaymentDate || null, reservePaymentDate: payment.reservePaymentDate || null }
        : null,
      advice: advice.map((item) => ({ remarks: item.remarks ?? "", at: item.remarksDate ?? "", by: item.username ?? "" })),
      orderId: (linked.data?.id as string | undefined) ?? null,
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get this parcel from PostEx.");
  }
}
