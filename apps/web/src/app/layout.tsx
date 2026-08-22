import type { Metadata, Viewport } from "next";

import { AppProviders } from "@/app/providers";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  applicationName: "Dokja",
  title: "Dokja — Manga tracker",
  description: "Le socle mobile-first de votre suivi de lectures.",
  icons: {
    icon: "/icons/dokja-192.png",
    apple: "/icons/dokja-apple-touch.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Dokja",
  },
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#f7f5f2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html data-scroll-behavior="smooth" lang="fr">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
