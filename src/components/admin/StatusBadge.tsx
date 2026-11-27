import { orderStatusLabel } from "@/lib/orderStatuses";

const styles: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  confirmed: "bg-blue-100 text-blue-800",
  processing: "bg-indigo-100 text-indigo-800",
  shipped: "bg-purple-100 text-purple-800",
  delivered: "bg-green-100 text-green-800",
  returned: "bg-orange-100 text-orange-800",
  cancelled: "bg-red-100 text-red-800",
};

/** The badge colours for a status, so a status picker can wear the same colour as the badge. */
export function statusTone(status: string) {
  return styles[status] || "bg-gray-100 text-gray-800";
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${statusTone(status)}`}
    >
      {orderStatusLabel(status)}
    </span>
  );
}
