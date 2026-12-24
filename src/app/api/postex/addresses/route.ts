import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { createPickupAddress } from "@/lib/postex";
import { localPhone } from "@/lib/shipments";
import { shipmentError } from "@/lib/shipmentResponse";

const text = (value: unknown, max = 300) => String(value ?? "").trim().slice(0, max);

/** Adds a pickup (or return) address to the PostEx account. */
export async function POST(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  const body = await request.json().catch(() => ({}));
  const input = {
    address: text(body.address),
    addressTypeId: (Number(body.addressTypeId) === 1 ? 1 : 2) as 1 | 2,
    cityName: text(body.cityName, 100),
    contactPersonName: text(body.contactPersonName, 100),
    phone1: text(body.phone1, 20),
    phone2: text(body.phone2, 20) || text(body.phone1, 20),
    phone3: text(body.phone3, 20) || undefined,
    wareHouseManagerName: text(body.wareHouseManagerName, 100) || undefined,
  };
  const missing = [!input.address && "address", !input.cityName && "city", !input.contactPersonName && "contact person", !input.phone1 && "phone"].filter(Boolean);
  if (missing.length) return NextResponse.json({ error: `Fill in: ${missing.join(", ")}.` }, { status: 400 });
  try {
    await createPickupAddress({
      ...input,
      phone1: localPhone(input.phone1),
      phone2: localPhone(input.phone2),
      phone3: input.phone3 ? localPhone(input.phone3) : undefined,
    });
    return NextResponse.json({ message: input.addressTypeId === 1 ? "Return address added at PostEx." : "Pickup address added at PostEx." });
  } catch (err) {
    return shipmentError(err, "Couldn't add the address at PostEx.");
  }
}
