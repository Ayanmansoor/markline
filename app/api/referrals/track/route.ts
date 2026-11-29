import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/authHelper";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const cmsUrl = process.env.CMS_API_BASE_URL?.replace(/\/$/, "");

    if (!cmsUrl) {
      console.error("[/api/referrals/track] CMS_API_BASE_URL is not set", cmsUrl);
      return NextResponse.json(
        { success: false, error: "CMS_API_BASE_URL not set" },
        { status: 500 }
      );
    }

    // Optionally resolve logged-in user from session cookies / Bearer token (null if guest)
    const { user } = await getAuthenticatedUser(request);
    const userId = user?.id ?? null;

    // Forward existing mkl_ref_visitor cookie if present so CMS can reuse it
    const cookieHeader = request.headers.get("cookie") || "";
    const targetUrl = `${cmsUrl}/api/referrals/track`;

    const cmsRes = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
      body: JSON.stringify({
        rt: body?.rt,
        landing_url: body?.landing_url,
        user_id: userId,
      }),
    });

    const data = await cmsRes
      .json()
      .catch(() => ({ success: false, error: "Invalid CMS response" }));

    if (!cmsRes.ok) {
      console.error("[/api/referrals/track] CMS returned error:", {
        status: cmsRes.status,
        targetUrl,
        data,
      });
    }

    const response = NextResponse.json(data, { status: cmsRes.status });

    // Persist the HttpOnly mkl_ref_visitor cookie on shopmarkline.in
    const setCookie = cmsRes.headers.get("set-cookie");
    if (setCookie) {
      response.headers.set("set-cookie", setCookie);
    }

    return response;
  } catch (err: unknown) {
    console.error("[/api/referrals/track] Proxy error:", err);
    const message = err instanceof Error ? err.message : "Tracking failed";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

