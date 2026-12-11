"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { enterFromExplore, saveExplorePreference } from "./actions";

type Feature = {
  id: string; slug: string; title: string; category?: string; summary: string; overview: string; preview: string;
  steps: { title: string; instruction: string; expectedResult: string; tip: string }[];
};
type Props = { features: Feature[]; allowed: string[]; language: "en" | "ar"; selectedId: string;
  reader: boolean; step: number; always: boolean; welcome: boolean; copy: Record<string, string> };

function Icon({ name, className }: { name: "left" | "right" | "check" | "compass" | "lock" | "close" | "zoom"; className?: string }) {
  const paths = { left: "M19 12H5m6-6-6 6 6 6", right: "M5 12h14m-6-6 6 6-6 6", check: "m5 12 4 4L19 6", compass: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-6-3-2 4-4 2 2-4 4-2Z", lock: "M5 11h14v10H5V11Zm3 0V7a4 4 0 0 1 8 0v4", close: "m6 6 12 12M6 18 18 6", zoom: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6M6 10h8m-4-4v8" };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function Submit({ children, className, disabled }: { children: React.ReactNode; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className={className || "btn btn-primary"} disabled={disabled || pending} aria-busy={pending}>{children}</button>;
}

function Preview({ src, alt }: { src: string; alt: string }) {
  // Local SVG illustrations need no raster optimization; dimensions reserve layout space.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="preview-image" src={src} alt={alt} width={1024} height={640} decoding="async" />;
}

export function Explore({ features, allowed, language, selectedId, reader, step, always, welcome, copy }: Props) {
  const ar = language === "ar";
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const [selected, setSelected] = useState(selectedId);
  const [showAlways, setShowAlways] = useState(always);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const roll = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const zoomTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    roll.current?.querySelector(".is-on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);
  const index = Math.max(0, features.findIndex(f => f.id === selected));
  const feature = features[index];
  const currentStep = feature.steps[step] || feature.steps[0];
  const permitted = allowed.includes(feature.id);
  const guideUrl = (i: number) => `/explore/${feature.slug}?step=${i + 1}&lang=${language}`;
  const catalogUrl = `/explore?feature=${feature.id}&lang=${language}`;
  const languageUrl = reader ? `/explore/${feature.slug}?step=${step + 1}&lang=${ar ? "en" : "ar"}` : `/explore?feature=${feature.id}&lang=${ar ? "en" : "ar"}`;

  function choose(next: number, focus = false) {
    const value = Math.max(0, Math.min(features.length - 1, next));
    setSelected(features[value].id);
    window.history.replaceState(null, "", `/explore?feature=${features[value].id}&lang=${language}`);
    const button = roll.current?.querySelectorAll<HTMLButtonElement>(".rcard")[value];
    button?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    if (focus) button?.focus({ preventScroll: true });
  }

  async function changePreference(value: boolean) {
    setSaving(true); setMessage("");
    try {
      await saveExplorePreference(value);
      setShowAlways(value);
      setMessage(copy.saved_for_your_account_in_this);
    } catch {
      setMessage(copy.could_not_save_please_try_again);
    } finally { setSaving(false); }
  }

  const openFeature = <form action={enterFromExplore}>
    <input type="hidden" name="feature" value={feature.id} />
    <Submit disabled={saving}>{feature.id === "creator-analytics" ? copy.choose_a_campaign : copy.open + feature.title}<Icon name="right" className="ico flip" /></Submit>
  </form>;
  const accessNote = <p className="access"><Icon name="lock" className="ico" />{copy.access_is_managed_by_your_administrator}</p>;
  const preview = <Preview src={feature.preview} alt={feature.title} />;

  return <div className="twx explore-app" dir={ar ? "rtl" : "ltr"} lang={language}>
    <header className="explore-bar wrap">
      <Link href="/media" className="explore-wordmark" aria-label={copy.thinkway_home}>THINKWAY<span> / {copy.explore}</span></Link>
      <div className="explore-tools"><Link href={languageUrl} className="btn btn-sm" hrefLang={ar ? "en" : "ar"}>{ar ? "English" : "العربية"}</Link><ThemeToggle /></div>
    </header>
    <main className="page wrap" id="explore-main">
      {!reader ? <>
        <section className="ph" aria-labelledby="explore-title">
          <div className="ph-top"><span className="ph-ico"><Icon name="compass" className="ico" /></span>
            <div className="ph-titles"><h1 id="explore-title">{welcome ? copy.welcome_to_thinkway : copy.explore_thinkway}</h1>
              <p className="ph-sub">{copy.eight_essential_tools_discover_what_you}</p></div>
            <span className="ph-sp" /><form action={enterFromExplore}><Submit className="btn btn-white" disabled={saving}>{copy.enter_workspace}<Icon name="right" className="ico flip" /></Submit></form>
          </div>
        </section>
        <section className="feat" aria-labelledby="features-title">
          <div className="feat-h"><h2 id="features-title">{copy.features}</h2><span className="feat-count">{copy["8_essential_tools"]}</span></div>
          <div className="roll-wrap"><div className="roll" ref={roll} role="group" aria-label={copy.platform_features} onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            const focused = Array.from(roll.current?.querySelectorAll(".rcard") || []).indexOf(event.target as Element);
            if (focused < 0) return;
            event.preventDefault();
            choose(event.key === "Home" ? 0 : event.key === "End" ? features.length - 1 : focused + (event.key === "ArrowRight" ? (ar ? -1 : 1) : (ar ? 1 : -1)), true);
          }}>
            {features.map((f, i) => <button key={f.id} type="button" className={`rcard ${f.id === selected ? "is-on" : ""} ${allowed.includes(f.id) ? "" : "is-restricted"}`}
              aria-pressed={f.id === selected} aria-controls="explore-brief" aria-label={f.title} onClick={() => choose(i)}>
              <span className="rc-shot" aria-hidden="true"><Preview src={f.preview} alt="" /></span>
              <span className="rc-body"><span className="rc-meta"><span className="rc-n">{String(i + 1).padStart(2, "0")} / 08</span><span className="rc-cat">{f.category}</span>{!allowed.includes(f.id) && <Icon name="lock" className="ico" />}</span>
                <span className="rc-title">{f.title}</span><span className="rc-sum">{f.summary}</span>
                <span className="rc-cta">{f.id === selected ? copy.showing_brief : copy.view_brief}<Icon name="right" className="ico flip" /></span></span>
            </button>)}
          </div></div>
          <div className="roll-nav"><div className="roll-dots" aria-hidden="true">{features.map(f => <i key={f.id} className={f.id === selected ? "on" : ""} />)}</div>
            <span className="roll-hint">{copy.swipe_to_browse_select_a_card}</span><span className="roll-sp" />
            <button type="button" className="rbtn" disabled={index === 0} aria-label={copy.previous_feature} onClick={() => choose(index - 1)}><Icon name="left" className="ico flip" /></button>
            <button type="button" className="rbtn" disabled={index === features.length - 1} aria-label={copy.next_feature} onClick={() => choose(index + 1)}><Icon name="right" className="ico flip" /></button>
          </div>
          <section className="panel brief" id="explore-brief" aria-labelledby="brief-title">
            <div className="brief-in"><div className="br-shot">{preview}<button type="button" ref={zoomTrigger} className="btn btn-sm preview-zoom" onClick={() => dialog.current?.showModal()}><Icon name="zoom" className="ico" />{copy.enlarge_preview}</button></div>
              <div className="br-text"><p className="br-cat">{feature.category}</p><h2 id="brief-title" aria-live="polite">{feature.title}</h2><p className="br-sum">{feature.overview}</p>
                <h3 className="br-h">{copy.what_you_can_do_here}</h3><ul className="br-list">{feature.steps.slice(0, 4).map(s => <li key={s.title}><Icon name="check" className="ico" /><span>{s.title}</span></li>)}</ul>
                <div className="br-acts">{permitted ? openFeature : accessNote}<Link className="btn" href={guideUrl(0)}>{copy.stepbystep_guide}</Link>
                  {feature.id === "creator-analytics" && allowed.includes("creator-profile-report") && <form action={enterFromExplore}><input type="hidden" name="feature" value="creator-profile-report" /><Submit className="btn" disabled={saving}>{copy.creator_profile_reports}</Submit></form>}
                </div>
              </div></div>
          </section>
        </section>
      </> : <>
        <Link className="guide-back" href={catalogUrl}><Icon name="left" className="ico flip" />{copy.all_features}</Link>
        <header className="guide-heading"><p className="br-cat">{feature.category}</p><h1>{feature.title}</h1><p>{feature.overview}</p></header>
        <div className="guide-layout">
          <nav className="guide-steps" aria-label={copy.guide_steps}>{feature.steps.map((s, i) => <Link key={s.title} href={guideUrl(i)} aria-current={step === i ? "step" : undefined}><span>{String(i + 1).padStart(2, "0")}</span>{s.title}</Link>)}</nav>
          <section className="panel guide-content" aria-labelledby="step-title">
            <p className="br-cat">{t(`Step ${step + 1} of ${feature.steps.length}`, `الخطوة ${step + 1} من ${feature.steps.length}`)}</p><h2 id="step-title">{currentStep.title}</h2><p>{currentStep.instruction}</p>
            <div className="guide-preview">{preview}</div><p className="preview-caption">{copy.illustrative_workspace_fictional_creators_and_figures}</p>
            <div className="guide-result"><h3>{copy.what_to_expect}</h3><p>{currentStep.expectedResult}</p>{currentStep.tip && <p>{currentStep.tip}</p>}</div>
            <nav className="guide-pagination" aria-label={copy.continue_the_guide}>
              {step > 0 ? <Link className="btn" href={guideUrl(step - 1)}><Icon name="left" className="ico flip" />{copy.previous}</Link> : <span />}
              {step < feature.steps.length - 1 ? <Link className="btn btn-primary" href={guideUrl(step + 1)}>{copy.next_step}<Icon name="right" className="ico flip" /></Link> : permitted ? openFeature : accessNote}
            </nav>
          </section>
        </div>
      </>}
      <footer className="explore-footer"><label><input type="checkbox" checked={showAlways} disabled={saving} onChange={e => void changePreference(e.target.checked)} />{copy.show_explore_when_i_enter_media}</label>
        <span>{copy.previews_use_fictional_creators_and_figures}</span>
        <p role="status" aria-live="polite">{message}</p>
      </footer>
    </main>
    <dialog ref={dialog} className="explore-dialog" aria-label={copy.feature_preview} onClose={() => zoomTrigger.current?.focus()} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="dialog-head"><h2>{feature.title}</h2><button type="button" className="rbtn" autoFocus aria-label={copy.close_preview} onClick={() => dialog.current?.close()}><Icon name="close" className="ico" /></button></div>
      {preview}<p>{copy.illustrative_example_fictional_data}</p>
    </dialog>
  </div>;
}
