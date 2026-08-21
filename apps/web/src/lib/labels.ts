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

const libraryStatusLabels: Record<string, string> = {
  READING: "En cours",
  PLANNED: "À lire",
  PAUSED: "En pause",
  COMPLETED: "Terminée",
  DROPPED: "Abandonnée",
};

export const typeLabel = (value: string) => typeLabels[value] ?? value;
export const statusLabel = (value: string) => statusLabels[value] ?? value;
export const libraryStatusLabel = (value: string) =>
  libraryStatusLabels[value] ?? value;
