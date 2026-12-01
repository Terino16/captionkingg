import type { Metadata } from "next";
import { Suspense } from "react";
import Script from "next/script";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import { KingLoaderRoot } from "@/components/brand/KingLoaderRoot";
import { SiteNav, SiteNavFallback } from "@/components/brand/SiteNav";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Captioner",
  description: "Upload a reel, style the captions, and export a finished video.",
  icons: { icon: "/king-logo.svg" },
};

function AppShellFallback() {
  return <div className="flex min-h-0 flex-1 flex-col" />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <Script src="/king-loader.js" strategy="beforeInteractive" />
        <ClerkProvider dynamic>
          <Suspense fallback={<AppShellFallback />}>
            <ConvexClientProvider>
              <KingLoaderRoot>
                <Suspense fallback={<SiteNavFallback />}>
                  <SiteNav />
                </Suspense>
                {children}
              </KingLoaderRoot>
            </ConvexClientProvider>
          </Suspense>
        </ClerkProvider>
      </body>
    </html>
  );
}
