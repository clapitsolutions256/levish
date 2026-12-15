"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { APP_DOWNLOAD_URL } from "@/data/app";

// The app is an Android APK; an iPhone cannot install it, so the button stays off there.
const noChange = () => () => {};
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** "Download app" in the bottom-left corner, opposite the WhatsApp bubble; it downloads the Levish Android app. */
export function DownloadAppButton() {
  const pathname = usePathname();
  // Shown only once the browser is known, so iPhones never see it flash.
  const hidden = useSyncExternalStore(noChange, isIos, () => true);
  // The same pages as the WhatsApp bubble: none on admin, cart and checkout, and none on phones on product pages.
  if (hidden || ["/admin", "/cart", "/checkout"].some((path) => pathname.startsWith(path))) return null;

  return (
    <a
      href={APP_DOWNLOAD_URL}
      download="Levish.apk"
      aria-label="Download the Levish app for Android"
      className={`${pathname.startsWith("/product/") ? "max-md:hidden " : ""}fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-4 z-30 flex h-12 items-center gap-2 rounded-full bg-[var(--accent)] pl-3 pr-4 text-white shadow-[0_8px_24px_rgba(11,11,11,0.28)] transition hover:bg-[var(--accent-hover)] hover:!text-white md:left-6 md:h-14 md:pl-4 md:pr-5 lg:bottom-6`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--sage)] text-[var(--accent)] md:h-8 md:w-8" aria-hidden="true">
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" />
        </svg>
      </span>
      <span className="text-sm font-semibold leading-none">Download app</span>
    </a>
  );
}
