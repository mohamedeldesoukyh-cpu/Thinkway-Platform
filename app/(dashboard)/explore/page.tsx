import { ExplorePage } from "@/features/explore/page";

export const metadata = { title: "Explore Thinkway" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  return <ExplorePage query={query} />;
}
