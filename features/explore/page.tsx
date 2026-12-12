import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import catalog from "./catalog.json";
import copy from "./copy.json";
import { allowedFeatures } from "./access";
import { exploreCookie, guideStep } from "./preferences";
import { Explore } from "./explore";
import { FeatureBrief, FeatureCard, FeatureGuide } from "./details";
import "./explore.css";
import "./integration.css";

export async function ExplorePage({ slug, query }: { slug?: string; query: Record<string, string | string[] | undefined> }) {
  const { user, allowed } = await allowedFeatures();
  const language = query.lang === "ar" ? "ar" : "en";
  const features = catalog[language];
  const feature = slug ? features.find(f => f.slug === slug) : features.find(f => f.id === query.feature) || features[0];
  if (!feature) notFound();
  const preference = (await cookies()).get(exploreCookie(user.id))?.value;
  const step = guideStep(typeof query.step === "string" ? query.step : undefined, feature.steps.length);
  const labels = copy[language];
  const welcome = !slug && query.welcome === "1";
  return <Explore key={`${language}:${slug || "catalog"}:${feature.id}:${welcome}`} copy={labels}
    features={features.map(({ id, slug, title, category, summary, preview }) => ({ id, slug, title, category, summary, preview }))}
    briefs={slug ? [] : features.map(f => <FeatureBrief key={f.id} feature={f} language={language} copy={labels} allowed={allowed} />)}
    cards={slug ? [] : features.map((f, i) => <FeatureCard key={f.id} feature={f} language={language} copy={labels} allowed={allowed} index={i} />)}
    guide={slug ? <FeatureGuide feature={feature} language={language} copy={labels} allowed={allowed} step={step} /> : null}
    allowed={allowed} language={language} selectedId={feature.id} reader={Boolean(slug)} step={step}
    always={preference === "always"} welcome={welcome || !preference} />;
}
