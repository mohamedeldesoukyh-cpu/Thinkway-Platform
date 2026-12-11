"use client";
import Link from "next/link";
export default function ExploreError({ reset }: { reset: () => void }) {
  return <section role="alert" className="m-6 rounded-xl border bg-card p-6 text-card-foreground">
    <h1 className="text-xl font-semibold">Explore could not load</h1>
    <p className="my-3">Please try again. You can also continue to your workspace.</p>
    <div className="flex flex-wrap gap-4"><button onClick={reset} className="rounded border px-4 py-2">Try again</button><Link href="/media" className="rounded border px-4 py-2">Enter workspace</Link></div>
  </section>;
}
