
import CategoryL2page from '@/components/Collection/CollectionPage'
import { getAllCollectionsBaseOnGender, getaudience, getBannersByCollectionId } from '@/Supabase/SupabaseApi';
import { mysupabase } from '@/Supabase/SupabaseConfig';
import { AudienceProps } from '@/types/interfaces';
import { notFound } from 'next/navigation';
import React, { cache } from 'react'

// Memoized database call to fetch collection details only once per request
const getCollectionData = cache(async (slug: string) => {
    const { data } = await mysupabase
        .from("collection")
        .select("id, seoTitle, seoDescription, keywords, is_show")
        .eq("slug", slug)
        .single();
    return data;
});

export async function generateMetadata({ params }: { params: Promise<{ collection: string, group: string }> }) {
    const resolvedParams = await params;
    const collectionsSlug = `${resolvedParams.collection}`
    const groupSlug = `${resolvedParams.group}`

    // Fetch dynamic SEO fields via the memoized function (shared cache)
    const collectionData = await getCollectionData(collectionsSlug);

    const audience: AudienceProps | null = await getaudience(`${resolvedParams.group}`.toUpperCase());

    const audienceName = audience?.seo_title || "Audience";
    
    const title = collectionData?.seoTitle || `${audienceName} | Buy Shoes Online India | Markline`;
    const description =
        collectionData?.seoDescription ||
        audience?.seo_discription ||
        `Explore Markline women's footwear collections – ${collectionsSlug} heels, sandals, flats & mules for women.`;

    const keywords = collectionData?.keywords && collectionData.keywords.length > 0
        ? collectionData.keywords
        : [
            "Markline", audienceName, collectionsSlug, "Markline footwear",
            // High Volume India Terms
            "buy shoes online India", "footwear online India", "online shoe shopping India",
            // Women's
            "women's sandals online India", "ladies sandals India", "buy heels online India",
            "platform sandals for women", "block heels women India", "wedge sandals women",
            "mules for women India", "comfortable sandals women", "stylish sandals India",
            "ethnic sandals women", "festive footwear women", "wedding sandals India",
            "office wear sandals women", "women's casual shoes India", "open toe heels India",

            "affordable footwear India", "fashionable shoes India", "fast delivery shoes India",
            "stylish shoes under 2000 India",
        ];

    return {
        title,
        description,
        keywords,
        openGraph: {
            title,
            description,
            url: `https://shopmarkline.in/collections/${groupSlug}/${collectionsSlug}`,
            locale: "en_IN",
            type: "website",
            images: [
                {
                    url: "/opengraph-image.png",
                    width: 1200,
                    height: 630,
                    alt: audienceName,
                },
            ],
        },
        robots: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
        },
        alternates: {
            canonical: `https://shopmarkline.in/collections/${groupSlug}/${collectionsSlug}`,
        },
    };
}

async function page({
    params,
    searchParams,
}: {
    params: Promise<{ collection: string; group: string }>;
    searchParams: Promise<{ page?: string }>;
}) {
    const { collection, group } = await params;
    const { page } = await searchParams;
    const currentPage = Number(page) || 1;
    const PAGE_SIZE = 16;

    const from = (currentPage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    // 1. Fetch collection details using the memoized function (shared cache)
    const collectionData = await getCollectionData(collection);

    // Disabled in the CMS: the page must not open from an old link either
    if (collectionData?.is_show === false) notFound();

    let products: any[] = [];
    let count = 0;

    if (collectionData) {
        // 2. Fetch products for that collection with pagination
        const { data, count: totalCount } = await mysupabase
            .from("product")
            .select("*,brands(*),collection(*),product_variants(*,discounts:discount_key(*))", { count: "exact" })
            .eq("collection_key", collectionData.id)
            .order("created_at", { ascending: false })
            .range(from, to);

        products = data || [];
        count = totalCount || 0;
    }

    const collectionBanners = collectionData
        ? await getBannersByCollectionId(collectionData.id)
        : [];

    // 3. Fetch all collections for the gender to pass to client component
    const { data: allcollection } = await mysupabase
        .from("collection")
        .select("*")
        .eq("gender", group.toUpperCase())
        .not("is_show", "is", false);

    const collectionUrl = `https://shopmarkline.in/collections/${group}/${collection}`;
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: collectionData?.seoTitle || `${collection} Collection`,
        description: collectionData?.seoDescription || `Shop ${collection} footwear collection at Markline.`,
        url: collectionUrl,
    };

    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: "https://shopmarkline.in",
            },
            {
                "@type": "ListItem",
                position: 2,
                name: "Collections",
                item: "https://shopmarkline.in/collections",
            },
            {
                "@type": "ListItem",
                position: 3,
                name: group.toUpperCase(),
                item: `https://shopmarkline.in/collections/${group}`,
            },
            {
                "@type": "ListItem",
                position: 4,
                name: collection,
                item: collectionUrl,
            },
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify([collectionSchema, breadcrumbSchema]),
                }}
            />
            <CategoryL2page
                initialProducts={products}
                initialCollections={{ data: allcollection || [] }}
                initialBanners={collectionBanners}
                totalCount={count}
                currentPage={currentPage}
                pageSize={PAGE_SIZE}
            />
        </>
    )
}

export default page
