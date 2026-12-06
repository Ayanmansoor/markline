'use client'
import React from 'react'
import { HiChevronDown } from "react-icons/hi";
import { Swiper, SwiperSlide } from 'swiper/react';
import 'swiper/css';
import 'swiper/css/pagination';
import { Autoplay, Mousewheel, Pagination } from "swiper/modules";
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from 'react-query';
import { getAllAudience } from '@/Supabase/SupabaseApi';
import { ArrowUpRight } from 'lucide-react';


function Filter() {

    // const { data: audiances = [], isLoading: audianceLoading, isError: audianceError } = useQuery<any>({
    //     queryKey: ["audiances"],
    //     queryFn: () => getAllAudience(),
    //     staleTime: Infinity,
    //     refetchOnMount: false,
    //     refetchOnWindowFocus: false,
    //     refetchOnReconnect: false,
    // });

    // console.log(audiances,'this is audiance')


    return (
        <>
            <section className='flex flex-col gap-5 w-full relative text-start px-5 lg:px-10 xl:px-20 2xl:px-40  pt-12 '>
                <h1 className='text-lg md:text-2xl xl:text-3xl font-semibold text-primary pb-2  uppercase'>Discover Your Style</h1>
                <div className=' w-full relative bg-secondary gap-2 h-auto   items-center grid grid-cols-1 justify-center    '>
                    <Link href="/collections/women" className='w-full relative h-full  max-h-[500px]  group overflow-hidden'>
                        <div className='flex flex-col gap-1 md:gap-2 items-center z-10 justify-center  absolute top-0 h-full bg-black/20 py-3 px-3 w-full '>
                            <h2 className='text-lg md:text-2xl lg:text-3xl xl:text-6xl font-semibold text-white uppercase'>
                                WOMEN
                            </h2>
                            <span className=' text-xs md:text-sm lg:text-lg  group-hover:underline font-medium text-white '>
                                View All
                            </span>

                        </div>
                        <Image src={"/forwomen.png"} alt="Women" height={500} width={500} className='w-full   group-hover:scale-[1.01] transition-all duration-100 relative h-full object-contain' />
                    </Link>
                </div>
            </section>
        </>
    )
}

export default Filter