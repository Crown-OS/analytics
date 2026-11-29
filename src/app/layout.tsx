import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ThemeScript } from "@/shell/theme-script";
import "@/styles/app.css";

export const metadata: Metadata = {
  title: "CrownOS Analytics",
  description: "Privacy-friendly website analytics for CrownOS.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="h-full bg-gray-50 dark:bg-gray-950">{children}</body>
    </html>
  );
}
