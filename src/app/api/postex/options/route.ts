import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { operationalCities, orderStatuses, orderTypes, pickupAddresses, postexConfigured } from "@/lib/postex";
import { shipmentError } from "@/lib/shipmentResponse";

// Cities, pickup addresses, order types and statuses change rarely; keep them for an hour.
let cache: { at: number; body: Record<string, unknown> } | null = null;

/** What the booking form offers: PostEx's delivery cities, Levish's pickup addresses, order types and statuses. ?fresh=1 skips the cache. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  if (!postexConfigured()) return NextResponse.json({ configured: false });
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  if (!fresh && cache && Date.now() - cache.at < 60 * 60 * 1000) return NextResponse.json(cache.body);
  try {
    const [cities, addresses, types, statuses] = await Promise.all([operationalCities(), pickupAddresses(), orderTypes(), orderStatuses()]);
    const body = {
      configured: true,
      cities: cities.filter((city) => city.delivery).map((city) => city.name).sort((a, b) => a.localeCompare(b)),
      pickupCities: cities.filter((city) => city.pickup).map((city) => city.name).sort((a, b) => a.localeCompare(b)),
      addresses: addresses.map((address) => ({
        code: address.addressCode,
        address: address.address,
        city: address.cityName,
        contact: address.contactPersonName,
        phone: address.phone1,
        type: address.addressType ?? "",
      })),
      orderTypes: types,
      statuses,
    };
    cache = { at: Date.now(), body };
    return NextResponse.json(body);
  } catch (err) {
    return shipmentError(err, "Couldn't load PostEx's cities and pickup addresses.");
  }
}
