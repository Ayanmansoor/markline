'use client'

import React from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import Link from 'next/link'

import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/autoplay'

import { Autoplay, Pagination } from 'swiper/modules'
import { HeroData } from '@/types/interfaces'
import { getCloudflareImageUrl, resolveBannerHref, isExternalHref } from '@/lib/utils'

// Mobile = up to 768px wide (same breakpoint as before).
const MOBILE_MEDIA = '(max-width: 768px)'
const DESKTOP_MEDIA = '(min-width: 769px)'

function BannerSwiper({ banners, media }: { banners: any[]; media: string }) {
    const firstSrc = banners[0] ? getCloudflareImageUrl(banners[0].image_url) : ''

    return (
        <>
            {/* Start downloading the first banner right away, but only on the screen size it is shown on */}
            {firstSrc && (
                <link rel="preload" as="image" href={firstSrc} media={media} {...{ fetchpriority: 'high' }} />
            )}
            <Swiper
                modules={[Autoplay, Pagination]}
                loop={banners.length > 2}
                pagination={{ clickable: true }}
                autoplay={{ delay: 5000, disableOnInteraction: false }}
                className="mySwiper h-full w-full relative "
            >
                {banners.map((banner, index) => {
                    const href = resolveBannerHref(banner)
                    // loading="lazy" keeps the hidden (other screen size) banners from downloading at all;
                    // the visible first banner comes from the preload above.
                    const imgEl = (
                        <img
                            src={getCloudflareImageUrl(banner.image_url)}
                            loading="lazy"
                            decoding={index === 0 ? 'sync' : 'async'}
                            {...(index === 0 ? { fetchpriority: 'high' } : {})}
                            alt={banner.name || 'Banner'}
                            height={2000}
                            width={2500}
                            className="w-full h-full object-cover object-bottom "
                        />
                    )
                    return (
                        <SwiperSlide className="h-full w-full relative" key={banner.id || index}>
                            {href ? (
                                isExternalHref(href) ? (
                                    <a href={href} target="_blank" rel="noopener noreferrer" className="block w-full h-full">
                                        {imgEl}
                                    </a>
                                ) : (
                                    <Link href={href} className="block w-full h-full">
                                        {imgEl}
                                    </Link>
                                )
                            ) : (
                                imgEl
                            )}
                        </SwiperSlide>
                    )
                })}
            </Swiper>
        </>
    )
}

function Hero({ bannerImages, css }: HeroData) {
    const enabledBanners = (bannerImages || []).filter(
        (banner) =>
            banner &&
            ('isEnable' in banner ? banner.isEnable !== false : true) &&
            Boolean(banner.image_url)
    )

    const pick = (mobile: boolean) => {
        const matched = enabledBanners.filter((banner: any) => {
            const flag = banner?.isMobile ?? banner?.is_mobile
            return flag === mobile
        })
        // Fallback: if no banners are marked for this screen size, show them all
        return matched.length > 0 ? matched : enabledBanners
    }

    const mobileBanners = pick(true)
    const desktopBanners = pick(false)

    return (
        <section className={`w-full relative   ${css ? css : 'h-[500px] sm:h-[780px]'}`}>
            {enabledBanners.length > 0 ? (
                <>
                    {/* Both sets are in the server HTML; CSS shows the right one, so the page
                        no longer waits for JavaScript to decide mobile vs desktop. */}
                    <div className="h-full w-full min-[769px]:hidden">
                        <BannerSwiper banners={mobileBanners} media={MOBILE_MEDIA} />
                    </div>
                    <div className="h-full w-full hidden min-[769px]:block">
                        <BannerSwiper banners={desktopBanners} media={DESKTOP_MEDIA} />
                    </div>
                </>
            ) : (
                <div className="flex flex-col items-center justify-center h-full bg-gray-200 text-gray-500 border-2 border-dashed border-gray-400">
                    <p className="font-bold">No banners available</p>
                </div>
            )}
        </section>
    )
}

export default Hero
