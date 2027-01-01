import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import Navbar from "@/components/Common/Navbar";
import "./globals.css";
import { AuthProvider } from "@/Contexts/Auth.context";
import { UserAddressProvider } from "@/Contexts/UserAddressProvider";
import { CartProvider } from "@/Contexts/Cart.context";
import Provider from "./Provider";
import TabAttentionTitle from "@/components/Common/TabAttentionTitle";
import Footer from "@/components/Common/Footer";
import { WishlistProvider } from "@/Contexts/wishlist";
import Subcribes from "@/components/Common/Subcribes ";
import OrderConfirmed from "@/components/Common/OrderConfirm";
import { Toaster } from "@/components/ui/sonner";
import Header from "@/components/Common/Header";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { getServerUserAddresses } from "@/lib/serverAddress";
import Script from "next/script";
import FloatingWhatsApp from "@/components/Common/FloatingWhatsApp";
import FcmNotificationHandler from "@/components/Common/FcmNotificationHandler";
import { ReferralTracker } from "@/components/Common/ReferralTracker";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const jakarta = localFont({
  src: "./fonts/PlusJakartaSansVF.woff2",
  variable: "--font-jakarta",
  weight: "200 800",
  display: "swap",
});
export const metadata: Metadata = {
  title: "Women’s Wedges, Heels & Fashion Sandals Online in India | Markline",

  description:
    "Shop stylish wedges, block heels, casual sandals, and festive footwear for women at Markline. Comfortable, lightweight, and elegant designs perfect for office, daily wear, parties, and weddings across India.",

  metadataBase: new URL("https://shopmarkline.in"),

  keywords: [
    // Brand
    "Markline",
    "Markline footwear",
    "Markline women footwear",
    "shopmarkline",

    // Core categories
    "women wedges",
    "wedge sandals for women",
    "platform wedges for women",
    "women block heels",
    "block heels for women",
    "pencil heels for women",
    "stiletto heels for women",
    "kitten heels for women",
    "party heels for women",
    "party wear sandals for women",
    "women heels online India",
    "fashion sandals for women",
    "casual sandals for women",
    "wedding sandals for women",
    "festive sandals for women",

    // Comfort + intent
    "comfortable wedges for women",
    "comfortable block heels for women",
    "lightweight wedge sandals",
    "cushioned sandals for women",
    "daily wear wedges for women",
    "office wear sandals for women",
    "comfortable heels for women",
    "soft footbed sandals women",

    // Occasion & styling
    "office wear heels for women",
    "party wear heels for women",
    "ethnic sandals for women",
    "heels for saree and dress",
    "trendy heels for women",
    "premium women footwear India",

    // Purchase intent
    "buy women wedges online India",
    "buy block heels online India",
    "buy pencil heels online India",
    "buy kitten heels online India",
    "buy party heels online India",
    "buy women sandals online",
    "women footwear online India",
    "women sandals under 1000",
    "affordable women footwear India",
    "best heels for women India",
  ],

  twitter: {
    card: "summary_large_image",
    title: "Women’s Wedges, Heels & Fashion Sandals Online | Markline",
    description:
      "Discover comfortable wedges, block heels, casual sandals, and festive footwear for women at Markline. Lightweight, stylish, and perfect for office, daily wear, and parties.",
    images: ["/opengraph-image.png"],
    site: "@shopmarkline",
  },

  openGraph: {
    title: "Women’s Wedges, Heels & Fashion Sandals Online | Markline",
    description:
      "Shop stylish wedges, block heels, casual sandals, and festive footwear for women at Markline. Comfortable, lightweight, and elegant designs for office, daily wear, parties, and weddings.",
    url: "https://shopmarkline.in/",
    siteName: "Markline",
    locale: "en_IN",
    type: "website",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Markline Women’s Wedges, Heels & Sandals",
      },
    ],
  },

  other: {
    "p:domain_verify": "0cfd1273da4c08cf31f94cac004636fb",
    "facebook-domain-verification": "2mp1pqqmntoax63bh38i4qrywjtivw",
  },
};

export const viewport: Viewport = {
  themeColor: "#007e06ff",
};

// skdfhksdhksjdfh

export function mergeMetadata(pageMetadata: Metadata): Metadata {
  return {
    ...metadata,
    ...pageMetadata,
    openGraph: {
      ...metadata.openGraph,
      ...pageMetadata.openGraph,
      images: metadata.openGraph?.images,
    },
    twitter: {
      ...metadata.twitter,
      ...pageMetadata.twitter,
      images: metadata.twitter?.images, // Always use global Twitter images
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Fetch global header data, collections, configuration, discounts & server user addresses in parallel
  const [
    { data: headerData },
    { data: collectionsData },
    { data: configurationData },
    { data: discountsData },
    initialAddresses,
  ] = await Promise.all([
    mysupabase.from("header").select("*"),
    mysupabase.from("collection").select("*").eq("type", "ALL").not("is_show", "is", false),
    mysupabase.from("configuration").select("*").limit(1).maybeSingle(),
    mysupabase.from("discounts").select("*"),
    getServerUserAddresses(),
  ]);

  return (
    // <html lang="en">

    //   <body
    //     className={`${geistSans.variable} ${geistMono.variable} ${jakarta.variable} ${noto.variable} antialiased`}
    //   >
    //     <GoogleTagManager gtmId={process.env.NEXT_PUBLIC_TAGMANAGER||""}/>
    //     <Provider>
    //       <WishlistProvider>
    //         <CartProvider>
    //             <Navbar />
    //               {children}
    //             <Subcribes/>
    //             <Footer />
    //             <Toaster/>
    //          <OrderConfirmed/>
    //         </CartProvider>
    //       </WishlistProvider>
    //     </Provider>
    //   </body>
    // </html>
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              {
                "@context": "https://schema.org",
                "@type": "Organization",
                name: "Markline",
                url: "https://shopmarkline.in",
                logo: "https://shopmarkline.in/markline-logo.webp",
                contactPoint: [
                  {
                    "@type": "ContactPoint",
                    telephone: "+91-9769020660",
                    contactType: "customer support",
                    areaServed: "IN",
                    availableLanguage: ["English", "Hindi"],
                  },
                ],
                sameAs: [
                  "https://www.instagram.com/shopmarkline",
                  "https://www.facebook.com/shopmarkline",
                  "https://in.pinterest.com/shopmarkline",
                ],
              },
              {
                "@context": "https://schema.org",
                "@type": "WebSite",
                name: "Markline",
                url: "https://shopmarkline.in",
                description: "Women’s Wedges, Heels & Fashion Sandals Online in India",
              },
            ]),
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} ${jakarta.variable} antialiased bg-gray-50 text-foreground min-h-screen`}
      >
        {/* Google Tag Manager: the dataLayer is created right away so no events are lost,
            but gtm.js itself loads after the page has finished loading (keeps the main thread free). */}
        <Script id="gtm-init" strategy="afterInteractive">
          {`window.dataLayer=window.dataLayer||[];window.dataLayer.push({"gtm.start":new Date().getTime(),event:"gtm.js"});`}
        </Script>
        <Script
          id="gtm-script"
          strategy="lazyOnload"
          src={`https://www.googletagmanager.com/gtm.js?id=${process.env.NEXT_PUBLIC_TAGMANAGER || ""}`}
        />
        <Script
          id="meta-pixel"
          strategy="lazyOnload"
        >
          {`
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];
          s.parentNode.insertBefore(t,s)}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '${process.env.NEXT_PUBLIC_META_PIXEL_ID}');
          fbq('track', 'PageView');
          `}
        </Script>
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: "none", visibility: "hidden" }}
            src={`https://www.facebook.com/tr?id='${process.env.NEXT_PUBLIC_META_PIXEL_ID}'&ev=PageView&noscript=1`}
            alt=""
          />
        </noscript>

        <Provider
          initialCollections={collectionsData || []}
          initialConfiguration={configurationData || null}
          initialDiscounts={discountsData || []}
        >
          <AuthProvider>
            <UserAddressProvider initialAddresses={initialAddresses}>
              <WishlistProvider>
                <CartProvider>
                  <Header initialData={headerData || []} />
                  <Navbar />
                  {children}
                  <Subcribes />
                  <Footer />
                  <Toaster />
                  <FcmNotificationHandler />
                  <TabAttentionTitle />
                  <OrderConfirmed />
                  <FloatingWhatsApp />
                  <Suspense fallback={null}>
                    <ReferralTracker />
                  </Suspense>
                </CartProvider>
              </WishlistProvider>
            </UserAddressProvider>
          </AuthProvider>
        </Provider>
      </body>
    </html>
  );
}
