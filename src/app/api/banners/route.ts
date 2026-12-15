import { NextResponse } from "next/server";
import { listActiveBanners } from "@/lib/banners";

/** The home page banners that are switched on, for the Levish phone app. */
export async function GET() {
  const banners = await listActiveBanners();
  return NextResponse.json({ banners });
}
