import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AppNavbar } from "@/components/AppNavbar";

export const metadata: Metadata = {
  title: "KisanSetu — Direct Farmer-to-Market Platform",
  description:
    "Connect farmers directly to buyers with transparent pricing, privacy-first Aadhaar verification, 12+ Indian languages, voice accessibility, and integrated logistics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f6f9f4] text-gray-900 antialiased">
        <LanguageProvider>
          <AppNavbar />
          <main className="mx-auto max-w-6xl px-3 pb-24 pt-4 sm:px-6 md:pb-10">
            {children}
          </main>
        </LanguageProvider>
      </body>
    </html>
  );
}

