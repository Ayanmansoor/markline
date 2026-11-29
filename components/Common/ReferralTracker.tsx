"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

export function ReferralTracker() {
  const searchParams = useSearchParams();
  const trackedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const rt = searchParams.get("rt");
    if (!rt || trackedTokenRef.current === rt) return;

    trackedTokenRef.current = rt;

    fetch("/api/referrals/track", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rt,
        landing_url: window.location.href,
      }),
    }).catch(() => {
      // Never block storefront UX if tracking fails
    });
  }, [searchParams]);

  return null;
}

