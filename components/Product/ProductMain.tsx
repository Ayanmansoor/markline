"use client"
import React, { useState, useEffect, useMemo } from 'react'
import Image from 'next/image';
import { Swiper, SwiperClass, SwiperSlide } from 'swiper/react';
// Import Swiper styles
import 'swiper/css';
import 'swiper/css/free-mode';
import 'swiper/css/navigation';
import 'swiper/css/thumbs';
// import required modules
import { FreeMode, Navigation, Thumbs } from 'swiper/modules';
import { ProductsDataProps, Images, newProductsProps, ProductMainProps } from '@/types/interfaces';


import { Fancybox as NativeFancybox } from '@fancyapps/ui';
import '@fancyapps/ui/dist/fancybox/fancybox.css';
import { getCloudflareImageUrl, safeJsonParse } from '@/lib/utils';

function ProductMain({ variant }: ProductMainProps) {
    const [thumbsSwiper, setThumbsSwiper] = useState<SwiperClass | null>(null);

    const [side, setSide] = useState<'vertical' | 'horizontal'>('vertical');

    useEffect(() => {
        const handleResize = () => {
            setSide(window.innerWidth < 766 ? "horizontal" : "vertical");
        };

        handleResize();
        window.addEventListener("resize", handleResize);

        return () => window.removeEventListener("resize", handleResize);
    }, []);

    // Derived during render (not in an effect) so images are part of the server HTML
    const Images = useMemo<Images[]>(
        () => variant?.image_url?.map((image: any) => safeJsonParse(image)).filter(Boolean) || [],
        [variant]
    );

    useEffect(() => {
        NativeFancybox.bind('[data-fancybox="gallery"]', {});

        return () => {
            NativeFancybox.unbind('[data-fancybox="gallery"]');
        };
    }, []);


    return (
        <>
            {/* md:grid  sm:grid-cols-[.2fr_1fr] */}
            {
                variant?.discounts?.discount_persent &&
                <p className='text-xs font-medium bg-gray-100 rounded-full px-3 py-1 border  text-primary  absolute top-5 right-5 z-40 '>{variant?.discounts?.name}</p>
            }
            <section className='w-full relative h-fit flex flex-col-reverse  gap-2 md:hidden'>


                <Swiper
                    onSwiper={setThumbsSwiper}
                    spaceBetween={20}
                    slidesPerView={"auto"}
                    direction={side ? side : "vertical"}
                    freeMode={true}
                    watchSlidesProgress={true}
                    modules={[FreeMode, Navigation, Thumbs]}
                    breakpoints={{
                        499: {
                            slidesPerView: 3,
                            spaceBetween: 10
                        },
                        700: {
                            slidesPerView: 3,
                            spaceBetween: 0
                        },
                        899: {
                            slidesPerView: 4,
                            spaceBetween: 10
                        }
                    }}
                    className="mySwiper relative  h-full w-full  "
                >

                    {
                        Images?.map((item, index) => (
                            <SwiperSlide key={index} className='max-w-fit  relative max-h-fit md:max-h-[130px]  border  overflow-hidden'>
                                <img src={getCloudflareImageUrl(item?.image_url)} alt={item.name || "Product image"} height={140} width={140} className='max-w-[100px] md:max-w-full  max-h-[140px] lg:max-h-[140px] relative object-cover ' loading='lazy' />
                            </SwiperSlide>
                        ))
                    }
                </Swiper>
                <Swiper
                    loop={Images && Images.length > 2}
                    spaceBetween={10}
                    thumbs={{ swiper: thumbsSwiper && !thumbsSwiper.destroyed ? thumbsSwiper : null }}
                    grabCursor={true}
                    modules={[FreeMode, Navigation, Thumbs]}
                    className="mySwiper2  h-full  relative w-full "
                >
                    {
                        Images?.map((item, index) => (
                            <SwiperSlide key={index} className='max-w-full   relative  max-h-fit border '>
                                <img src={getCloudflareImageUrl(item?.image_url)} alt={`${item.name || "Product main image"}`} height={700} width={700} className='w-full relative grid max-h-[550px] md:max-h-[600px] lg:max-h-[700px]  object-cover sm:object-contain  sm:object-bottom ' loading={index === 0 ? "eager" : "lazy"} />
                            </SwiperSlide>
                        ))
                    }
                </Swiper>
            </section>




            <section className='w-full relative h-auto hidden md:grid grid-cols-2 gap-3' >
                {
                    Images.map((item, index) => (
                        <img src={getCloudflareImageUrl(item?.image_url)} alt={`${item.name || "Product desktop image"}`} height={600} width={600} className='w-full max-h-[600px] object-cover cursor-pointer border hover:scale-[1.01] transition-all duration-100 ' key={index} loading={index === 0 ? "eager" : "lazy"} data-fancybox="gallery" data-caption={`${item.name}`} />
                    ))
                }
            </section>

        </>
    )
}

export default ProductMain 