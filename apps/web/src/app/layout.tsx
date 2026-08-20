import type { Metadata, Viewport } from "next";

import { AppProviders } from "@/app/providers";

import "./globals.css";

export const metadata: Metadata = {
  title: "Dokja — Manga tracker",
  description: "Le socle mobile-first de votre suivi de lectures.",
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
    <html lang="fr">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
