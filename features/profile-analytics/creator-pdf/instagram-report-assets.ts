import { readFile } from "node:fs/promises";
import path from "node:path";
import { fetchWithStrictRedirects, SOCIAL_MEDIA_SRC_ALLOWLIST } from "@/lib/security/ssrf";
import type { InstagramReport } from "./instagram-report";

const publicDir = path.join(process.cwd(), "public");
const reportDir = path.join(publicDir, "report-assets", "creator-report");
const fonts = [
  "Geist-Variable.woff2", "GeistMono-Variable.woff2", "ibm-plex-sans-arabic-arabic-400-normal.woff2",
  "ibm-plex-sans-arabic-arabic-500-normal.woff2", "ibm-plex-sans-arabic-arabic-600-normal.woff2",
];
const dataUrl = (buffer: Buffer, type: string) => `data:${type};base64,${buffer.toString("base64")}`;
const maxBytes = 4 * 1024 * 1024;
const cache = new Map<string, { value: Promise<string | undefined>; expires: number }>();
const allowlist = { ...SOCIAL_MEDIA_SRC_ALLOWLIST, exact: [...SOCIAL_MEDIA_SRC_ALLOWLIST.exact, "imgp.sptds.icu"] };
let template: ReturnType<typeof loadTemplate> | undefined;

async function loadTemplate() {
  const [style, color, white, ...fontFiles] = await Promise.all([
    readFile(path.join(reportDir, "report.css"), "utf8"), readFile(path.join(reportDir, "logo.png")),
    readFile(path.join(reportDir, "logo-w.png")), ...fonts.map(font => readFile(path.join(reportDir, font))),
  ]);
  const css = fonts.reduce((result, name, index) => result.replace(`a/${name}`, dataUrl(fontFiles[index], "font/woff2")), style);
  return { css, logos: { color: dataUrl(color, "image/png"), white: dataUrl(white, "image/png") } };
}

export function instagramReportTemplate() {
  template ??= loadTemplate().catch(error => { template = undefined; throw error; });
  return template;
}

async function readRemoteImage(url: string) {
  const response = await fetchWithStrictRedirects(url, { allowlist, maxRedirects: 2, timeoutMs: 4000 });
  if (!response.ok || !/^image\/(?:jpeg|png|webp|gif|avif)(?:;|$)/i.test(response.headers.get("content-type") ?? "")
    || Number(response.headers.get("content-length")) > maxBytes || !response.body) return;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); return; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
}

// Read the longest contiguous non-black band from the public thumbnail. An
// entirely dark photo keeps its original crop instead of becoming a blank tile.
async function publicImage(url: string, kind: "post" | "avatar" | "logo") {
  if (/^\/report-assets\/audience-brands\/[a-z]+\.png$/.test(url)) {
    return dataUrl(await readFile(path.join(publicDir, url.slice(1))), "image/png");
  }
  const source = await readRemoteImage(url);
  if (!source) return;
  const sharp = (await import("sharp")).default;
  const image = sharp(source, { limitInputPixels: 16_000_000 }).rotate();
  if (kind === "post") {
    const working = await image.resize({ width: 360, height: 720, fit: "inside", withoutEnlargement: true }).jpeg().toBuffer();
    const { data, info } = await sharp(working).toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
    let bestStart = 0;
    let bestLength = 0;
    let start = 0;
    for (let y = 0; y <= info.height; y++) {
      let total = 0;
      for (let x = 0; x < info.width && y < info.height; x++) total += data[y * info.width + x];
      if (y !== info.height && total / info.width > 18) continue;
      if (y - start > bestLength) { bestStart = start; bestLength = y - start; }
      start = y + 1;
    }
    const thumbnail = sharp(working);
    if (bestLength >= info.height * .15 && bestLength < info.height) {
      thumbnail.extract({ top: bestStart, left: 0, width: info.width, height: bestLength });
    }
    return dataUrl(await thumbnail.jpeg({ quality: 83 }).toBuffer(), "image/jpeg");
  }
  const size = kind === "logo" ? 96 : 240;
  return dataUrl(await image.resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(), "image/webp");
}

function cachedImage(url: string, kind: "post" | "avatar" | "logo") {
  const key = kind + ":" + url;
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.value;
  if (cache.size >= 150) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  const value = publicImage(url, kind).catch(() => undefined);
  cache.set(key, { value, expires: Date.now() + 30 * 60_000 });
  void value.then(result => { if (!result && cache.get(key)?.value === value) cache.delete(key); });
  return value;
}

export async function embedInstagramReportImages(report: InstagramReport) {
  const jobs: (() => Promise<void>)[] = [];
  const queue = (url: string | undefined, kind: "post" | "avatar" | "logo", set: (value: string | undefined) => void) => {
    if (url) jobs.push(async () => { set(await cachedImage(url, kind)); });
  };
  queue(report.profile.avatar, "avatar", value => { report.profile.avatar = value; });
  for (const post of [...report.top_posts.items, ...report.recent_posts.items]) {
    queue(post.thumbnail, "post", value => { post.thumbnail = value; });
  }
  for (const brand of report.audience.brands.slice(0, 10)) {
    queue(brand.logo, "logo", value => { brand.logo = value; });
  }
  for (const creator of [...report.lookalikes.audience, ...report.lookalikes.creators]) {
    queue(creator.avatar, "avatar", value => { creator.avatar = value; });
  }
  for (let offset = 0; offset < jobs.length; offset += 12) {
    await Promise.all(jobs.slice(offset, offset + 12).map(run => run()));
  }
}
