import React from 'react';
import CategoriesSection from '@/components/Common/CategoriesSection';
import CarouselProduct from '@/components/Product/CarouselProduct';
import { getSuggestedProducts } from '@/Supabase/SupabaseApi';

async function NotFound() {
  const suggestedProducts = await getSuggestedProducts(5);

  return (
    <section className='w-full relative flex flex-col gap-5 '>
      <div className='w-full relative h-auto flex items-center justify-center flex-col xl:flex-row gap-5 xl:gap-1'>
        <img src="/404-error-rafiki.svg" alt='404 page' height={400} width={400} className='max-w-[500px] max-h-[400px] object-cover relative ' />
        <h1 className=' text-sm md:text-lg xl:text-2xl 2xl:text-3xl  font-medium text-primary text-center '>Oops Page Not Found</h1>
      </div>

      {suggestedProducts.length > 0 && (
        <CategoriesSection title={"You May Explore This"} url={'products/women'} urltext='products' >
          <CarouselProduct url={'product'} product={suggestedProducts} productsCardCss=' h-[230px] object-cover  sm:h-[300px] md:h-[350px] lg:h-[400px]' />
        </CategoriesSection>
      )}
    </section>
  );
}

export default NotFound;
