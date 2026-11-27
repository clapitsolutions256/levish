import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Exchange & Return Policy",
  description:
    "Exchange or return Levish items within 7 days of delivery. Damaged, defective or incorrect products are replaced or refunded in full.",
  path: "/returns",
});

// The policy as Levish publishes it. Each section is a heading and its points.
const sections: { num: string; title: string; points: ReactNode[] }[] = [
  {
    num: "01",
    title: "Exchange Policy",
    points: [
      <>Customers may request an exchange within <strong>7 days of delivery</strong>.</>,
      "Exchanges are accepted only for unused, unworn, unwashed products with original tags and packaging intact.",
      <><strong>Double delivery charges apply to all customer-requested exchanges</strong>, covering the return shipment and delivery of the replacement product.</>,
      "Any price difference between products must be paid by the customer.",
    ],
  },
  {
    num: "02",
    title: "Return & Refund Policy",
    points: [
      <>Returns must be requested within <strong>7 days of delivery</strong>.</>,
      <>A <strong>30% deduction from the product price</strong> will apply to approved change-of-mind returns.</>,
      <>The remaining <strong>70% will be refunded</strong> after the returned product passes our quality inspection.</>,
      "Original delivery charges are non-refundable, and customers must bear return shipping costs.",
    ],
  },
  {
    num: "03",
    title: "Damaged, Defective or Incorrect Products",
    points: [
      "If you receive a damaged, defective or incorrect product, please contact LEVISH with photographs and your order details within 48 hours of delivery.",
      <>Once verified, LEVISH will arrange an appropriate replacement or refund <strong>without the 30% deduction or double delivery charges</strong>, in accordance with applicable consumer rights.</>,
    ],
  },
  {
    num: "04",
    title: "Return Conditions",
    points: [
      "Returned products must be in original, resalable condition. Items showing signs of use, washing, damage caused by the customer or removed tags may be refused, except where consumer protection laws require a remedy.",
    ],
  },
  {
    num: "05",
    title: "Refund Processing",
    points: ["Approved refunds will be processed through an available payment method after the returned product has been received and inspected."],
  },
  {
    num: "06",
    title: "Contact Us",
    points: [
      <>
        For exchange or return requests, contact our customer support team through{" "}
        <Link href="/contact" className="font-medium text-[var(--accent)] underline underline-offset-2">
          www.levish.store
        </Link>{" "}
        with your order number and reason for the request.
      </>,
    ],
  },
];

export default function ReturnsPage() {
  return (
    <div className="bg-warm-radial">
      <section className="bg-[var(--sage-tint)] py-16 md:py-20 border-b border-[var(--sage-line)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <p className="eyebrow mb-3 animate-fade-down">Levish</p>
          <h1 className="section-heading animate-fade-up">Exchange &amp; Return Policy</h1>
          <p className="type-copy mt-4 text-[var(--muted)] animate-fade-up animation-delay-100">
            At <strong className="text-[var(--foreground)]">LEVISH</strong>, we are committed to providing premium-quality products and a
            transparent shopping experience. Please review our exchange and return policy before placing an order.
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="space-y-5">
          {sections.map((section) => (
            <section key={section.num} className="card-warm p-6 md:p-8 animate-fade-up">
              <div className="flex items-baseline gap-3">
                <span className="text-2xl font-serif font-semibold text-[var(--accent-soft)]">{section.num}</span>
                <h2 className="section-heading text-[var(--foreground)]">{section.title}</h2>
              </div>
              <ul className="mt-4 space-y-2.5">
                {section.points.map((point, i) => (
                  <li key={i} className="type-copy flex gap-3 text-[var(--muted)]">
                    <span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <p className="type-copy mt-10 text-center font-semibold text-[var(--foreground)] animate-fade-up">
          By placing an order, customers acknowledge this policy, subject to applicable consumer protection laws.
        </p>
        <p className="mt-3 text-center font-serif text-lg text-[var(--muted)] animate-fade-up">LEVISH — Be Exclusive. Be Elegant.</p>

        <div className="mt-10 text-center animate-fade-up">
          <Link href="/contact" className="btn-primary">
            Request an Exchange or Return
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </Link>
        </div>
      </div>
    </div>
  );
}
