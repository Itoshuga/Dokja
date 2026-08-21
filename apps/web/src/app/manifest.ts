import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Dokja — Manga tracker",
    short_name: "Dokja",
    description:
      "Suivez vos mangas, manhwas et manhuas chapitre par chapitre.",
    start_url: "/library",
    scope: "/",
    display: "standalone",
    background_color: "#fbfaf8",
    theme_color: "#6746d9",
    icons: [
      {
        src: "/icons/dokja-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/dokja-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/dokja-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
