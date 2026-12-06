'use client'

import React, { useEffect, useState } from 'react'
import { Swiper, SwiperSlide } from 'swiper/react'
import Link from 'next/link'
import Image from 'next/image'

import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/autoplay'

import { Autoplay, Pagination } from 'swiper/modules'
import { HeroData } from '@/types/interfaces'
import { getCloudflareImageUrl, resolveBannerHref, isExternalHref } from '@/lib/utils'

function Hero({ bannerImages, css }: HeroData) {
    const [isMobile, setIsMobile] = useState(false)

    // Detect mobile width
    useEffect(() => {
        const checkScreenSize = () => setIsMobile(window.innerWidth <= 768)
        checkScreenSize()
        window.addEventListener('resize', checkScreenSize)
        return () => window.removeEventListener('resize', checkScreenSize)
    }, [])


    const enabledBanners = (bannerImages || []).filter(
        (banner) =>
            banner &&
            ('isEnable' in banner ? banner.isEnable !== false : true) &&
            Boolean(banner.image_url)
    );

    // Filter images based on device type
    let filteredBanners = enabledBanners.filter((banner: any) => {
        const flag = banner?.isMobile ?? banner?.is_mobile;
        return flag === isMobile;
    });

    // Fallback: If no banners match the current device type but there are banners, show them all anyway
    if (filteredBanners.length === 0 && enabledBanners.length > 0) {
        filteredBanners = enabledBanners;
    }

    return (
        <section
            className={`w-full relative   ${css ? css : 'h-[500px] sm:h-[780px]'}`}
        >
            {bannerImages && bannerImages.length > 0 && filteredBanners.length === 0 && (
                <div className="absolute top-0 left-0 bg-red-500 text-white p-2 z-[999] text-xs">
                    DEBUG: {bannerImages.length} banners found, 0 matched isMobile={String(isMobile)}
                </div>
            )}
            <Swiper
                modules={[Autoplay, Pagination]}
                loop={filteredBanners.length > 2}
                pagination={{ clickable: true }}
                autoplay={{ delay: 5000, disableOnInteraction: false }}
                className="mySwiper h-full w-full relative "
            >
                {filteredBanners.length > 0 ? (
                    filteredBanners.map((banner, index) => {
                        const href = resolveBannerHref(banner);
                        const imgEl = (
                            <img
                                src={getCloudflareImageUrl(banner.image_url)}
                                loading="eager"
                                alt={banner.name || "Banner"}
                                height={2000}
                                width={2500}
                                className="w-full h-full object-cover object-bottom "
                            />
                        );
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
                        );
                    })
                ) : (
                    // Fallback (if no matching banners)
                    <div className="flex flex-col items-center justify-center h-full bg-gray-200 text-gray-500 border-2 border-dashed border-gray-400">
                        <p className="font-bold">No banners available</p>
                        <p className="text-xs">Prop bannerImages length: {(bannerImages || []).length}</p>
                    </div>
                )}
            </Swiper>
        </section>
    )
}

export default Hero
