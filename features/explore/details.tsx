import "server-only";
import Link from "next/link";
import type catalog from "./catalog.json";
import { enterFromExplore } from "./actions";
import { Submit } from "./explore";

type Feature = typeof catalog.en[number];
type DetailProps = { feature: Feature; language: "en" | "ar"; copy: Record<string, string>; allowed: string[] };
function Arrow({ back = false }: { back?: boolean }) {
  return <svg className="ico flip" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={back ? "M19 12H5m6-6-6 6 6 6" : "M5 12h14m-6-6 6 6-6 6"} /></svg>;
}
function OpenFeature({ feature, allowed, copy }: DetailProps) {
  if (!allowed.includes(feature.id)) return <p className="access">{copy.access_is_managed_by_your_administrator}</p>;
  return <form action={enterFromExplore}><input type="hidden" name="feature" value={feature.id} /><Submit>{feature.id === "creator-analytics" ? copy.choose_a_campaign : copy.open + feature.title}<Arrow /></Submit></form>;
}

export function FeatureCard({ feature, copy, allowed, index }: DetailProps & { index: number }) {
  return <><span className="rc-shot" aria-hidden="true">
    {/* Static vector artwork is already sized; no raster optimization required. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="preview-image" src={feature.preview} alt="" width={1024} height={640} decoding="async" />
  </span><span className="rc-body"><span className="rc-meta"><span className="rc-n">{String(index + 1).padStart(2, "0")} / 08</span><span className="rc-cat">{feature.category}</span>
    {!allowed.includes(feature.id) && <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><use href="/workspace-icons.svg#explore-lock" /></svg>}</span>
    <span className="rc-title">{feature.title}</span><span className="rc-sum">{feature.summary}</span>
    <span className="rc-cta"><span className="card-show">{copy.showing_brief}</span><span className="card-view">{copy.view_brief}</span><Arrow /></span>
  </span></>;
}

export function FeatureBrief(props: DetailProps) {
  const { feature, copy, language, allowed } = props;
  return <><p className="br-cat">{feature.category}</p><h2 id="brief-title" aria-live="polite">{feature.title}</h2><p className="br-sum">{feature.overview}</p>
    <h3 className="br-h">{copy.what_you_can_do_here}</h3><ul className="br-list">{feature.steps.slice(0, 4).map(s => <li key={s.title}><svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg><span>{s.title}</span></li>)}</ul>
    <div className="br-acts"><OpenFeature {...props} /><Link className="btn" href={`/explore/${feature.slug}?step=1&lang=${language}`}>{copy.stepbystep_guide}</Link>
      {feature.id === "creator-analytics" && allowed.includes("creator-profile-report") && <form action={enterFromExplore}><input type="hidden" name="feature" value="creator-profile-report" /><Submit className="btn">{copy.creator_profile_reports}</Submit></form>}
    </div></>;
}

export function FeatureGuide(props: DetailProps & { step: number }) {
  const { feature, language, copy, step } = props;
  const current = feature.steps[step];
  const url = (i: number) => `/explore/${feature.slug}?step=${i + 1}&lang=${language}`;
  return <><Link className="guide-back" href={`/explore?feature=${feature.id}&lang=${language}`}><Arrow back />{copy.all_features}</Link>
    <header className="guide-heading"><p className="br-cat">{feature.category}</p><h1>{feature.title}</h1><p>{feature.overview}</p></header>
    <div className="guide-layout"><nav className="guide-steps" aria-label={copy.guide_steps}>{feature.steps.map((s, i) => <Link key={s.title} href={url(i)} aria-current={step === i ? "step" : undefined}><span>{String(i + 1).padStart(2, "0")}</span>{s.title}</Link>)}</nav>
      <section className="panel guide-content" aria-labelledby="step-title">
        <p className="br-cat">{language === "ar" ? `الخطوة ${step + 1} من ${feature.steps.length}` : `Step ${step + 1} of ${feature.steps.length}`}</p><h2 id="step-title">{current.title}</h2><p>{current.instruction}</p>
        <div className="guide-preview">
          {/* Local SVG preview has intrinsic dimensions and needs no raster optimization. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="preview-image" src={feature.preview} alt={feature.title} width={1024} height={640} decoding="async" />
        </div><p className="preview-caption">{copy.illustrative_workspace_fictional_creators_and_figures}</p>
        <div className="guide-result"><h3>{copy.what_to_expect}</h3><p>{current.expectedResult}</p>{current.tip && <p>{current.tip}</p>}</div>
        <nav className="guide-pagination" aria-label={copy.continue_the_guide}>
          {step > 0 ? <Link className="btn" href={url(step - 1)}><Arrow back />{copy.previous}</Link> : <span />}
          {step < feature.steps.length - 1 ? <Link className="btn btn-primary" href={url(step + 1)}>{copy.next_step}<Arrow /></Link> : <OpenFeature {...props} />}
        </nav>
      </section></div></>;
}
