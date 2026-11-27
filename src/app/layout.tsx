import type { Metadata } from "next";
import localFont from "next/font/local";
import { getForumContent } from "@/content";
import "./globals.css";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
});

export function generateMetadata(): Metadata {
  const { event } = getForumContent();
  return {
    title: {
      default: event.title,
      template: `%s | ${event.title}`,
    },
    description: `${event.heroTagline} — ${event.dateDisplay}, ${event.locationDisplay}.`,
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-plum focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
