import { SeriesPage } from "@/components/series-page";

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SeriesPage slug={slug} />;
}
