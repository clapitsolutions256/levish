import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { listOrders, paymentStatus, postexStatus, type PostexOrder, type PostexPayment } from "@/lib/postex";
import { shipmentError } from "@/lib/shipmentResponse";

// Levish's first PostEx parcels are from December 2026, so listing from here covers all of them.
const FIRST_DAY = Date.UTC(2026, 11, 1);
const DAY = 86400 * 1000;
/** Orders are listed in windows of this many days, to keep each PostEx answer small. */
const WINDOW_DAYS = 180;
/** PostEx gives the payment status one parcel at a time; this many are asked for at once. */
const AT_ONCE = 5;

// A settled parcel stays settled, so it's only asked about once per server start.
const settledPayments = new Map<string, PostexPayment>();

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const number = (value: unknown) => Number(value) || 0;

async function everyOrder() {
  const today = Date.now() + 5 * 3600 * 1000; // Pakistan time
  const orders = new Map<string, PostexOrder>();
  for (let from = FIRST_DAY; from <= today; from += WINDOW_DAYS * DAY) {
    const to = Math.min(from + (WINDOW_DAYS - 1) * DAY, today);
    for (const order of await listOrders(day(from), day(to))) if (order.trackingNumber) orders.set(order.trackingNumber, order);
  }
  return [...orders.values()];
}

/** The COD PostEx has paid out and still owes over all delivered parcels, and what each payout came to. PostEx has no totals of its own, so they're added up here. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  try {
    const orders = await everyOrder();
    const pending = { parcels: 0, cod: 0, charges: 0 };
    const settled = { parcels: 0, cod: 0, charges: 0 };
    let returnCharges = 0;
    let unknown = 0;

    // Money that reached the merchant, by the day PostEx paid it. PostEx's times are already Pakistan time.
    const payouts = new Map<string, { date: string; parcels: number; amount: number }>();
    const paid = (when: string | undefined, amount: number, parcels: number) => {
      const date = when?.slice(0, 10) ?? "";
      const payout = payouts.get(date) ?? { date, parcels: 0, amount: 0 };
      payout.amount += amount;
      payout.parcels += parcels;
      payouts.set(date, payout);
    };

    const add = (order: PostexOrder, payment: PostexPayment) => {
      if (postexStatus(order.transactionStatus) !== "Delivered") {
        const charge = number(order.reversalFee) + number(order.reversalTax);
        if (payment.settle) paid(payment.settlementDate, -charge, 0);
        else returnCharges += charge;
        return;
      }
      const upfront = payment.upfrontPaymentDate ? number(order.upfrontPayment) : 0;
      if (upfront) paid(payment.upfrontPaymentDate, upfront, 0);
      if (payment.settle) {
        paid(payment.settlementDate, number(order.invoicePayment) - upfront - number(order.transactionFee) - number(order.transactionTax), 1);
      }
      const total = payment.settle ? settled : pending;
      total.parcels += 1;
      // An upfront part that is already paid isn't owed any more.
      total.cod += number(order.invoicePayment) - (payment.settle ? 0 : upfront);
      total.charges += number(order.transactionFee) + number(order.transactionTax);
    };

    // Only delivered parcels bring money; returned ones only cost their return charge.
    const relevant = orders.filter((order) => postexStatus(order.transactionStatus) === "Delivered" || number(order.reversalFee) > 0);
    for (let i = 0; i < relevant.length; i += AT_ONCE) {
      await Promise.all(
        relevant.slice(i, i + AT_ONCE).map(async (order) => {
          const cn = order.trackingNumber;
          const payment = settledPayments.get(cn) ?? (await paymentStatus(cn).catch(() => null));
          // Without an answer the parcel is in neither total; the page says how many.
          if (typeof payment?.settle !== "boolean") {
            unknown += 1;
            return;
          }
          if (payment.settle) settledPayments.set(cn, payment);
          add(order, payment);
        })
      );
    }
    const received = [...payouts.values()].reduce((sum, payout) => sum + payout.amount, 0);
    return NextResponse.json({
      received,
      payouts: [...payouts.values()].sort((a, b) => b.date.localeCompare(a.date)),
      pending,
      settled,
      returnCharges,
      unknown,
    });
  } catch (err) {
    return shipmentError(err, "Couldn't get the payments from PostEx.");
  }
}
