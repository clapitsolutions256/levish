import { NextResponse } from "next/server";
import { FlashipError } from "@/lib/flaship";
import { PostexError } from "@/lib/postex";

/** The admin sees the courier's own message (PostEx, or Flaship for older parcels); anything else is logged and answered generally. */
export function shipmentError(err: unknown, fallback: string) {
  if (err instanceof PostexError || err instanceof FlashipError) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
  // The courier columns come from supabase/flaship-shipments.sql; say so if it hasn't been run.
  if (/courier_/.test(message)) {
    return NextResponse.json({ error: "The database doesn't have the courier columns yet. Run supabase/flaship-shipments.sql in Supabase." }, { status: 500 });
  }
  console.error(fallback, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** A PDF from the courier, shown in the browser. */
export function pdfResponse(bytes: ArrayBuffer, filename: string) {
  return new NextResponse(bytes, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "no-store" },
  });
}
