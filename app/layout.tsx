import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Slate CRM · Quotations",
  description: "Opportunities, customer quotations, and follow-up in one workspace.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
