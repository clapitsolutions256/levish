import type { ComponentProps } from "react";
import { ProductCard } from "@/components/ProductCard";
import { ComingSoon } from "@/components/ComingSoon";
import type { Product } from "@/types";

/** Product count and grid for a listing page, or a coming-soon note when it is empty. */
export function ProductList({
  products,
  heading,
  empty,
  byColour = false,
}: {
  products: Product[];
  heading: string;
  empty?: ComponentProps<typeof ComingSoon>;
  /** One card per colour in stock, so a single product in many colours fills the page. */
  byColour?: boolean;
}) {
  if (products.length === 0) {
    return (
      <ComingSoon
        title={`${heading} are on their way`}
        text={`We're putting together a new range of ${heading.toLowerCase()}. Check back soon.`}
        {...empty}
      />
    );
  }
  const cards = products.flatMap((product): { product: Product; color?: string }[] => {
    const colours = byColour
      ? [...new Set((product.variants ?? []).filter((variant) => variant.stock > 0).map((variant) => variant.color))].filter(Boolean)
      : [];
    return colours.length > 1 ? colours.map((color) => ({ product, color })) : [{ product, color: undefined }];
  });
  const count = byColour ? cards.length : products.length;
  const unit = byColour && cards.length > products.length ? "style" : "product";
  return (
    <>
      <p className="text-sm text-[var(--muted)] mb-6">
        {count} {unit}
        {count !== 1 ? "s" : ""}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
        {cards.map(({ product, color }, i) => (
          <ProductCard key={color ? `${product.id}-${color}` : product.id} product={product} color={color} index={i} priority={i < 4} />
        ))}
      </div>
    </>
  );
}
