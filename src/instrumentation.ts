// Runs once when the server starts. In production it checks Flaship every 20 minutes, so orders that
// were booked with a courier move to shipped, delivered or returned without anyone updating them.

const EVERY_MS = 20 * 60 * 1000;

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { syncShipments } = await import("@/lib/shipments");
  const run = () =>
    syncShipments({ minGapMs: 60 * 1000 })
      .then((result) => {
        if (result.checked) console.log(`Flaship sync: ${result.checked} parcels checked, ${result.moved} orders moved on.`);
      })
      .catch((err) => console.error("Flaship sync failed:", err instanceof Error ? err.message : err));
  setTimeout(run, 60 * 1000).unref?.();
  setInterval(run, EVERY_MS).unref?.();
}
