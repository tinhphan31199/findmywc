import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono, Lora } from "next/font/google";
import type { ReactNode } from "react";
import QueryProvider from "@/components/QueryProvider";
import ToastProvider from "@/components/ToastProvider";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const lora = Lora({
  subsets: ["latin", "vietnamese"],
  variable: "--font-lora",
  display: "swap",
});

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Flushy Admin — Vận hành WC Finder",
    template: "%s · Flushy Admin",
  },
  description: "Bảng điều hành nội bộ WC Finder: kiểm duyệt WC, báo cáo, đánh giá và dữ liệu nền.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#083f42",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="vi"
      className={`${lora.variable} ${beVietnam.variable} ${jetbrains.variable}`}
    >
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <QueryProvider>
          <ToastProvider>{children}</ToastProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
