import React, { useEffect, useMemo, useRef, useState } from 'react'

import { PiHeartThin } from "react-icons/pi";
import { CiDiscount1 } from "react-icons/ci";
import { BsCurrencyRupee, BsPlus } from "react-icons/bs";
import { MdKeyboardArrowDown } from "react-icons/md";
import { CiDeliveryTruck } from "react-icons/ci";
import ColorView from '../Common/ColorView';
// import BuyDailog from '@/Comman/BuyDailog';
import BuyDailog from './BuyDailog';
import AddToCardPopver from '../Common/AddToCardPopver';
import { newCartItem, useCartContext } from '@/Contexts/Cart.context';
import { Colors as colorProps, Colors, Images, ProductMainAboutProps, ProductMainProps, ProductsDataProps, ProductVariant, Sizes as sizeProps, Sizes } from '@/types/interfaces';
import { FaHeart } from 'react-icons/fa6';
import { useWishlists } from '@/Contexts/wishlist';
import Razorpay from 'razorpay';
import axios from 'axios';
import LoadRazorpay from '@/utils/loadrazorpay';
import BuyProduct from './BuyProduct';
import { toast } from 'sonner';
import { RotateCcw, Shield, Truck, ExternalLink, CheckCircle2, AlertCircle, Loader2, BadgeCheck, IndianRupee, Lock, ShieldCheck, Info, Zap } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useConfiguration } from '@/Contexts/Configuration.context';
import { ConfettiBurst } from '../Common/ConfettiBurst';
import { HiMiniMinusSmall } from 'react-icons/hi2';
import CustomReview from '../Common/CustomReview';
import { SizeChartModal } from '../Common/SizeChartModal';
import WhatsAppButton from '../Common/WhatsAppButton';
import ProductReviews from './ProductReviews';

import { usePathname } from 'next/navigation';
import { calculateVariantPrice, calculateShippingAndTax, getProductCardOnlineDiscount, getBestOnlinePaymentDiscount, getTaxLabel } from '@/lib/pricing';
import { getCloudflareImageUrl, safeJsonParse } from '@/lib/utils';
interface productsCart {
    colors: {
        color: colorProps
    },
    sizes: {
        size: sizeProps
    },
    quentitys: {
        quentity: number
    }
}


const allSizes = [
    { size: "35", unit: "EU" },
    { size: "36", unit: "EU" },
    { size: "37", unit: "EU" },
    { size: "38", unit: "EU" },
    { size: "39", unit: "EU" },
    { size: "40", unit: "EU" },
    { size: "41", unit: "EU" },

];
const parseVariantSizes = (variant?: ProductVariant | null): Sizes[] =>
    Array.isArray(variant?.sizes)
        ? variant.sizes.map((s: any) => (typeof s === 'string' ? safeJsonParse(s) : s)).filter(Boolean)
        : [];

const getFirstVariantColor = (variant?: ProductVariant | null): Colors | null => {
    const first: any = Array.isArray(variant?.colors) ? variant.colors[0] : null;
    return (typeof first === 'string' ? safeJsonParse(first) : first) ?? null;
};

function ProductAbout({ product, variant, onVariantChange, initialReviews }: ProductMainAboutProps & { initialReviews?: any[] }) {
    const { addToCart, isInCart, updateQuantity, getCartProduct } = useCartContext();
    const { isProductInWishlist } = useWishlists();
    const { configuration, discounts, creatorOffer } = useConfiguration();
    const onlineOffer = useMemo(() => getProductCardOnlineDiscount(discounts), [discounts]);
    const pathname = usePathname();
    /* ---------- local state ------------- */
    const [priceInfoOpen, setPriceInfoOpen] = useState(false);
    const [confettiTrigger, setConfettiTrigger] = useState(0);
    const prevFreeDeliveryRef = useRef<boolean | null>(null);
    const parsedImages = useMemo<Images[]>(
        () => Array.isArray(variant?.image_url)
            ? variant.image_url.map((i: any) => (typeof i === 'string' ? safeJsonParse(i) : i)).filter(Boolean)
            : [],
        [variant]
    );
    const parsedSizes = useMemo<Sizes[]>(() => parseVariantSizes(variant), [variant]);
    const [selectedColor, setSelectedColor] = useState<Colors | null>(() => getFirstVariantColor(variant));
    const [selectedSize, setSelectedSize] = useState<Sizes | null>(() => parseVariantSizes(variant)[0] ?? null);
    const [qty, setQty] = useState(1);

    /* ---------- Pincode Servicability state ---------- */
    const [pincode, setPincode] = useState('');
    const [isCheckingPincode, setIsCheckingPincode] = useState(false);
    const [pincodeResult, setPincodeResult] = useState<{
        checked: boolean;
        valid: boolean;
        city?: string;
        state?: string;
        estimatedDate?: string;
        codAvailable?: boolean;
    } | null>(null);

    const handleCheckPincode = async () => {
        const cleanPin = pincode.trim();
        if (!cleanPin || cleanPin.length !== 6 || !/^\d{6}$/.test(cleanPin)) {
            toast.error('Please enter a valid 6-digit PIN code');
            return;
        }

        setIsCheckingPincode(true);
        try {
            // 1. Try Shiprocket Serviceability API
            const shiprocketRes = await axios.get(`/api/check-serviceability?delivery_postcode=${cleanPin}`);

            if (shiprocketRes.data?.success && shiprocketRes.data?.serviceable) {
                const data = shiprocketRes.data;
                const formattedDate = data.etd
                    ? data.etd
                    : (() => {
                        const date = new Date();
                        date.setDate(date.getDate() + (data.estimated_delivery_days || 4));
                        return date.toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' });
                    })();

                setPincodeResult({
                    checked: true,
                    valid: true,
                    city: data.city || '',
                    state: data.state || '',
                    estimatedDate: formattedDate,
                    codAvailable: data.cod_available !== false,
                });
                setIsCheckingPincode(false);
                return;
            }

            // 2. Fallback to Postal Pincode API if Shiprocket is not configured or unserviceable
            const res = await axios.get(`https://api.postalpincode.in/pincode/${cleanPin}`);
            if (res.data?.[0]?.Status === 'Success' && res.data[0]?.PostOffice?.length > 0) {
                const postOffice = res.data[0].PostOffice[0];
                const city = postOffice.District || postOffice.Block || postOffice.Name || '';
                const state = postOffice.State || '';

                const deliveryDate = new Date();
                deliveryDate.setDate(deliveryDate.getDate() + 4);
                const options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
                const formattedDate = deliveryDate.toLocaleDateString('en-IN', options);

                setPincodeResult({
                    checked: true,
                    valid: true,
                    city,
                    state,
                    estimatedDate: formattedDate,
                    codAvailable: true,
                });
            } else {
                setPincodeResult({
                    checked: true,
                    valid: false,
                });
            }
        } catch (error) {
            console.error("Failed to check pincode:", error);
            setPincodeResult({
                checked: true,
                valid: false,
            });
        } finally {
            setIsCheckingPincode(false);
        }
    };

    const priceDetails = useMemo(() => {
        return calculateVariantPrice(variant || {}, variant?.discounts);
    }, [variant]);

    const itemSubtotal = priceDetails.finalPrice * qty;
    const onlineDiscountPreview = useMemo(
        () => getBestOnlinePaymentDiscount(discounts, itemSubtotal, 'ONLINE', qty),
        [discounts, itemSubtotal, qty]
    );
    const {
        shipping: shippingCharge,
        tax: taxAmount,
        grandTotal: payableTotal,
        taxEnabled,
        taxIncluded,
        taxRate,
        shippingEnabled,
        freeDeliveryEnabled,
        freeDeliveryMinAmount,
    } = useMemo(
        () => calculateShippingAndTax(itemSubtotal, configuration),
        [itemSubtotal, configuration]
    );

    const isFreeDeliveryUnlocked = Boolean(
        shippingEnabled && freeDeliveryEnabled && shippingCharge === 0 && itemSubtotal > 0
    );

    useEffect(() => {
        if (prevFreeDeliveryRef.current === null) {
            prevFreeDeliveryRef.current = isFreeDeliveryUnlocked;
            return;
        }
        if (!prevFreeDeliveryRef.current && isFreeDeliveryUnlocked) {
            setConfettiTrigger((c) => c + 1);
        }
        prevFreeDeliveryRef.current = isFreeDeliveryUnlocked;
    }, [isFreeDeliveryUnlocked]);

    /* ---------- all unique colours from every variant --------- */
    // const allColors = useMemo(() => {
    //     const colorMap = new Map<string, { color: Colors; image: Images | null }>();

    //     product?.product_variants.forEach(v => {
    //         const colors: Colors[] = Array.isArray(v.colors)
    //             ? v.colors.map((c: any) => (typeof c === 'string' ? JSON.parse(c) : c))
    //             : typeof v.colors === 'string'
    //                 ? JSON.parse(v.colors)
    //                 : [];

    //         const images: Images[] = Array.isArray(v.image_url)
    //             ? v.image_url.map((i: any) => (typeof i === 'string' ? JSON.parse(i) : i))
    //             : [];

    //         colors.forEach((c: Colors) => {
    //             if (!colorMap.has(c.name)) {
    //                 colorMap.set(c.name, {
    //                     color: c,
    //                     image: images[0] ?? null, // take the first image of this variant
    //                 });
    //             }
    //         });
    //     });

    //     return Array.from(colorMap.values());
    // }, [product]);

    const allColors = useMemo(() => {
        const colorMap = new Map<string, { color: Colors; image: Images | null }>();

        // ✅ collect ALL images from ALL variants first
        const allImages: Images[] = [];

        product?.product_variants?.forEach((v) => {
            if (Array.isArray(v.image_url)) {
                v.image_url.forEach((i: any) => {
                    try {
                        const parsed = typeof i === "string" ? safeJsonParse(i) : i;
                        if (parsed) allImages.push(parsed);
                    } catch { }
                });
            }
        });

        // ✅ now map colors to images globally
        product?.product_variants?.forEach((v) => {
            const colors: Colors[] = Array.isArray(v.colors)
                ? v.colors.map((c: any) =>
                    typeof c === "string" ? safeJsonParse(c) : c
                ).filter(Boolean)
                : [];

            colors.forEach((color: any) => {
                if (!color?.name || colorMap.has(color.name)) return;

                const matchedImage =
                    allImages.find(
                        (img: any) =>
                            img?.color?.toLowerCase() === color.name.toLowerCase()
                    ) ?? null;

                colorMap.set(color.name, {
                    color,
                    image: matchedImage,
                });
            });
        });

        return Array.from(colorMap.values());
    }, [product]);


    /* ---------- whenever current variant changes --------- */
    useEffect(() => {
        setSelectedColor(getFirstVariantColor(variant));
        setSelectedSize(parsedSizes[0] ?? null);
    }, [variant]);

    /* ---------- colour click handler ---------- */
    const handleColourClick = (c: Colors) => {
        setSelectedColor(c);

        const matched = product?.product_variants?.find(v => {
            const variantColors = Array.isArray(v.colors)
                ? v.colors.map((x: any) => (typeof x === 'string' ? safeJsonParse(x) : x)).filter(Boolean)
                : typeof v.colors === 'string'
                    ? (safeJsonParse(v.colors) || [])
                    : [];
            return variantColors.some((vc: Colors) => vc?.name === c.name);
        });

        if (matched) onVariantChange?.(matched);
    };

    /* ---------- all unique sizes across variants --------- */
    const displaySizes = useMemo(() => {
        const sizeMap = new Map<string, Sizes>();
        product?.product_variants?.forEach((v) => {
            const sizes: Sizes[] = Array.isArray(v.sizes)
                ? v.sizes.map((s: any) => (typeof s === 'string' ? safeJsonParse(s) : s)).filter(Boolean)
                : typeof v.sizes === 'string'
                    ? (safeJsonParse(v.sizes) || [])
                    : [];
            sizes.forEach((s) => {
                if (s && s.size) {
                    const key = `${s.size}-${s.unit || 'UK'}`;
                    if (!sizeMap.has(key)) {
                        sizeMap.set(key, { size: String(s.size), unit: s.unit || 'UK' });
                    }
                }
            });
        });

        const list = Array.from(sizeMap.values());
        if (list.length > 0) return list;

        return [
            { size: "6", unit: "UK" },
            { size: "7", unit: "UK" },
            { size: "8", unit: "UK" },
            { size: "9", unit: "UK" },
            { size: "10", unit: "UK" },
        ];
    }, [product]);

    /* ---------- get variant info (price & discount) for a specific size ---------- */
    const getSizeVariantInfo = (sizeObj: Sizes) => {
        let matchedVariant = product?.product_variants?.find((v) => {
            const vColors: Colors[] = Array.isArray(v.colors)
                ? v.colors.map((c: any) => (typeof c === 'string' ? safeJsonParse(c) : c)).filter(Boolean)
                : typeof v.colors === 'string' ? (safeJsonParse(v.colors) || []) : [];
            const vSizes: Sizes[] = Array.isArray(v.sizes)
                ? v.sizes.map((s: any) => (typeof s === 'string' ? safeJsonParse(s) : s)).filter(Boolean)
                : typeof v.sizes === 'string' ? (safeJsonParse(v.sizes) || []) : [];

            const colorMatch = selectedColor
                ? vColors.some((c) => c.name?.toLowerCase() === selectedColor.name?.toLowerCase())
                : true;
            const sizeMatch = vSizes.some((s) => String(s.size) === String(sizeObj.size));

            return colorMatch && sizeMatch;
        });

        if (!matchedVariant) {
            matchedVariant = product?.product_variants?.find((v) => {
                const vSizes: Sizes[] = Array.isArray(v.sizes)
                    ? v.sizes.map((s: any) => (typeof s === 'string' ? safeJsonParse(s) : s)).filter(Boolean)
                    : typeof v.sizes === 'string' ? (safeJsonParse(v.sizes) || []) : [];
                return vSizes.some((s) => String(s.size) === String(sizeObj.size));
            });
        }

        const targetVariant = matchedVariant || variant;

        if (!targetVariant) {
            return { price: 0, discountedPrice: 0, hasDiscount: false, variant: null };
        }

        const details = calculateVariantPrice(targetVariant, targetVariant.discounts);

        return {
            price: details.mrp,
            retailPrice: details.retailPrice,
            discountedPrice: details.finalPrice,
            discountPercent: targetVariant.discounts?.discount_persent || 0,
            hasDiscount: details.totalSavings > 0,
            variant: targetVariant
        };
    };

    /* ---------- size click handler ---------- */
    const handleSizeClick = (s: Sizes) => {
        setSelectedSize(s);
        const info = getSizeVariantInfo(s);
        if (info.variant && info.variant.id !== variant?.id) {
            onVariantChange?.(info.variant);
        }
    };

    /* ---------- add-to-cart ---------- */
    const handleAddToCart = () => {
        if (!selectedColor || !selectedSize) {
            toast.error('Please select colour and size');
            return;
        }

        const cartItem: newCartItem = {
            productId: product?.id,
            productName: product?.name,
            slug: product?.slug,
            gender: product?.gender,
            url: `${pathname}`,
            quantity: qty,
            variant: {
                ...variant,
                image_url: parsedImages,
                selectedColor,
                selectedSize,
            },
        };

        addToCart(cartItem);
        toast.success('Added to cart');
    };
    useEffect(() => {
        if (variant?.id && selectedColor?.name && selectedSize?.size) {
            const existingCartItem = getCartProduct({
                variantId: variant.id,
                colorName: selectedColor.name,
                size: selectedSize.size,
            });

            setQty(existingCartItem ? existingCartItem.quantity : 1);
        }
    }, [variant, selectedColor, selectedSize]);
    function increaseQuantity() {
        if (qty < 5) {
            setQty(prev => prev + 1);

            if (variant?.id && selectedColor?.name && selectedSize?.size &&
                isInCart({ variantId: variant.id, colorName: selectedColor.name, size: selectedSize.size })) {
                updateQuantity({
                    productId: product.id,
                    colorName: selectedColor,
                    size: selectedSize,
                    quantity: qty + 1,
                });
            }
        }
    }
    function decreaseQuantity() {
        if (qty > 1) {
            setQty(prev => prev - 1);

            if (variant?.id && selectedColor?.name && selectedSize?.size &&
                isInCart({ variantId: variant.id, colorName: selectedColor.name, size: selectedSize.size })) {
                updateQuantity({
                    productId: product.id,
                    colorName: selectedColor,
                    size: selectedSize,
                    quantity: qty - 1,
                });
            }
        }
    }

    const isSizeAvailable = (sizeObj: Sizes) => {
        if (selectedColor) {
            const colorVariants = product?.product_variants?.filter((v) => {
                const vColors: Colors[] = Array.isArray(v.colors)
                    ? v.colors.map((c: any) => (typeof c === 'string' ? safeJsonParse(c) : c)).filter(Boolean)
                    : typeof v.colors === 'string' ? (safeJsonParse(v.colors) || []) : [];
                return vColors.some((c) => c.name?.toLowerCase() === selectedColor.name?.toLowerCase());
            });

            if (colorVariants && colorVariants.length > 0) {
                return colorVariants.some((v) => {
                    const vSizes: Sizes[] = Array.isArray(v.sizes)
                        ? v.sizes.map((s: any) => (typeof s === 'string' ? safeJsonParse(s) : s)).filter(Boolean)
                        : typeof v.sizes === 'string' ? (safeJsonParse(v.sizes) || []) : [];
                    return vSizes.some((s) => String(s.size) === String(sizeObj.size));
                });
            }
        }

        return parsedSizes.some(
            (item) => String(item.size) === String(sizeObj.size)
        );
    };
    return (
        <>
            <ConfettiBurst triggerKey={confettiTrigger} />
            <div className=' flex items-start gap-2 md:gap-3  h-fit relative md:sticky md:top-14  flex-col w-full md:w-[35%] py-5 md:pl-5  lg:pl-10 '>

                <div className='flex items-start justify-between flex-col border-b border-gray-200 pb-2  w-full relative '>
                    <p className=' text-xs  sm:text-sm font-medium text-start gap-1  '>{product?.gender}</p>
                    <div className='flex flex-col gap-1 w-full relative'>
                        <h1 className=' text-lg md:text-xl  lg:text-2xl xl:text-3xl font-bold   uppercase' aria-label={product?.name} >{product?.name}</h1>
                    </div>

                    <div className='flex flex-col gap-1.5 w-full relative py-2 md:py-3'>
                        {/* Final Price, info dialog trigger & combined saving badge */}
                        <div className='flex items-center gap-2.5 flex-wrap'>
                            <span className='text-3xl lg:text-4xl font-extrabold text-black tracking-tight'>
                                ₹ {priceDetails.finalPrice.toLocaleString('en-IN')}
                            </span>
                            <button
                                type='button'
                                onClick={() => setPriceInfoOpen(true)}
                                aria-label='View price, tax and shipping breakdown'
                                title='View price, tax & shipping breakdown'
                                className='inline-flex items-center justify-center w-6 h-6 rounded-full border border-gray-300 bg-gray-50 text-gray-600 hover:bg-black hover:text-white hover:border-black transition-colors cursor-pointer'
                            >
                                <Info className='w-3.5 h-3.5' />
                            </button>
                            {priceDetails.totalSavingsPercent > 0 && (
                                <span className='text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full uppercase tracking-wider'>
                                    Save {priceDetails.totalSavingsPercent.toFixed(0)}%
                                </span>
                            )}
                        </div>

                        {/* Price Breakdown Dialog */}
                        <Dialog open={priceInfoOpen} onOpenChange={setPriceInfoOpen}>
                            <DialogContent className='sm:max-w-[400px] bg-white'>
                                <DialogHeader>
                                    <DialogTitle>Price Breakdown</DialogTitle>
                                    <DialogDescription>
                                        Exact payable summary for {qty} {qty === 1 ? 'item' : 'items'}.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className='space-y-2.5 text-sm pt-2'>
                                    <div className='flex justify-between text-gray-600'>
                                        <span>Item Price ({qty} &times; ₹{priceDetails.finalPrice.toLocaleString('en-IN')})</span>
                                        <span className='font-semibold text-gray-900'>₹{itemSubtotal.toLocaleString('en-IN')}</span>
                                    </div>
                                    {taxEnabled && !taxIncluded && taxAmount > 0 && (
                                        <div className='flex justify-between text-gray-600'>
                                            <span>{getTaxLabel(taxRate, taxIncluded)}</span>
                                            <span className='font-semibold text-gray-900'>{taxIncluded ? '' : '+'}₹{taxAmount.toLocaleString('en-IN')}</span>
                                        </div>
                                    )}
                                    {shippingEnabled && (
                                        <div className='flex justify-between text-gray-600'>
                                            <span>Shipping Fee</span>
                                            {shippingCharge === 0 ? (
                                                <span className='font-bold text-emerald-600'>FREE</span>
                                            ) : (
                                                <span className='font-semibold text-gray-900'>+₹{shippingCharge.toLocaleString('en-IN')}</span>
                                            )}
                                        </div>
                                    )}
                                    <div className='border-t pt-2.5 flex justify-between text-base font-bold text-gray-900'>
                                        <span>Total Payable</span>
                                        <span>₹{payableTotal.toLocaleString('en-IN')}</span>
                                    </div>
                                    {taxEnabled && taxIncluded && (
                                        <p className='text-[11px] text-right text-gray-400'>GST included in price</p>
                                    )}
                                    {onlineDiscountPreview.amount > 0 && (
                                        <div className='space-y-1.5'>
                                            <div className='flex justify-between text-xs font-semibold text-[#006663] bg-teal-50/70 border border-teal-200 rounded-lg px-2.5 py-2'>
                                                <span>Pay Online (Extra ₹{onlineDiscountPreview.amount} off)</span>
                                                <span>
                                                    ₹{calculateShippingAndTax(Math.max(0, itemSubtotal - onlineDiscountPreview.amount), configuration, itemSubtotal).grandTotal.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                            {itemSubtotal < 2000 && (
                                                <p className='text-[11px] text-[#006663] px-1'>
                                                    {itemSubtotal < 800
                                                        ? `Add ₹${Math.ceil(800 - itemSubtotal).toLocaleString('en-IN')} more to unlock ₹30 flat off (₹100 off at ₹2,000+) on Pay Online`
                                                        : `Add ₹${Math.ceil(2000 - itemSubtotal).toLocaleString('en-IN')} more to unlock ₹100 flat off on Pay Online`}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    {creatorOffer?.valid && (
                            <p className='mt-1.5 text-xs font-semibold text-zinc-900'>
                                Creator Offer ({creatorOffer.code}): Extra{' '}
                                {creatorOffer.discount_type?.toUpperCase() === 'PERCENTAGE'
                                    ? `${creatorOffer.discount_value}%`
                                    : `₹${creatorOffer.discount_value}`}{' '}
                                off applied at checkout
                            </p>
                        )}
                        {shippingEnabled && freeDeliveryEnabled && shippingCharge > 0 && freeDeliveryMinAmount > itemSubtotal && (
                                        <div className='mt-2 rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-xs text-amber-900'>
                                            Add <strong>₹{Math.ceil(freeDeliveryMinAmount - itemSubtotal).toLocaleString('en-IN')}</strong> more to unlock <strong>FREE delivery</strong> and save ₹{shippingCharge}!
                                        </div>
                                    )}
                                </div>
                            </DialogContent>
                        </Dialog>

                        {/* MRP and Retail Price details */}
                        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-gray-500 mt-1'>
                            {priceDetails.mrp > 0 && (
                                <p>
                                    MRP: <span className='line-through text-gray-400'>₹ {priceDetails.mrp.toLocaleString('en-IN')}</span>
                                </p>
                            )}

                            {priceDetails.baseDiscount > 0 && (
                                <p>
                                    Retail Price: <span>₹ {priceDetails.retailPrice.toLocaleString('en-IN')}</span>
                                </p>
                            )}

                            {priceDetails.promoDiscount > 0 && (
                                <p className='text-red-500 font-semibold'>
                                    Promo: -₹ {priceDetails.promoDiscount.toLocaleString('en-IN')} ({variant?.discounts?.discount_persent}% OFF)
                                </p>
                            )}
                        </div>

                        {priceDetails.totalSavings > 0 && (
                            <p className='text-xs font-bold text-green-600 mt-0.5'>
                                Total Savings: ₹ {priceDetails.totalSavings.toLocaleString('en-IN')} on MRP
                            </p>
                        )}

                        {creatorOffer?.valid && (
                            <p className='mt-1.5 text-xs font-semibold text-zinc-900'>
                                Creator Offer ({creatorOffer.code}): Extra{' '}
                                {creatorOffer.discount_type?.toUpperCase() === 'PERCENTAGE'
                                    ? `${creatorOffer.discount_value}%`
                                    : `₹${creatorOffer.discount_value}`}{' '}
                                off applied at checkout
                            </p>
                        )}
                        {shippingEnabled && freeDeliveryEnabled && shippingCharge > 0 && freeDeliveryMinAmount > itemSubtotal && (
                            <div className='mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950'>
                                <div className='flex items-center gap-2'>
                                    <Truck className='w-4 h-4 text-amber-600 shrink-0' />
                                    <span>
                                        Add <strong className='font-extrabold text-amber-700'>₹{Math.ceil(freeDeliveryMinAmount - itemSubtotal).toLocaleString('en-IN')}</strong> more for <strong className='font-extrabold text-emerald-700'>FREE delivery</strong> (save ₹{shippingCharge})
                                    </span>
                                </div>
                                {qty < 5 && (
                                    <button
                                        type='button'
                                        onClick={increaseQuantity}
                                        className='shrink-0 px-2.5 py-1 rounded-md bg-black text-white text-[11px] font-bold hover:bg-zinc-800 transition-colors cursor-pointer'
                                    >
                                        +1 Qty
                                    </button>
                                )}
                            </div>
                        )}

                        {shippingEnabled && freeDeliveryEnabled && shippingCharge === 0 && (
                            <div className='mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs font-semibold text-emerald-800 w-fit'>
                                <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600 shrink-0' />
                                <span>Eligible for FREE Delivery</span>
                            </div>
                        )}
                    </div>
                </div>



                <div className='flex items-center   relative flex-col gap-2 w-full  border-b border-gray-200 pb-3'>

                    <p className='text-sm  md:text-base text-gray-900 font-semibold flex items-center  justify-between w-full'>More Color :
                    </p>

                    <section className='w-full flex flex-wrap items-center gap-2'>
                        {allColors.map(({ color, image }, index) => (
                            <section className={` rounded-sm flex-col gap-1 md:gap-2  flex items-center   border border-gray-300  `} key={index}>
                                <div
                                    key={index}
                                    className={`  h-[80px] md:h-[100px] w-[80px] aspect-square md:w-[80px]   overflow-hidden  cursor-pointer 
                             ${selectedColor?.name === color.name ? "border-primary" : "border-gray-300"}`}
                                    onClick={() => handleColourClick(color)}
                                    title={color.name}
                                >
                                    {image?.image_url ? (
                                        <img
                                            src={getCloudflareImageUrl(image.image_url)}
                                            alt={color.name}
                                            className="object-cover w-full  h-full"
                                        />
                                    ) : (
                                        <div
                                            style={{ backgroundColor: color.hex }}
                                            className="w-full h-full"
                                        />
                                    )}
                                </div>
                            </section>
                        ))}
                    </section>
                </div>

                <div className='flex items-center justify-start'>
                    {
                        (variant?.stock !== undefined && variant.stock >= 0) ?
                            <p className='text-base font-semibold text-[#128C7E]'> In Stock </p>
                            :
                            <p className='text-base font-semibold text-gray-800 '> Out Of Stock</p>

                    }
                </div>

                {/* Size section */}
                {displaySizes?.length > 0 && (
                    <div className='w-full flex flex-col gap-2.5 my-2 border-b border-gray-200 pb-4'>
                        <div className='flex items-center justify-between w-full'>
                            <p className='text-sm md:text-base font-normal text-gray-900'>
                                Size: <span className='font-bold text-black'>{selectedSize ? `${selectedSize.size} ${selectedSize.unit || 'UK'}` : ''}</span>
                            </p>
                            <SizeChartModal />
                        </div>

                        <div className='grid grid-cols-3 sm:grid-cols-3 gap-2.5 w-full'>
                            {displaySizes.map((item, index) => {
                                const available = isSizeAvailable(item);
                                const isSelected = selectedSize?.size === item.size;
                                const sizeVariantInfo = getSizeVariantInfo(item);

                                const formattedPrice = sizeVariantInfo.discountedPrice
                                    ? `₹${Number(sizeVariantInfo.discountedPrice).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : null;

                                const formattedOriginalPrice = (sizeVariantInfo.hasDiscount && sizeVariantInfo.price)
                                    ? `₹${Number(sizeVariantInfo.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : null;

                                return (
                                    <div
                                        key={index}
                                        onClick={() => available && handleSizeClick(item)}
                                        className={`
                                            relative rounded-xl overflow-hidden border transition-all duration-200 select-none
                                            ${available ? "cursor-pointer" : "cursor-not-allowed opacity-50 bg-gray-50/60"}
                                            ${isSelected
                                                ? "border-[2px] border-[#1d5bd8] shadow-xs"
                                                : "border-gray-300 hover:border-gray-400 bg-white"
                                            }
                                        `}
                                    >
                                        {/* Top Size Header */}
                                        <div className={`px-3 py-1.5 md:py-2 text-left font-bold text-sm md:text-base ${isSelected ? "bg-[#eef5ff] text-slate-900" : "bg-white text-slate-900"
                                            }`}>
                                            {item.size} {item.unit || 'UK'}
                                        </div>

                                        {/* Divider */}
                                        <div className={`border-b ${isSelected ? "border-blue-200" : "border-gray-200"}`} />

                                        {/* Bottom Price Container */}
                                        <div className="px-3 py-1.5 md:py-2 text-left flex flex-col justify-center bg-white">
                                            {formattedPrice && (
                                                <span className="font-semibold text-xs md:text-sm text-slate-900 leading-tight">
                                                    {formattedPrice}
                                                </span>
                                            )}
                                            {formattedOriginalPrice && (
                                                <span className="line-through text-gray-400 text-[10px] md:text-xs font-normal leading-tight mt-0.5">
                                                    {formattedOriginalPrice}
                                                </span>
                                            )}
                                        </div>

                                        {/* Not available diagonal strikethrough */}
                                        {!available && (
                                            <span className="absolute inset-0 pointer-events-none overflow-hidden">
                                                <span className="absolute top-1/2 left-[-20%] w-[140%] h-[1px] bg-gray-400/70 rotate-[-25deg]" />
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}



                <div className='w-full fixed bottom-0 left-0 right-0 px-4 bg-white sm:bg-transparent py-3 sm:py-0 z-30 flex flex-col gap-2.5 sm:relative sm:px-0'>
                    {/* Row 1: Quantity Stepper + Add to Cart */}
                    <div className='flex items-center gap-2.5 w-full'>
                        <div className='flex items-center justify-between border border-[#006663] rounded-xl h-12 px-2 w-[112px] sm:w-[126px] shrink-0 bg-white'>
                            <button
                                type='button'
                                aria-label='Decrease quantity'
                                className='p-1.5 text-[#006663] hover:bg-[#006663]/10 rounded-lg transition-colors active:scale-95 disabled:opacity-40'
                                onClick={decreaseQuantity}
                                disabled={qty <= 1}
                            >
                                <HiMiniMinusSmall className='text-lg' />
                            </button>
                            <span className='text-sm sm:text-base font-bold text-gray-900 tabular-nums'>{qty}</span>
                            <button
                                type='button'
                                aria-label='Increase quantity'
                                className='p-1.5 text-[#006663] hover:bg-[#006663]/10 rounded-lg transition-colors active:scale-95 disabled:opacity-40'
                                onClick={increaseQuantity}
                                disabled={qty >= 5}
                            >
                                <BsPlus className='text-lg' />
                            </button>
                        </div>

                        <button
                            type='button'
                            className='flex-1 h-12 rounded-xl border border-[#006663] bg-white text-[#006663] text-xs sm:text-sm font-bold uppercase tracking-wider hover:bg-[#006663]/5 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed'
                            disabled={!selectedColor || !selectedSize}
                            onClick={handleAddToCart}
                        >
                            {(variant?.id && selectedColor?.name && selectedSize?.size &&
                                isInCart({ variantId: variant.id, colorName: selectedColor.name, size: selectedSize.size }))
                                ? "Added to Cart"
                                : "Add to Cart"}
                        </button>
                    </div>

                    {/* Row 2: Full-Width Buy Now with UPI Logos */}
                    <BuyDailog
                        product={{ ...product, selectedColor: selectedColor, selectedSize: selectedSize, quantity: qty }}
                        selectedVariant={variant}
                    >
                        <button
                            type='button'
                            disabled={!(selectedColor?.name && selectedSize?.size)}
                            className='btn-shine w-full h-12 rounded-xl bg-gradient-to-r from-[#007d79] via-[#006663] to-[#005957] text-white text-sm font-bold flex items-center justify-center gap-2.5 shadow-md hover:opacity-95 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer'
                        >
                            <span className='flex items-center gap-1.5'>
                                <Zap className='w-4 h-4 shrink-0 fill-current' aria-hidden='true' />
                                {onlineDiscountPreview.amount > 0
                                    ? `Buy Now & Save ₹${onlineDiscountPreview.amount} Online`
                                    : 'Buy Now'}
                            </span>
                            <span className='flex items-center -space-x-1.5 shrink-0'>
                                <img
                                    src='/phone-pay.jpg'
                                    alt='PhonePe'
                                    className='w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white'
                                />
                                <img
                                    src='/google-pay.webp'
                                    alt='Google Pay'
                                    className='w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white'
                                />
                                <img
                                    src='/pytm.png'
                                    alt='Paytm'
                                    className='w-5 h-5 rounded-full object-cover bg-white ring-1 ring-white'
                                />
                            </span>
                        </button>
                    </BuyDailog>

                    {/* Payment Modes & Razorpay Trust Strip */}
                    <div className='relative w-full bg-[#eef2ff] rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] sm:text-xs'>
                        <span className='absolute -top-1.5 left-6 w-3 h-3 bg-[#eef2ff] rotate-45' />
                        <span className='font-semibold text-gray-800 relative z-10'>
                            All payment modes and COD available
                        </span>
                        <span className='text-[11px] text-gray-500 flex items-center gap-1 shrink-0 relative z-10'>
                            <span>Secured by</span>
                            <span className='font-extrabold italic text-[#1e3a8a] tracking-tight'>Razorpay</span>
                        </span>
                    </div>
                </div>

                {/* Marketplace Availability (Amazon & Flipkart) */}
                {(product?.amazon_url || product?.flipkart_url) && (
                    <div className='w-full my-3 p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-50/50 via-white to-slate-50 border border-amber-200/80 shadow-xs flex flex-col gap-2.5'>
                        <div className='flex items-center justify-between flex-wrap gap-2'>
                            <span className='text-xs font-bold text-slate-900 tracking-wide flex items-center gap-1.5'>
                                <span className='w-2 h-2 rounded-full bg-emerald-500 animate-pulse' />
                                Also Available On Marketplaces
                            </span>
                            <span className='text-xs font-bold text-emerald-700 bg-emerald-100/90 px-2.5 py-0.5 rounded-full border border-emerald-200 shadow-2xs'>
                                Marketplace has cheaper price, buy from there
                            </span>
                        </div>

                        <div className={`grid ${product.amazon_url && product.flipkart_url ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-2.5`}>
                            {product.amazon_url && (
                                <a
                                    href={product.amazon_url}
                                    target='_blank'
                                    rel='noopener noreferrer'
                                    className='group relative flex items-center justify-between px-3.5 py-2.5 bg-white border border-slate-200 hover:border-amber-500 rounded-xl shadow-xs hover:shadow-md transition-all duration-300 active:scale-95'
                                >
                                    <div className='flex items-center gap-2.5'>
                                        <img
                                            src='/amazon.png'
                                            alt='Amazon'
                                            className='h-7 w-auto max-w-[36px] object-contain rounded'
                                        />
                                        <div className='text-left'>
                                            <span className='block text-lg font-bold text-slate-900 leading-tight'>Amazon</span>
                                            <span className='block text-sm text-slate-500 font-medium'>
                                                Buy from Amazon
                                            </span>
                                        </div>
                                    </div>
                                    <ExternalLink className='w-5 h-5 text-slate-400 group-hover:text-amber-600 transition-colors' />
                                </a>
                            )}

                            {product.flipkart_url && (
                                <a
                                    href={product.flipkart_url}
                                    target='_blank'
                                    rel='noopener noreferrer'
                                    className='group relative flex items-center justify-between px-3.5 py-2.5 bg-white border border-slate-200 hover:border-blue-500 rounded-xl shadow-xs hover:shadow-md transition-all duration-300 active:scale-95'
                                >
                                    <div className='flex items-center gap-2.5'>
                                        <img
                                            src='/flipkart.png'
                                            alt='Flipkart'
                                            className='h-7 w-auto max-w-[36px] object-contain rounded'
                                        />
                                        <div className='text-left'>
                                            <span className='block text-lg font-bold text-slate-900 leading-tight'>Flipkart</span>
                                            <span className='block text-sm text-slate-500 font-medium'>
                                                Buy from Flipkart
                                            </span>
                                        </div>
                                    </div>
                                    <ExternalLink className='w-5 h-5 text-slate-400 group-hover:text-blue-600 transition-colors' />
                                </a>
                            )}
                        </div>
                    </div>
                )}

                {/* Check Delivery Date / Pincode Serviceability */}
                <div className='w-full flex flex-col gap-3 py-4 border-b border-gray-200'>
                    <h3 className='text-sm sm:text-base font-medium text-gray-900'>
                        Check Delivery Date
                    </h3>

                    <div className='flex items-center w-full border border-gray-300 rounded-xl overflow-hidden bg-white focus-within:border-[#006663] transition-all'>
                        <input
                            type='text'
                            maxLength={6}
                            placeholder='Enter your pincode'
                            value={pincode}
                            onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, '');
                                setPincode(val);
                                if (pincodeResult) setPincodeResult(null);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleCheckPincode();
                                }
                            }}
                            className='w-full py-2.5 px-3.5 text-sm text-gray-900 focus:outline-none placeholder:text-gray-400'
                        />
                        <button
                            type='button'
                            onClick={() => {
                                if (pincodeResult?.checked) {
                                    setPincode('');
                                    setPincodeResult(null);
                                } else {
                                    handleCheckPincode();
                                }
                            }}
                            disabled={isCheckingPincode || (!pincodeResult && pincode.length !== 6)}
                            className='px-5 py-2.5 bg-[#006663] hover:bg-[#00524f] text-white text-sm font-semibold transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1.5 cursor-pointer'
                        >
                            {isCheckingPincode ? (
                                <Loader2 size={15} className='animate-spin' />
                            ) : pincodeResult?.checked ? (
                                'Change'
                            ) : (
                                'Check'
                            )}
                        </button>
                    </div>

                    {pincodeResult && pincodeResult.valid && (
                        <div className='flex flex-col gap-1.5 p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-gray-700'>
                            <div className='flex items-center gap-2 text-emerald-800 font-bold'>
                                <CheckCircle2 size={16} className='text-emerald-600 shrink-0' />
                                <span>Serviceable at {pincodeResult.city ? `${pincodeResult.city}, ${pincodeResult.state}` : `PIN ${pincode}`}</span>
                            </div>
                            <div className='flex items-center gap-2 pl-6 text-gray-700 font-semibold'>
                                <Truck size={14} className='text-gray-500 shrink-0' />
                                <span>Expected Delivery by <strong className='text-gray-900'>{pincodeResult.estimatedDate}</strong></span>
                            </div>
                        </div>
                    )}

                    {pincodeResult && !pincodeResult.valid && (
                        <div className='flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600 font-semibold'>
                            <AlertCircle size={16} className='shrink-0' />
                            <span>Invalid PIN code or location not serviceable. Please check again.</span>
                        </div>
                    )}

                    {/* Trust & Dispatch Highlights */}
                    <div className='flex flex-col gap-3.5 pt-3'>
                        <div className='flex items-start gap-3'>
                            <BadgeCheck className='w-5 h-5 text-gray-800 shrink-0 mt-0.5' strokeWidth={1.75} />
                            <div>
                                <p className='text-xs sm:text-sm font-bold text-gray-900'>100% Originals</p>
                                <p className='text-xs text-gray-500'>Only original branded products</p>
                            </div>
                        </div>

                        <div className='flex items-start gap-3'>
                            <IndianRupee className='w-5 h-5 text-gray-800 shrink-0 mt-0.5' strokeWidth={1.75} />
                            <div>
                                <p className='text-xs sm:text-sm font-bold text-gray-900'>Cash on delivery</p>
                                <p className='text-xs text-gray-500'>Pay with cash or UPI at your doorstep</p>
                            </div>
                        </div>

                        <div className='flex items-start gap-3'>
                            <Lock className='w-5 h-5 text-gray-800 shrink-0 mt-0.5' strokeWidth={1.75} />
                            <div>
                                <p className='text-xs sm:text-sm font-bold text-gray-900'>Secure Checkout</p>
                                <p className='text-xs text-gray-500'>100% Safe &amp; Secure</p>
                            </div>
                        </div>

                        <div className='flex items-start gap-3'>
                            <ShieldCheck className='w-5 h-5 text-gray-800 shrink-0 mt-0.5' strokeWidth={1.75} />
                            <div>
                                <p className='text-xs sm:text-sm font-bold text-gray-900'>100% Warranty</p>
                                <p className='text-xs text-gray-500'>Manufacturing defects fully covered for the first 3 months</p>
                            </div>
                        </div>

                        <div className='flex items-start gap-3 pt-1 border-t border-gray-100'>
                            <Truck className='w-5 h-5 text-gray-800 shrink-0 mt-0.5' strokeWidth={1.75} />
                            <p className='text-xs sm:text-sm font-medium text-gray-700'>
                                Estd. Dispatch 7 working days
                            </p>
                        </div>
                    </div>
                </div>

                <ProductReviews productId={product.id} productName={product.name} initialReviews={initialReviews} />




            </div>
        </>
    )
}

export default ProductAbout
