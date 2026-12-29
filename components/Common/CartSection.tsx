
'use client'
import React, { useEffect, useMemo, useState } from 'react'
import CartCard from './CartCard'
import Link from 'next/link'
import { ArrowLeft, MessageSquare, Truck, ShieldCheck, CreditCard, RotateCcw } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import CartSkeleton from '../Skeleton/CartSkeleton'
import { useCartContext } from '@/Contexts/Cart.context'
import { useAuth } from '@/Contexts/Auth.context'
import { useConfiguration } from '@/Contexts/Configuration.context'
import Checkout from './Checkout'
import { mysupabase } from '@/Supabase/SupabaseConfig'
import axios from 'axios'
import { calculateOrderTotals, computeCouponDiscount, getCodFee, getFreeDeliveryRule, isCodEnabled, isTaxIncluded } from '@/lib/pricing'

const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);
};

const calculateDiscountedPrice = (price: number, discountPercent: number) => {
    if (discountPercent > 0) {
        const discountAmount = price * (discountPercent / 100);
        return price - discountAmount;
    }
    return price;
};

function CartSection({ suggestedProducts = [] }: { suggestedProducts?: any[] }) {
    const { cart, clearCart, isReady } = useCartContext()
    const { user: currentUser } = useAuth()
    const { configuration, discounts, creatorOffer } = useConfiguration()
    const [couponCode, setCouponCode] = useState<string>('')
    const [appliedCoupon, setAppliedCoupon] = useState<{
        code: string;
        coupon_id: string;
        discountAmount: number;
        title: string;
    } | null>(null)
    const [couponError, setCouponError] = useState<string | null>(null)
    const [isApplying, setIsApplying] = useState(false)

    // Delivery rule from the CMS (fixed charge or slabs). Magic Checkout uses the same rule through
    // /api/magic/shipping-info, so the cart and the Razorpay popup always agree.
    const freeDeliveryRule = useMemo(() => getFreeDeliveryRule(configuration), [configuration])

    const {
        totalOriginalPrice,
        totalDiscountAmount,
        finalCartTotal,
        shippingCharge,
        taxAmount,
        grandTotal,
        onlineGrandTotal,
        onlinePaymentDiscount,
        onlinePaymentDiscountPercent,
        creatorDiscount,
    } = useMemo(() => {
        const baseTotals = calculateOrderTotals(cart, null, configuration);
        const creatorAmt = creatorOffer?.valid
            ? computeCouponDiscount(baseTotals.subtotal, creatorOffer)
            : 0;

        // Mutually exclusive: creator coupon takes precedence when active & eligible
        const activeCouponForTotals = creatorAmt > 0
            ? { discount_value: creatorAmt, discount_type: 'FLAT' }
            : (appliedCoupon
                ? { discount_value: appliedCoupon.discountAmount, discount_type: 'FLAT' }
                : null);

        const totals = calculateOrderTotals(cart, activeCouponForTotals, configuration);
        // Same calculation as checkout, so the price here is the price charged
        const onlineTotals = calculateOrderTotals(cart, activeCouponForTotals, configuration, 'ONLINE', discounts);

        return {
            totalOriginalPrice: Math.round(totals.totalMrp),
            totalDiscountAmount: Math.round(totals.productDiscount),
            finalCartTotal: Math.round(totals.subtotal),
            shippingCharge: Math.round(totals.shipping),
            taxAmount: Math.round(totals.tax),
            grandTotal: Math.round(totals.grandTotal),
            onlineGrandTotal: Math.round(onlineTotals.grandTotal),
            onlinePaymentDiscount: onlineTotals.onlinePaymentDiscount,
            onlinePaymentDiscountPercent: onlineTotals.onlinePaymentDiscountPercent,
            creatorDiscount: creatorAmt,
        };
    }, [cart, appliedCoupon, configuration, discounts, creatorOffer]);

    const handleApplyCoupon = async (codeToApply: string) => {
        if (!codeToApply.trim()) return;
        setIsApplying(true);
        setCouponError(null);
        try {
            const response = await axios.post('/api/validate-coupon', {
                code: codeToApply,
                userId: currentUser?.id || null,
                subtotal: finalCartTotal
            });

            if (response.data.valid) {
                setAppliedCoupon({
                    code: response.data.coupon.code,
                    coupon_id: response.data.coupon.coupon_id,
                    discountAmount: response.data.discountAmount,
                    title: response.data.coupon.title
                });
                toast.success(`Coupon "${response.data.coupon.code}" applied successfully!`);
            } else {
                setCouponError(response.data.message || "Invalid coupon code");
                toast.error(response.data.message || "Invalid coupon code");
            }
        } catch (error: any) {
            console.error("Error applying coupon:", error);
            setCouponError("Failed to apply coupon. Please try again.");
            toast.error("Failed to apply coupon");
        } finally {
            setIsApplying(false);
        }
    };

    const handleRemoveCoupon = () => {
        setAppliedCoupon(null);
        setCouponCode('');
        setCouponError(null);
        toast.info("Coupon removed");
    };

    useEffect(() => {
        if (appliedCoupon) {
            const reValidate = async () => {
                try {
                    const response = await axios.post('/api/validate-coupon', {
                        code: appliedCoupon.code,
                        userId: currentUser?.id || null,
                        subtotal: finalCartTotal
                    });
                    if (response.data.valid) {
                        setAppliedCoupon(prev => prev ? {
                            ...prev,
                            discountAmount: response.data.discountAmount
                        } : null);
                    } else {
                        setAppliedCoupon(null);
                        setCouponError(`Coupon removed: ${response.data.message}`);
                        toast.error(`Coupon removed: ${response.data.message}`);
                    }
                } catch (err) {
                    console.error("Error re-validating coupon:", err);
                }
            };
            reValidate();
        }
    }, [finalCartTotal, currentUser?.id]);

    function clearCard() {
        clearCart()
        toast.success("Bag cleared successfully")
    }

    return (
        <section className='max-w-[1440px] mx-auto px-5 lg:px-10 xl:px-20 py-8 lg:py-16'>
            <div className='mb-4'>
                <Link
                    href='/products'
                    className="inline-flex items-center gap-2 text-xs md:text-sm font-bold tracking-widest text-primary hover:gap-3 transition-all group"
                >
                    <ArrowLeft size={16} className='group-hover:translate-x-[-2px] transition-transform' />
                    Continue Shopping
                </Link>
            </div>

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className='flex items-center justify-between mb-2  border-b border-gray-100 pb-6'
            >
                <div className='flex flex-col gap-1'>
                    <h1 className='text-3xl md:text-4xl font-bold tracking-tight text-primary '>Your Bag</h1>
                    <p className='text-sm text-gray-500 font-medium tracking-wide'>{cart.length} {cart.length === 1 ? 'item' : 'items'} in your cart</p>
                </div>
                {cart.length > 0 && (
                    <button
                        onClick={clearCard}
                        className='text-xs font-bold  tracking-widest text-red-500 hover:text-red-600 transition-colors py-2'
                    >
                        Clear All
                    </button>
                )}
            </motion.div>

            <div className='grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-16 items-start'>
                {/* Cart Items Column */}
                <div className='lg:col-span-8 flex flex-col gap-6'>
                    <div className='flex flex-col gap-4 min-h-[400px]'>
                        {!isReady ? (
                            Array.from({ length: 3 }).map((_, index) => (
                                <CartSkeleton key={index} />
                            ))
                        ) : (
                            <AnimatePresence mode='popLayout'>
                                {cart.length > 0 ? (
                                    cart.map((item, index) => (
                                        <motion.div
                                            key={`${item.productId}-${item.variant.selectedColor.name}-${item.variant.selectedSize.size}`}
                                            initial={{ opacity: 0, x: -10 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, x: -20 }}
                                            transition={{ duration: 0.3, delay: index * 0.05 }}
                                        >
                                            <CartCard data={item} />
                                        </motion.div>
                                    ))
                                ) : (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        className='flex flex-col items-center justify-center py-20 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200'
                                    >
                                        <div className='bg-white p-4 rounded-full shadow-sm mb-4'>
                                            <Truck className='text-gray-400' size={32} />
                                        </div>
                                        <h3 className='text-xl font-semibold text-primary mb-2'>Your bag is empty</h3>
                                        <p className='text-gray-500 mb-6'>Looks like you haven&apos;t added anything yet.</p>
                                        <Link
                                            href='/products'
                                            className='px-8 py-3 bg-black text-white text-xs font-bold  tracking-widest hover:bg-gray-800 transition-all rounded-full'
                                        >
                                            Start Shopping
                                        </Link>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        )}
                    </div>

                    <Link
                        href='/products'
                        className="hidden lg:flex items-center gap-2 text-sm font-bold tracking-widest text-primary hover:gap-3 transition-all mt-4 w-fit group"
                    >
                        <ArrowLeft size={18} className='group-hover:translate-x-[-2px] transition-transform' />
                        Continue Shopping
                    </Link>

                    {/* Trust Badges - Desktop Only (visible below items) */}
                    <div className='hidden lg:grid grid-cols-3 gap-6 mt-16 pt-10 border-t border-gray-100'>
                        <div className='flex items-start gap-4'>
                            <div className='bg-gray-50 p-3 rounded-xl'>
                                <ShieldCheck className='text-primary' size={24} strokeWidth={1.5} />
                            </div>
                            <div>
                                <h4 className='text-sm font-bold text-primary  tracking-tight'>Secure Checkout</h4>
                                <p className='text-xs text-gray-500 mt-1 leading-relaxed'>SSL encrypted payment processing for your security.</p>
                            </div>
                        </div>
                        <div className='flex items-start gap-4'>
                            <div className='bg-gray-50 p-3 rounded-xl'>
                                <RotateCcw className='text-primary' size={24} strokeWidth={1.5} />
                            </div>
                            <div>
                                <h4 className='text-sm font-bold text-primary  tracking-tight'>2-Day Returns</h4>
                                <p className='text-xs text-gray-500 mt-1 leading-relaxed'>Defective, wrong item, or size issue within 2 days of delivery.</p>
                            </div>
                        </div>
                        <div className='flex items-start gap-4'>
                            <div className='bg-gray-50 p-3 rounded-xl'>
                                <CreditCard className='text-primary' size={24} strokeWidth={1.5} />
                            </div>
                            <div>
                                <h4 className='text-sm font-bold text-primary  tracking-tight'>Payment Options</h4>
                                <p className='text-xs text-gray-500 mt-1 leading-relaxed'>Multiple secure ways to pay: Cards, UPI, Netbanking.</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Summary Column */}
                <aside className='lg:col-span-4 sticky top-28'>
                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.6, delay: 0.2 }}
                    >
                        <Checkout
                            totalMrp={totalOriginalPrice}
                            totaldiscount={totalDiscountAmount}
                            totalPrice={grandTotal}
                            onlineTotalPrice={onlineGrandTotal}
                            coupondiscount={creatorDiscount > 0 ? 0 : (appliedCoupon ? appliedCoupon.discountAmount : 0)}
                            creatorOffer={creatorOffer}
                            creatorDiscount={creatorDiscount}
                            onlinePaymentDiscount={onlinePaymentDiscount}
                            onlinePaymentDiscountPercent={onlinePaymentDiscountPercent}
                            shipping={shippingCharge}
                            tax={taxAmount}
                            taxEnabled={configuration.tax_enabled}
                            taxIncluded={isTaxIncluded(configuration)}
                            codEnabled={isCodEnabled(configuration)}
                            codFee={getCodFee(configuration)}
                            taxRate={Number(configuration.tax_rate || 0)}
                            shippingEnabled={configuration.shipping_enabled}
                            freeDeliveryEnabled={freeDeliveryRule.enabled}
                            freeDeliveryMinAmount={freeDeliveryRule.minAmount}
                            configuredShippingCharge={Number(configuration.shipping_charge || 0)}
                            netSubtotal={Math.max(0, finalCartTotal - (creatorDiscount > 0 ? creatorDiscount : (appliedCoupon ? appliedCoupon.discountAmount : 0)))}
                            suggestedProducts={suggestedProducts}
                            appliedCoupon={appliedCoupon}
                            couponCode={couponCode}
                            setCouponCode={setCouponCode}
                            couponError={couponError}
                            isApplying={isApplying}
                            onApplyCoupon={handleApplyCoupon}
                            onRemoveCoupon={handleRemoveCoupon}
                        />
                    </motion.div>

                    {/* Mobile Trust Badges (visible below summary) */}
                    <div className='lg:hidden flex flex-col gap-6 mt-10 p-6 bg-gray-50 rounded-2xl'>
                        <div className='flex items-center gap-4'>
                            <ShieldCheck className='text-primary' size={20} />
                            <span className='text-xs font-bold  tracking-tight'>Secure Encrypted Payments</span>
                        </div>
                        <div className='flex items-center gap-4'>
                            <RotateCcw className='text-primary' size={20} />
                            <span className='text-xs font-bold  tracking-tight'>2-Day Returns (Defect / Wrong / Size)</span>
                        </div>
                        <div className='flex items-center gap-4'>
                            <CreditCard className='text-primary' size={20} />
                            <span className='text-xs font-bold  tracking-tight'>Cards, UPI & Net Banking</span>
                        </div>
                    </div>
                </aside>
            </div>
        </section>
    )
}

export default CartSection
