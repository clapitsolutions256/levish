import { NEEDS_ADVICE, UNSOLD_STATUSES } from "@/lib/orderStatuses";
import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("orders").select("status, total, courier_status");
    if (error) throw error;
    const rows = data ?? [];
    const statusCounts: Record<string, number> = {};
    let revenue = 0;
    let undelivered = 0;
    for (const row of rows) {
      if (NEEDS_ADVICE.includes(row.courier_status ?? "") && !UNSOLD_STATUSES.includes(row.status)) undelivered++;
      statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1;
      if (!UNSOLD_STATUSES.includes(row.status)) revenue += Number(row.total) || 0;
    }
    return NextResponse.json({ totalOrders: rows.length, revenue, statusCounts, undelivered });
  } catch (err) {
    console.error("Stats error:", err);
    return NextResponse.json({ error: "Failed to fetch stats." }, { status: 500 });
  }
}
