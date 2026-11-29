import { cookies } from "next/headers";

/**
 * Attributes a confirmed (PAID) order to a creator via the CMS internal endpoint.
 * Never throws so payment confirmation / webhook processing is never blocked.
 */
export async function triggerCreatorOrderAttribution(
  orderId: string,
  visitorTokenOverride?: string
): Promise<void> {
  try {
    const cmsUrl = process.env.CMS_API_BASE_URL?.replace(/\/$/, "");
    const internalSecret = process.env.CREATOR_ATTRIBUTION_SECRET;
    if (!cmsUrl || !internalSecret || !orderId) return;

    let visitorToken = visitorTokenOverride;
    if (!visitorToken) {
      try {
        const cookieStore = await cookies();
        visitorToken = cookieStore.get("mkl_ref_visitor")?.value;
      } catch {
        // cookies() is unavailable outside a request/cookie context (e.g. webhook without override)
      }
    }

    if (!visitorToken) return;

    const res = await fetch(`${cmsUrl}/api/referrals/attribute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": internalSecret,
        "x-visitor-token": visitorToken,
      },
      body: JSON.stringify({ order_id: orderId }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      console.error("[triggerCreatorOrderAttribution] CMS returned error:", {
        status: res.status,
        orderId,
        data,
      });
    }
  } catch (err) {
    console.error("[triggerCreatorOrderAttribution] Failed:", err);
  }
}

