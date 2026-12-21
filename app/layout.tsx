import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "High Tech Group · Sales CRM",
  description: "High Tech Group opportunities, customer quotations, delivery requests, and customer directory.",
  icons: {
    icon: "/brand/high-tech-symbol.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/api/platform/config.js" />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
