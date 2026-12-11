import { memo, type CSSProperties } from "react";
import { CompassIcon, SearchIcon, SlidersHorizontalIcon, BookmarkIcon, ArrowRightIcon, CameraIcon, MusicIcon, MicIcon, VideoIcon } from "lucide-react";
import { BG, CARDS, HAIR_BACK, HAIR_TOP } from "./welcome-deck";
import styles from "./discovery-welcome.module.css";

const platforms = { video: [VideoIcon, "Video"], photo: [CameraIcon, "Photo"], short: [MusicIcon, "Short video"], podcast: [MicIcon, "Podcast"] } as const;
const flex: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center" };
const button: CSSProperties = { minHeight: 48, padding: "14px 22px", borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: "pointer" };
const Deck = memo(function Deck() {
  return <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: -1 }}>
    {CARDS.map((c, i) => {
      const [Icon, label] = platforms[c[8]];
      return <div key={c[7]} className={styles.card} data-inner={c[15].includes("wc-inner") || undefined} data-mobile={c[15].includes("wc-m") || undefined}
        style={{ "--x": c[0], "--y": c[1], "--r": `${c[2]}deg`, "--s": c[3], "--o": c[4], "--mx": c[5], "--my": c[6], animationDelay: `${i * .07}s` } as CSSProperties}>
        <div className={styles.float} data-welcome-card style={{ animation: `${styles.floatMotion} 7s ease-in-out ${i * -.9}s infinite alternate`, width: 168, padding: 8, border: "1px solid #E3E9F4", borderRadius: 18, background: "white", boxShadow: "0 24px 40px -24px #102a6e59,0 2px 6px #102a6e0f" }}>
          <div style={{ position: "relative", height: 116, borderRadius: 12, overflow: "hidden", background: BG[c[9]] }}>
            <svg viewBox="0 0 152 116" width="152" height="116"><path d={HAIR_BACK[c[10]]} fill={c[14]}/><path d="M30 116c4-26 22-40 46-40s42 14 46 40z" fill={c[12]}/><rect x="68" y="62" width="16" height="18" rx="6" fill={c[11]}/><circle cx="76" cy="48" r="21" fill={c[11]}/><path d={HAIR_TOP[c[13]]} fill={c[14]}/></svg>
            <span style={{ ...flex, position: "absolute", right: 8, bottom: 8, width: 28, height: 28, background: "white", borderRadius: "50%", color: "#1F5BF0" }}><Icon size={15}/></span>
          </div>
          <div style={{ ...flex, justifyContent: "space-between", margin: "10px 4px 8px", fontWeight: 600, fontSize: 10, color: "#5B6B8C" }}><span style={{ padding: "4px 8px", borderRadius: 999, background: "#EEF3FF", color: "#1745C0", fontSize: 11 }}>{c[7]}</span>{label}</div>
          {[72,46].map(width => <div key={width} style={{ height: 7, borderRadius: 4, margin: "0 4px 6px", width: `${width}%`, background: "#E8EEF9" }}/>) }
        </div>
      </div>;
    })}
  </div>;
});

export function DiscoveryWelcome({ onStartExploring, onOpenBrief }: { onStartExploring: () => void; onOpenBrief: () => void }) {
  return <section className={styles.stage} aria-labelledby="discovery-welcome-heading" style={{ position: "relative", overflow: "hidden", isolation: "isolate", flexGrow: 1, background: "radial-gradient(ellipse 60% 55% at 50% 48%,#fff 0%,#fff 38%,transparent 72%),linear-gradient(180deg,#F3F7FF,#E9F0FE)" }}>
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: -2, opacity: .55, background: "radial-gradient(#C9D7F6 1px,transparent 1px) 0 0/22px 22px" }}/>
    <Deck/>
    <div className={styles.center} style={{ ...flex, flexDirection: "column", textAlign: "center", position: "relative", padding: "40px 24px" }}>
      <span style={{ ...flex, gap: 7, fontSize: 12, fontWeight: 700, letterSpacing: ".06em", color: "#1745C0", background: "#ffffffe6", border: "1px solid #D6E2FF", padding: "6px 12px", borderRadius: 999 }}><CompassIcon size={14} aria-hidden="true"/>CREATOR DISCOVERY</span>
      <h2 id="discovery-welcome-heading" className={styles.heading} style={{ marginTop: 18, maxWidth: 620, lineHeight: 1.08, fontWeight: 800, letterSpacing: "-.035em", color: "#0B1636" }}>Discover your next great <span style={{ color: "#1F5BF0" }}>collaboration</span></h2>
      <p style={{ marginTop: 16, maxWidth: 480, fontSize: 16, lineHeight: 1.55, color: "#46557A" }}>Search creators across every connected platform, narrow by category and audience, then shortlist the right fit for your campaign.</p>
      <div className={styles.actions} style={{ ...flex, flexWrap: "wrap", gap: 10, marginTop: 26 }}>
        <button type="button" onClick={onStartExploring} style={{ ...button, ...flex, gap: 10, color: "white", background: "#1F5BF0", boxShadow: "0 10px 24px -10px #1f5bf099" }}>Start exploring <ArrowRightIcon size={18} aria-hidden="true"/></button>
        <button type="button" onClick={onOpenBrief} style={{ ...button, color: "#1745C0", background: "#fffffff0", border: "1px solid #C9D8FB" }}>Match from a campaign brief</button>
      </div>
      <div style={{ ...flex, flexWrap: "wrap", gap: "8px 18px", marginTop: 26, fontSize: 13, color: "#46557A" }}>{[[SearchIcon,"Name or @handle"],[SlidersHorizontalIcon,"Platform, category & audience filters"],[BookmarkIcon,"Shortlist to any of your lists"]].map(([Icon,text]) => { const Glyph = Icon as typeof SearchIcon; return <span key={text as string} style={{ ...flex, gap: 6 }}><Glyph size={14} color="#1F5BF0" aria-hidden="true"/>{text as string}</span>; })}</div>
    </div>
  </section>;
}
