/* Inline SVG stand-ins for the lucide icons the platform already uses.
   Swap for lucide on integration. All aria-hidden — meaning is in text. */
import React from 'react';

const ic = (d: React.ReactNode, w = 16) =>
  function Icon(p?: { size?: number; className?: string }) {
    return (
      <svg width={p?.size ?? w} height={p?.size ?? w} viewBox="0 0 16 16"
        className={p?.className} aria-hidden="true" focusable="false">{d}</svg>);
  };

export const Search = ic(<><circle cx="7" cy="7" r="4.3" fill="none"
  stroke="currentColor" strokeWidth="1.7" /><path d="M10.3 10.3L14 14"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>, 15);
export const Close = ic(<path d="M4 4l8 8M12 4l-8 8" fill="none"
  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />, 14);
export const ArrowRight = ic(<path d="M3 8h9.2M8.6 4.2L12.8 8l-4.2 3.8"
  fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
  strokeLinejoin="round" />, 15);
export const External = ic(<><path d="M9 3h4v4" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
  strokeLinejoin="round" />
  <path d="M13 3L7.4 8.6" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <path d="M12 9.6V13H3V4h3.4" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></>, 13);
export const Gear = ic(<><circle cx="8" cy="8" r="2.3" fill="none"
  stroke="currentColor" strokeWidth="1.5" />
  <path d="M8 1.9v1.5M8 12.6v1.5M1.9 8h1.5M12.6 8h1.5M3.7 3.7l1.1 1.1M11.2 11.2l1.1 1.1M12.3 3.7l-1.1 1.1M4.8 11.2l-1.1 1.1"
    stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></>, 14);
export const Warn = ic(<><path d="M8 2.4l6.2 11.2H1.8z" fill="none"
  stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  <path d="M8 6.4v3.3" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <circle cx="8" cy="11.7" r=".85" fill="currentColor" /></>, 15);
export const Lock = ic(<><rect x="3.4" y="7" width="9.2" height="6.4" rx="1.5"
  fill="none" stroke="currentColor" strokeWidth="1.4" />
  <path d="M5.6 7V5.2a2.4 2.4 0 014.8 0V7" fill="none" stroke="currentColor"
    strokeWidth="1.4" /></>, 13);
export const Users = ic(<><circle cx="6" cy="5.6" r="2.3" fill="none"
  stroke="currentColor" strokeWidth="1.4" />
  <path d="M1.9 13a4.1 4.1 0 018.2 0" fill="none" stroke="currentColor"
    strokeWidth="1.4" strokeLinecap="round" />
  <path d="M10.6 3.6a2.3 2.3 0 010 4M11.6 13a4.2 4.2 0 00-1.3-3"
    fill="none" stroke="currentColor" strokeWidth="1.4"
    strokeLinecap="round" /></>, 13);
export const Chevron = ic(<path d="M4.4 6.2L8 9.8l3.6-3.6" fill="none"
  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
  strokeLinejoin="round" />, 13);
export const Download = ic(<><path d="M8 2.6v7.2M5 7l3 3 3-3" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
  strokeLinejoin="round" />
  <path d="M2.8 12.4h10.4" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" /></>, 14);
export const Copy = ic(<><rect x="5.4" y="5.4" width="8" height="8" rx="1.7"
  fill="none" stroke="currentColor" strokeWidth="1.5" />
  <path d="M10.6 5.4V4.2a1.7 1.7 0 00-1.7-1.7H4.2a1.7 1.7 0 00-1.7 1.7v4.7a1.7 1.7 0 001.7 1.7h1.2"
    fill="none" stroke="currentColor" strokeWidth="1.5" /></>, 14);
export const More = ic(<><circle cx="3.4" cy="8" r="1.2" fill="currentColor" />
  <circle cx="8" cy="8" r="1.2" fill="currentColor" />
  <circle cx="12.6" cy="8" r="1.2" fill="currentColor" /></>, 14);
export const Check = ic(<path d="M3 8.4l3.3 3.3L13 4.8" fill="none"
  stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"
  strokeLinejoin="round" />, 14);
export const Screen = ic(<><rect x="2" y="3.2" width="12" height="8" rx="1.6"
  fill="none" stroke="currentColor" strokeWidth="1.4" />
  <path d="M6 13.4h4" stroke="currentColor" strokeWidth="1.4"
    strokeLinecap="round" /></>, 14);
export const Spin = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"
    focusable="false" style={{ animation: 'rpSpin .7s linear infinite' }}>
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeOpacity=".25" />
    <path d="M14 8a6 6 0 00-6-6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" /></svg>);

/** Favourite. Filled when on, outlined when off — shape carries the state,
 *  not just colour. */
export function Star({ on }: { on: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"
      focusable="false">
      <path d="M8 1.9l1.86 3.77 4.16.6-3.01 2.94.71 4.14L8 11.4l-3.72 1.95.71-4.14L1.98 6.27l4.16-.6z"
        fill={on ? 'currentColor' : 'none'}
        stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>);
}
