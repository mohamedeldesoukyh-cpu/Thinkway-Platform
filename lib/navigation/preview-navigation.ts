import { closeDocumentTab, documentTabDestination } from './document-tab';
export const PREVIEW_NAVIGATION_EVENT = "thinkway:preview-navigation";

export function openDocumentPreview(href: string) {
  const destination = new URL(href, window.location.href);
  if (destination.origin !== window.location.origin) return;
  if (/\/preview\/?$/.test(destination.pathname) && !/\/preview\/?$/.test(window.location.pathname)) {
    if (!destination.searchParams.has("returnTo")) {
      destination.searchParams.set("returnTo", window.location.pathname + window.location.search + window.location.hash);
    }
    const preview = window.open("", "_blank");
    if (preview) {
      preview.opener = null;
      preview.location.replace(documentTabDestination(destination.href, window.location.origin));
      return;
    }
  }
  window.dispatchEvent(new CustomEvent(PREVIEW_NAVIGATION_EVENT, { detail: { href, close: false } }));
}

export function closeDocumentPreview(href: string) {
  closeDocumentTab(() => window.dispatchEvent(new CustomEvent(PREVIEW_NAVIGATION_EVENT, { detail: { href, close: true } })));
}
