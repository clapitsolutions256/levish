import { NextResponse, after } from "next/server";
import { getOrder, isUuid } from "@/lib/orders";
import { getSupabase } from "@/lib/supabase";
import { verifyAdmin, unauthorizedResponse } from "@/lib/auth";
import { orderPhotoUrls, removeUnusedPhotos } from "@/lib/productImages";
import { listProducts, refreshCatalog } from "@/lib/catalog";
import { cleanOrderAddress, EDITABLE_ORDER_STATUSES, prepareOrderEdit } from "@/lib/orderEditing";
import { findVariant, normalizeVariants } from "@/lib/variants";
import type { OrderRow } from "@/lib/orders";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { verifyAdmin(request); } catch { return unauthorizedResponse(); }
  try {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const body = await request.json();
    const db = getSupabase();
    const { data: row, error } = await db.from("orders").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!row) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const order = row as OrderRow;
    if (!EDITABLE_ORDER_STATUSES.includes(order.status) || order.courier_tracking) return NextResponse.json({ error: "Only unbooked orders before shipping can be edited." }, { status: 409 });
    if (body.expectedUpdatedAt !== (order.updated_at || order.created_at)) return NextResponse.json({ error: "Order changed. Reload it before editing." }, { status: 409 });
    if (body.deliveryAddress !== undefined) {
      let address;
      try { address = cleanOrderAddress(body.deliveryAddress); }
      catch (err) { return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid delivery address." }, { status: 400 }); }
      // Saves only if nobody changed, booked or moved the order since it was loaded.
      let update = db.from("orders").update({ ...address, updated_at: new Date().toISOString() }).eq("id", id).in("status", EDITABLE_ORDER_STATUSES);
      update = order.updated_at ? update.eq("updated_at", order.updated_at) : update.is("updated_at", null);
      const { data: saved, error: addressError } = await update.select("id");
      if (addressError) throw addressError;
      if (!saved?.length) return NextResponse.json({ error: "Order changed. Reload it before editing." }, { status: 409 });
      return NextResponse.json({ message: "Delivery address updated." });
    }
    let edit;
    try { edit = prepareOrderEdit(order.order_items, body.items, await listProducts(), Number(order.discount) || 0); }
    catch (err) { return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid order items." }, { status: 400 }); }
    const stock: { id: string; previous: unknown; next: unknown }[] = [];
    const ids = [...new Set(edit.deltas.map((delta) => delta.productId))];
    if (ids.length) {
      const { data: products, error: stockError } = await db.from("products").select("id, name, variants").in("id", ids);
      if (stockError) throw stockError;
      for (const id of ids) {
        const product = products?.find((item) => item.id === id);
        if (!product) return NextResponse.json({ error: "A product was removed. Reload the order." }, { status: 409 });
        const next = normalizeVariants(product.variants);
        if (!next.length) continue;
        for (const delta of edit.deltas.filter((item) => item.productId === id)) {
          const variant = findVariant(next, delta.size, delta.color);
          // Stock coming back for a colour or size the product no longer has has nowhere to go.
          if (!variant && delta.quantity > 0) continue;
          if (!variant || variant.stock + delta.quantity < 0) return NextResponse.json({ error: `Not enough stock for ${product.name}, ${delta.color}, size ${delta.size}.` }, { status: 400 });
          variant.stock += delta.quantity;
        }
        stock.push({ id, previous: product.variants, next });
      }
    }
    const { error: saveError } = await db.rpc("edit_order_items", {
      p_id: id, p_version: body.expectedUpdatedAt, p_old_items: order.order_items, p_items: edit.items,
      p_subtotal: edit.subtotal, p_discount: edit.discount, p_shipping: edit.shipping, p_total: edit.total, p_stock: stock,
    });
    if (saveError) {
      if (saveError.code === "PGRST202") return NextResponse.json({ error: "Order editing needs database setup. Run supabase/edit-orders.sql in Supabase SQL Editor." }, { status: 503 });
      if (saveError.code === "P0001") return NextResponse.json({ error: saveError.message }, { status: 409 });
      throw saveError;
    }
    refreshCatalog();
    return NextResponse.json({ message: "Order items and stock updated." });
  } catch (err) {
    console.error("Edit order error:", err);
    return NextResponse.json({ error: "Could not save the order. Please try again." }, { status: 500 });
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }

  try {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const order = await getOrder(id);
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    return NextResponse.json(order);
  } catch (err) {
    console.error("Fetch order error:", err);
    return NextResponse.json({ error: "Failed to fetch order." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    verifyAdmin(request);
  } catch {
    return unauthorizedResponse();
  }

  try {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const supabase = getSupabase();
    const { data, error } = await supabase.from("orders").delete().eq("id", id).select("id, order_items");
    if (error) throw error;
    if (!data?.length) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    // Photos kept only for this order's history go once nothing else shows them.
    after(() => removeUnusedPhotos(orderPhotoUrls(data[0])));
    return NextResponse.json({ message: "Order deleted." });
  } catch (err) {
    console.error("Delete order error:", err);
    return NextResponse.json({ error: "Failed to delete order." }, { status: 500 });
  }
}
