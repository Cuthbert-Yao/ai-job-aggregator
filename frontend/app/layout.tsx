import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AI Job Aggregator",
  description: "Entry-level IT job aggregation, filtering and AI match analysis",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // suppressHydrationWarning on <html>: browser extensions (translation, theme,
  // ad blockers) inject attributes such as class="trancy-zh-CN" before React
  // hydrates. That is not a bug in this app, so we silence just this element.
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={cn("min-h-screen bg-background font-sans antialiased", inter.className)}
      >
        {children}
      </body>
    </html>
  );
}
