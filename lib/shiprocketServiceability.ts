import { mysupabase } from "@/Supabase/SupabaseConfig";

/**
 * Shiprocket pincode check, shared by the product page ("Check Delivery Date",
 * /api/check-serviceability) and the Magic Checkout shipping URL (/api/magic/shipping-info).
 *
 * The Shiprocket login token is read from the database (kept fresh by the CMS cron).
 * Pickup pincode: SHIPROCKET_PICKUP_PINCODE, else the CMS default warehouse (warehouses.is_default).
 */

const SHIPROCKET_SERVICEABILITY_URL = "https://apiv2.shiprocket.in/v1/external/courier/serviceability/";

// Warm serverless memory caches
let cachedToken: { value: string; expiresAt: number } | null = null;
let cachedPickup: { value: string | null; expiresAt: number } | null = null;
const resultCache = new Map<string, { value: ServiceabilityResult; expiresAt: number }>();
const RESULT_TTL_MS = 10 * 60 * 1000;

/** An active (non-expired) Shiprocket bearer token, or null. */
export async function getValidShiprocketToken(): Promise<string | null> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;

  try {
    const now = new Date().toISOString();
    const { data: tokenData, error: tokenError } = await mysupabase
      .from("shiprocket_token")
      .select("token_value, expires_at")
      .gte("expires_at", now)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!tokenError && tokenData?.token_value) {
      const expMs = tokenData.expires_at ? new Date(tokenData.expires_at).getTime() - 60000 : Date.now() + 3600000;
      cachedToken = { value: tokenData.token_value, expiresAt: expMs };
      return tokenData.token_value;
    }

    // Fallback: legacy shiprocket table
    const { data: legacyData, error: legacyError } = await mysupabase
      .from("shiprocket")
      .select("token_value, expires_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!legacyError && legacyData?.token_value) {
      const expDate = legacyData.expires_at ? new Date(legacyData.expires_at) : null;
      if (!expDate || expDate > new Date()) {
        cachedToken = {
          value: legacyData.token_value,
          expiresAt: expDate ? expDate.getTime() - 60000 : Date.now() + 3600000,
        };
        return legacyData.token_value;
      }
    }
    return null;
  } catch (err) {
    console.error("Error reading Shiprocket token from database:", err);
    return null;
  }
}

/** Pickup pincode: env first, then the CMS default warehouse. Null when neither is set. */
export async function getPickupPincode(): Promise<string | null> {
  const fromEnv = String(process.env.SHIPROCKET_PICKUP_PINCODE || "").trim();
  if (/^\d{6}$/.test(fromEnv)) return fromEnv;
  if (cachedPickup && Date.now() < cachedPickup.expiresAt) return cachedPickup.value;

  let value: string | null = null;
  try {
    const { data } = await mysupabase
      .from("warehouses")
      .select("pincode")
      .eq("is_default", true)
      .limit(1)
      .maybeSingle();
    const pin = String(data?.pincode ?? "").trim();
    value = /^\d{6}$/.test(pin) ? pin : null;
  } catch (err) {
    console.error("Could not read the default warehouse pincode:", err);
  }
  cachedPickup = { value, expiresAt: Date.now() + 10 * 60 * 1000 };
  return value;
}

export type ServiceabilityResult =
  /** Shiprocket answered */
  | { status: "ok"; serviceable: boolean; codAvailable: boolean }
  /** No answer (no token, no pickup pincode, timeout, Shiprocket error) */
  | { status: "unknown"; reason: string };

/**
 * Can a courier deliver to this pincode, and is COD possible there?
 * Never throws. Results are cached for 10 minutes per pickup + delivery pincode.
 */
export async function checkPincodeServiceability(
  deliveryPincode: string,
  { timeoutMs = 2500, weightKg = 0.5 }: { timeoutMs?: number; weightKg?: number } = {}
): Promise<ServiceabilityResult> {
  const pin = String(deliveryPincode || "").trim();
  if (!/^[1-9]\d{5}$/.test(pin)) return { status: "ok", serviceable: false, codAvailable: false };

  const pickup = await getPickupPincode();
  if (!pickup) return { status: "unknown", reason: "no pickup pincode (set a default warehouse in the CMS)" };

  const key = `${pickup}:${pin}`;
  const cached = resultCache.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.value;

  const token = await getValidShiprocketToken();
  if (!token) return { status: "unknown", reason: "no active Shiprocket token" };

  // cod=1 lists couriers with their COD flag; a pincode with only prepaid couriers still shows them
  const url = `${SHIPROCKET_SERVICEABILITY_URL}?pickup_postcode=${pickup}&delivery_postcode=${pin}&weight=${weightKg}&cod=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    const data: any = await response.json().catch(() => null);

    if (response.status === 401 || response.status === 403) {
      // Forget the rejected token so the next request reads the newest one (the CMS signs in again)
      if (cachedToken?.value === token) cachedToken = null;
      return { status: "unknown", reason: `Shiprocket login rejected (${response.status})` };
    }
    if (response.status >= 500 || !data) {
      return { status: "unknown", reason: `Shiprocket error ${response.status}` };
    }

    const couriers: any[] = data?.data?.available_courier_companies || [];
    const value: ServiceabilityResult = {
      status: "ok",
      serviceable: couriers.length > 0,
      codAvailable: couriers.some((c: any) => Number(c?.cod) === 1),
    };
    resultCache.set(key, { value, expiresAt: Date.now() + RESULT_TTL_MS });
    return value;
  } catch (err: any) {
    return { status: "unknown", reason: err?.name === "AbortError" ? `Shiprocket timeout (${timeoutMs} ms)` : `Shiprocket request failed: ${err?.message || err}` };
  } finally {
    clearTimeout(timer);
  }
}
