/* Inline SVG stand-ins for the lucide-react icons the app already has.
   Swap them for lucide on integration; the sizes and stroke weight match.
   All aria-hidden — meaning is carried by text, never by an icon alone. */
import React from 'react';

const ic = (d: React.ReactNode, w = 16) =>
  function Icon(p?: { size?: number; className?: string }) {
    return (
      <svg width={p?.size ?? w} height={p?.size ?? w} viewBox="0 0 16 16"
        className={p?.className} aria-hidden="true" focusable="false">{d}</svg>);
  };

export const ArrowRight = ic(<path d="M3 8h9.2M8.6 4.2L12.8 8l-4.2 3.8"
  fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
  strokeLinejoin="round" />);
export const Chevron = ic(<path d="M4.4 6.2L8 9.8l3.6-3.6" fill="none"
  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
  strokeLinejoin="round" />, 14);
export const Close = ic(<path d="M4 4l8 8M12 4l-8 8" fill="none"
  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />, 14);
export const Info = ic(<><circle cx="8" cy="8" r="6.1" fill="none"
  stroke="currentColor" strokeWidth="1.4" />
  <path d="M8 7.3v4" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <circle cx="8" cy="4.8" r=".85" fill="currentColor" /></>, 14);
export const Warn = ic(<><path d="M8 2.4l6.2 11.2H1.8z" fill="none"
  stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  <path d="M8 6.4v3.3" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <circle cx="8" cy="11.7" r=".85" fill="currentColor" /></>);
export const Check = ic(<path d="M3 8.4l3.3 3.3L13 4.8" fill="none"
  stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"
  strokeLinejoin="round" />, 14);
export const Refresh = ic(<><path d="M13.2 8a5.2 5.2 0 10-1.7 3.85"
  fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  <path d="M13.2 3.4V8H8.6" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></>, 15);
export const Lock = ic(<><rect x="3.4" y="7" width="9.2" height="6.4" rx="1.5"
  fill="none" stroke="currentColor" strokeWidth="1.4" />
  <path d="M5.6 7V5.2a2.4 2.4 0 014.8 0V7" fill="none" stroke="currentColor"
    strokeWidth="1.4" /></>, 14);
export const Sun = ic(<><circle cx="8" cy="8" r="3" fill="none"
  stroke="currentColor" strokeWidth="1.5" />
  <path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1"
    stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></>, 15);
export const Moon = ic(<path d="M8 2a4 4 0 006 6 6 6 0 11-6-6z"
  fill="none" stroke="currentColor" strokeWidth="1.5"
  strokeLinejoin="round" />, 15);
export const Menu = ic(<path d="M2.4 4.4h11.2M2.4 8h11.2M2.4 11.6h11.2"
  fill="none" stroke="currentColor" strokeWidth="1.6"
  strokeLinecap="round" />);
export const Spin = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"
    focusable="false" style={{ animation: 'thwSpin .7s linear infinite' }}>
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeOpacity=".25" />
    <path d="M14 8a6 6 0 00-6-6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" /></svg>);

/* ------------------------------------------------------------------------
   The focus panel's motif.

   A hairline construction of the Thinkway "T" as an arc-and-stem, drawn at
   low opacity and bleeding off the panel's trailing edge. It is geometry,
   not data: no axis, no scale, nothing a reader could mistake for a chart.
   It appears in exactly one place on the page.
   ------------------------------------------------------------------------ */
export function FocusMotif() {
  return (
    <svg className="thw-focus__motif" viewBox="0 0 320 260" aria-hidden="true"
      focusable="false" preserveAspectRatio="xMaxYMid slice">
      <g fill="none" stroke="currentColor" strokeWidth="1">
        {[0, 1, 2, 3, 4, 5, 6].map(i => (
          <circle key={i} cx="236" cy="130" r={34 + i * 21}
            strokeOpacity={0.26 - i * 0.03} />))}
        <path d="M236 18v224" strokeOpacity=".3" />
        <path d="M150 62h172" strokeOpacity=".3" />
        <path d="M236 130m-9 0a9 9 0 1018 0a9 9 0 10-18 0" strokeOpacity=".5" />
      </g>
    </svg>);
}
