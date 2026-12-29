import React, { useEffect, useMemo, useState } from "react";
import { calculateVariantPrice, calculateOrderTotals, computeCouponDiscount, isTaxIncluded } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MapPin, Check, Loader2, AlertCircle } from "lucide-react";
import { DialogOrderSummary } from "./DialogOrderSummary";
import axios from "axios";
import { AddressProps, newCartItem, userinterfce } from "@/types/interfaces";
import { useGoogleReCaptcha } from "@/components/Common/LazyReCaptcha";
import LoadRazorpay from "@/utils/loadrazorpay";
import UpdateLocalstorageForOrder from "@/lib/UpdateLocalStorageForOrder";
import { getAuthHeaders } from "@/lib/authHeaders";
import { toast } from "sonner";
import { useCartContext } from "@/Contexts/Cart.context";
import { useAuth } from "@/Contexts/Auth.context";
import { useConfiguration } from "@/Contexts/Configuration.context";
import { PaymentMethodOption } from "./PaymentMethodSelector";


function CheckoutAddressSelect({
    cartItems,
    setConfirm,
    userAddress,
    appliedCoupon,
    currentUser,
    closeDialog,
    initialPaymentMethod = "Razorpay",
}: {
    cartItems: newCartItem[],
    setConfirm: any,
    userAddress?: AddressProps[],
    appliedCoupon?: {
        code: string;
        coupon_id: string;
        discountAmount: number;
        title: string;
    } | null;
    currentUser?: userinterfce | null;
    closeDialog?: () => void;
    initialPaymentMethod?: PaymentMethodOption;
}) {
    const { user: authUser } = useAuth();
    const { configuration, discounts, creatorOffer } = useConfiguration();
    const [selectedAddress, setSelectedAddress] = useState<AddressProps | null>(null);
    const [currentuser, setUser] = useState<userinterfce | null>(currentUser || (authUser as any) || null);
    const { clearCart } = useCartContext();
    const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
    const [showOrderSummary, setShowOrderSummary] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethodOption>(initialPaymentMethod);
    const [isConfirmedModalOpen, setIsConfirmedModalOpen] = useState(false);
    const [confirmedDetails, setConfirmedDetails] = useState<any>(null);

    useEffect(() => {
        setPaymentMethod(initialPaymentMethod);
    }, [initialPaymentMethod]);

    const { executeRecaptcha } = useGoogleReCaptcha();

    useEffect(() => {
        if (currentUser) {
            setUser(currentUser);
        } else if (authUser) {
            setUser(authUser as any);
        }
    }, [currentUser, authUser]);

    useEffect(() => {
        if (userAddress && userAddress?.length > 0) {
            const defaultAddress = userAddress?.find(a => a.is_selected === true);
            setSelectedAddress(defaultAddress || userAddress[0]);
        }
    }, [userAddress]);

    const { totalAmount, subtotalAmount, totalDiscountAmount, activeCouponCode, activeCouponDiscount, onlineDiscountAmount, shippingAmount, codFeeAmount, taxAmount, cartWithPrices } = useMemo(() => {
        const baseTotals = calculateOrderTotals(cartItems, null, configuration);
        const creatorAmt = creatorOffer?.valid
            ? computeCouponDiscount(baseTotals.subtotal, creatorOffer)
            : 0;

        const pricingCoupon = creatorAmt > 0
            ? { discount_value: creatorAmt, discount_type: 'FLAT' }
            : (appliedCoupon ? {
                discount_value: appliedCoupon.discountAmount,
                discount_type: 'FLAT'
            } : null);

        const totals = calculateOrderTotals(cartItems, pricingCoupon, configuration, paymentMethod, discounts);

        const processed = cartItems.map(item => {
            const variant = item.variant;
            const discount = (variant as any)?.discounts || (item as any)?.discounts;
            const priceDetails = calculateVariantPrice(variant || item, discount);
            return {
                ...item,
                mrp: priceDetails.mrp,
                retailPrice: priceDetails.retailPrice,
                promoDiscount: priceDetails.promoDiscount,
                unitPrice: priceDetails.finalPrice,
                finalPrice: priceDetails.finalPrice,
                discountAmt: priceDetails.promoDiscount
            };
        });

        return {
            totalAmount: totals.grandTotal,
            subtotalAmount: totals.subtotal,
            totalDiscountAmount: totals.productDiscount,
            activeCouponCode: creatorAmt > 0 ? (creatorOffer?.code || null) : (appliedCoupon ? appliedCoupon.code : null),
            activeCouponDiscount: creatorAmt > 0 ? creatorAmt : (appliedCoupon ? appliedCoupon.discountAmount : 0),
            onlineDiscountAmount: totals.onlinePaymentDiscount,
            shippingAmount: totals.shipping,
            codFeeAmount: totals.codFee,
            taxAmount: totals.tax,
            cartWithPrices: processed
        };
    }, [cartItems, appliedCoupon, configuration, paymentMethod, discounts, creatorOffer]);

    const saveBeforePayment = async () => {
        try {
            if (!selectedAddress) {
                toast.error("Please select a delivery address");
                return;
            }

            setIsSubmittingOrder(true);

            let token = "";
            if (executeRecaptcha) {
                token = await executeRecaptcha();
            }

            const orderHeader = {
                user_id: currentuser?.id,
                address_id: selectedAddress.id,
                subtotal: subtotalAmount,
                discount_amount: totalDiscountAmount + activeCouponDiscount + onlineDiscountAmount,
                shipping_charge: shippingAmount,
                tax_amount: taxAmount,
                grand_total: totalAmount,
                payment_method: paymentMethod,
                payment_status: 'PENDING',
                fulfillment_status: 'Pending',
                coupon_code: activeCouponCode,
            };

            const itemsList = cartWithPrices.map((item: any) => ({
                product_id: item.productId,
                variant_id: item.variant?.id || null,
                quantity: item.quantity,
                mrp: item.mrp,
                retail_price: item.retailPrice,
                discount_amount: item.promoDiscount,
                unit_price: item.unitPrice,
                final_price: item.finalPrice * item.quantity,
                color: typeof item.variant?.selectedColor === 'object' ? JSON.stringify(item.variant.selectedColor) : item.variant?.selectedColor,
                size: typeof item.variant?.selectedSize === 'object' ? JSON.stringify(item.variant.selectedSize) : item.variant?.selectedSize,
                discount_id: item.variant?.discounts?.discount_id || item.variant?.discount_key || null,
            }));

            const { data } = await axios.post("/api/bulk-place-order", {
                order_header: orderHeader,
                products: itemsList,
                recaptchaToken: token,
            }, { headers: await getAuthHeaders() });

            if (paymentMethod === "COD") {
                setIsSubmittingOrder(false);
                closeDialog?.();
                await UpdateLocalstorageForOrder();
                toast.success("Cash on Delivery order placed successfully!");
                setConfirmedDetails({
                    orderId: data.data?.id,
                    totalAmount: totalAmount,
                    address: selectedAddress,
                });
                setIsConfirmedModalOpen(true);
                clearCart();
                if (typeof window !== "undefined") {
                    window.dispatchEvent(new Event("mkl-referral-updated"));
                }
                return;
            }

            await initiateRazorpayPayment(data.data);
        } catch (error: any) {
            toast.error(error?.response?.data?.error || "Failed to place order. Please try again.");
            console.error("Order Save Error:", error);
            setIsSubmittingOrder(false);
        }
    };

    const initiateRazorpayPayment = async (savedOrder: any) => {
        try {
            const { data } = await axios.post("/api/create-order", {
                orderId: savedOrder?.id,
            }, { headers: await getAuthHeaders() });

            const razorpayLoaded = await LoadRazorpay();
            if (!razorpayLoaded) {
                alert("Razorpay SDK failed to load");
                setIsSubmittingOrder(false);
                return;
            }

            const customerPhone = (
                selectedAddress?.recipientPhone ||
                (selectedAddress as any)?.phone ||
                currentuser?.phone ||
                currentuser?.user_metadata?.phone ||
                ""
            ).replace(/\D/g, '').slice(-10);

            const options = {
                key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
                amount: data.amount,
                currency: data.currency,
                name: "Markline",
                description: "Cart Checkout",
                order_id: data.id,
                image: "https://res.cloudinary.com/demhgityh/image/upload/v1750353291/markline-checkout-logo_ukrvoi.png",
                handler: (response: any) => finalizeOrderPayment(response, currentuser, savedOrder),
                prefill: {
                    name: selectedAddress?.recipientName || selectedAddress?.name || (currentuser?.user_metadata as any)?.name || "",
                    email: currentuser?.email || "",
                    contact: customerPhone,
                },
                theme: {
                    color: "#000000",
                },
                modal: {
                    ondismiss: function () {
                        console.log("Checkout closed by user");
                        setIsSubmittingOrder(false);
                    },
                },
            };

            const paymentObject = new window.Razorpay(options);

            // Close dialog modal first so backdrop and focus trap are unmounted before opening Razorpay
            closeDialog?.();

            setTimeout(() => {
                paymentObject.open();
            }, 100);
        } catch (error: any) {
            toast.error(error?.response?.data?.error || "Could not start the payment. Please try again.");
            console.error("Payment Init Error:", error);
            setIsSubmittingOrder(false);
        }
    };

    const finalizeOrderPayment = async (
        razorpayResponse: any,
        userObj: any,
        savedOrder: any
    ) => {
        try {
            await axios.post('/api/bulk-update-orders', {
                OrderedProducts: savedOrder,
                user_id: userObj?.id,
                razorpay_payment_id: razorpayResponse.razorpay_payment_id,
                razorpay_order_id: razorpayResponse.razorpay_order_id,
                razorpay_signature: razorpayResponse.razorpay_signature,
            });

            setIsSubmittingOrder(false);
            await UpdateLocalstorageForOrder();
            toast.success("Order confirmed successfully!");
            setConfirmedDetails({
                orderId: razorpayResponse.razorpay_order_id,
                totalAmount: totalAmount,
                address: selectedAddress,
            });
            setIsConfirmedModalOpen(true);
            clearCart();
            if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("mkl-referral-updated"));
            }
        } catch (error) {
            toast("Payment captured, our team will process your order manifest shortly.");
            console.error("Finalize Order Error:", error);
            setIsSubmittingOrder(false);
        }
    };

    return (
        <>

            <div className="w-full flex flex-col h-full overflow-hidden">
                <div className="w-full flex-1 overflow-y-auto pr-1">
                    <section className="w-full grid grid-cols-1 md:grid-cols-2 gap-3 pb-4">
                        {userAddress?.map((address: any) => {
                            const recipient = address.recipientName || address.recipient_name || address.name || address.full_name;
                            const fullAddr = address.full_address || address.address || address.street;
                            const landmark = address.landmark;
                            const city = address.city;
                            const state = address.state_name || address.state;
                            const pincode = address.pin_code || address.pincode || address.pin;
                            const phone = address.recipientPhone || address.recipient_phone || address.phone || address.phone_number;

                            const addressLine = [fullAddr, landmark].filter(Boolean).join(", ");
                            const locationString = [city, state, pincode].filter(Boolean).join(", ");

                            return (
                                <div
                                    key={address.id}
                                    className="relative group cursor-pointer"
                                    onClick={() => setSelectedAddress(address)}
                                >
                                    <Label
                                        className={cn(
                                            "flex flex-col gap-2 rounded-xl border-2 border-gray-200 bg-white p-4 hover:border-black transition-all cursor-pointer",
                                            selectedAddress?.id === address.id && "border-black bg-gray-50/50 shadow-md"
                                        )}
                                    >
                                        <div className="flex justify-between items-start">
                                            <div className="flex items-center gap-2">
                                                <MapPin className="h-4 w-4 text-gray-500" />
                                                <span className="font-bold text-xs uppercase tracking-wider">{address.name || "Address"}</span>

                                                {(address.is_selected || address.isdefault) && (
                                                    <span className="rounded-full bg-black text-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest">
                                                        Default
                                                    </span>
                                                )}
                                            </div>

                                            {selectedAddress?.id === address.id && (
                                                <div className="h-5 w-5 rounded-full bg-black text-white flex items-center justify-center">
                                                    <Check className="h-3.5 w-3.5" />
                                                </div>
                                            )}
                                        </div>

                                        <div className="text-xs text-gray-600 mt-1 space-y-0.5 font-medium">
                                            {recipient && <div className="font-bold text-black">{recipient}</div>}
                                            {addressLine && <div className="line-clamp-2 text-gray-800">{addressLine}</div>}
                                            {locationString && <div className="text-gray-600">{locationString}</div>}
                                            {phone && <div className="mt-1 font-semibold text-black">{phone}</div>}
                                        </div>
                                    </Label>
                                </div>
                            );
                        })}
                    </section>
                </div>

                {userAddress && userAddress.length > 0 && (
                    <div className="flex flex-col bg-white gap-3 border-t border-gray-100 pt-3 mt-auto shrink-0">
                        {showOrderSummary && (
                            <DialogOrderSummary
                                subtotal={subtotalAmount}
                                couponCode={activeCouponCode}
                                couponDiscount={activeCouponDiscount}
                                onlinePaymentDiscount={onlineDiscountAmount}
                                taxEnabled={Boolean(configuration.tax_enabled)}
                                taxRate={Number(configuration.tax_rate || 0)}
                                taxAmount={taxAmount}
                                taxIncluded={isTaxIncluded(configuration)}
                                shippingEnabled={Boolean(configuration.shipping_enabled)}
                                shippingCharge={shippingAmount}
                                codFee={codFeeAmount}
                                totalPayable={totalAmount}
                            />
                        )}
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex flex-col shrink-0 min-w-max">
                                <span className="text-[10px] font-bold tracking-wider text-gray-400 inline-flex items-center gap-1">
                                    <span>Total Payable</span>
                                    <button
                                        type="button"
                                        onClick={() => setShowOrderSummary((prev) => !prev)}
                                        aria-label="View order summary breakdown"
                                        aria-expanded={showOrderSummary}
                                        className="text-gray-500 hover:text-black transition-colors cursor-pointer"
                                    >
                                        <AlertCircle className="w-3.5 h-3.5" />
                                    </button>
                                </span>
                                <span className="text-lg sm:text-xl font-bold text-black tracking-tight">₹{totalAmount}</span>
                            </div>

                            <Button
                                className="px-4 sm:px-6 py-2.5 bg-black text-white rounded-xl text-xs font-bold tracking-wider shadow-lg shadow-black/10 hover:bg-gray-800 transition-all active:scale-95 disabled:bg-gray-400 shrink-0 flex items-center gap-2"
                                onClick={saveBeforePayment}
                                disabled={isSubmittingOrder}
                            >
                                {isSubmittingOrder ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>{paymentMethod === "COD" ? "Placing Order..." : "Payment Processing..."}</span>
                                    </>
                                ) : (
                                    paymentMethod === "COD" ? `Place COD Order (₹${totalAmount})` : `Pay ₹${totalAmount}`
                                )}
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

export default CheckoutAddressSelect;
