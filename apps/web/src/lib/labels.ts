const typeLabels: Record<string, string> = {
  MANGA: "Manga",
  MANHWA: "Manhwa",
  MANHUA: "Manhua",
  COMIC: "Comic",
  BANDE_DESSINEE: "Bande dessinée",
  WEBTOON: "Webtoon",
  LIGHT_NOVEL: "Light novel",
  OTHER: "Autre",
};

const statusLabels: Record<string, string> = {
  ONGOING: "En cours",
  COMPLETED: "Terminée",
  HIATUS: "En pause",
  CANCELLED: "Annulée",
  UNKNOWN: "Statut inconnu",
};

export const typeLabel = (value: string) => typeLabels[value] ?? value;
export const statusLabel = (value: string) => statusLabels[value] ?? value;
