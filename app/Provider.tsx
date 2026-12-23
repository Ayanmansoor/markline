'use client'
import React, { useState } from 'react'
import { QueryClientProvider, QueryClient } from 'react-query'
import { GoogleReCaptchaProvider } from '@/components/Common/LazyReCaptcha';


import { CollectionsProvider } from '@/Contexts/Collections.context';
import { ConfigurationProvider, StoreConfiguration } from '@/Contexts/Configuration.context';

function Provider({
    children,
    initialCollections,
    initialConfiguration,
    initialDiscounts,
}: {
    children: React.ReactNode;
    initialCollections?: any[];
    initialConfiguration?: StoreConfiguration | null;
    initialDiscounts?: any[];
}) {
    const [queryClient] = useState(() => new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 1000 * 60 * 10, // 10 minutes cache
                refetchOnWindowFocus: false,
            },
        },
    }));
    return (
        <GoogleReCaptchaProvider reCaptchaKey={process.env.NEXT_PUBLIC_GOOGLE_SITE_KEY || ""}>
            <QueryClientProvider client={queryClient}>
                <ConfigurationProvider
                    initialConfiguration={initialConfiguration}
                    initialDiscounts={initialDiscounts}
                >
                    <CollectionsProvider initialCollections={initialCollections}>
                        {children}
                    </CollectionsProvider>
                </ConfigurationProvider>
            </QueryClientProvider>
        </GoogleReCaptchaProvider>
    )
}

export default Provider
