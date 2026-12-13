import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kadraj — Tarayıcı İçi Ürün Demo Stüdyosu",
  description:
    "Linux ve Windows geliştiricileri için kurulumsuz, tarayıcıda çalışan ürün demo videosu stüdyosu. Sunucu yok, tamamen yerel.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" className="dark">
      <body className="min-h-screen bg-[#09090b] text-zinc-100 antialiased selection:bg-amber-500/30 selection:text-amber-200">
        {children}
      </body>
    </html>
  );
}
