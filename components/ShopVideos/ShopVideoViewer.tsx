'use client'
import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Swiper, SwiperSlide } from 'swiper/react'
import { EffectCoverflow, Keyboard, Navigation } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/effect-coverflow'
import { ChevronLeft, ChevronRight, ExternalLink, Heart, Share2, Volume2, VolumeX, X } from 'lucide-react'
import { toast } from 'sonner'
import ProductQuickViewDialog from '../Common/ProductQuickViewDialog'
import { useWishlists } from '@/Contexts/wishlist'
import { ShopVideo, getVideoProductInfo, formatINR, getVideoUrl, getVideoPoster } from './shopVideoUtils'

/** White product card at the bottom of the playing video. */
function ProductCard({ product, onClose, fullWidth }: { product: any; onClose: () => void; fullWidth: boolean }) {
    const info = getVideoProductInfo(product)
    if (!info) return null
    return (
        <div className={`${fullWidth ? 'w-full' : 'w-[85%]'} shrink-0 snap-start rounded-lg bg-white p-2.5 shadow-lg`}>
            <div className='flex items-start gap-2'>
                {info.thumbnail && (
                    <img src={info.thumbnail} alt={info.name} width={36} height={36} className='h-9 w-9 shrink-0 rounded object-cover bg-gray-100' />
                )}
                <div className='min-w-0 flex-1'>
                    <p className='text-[11px] font-semibold leading-tight text-gray-900 line-clamp-2'>{info.name}</p>
                    <p className='mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-tight'>
                        <span className='font-bold text-gray-950'>{formatINR(info.finalPrice)}</span>
                        {info.savingsPercent > 0 && (
                            <>
                                <span className='text-[10px] text-gray-400 line-through'>{formatINR(info.mrp)}</span>
                                <span className='text-[10px] font-bold text-green-600'>{info.savingsPercent}% OFF</span>
                            </>
                        )}
                    </p>
                </div>
                <Link href={info.url} onClick={onClose} aria-label={`Open ${info.name}`} className='shrink-0 text-gray-500 hover:text-black'>
                    <ExternalLink className='h-3.5 w-3.5' />
                </Link>
            </div>
            <ProductQuickViewDialog product={product} currentVariant={info.variant}>
                <button type='button' className='mt-2.5 w-full rounded-md bg-[#2b2b2b] py-2 text-[10px] font-bold uppercase tracking-wide text-white hover:bg-black active:scale-[0.98] transition'>
                    Add to cart
                </button>
            </ProductQuickViewDialog>
        </div>
    )
}

interface SlideProps {
    video: ShopVideo
    isActive: boolean
    /** Active slide or its direct neighbours: only these get a video source. */
    isNear: boolean
    muted: boolean
    setMuted: (m: boolean) => void
    onClose: () => void
}

function ViewerSlide({ video, isActive, isNear, muted, setMuted, onClose }: SlideProps) {
    const ref = useRef<HTMLVideoElement>(null)
    const progressRef = useRef<HTMLDivElement>(null)
    // Ready for several products per video; today a video has one (product_id).
    const products: any[] = video.product ? [video.product] : []
    const mainInfo = getVideoProductInfo(products[0])
    const productId = products[0]?.id
    const { addToWishlist, removeFromWishlist, wishlist, isProductInWishlist } = useWishlists()
    const [liked, setLiked] = useState(false)

    useEffect(() => {
        setLiked(productId ? isProductInWishlist({ productId }) : false)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wishlist.length, productId])

    // Play the active video, pause the others.
    useEffect(() => {
        const el = ref.current
        if (!el) return
        if (isActive) {
            el.currentTime = 0
            el.play().catch(() => {
                // Browser refused sound without a tap: play muted instead.
                if (!el.muted) {
                    setMuted(true)
                    el.muted = true
                    el.play().catch(() => { })
                }
            })
        } else {
            el.pause()
        }
    }, [isActive, isNear, setMuted])

    useEffect(() => {
        if (ref.current) ref.current.muted = muted
    }, [muted, isNear])

    // Thin progress bar at the top (updated directly, no re-render per frame).
    const onTimeUpdate = () => {
        const el = ref.current
        if (el && progressRef.current && el.duration) {
            progressRef.current.style.width = `${(el.currentTime / el.duration) * 100}%`
        }
    }

    const togglePlay = () => {
        const el = ref.current
        if (!el || !isActive) return
        if (el.paused) el.play().catch(() => { })
        else el.pause()
    }

    const toggleLike = () => {
        if (!productId || !mainInfo) return
        if (liked) {
            removeFromWishlist({ productId })
        } else {
            addToWishlist({
                name: mainInfo.name,
                productId,
                price: mainInfo.variant?.price || 0,
                quantity: 1,
                color: [],
                size: [],
                image_urls: mainInfo.images || [],
                discounts: mainInfo.variant?.discounts as any,
                discount_key: products[0]?.discount_key || '',
                slug: mainInfo.slug,
            })
        }
    }

    const share = async () => {
        const url = `${window.location.origin}${mainInfo?.url || ''}`
        const title = mainInfo?.name || 'Markline'
        try {
            if (navigator.share) {
                await navigator.share({ title, url })
            } else {
                await navigator.clipboard.writeText(url)
                toast.success('Link copied')
            }
        } catch {
            // user closed the share sheet
        }
    }

    const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/65 transition-colors'
    const poster = getVideoPoster(video.video_url, isActive ? 720 : 480)

    return (
        <div className='relative h-full w-full overflow-hidden bg-black'>
            {isNear ? (
                <video
                    ref={ref}
                    src={getVideoUrl(video.video_url, 720)}
                    poster={poster}
                    preload={isActive ? 'auto' : 'metadata'}
                    muted={muted}
                    loop
                    playsInline
                    onClick={togglePlay}
                    onTimeUpdate={isActive ? onTimeUpdate : undefined}
                    aria-label={mainInfo?.name || 'Markline video'}
                    className='h-full w-full object-cover'
                />
            ) : poster ? (
                <img src={poster} alt='' loading='lazy' className='h-full w-full object-cover' />
            ) : null}

            {/* Side videos are dimmed */}
            {!isActive && <div className='pointer-events-none absolute inset-0 bg-black/55' />}

            {isActive && (
                <>
                    {/* Progress bar */}
                    <div className='absolute inset-x-0 top-0 h-[3px] bg-white/30'>
                        <div ref={progressRef} className='h-full w-0 bg-white' />
                    </div>

                    <div className='absolute right-2.5 top-3 flex items-center gap-2'>
                        <button type='button' onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'} className={iconBtn}>
                            {muted ? <VolumeX className='h-4 w-4' /> : <Volume2 className='h-4 w-4' />}
                        </button>
                        <button type='button' onClick={onClose} aria-label='Close videos' className={`${iconBtn} ring-[1.5px] ring-white`}>
                            <X className='h-4 w-4' />
                        </button>
                    </div>

                    <div className={`absolute right-2.5 flex flex-col items-center gap-3 text-white ${products.length ? 'bottom-[150px]' : 'bottom-6'}`}>
                        {productId && (
                            <button type='button' onClick={toggleLike} aria-label={liked ? 'Remove from wishlist' : 'Add to wishlist'} className='flex flex-col items-center gap-1'>
                                <span className={iconBtn}>
                                    <Heart className={`h-4 w-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                                </span>
                                <span className='text-[10px] font-medium drop-shadow'>Like</span>
                            </button>
                        )}
                        <button type='button' onClick={share} aria-label='Share' className='flex flex-col items-center gap-1'>
                            <span className={iconBtn}>
                                <Share2 className='h-4 w-4' />
                            </span>
                            <span className='text-[10px] font-medium drop-shadow'>Share</span>
                        </button>
                    </div>

                    {products.length > 0 && (
                        <div className='absolute inset-x-0 bottom-3 flex snap-x gap-2.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
                            {products.map((p, i) => (
                                <ProductCard key={p?.id ?? i} product={p} onClose={onClose} fullWidth={products.length === 1} />
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    )
}

function ShopVideoViewer({ videos, startIndex, onClose }: { videos: ShopVideo[]; startIndex: number; onClose: () => void }) {
    const [active, setActive] = useState(startIndex)
    // Sound on by default: the visitor just tapped a video, so browsers allow it.
    const [muted, setMuted] = useState(false)

    return (
        <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className='fixed inset-0 z-50 bg-black/75' />
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    className='fixed inset-0 z-50 flex items-center justify-center outline-none'
                >
                    <DialogPrimitive.Title className='sr-only'>Shop by videos</DialogPrimitive.Title>

                    {/* Centre video full size; neighbours smaller and tucked behind it (coverflow). */}
                    <Swiper
                        modules={[EffectCoverflow, Keyboard, Navigation]}
                        effect='coverflow'
                        coverflowEffect={{ rotate: 0, depth: 0, stretch: '45%' as any, scale: 0.64, modifier: 1, slideShadows: false }}
                        centeredSlides
                        slidesPerView='auto'
                        initialSlide={startIndex}
                        keyboard={{ enabled: true }}
                        navigation={{ prevEl: '.shop-viewer-prev', nextEl: '.shop-viewer-next' }}
                        onSlideChange={(s) => setActive(s.activeIndex)}
                        className='h-full w-full md:h-[86vh]'
                    >
                        {videos.map((video, index) => (
                            <SwiperSlide
                                key={video.id ?? index}
                                className={`!h-full !w-full md:!w-[48.4vh] ${Math.abs(index - active) > 2 ? 'invisible' : ''}`}
                            >
                                <ViewerSlide
                                    video={video}
                                    isActive={index === active}
                                    isNear={Math.abs(index - active) <= 1}
                                    muted={muted}
                                    setMuted={setMuted}
                                    onClose={onClose}
                                />
                            </SwiperSlide>
                        ))}
                    </Swiper>

                    <button
                        type='button'
                        aria-label='Previous video'
                        className='shop-viewer-prev absolute left-4 lg:left-10 top-1/2 z-10 hidden md:flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg [&.swiper-button-disabled]:opacity-0 transition-opacity'
                    >
                        <ChevronLeft className='h-5 w-5' />
                    </button>
                    <button
                        type='button'
                        aria-label='Next video'
                        className='shop-viewer-next absolute right-4 lg:right-10 top-1/2 z-10 hidden md:flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg [&.swiper-button-disabled]:opacity-0 transition-opacity'
                    >
                        <ChevronRight className='h-5 w-5' />
                    </button>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    )
}

export default ShopVideoViewer
