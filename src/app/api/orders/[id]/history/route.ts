import { NextResponse } from "next/server";
import { customerOrderHistory, isUuid } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";

/** The same customer's other orders (matched by phone, or email), for the order page. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  try {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const orders = await customerOrderHistory(id);
    if (!orders) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    return NextResponse.json(orders);
  } catch (err) {
    console.error("Order history error:", err);
    return NextResponse.json({ error: "Failed to load the customer's orders." }, { status: 500 });
  }
}
