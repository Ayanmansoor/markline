import React from 'react'
import Link from 'next/link';
import { mergeMetadata } from '@/app/layout';
export const metadata = mergeMetadata({
    title: "Return Policy | Markline",
    description:
        "Read Markline’s return and refund policy: eligibility, timeframes, conditions, and how your refund amount is calculated.",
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
            "We want you to love your purchase. Review our return and refund policy for a smooth return.",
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
                        Return & Refund Policy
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
                        to detail, we follow a transparent and fair return and refund policy
                        to ensure the best experience for our customers.
                    </p>
                </section>

                {/* Return Conditions */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Eligibility for Returns
                    </h2>

                    <p className="text-sm md:text-base">
                        Returns are accepted <strong>only</strong> for the following reasons:
                    </p>

                    <ul className="list-disc list-inside text-sm md:text-base">
                        <li><strong>Defective Product:</strong> Item received with a manufacturing defect or transit damage</li>
                        <li><strong>Wrong Product:</strong> Incorrect product, color or size delivered (not what you ordered)</li>
                        <li><strong>Size / Fit Issue:</strong> The size you ordered does not fit you</li>
                    </ul>

                    <p className="text-sm md:text-base">
                        All return requests must also meet these conditions:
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
                        or size / fit issue will not be eligible for return.
                    </p>
                </section>

                {/* Non-Returnable */}
                <section className="space-y-4">
                    <h2 className="text-base md:text-2xl font-semibold tracking-tight">
                        Non-Returnable Items
                    </h2>

                    <p className="text-sm md:text-base">
                        The following items are not eligible for return:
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
                        Return Process
                    </h2>

                    <p className="text-sm md:text-base">
                        To initiate a return:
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
                        <strong>How your refund amount is calculated:</strong>
                    </p>

                    <ul className="list-disc list-inside text-sm md:text-base space-y-1">
                        <li>
                            <strong>Defective, damaged or wrong product:</strong> full refund of the amount you paid,
                            including any delivery charge. Nothing is deducted.
                        </li>
                        <li>
                            <strong>Size / fit issue (or any other approved return):</strong> we deduct the actual costs
                            of the order: the courier charge for delivering it to you, the courier charge for the return
                            pickup, and the payment gateway fee. These are the real amounts charged to us, not a fixed fee.
                        </li>
                        <li>
                            <strong>Order cancelled before dispatch:</strong> full refund minus the payment gateway fee.
                        </li>
                        <li>
                            GST is <strong>never</strong> deducted from your refund.
                        </li>
                    </ul>

                    <p className="text-sm md:text-base">
                        Your refund email shows the amount you paid, each deduction, and the final amount refunded.
                        Online payments are refunded to the original payment method. Cash on Delivery orders are
                        refunded to your bank account or UPI.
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
                        For any questions regarding returns or refunds, please contact us:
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