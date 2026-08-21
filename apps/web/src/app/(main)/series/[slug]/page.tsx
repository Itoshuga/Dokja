import { SeriesPage } from "@/components/series-page";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ chapter?: string }>;
}) {
  const { slug } = await params;
  const { chapter } = await searchParams;
  return <SeriesPage continueChapterId={chapter} slug={slug} />;
}
