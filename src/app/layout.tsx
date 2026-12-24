import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getSiteConfig } from "@/lib/config";
import { buildSiteSchema, getSiteUrl, clampDescription } from "@/lib/seo";
import { isRTL } from "@/lib/languages";
import { getOptimizableImageHosts } from "@/lib/image-hosts.server";
import ImageHostsProvider from "@/components/ui/ImageHostsProvider";
import ThemeInjector from "@/components/layout/ThemeInjector";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import JsonLd from "@/components/JsonLd";
import CodeInjection from "@/components/layout/CodeInjection";
import "./globals.css";
import { withFeed } from '@/lib/metadata-alternates';

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

/**
 * Site-wide metadata.
 *
 * `metadataBase` is what makes every relative Open Graph / canonical URL in
 * child routes resolve to an absolute address — without it Next emits relative
 * `og:image` values that crawlers and social scrapers cannot fetch.
 */
export async function generateMetadata(): Promise<Metadata> {
  const config = getSiteConfig();
  const siteUrl = getSiteUrl();
  const siteName = config.siteName || "Headless WordPress";
  const description =
    config.seo?.homepageDescription ||
    "A fast, SEO-ready Next.js front end for WordPress.";

  return {
    metadataBase: new URL(siteUrl),
    title: {
      // Child routes supply a bare page title; the site name is appended here
      // so it is never duplicated.
      default: config.seo?.homepageTitle || siteName,
      template: `%s | ${siteName}`,
    },
    description: clampDescription(description),
    applicationName: siteName,
    // Through the same helper as every page, so the feed is advertised in one
    // place rather than seven that can drift apart -- and six of them had.
    alternates: withFeed("/"),
    openGraph: {
      type: "website",
      siteName,
      title: config.seo?.homepageTitle || siteName,
      description: clampDescription(description),
      url: siteUrl,
      locale: config.language || "en",
    },
    twitter: {
      card: "summary_large_image",
      title: config.seo?.homepageTitle || siteName,
      description: clampDescription(description),
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const config = getSiteConfig();
  const language = config.language || 'en';

  return (
    // `isRTL` existed but nothing called it, so picking Arabic, Hebrew, Persian
    // or Urdu set the language and left the document reading left-to-right.
    <html lang={language} dir={isRTL(language) ? 'rtl' : 'ltr'}>
      <head>
        <ThemeInjector colors={config.colors} />
        {/* Site-wide Organization + WebSite graph. Page-level schemas
            (BlogPosting, CollectionPage, BreadcrumbList) reference these
            by @id, so they must be present on every page. */}
        <JsonLd schema={buildSiteSchema(config)} />
      </head>
      <body className={inter.variable} suppressHydrationWarning>
        <ImageHostsProvider hosts={getOptimizableImageHosts()}>{children}</ImageHostsProvider>
        {/* Operator-supplied snippets from the manager. These were editable
            and persisted but never rendered, so the setting did nothing. */}
        {config.codeInjection?.head ? (
          <CodeInjection html={config.codeInjection.head} target="head" />
        ) : null}
        {config.codeInjection?.body ? (
          <CodeInjection html={config.codeInjection.body} target="body" />
        ) : null}
        {/* Same problem: a configured GA4 measurement ID never loaded. */}
        {config.gaId ? <GoogleAnalytics gaId={config.gaId} /> : null}
      </body>
    </html>
  );
}
