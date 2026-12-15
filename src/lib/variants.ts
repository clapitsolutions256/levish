import { MAX_PRODUCT_IMAGES } from "@/lib/productImageLimits";

export type ProductVariant = {
  size: string;
  color: string;
  stock: number;
};

export type ColorGallery = {
  color: string;
  images: string[];
};

export function normalizeVariants(input: unknown): ProductVariant[] {
  if (!Array.isArray(input)) return [];
  const merged = new Map<string, ProductVariant>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const size = String(row.size ?? "").trim().slice(0, 40);
    const color = String(row.color ?? "").trim().slice(0, 40);
    const stock = Math.max(0, Math.min(9999, Math.floor(Number(row.stock) || 0)));
    if (!size && !color) continue;
    const key = `${size.toLowerCase()}|${color.toLowerCase()}`;
    const existing = merged.get(key);
    if (existing) existing.stock = Math.min(9999, existing.stock + stock);
    else merged.set(key, { size, color, stock });
  }
  // Room for a set: 7 colours x 6 top sizes x 6 bottom sizes.
  return [...merged.values()].slice(0, 300);
}

// Sets sell a top and a bottom together. Each size is stored as "Top / Bottom" (e.g. "M / 30")
// and shoppers pick the two halves separately.
const PAIR = " / ";

export function hasPairedSizes(variants: ProductVariant[] | undefined) {
  return Boolean(variants?.length) && variants!.every((variant) => variant.size.includes(PAIR));
}

export function splitPairedSize(size: string) {
  const [top = "", bottom = ""] = size.split(PAIR);
  return { top: top.trim(), bottom: bottom.trim() };
}

export function joinPairedSize(top: string, bottom: string) {
  return `${top}${PAIR}${bottom}`;
}

export function colorLabel(variants: ProductVariant[], fallback = "") {
  const colors = [...new Set(variants.map((variant) => variant.color.trim()).filter(Boolean))];
  if (colors.length) return colors.join(" / ");
  return fallback.trim() || "—";
}

export function lineStock(product: { variants?: ProductVariant[] }, size?: string, color?: string) {
  if (!product.variants?.length) return null;
  return findVariant(product.variants, size ?? "", color ?? "")?.stock ?? 0;
}

export function findVariant(variants: ProductVariant[], size: string, color: string) {
  const wantedSize = size.trim().toLowerCase();
  const wantedColor = color.trim().toLowerCase();
  return variants.find(
    (variant) => variant.size.toLowerCase() === wantedSize && variant.color.toLowerCase() === wantedColor
  );
}

export function totalStock(variants: ProductVariant[] | undefined) {
  return (variants ?? []).reduce((sum, variant) => sum + variant.stock, 0);
}

export function isSold(product: { variants?: ProductVariant[] }) {
  return Boolean(product.variants?.length) && totalStock(product.variants) < 1;
}

/** Colors keep the order they were added in; sizes come back sorted (see sortSizes). */
export function uniqueValues(variants: ProductVariant[], key: "size" | "color") {
  const values = [...new Set(variants.map((variant) => variant[key]).filter(Boolean))];
  return key === "size" ? sortSizes(values) : values;
}

const LETTER_SIZES = ["xxs", "xs", "s", "m", "l", "xl", "xxl", "xxxl", "4xl", "5xl"];
const LETTER_ALIASES: Record<string, string> = { small: "s", medium: "m", large: "l", "extra small": "xs", "extra large": "xl", "2xl": "xxl", "3xl": "xxxl" };

// Numbers first, smallest to largest, with bra cups after the band (32, 32A, 32B, 34…); then
// XXS…5XL (Small/Medium/Large count as S/M/L); then anything else, such as Free Size, A to Z.
function sizeKey(part: string): [number, number, string] {
  const value = part.trim().toLowerCase().replace(/\s+/g, " ");
  const letter = LETTER_SIZES.indexOf(LETTER_ALIASES[value] ?? value);
  if (letter >= 0) return [1, letter, ""];
  const numbered = value.match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/);
  if (numbered) return [0, Number(numbered[1]), numbered[2]];
  return [2, 0, value];
}

/** Orders sizes the way a shopper reads them; a set's "Top / Bottom" sizes sort by top, then bottom. */
export function compareSizes(a: string, b: string) {
  const left = a.split(PAIR);
  const right = b.split(PAIR);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const [groupA, rankA, restA] = sizeKey(left[i] ?? "");
    const [groupB, rankB, restB] = sizeKey(right[i] ?? "");
    if (groupA !== groupB) return groupA - groupB;
    if (rankA !== rankB) return rankA - rankB;
    const text = restA.localeCompare(restB);
    if (text) return text;
  }
  return 0;
}

export function sortSizes(sizes: string[]) {
  return [...sizes].sort(compareSizes);
}

export function normalizeColorImages(input: unknown): ColorGallery[] {
  if (!Array.isArray(input)) return [];
  const merged = new Map<string, ColorGallery>();
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const color = String(row.color ?? "").trim().slice(0, 40);
    if (!color) continue;
    const images = (Array.isArray(row.images) ? row.images : [])
      .map((image) => String(image).trim())
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);
    const key = color.toLowerCase();
    const existing = merged.get(key);
    if (existing) existing.images = [...new Set([...existing.images, ...images])].slice(0, MAX_PRODUCT_IMAGES);
    else merged.set(key, { color, images });
  }
  // Room for a range sold as one product in many designs (the night suits come in 31).
  return [...merged.values()].slice(0, 40);
}

export function galleryFor(product: { image: string; images?: string[]; colorImages?: ColorGallery[] }, color?: string) {
  const match = color
    ? product.colorImages?.find((item) => item.color.toLowerCase() === color.trim().toLowerCase() && item.images.length)
    : undefined;
  if (match) return match.images;
  const shared = (product.images?.length ? product.images : [product.image]).filter(Boolean);
  return shared;
}
