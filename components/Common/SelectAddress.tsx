import React, { useEffect, useMemo, useState } from "react";
import { calculateVariantPrice, calculateShippingAndTax, getBestOnlinePaymentDiscount, computeCouponDiscount, isTaxIncluded, getCodFee } from "@/lib/pricing";
import { useConfiguration } from "@/Contexts/Configuration.context";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MapPin, Check, Loader2, AlertCircle } from "lucide-react";
import { DialogOrderSummary } from "./DialogOrderSummary";
import axios from "axios";
import { AddressProps, NewForProductsProps, OrderProps, userinterfce } from "@/types/interfaces";
import { useGoogleReCaptcha } from "@/components/Common/LazyReCaptcha";
import LoadRazorpay from "@/utils/loadrazorpay";
import UpdateLocalstorageForOrder from "@/lib/UpdateLocalStorageForOrder";
import { getAuthHeaders } from "@/lib/authHeaders";
import { toast } from "sonner";

import OrderConfirmedModal from "./OrderConfirmedModal";
import { PaymentMethodSelector, PaymentMethodOption } from "./PaymentMethodSelector";
import { CompleteProfileDialog } from "./CompleteProfileDialog";
import { hasUserPhone } from "@/lib/profile";

function SelectOrder({ product, variant, user, setConfirm, userAddress, closeDialog }: NewForProductsProps) {
    const [selectedAddress, setSelectedAddress] = useState<AddressProps | null>(null);
    const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethodOption>("Razorpay");
    const [profileDialogOpen, setProfileDialogOpen] = useState(false);
    const [isConfirmedModalOpen, setIsConfirmedModalOpen] = useState(false);
    const [confirmedDetails, setConfirmedDetails] = useState<any>(null);
    const [showOrderSummary, setShowOrderSummary] = useState(false);
    const { configuration, discounts, creatorOffer } = useConfiguration();
    const { executeRecaptcha } = useGoogleReCaptcha();

    useEffect(() => {
        if (userAddress && userAddress?.length > 0) {
            const defaultAddress = userAddress?.find(a => a.is_selected === true);
            setSelectedAddress(defaultAddress || userAddress[0]);
        }
    }, [userAddress]);

    const { mrp, retailPrice, promoDiscount, final_price } = useMemo(() => {
        const details = calculateVariantPrice(
            variant || product,
            variant?.discounts || (product as any)?.discounts
        );
        return {
            mrp: details.mrp,
            retailPrice: details.retailPrice,
            promoDiscount: details.promoDiscount,
            final_price: details.finalPrice
        };
    }, [product, variant]);

    const qty = product?.quantity || 1;
    const itemSubtotal = final_price * qty;
    const creatorDiscount = useMemo(
        () => (creatorOffer?.valid ? computeCouponDiscount(itemSubtotal, creatorOffer) : 0),
        [creatorOffer, itemSubtotal]
    );
    const netAfterCoupon = Math.max(0, itemSubtotal - creatorDiscount);
    const { amount: onlinePaymentDiscount } = useMemo(
        () => getBestOnlinePaymentDiscount(discounts, netAfterCoupon, paymentMethod, qty),
        [discounts, netAfterCoupon, paymentMethod, qty]
    );
    const { shipping: shippingCharge, tax: taxAmount, grandTotal: totalBeforeCod } = useMemo(
        () => calculateShippingAndTax(Math.max(0, netAfterCoupon - onlinePaymentDiscount), configuration, netAfterCoupon),
        [netAfterCoupon, onlinePaymentDiscount, configuration]
    );
    // Same COD fee the server adds (CMS setting)
    const codFee = paymentMethod === "COD" ? getCodFee(configuration) : 0;
    const totalOrderAmount = totalBeforeCod + codFee;

    const saveBeforePayment = async () => {
        try {
            if (!selectedAddress) {
                toast.error("Please select a delivery address");
                return;
            }

            if (paymentMethod === "COD" && !hasUserPhone(user)) {
                setProfileDialogOpen(true);
                return;
            }

            setIsSubmittingOrder(true);

            let token = "";
            if (executeRecaptcha) {
                token = await executeRecaptcha();
            }

            const orderPayload = {
                order_header: {
                    user_id: user?.id,
                    address_id: selectedAddress.id,
                    subtotal: itemSubtotal,
                    discount_amount: promoDiscount * qty + creatorDiscount + onlinePaymentDiscount,
                    shipping_charge: shippingCharge,
                    tax_amount: taxAmount,
                    grand_total: totalOrderAmount,
                    coupon_code: creatorDiscount > 0 ? (creatorOffer?.code || null) : null,
                    payment_method: paymentMethod,
                    payment_status: 'PENDING',
                    fulfillment_status: 'Pending',
                },
                order_items: [
                    {
                        product_id: product.id,
                        variant_id: variant?.id || null,
                        quantity: qty,
                        mrp: mrp,
                        retail_price: retailPrice,
                        discount_amount: promoDiscount,
                        unit_price: final_price,
                        final_price: totalOrderAmount,
                        color: typeof product?.selectedColor === 'object' ? JSON.stringify(product?.selectedColor) : product?.selectedColor,
                        size: typeof product?.selectedSize === 'object' ? JSON.stringify(product?.selectedSize) : product?.selectedSize,
                        discount_id: variant?.discounts?.discount_id || variant?.discount_key || null,
                    }
                ]
            };

            const { data } = await axios.post("/api/place-my-order", {
                orderdata: orderPayload,
                recaptchaToken: token,
            }, { headers: await getAuthHeaders() });

            if (paymentMethod === "COD") {
                setIsSubmittingOrder(false);
                closeDialog?.();
                await UpdateLocalstorageForOrder();
                toast.success("Cash on Delivery order placed successfully!");
                setConfirmedDetails({
                    orderId: data.data?.id,
                    totalAmount: totalOrderAmount,
                    address: selectedAddress,
                });
                setIsConfirmedModalOpen(true);
                if (typeof window !== "undefined") {
                    window.dispatchEvent(new Event("mkl-referral-updated"));
                }
                return;
            }

            await initiateRazorpayPayment(data.data);
        } catch (error: any) {
            toast.error(error?.response?.data?.error || "Order placement failed. Please try again.");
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
                user?.phone ||
                user?.user_metadata?.phone ||
                ""
            ).replace(/\D/g, '').slice(-10);

            const options = {
                key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
                amount: data.amount,
                currency: data.currency,
                name: "Markline",
                description: "Secure Payment",
                order_id: data.id,
                image: "https://res.cloudinary.com/demhgityh/image/upload/v1750353291/markline-checkout-logo_ukrvoi.png",
                handler: (response: any) => finalizeOrderPayment(response, user, savedOrder),
                prefill: {
                    name: selectedAddress?.recipientName || selectedAddress?.name || (user?.user_metadata as any)?.name || "",
                    email: user?.email || "",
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
            await axios.post("/api/update-order", {
                SavedOrders: savedOrder,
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
                totalAmount: totalOrderAmount,
                address: selectedAddress,
            });
            setIsConfirmedModalOpen(true);
            if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("mkl-referral-updated"));
            }
        } catch (error) {
            toast("We received your payment, our team will update your manifest shortly.");
            console.error("Finalize Order Error:", error);
            setIsSubmittingOrder(false);
        }
    };

    return (
        <>
            <CompleteProfileDialog
                open={profileDialogOpen}
                onOpenChange={setProfileDialogOpen}
                user={user}
            />
            <OrderConfirmedModal
                isOpen={isConfirmedModalOpen}
                onClose={() => setIsConfirmedModalOpen(false)}
                orderDetails={confirmedDetails}
            />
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
                                subtotal={itemSubtotal}
                                couponCode={creatorDiscount > 0 ? creatorOffer?.code : null}
                                couponDiscount={creatorDiscount}
                                onlinePaymentDiscount={onlinePaymentDiscount}
                                taxEnabled={Boolean(configuration.tax_enabled)}
                                taxRate={Number(configuration.tax_rate || 0)}
                                taxAmount={taxAmount}
                                taxIncluded={isTaxIncluded(configuration)}
                                shippingEnabled={Boolean(configuration.shipping_enabled)}
                                shippingCharge={shippingCharge}
                                codFee={codFee}
                                totalPayable={totalOrderAmount}
                            />
                        )}
                        {/* <PaymentMethodSelector value={paymentMethod} onChange={setPaymentMethod} /> */}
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
                                <span className="text-lg sm:text-xl font-bold text-black tracking-tight">₹{totalOrderAmount}</span>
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
                                    paymentMethod === "COD" ? `Place COD Order (₹${totalOrderAmount})` : "Proceed to Payment"
                                )}
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

export default SelectOrder;
