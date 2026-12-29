import { after, NextRequest, NextResponse } from "next/server";
import axios from "axios";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { calculateVariantPrice, calculateShippingAndTax, getBestOnlinePaymentDiscount, computeCouponDiscount, getCodFee, isCodEnabled } from "@/lib/pricing";
import { getStoreConfiguration, getActiveDiscounts } from "@/Supabase/SupabaseApi";
import { deductOrderStock } from "@/lib/razorpay";
import { sendOrderEmails } from "@/lib/orderEmails";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { addressBelongsToUser, parseQuantity } from "@/lib/orderGuards";
import { triggerCreatorOrderAttribution, resolveActiveCreatorAttribution, clearReferralVisitorCookie } from "@/lib/referrals";

export async function POST(req: NextRequest) {
    try {
        const { orderdata, recaptchaToken } = await req.json();

        // The order always belongs to the logged-in customer, never to an ID sent by the browser
        const { user } = await getAuthenticatedUser(req);
        if (!user) {
            return NextResponse.json({ error: "Please log in again to place your order." }, { status: 401 });
        }

        // 1. Verify reCAPTCHA
        const recaptchaSecret = process.env.RECAPTCHA_SECRET_KEY;
        if (recaptchaSecret && recaptchaToken) {
            const verifyResponse = await axios.post(
                "https://www.google.com/recaptcha/api/siteverify",
                new URLSearchParams({
                    secret: recaptchaSecret,
                    response: recaptchaToken,
                }),
                {
                    headers: {
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                }
            );

            const verifyResult = verifyResponse.data;
            if (!verifyResult.success) {
                return NextResponse.json(
                    { error: "reCAPTCHA verification failed", details: verifyResult['error-codes'] },
                    { status: 403 }
                );
            }
        }

        // 2. Parse Order Header and Items
        let orderHeader: any;
        let itemsToInsert: any[] = [];

        const rawMethod = String(
            orderdata?.order_header?.payment_method ||
            orderdata?.order_header?.order_mode ||
            orderdata?.payment_method ||
            orderdata?.order_mode ||
            ""
        ).toUpperCase();
        const isCash = rawMethod === "COD" || rawMethod === "CASH";
        const orderMode = isCash ? "CASH" : "ONLINE";
        const paymentMethod = isCash ? "COD" : "Razorpay";

        if (orderdata?.order_header && Array.isArray(orderdata.order_items)) {
            // New explicit schema structure
            orderHeader = {
                user_id: user.id,
                address_id: orderdata.order_header.address_id,
                payment_status: 'PENDING', // only confirmPaidOrder() may set PAID
                payment_method: paymentMethod,
                order_mode: orderMode,
                subtotal: orderdata.order_header.subtotal || 0,
                discount_amount: orderdata.order_header.discount_amount || 0,
                shipping_charge: orderdata.order_header.shipping_charge || 0,
                tax_amount: orderdata.order_header.tax_amount || 0,
                grand_total: orderdata.order_header.grand_total || 0,
                coupon_code: orderdata.order_header.coupon_code || null,
                fulfillment_status: 'Pending',
                return_status: 'None',
                customer_note: orderdata.order_header.customer_note || null,
            };
            itemsToInsert = orderdata.order_items;
        } else if (orderdata) {
            // Flattened / Single product payload (Legacy adapter)
            orderHeader = {
                user_id: user.id,
                address_id: orderdata.address_id,
                payment_status: 'PENDING',
                payment_method: paymentMethod,
                order_mode: orderMode,
                subtotal: Number(orderdata.total_amount || orderdata.final_price || 0),
                discount_amount: Number(orderdata.discount_amount || 0),
                shipping_charge: 0,
                tax_amount: 0,
                grand_total: Number(orderdata.final_price || orderdata.total_amount || 0),
                coupon_code: orderdata.coupon_code || null,
                fulfillment_status: 'Pending',
                return_status: 'None',
            };

            itemsToInsert = [{
                product_id: orderdata.product_key || orderdata.product_id,
                variant_id: orderdata.variant_id || null,
                quantity: orderdata.quantity,
                unit_price: Number(orderdata.unit_price || orderdata.final_price || 0),
                discount_amount: Number(orderdata.discount_amount || 0),
                final_price: Number(orderdata.final_price || 0),
                color: typeof orderdata.color === 'object' ? JSON.stringify(orderdata.color) : orderdata.color,
                size: typeof orderdata.size === 'object' ? JSON.stringify(orderdata.size) : orderdata.size,
                discount_id: orderdata.discount_id || null,
            }];
        }

        if (itemsToInsert.length === 0) {
            return NextResponse.json({ error: "No products in checkout payload" }, { status: 400 });
        }
        if (itemsToInsert.some((item: any) => parseQuantity(item?.quantity) === null)) {
            return NextResponse.json({ error: "Quantity must be a whole number of 1 or more." }, { status: 400 });
        }
        if (!(await addressBelongsToUser(orderHeader.address_id, user.id))) {
            return NextResponse.json({ error: "Please select one of your saved delivery addresses." }, { status: 400 });
        }

        // 3. Server-side Recalculation & Verification
        const variantIds = itemsToInsert.map(item => item.variant_id).filter(Boolean);
        let dbVariants: any[] = [];
        if (variantIds.length > 0) {
            const { data, error } = await mysupabase
                .from("product_variants")
                .select("*, discounts:discount_key(*)")
                .in("id", variantIds);
            if (error) {
                console.error("Error fetching db variants:", error);
                return NextResponse.json({ error: "Failed to verify product variant pricing" }, { status: 400 });
            }
            dbVariants = data || [];
        }

        let serverSubtotal = 0;
        let serverDiscountAmount = 0;
        const validatedItems = itemsToInsert.map(item => {
            const dbVariant = dbVariants.find(v => v.id === item.variant_id);
            if (!dbVariant) {
                throw new Error(`Variant with ID ${item.variant_id} not found in database.`);
            }

            const priceDetails = calculateVariantPrice(dbVariant, dbVariant.discounts);
            const qty = parseQuantity(item.quantity)!; // checked above

            serverSubtotal += priceDetails.finalPrice * qty;
            serverDiscountAmount += priceDetails.promoDiscount * qty;

            return {
                product_id: dbVariant.products_id,
                variant_id: dbVariant.id,
                quantity: qty,
                mrp: priceDetails.mrp,
                retail_price: priceDetails.retailPrice,
                discount_amount: priceDetails.promoDiscount,
                unit_price: priceDetails.finalPrice,
                final_price: priceDetails.finalPrice * qty,
                color: typeof item.color === 'object' ? JSON.stringify(item.color) : item.color,
                size: typeof item.size === 'object' ? JSON.stringify(item.size) : item.size,
                discount_id: dbVariant.discounts?.discount_id || dbVariant.discount_key || null,
            };
        });

        const visitorToken = req.cookies.get("mkl_ref_visitor")?.value;
        const creatorAttribution = await resolveActiveCreatorAttribution(visitorToken, orderHeader.user_id);

        let appliedCouponCode: string | null = null;
        let couponDiscount = 0;

        // 1. Auto-apply valid CREATOR audience coupon if eligible (1 coupon per order)
        if (creatorAttribution?.isCouponValid && creatorAttribution.coupon) {
            const creatorAmt = computeCouponDiscount(serverSubtotal, creatorAttribution.coupon);
            if (creatorAmt > 0) {
                couponDiscount = creatorAmt;
                appliedCouponCode = creatorAttribution.coupon.code;
            }
        }

        // 2. Otherwise validate manually entered PUBLIC coupon
        if (!appliedCouponCode && orderHeader.coupon_code) {
            const { data: pubCoupon } = await mysupabase
                .from("coupons")
                .select("*")
                .ilike("code", orderHeader.coupon_code.trim())
                .eq("is_active", true)
                .maybeSingle();

            if (
                pubCoupon &&
                String(pubCoupon.coupon_type || "PUBLIC").toUpperCase() !== "CREATOR" &&
                (!pubCoupon.starts_at || new Date(pubCoupon.starts_at) <= new Date()) &&
                (!pubCoupon.expires_at || new Date(pubCoupon.expires_at) >= new Date())
            ) {
                couponDiscount = computeCouponDiscount(serverSubtotal, pubCoupon);
                if (couponDiscount > 0) {
                    appliedCouponCode = pubCoupon.code;
                }
            }
        }

        const netAfterCoupon = Math.max(0, serverSubtotal - couponDiscount);
        const totalQty = validatedItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0);

        const [storeConfig, activeDiscounts] = await Promise.all([
            getStoreConfiguration(),
            getActiveDiscounts(),
        ]);

        const { amount: onlinePaymentDiscount } = getBestOnlinePaymentDiscount(
            activeDiscounts,
            netAfterCoupon,
            paymentMethod,
            totalQty
        );

        const netAfterDiscounts = Math.max(0, netAfterCoupon - onlinePaymentDiscount);
        const {
            shipping: serverShippingCharge,
            tax: serverTaxAmount,
            grandTotal: serverGrandTotal,
        } = calculateShippingAndTax(netAfterDiscounts, storeConfig, netAfterCoupon);

        // Cash on Delivery: refused when switched off in the CMS; its fee is added to the delivery charge
        if (isCash && !isCodEnabled(storeConfig)) {
            return NextResponse.json({ error: "Cash on Delivery is not available right now. Please pay online." }, { status: 400 });
        }
        const codFee = isCash ? getCodFee(storeConfig) : 0;

        orderHeader.subtotal = serverSubtotal;
        orderHeader.discount_amount = serverDiscountAmount + couponDiscount + onlinePaymentDiscount;
        orderHeader.shipping_charge = serverShippingCharge + codFee;
        orderHeader.tax_amount = serverTaxAmount;
        orderHeader.grand_total = serverGrandTotal + codFee;
        orderHeader.coupon_code = appliedCouponCode;

        // 4. Insert Header into `orders` Table
        const { data: createdOrder, error: orderError } = await mysupabase
            .from("orders")
            .insert(orderHeader)
            .select()
            .single();

        if (orderError || !createdOrder) {
            console.error("Error inserting order header:", orderError);
            return NextResponse.json(
                { error: orderError?.message || "Failed to create order record" },
                { status: 400 }
            );
        }

        // 5. Attach `order_id` to items and insert into `order_items` Table
        const formattedItems = validatedItems.map(item => ({
            ...item,
            order_id: createdOrder.id
        }));

        const { data: insertedItems, error: itemsError } = await mysupabase
            .from("order_items")
            .insert(formattedItems)
            .select();

        if (itemsError) {
            console.error("Error inserting order items:", itemsError);
            // Delete header if items insert fails
            await mysupabase.from("orders").delete().eq("id", createdOrder.id);
            return NextResponse.json(
                { error: itemsError.message || "Failed to insert order items" },
                { status: 400 }
            );
        }

        if (orderHeader.order_mode === "CASH") {
            await deductOrderStock(createdOrder.id);
            await triggerCreatorOrderAttribution(createdOrder.id);
            after(() => sendOrderEmails(String(createdOrder.id), user.email));
        }

        const fullOrder = {
            ...createdOrder,
            order_items: insertedItems
        };

        const response = NextResponse.json({ success: true, data: fullOrder }, { status: 200 });
        if (orderHeader.order_mode === "CASH") {
            clearReferralVisitorCookie(response);
        }
        return response;

    } catch (error: any) {
        console.error("Server error placing order:", error);
        return NextResponse.json(
            { error: error?.message || "Server error placing order" },
            { status: 500 }
        );
    }
}