import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AppNavbar } from "@/components/AppNavbar";
import { SahayakAiAssistant } from "@/components/SahayakAiAssistant";

export const metadata: Metadata = {
  title: "KisanSetu — Direct Farmer-to-Market Platform",
  description:
    "Connect farmers directly to buyers with transparent pricing, privacy-first Aadhaar verification, 12+ Indian languages, voice accessibility, and integrated logistics.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KisanSetu",
  },
};

export const viewport: Viewport = {
  themeColor: "#15803d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hi">
      <body className="min-h-screen bg-[#f6f9f4] text-gray-900 antialiased">
        <LanguageProvider>
          <AppNavbar />
          <main className="mx-auto max-w-6xl px-3 pb-24 pt-4 sm:px-6 md:pb-10">
            {children}
          </main>
          <SahayakAiAssistant />
        </LanguageProvider>
      </body>
    </html>
  );
}

