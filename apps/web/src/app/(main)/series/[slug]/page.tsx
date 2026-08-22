import { SeriesPage } from "@/components/series-page";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ chapter?: string; notification?: string }>;
}) {
  const { slug } = await params;
  const { chapter, notification } = await searchParams;
  return (
    <SeriesPage
      continueChapterId={chapter}
      pushNotificationId={notification}
      slug={slug}
    />
  );
}
