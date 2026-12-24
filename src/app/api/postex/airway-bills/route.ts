import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { airwayBills } from "@/lib/postex";
import { pdfResponse, shipmentError } from "@/lib/shipmentResponse";

/** PostEx airway bills for up to 10 CNs (?cns=CX-1,CX-2) in one PDF. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const cns = (new URL(request.url).searchParams.get("cns") ?? "").split(",").map((cn) => cn.trim()).filter(Boolean);
  if (!cns.length) return NextResponse.json({ error: "Choose at least one parcel." }, { status: 400 });
  if (cns.length > 10) return NextResponse.json({ error: "PostEx prints at most 10 airway bills at a time." }, { status: 400 });
  try {
    return pdfResponse(await airwayBills(cns), `postex-airway-bills.pdf`);
  } catch (err) {
    return shipmentError(err, "Couldn't get the airway bills.");
  }
}
