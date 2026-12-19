import { mysupabase } from "@/Supabase/SupabaseConfig";

/** Returns a whole number of 1 or more, or null when the value is not a valid quantity. */
export function parseQuantity(value: unknown): number | null {
  if (value === undefined || value === null) return 1;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const quantity = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 1 ? quantity : null;
}

/** True only when the address exists and is saved under this user. */
export async function addressBelongsToUser(addressId: unknown, userId: string): Promise<boolean> {
  if (!addressId) return false;
  const { data, error } = await mysupabase
    .from("address")
    .select("id")
    .eq("id", addressId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("Error checking address owner:", error);
  return Boolean(data);
}
