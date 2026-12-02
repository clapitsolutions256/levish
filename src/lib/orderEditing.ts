import type { Product } from "@/types";
import type { OrderItem } from "@/lib/orders";
import { findVariant, galleryFor } from "@/lib/variants";
import { shippingFor } from "@/lib/shipping";
import { withSale } from "@/lib/sale";
import { articleKey } from "@/lib/showcase";
import { sameType } from "@/lib/productTypes";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export type EditLine = { productId?: string; originalIndex?: number; color: string; size: string; quantity: number };

/** Order statuses whose items and address can still be changed, as long as no parcel is booked. */
export const EDITABLE_ORDER_STATUSES = ["pending", "confirmed", "processing"];

export type AddressInput = { firstName: string; lastName?: string; phone: string; address: string; apartment?: string; city: string; state?: string; postalCode?: string };

/** Checks an edited delivery address the way checkout does, and returns it as order columns. */
export function cleanOrderAddress(input: AddressInput) {
  if (!input || typeof input !== "object") throw new Error("Enter the delivery address.");
  const text = (value: unknown, max: number) => {
    if (value !== undefined && value !== null && typeof value !== "string") throw new Error("Enter the delivery address as text.");
    const clean = String(value ?? "").trim();
    if (clean.length > max) throw new Error("A delivery address field is too long.");
    return clean;
  };
  const row = {
    first_name: text(input.firstName, 100), last_name: text(input.lastName, 100), phone: text(input.phone, 30),
    address: text(input.address, 300), apartment: text(input.apartment, 200), city: text(input.city, 100),
    state: text(input.state, 100), postal_code: text(input.postalCode, 20),
  };
  if (!row.first_name || !row.phone || !row.address || !row.city) throw new Error("Name, phone number, address and city are required.");
  if (row.phone.replace(/\D/g, "").length < 10) throw new Error("Enter a valid phone number.");
  return row;
}

export function resolveOrderItem(item: OrderItem, products: Product[]) {
  const color = item.color || item.variant || "";
  const size = item.size || "";
  const original = item.productId ? products.find((p) => p.id === item.productId) : undefined;
  if (original?.active !== false && original) return original;
  if (original) {
    const candidates = products.filter((p) => p.active !== false && p.categoryId === original.categoryId && p.brand === original.brand && sameType(p.subcategory, original.subcategory) && findVariant(p.variants ?? [], size, color));
    const merged = candidates.find((p) => articleKey(p) === articleKey(original)) ?? (candidates.length === 1 ? candidates[0] : undefined);
    return merged ?? original;
  }
  const matches = products.filter((p) => p.name === item.name && (p.color === color || findVariant(p.variants ?? [], size, color)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function prepareOrderEdit(oldItems: OrderItem[], input: EditLine[], products: Product[], previousDiscount: number) {
  if (!Array.isArray(input) || !input.length || input.length > 100) throw new Error("Keep between 1 and 100 items in the order.");
  const resolve = (item: OrderItem) => resolveOrderItem(item, products);
  const used = new Set<number>();
  const deltas = new Map<string, { productId: string; size: string; color: string; quantity: number }>();
  const move = (id: string, size: string, color: string, quantity: number) => {
    const key = JSON.stringify([id, size.toLowerCase(), color.toLowerCase()]);
    const delta = deltas.get(key) ?? { productId: id, size, color, quantity: 0 };
    delta.quantity += quantity;
    deltas.set(key, delta);
  };
  const items = input.map((line): OrderItem => {
    if (!line || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 9999 || typeof line.color !== "string" || typeof line.size !== "string") throw new Error("Choose a valid color, size and quantity for every item.");
    const hasOriginal = line.originalIndex !== undefined;
    if (hasOriginal && (!Number.isInteger(line.originalIndex) || line.originalIndex! < 0 || line.originalIndex! >= oldItems.length || used.has(line.originalIndex!))) throw new Error("Invalid original order item. Reload the order.");
    const old = hasOriginal ? oldItems[line.originalIndex!] : undefined;
    if (hasOriginal) used.add(line.originalIndex!);
    const originalProduct = old ? resolve(old) : undefined;
    const product = products.find((p) => p.id === line.productId) ?? (old && !line.productId ? originalProduct : undefined);
    // Old, deleted products can stay unchanged, but cannot be increased or altered without a catalog match.
    if (!product) {
      if (old && line.productId === old.productId && line.quantity === old.quantity && line.color === (old.color || old.variant || "") && line.size === (old.size || "")) return { ...old };
      throw new Error("An item could not be matched to the catalog. Choose a replacement product.");
    }
    if (!old && product.active === false) throw new Error(`${product.name} is inactive.`);
    if (old && !originalProduct) throw new Error("An original item cannot be matched to stock. Correct its catalog entry before changing it.");
    const color = line.color.trim();
    const size = line.size.trim();
    const variant = findVariant(product.variants ?? [], size, color);
    // A colour or size removed from the product after the order was placed can stay on the order,
    // at the same or a lower quantity; it just cannot be chosen anew or increased.
    const keptRemovedOption = !variant && old && originalProduct?.id === product.id && line.quantity <= old.quantity
      && same(color, old.color || old.variant || "") && same(size, old.size || "");
    if (product.variants?.length && !variant && !keptRemovedOption) throw new Error(`Choose an available color and size for ${product.name}.`);
    if (!product.variants?.length && (size || color !== product.color)) throw new Error(`Invalid options for ${product.name}.`);
    const sameProduct = old && originalProduct?.id === product.id;
    const price = sameProduct ? old.price : withSale(product).price;
    if (!Number.isFinite(price) || price < 0) throw new Error("Invalid product price.");
    move(product.id, size, color, -line.quantity);
    return { productId: product.id, name: product.name, price, quantity: line.quantity, variant: color, color, size, image: (keptRemovedOption && old.image) || galleryFor(product, color)[0] || product.image };
  });
  for (let index = 0; index < oldItems.length; index++) {
    const old = oldItems[index];
    const product = resolve(old);
    if (product) move(product.id, old.size ?? "", old.color || old.variant || "", old.quantity);
    else if (!used.has(index)) throw new Error("A removed item cannot be matched to stock. Restore it or correct its catalog entry first.");
  }
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
  const discount = Math.min(subtotal, Math.max(0, previousDiscount || 0));
  const fee = shippingFor(subtotal);
  return { items, subtotal, discount, shipping: fee ? `Rs. ${fee}` : "Free", total: Math.round((subtotal - discount + fee) * 100) / 100, deltas: [...deltas.values()].filter((d) => d.quantity) };
}
