'use client'
import React, { useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { Swiper, SwiperSlide } from 'swiper/react'
import { Navigation } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { GoArrowUpRight } from 'react-icons/go'
import LazyVideo from '../Common/LazyVideo'
import { ShopVideo, getVideoProductInfo, formatINR, getVideoUrl, getVideoPoster } from './shopVideoUtils'

// The full-screen viewer (and its extra Swiper effect) is only downloaded when a video is opened.
const ShopVideoViewer = dynamic(() => import('./ShopVideoViewer'), { ssr: false })

function VideoCard({ video, onOpen }: { video: ShopVideo; onOpen: () => void }) {
    const info = getVideoProductInfo(video.product)
    const label = info?.name || 'Markline video'

    return (
        <div className='flex flex-col gap-2.5 w-full'>
            <button
                type='button'
                onClick={onOpen}
                aria-label={`Play video: ${label}`}
                className='group relative w-full aspect-[9/16] overflow-hidden rounded-md bg-gray-200 shadow-[0_1px_4px_rgba(0,0,0,0.15)] cursor-pointer'
            >
                <LazyVideo
                    src={getVideoUrl(video.video_url, 480)}
                    poster={getVideoPoster(video.video_url, 480)}
                    label={label}
                    className='absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105'
                />
            </button>

            {info && (
                <Link href={info.url} className='flex items-start gap-2 min-w-0'>
                    {info.thumbnail && (
                        <img
                            src={info.thumbnail}
                            alt={info.name}
                            loading='lazy'
                            width={48}
                            height={48}
                            className='w-11 h-11 md:w-[52px] md:h-[52px] shrink-0 rounded-sm object-cover bg-gray-100'
                        />
                    )}
                    <div className='min-w-0 flex flex-col gap-0.5'>
                        <p className='text-xs md:text-[13px] font-medium text-gray-900 truncate'>{info.name}</p>
                        <p className='flex items-baseline gap-1.5 text-xs md:text-[13px]'>
                            <span className='font-bold text-gray-950'>{formatINR(info.finalPrice)}</span>
                            {info.savingsPercent > 0 && (
                                <span className='text-gray-400 line-through text-[11px] md:text-xs'>{formatINR(info.mrp)}</span>
                            )}
                        </p>
                        {info.savingsPercent > 0 && (
                            <span className='mt-0.5 w-fit rounded-sm bg-[#0f8a0f] px-1.5 py-[3px] text-[10px] md:text-[11px] font-bold leading-none text-white'>
                                {info.savingsPercent}% off
                            </span>
                        )}
                    </div>
                </Link>
            )}
        </div>
    )
}

function ShopVideosSection({ videos, url }: { videos: ShopVideo[]; url?: string }) {
    const [openIndex, setOpenIndex] = useState<number | null>(null)
    const list = (videos || []).filter((v) => v?.video_url)
    if (list.length === 0) return null

    return (
        <section className='w-full relative flex flex-col gap-4 py-10 px-5 lg:px-10 xl:px-20 2xl:px-40'>
            <div className='w-full flex items-center justify-between pb-1'>
                <h2 className='text-base md:text-lg lg:text-3xl font-semibold text-primary uppercase'>Shop By Videos</h2>
                {url && (
                    <Link href={`/${url}`} className='text-sm md:text-base lg:text-lg font-medium text-[#128C7E] flex items-center gap-1 capitalize'>
                        {url} <GoArrowUpRight className='text-[20px]' />
                    </Link>
                )}
            </div>

            <div className='relative w-full'>
                <Swiper
                    modules={[Navigation]}
                    navigation={{ prevEl: '.shop-videos-prev', nextEl: '.shop-videos-next' }}
                    spaceBetween={12}
                    slidesPerView={2.2}
                    breakpoints={{
                        640: { slidesPerView: 3.2, spaceBetween: 16 },
                        1024: { slidesPerView: 4, spaceBetween: 20 },
                        1280: { slidesPerView: 5, spaceBetween: 20 },
                    }}
                    className='w-full'
                >
                    {list.map((video, index) => (
                        <SwiperSlide key={video.id ?? index}>
                            <VideoCard video={video} onOpen={() => setOpenIndex(index)} />
                        </SwiperSlide>
                    ))}
                </Swiper>

                <button
                    type='button'
                    aria-label='Previous videos'
                    className='shop-videos-prev absolute -left-3 top-[40%] z-10 hidden md:flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.2)] disabled:opacity-0 [&.swiper-button-disabled]:opacity-0 transition-opacity'
                >
                    <ChevronLeft className='w-4 h-4' />
                </button>
                <button
                    type='button'
                    aria-label='Next videos'
                    className='shop-videos-next absolute -right-3 top-[40%] z-10 hidden md:flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.2)] [&.swiper-button-disabled]:opacity-0 transition-opacity'
                >
                    <ChevronRight className='w-4 h-4' />
                </button>
            </div>

            {openIndex !== null && (
                <ShopVideoViewer videos={list} startIndex={openIndex} onClose={() => setOpenIndex(null)} />
            )}
        </section>
    )
}

export default ShopVideosSection
