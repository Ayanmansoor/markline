import React from 'react'
import Link from 'next/link';
import { mergeMetadata } from '@/app/layout';
export const metadata = mergeMetadata({
    title: "Return Policy | Markline",
    description:
        "Read Markline’s return policy to learn about eligibility, timeframes, and conditions for returning or exchanging your purchase.",
    robots: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
    },
    openGraph: {
        title: "Return Policy | Markline",
        description:
            "We want you to love your purchase. Review our return policy to ensure a smooth return or exchange process.",
        url: "https://shopmarkline.in/return-policy",
    },
    alternates: {
        canonical: `https://shopmarkline.in/return-policy`,
    },
});

function Returnpolicy() {
    const date = new Date().toLocaleDateString()
    return (
        <div className="container mx-auto px-5 md:px-5 py-8 text-gray-800">
            <div className="space-y-8">
                {/* Header */}
                <div className="text-center mb-10">
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                        Return & Exchange Policy
                    </h1>
                    <p className="text-muted-foreground mt-2">
                        Last Updated: {date}
                    </p>
                </div>

                {/* Introduction */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Introduction
                    </h2>
                    <p className="text-sm md:text-base">
                        At <strong>Markline</strong>, every pair of footwear is carefully
                        handcrafted to deliver the perfect balance of style, comfort, and
                        durability. Since our products are made with precision and attention
                        to detail, we follow a transparent and fair return and exchange policy
                        to ensure the best experience for our customers.
                    </p>
                </section>

                {/* Return Conditions */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Eligibility for Returns & Exchanges
                    </h2>

                    <p className="text-sm md:text-base">
                        Returns or exchanges are accepted <strong>only</strong> for the following reasons:
                    </p>

                    <ul className="list-disc list-inside text-sm md:text-base">
                        <li><strong>Defective Product:</strong> Item received with a manufacturing defect or transit damage</li>
                        <li><strong>Wrong Product:</strong> Incorrect product or color delivered</li>
                        <li><strong>Size Issue:</strong> Incorrect size delivered or fit mismatch</li>
                    </ul>

                    <p className="text-sm md:text-base">
                        All return or exchange requests must also meet these conditions:
                    </p>

                    <ul className="list-disc list-inside text-sm md:text-base">
                        <li>The product must be unused, unworn, and in original condition</li>
                        <li>
                            Original packaging, tags, box, and labels must be intact
                        </li>
                        <li>
                            The request must be raised within{" "}
                            <strong>2 days (48 hours)</strong> of delivery
                        </li>
                        <li>
                            Valid unboxing video or clear photo proof must be provided
                        </li>
                    </ul>

                    <p className="text-sm md:text-base">
                        Please note: Products showing signs of wear, damage due to misuse,
                        or requests raised for reasons other than defective product, wrong product,
                        or size issue will not be eligible for return or exchange.
                    </p>
                </section>

                {/* Non-Returnable */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Non-Returnable Items
                    </h2>

                    <p className="text-sm md:text-base">
                        The following items are not eligible for return or exchange:
                    </p>

                    <ul className="list-disc list-inside text-sm md:text-base">
                        <li>Sale or discounted products</li>
                        <li>Customized or special-order footwear</li>
                        <li>Products damaged due to regular wear and tear</li>
                    </ul>
                </section>

                {/* Return Process */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Return / Exchange Process
                    </h2>

                    <p className="text-sm md:text-base">
                        To initiate a return or exchange:
                    </p>

                    <ol className="list-decimal list-inside text-sm md:text-base">
                        <li>
                            Log in and go to{" "}
                            <Link href="/user" className="text-primary underline">My Orders</Link>, open the order, and click{" "}
                            <strong>&quot;Request Return&quot;</strong>
                        </li>
                        <li>
                            Raise the request within <strong>2 days (48 hours)</strong> of delivery.
                            Requests after 2 days are not accepted
                        </li>
                        <li>
                            Choose the reason, describe the issue, and upload <strong>2–5 clear photos</strong>{" "}
                            (the whole item, the damaged area, and the label/tag)
                        </li>
                        <li>
                            Our team will review your request within <strong>24–48 hours</strong> and email you the result
                        </li>
                    </ol>

                    <p className="text-sm md:text-base">
                        If approved, a return pickup will be arranged.
                    </p>

                    <Link
                        href="/user"
                        className="inline-flex items-center justify-center bg-gray-900 hover:bg-black text-white px-6 py-3 rounded-lg font-semibold text-sm transition-all active:scale-95"
                    >
                        Request a return from your orders
                    </Link>
                </section>

                {/* Exchange Policy */}
                <section className="space-y-4">
                    <h2 className="text-lg md:text-2xl font-semibold tracking-tight">
                        Exchange Policy
                    </h2>

                    <p className="text-sm md:text-base">
                        As a handcrafted footwear brand, <strong>Markline prioritizes exchanges
                            over refunds</strong>. If you receive a defective, damaged, or incorrect
                        product, we will replace it with the same product or offer an exchange
                        of equal value, subject to availability.
                    </p>
                </section>

                {/* Refund Policy */}
                <section className="space-y-4">
                    <h2 className="text-lg md:text-2xl font-semibold tracking-tight">
                        Refund Policy
                    </h2>

                    <p className="text-sm md:text-base">
                        Refunds are issued only after the returned product is received at our facility
                        and passes physical quality inspection. Approved refunds will be processed to
                        the original payment method (or bank/UPI for COD orders) within{" "}
                        <strong>5–7 business days</strong> after product inspection.
                    </p>
                    <p className="text-sm md:text-base">
                        <strong>Non-Refundable Charges:</strong> Only the{" "}
                        <strong>product price</strong> is refundable. Shipping charges and applicable
                        taxes (GST) paid on the order are <strong>non-refundable</strong>.
                    </p>
                </section>

                {/* Warranty */}
                <section className="space-y-4">
                    <h2 className="text-lg md:text-2xl font-semibold tracking-tight">
                        Warranty & Repairs
                    </h2>

                    <p className="text-sm md:text-base">
                        Markline does not offer warranty or repair services for products
                        purchased during sales or promotional discounts. Such items are
                        considered final sale.
                    </p>
                </section>

                {/* Contact */}
                <section className="space-y-4">
                    <h2 className="text-lg md:text-2xl font-semibold tracking-tight">
                        Contact Us
                    </h2>

                    <p className="text-sm md:text-base">
                        For any questions regarding returns or exchanges, please contact us:
                    </p>

                    <address className="not-italic text-sm md:text-base flex flex-col gap-1">
                        <p><strong>Brand:</strong> Markline</p>
                        <p>
                            <strong>Email:</strong>{" "}
                            <a href="mailto:stylemarkline@gmail.com" className="text-primary underline">
                                stylemarkline@gmail.com
                            </a>
                        </p>
                        <p>
                            <strong>Phone:</strong>{" "}
                            <a href="tel:+919703456322" className="text-primary underline">+91 9703456322</a> /{" "}
                            <a href="tel:+919769020660" className="text-primary underline">+91 9769020660</a>
                        </p>
                        <p><strong>Hours:</strong> Monday – Sunday | 10:00 AM – 06:00 PM IST</p>
                        <p>
                            <strong>Office Address:</strong> ROOM NO 165 INDRA NAGAR, NR-BARMA SHEEL RAILWAY LINE, KURLA EAST, NEHRU NAGAR, MUMBAI 400024, MAHARASHTRA, INDIA
                        </p>
                    </address>
                </section>

            </div>
        </div>


    )
}

export default Returnpolicy