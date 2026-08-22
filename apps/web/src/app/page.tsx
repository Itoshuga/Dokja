import type { Metadata } from "next";

import { LandingPage } from "@/components/landing-page";
import { createClient } from "@/lib/supabase/server";

const title = "Dokja — Suivez vos lectures chapitre par chapitre";
const description =
  "Suivez vos mangas, manhwas et manhuas chapitre par chapitre avec Dokja et retrouvez toujours où vous vous êtes arrêté.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title,
    description,
    type: "website",
    locale: "fr_FR",
    siteName: "Dokja",
    images: [
      {
        url: "/icons/dokja-512.png",
        width: 512,
        height: 512,
        alt: "Dokja",
      },
    ],
  },
};

export const dynamic = "force-dynamic";

export default async function Landing() {
  let authenticated = false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    authenticated = data.user != null;
  } catch {
    // La landing reste disponible même si le service d'auth est indisponible.
  }

  return <LandingPage authenticated={authenticated} />;
}
