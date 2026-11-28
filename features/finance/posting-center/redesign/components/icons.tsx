/* Inline SVG stand-ins for the lucide icons the app already uses. All
   aria-hidden: meaning lives in text, never in an icon alone. */
import React from 'react';

const ic = (d: React.ReactNode, w = 14) =>
  function Icon(p?: { size?: number }) {
    return (
      <svg width={p?.size ?? w} height={p?.size ?? w} viewBox="0 0 16 16"
        aria-hidden="true" focusable="false">{d}</svg>);
  };

export const Check = ic(<path d="M3.2 8.4l3.2 3.2 6.4-7" fill="none"
  stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
  strokeLinejoin="round" />, 12);
export const Dash = ic(<path d="M3.6 8h8.8" fill="none" stroke="currentColor"
  strokeWidth="2.2" strokeLinecap="round" />, 12);
export const Close = ic(<path d="M4 4l8 8M12 4l-8 8" fill="none"
  stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />);
export const Chevron = ic(<path d="M4.2 6.2L8 10l3.8-3.8" fill="none"
  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
  strokeLinejoin="round" />, 13);
export const Left = ic(<path d="M10 3.2L5.2 8l4.8 4.8" fill="none"
  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
  strokeLinejoin="round" />, 13);
export const Right = ic(<path d="M6 3.2L10.8 8 6 12.8" fill="none"
  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
  strokeLinejoin="round" />, 13);
export const Warn = ic(<><path d="M8 2.6l6 11H2z" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  <path d="M8 6.6v3.2" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <circle cx="8" cy="11.6" r=".85" fill="currentColor" /></>, 14);
export const Info = ic(<><circle cx="8" cy="8" r="6" fill="none"
  stroke="currentColor" strokeWidth="1.4" />
  <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <circle cx="8" cy="4.9" r=".85" fill="currentColor" /></>, 14);
export const Ok = ic(<><circle cx="8" cy="8" r="6" fill="none"
  stroke="currentColor" strokeWidth="1.5" />
  <path d="M5.2 8.2l1.9 1.9 3.7-4" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></>, 14);
export const Lock = ic(<><rect x="3.6" y="7" width="8.8" height="6.2" rx="1.4"
  fill="none" stroke="currentColor" strokeWidth="1.4" />
  <path d="M5.7 7V5.3a2.3 2.3 0 014.6 0V7" fill="none" stroke="currentColor"
    strokeWidth="1.4" /></>, 12);
export const External = ic(<><path d="M9 3h4v4" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
  strokeLinejoin="round" />
  <path d="M13 3L7.4 8.6" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" />
  <path d="M12 9.6V13H3V4h3.4" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></>, 12);
export const Undo = ic(<><path d="M3 8a5 5 0 101.6-3.7" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  <path d="M3 3.6V8h4" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" /></>, 13);
export const Search = ic(<><circle cx="7" cy="7" r="4.3" fill="none"
  stroke="currentColor" strokeWidth="1.7" /><path d="M10.3 10.3L14 14"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></>, 14);
export const Doc = ic(<><path d="M4 2.6h5l3 3v7.8H4z" fill="none"
  stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  <path d="M9 2.6v3h3" fill="none" stroke="currentColor" strokeWidth="1.4"
    strokeLinejoin="round" />
  <path d="M6 8.6h4M6 10.8h2.6" stroke="currentColor" strokeWidth="1.4"
    strokeLinecap="round" /></>, 14);
export const Dot = ic(<circle cx="8" cy="8" r="3.4" fill="none"
  stroke="currentColor" strokeWidth="1.8" />, 11);
export const DotFill = ic(<><circle cx="8" cy="8" r="5.6" fill="none"
  stroke="currentColor" strokeWidth="1.5" />
  <circle cx="8" cy="8" r="2.6" fill="currentColor" /></>, 11);
export const Spin = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"
    focusable="false" style={{ animation: 'paSpin .7s linear infinite' }}>
    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeOpacity=".25" />
    <path d="M14 8a6 6 0 00-6-6" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" /></svg>);
