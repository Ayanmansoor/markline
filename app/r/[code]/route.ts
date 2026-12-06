import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { hashVisitorToken } from "@/lib/referrals";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const origin = request.nextUrl.origin;
  const fallbackUrl = new URL("/", origin);

  try {
    const { code } = await context.params;
    const referralCode = (code || "").trim();

    if (!referralCode) {
      return NextResponse.redirect(fallbackUrl);
    }

    const { data: link, error: linkErr } = await mysupabase
      .from("creator_referral_links")
      .select("id, referral_code, destination_url, attribution_days, is_active, assignment_id")
      .eq("referral_code", referralCode)
      .eq("is_active", true)
      .maybeSingle();

    if (linkErr || !link) {
      return NextResponse.redirect(fallbackUrl);
    }

    const { data: assignment, error: assignErr } = await mysupabase
      .from("creator_product_assignments")
      .select("id, creator_id, product_id, is_active")
      .eq("id", link.assignment_id)
      .maybeSingle();

    if (assignErr || !assignment || assignment.is_active === false || !assignment.creator_id) {
      return NextResponse.redirect(fallbackUrl);
    }

    const { data: creator } = await mysupabase
      .from("creators")
      .select("id, status")
      .eq("id", assignment.creator_id)
      .maybeSingle();

    if (!creator || (creator.status && String(creator.status).toLowerCase() !== "approved")) {
      return NextResponse.redirect(fallbackUrl);
    }

    const existingVisitorToken = request.cookies.get("mkl_ref_visitor")?.value;
    const rawVisitorToken = existingVisitorToken || crypto.randomBytes(32).toString("hex");
    const visitorTokenHash = hashVisitorToken(rawVisitorToken);

    const attributionDays = Math.max(1, Number(link.attribution_days || 30));
    const clickedAt = new Date();
    const expiresAt = new Date(clickedAt.getTime() + attributionDays * 24 * 60 * 60 * 1000);

    const { user } = await getAuthenticatedUser(request);

    let redirectTarget = fallbackUrl;
    if (link.destination_url) {
      try {
        const parsedDest = new URL(link.destination_url, origin);
        if (parsedDest.origin === origin || parsedDest.hostname.endsWith("shopmarkline.in")) {
          redirectTarget = parsedDest;
        }
      } catch {
        redirectTarget = fallbackUrl;
      }
    }

    await mysupabase.from("creator_referral_clicks").insert({
      creator_id: assignment.creator_id,
      referral_link_id: link.id,
      visitor_token_hash: visitorTokenHash,
      clicked_at: clickedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
      landing_url: redirectTarget.toString().slice(0, 500),
      user_id: user?.id ?? null,
    });

    const response = NextResponse.redirect(redirectTarget);
    response.cookies.set("mkl_ref_visitor", rawVisitorToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: attributionDays * 24 * 60 * 60,
    });

    return response;
  } catch (err) {
    console.error("[GET /r/[code]] Referral redirect error:", err);
    return NextResponse.redirect(fallbackUrl);
  }
}

