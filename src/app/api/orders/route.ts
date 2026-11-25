import { NextRequest, NextResponse, after } from "next/server";
import { listOrders } from "@/lib/orders";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { syncShipments } from "@/lib/shipments";

export async function GET(request: NextRequest) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }

  try {
    const { searchParams } = new URL(request.url);
    const orders = await listOrders({
      status: searchParams.get("status"),
      search: searchParams.get("search"),
    });
    // Opening the orders list also catches up on courier tracking (at most every few minutes), in case
    // the server slept through its timed sync.
    after(() => syncShipments().catch((err) => console.error("Flaship sync failed:", err instanceof Error ? err.message : err)));
    return NextResponse.json(orders);
  } catch (err) {
    console.error("Fetch orders error:", err);
    return NextResponse.json({ error: "Failed to fetch orders." }, { status: 500 });
  }
}
