import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KisanSetu Enterprise Admin Portal",
  description: "Isolated KisanSetu governance, Aadhaar KYC, dispute tribunal, payout & security command center.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-100 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
