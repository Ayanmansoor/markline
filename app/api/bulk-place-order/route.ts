import { after, NextRequest, NextResponse } from "next/server";
import axios from "axios";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { calculateVariantPrice, calculateShippingAndTax, getBestOnlinePaymentDiscount, computeCouponDiscount, isPromoActive } from "@/lib/pricing";
import { getStoreConfiguration, getActiveDiscounts } from "@/Supabase/SupabaseApi";
import { deductOrderStock } from "@/lib/razorpay";
import { sendOrderEmails } from "@/lib/orderEmails";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { addressBelongsToUser, parseQuantity } from "@/lib/orderGuards";
import { triggerCreatorOrderAttribution, resolveActiveCreatorAttribution, clearReferralVisitorCookie } from "@/lib/referrals";

export async function POST(req: NextRequest) {
    try {
        const { products, order_header, recaptchaToken } = await req.json();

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

        const itemsList = Array.isArray(products) ? products : [];
        if (itemsList.length === 0) {
            return NextResponse.json({ error: "No products in checkout payload" }, { status: 400 });
        }

        if (itemsList.some((item: any) => parseQuantity(item?.quantity) === null)) {
            return NextResponse.json({ error: "Quantity must be a whole number of 1 or more." }, { status: 400 });
        }

        const addressId = order_header?.address_id || itemsList[0]?.address_id;
        if (!(await addressBelongsToUser(addressId, user.id))) {
            return NextResponse.json({ error: "Please select one of your saved delivery addresses." }, { status: 400 });
        }

        // 2. Server-side Recalculation & Verification
        const variantIds = itemsList.map(item => item.variant_id || item.variant?.id).filter(Boolean);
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
        const validatedItems = itemsList.map(item => {
            const variantId = item.variant_id || item.variant?.id;
            const dbVariant = dbVariants.find(v => v.id === variantId);
            if (!dbVariant) {
                throw new Error(`Variant with ID ${variantId} not found in database.`);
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
                color: typeof item.color === 'object' ? JSON.stringify(item.color) : (item.color || JSON.stringify(item.variant?.selectedColor || dbVariant.colors)),
                size: typeof item.size === 'object' ? JSON.stringify(item.size) : (item.size || JSON.stringify(item.variant?.selectedSize || dbVariant.sizes)),
                discount_id: dbVariant.discounts?.discount_id || dbVariant.discount_key || null,
            };
        });

        const visitorToken = req.cookies.get("mkl_ref_visitor")?.value;
        const creatorAttribution = await resolveActiveCreatorAttribution(visitorToken, user.id);

        let appliedCouponCode: string | null = null;
        let couponDiscount = 0;

        // 1. Auto-apply valid CREATOR audience coupon if eligible (1 coupon per order)
        if (creatorAttribution?.isCouponValid && creatorAttribution.coupon) {
            const creatorCouponAmt = computeCouponDiscount(serverSubtotal, creatorAttribution.coupon);
            if (creatorCouponAmt > 0) {
                couponDiscount = creatorCouponAmt;
                appliedCouponCode = creatorAttribution.coupon.code;
            }
        }

        // 2. Otherwise validate manually entered PUBLIC coupon
        const couponCode = order_header?.coupon_code;
        if (!appliedCouponCode && couponCode) {
            let dbCoupon: any = null;
            const { data } = await mysupabase
                .from("coupons")
                .select("*")
                .ilike("code", couponCode.trim())
                .eq("is_active", true)
                .maybeSingle();

            if (
                data &&
                String(data.coupon_type || "PUBLIC").toUpperCase() !== "CREATOR" &&
                (!data.starts_at || new Date(data.starts_at) <= new Date()) &&
                (!data.expires_at || new Date(data.expires_at) >= new Date())
            ) {
                dbCoupon = data;
            } else if (!data) {
                const { data: discountCoupon } = await mysupabase
                    .from("discounts")
                    .select("*")
                    .ilike("code", couponCode.trim())
                    .maybeSingle();
                if (discountCoupon && isPromoActive(discountCoupon) && (!discountCoupon.discount_type || String(discountCoupon.discount_type).toUpperCase() === "COUPON")) {
                    dbCoupon = {
                        code: discountCoupon.code,
                        discount_value: discountCoupon.discount_persent,
                        discount_type: discountCoupon.inPercent !== false ? "PERCENTAGE" : "FLAT",
                        minimum_order_amount: discountCoupon.isMinimumRequirement ? discountCoupon.purchase_amount : 0,
                    };
                }
            }

            if (dbCoupon) {
                couponDiscount = computeCouponDiscount(serverSubtotal, dbCoupon);
                if (couponDiscount > 0) {
                    appliedCouponCode = dbCoupon.code || couponCode;
                }
            }
        }

        const rawMethod = String(order_header?.payment_method || order_header?.order_mode || "").toUpperCase();
        const isCash = rawMethod === "COD" || rawMethod === "CASH";
        const orderMode = isCash ? "CASH" : "ONLINE";
        const paymentMethod = isCash ? "COD" : "Razorpay";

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

        const headerPayload = {
            user_id: user.id,
            address_id: addressId,
            payment_status: 'PENDING',
            payment_method: paymentMethod,
            order_mode: orderMode,
            subtotal: serverSubtotal,
            discount_amount: serverDiscountAmount + couponDiscount + onlinePaymentDiscount,
            shipping_charge: serverShippingCharge,
            tax_amount: serverTaxAmount,
            grand_total: serverGrandTotal,
            fulfillment_status: 'Pending',
            return_status: 'None',
            coupon_code: appliedCouponCode,
        };

        // 3. Insert into `orders`
        const { data: createdOrder, error: orderError } = await mysupabase
            .from("orders")
            .insert(headerPayload)
            .select()
            .single();

        if (orderError || !createdOrder) {
            console.error("Error creating bulk order header:", orderError);
            return NextResponse.json(
                { error: orderError?.message || "Failed to create order header" },
                { status: 400 }
            );
        }

        // 4. Format items and insert into `order_items`
        const formattedItems = validatedItems.map(item => ({
            ...item,
            order_id: createdOrder.id
        }));

        const { data: insertedItems, error: itemsError } = await mysupabase
            .from("order_items")
            .insert(formattedItems)
            .select();

        if (itemsError) {
            console.error("Error inserting bulk order items:", itemsError);
            await mysupabase.from("orders").delete().eq("id", createdOrder.id);
            return NextResponse.json(
                { error: itemsError.message || "Failed to insert bulk order items" },
                { status: 400 }
            );
        }

        if (orderMode === "CASH") {
            await deductOrderStock(createdOrder.id);
            await triggerCreatorOrderAttribution(createdOrder.id);
            after(() => sendOrderEmails(String(createdOrder.id), user.email));
        }

        const fullOrder = {
            ...createdOrder,
            order_items: insertedItems
        };

        const response = NextResponse.json({ success: true, data: fullOrder }, { status: 200 });
        if (orderMode === "CASH") {
            clearReferralVisitorCookie(response);
        }
        return response;

    } catch (error: any) {
        console.error("Server error placing bulk order:", error);
        return NextResponse.json(
            { error: error?.message || "Server error placing bulk order" },
            { status: 500 }
        );
    }
}