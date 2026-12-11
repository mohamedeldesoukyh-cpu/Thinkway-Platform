import { ExplorePage } from "@/features/explore/page";

export const metadata = { title: "Feature guide · Thinkway" };
export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ExplorePage slug={(await params).slug} query={await searchParams} />;
}
