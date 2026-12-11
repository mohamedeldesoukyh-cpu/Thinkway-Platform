import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import catalog from "./catalog.json";
import copy from "./copy.json";
import { allowedFeatures } from "./access";
import { exploreCookie, guideStep } from "./preferences";
import { Explore } from "./explore";
import "./explore.css";
import "./integration.css";

export async function ExplorePage({ slug, query }: { slug?: string; query: Record<string, string | string[] | undefined> }) {
  const { user, allowed } = await allowedFeatures();
  const language = query.lang === "ar" ? "ar" : "en";
  const features = catalog[language];
  const feature = slug ? features.find(f => f.slug === slug) : features.find(f => f.id === query.feature) || features[0];
  if (!feature) notFound();
  const preference = (await cookies()).get(exploreCookie(user.id))?.value;
  return <Explore key={`${language}:${slug || "catalog"}:${feature.id}`} copy={copy[language]} features={features} allowed={allowed} language={language} selectedId={feature.id}
    reader={Boolean(slug)} step={guideStep(typeof query.step === "string" ? query.step : undefined, feature.steps.length)}
    always={preference === "always"} welcome={!preference} />;
}
