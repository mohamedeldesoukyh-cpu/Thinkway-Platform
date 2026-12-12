(() => {
  const pagePath = pathname => pathname.replace(/\/$/, "") || "/";
  const returnable = url =>
    url.origin === location.origin &&
    !/^\/(?:$|api(?:\/|$)|auth(?:\/|$)|login(?:\/|$)|modules(?:\/|$))/.test(url.pathname);

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return;
    const close = event.target.closest("a[data-close-workspace]");
    if (close) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const query = new URLSearchParams(location.search);
      if (query.get("documentTab") === "1") {
        event.preventDefault();
        const returnTo = query.get("returnTo");
        const source = returnTo && /^\/(?![\\/])/.test(returnTo) && !/[\\\u0000-\u0020]/.test(returnTo)
          ? new URL(returnTo, location.origin) : null;
        window.close();
        window.setTimeout(() => {
          if (!window.closed) location.assign(source && returnable(source) ? source.href : close.href);
        }, 200);
        return;
      }
      if (pagePath(location.pathname) === "/explore" && query.get("welcome") === "1") {
        event.preventDefault();
        return;
      }
      const navigation = window.navigation;
      const current = navigation?.currentEntry;
      if (current) {
        const previous = navigation.entries().slice(0, current.index).reverse().find(entry => {
          if (!entry.url) return false;
          const url = new URL(entry.url);
          return returnable(url) && pagePath(url.pathname) !== pagePath(location.pathname);
        });
        if (previous) {
          event.preventDefault();
          navigation.traverseTo(previous.key).finished.catch(() => {});
          return;
        }
      } else if (document.referrer) {
        const referrer = new URL(document.referrer);
        if (returnable(referrer) && pagePath(referrer.pathname) !== pagePath(location.pathname)) {
          event.preventDefault();
          location.assign(referrer.href);
        }
      }
      return;
    }

    const link = event.target.closest("a[href]:not([download])");
    if (!link || (link.target && link.target !== "_self") || link.closest('[data-same-tab-preview]')) return;
    const destination = new URL(link.href);
    if (!returnable(destination) || !/\/preview\/?$/.test(destination.pathname)) return;
    if (/\/preview\/?$/.test(location.pathname)) return;
    destination.searchParams.set("documentTab", "1");
    if (!destination.searchParams.has("returnTo")) {
      destination.searchParams.set("returnTo", location.pathname + location.search + location.hash);
    }
    link.href = destination.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }, true);
})();
