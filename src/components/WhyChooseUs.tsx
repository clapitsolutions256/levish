const reasons = [
  {
    title: "Original brands",
    text: "Every piece is 100% original, from denim to the layers you wear every day.",
    icon: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z",
  },
  {
    title: "Free shipping",
    text: "Delivery across Pakistan, and free shipping on orders above Rs. 5,000.",
    icon: "M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0",
  },
  {
    title: "7-day exchanges",
    text: "Exchange or return within 7 days of delivery. Damaged or wrong items are replaced or refunded in full.",
    icon: "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15",
  },
];

export function WhyChooseUs() {
  return (
    <section className="mx-auto max-w-[90rem] px-4 py-16 sm:px-6 md:py-20" aria-label="Why choose us">
      <div className="mx-auto mb-10 max-w-2xl text-center">
        <p className="eyebrow mb-2">The Levish promise</p>
        <h2 className="section-heading">Why Choose Us</h2>
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {reasons.map((reason) => (
          <article key={reason.title} className="card-warm p-7">
            <div className="neu-inset mb-5 flex h-14 w-14 items-center justify-center rounded-full text-[var(--sage-deep)]">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={reason.icon} />
              </svg>
            </div>
            <h3 className="section-heading text-[var(--foreground)]">{reason.title}</h3>
            <p className="type-copy mt-2 text-[var(--muted)]">{reason.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
