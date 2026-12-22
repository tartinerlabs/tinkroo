import brand from "@tinkroo/brand";
import { Analytics } from "@web/components/analytics";
import { Providers } from "@web/components/providers";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";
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
  metadataBase: new URL("https://tinkroo.com"),
  title: { template: `%s | ${brand.name}`, default: brand.name },
  description: "3D prints from Makers near you",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // next-themes sets the light or dark class before the page draws.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <NuqsAdapter>
          <Providers>{children}</Providers>
          <Analytics />
        </NuqsAdapter>
      </body>
    </html>
  );
}
