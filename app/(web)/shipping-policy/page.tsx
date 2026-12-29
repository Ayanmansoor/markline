import { mergeMetadata } from "@/app/layout";
import Link from "next/link";
import { getStoreConfiguration } from "@/Supabase/SupabaseApi";
import { DEFAULT_CONFIGURATION } from "@/Contexts/Configuration.context";
import { getCodFee, getDeliveryRuleRows, isCodEnabled } from "@/lib/pricing";

export const metadata = mergeMetadata({
  title: "Shipping Policy | Markline",
  description:
    "Learn about Markline's Shipping Policy. Carefully handcrafted footwear dispatched within 3 business days, delivery charges, and transit timelines across India.",
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
  openGraph: {
    title: "Shipping Policy | Markline",
    description:
      "Discover Markline's shipping timelines (dispatched within 3 business days), handcrafted quality checks, and transparent delivery charges.",
    url: "https://shopmarkline.in/shipping-policy",
  },
  alternates: {
    canonical: `https://shopmarkline.in/shipping-policy`,
  },
});

export default async function ShippingPolicy() {
  const dbConfig = await getStoreConfiguration();
  const config = dbConfig || DEFAULT_CONFIGURATION;

  const shippingEnabled = Boolean(config.shipping_enabled);
  const freeDeliveryEnabled = Boolean(config.free_delivery_enabled);
  const freeDeliveryMinAmount = Number(config.free_delivery_min_amount || 0);
  const shippingCharge = Number(config.shipping_charge || 0);
  // Rows for the delivery table: fixed charge or slabs, from the CMS
  const deliveryRows = getDeliveryRuleRows(config);
  const isSlabs = String(config.shipping_charge_mode || "").toUpperCase() === "SLABS";
  const codOn = isCodEnabled(config);
  const codFee = getCodFee(config);
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

  return (
    <div className="container mx-auto px-5 lg:px-10 xl:px-20 2xl:px-40 py-8 text-primary">
      <div className="space-y-8">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold tracking-tight">
            Shipping Policy
          </h1>
          <p className="text-muted-foreground mt-2">
            Last Updated: {new Date().toLocaleDateString()}
          </p>
        </div>

        {/* Handcrafted Promise Highlight */}
        <section className="p-5 sm:p-6 rounded-2xl border border-amber-200 bg-amber-50/70 space-y-2">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900">
            Carefully Handcrafted for Every Order
          </h2>
          <p className="text-sm md:text-base text-gray-700 leading-relaxed">
            Every pair of <strong>Markline</strong> footwear is{" "}
            <strong>carefully handcrafted</strong> by skilled artisans to deliver
            lasting comfort, ergonomic support, and refined finishing. Before
            packing, each pair undergoes a thorough multi-point quality check so it
            reaches you in pristine condition.
          </p>
        </section>

        {/* Order Processing & Dispatch */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Order Processing &amp; Dispatch
          </h2>
          <p>
            Because every pair is carefully handcrafted and quality-inspected
            prior to packing, we dispatch all confirmed orders{" "}
            <strong>within 3 business days</strong> of order confirmation.
          </p>
          <p>
            Once your order is dispatched from our facility, you will receive an
            instant dispatch notification with your live tracking link and AWB
            number.
          </p>
        </section>

        {/* Shipping Charges & Delivery Timeline */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Delivery Charges &amp; Timeline
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse mt-2 text-sm md:text-base">
              <thead>
                <tr className="bg-muted">
                  <th className="border p-2.5 text-left">Order Value / Zone</th>
                  <th className="border p-2.5 text-left">Dispatch &amp; Delivery Timeline</th>
                  <th className="border p-2.5 text-left">Delivery Fee</th>
                </tr>
              </thead>
              <tbody>
                {isSlabs && shippingEnabled ? (
                  deliveryRows.map((row) => (
                    <tr key={row.label} className={row.fee === 0 ? "bg-green-50/60 font-medium" : "bg-white font-medium"}>
                      <td className="border p-2.5">{row.label}</td>
                      <td className="border p-2.5">
                        Dispatched within 3 business days · Delivery in 3–5 business days after dispatch
                      </td>
                      <td className={row.fee === 0 ? "border p-2.5 text-green-700 font-semibold" : "border p-2.5 font-semibold"}>
                        {row.fee === 0 ? "FREE" : inr(row.fee)}
                      </td>
                    </tr>
                  ))
                ) : !shippingEnabled ? (
                  <tr className="bg-green-50/60 font-medium">
                    <td className="border p-2.5">All Orders Across India</td>
                    <td className="border p-2.5">
                      Dispatched within 3 business days · Delivery in 3–5 business days after dispatch
                    </td>
                    <td className="border p-2.5 text-green-700 font-semibold">FREE</td>
                  </tr>
                ) : freeDeliveryEnabled ? (
                  <>
                    <tr className="bg-green-50/60 font-medium">
                      <td className="border p-2.5">
                        Orders ₹{freeDeliveryMinAmount.toLocaleString("en-IN")} &amp; Above
                      </td>
                      <td className="border p-2.5">
                        Dispatched within 3 business days · Delivery in 3–5 business days after dispatch
                      </td>
                      <td className="border p-2.5 text-green-700 font-semibold">FREE</td>
                    </tr>
                    <tr className="bg-white font-medium">
                      <td className="border p-2.5">
                        Orders Below ₹{freeDeliveryMinAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="border p-2.5">
                        Dispatched within 3 business days · Delivery in 3–5 business days after dispatch
                      </td>
                      <td className="border p-2.5 font-semibold">
                        ₹{shippingCharge.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr className="bg-white font-medium">
                    <td className="border p-2.5">Standard Delivery Across India</td>
                    <td className="border p-2.5">
                      Dispatched within 3 business days · Delivery in 3–5 business days after dispatch
                    </td>
                    <td className="border p-2.5 font-semibold">
                      ₹{shippingCharge.toLocaleString("en-IN")}
                    </td>
                  </tr>
                )}
                <tr className="bg-amber-50/60 font-medium">
                  <td className="border p-2.5">Remote / Out-of-Zone Regions</td>
                  <td className="border p-2.5">
                    Dispatched within 3 business days · Delivery in 5–7 business days after dispatch
                  </td>
                  <td className="border p-2.5 text-amber-800">
                    {!shippingEnabled
                      ? "FREE"
                      : isSlabs
                        ? "Same as the order value rows above"
                        : `₹${shippingCharge.toLocaleString("en-IN")} (or FREE above ₹${freeDeliveryMinAmount.toLocaleString("en-IN")})`}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-sm md:text-base">
            {isSlabs && shippingEnabled ? (
              <>
                The delivery fee depends on your order value, as shown in the table above. All applicable delivery charges are clearly shown at checkout before payment.
              </>
            ) : !shippingEnabled ? (
              <>
                We currently offer <strong>Free Standard Delivery</strong> on all orders across serviceable pincodes in India.
              </>
            ) : freeDeliveryEnabled ? (
              <>
                Orders of <strong>₹{freeDeliveryMinAmount.toLocaleString("en-IN")} or more</strong> qualify for{" "}
                <strong>FREE Delivery</strong>. For orders below{" "}
                <strong>₹{freeDeliveryMinAmount.toLocaleString("en-IN")}</strong>, a flat delivery fee of{" "}
                <strong>₹{shippingCharge.toLocaleString("en-IN")}</strong> applies. All applicable delivery charges are clearly shown at checkout before payment.
              </>
            ) : (
              <>
                A flat standard delivery fee of{" "}
                <strong>₹{shippingCharge.toLocaleString("en-IN")}</strong> applies to orders across serviceable pincodes in India and is clearly shown at checkout before payment.
              </>
            )}
          </p>
        </section>

        {codOn && codFee > 0 && (
          <p className="text-sm md:text-base -mt-4">
            <strong>Cash on Delivery:</strong> an extra fee of <strong>{inr(codFee)}</strong> applies to Cash on Delivery orders and is shown at checkout.
          </p>
        )}

        {/* Order Tracking */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Order Tracking
          </h2>
          <p>
            Once your order is dispatched within 3 business days, you will receive
            your courier tracking link and AWB number via{" "}
            <strong>Email, SMS, or WhatsApp</strong>. You can track your package
            anytime from your{" "}
            <Link href="/user" className="text-primary font-semibold underline">
              My Orders
            </Link>{" "}
            section.
          </p>
        </section>

        {/* Shipping Restrictions */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Shipping Restrictions
          </h2>
          <ul className="flex flex-col gap-1.5 text-base list-disc list-inside">
            <li>We currently ship to all serviceable postal pincodes across India.</li>
            <li>We do not deliver to P.O. Boxes or APO/FPO military addresses.</li>
            <li>Deliveries to remote or out-of-zone areas may require 1–2 extra transit days.</li>
          </ul>
        </section>

        {/* Lost / Delayed */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Delayed, Damaged, or Transit Issues
          </h2>
          <p>
            While we partner with reliable courier networks across India,
            occasional delays may happen due to weather conditions, festive
            surges, or regional transit restrictions.
          </p>
          <ul className="flex flex-col gap-1 text-base list-disc list-inside">
            <li>Please allow 1–2 additional business days during peak or festive periods.</li>
            <li>
              If you receive a defective, damaged, or wrong product, please raise a
              request within <strong>2 days of delivery</strong> by emailing{" "}
              <Link href="mailto:stylemarkline@gmail.com" className="text-primary font-semibold underline">
                stylemarkline@gmail.com
              </Link>{" "}
              with your Order ID and unboxing/issue photos or video.
            </li>
          </ul>
        </section>

        {/* Notice for Return & Refund Policy */}
        <section className="p-5 border rounded-lg bg-secondary space-y-2">
          <h3 className="text-xl font-semibold">Looking for Return or Refund details?</h3>
          <p className="text-sm md:text-base">
            Returns are accepted within <strong>2 days of delivery</strong>{" "}
            for defective items, wrong items, or size / fit issues. For size / fit returns the actual
            delivery, return pickup and payment gateway charges are deducted; defective or wrong items
            get a full refund. Visit our{" "}
            <Link href="/return-policy" className="text-primary font-bold underline">
              Return &amp; Refund Policy
            </Link>{" "}
            for full details.
          </p>
        </section>

        {/* Contact Us */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Contact &amp; Customer Support
          </h2>
          <p>
            For any shipping or delivery queries, our team is happy to assist you:
          </p>
          <address className="not-italic text-base flex flex-col gap-1.5">
            <p>
              <strong>Email:</strong>{" "}
              <Link href="mailto:stylemarkline@gmail.com" className="text-primary font-medium underline">
                stylemarkline@gmail.com
              </Link>
            </p>
            <p>
              <strong>Phone Helpline:</strong>{" "}
              <Link href="tel:+919703456322" className="text-primary font-medium underline">
                +91 9703456322
              </Link>{" "}
              /{" "}
              <Link href="tel:+919769020660" className="text-primary font-medium underline">
                +91 9769020660
              </Link>
            </p>
            <p>
              <strong>Support Hours:</strong> Monday to Sunday | 10:00 AM – 06:00 PM IST
            </p>
            <p>
              <strong>Office Address:</strong> ROOM NO 165 INDRA NAGAR, NR-BARMA SHEEL RAILWAY LINE, KURLA EAST, NEHRU NAGAR, MUMBAI 400024, MAHARASHTRA, INDIA
            </p>
          </address>
        </section>
      </div>
    </div>
  );
}
