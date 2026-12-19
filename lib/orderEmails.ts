import { mysupabase } from "@/Supabase/SupabaseConfig";
import { sendOrderConfirmationEmails } from "@/lib/email";

const FULL_ORDER_SELECT = `
  *,
  address:address_id(*),
  order_items(
    *,
    product:product_id(*),
    variant:variant_id(*)
  )
`;

export async function fetchFullOrder(orderId: string) {
  const { data, error } = await mysupabase
    .from("orders")
    .select(FULL_ORDER_SELECT)
    .eq("id", orderId)
    .maybeSingle();
  if (error) console.error(`Could not load order ${orderId}:`, error);
  return data;
}

/**
 * Sends the confirmation to the customer and the new-order alert to the admin.
 * Everything except the email address is read from the saved order. Never throws.
 */
export async function sendOrderEmails(orderId: string, customerEmail?: string | null): Promise<void> {
  try {
    const order = await fetchFullOrder(orderId);
    if (!order) {
      console.error(`[Order Email] Order ${orderId} could not be loaded. No email sent.`);
      return;
    }
    if (!customerEmail) {
      console.warn(`[Order Email] No customer email for order ${orderId}. Only the admin is notified.`);
    }

    const items: any[] = order.order_items || [];
    const address = order.address || {};

    await sendOrderConfirmationEmails({
      orderId: String(order.id),
      userEmail: customerEmail || undefined,
      // address.name is a label such as "Home", not the customer's name
      userName: address.recipientName || undefined,
      userPhone: address.recipientPhone || undefined,
      productNames: items.map((item) => item.product?.name || "Markline Product"),
      quantity: items.map((item) => item.quantity || 1),
      grandTotal: Number(order.grand_total),
      address: [address.full_address, address.landmark].filter(Boolean).join(", "),
      city: address.city || "",
      state: address.state_name || "",
      pin: String(address.pin_code ?? ""),
      isCod: order.order_mode === "CASH",
    });
  } catch (error) {
    console.error(`[Order Email] Failed for order ${orderId}:`, error);
  }
}
