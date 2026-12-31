"use client";

import Link from "next/link";
import { useState } from "react";
import { apiError } from "@/store/apiError";
import {
  useAddPostexAddressMutation,
  useGetPostexOptionsQuery,
  useGetPostexOrdersQuery,
  useGetPostexParcelQuery,
  useGetPostexPaymentsQuery,
  useCancelPostexMutation,
  usePostexAdviceMutation,
  useTrackPostexMutation,
  type PostexOrderRow,
  type PostexPaymentTotal,
} from "@/store/ordersApi";
import { openAdminPdf } from "@/components/admin/ShipmentPanel";
import { ModalPortal } from "@/components/admin/ModalPortal";

const field = "w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30";
const label = "block text-xs font-medium text-gray-500 mb-1";
const card = "rounded-2xl border border-gray-200 bg-white p-5";
const primary = "px-4 py-2 text-sm font-semibold text-white bg-[var(--accent)] rounded-lg hover:bg-[var(--accent-hover)] disabled:opacity-50";
const secondary = "px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50";
const danger = "px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50";
const dangerSolid = "px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50";

/** PostEx cancels a parcel only before pickup. */
const cancellable = (status: string) => ["Unbooked", "Booked"].includes(status);

/** One line for a cancel: what was cancelled, and why PostEx refused any. */
function cancelSummary(results: { trackingNumber: string; ok: boolean; error?: string }[]) {
  const done = results.filter((result) => result.ok).length;
  const failed = results.filter((result) => !result.ok);
  return {
    message: done ? `Cancelled ${done} parcel${done === 1 ? "" : "s"} at PostEx.` : "",
    problem: failed.map((result) => `${result.trackingNumber}: ${result.error}`).join(" "),
  };
}

// Dates as PostEx takes them (yyyy-mm-dd), in Pakistan time.
const pkDay = (offsetDays = 0) => new Date(Date.now() + 5 * 3600 * 1000 - offsetDays * 86400 * 1000).toISOString().slice(0, 10);
const rupees = (value: number) => `Rs. ${Math.round(value).toLocaleString("en-PK")}`;
const payoutDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const tone = (status: string) =>
  status === "Delivered"
    ? "bg-green-100 text-green-800"
    : ["Returned", "Out For Return"].includes(status)
      ? "bg-red-100 text-red-800"
      : ["Attempted", "Delivery Under Review"].includes(status)
        ? "bg-orange-100 text-orange-800"
        : status === "Unbooked"
          ? "bg-gray-100 text-gray-800"
          : "bg-indigo-100 text-indigo-800";

/** PostEx in one place: the load sheet for parcels waiting for pickup, every PostEx order, tracking by CN and pickup addresses. */
export function PostexManager() {
  const { data: options, isLoading, error } = useGetPostexOptionsQuery();

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">PostEx</h1>
        <p className="mt-1 text-sm text-gray-500">
          Book orders from each order&apos;s page. Here: make the load sheet for pickup, print airway bills, see every PostEx order and manage pickup addresses.
        </p>
      </div>
      {isLoading ? <p className="text-sm text-gray-400">Loading PostEx…</p> : null}
      {error ? <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{apiError(error, "Couldn't reach PostEx.")}</p> : null}
      {options && !options.configured ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          PostEx isn&apos;t connected yet. Copy the API token from PostEx&apos;s merchant portal and set it on the server as <code className="font-mono">POSTEX_API_TOKEN</code>.
        </p>
      ) : null}
      {options?.configured ? (
        <>
          <Payments />
          <LoadSheet />
          <Orders statuses={options.statuses ?? []} />
          <Track />
          <Addresses />
        </>
      ) : null}
    </div>
  );
}

/** What PostEx still owes for delivered parcels, and what it has settled so far. */
function Payments() {
  // Each load asks PostEx about every unsettled parcel, so it doesn't reload on every tab switch.
  const { data, isFetching, error, refetch } = useGetPostexPaymentsQuery(undefined, { refetchOnFocus: false });
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Payments from PostEx</h2>
          <p className="text-xs text-gray-500">COD of all delivered parcels. Parcels still on their way aren&apos;t counted.</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching} className={secondary}>
          {isFetching ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{apiError(error, "Couldn't get the payments from PostEx.")}</p> : null}
      {isFetching && !data ? <p className="mt-4 text-sm text-gray-400">Adding up the payments…</p> : null}
      {data ? (
        <>
          <div className="mt-4 rounded-xl border border-gray-200 p-4">
            <p className="text-sm font-medium text-gray-700">Received in your account</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-gray-900">{rupees(data.received)}</p>
            <p className="mt-1 text-xs text-gray-500">Paid out by PostEx after its charges, worked out from its parcel records. Compare it with your bank statement.</p>
            {data.payouts.length ? (
              <ul className="mt-3 divide-y divide-gray-100 border-t border-gray-100 text-sm">
                {data.payouts.map((payout) => (
                  <li key={payout.date} className="flex items-center justify-between gap-3 py-2">
                    <span className="text-gray-600">
                      {payout.date ? payoutDay(payout.date) : "Date not given"}
                      {payout.parcels ? ` · ${payout.parcels} parcel${payout.parcels === 1 ? "" : "s"}` : ""}
                    </span>
                    <span className="whitespace-nowrap font-medium tabular-nums text-gray-900">{rupees(payout.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <PaymentTotal title="Pending" total={data.pending} className="border-amber-200 bg-amber-50 text-amber-900" />
            <PaymentTotal title="Settled" total={data.settled} className="border-green-200 bg-green-50 text-green-900" />
          </div>
          {data.returnCharges ? (
            <p className="mt-3 text-xs text-gray-500">Returned parcels also have {rupees(data.returnCharges)} in unsettled return charges, not taken off above.</p>
          ) : null}
          {data.unknown ? (
            <p className="mt-3 text-sm text-red-600">
              PostEx didn&apos;t give the payment status of {data.unknown} parcel{data.unknown === 1 ? "" : "s"}, so the totals are incomplete. Refresh to try again.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function PaymentTotal({ title, total, className }: { title: string; total: PostexPaymentTotal; className: string }) {
  return (
    <div className={`rounded-xl border p-4 ${className}`}>
      <p className="text-sm font-medium">
        {title} · {total.parcels} parcel{total.parcels === 1 ? "" : "s"}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{rupees(total.cod)}</p>
      <p className="mt-1 text-xs">
        {rupees(total.cod - total.charges)} after {rupees(total.charges)} PostEx charges
      </p>
    </div>
  );
}

/** Orders created at PostEx but not yet on a load sheet: pick them, print their airway bills, make the sheet. */
function LoadSheet() {
  const { data: options } = useGetPostexOptionsQuery();
  const { data, isFetching, error, refetch } = useGetPostexOrdersQuery({ from: pkDay(30), to: pkDay(), unbooked: true });
  const orders = data?.orders ?? [];
  const [picked, setPicked] = useState<string[]>([]);
  const [pickup, setPickup] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelPostex] = useCancelPostexMutation();
  const pickups = (options?.addresses ?? []).filter((address) => !/return/i.test(address.type));
  const chosen = picked.filter((cn) => orders.some((order) => order.trackingNumber === cn));

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    setMessage("");
    setProblem("");
    try {
      await action();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  };

  const makeSheet = () =>
    run("sheet", async () => {
      await openAdminPdf("/postex/load-sheet", { method: "POST", body: JSON.stringify({ trackingNumbers: chosen, pickupAddress: pickup || undefined }) });
      setMessage(`Load sheet made for ${chosen.length} parcel${chosen.length === 1 ? "" : "s"}. Give it to the PostEx rider at pickup.`);
      setPicked([]);
      refetch();
    });

  const bills = () =>
    run("bills", async () => {
      for (let i = 0; i < chosen.length; i += 10) await openAdminPdf(`/postex/airway-bills?cns=${chosen.slice(i, i + 10).map(encodeURIComponent).join(",")}`);
    });

  const cancel = () =>
    run("cancel", async () => {
      const { results } = await cancelPostex(chosen).unwrap();
      const summary = cancelSummary(results);
      setConfirmCancel(false);
      setPicked(results.filter((result) => !result.ok).map((result) => result.trackingNumber));
      setMessage(summary.message);
      if (summary.problem) throw new Error(summary.problem);
    }).catch(() => undefined);

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Waiting for pickup (load sheet)</h2>
          <p className="text-xs text-gray-500">Orders created at PostEx in the last 30 days that aren&apos;t on a load sheet yet. The load sheet books them for pickup.</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching} className={secondary}>
          {isFetching ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{apiError(error, "Couldn't get the unbooked orders.")}</p> : null}
      {!isFetching && !orders.length && !error ? <p className="mt-4 text-sm text-gray-500">Nothing waiting. Every PostEx order is on a load sheet.</p> : null}
      {orders.length ? (
        <>
          <OrderTable orders={orders} picked={chosen} onPick={setPicked} />
          <div className="mt-4 flex flex-wrap items-end gap-3">
            {pickups.length > 1 ? (
              <div className="min-w-[16rem]">
                <label className={label}>Pickup address</label>
                <select className={field} value={pickup} onChange={(event) => setPickup(event.target.value)}>
                  <option value="">PostEx default</option>
                  {pickups.map((address) => (
                    <option key={address.code} value={address.address}>
                      {address.address}, {address.city}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <button onClick={makeSheet} disabled={!chosen.length || Boolean(busy)} className={primary}>
              {busy === "sheet" ? "Making…" : `Make load sheet${chosen.length ? ` (${chosen.length})` : ""}`}
            </button>
            <button onClick={bills} disabled={!chosen.length || Boolean(busy)} className={secondary}>
              {busy === "bills" ? "Preparing…" : "Airway bills"}
            </button>
            {!confirmCancel ? (
              <button onClick={() => setConfirmCancel(true)} disabled={!chosen.length || Boolean(busy)} className={danger}>
                Cancel at PostEx{chosen.length ? ` (${chosen.length})` : ""}
              </button>
            ) : null}
          </div>
          {confirmCancel && chosen.length ? (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-800">
                Cancel {chosen.length} parcel{chosen.length === 1 ? "" : "s"} at PostEx ({chosen.join(", ")})? PostEx can&apos;t undo a cancel. A CN on a website order also comes off that order.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={cancel} disabled={Boolean(busy)} className={dangerSolid}>
                  {busy === "cancel" ? "Cancelling…" : "Yes, cancel"}
                </button>
                <button onClick={() => setConfirmCancel(false)} disabled={Boolean(busy)} className={secondary}>
                  Back
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}
      {problem ? <p className="mt-3 text-sm text-red-600">{problem}</p> : null}
    </section>
  );
}

/** Every order at PostEx between two dates, optionally one status, with each CN's Levish order linked. */
function Orders({ statuses }: { statuses: string[] }) {
  const [from, setFrom] = useState(pkDay(7));
  const [to, setTo] = useState(pkDay());
  const [status, setStatus] = useState("");
  const { data, isFetching, error } = useGetPostexOrdersQuery({ from, to, status: status || undefined });
  const orders = data?.orders ?? [];
  const [picked, setPicked] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const chosen = picked.filter((cn) => orders.some((order) => order.trackingNumber === cn));
  const total = orders.reduce((sum, order) => sum + order.amount, 0);
  const fees = orders.reduce((sum, order) => sum + order.fee, 0);

  const bills = async () => {
    setProblem("");
    try {
      for (let i = 0; i < chosen.length; i += 10) await openAdminPdf(`/postex/airway-bills?cns=${chosen.slice(i, i + 10).map(encodeURIComponent).join(",")}`);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't get the airway bills.");
    }
  };

  return (
    <section className={card}>
      <h2 className="text-base font-semibold text-gray-900">Orders at PostEx</h2>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label className={label}>From</label>
          <input type="date" className={field} value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
        </div>
        <div>
          <label className={label}>To</label>
          <input type="date" className={field} value={to} min={from} onChange={(event) => setTo(event.target.value)} />
        </div>
        <div>
          <label className={label}>Status</label>
          <select className={field} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button onClick={bills} disabled={!chosen.length} className={secondary}>
            Airway bills{chosen.length ? ` (${chosen.length})` : ""}
          </button>
        </div>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{apiError(error, "Couldn't get the orders from PostEx.")}</p> : null}
      {isFetching ? <p className="mt-4 text-sm text-gray-400">Loading…</p> : null}
      {!isFetching && !orders.length && !error ? <p className="mt-4 text-sm text-gray-500">No PostEx orders in these dates.</p> : null}
      {orders.length && !isFetching ? (
        <>
          <p className="mt-4 text-xs text-gray-500">
            {orders.length} orders · COD {rupees(total)}
            {fees ? ` · PostEx charges ${rupees(fees)}` : ""}
          </p>
          <OrderTable orders={orders} picked={chosen} onPick={setPicked} />
        </>
      ) : null}
      {problem ? <p className="mt-3 text-sm text-red-600">{problem}</p> : null}
    </section>
  );
}

function OrderTable({ orders, picked, onPick }: { orders: PostexOrderRow[]; picked: string[]; onPick: (cns: string[]) => void }) {
  const all = orders.length > 0 && orders.every((order) => picked.includes(order.trackingNumber));
  const toggle = (cn: string) => onPick(picked.includes(cn) ? picked.filter((item) => item !== cn) : [...picked, cn]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="mt-3 overflow-x-auto">
      {open ? <ParcelDetails cn={open} onClose={() => setOpen(null)} /> : null}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-gray-400">
            <th className="py-2 pr-3">
              <input type="checkbox" checked={all} onChange={() => onPick(all ? [] : orders.map((order) => order.trackingNumber))} aria-label="Select all" />
            </th>
            <th className="py-2 pr-3">CN</th>
            <th className="py-2 pr-3">Customer</th>
            <th className="py-2 pr-3">City</th>
            <th className="py-2 pr-3 text-right">COD</th>
            <th className="py-2 pr-3">Status</th>
            <th className="py-2 pr-3">Order</th>
            <th className="py-2 pr-3" />
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.trackingNumber} className="border-t border-gray-100">
              <td className="py-2 pr-3">
                <input type="checkbox" checked={picked.includes(order.trackingNumber)} onChange={() => toggle(order.trackingNumber)} aria-label={`Select ${order.trackingNumber}`} />
              </td>
              <td className="py-2 pr-3 font-mono text-xs">{order.trackingNumber}</td>
              <td className="py-2 pr-3">
                {order.customer}
                {order.phone ? <span className="block text-xs text-gray-400">{order.phone}</span> : null}
              </td>
              <td className="py-2 pr-3">{order.city}</td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">{rupees(order.amount)}</td>
              <td className="py-2 pr-3">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tone(order.status)}`}>{order.status || "—"}</span>
              </td>
              <td className="py-2 pr-3 text-xs">
                {order.orderId ? (
                  <Link href={`/admin/orders/${order.orderId}`} className="text-[var(--accent)] hover:underline">
                    {order.reference || "Open"}
                  </Link>
                ) : (
                  <span className="text-gray-400">{order.reference || "Not on the website"}</span>
                )}
              </td>
              <td className="py-2 pr-3 text-right">
                <button onClick={() => setOpen(order.trackingNumber)} className="rounded-lg border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                  Details
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// PostEx's times come with the zone ("2026-12-23T10:44:00.000+0500"); dates alone ("2026-12-23") are shown as they are.
function when(value?: string | null) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00+05:00`).toLocaleDateString("en-PK", { day: "numeric", month: "short", timeZone: "Asia/Karachi" });
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}+05:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-PK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
}

/** One parcel as PostEx sees it, with the airway bill, its Levish order, and retry or return when PostEx couldn't deliver it. */
function ParcelDetails({ cn, onClose }: { cn: string; onClose: () => void }) {
  const { data: parcel, isFetching, error } = useGetPostexParcelQuery(cn);
  const [advise, { isLoading: sending }] = usePostexAdviceMutation();
  const [cancelPostex, { isLoading: cancelling }] = useCancelPostexMutation();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [action, setAction] = useState<"" | "REATTEMPT" | "RETURN">("");
  const [remarks, setRemarks] = useState("");
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const needsAdvice = parcel && ["Attempted", "Delivery Under Review"].includes(parcel.status);
  // Newest first.
  const history = [...(parcel?.history ?? [])].reverse();

  const send = async () => {
    if (!action) return;
    setProblem("");
    try {
      setMessage((await advise({ trackingNumber: cn, action, remarks }).unwrap()).message);
      setAction("");
      setRemarks("");
    } catch (err) {
      setProblem(apiError(err, "Couldn't send it to PostEx."));
    }
  };

  const cancel = async () => {
    setProblem("");
    try {
      const summary = cancelSummary((await cancelPostex([cn]).unwrap()).results);
      setConfirmCancel(false);
      if (summary.message) setMessage(summary.message);
      if (summary.problem) setProblem(summary.problem);
    } catch (err) {
      setProblem(apiError(err, "Couldn't cancel at PostEx."));
    }
  };

  const bill = async () => {
    setProblem("");
    try {
      await openAdminPdf(`/postex/airway-bills?cns=${encodeURIComponent(cn)}`);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't get the airway bill.");
    }
  };

  const row = (name: string, value: React.ReactNode) =>
    value || value === 0 ? (
      <div className="flex gap-3 py-1">
        <dt className="w-28 shrink-0 text-gray-400">{name}</dt>
        <dd className="min-w-0 flex-1 text-gray-900 break-words">{value}</dd>
      </div>
    ) : null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 text-left" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-gray-400">PostEx parcel</p>
              <h2 className="font-mono text-lg font-semibold text-gray-900">{cn}</h2>
            </div>
            <button onClick={onClose} className="rounded-lg px-3 py-1 text-sm text-gray-500 hover:bg-gray-100" aria-label="Close">
              Close
            </button>
          </div>

          {isFetching && !parcel ? <p className="mt-4 text-sm text-gray-400">Getting it from PostEx…</p> : null}
          {error ? <p className="mt-4 text-sm text-red-600">{apiError(error, "Couldn't get this parcel from PostEx.")}</p> : null}

          {parcel ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone(parcel.status)}`}>{parcel.status || "—"}</span>
                {parcel.history.at(-1)?.status && parcel.history.at(-1)?.status !== parcel.status ? <span className="text-sm text-gray-600">{parcel.history.at(-1)?.status}</span> : null}
              </div>

              <dl className="mt-4 grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">
                <div>
                  {row("Customer", parcel.customer)}
                  {row("Phone", parcel.phone ? <a href={`tel:${parcel.phone}`} className="text-[var(--accent)] hover:underline">{parcel.phone}</a> : "")}
                  {row("City", parcel.city)}
                  {row("Address", parcel.address)}
                  {row("Items", parcel.detail)}
                  {row("Notes", parcel.notes)}
                </div>
                <div>
                  {row("COD", rupees(parcel.amount))}
                  {row("PostEx fee", parcel.fee || parcel.tax ? `${rupees(parcel.fee + parcel.tax)} (fee ${rupees(parcel.fee)} + tax ${rupees(parcel.tax)})` : "")}
                  {row("Return fee", parcel.reversalFee ? rupees(parcel.reversalFee) : "")}
                  {row("Pieces", parcel.items ? `${parcel.items}${parcel.packets > 1 ? `, ${parcel.packets} packets` : ""}` : "")}
                  {row("Weight", parcel.weight ? `${parcel.weight} kg` : "")}
                  {row("Created", when(parcel.bookedAt))}
                  {row("Picked up", when(parcel.pickedAt))}
                  {row("Delivered", when(parcel.deliveredAt))}
                  {row(
                    "COD payment",
                    parcel.payment ? (parcel.payment.settled ? `Paid by PostEx${parcel.payment.settlementDate ? ` on ${when(parcel.payment.settlementDate)}` : ""}` : "Not paid out yet") : ""
                  )}
                  {row("Reference", parcel.reference)}
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                {parcel.orderId ? (
                  <Link href={`/admin/orders/${parcel.orderId}`} className={primary}>
                    Open the order
                  </Link>
                ) : (
                  <span className="self-center text-xs text-gray-400">Booked on PostEx&apos;s portal; not on a website order.</span>
                )}
                <button onClick={bill} className={secondary}>
                  Airway bill
                </button>
                {cancellable(parcel.status) && !confirmCancel ? (
                  <button onClick={() => setConfirmCancel(true)} className={danger}>
                    Cancel at PostEx
                  </button>
                ) : null}
              </div>

              {confirmCancel ? (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-sm text-red-800">
                    Cancel this parcel at PostEx? PostEx can&apos;t undo a cancel.{parcel.orderId ? " The CN also comes off its website order." : ""}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button onClick={cancel} disabled={cancelling} className={dangerSolid}>
                      {cancelling ? "Cancelling…" : "Yes, cancel"}
                    </button>
                    <button onClick={() => setConfirmCancel(false)} disabled={cancelling} className={secondary}>
                      Back
                    </button>
                  </div>
                </div>
              ) : null}
              {message && !needsAdvice ? <p className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p> : null}

              {needsAdvice ? (
                <div className="mt-5 rounded-lg border border-orange-200 bg-orange-50 p-4">
                  <p className="text-sm font-semibold text-orange-900">PostEx couldn&apos;t deliver this parcel. Call the customer, then ask PostEx to try again or to return it.</p>
                  {message ? (
                    <p className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>
                  ) : !action ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button onClick={() => setAction("REATTEMPT")} className={primary}>
                        Retry delivery
                      </button>
                      <button onClick={() => setAction("RETURN")} className="px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50">
                        Return to me
                      </button>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {action === "RETURN" ? <p className="text-sm text-red-700">The parcel will come back to your return address. This can&apos;t be undone from here.</p> : null}
                      <div>
                        <label className={label}>Note for PostEx</label>
                        <input
                          className={field}
                          value={remarks}
                          onChange={(event) => setRemarks(event.target.value)}
                          maxLength={250}
                          placeholder={action === "REATTEMPT" ? "e.g. Customer confirmed, call before coming. New number 03XX…" : "e.g. Customer refused"}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={send} disabled={sending} className={action === "RETURN" ? "px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50" : primary}>
                          {sending ? "Sending…" : action === "RETURN" ? "Yes, return it" : "Send retry"}
                        </button>
                        <button onClick={() => setAction("")} disabled={sending} className={secondary}>
                          Back
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {parcel.advice.length ? (
                <div className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Advice and courier remarks</h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {parcel.advice.map((item, index) => (
                      <li key={`${item.at}-${index}`} className="text-gray-700">
                        <span className="text-xs text-gray-400">{when(item.at)}{item.by ? ` · ${item.by}` : ""}</span> {item.remarks}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {history.length ? (
                <div className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Tracking</h3>
                  <ol className="mt-2 space-y-2 border-l-2 border-gray-100 pl-4">
                    {history.map((event, index) => (
                      <li key={`${event.time}-${index}`} className="relative text-sm">
                        <span className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ${index === 0 ? "bg-[var(--accent)]" : "bg-gray-300"}`} />
                        <span className={index === 0 ? "font-medium text-gray-900" : "text-gray-600"}>{event.status}</span>
                        {event.time ? <span className="ml-2 text-xs text-gray-400">{when(event.time)}</span> : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {problem ? <p className="mt-3 text-sm text-red-600">{problem}</p> : null}
            </>
          ) : null}
        </div>
      </div>
    </ModalPortal>
  );
}

/** Track any PostEx CNs at once. */
function Track() {
  const [text, setText] = useState("");
  const [track, { data, isLoading, error }] = useTrackPostexMutation();
  const [open, setOpen] = useState<string | null>(null);
  const cns = text.split(/[\s,]+/).map((cn) => cn.trim()).filter(Boolean);
  return (
    <section className={card}>
      {open ? <ParcelDetails cn={open} onClose={() => setOpen(null)} /> : null}
      <h2 className="text-base font-semibold text-gray-900">Track by CN</h2>
      <p className="text-xs text-gray-500">Paste one or more PostEx tracking numbers (up to 50).</p>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <textarea className={`${field} font-mono`} rows={2} value={text} onChange={(event) => setText(event.target.value)} placeholder="CX-12345678901, CX-12345678902" />
        <button onClick={() => track(cns)} disabled={!cns.length || isLoading} className={`${primary} shrink-0 self-start`}>
          {isLoading ? "Tracking…" : "Track"}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{apiError(error, "Couldn't track the parcels.")}</p> : null}
      {data ? (
        data.results.length ? (
          <ul className="mt-3 divide-y divide-gray-100 text-sm">
            {data.results.map((row) => (
              <li key={row.trackingNumber} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="font-mono text-xs">{row.trackingNumber}</span>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tone(row.status)}`}>{row.status || "—"}</span>
                <span className="text-gray-600">
                  {row.customer}
                  {row.city ? `, ${row.city}` : ""} · {rupees(row.amount)}
                </span>
                {row.latest && row.latest !== row.status ? <span className="text-xs text-gray-400">{row.latest}</span> : null}
                <button onClick={() => setOpen(row.trackingNumber)} className="ml-auto rounded-lg border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
                  Details
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-gray-500">PostEx found none of these CNs.</p>
        )
      ) : null}
    </section>
  );
}

const emptyAddress = { address: "", cityName: "", contactPersonName: "", phone1: "", phone2: "", addressTypeId: "2" };

/** Levish's pickup and return addresses at PostEx, and a form to add one. */
function Addresses() {
  const { data: options, refetch, isFetching } = useGetPostexOptionsQuery();
  const [add, { isLoading }] = useAddPostexAddressMutation();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyAddress);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const set = (key: keyof typeof emptyAddress) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const save = async () => {
    setMessage("");
    setProblem("");
    try {
      const result = await add({ ...form, addressTypeId: form.addressTypeId === "1" ? 1 : 2 }).unwrap();
      setMessage(result.message);
      setForm(emptyAddress);
      setOpen(false);
      refetch();
    } catch (err) {
      setProblem(apiError(err, "Couldn't add the address."));
    }
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-gray-900">Pickup addresses</h2>
        <button onClick={() => setOpen((value) => !value)} className={secondary}>
          {open ? "Close" : "Add address"}
        </button>
      </div>
      {isFetching ? <p className="mt-3 text-sm text-gray-400">Loading…</p> : null}
      {options?.addresses?.length ? (
        <ul className="mt-3 divide-y divide-gray-100 text-sm">
          {options.addresses.map((address) => (
            <li key={address.code} className="py-2">
              <span className="font-medium text-gray-900">{address.address}</span>, {address.city}
              <span className="block text-xs text-gray-500">
                {address.contact} · {address.phone} · code {address.code}
                {address.type ? ` · ${address.type}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : !isFetching ? (
        <p className="mt-3 text-sm text-gray-500">No addresses at PostEx yet.</p>
      ) : null}

      {open ? (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-gray-100 pt-4">
          <div className="sm:col-span-2">
            <label className={label}>Address</label>
            <input className={field} value={form.address} onChange={set("address")} placeholder="Shop / house no., street, area" />
          </div>
          <div>
            <label className={label}>City</label>
            <input className={field} list="postex-pickup-cities" value={form.cityName} onChange={set("cityName")} />
            <datalist id="postex-pickup-cities">
              {(options?.pickupCities ?? []).map((city) => (
                <option key={city} value={city} />
              ))}
            </datalist>
          </div>
          <div>
            <label className={label}>Type</label>
            <select className={field} value={form.addressTypeId} onChange={set("addressTypeId")}>
              <option value="2">Pickup</option>
              <option value="1">Return</option>
            </select>
          </div>
          <div>
            <label className={label}>Contact person</label>
            <input className={field} value={form.contactPersonName} onChange={set("contactPersonName")} />
          </div>
          <div>
            <label className={label}>Phone</label>
            <input className={field} inputMode="tel" value={form.phone1} onChange={set("phone1")} placeholder="03XX XXXXXXX" />
          </div>
          <div>
            <label className={label}>Second phone (optional)</label>
            <input className={field} inputMode="tel" value={form.phone2} onChange={set("phone2")} />
          </div>
          <div className="flex items-end">
            <button onClick={save} disabled={isLoading} className={primary}>
              {isLoading ? "Saving…" : "Save at PostEx"}
            </button>
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}
      {problem ? <p className="mt-3 text-sm text-red-600">{problem}</p> : null}
    </section>
  );
}
