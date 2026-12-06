import { mergeMetadata } from '@/app/layout';
import NewArrival from '@/components/Pages/New-arrival'
import { mysupabase } from '@/Supabase/SupabaseConfig';
import React from 'react'
// import NewArrival from '@/components/Pages/new-arrival'


export const metadata = mergeMetadata({
  title: "New Arrivals | Markline – Latest Women's Footwear",
  description:
    "Shop new arrivals at Markline – discover the latest women's footwear trends in heels, block heels, sandals, flats & mules. Fresh styles every season.",
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
  openGraph: {
    title: "New Arrivals | Markline – Latest Women's Footwear",
    description:
      "Explore Markline’s new arrivals – elegant women’s heels, trendy sandals, chic mules & comfortable flats. Shop the latest women’s footwear today.",
    url: "https://shopmarkline.in/new-arrivals",
  },
  alternates: {
    canonical: "https://shopmarkline.in/new-arrivals",
  },
});


export default async function page() {
  // Fetch only products where is_new_arrival = true
  const { data: allproducts } = await mysupabase
    .from("product")
    .select("*,brands(*),collection(*),product_variants(*,discounts:discount_key(*))")
    .eq("is_new_arrival", true)
    .order("created_at", { ascending: false });

  return (
    <NewArrival initialProducts={{ data: allproducts || [] }} />
  );
}