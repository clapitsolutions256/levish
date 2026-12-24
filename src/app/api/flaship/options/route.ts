import { NextResponse } from "next/server";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { flashipConfigured, getCatalog } from "@/lib/flaship";
import { shipmentError } from "@/lib/shipmentResponse";

/** What the booking form offers: pickup addresses, couriers with their services, and Flaship's city names. */
export async function GET(request: Request) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }
  if (!flashipConfigured()) return NextResponse.json({ configured: false });
  try {
    const { catalog, cities } = await getCatalog();
    return NextResponse.json({
      configured: true,
      pickups: (catalog.pickups ?? []).map((pickup) => ({ id: pickup.id, name: pickup.name, city: pickup.city ?? "", isDefault: Boolean(pickup.is_default) })),
      couriers: (catalog.couriers ?? []).map((courier) => ({
        code: courier.code,
        name: courier.display_name || courier.name,
        services: catalog.rate_cards?.[courier.code] ?? catalog.service_types ?? [],
      })),
      cities: cities.map((city) => ({ name: city.name, couriers: (city.couriers ?? []).map((courier) => courier.code) })),
    });
  } catch (err) {
    return shipmentError(err, "Couldn't load Flaship's couriers and cities.");
  }
}
