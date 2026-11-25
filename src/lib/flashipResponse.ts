import { NextResponse } from "next/server";
import { FlashipError } from "@/lib/flaship";

/** The admin sees Flaship's own message; anything else is logged and answered generally. */
export function shipmentError(err: unknown, fallback: string) {
  if (err instanceof FlashipError) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  // The courier columns come from supabase/flaship-shipments.sql; say so if it hasn't been run.
  if (/courier_/.test(message)) {
    return NextResponse.json({ error: "The database doesn't have the courier columns yet. Run supabase/flaship-shipments.sql in Supabase." }, { status: 500 });
  }
  console.error(fallback, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
