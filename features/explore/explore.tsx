"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowLeft, ArrowRight, Check, Compass, LockKeyhole, X, ZoomIn } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { enterFromExplore, saveExplorePreference } from "./actions";

type Feature = {
  id: string; slug: string; title: string; category?: string; summary: string; overview: string; preview: string;
  steps: { title: string; instruction: string; expectedResult: string; tip: string }[];
};
type Props = { features: Feature[]; allowed: string[]; language: "en" | "ar"; selectedId: string;
  reader: boolean; step: number; always: boolean; welcome: boolean };

function Submit({ children, className, disabled }: { children: React.ReactNode; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className={className || "btn btn-primary"} disabled={disabled || pending} aria-busy={pending}>{children}</button>;
}

export function Explore({ features, allowed, language, selectedId, reader, step, always, welcome }: Props) {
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
      setMessage(t("Saved for your account in this browser.", "تم الحفظ لحسابك في هذا المتصفح."));
    } catch {
      setMessage(t("Could not save. Please try again.", "تعذّر الحفظ. حاول مرة أخرى."));
    } finally { setSaving(false); }
  }

  const openFeature = <form action={enterFromExplore}>
    <input type="hidden" name="feature" value={feature.id} />
    <Submit disabled={saving}>{feature.id === "creator-analytics" ? t("Choose a campaign", "اختر حملة") : t("Open ", "افتح ") + feature.title}<ArrowRight className="ico flip" /></Submit>
  </form>;
  const accessNote = <p className="access"><LockKeyhole className="ico" />{t("Access is managed by your administrator.", "مسؤول النظام يدير صلاحية الوصول.")}</p>;
  const preview = <div dangerouslySetInnerHTML={{ __html: feature.preview }} />;
  // HTML is a reviewed, committed fictional illustration. Never interpolate records or user input here.

  return <div className="twx explore-app" dir={ar ? "rtl" : "ltr"} lang={language}>
    <header className="explore-bar wrap">
      <Link href="/media" className="explore-wordmark" aria-label={t("Thinkway home", "الرئيسية")}>THINKWAY<span> / {t("Explore", "استكشف")}</span></Link>
      <div className="explore-tools"><Link href={languageUrl} className="btn btn-sm" hrefLang={ar ? "en" : "ar"}>{ar ? "English" : "العربية"}</Link><ThemeToggle /></div>
    </header>
    <main className="page wrap" id="explore-main">
      {!reader ? <>
        <section className="ph" aria-labelledby="explore-title">
          <div className="ph-top"><span className="ph-ico"><Compass className="ico" /></span>
            <div className="ph-titles"><h1 id="explore-title">{welcome ? t("Welcome to Thinkway", "أهلًا بك في Thinkway") : t("Explore Thinkway", "استكشف Thinkway")}</h1>
              <p className="ph-sub">{t("Eight essential tools. Discover what you can do, see how it works, and get started.", "ثماني أدوات أساسية. اكتشف إمكانياتها، تعلّم طريقة استخدامها، وابدأ العمل.")}</p></div>
            <span className="ph-sp" /><form action={enterFromExplore}><Submit className="btn btn-white" disabled={saving}>{t("Enter workspace", "ادخل مساحة العمل")}<ArrowRight className="ico flip" /></Submit></form>
          </div>
        </section>
        <section className="feat" aria-labelledby="features-title">
          <div className="feat-h"><h2 id="features-title">{t("Features", "المزايا")}</h2><span className="feat-count">{t("8 essential tools", "٨ أدوات أساسية")}</span></div>
          <div className="roll-wrap"><div className="roll" ref={roll} role="group" aria-label={t("Platform features", "مزايا المنصة")} onKeyDown={event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            const focused = Array.from(roll.current?.querySelectorAll(".rcard") || []).indexOf(event.target as Element);
            if (focused < 0) return;
            event.preventDefault();
            choose(event.key === "Home" ? 0 : event.key === "End" ? features.length - 1 : focused + (event.key === "ArrowRight" ? (ar ? -1 : 1) : (ar ? 1 : -1)), true);
          }}>
            {features.map((f, i) => <button key={f.id} type="button" className={`rcard ${f.id === selected ? "is-on" : ""} ${allowed.includes(f.id) ? "" : "is-restricted"}`}
              aria-pressed={f.id === selected} aria-controls="explore-brief" aria-label={f.title} onClick={() => choose(i)}>
              <span className="rc-shot" aria-hidden="true" dangerouslySetInnerHTML={{ __html: f.preview }} />
              <span className="rc-body"><span className="rc-meta"><span className="rc-n">{String(i + 1).padStart(2, "0")} / 08</span><span className="rc-cat">{f.category}</span>{!allowed.includes(f.id) && <LockKeyhole className="ico" />}</span>
                <span className="rc-title">{f.title}</span><span className="rc-sum">{f.summary}</span>
                <span className="rc-cta">{f.id === selected ? t("Showing brief", "الملخص المعروض") : t("View brief", "اعرض الملخص")}<ArrowRight className="ico flip" /></span></span>
            </button>)}
          </div></div>
          <div className="roll-nav"><div className="roll-dots" aria-hidden="true">{features.map(f => <i key={f.id} className={f.id === selected ? "on" : ""} />)}</div>
            <span className="roll-hint">{t("Swipe to browse. Select a card for a quick brief.", "اسحب للتصفح. اختر بطاقة لعرض الملخص.")}</span><span className="roll-sp" />
            <button type="button" className="rbtn" disabled={index === 0} aria-label={t("Previous feature", "الميزة السابقة")} onClick={() => choose(index - 1)}><ArrowLeft className="ico flip" /></button>
            <button type="button" className="rbtn" disabled={index === features.length - 1} aria-label={t("Next feature", "الميزة التالية")} onClick={() => choose(index + 1)}><ArrowRight className="ico flip" /></button>
          </div>
          <section className="panel brief" id="explore-brief" aria-labelledby="brief-title">
            <div className="brief-in"><div className="br-shot">{preview}<button type="button" ref={zoomTrigger} className="btn btn-sm preview-zoom" onClick={() => dialog.current?.showModal()}><ZoomIn className="ico" />{t("Enlarge preview", "كبّر المعاينة")}</button></div>
              <div className="br-text"><p className="br-cat">{feature.category}</p><h2 id="brief-title" aria-live="polite">{feature.title}</h2><p className="br-sum">{feature.overview}</p>
                <h3 className="br-h">{t("What you can do here", "ماذا يمكنك أن تفعل هنا")}</h3><ul className="br-list">{feature.steps.slice(0, 4).map(s => <li key={s.title}><Check className="ico" /><span>{s.title}</span></li>)}</ul>
                <div className="br-acts">{permitted ? openFeature : accessNote}<Link className="btn" href={guideUrl(0)}>{t("Step-by-step guide", "دليل خطوة بخطوة")}</Link>
                  {feature.id === "creator-analytics" && allowed.includes("creator-profile-report") && <form action={enterFromExplore}><input type="hidden" name="feature" value="creator-profile-report" /><Submit className="btn" disabled={saving}>{t("Creator profile reports", "تقارير ملفات صنّاع المحتوى")}</Submit></form>}
                </div>
              </div></div>
          </section>
        </section>
      </> : <>
        <Link className="guide-back" href={catalogUrl}><ArrowLeft className="ico flip" />{t("All features", "كل المزايا")}</Link>
        <header className="guide-heading"><p className="br-cat">{feature.category}</p><h1>{feature.title}</h1><p>{feature.overview}</p></header>
        <div className="guide-layout">
          <nav className="guide-steps" aria-label={t("Guide steps", "خطوات الدليل")}>{feature.steps.map((s, i) => <Link key={s.title} href={guideUrl(i)} aria-current={step === i ? "step" : undefined}><span>{String(i + 1).padStart(2, "0")}</span>{s.title}</Link>)}</nav>
          <section className="panel guide-content" aria-labelledby="step-title">
            <p className="br-cat">{t(`Step ${step + 1} of ${feature.steps.length}`, `الخطوة ${step + 1} من ${feature.steps.length}`)}</p><h2 id="step-title">{currentStep.title}</h2><p>{currentStep.instruction}</p>
            <div className="guide-preview">{preview}</div><p className="preview-caption">{t("Illustrative workspace · fictional creators and figures", "مساحة عمل توضيحية · أسماء وأرقام افتراضية")}</p>
            <div className="guide-result"><h3>{t("What to expect", "النتيجة المتوقعة")}</h3><p>{currentStep.expectedResult}</p>{currentStep.tip && <p>{currentStep.tip}</p>}</div>
            <nav className="guide-pagination" aria-label={t("Continue the guide", "تابع الدليل")}>
              {step > 0 ? <Link className="btn" href={guideUrl(step - 1)}><ArrowLeft className="ico flip" />{t("Previous", "السابق")}</Link> : <span />}
              {step < feature.steps.length - 1 ? <Link className="btn btn-primary" href={guideUrl(step + 1)}>{t("Next step", "الخطوة التالية")}<ArrowRight className="ico flip" /></Link> : permitted ? openFeature : accessNote}
            </nav>
          </section>
        </div>
      </>}
      <footer className="explore-footer"><label><input type="checkbox" checked={showAlways} disabled={saving} onChange={e => void changePreference(e.target.checked)} />{t("Show Explore when I enter Media", "اعرض الاستكشاف عند دخول Media")}</label>
        <span>{t("Previews use fictional creators and figures. Preference is saved in this browser.", "المعاينات تستخدم أسماء وأرقام افتراضية. يُحفظ التفضيل في هذا المتصفح.")}</span>
        <p role="status" aria-live="polite">{message}</p>
      </footer>
    </main>
    <dialog ref={dialog} className="explore-dialog" aria-label={t("Feature preview", "معاينة الميزة")} onClose={() => zoomTrigger.current?.focus()} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="dialog-head"><h2>{feature.title}</h2><button type="button" className="rbtn" autoFocus aria-label={t("Close preview", "أغلق المعاينة")} onClick={() => dialog.current?.close()}><X className="ico" /></button></div>
      {preview}<p>{t("Illustrative example — fictional data", "مثال توضيحي بأرقام وأسماء افتراضية")}</p>
    </dialog>
  </div>;
}
