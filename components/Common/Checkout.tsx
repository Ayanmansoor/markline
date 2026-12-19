'use client';
import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import CheckOutButton from './CheckoutButton';
import { CreditCard, Tag, Banknote, Loader2, Truck, CheckCircle2, Plus, Sparkles, Gift, AlertCircle } from 'lucide-react';
import type { ActiveCreatorOffer } from '@/lib/referrals';
import { useCartContext, newCartItem } from '@/Contexts/Cart.context';
import { calculateVariantPrice, getTaxLabel } from '@/lib/pricing';
import { getCloudflareImageUrl, safeJsonParse } from '@/lib/utils';
import { ConfettiBurst } from './ConfettiBurst';
import { toast } from 'sonner';

interface CheckoutProps {
    totalPrice: number;
    onlineTotalPrice?: number;
    totalMrp: number;
    totaldiscount: number;
    coupondiscount: number;
    creatorOffer?: ActiveCreatorOffer | null;
    creatorDiscount?: number;
    onlinePaymentDiscount?: number;
    onlinePaymentDiscountPercent?: number;
    shipping?: number;
    tax?: number;
    taxEnabled?: boolean;
    taxIncluded?: boolean;
    taxRate?: number;
    shippingEnabled?: boolean;
    freeDeliveryEnabled?: boolean;
    freeDeliveryMinAmount?: number;
    configuredShippingCharge?: number;
    netSubtotal?: number;
    suggestedProducts?: any[];
    appliedCoupon?: {
        code: string;
        coupon_id: string;
        discountAmount: number;
        title: string;
    } | null;
    couponCode?: string;
    setCouponCode?: (code: string) => void;
    couponError?: string | null;
    isApplying?: boolean;
    onApplyCoupon?: (code: string) => void;
    onRemoveCoupon?: () => void;
}

const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);
};

function Checkout({
    totalPrice,
    onlineTotalPrice = totalPrice,
    totalMrp,
    totaldiscount,
    coupondiscount,
    creatorOffer = null,
    creatorDiscount = 0,
    onlinePaymentDiscount = 0,
    onlinePaymentDiscountPercent = 0,
    shipping = 0,
    tax = 0,
    taxEnabled = false,
    taxIncluded = false,
    taxRate = 0,
    shippingEnabled = true,
    freeDeliveryEnabled = true,
    freeDeliveryMinAmount = 0,
    configuredShippingCharge = 79,
    netSubtotal = 0,
    suggestedProducts = [],
    appliedCoupon,
    couponCode,
    setCouponCode,
    couponError,
    isApplying,
    onApplyCoupon,
    onRemoveCoupon,
}: CheckoutProps) {
    const { cart, addToCart } = useCartContext();
    const [confettiTrigger, setConfettiTrigger] = useState(0);
    const [showOnlineTierTable, setShowOnlineTierTable] = useState(false);
    const prevUnlockedRef = useRef<boolean | null>(null);

    const isFreeDeliveryUnlocked = Boolean(
        shippingEnabled && freeDeliveryEnabled && shipping === 0 && netSubtotal > 0
    );

    const isCreatorDiscountApplied = Boolean(creatorOffer?.valid && creatorDiscount > 0);

    useEffect(() => {
        if (!isCreatorDiscountApplied || !creatorOffer?.code || typeof window === 'undefined') return;
        const storageKey = `mkl_creator_confetti_${creatorOffer.code}`;
        if (sessionStorage.getItem(storageKey)) return;
        sessionStorage.setItem(storageKey, '1');
        setConfettiTrigger((c) => c + 1);
    }, [isCreatorDiscountApplied, creatorOffer?.code]);

    useEffect(() => {
        if (prevUnlockedRef.current === null) {
            prevUnlockedRef.current = isFreeDeliveryUnlocked;
            if (isFreeDeliveryUnlocked) {
                setConfettiTrigger((c) => c + 1);
            }
            return;
        }
        if (!prevUnlockedRef.current && isFreeDeliveryUnlocked) {
            setConfettiTrigger((c) => c + 1);
        }
        prevUnlockedRef.current = isFreeDeliveryUnlocked;
    }, [isFreeDeliveryUnlocked]);

    const quickAddProduct = useMemo(() => {
        if (!Array.isArray(suggestedProducts) || suggestedProducts.length === 0) return null;
        const cartProductIds = new Set(cart.map((c) => Number(c.productId)));
        const candidates = suggestedProducts.filter(
            (p) => !cartProductIds.has(Number(p.id)) && Array.isArray(p.product_variants) && p.product_variants.length > 0
        );
        if (candidates.length === 0) return null;

        const remaining = Math.max(0, freeDeliveryMinAmount - netSubtotal);
        if (remaining > 0) {
            // Pick the most affordable product that helps bridge the free-delivery gap
            const sorted = [...candidates].sort((a, b) => {
                const pa = calculateVariantPrice(a.product_variants[0], a.product_variants[0]?.discounts).finalPrice;
                const pb = calculateVariantPrice(b.product_variants[0], b.product_variants[0]?.discounts).finalPrice;
                return Math.abs(pa - remaining) - Math.abs(pb - remaining);
            });
            return sorted[0];
        }
        return candidates[0];
    }, [suggestedProducts, cart, freeDeliveryMinAmount, netSubtotal]);

    const handleQuickAdd = (prod: any) => {
        const variant = prod?.product_variants?.[0];
        if (!variant) return;
        const rawImages = Array.isArray(variant.image_url) ? variant.image_url : [];
        const parsedImages = rawImages
            .map((img: any) => (typeof img === 'string' ? safeJsonParse(img) : img))
            .filter(Boolean)
            .map((img: any) => ({ ...img, image_url: getCloudflareImageUrl(img.image_url) }));
        const rawColors = Array.isArray(variant.colors) ? variant.colors : [];
        const firstColor = typeof rawColors[0] === 'string' ? safeJsonParse(rawColors[0]) : rawColors[0];
        const rawSizes = Array.isArray(variant.sizes) ? variant.sizes : [];
        const firstSize = typeof rawSizes[0] === 'string' ? safeJsonParse(rawSizes[0]) : rawSizes[0];
        const item: newCartItem = {
            productId: prod.id,
            productName: prod.name,
            slug: prod.slug,
            gender: prod.gender || 'women',
            url: 'product',
            quantity: 1,
            variant: {
                id: variant.id,
                sku: variant.sku || '',
                // Base prices only: the discount below is applied by calculateVariantPrice
                price: variant.price || 0,
                mrp: variant.mrp,
                retail_price: variant.retail_price,
                stock: variant.stock || 1,
                is_active: true,
                products_id: prod.id,
                selectedColor: firstColor || { name: 'Default', hex: '#000000' },
                selectedSize: firstSize || { size: 'Free', unit: '' },
                image_url: parsedImages,
                discounts: variant.discounts,
            },
        };
        addToCart(item);
        toast.success(`Added ${prod.name} to bag`);
    };

    return (
        <div className='flex flex-col gap-2 relative'>
            <ConfettiBurst triggerKey={confettiTrigger} />
            {/* Creator Audience Offer Card (matches Markline light coupon theme) */}
            {creatorOffer && totalPrice > 0 && (
                <div className="mb-1">
                    {isCreatorDiscountApplied ? (
                        <div className="py-3.5 px-4 sm:px-5 bg-white flex items-center justify-between gap-2 rounded-2xl border border-gray-300 shadow-3.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                                    <Gift className="w-4 h-4 text-green-700" />
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0">
                                    <span className="text-xs font-bold text-green-700 tracking-wide truncate">
                                        {creatorOffer.code} Applied
                                    </span>
                                    <span className="text-[11px] text-green-600 font-medium">
                                        Creator Audience Offer · Save {formatPrice(creatorDiscount)}
                                    </span>
                                </div>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider bg-green-100 text-green-700 px-2.5 py-1 rounded-full shrink-0">
                                Auto Applied
                            </span>
                        </div>
                    ) : creatorOffer.valid && creatorOffer.minimum_order_amount > netSubtotal ? (
                        <div className="rounded-2xl border border-gray-300 bg-white px-4 py-3 text-xs text-gray-600 shadow-sm">
                            Add <strong className="text-primary">{formatPrice(Math.ceil(creatorOffer.minimum_order_amount - netSubtotal))}</strong> more to unlock your creator offer (<strong className="text-green-700">{creatorOffer.code}</strong>).
                        </div>
                    ) : !creatorOffer.valid ? (
                        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-xs text-gray-500 shadow-sm">
                            {creatorOffer.reason || 'Creator offer is no longer available.'}
                        </div>
                    ) : null}
                </div>
            )
            }

            {/* Coupon Section (Hidden when creator coupon is auto-applied to enforce 1 coupon per order) */}
            {
                !isCreatorDiscountApplied && (
                    <div className="py-4 flex flex-col gap-3 bg-white rounded-2xl px-4 sm:px-5 border border-gray-300 shadow-sm overflow-hidden">
                        <span className="text-xs font-bold text-gray-500 tracking-wider flex items-center gap-1.5">
                            <Tag size={12} /> Coupon Code
                        </span>

                        {!appliedCoupon ? (
                            <div className="flex flex-col gap-2">
                                <div className="relative flex items-center w-full">
                                    <input
                                        type="text"
                                        placeholder="Enter coupon code"
                                        value={couponCode || ''}
                                        onChange={(e) => setCouponCode?.(e.target.value.toUpperCase())}
                                        className="w-full pl-3.5 pr-20 sm:pr-24 py-2.5 bg-gray-50/60 border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold uppercase focus:outline-none focus:ring-1.5 focus:ring-black focus:bg-white placeholder:text-gray-400 placeholder:normal-case transition-all disabled:opacity-60"
                                        disabled={isApplying}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                onApplyCoupon?.(couponCode || '');
                                            }
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => onApplyCoupon?.(couponCode || '')}
                                        disabled={isApplying || !couponCode?.trim()}
                                        className="absolute right-1 top-1 bottom-1 px-3.5 sm:px-4 bg-black text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-zinc-800 transition-all disabled:bg-gray-200 disabled:text-gray-400 cursor-pointer disabled:cursor-not-allowed flex items-center justify-center shrink-0"
                                    >
                                        {isApplying ? (
                                            <span className="flex items-center gap-1">
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                <span className="hidden sm:inline text-[10px]">Applying</span>
                                            </span>
                                        ) : (
                                            'Apply'
                                        )}
                                    </button>
                                </div>
                                {couponError && (
                                    <p className="text-xs text-red-500 font-medium mt-0.5">{couponError}</p>
                                )}
                            </div>
                        ) : (
                            <div className="flex items-center justify-between bg-green-50/60 border border-green-100 rounded-xl p-3.5">
                                <div className="flex flex-col gap-0.5">
                                    <span className="text-xs font-bold text-green-700  tracking-wide">
                                        {appliedCoupon.code} Applied
                                    </span>
                                    <span className="text-[10px] text-green-600 font-medium">
                                        Save {formatPrice(appliedCoupon.discountAmount)} on this order
                                    </span>
                                </div>
                                <button
                                    onClick={onRemoveCoupon}
                                    className="text-xs font-bold uppercase tracking-wider text-red-500 hover:text-red-600 px-2 py-1 transition-colors"
                                >
                                    Remove
                                </button>
                            </div>
                        )}
                    </div>
                )
            }
            <section className="bg-white border border-gray-300 rounded-3xl p-6 lg:p-8 shadow-sm">


                {totalPrice > 0 ? (
                    <div className="flex flex-col gap-5">


                        {/* Price Breakdown */}
                        <div className="flex flex-col gap-3 pb-6 border-b border-gray-50">
                            <div className="flex justify-between items-center group">
                                <span className="text-sm font-medium text-gray-500 group-hover:text-primary transition-colors">Original Price (MRP)</span>
                                <span className="text-sm font-bold text-primary">{formatPrice(totalMrp)}</span>
                            </div>

                            {totaldiscount > 0 && (
                                <div className="flex justify-between items-center group">
                                    <span className="text-sm font-medium text-gray-500 flex items-center gap-1.5 group-hover:text-green-600 transition-colors">
                                        <Tag size={14} /> Product Discount
                                    </span>
                                    <span className="text-sm font-bold text-green-600">-{formatPrice(totaldiscount)}</span>
                                </div>
                            )}

                            {isCreatorDiscountApplied && (
                                <div className="flex justify-between items-center group">
                                    <span className="text-sm font-medium text-zinc-900 flex items-center gap-1.5">
                                        <Gift size={14} className="text-amber-600" /> Creator Discount ({creatorOffer?.code})
                                    </span>
                                    <span className="text-sm font-bold text-green-600">-{formatPrice(creatorDiscount)}</span>
                                </div>
                            )}

                            {!isCreatorDiscountApplied && coupondiscount > 0 && (
                                <div className="flex justify-between items-center group">
                                    <span className="text-sm font-medium text-gray-500 flex items-center gap-1.5 group-hover:text-green-600 transition-colors">
                                        <Tag size={14} /> Coupon Discount
                                    </span>
                                    <span className="text-sm font-bold text-green-600">-{formatPrice(coupondiscount)}</span>
                                </div>
                            )}

                            {taxEnabled && tax > 0 && (
                                <div className="flex justify-between items-center group">
                                    <span className="text-sm font-medium text-gray-500 group-hover:text-primary transition-colors">
                                        {getTaxLabel(taxRate, taxIncluded)}
                                    </span>
                                    <span className="text-sm font-bold text-primary">{taxIncluded ? '' : '+'}{formatPrice(tax)}</span>
                                </div>
                            )}

                            {shippingEnabled && (
                                <div className="flex flex-col gap-2">
                                    <div className="flex justify-between items-center group">
                                        <span className="text-sm font-medium text-gray-500 group-hover:text-primary transition-colors">Shipping Fee</span>
                                        {shipping === 0 ? (
                                            <span className="text-xs font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded-full uppercase tracking-widest">Free</span>
                                        ) : (
                                            <span className="text-sm font-bold text-primary">+{formatPrice(shipping)}</span>
                                        )}
                                    </div>
                                    {freeDeliveryEnabled && shipping > 0 && freeDeliveryMinAmount > netSubtotal && (() => {
                                        const remaining = Math.ceil(freeDeliveryMinAmount - netSubtotal);
                                        const progress = Math.min(100, Math.max(8, Math.round((netSubtotal / freeDeliveryMinAmount) * 100)));
                                        return (
                                            <div className="mt-1 rounded-xl border border-amber-200 bg-amber-50/80 p-3 space-y-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 text-xs text-amber-950">
                                                        <Truck className="w-4 h-4 text-amber-600 shrink-0" />
                                                        <span>
                                                            Add <strong className="font-extrabold text-amber-700">{formatPrice(remaining)}</strong> more to save <strong className="font-extrabold text-emerald-700">{formatPrice(shipping)} shipping</strong>
                                                        </span>
                                                    </div>
                                                    <Link
                                                        href="/products"
                                                        className="text-[11px] font-bold text-amber-800 underline underline-offset-2 hover:text-black shrink-0"
                                                    >
                                                        Browse
                                                    </Link>
                                                </div>
                                                <div className="w-full h-1.5 bg-amber-200/70 rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                                                        style={{ width: `${progress}%` }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })()}
                                    {isFreeDeliveryUnlocked && (
                                        <div className="mt-1 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 space-y-1">
                                            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                <span>FREE Delivery Unlocked! You saved {formatPrice(configuredShippingCharge)}</span>
                                            </div>
                                            <p className="text-[11px] text-emerald-700 pl-6">
                                                Add 1 more item now with <strong className="font-bold">₹0 extra shipping</strong> — same-box dispatch.
                                            </p>
                                        </div>
                                    )}
                                    {netSubtotal > 0 && (() => {
                                        const nextTarget = netSubtotal < 800 ? 800 : netSubtotal < 2000 ? 2000 : null;
                                        const nextReward = netSubtotal < 800 ? 30 : netSubtotal < 2000 ? 100 : null;
                                        const remaining = nextTarget ? Math.ceil(nextTarget - netSubtotal) : 0;
                                        const progress = nextTarget
                                            ? Math.min(100, Math.max(10, Math.round((netSubtotal / nextTarget) * 100)))
                                            : 100;

                                        return (
                                            <div className="mt-1 rounded-xl border border-teal-200 bg-teal-50/70 p-3 space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 text-xs text-[#004d4a]">
                                                        <Sparkles className="w-4 h-4 text-[#006663] shrink-0" />
                                                        {nextTarget && nextReward ? (
                                                            <span>
                                                                Add <strong className="font-extrabold text-[#006663]">{formatPrice(remaining)}</strong> more &amp; Pay Online for <strong className="font-extrabold text-[#006663]">₹{nextReward} flat off</strong>
                                                            </span>
                                                        ) : (
                                                            <span className="font-bold text-[#006663]">
                                                                Max Online Savings Unlocked! Save ₹100 flat on Pay Online
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowOnlineTierTable((prev) => !prev)}
                                                            aria-label="Toggle online discount tier table"
                                                            className="inline-flex items-center justify-center text-[#006663] hover:text-[#004d4a] transition-colors cursor-pointer"
                                                        >
                                                            <AlertCircle className="w-3.5 h-3.5" />
                                                        </button>
                                                        {nextTarget && (
                                                            <Link
                                                                href="/products"
                                                                className="text-[11px] font-bold text-[#006663] underline underline-offset-2 hover:text-black"
                                                            >
                                                                Browse
                                                            </Link>
                                                        )}
                                                    </div>
                                                </div>
                                                {nextTarget && (
                                                    <div className="w-full h-1.5 bg-teal-200/70 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-[#006663] rounded-full transition-all duration-500"
                                                            style={{ width: `${progress}%` }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                    {quickAddProduct && (() => {
                                        const qVariant = quickAddProduct.product_variants?.[0];
                                        const qPrice = calculateVariantPrice(qVariant, qVariant?.discounts).finalPrice;
                                        const rawImg = Array.isArray(qVariant?.image_url) ? qVariant.image_url[0] : null;
                                        const parsedImg = typeof rawImg === 'string' ? safeJsonParse(rawImg) : rawImg;
                                        const imgUrl = parsedImg?.image_url ? getCloudflareImageUrl(parsedImg.image_url) : '/placeholder.svg';

                                        return (
                                            <div className="mt-1 flex items-center justify-between gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 p-2.5">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <img
                                                        src={imgUrl}
                                                        alt={quickAddProduct.name}
                                                        className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0 bg-white"
                                                    />
                                                    <div className="min-w-0">
                                                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                                                            <Sparkles className="w-3 h-3" />
                                                            {isFreeDeliveryUnlocked ? 'Ships Free With This Order' : 'Unlock Free Delivery'}
                                                        </p>
                                                        <p className="text-xs font-semibold text-gray-900 truncate">{quickAddProduct.name}</p>
                                                        <p className="text-[11px] font-bold text-gray-700">{formatPrice(qPrice)}</p>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleQuickAdd(quickAddProduct)}
                                                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-black text-white text-xs font-bold hover:bg-zinc-800 transition-colors cursor-pointer"
                                                >
                                                    <Plus className="w-3.5 h-3.5" />
                                                    Add
                                                </button>
                                            </div>
                                        );
                                    })()}
                                </div>
                            )}
                        </div>



                        {/* Totals: one per payment method, each equal to what checkout charges */}
                        <div className="flex flex-col gap-3 pt-2">
                            <div className="flex justify-between items-center">
                                <span className="text-sm font-bold text-primary">Cash on Delivery Total</span>
                                <span className="text-lg font-bold text-primary tracking-tight">{formatPrice(totalPrice)}</span>
                            </div>
                            {onlinePaymentDiscount > 0 && (
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center group">
                                        <span className="text-sm font-medium text-[#006663] inline-flex items-center gap-1.5">
                                            <span>Online Payment Offer {onlinePaymentDiscountPercent > 0 ? `(${onlinePaymentDiscountPercent}%)` : ''}</span>
                                            <button
                                                type="button"
                                                onClick={() => setShowOnlineTierTable((prev) => !prev)}
                                                aria-label="View online payment flat discount tiers"
                                                aria-expanded={showOnlineTierTable}
                                                className="inline-flex items-center justify-center text-[#006663]/80 hover:text-[#004d4a] transition-colors cursor-pointer"
                                            >
                                                <AlertCircle className="w-3.5 h-3.5" />
                                            </button>
                                        </span>
                                        <span className="text-sm font-bold text-[#006663]">-{formatPrice(onlinePaymentDiscount)}</span>
                                    </div>
                                    {showOnlineTierTable && (
                                        <div className="rounded-xl border border-teal-200 bg-white overflow-hidden text-xs">
                                            <table className="w-full text-left border-collapse">
                                                <thead>
                                                    <tr className="bg-teal-50/80 text-[#004d4a] border-b border-teal-200/80">
                                                        <th className="py-1.5 px-3 font-semibold">Order Value</th>
                                                        <th className="py-1.5 px-3 font-semibold text-right">Pay Online Off</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {[
                                                        { label: 'Below ₹800', off: '₹20 flat off', active: netSubtotal < 800 },
                                                        { label: '₹800 – ₹1,999', off: '₹30 flat off', active: netSubtotal >= 800 && netSubtotal < 2000 },
                                                        { label: '₹2,000 & above', off: '₹100 flat off', active: netSubtotal >= 2000 },
                                                    ].map((row) => (
                                                        <tr
                                                            key={row.label}
                                                            className={row.active ? 'bg-teal-50/70 text-[#006663] font-semibold' : 'text-gray-600'}
                                                        >
                                                            <td className="py-1.5 px-3">
                                                                {row.label}
                                                                {row.active && (
                                                                    <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-[#006663]">
                                                                        (Current)
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="py-1.5 px-3 text-right">{row.off}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            )}
                            <div className="flex justify-between items-center">
                                <span className="text-lg font-bold text-primary tracking-tight">Pay Online Total</span>
                                <div className='flex flex-col items-end'>
                                    <span className="text-2xl font-black text-primary tracking-tighter">{formatPrice(onlineTotalPrice)}</span>
                                    <p className='text-[10px] font-bold text-gray-400  tracking-widest mt-1'>Inclusive of all taxes</p>
                                </div>
                            </div>
                        </div>

                        {/* Action Buttons (Side by Side: Cash on Delivery & Pay Online) */}
                        <div className="mt-6 flex flex-col-reverse gap-2.5">
                            <CheckOutButton appliedCoupon={appliedCoupon} initialPaymentMethod="COD">
                                <button
                                    type="button"
                                    className="w-full h-13 py-3 px-3 rounded-xl border-2 border-black bg-white text-black text-xs sm:text-sm font-bold hover:bg-gray-50 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <Banknote className="w-4 h-4 shrink-0" />
                                    <span className="truncate">Cash on Delivery</span>
                                </button>
                            </CheckOutButton>

                            <CheckOutButton appliedCoupon={appliedCoupon} initialPaymentMethod="Razorpay">
                                <button
                                    type="button"
                                    className="w-full h-13 py-3 px-3 rounded-xl bg-[#006663] hover:bg-[#00524f] text-white text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer"
                                >
                                    <span className="truncate">
                                        {onlinePaymentDiscount > 0
                                            ? `Pay Online & Save ${formatPrice(onlinePaymentDiscount)}`
                                            : "Pay Online"}
                                    </span>
                                    <span className="flex items-center -space-x-1.5 shrink-0">
                                        <img
                                            src="/phone-pay.jpg"
                                            alt="PhonePe"
                                            className="w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white"
                                        />
                                        <img
                                            src="/google-pay.webp"
                                            alt="Google Pay"
                                            className="w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white"
                                        />
                                        <img
                                            src="/pytm.png"
                                            alt="Paytm"
                                            className="w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white"
                                        />
                                    </span>
                                </button>
                            </CheckOutButton>
                        </div>

                        {/* Trust Indicators */}
                        <div className="mt-6 pt-6 border-t border-gray-50 flex flex-col gap-4">
                            <div className='flex items-center justify-center gap-3 opacity-60 grayscale hover:grayscale-0 transition-all cursor-default'>
                                <img src="/paymentOption.svg" alt="Payments" className="h-6 object-contain" />
                            </div>
                            <p className="text-[10px] text-center font-medium text-gray-400 leading-relaxed max-w-[200px] mx-auto">
                                Secure payment options powered by industry leading providers.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col items-center gap-6 py-8">
                        <div className='bg-gray-50 p-4 rounded-full'>
                            <CreditCard className='text-gray-300' size={32} />
                        </div>
                        <p className="text-sm font-medium text-gray-500 text-center">Your summary will appear once you add items to the bag.</p>
                        <Link href="/products" className="w-full">
                            <button className="w-full bg-black text-white h-12 rounded-xl font-bold uppercase tracking-widest text-xs hover:bg-gray-800 transition-all">
                                Start Shopping
                            </button>
                        </Link>
                    </div>
                )}
            </section>
        </div >
    );
}

export default Checkout;
